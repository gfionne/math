import {SignatureStorageConfig, SignatureStorageTarget} from '../types/journal';
import {
  fetchDriveFileAsDataUrl,
  uploadSignatureImageToDrive,
} from './driveUpload';
import {
  batchUpdateCheckinSignatureReferencesForAdmin,
  extractDriveFileIdFromSignatureUrl,
  isSignaturePendingOffload,
  isValidInlineSignatureDataUrl,
  MeetingAudience,
  MeetingTenantScope,
  SignatureReferenceUpdateItem,
} from './meetingCheckinDb';
import {extractSpreadsheetId, fetchSpreadsheetMeta} from './sheetsDb';

export const DEFAULT_SIGNATURE_SHEET_TAB = 'MeetingSignatures';
export const DEFAULT_SIGNATURE_DRIVE_FOLDER = 'MeetingSignatures';

export const SIGNATURE_SHEET_HEADERS = [
  'CheckinId',
  'Audience',
  'MeetingId',
  'MeetingTitle',
  'SignerName',
  'SignerMeta',
  'AttendanceStatus',
  'CheckedInAt',
  'StorageMode',
  'SignatureData',
  'SignatureChunk2',
  'DriveFileId',
  'TransferredAt',
] as const;

const SHEET_CELL_SAFE_TARGET_CHARS = 44000;
const SHEET_CELL_CHUNK_LIMIT = 45000;

const resolvedSheetSignatureCache = new Map<string, string>();
const inflightSheetTabFetches = new Map<string, Promise<void>>();

export function isSignatureTabName(title: string): boolean {
  const norm = title.trim().toLowerCase().replace(/[\s_-]+/g, '');
  return (
    norm === 'meetingsignatures' ||
    norm === 'signatures' ||
    norm === '簽名圖檔' ||
    norm === '簽名存證' ||
    norm === '會議簽名'
  );
}

function escapeA1TabName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

export function buildSheetSignatureRef(
  spreadsheetId: string,
  tabName: string,
  checkinId: string,
): string {
  const cleanSheetId = extractSpreadsheetId(spreadsheetId);
  const cleanTab = tabName.trim() || DEFAULT_SIGNATURE_SHEET_TAB;
  return `sheet://${cleanSheetId}/${encodeURIComponent(cleanTab)}/${checkinId}`;
}

export interface ParsedSheetSignatureRef {
  spreadsheetId: string;
  tabName: string;
  checkinId: string;
}

export function parseSheetSignatureRef(
  ref: string,
): ParsedSheetSignatureRef | null {
  if (!ref || !ref.startsWith('sheet://')) return null;
  const body = ref.slice('sheet://'.length);
  const parts = body.split('/');
  if (parts.length !== 3) return null;
  const [spreadsheetId, encodedTab, checkinId] = parts;
  if (!spreadsheetId || !encodedTab || !checkinId) return null;
  try {
    return {
      spreadsheetId,
      tabName: decodeURIComponent(encodedTab),
      checkinId,
    };
  } catch {
    return {
      spreadsheetId,
      tabName: encodedTab,
      checkinId,
    };
  }
}

export function clearResolvedSheetSignatureCache(): void {
  resolvedSheetSignatureCache.clear();
}

/**
 * 壓縮簽名圖檔至 Google Sheet 單一儲存格可安全容納的大小（目標 <= 44,000 字元，低於 Sheets 50,000 字元上限）。
 */
export async function compressSignatureDataUrlForSheet(
  rawDataUrl: string,
): Promise<string> {
  if (!rawDataUrl || !rawDataUrl.startsWith('data:image/')) {
    return rawDataUrl;
  }
  if (rawDataUrl.length <= SHEET_CELL_SAFE_TARGET_CHARS) {
    return rawDataUrl;
  }
  if (typeof document === 'undefined') {
    return rawDataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxW = 380;
        const maxH = 140;
        const srcW = img.width || 380;
        const srcH = img.height || 140;
        const scale = Math.min(maxW / srcW, maxH / srcH, 1);
        const w = Math.max(120, Math.round(srcW * scale));
        const h = Math.max(50, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }

        // First try transparent PNG at reduced dimensions
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const pngCandidate = canvas.toDataURL('image/png');
        if (pngCandidate.length <= SHEET_CELL_SAFE_TARGET_CHARS) {
          resolve(pngCandidate);
          return;
        }

        // Fallback to white-backed WebP / JPEG with progressive quality downscale
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        let smallest = pngCandidate;
        const candidates: Array<[string, number]> = [
          ['image/webp', 0.84],
          ['image/webp', 0.68],
          ['image/webp', 0.52],
          ['image/jpeg', 0.72],
          ['image/jpeg', 0.52],
          ['image/jpeg', 0.36],
        ];
        for (const [mime, quality] of candidates) {
          const out = canvas.toDataURL(mime, quality);
          if (out.length < smallest.length) {
            smallest = out;
          }
          if (out.length <= SHEET_CELL_SAFE_TARGET_CHARS) {
            resolve(out);
            return;
          }
        }
        resolve(smallest.length < rawDataUrl.length ? smallest : rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

/**
 * 確保目標 Google Sheet 內存在指定的簽名分頁與標準欄位標題列。
 */
export async function ensureSignatureSheetTabExists(
  spreadsheetId: string,
  tabName: string,
  accessToken: string,
): Promise<string> {
  const cleanSheetId = extractSpreadsheetId(spreadsheetId);
  const desiredTab = (tabName || '').trim() || DEFAULT_SIGNATURE_SHEET_TAB;
  const meta = await fetchSpreadsheetMeta(cleanSheetId, accessToken);

  const matched = meta.tabs.find(
    (t) => t.title.trim().toLowerCase() === desiredTab.toLowerCase(),
  );
  let resolvedTitle = matched?.title || '';

  if (!resolvedTitle) {
    const addRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        cleanSheetId,
      )}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              addSheet: {
                properties: {
                  title: desiredTab,
                  gridProperties: {frozenRowCount: 1},
                },
              },
            },
          ],
        }),
      },
    );
    if (!addRes.ok) {
      const errBody = await addRes.json().catch(() => ({}));
      throw new Error(
        errBody?.error?.message ||
          `無法在試算表建立簽名分頁「${desiredTab}」 (${addRes.status})`,
      );
    }
    const addJson = await addRes.json();
    resolvedTitle =
      addJson?.replies?.[0]?.addSheet?.properties?.title || desiredTab;
  }

  // Ensure headers exist in A1:M1
  const headerRange = encodeURIComponent(
    `${escapeA1TabName(resolvedTitle)}!A1:M1`,
  );
  const checkHeaderRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      cleanSheetId,
    )}/values/${headerRange}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
  let needsHeaderWrite = true;
  if (checkHeaderRes.ok) {
    const headerJson = await checkHeaderRes.json().catch(() => ({}));
    const firstRow: unknown[] = headerJson?.values?.[0] || [];
    if (
      String(firstRow[0] ?? '').trim().toLowerCase() === 'checkinid' &&
      firstRow.length >= 10
    ) {
      needsHeaderWrite = false;
    }
  }

  if (needsHeaderWrite) {
    const putHeaderRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        cleanSheetId,
      )}/values/${headerRange}?valueInputOption=RAW`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [[...SIGNATURE_SHEET_HEADERS]],
        }),
      },
    );
    if (!putHeaderRes.ok) {
      const errBody = await putHeaderRes.json().catch(() => ({}));
      throw new Error(
        errBody?.error?.message ||
          `寫入簽名分頁標題列失敗 (${putHeaderRes.status})`,
      );
    }
  }

  return resolvedTitle;
}

export interface SheetSignatureUpsertRow {
  checkinId: string;
  audience: MeetingAudience;
  meetingId: string;
  meetingTitle: string;
  signerName: string;
  signerMeta: string;
  attendanceStatus: string;
  checkedInAtMs: number;
  storageMode: 'sheet' | 'drive';
  signatureDataUrl: string;
  driveFileId?: string;
}

/**
 * 將一筆或多筆簽名圖檔以 CheckinId 為鍵寫入或更新至指定的 Google Sheet 分頁。
 */
export async function upsertSignaturesToSheetTab(
  spreadsheetId: string,
  tabName: string,
  accessToken: string,
  rows: SheetSignatureUpsertRow[],
): Promise<string> {
  const cleanSheetId = extractSpreadsheetId(spreadsheetId);
  const resolvedTab = await ensureSignatureSheetTabExists(
    cleanSheetId,
    tabName,
    accessToken,
  );
  if (rows.length === 0) return resolvedTab;

  // Read existing CheckinIds from column A
  const colARange = encodeURIComponent(
    `${escapeA1TabName(resolvedTab)}!A2:A10000`,
  );
  const colARes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      cleanSheetId,
    )}/values/${colARange}`,
    {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  const existingRowMap = new Map<string, number>();
  if (colARes.ok) {
    const colAData = await colARes.json().catch(() => ({}));
    const colValues: unknown[][] = colAData.values || [];
    colValues.forEach((r, idx) => {
      const id = String(r?.[0] ?? '').trim();
      if (id) {
        existingRowMap.set(id, idx + 2);
      }
    });
  }

  const updateData: Array<{range: string; values: string[][]}> = [];
  const appendValues: string[][] = [];
  const transferredIso = new Date().toISOString();

  for (const item of rows) {
    const compressed = await compressSignatureDataUrlForSheet(
      item.signatureDataUrl,
    );
    const chunk1 = compressed.slice(0, SHEET_CELL_CHUNK_LIMIT);
    const chunk2 = compressed.slice(
      SHEET_CELL_CHUNK_LIMIT,
      SHEET_CELL_CHUNK_LIMIT * 2,
    );
    const checkedInIso = item.checkedInAtMs
      ? new Date(item.checkedInAtMs).toLocaleString('zh-TW', {hour12: false})
      : transferredIso;

    const rowArray = [
      item.checkinId,
      item.audience,
      item.meetingId,
      item.meetingTitle,
      item.signerName,
      item.signerMeta,
      item.attendanceStatus,
      checkedInIso,
      item.storageMode,
      chunk1,
      chunk2,
      item.driveFileId || '',
      transferredIso,
    ];

    const existingRowNumber = existingRowMap.get(item.checkinId);
    if (existingRowNumber) {
      updateData.push({
        range: `${escapeA1TabName(resolvedTab)}!A${existingRowNumber}:M${existingRowNumber}`,
        values: [rowArray],
      });
    } else {
      appendValues.push(rowArray);
    }

    if (item.storageMode === 'sheet' && compressed.startsWith('data:image/')) {
      resolvedSheetSignatureCache.set(
        buildSheetSignatureRef(cleanSheetId, resolvedTab, item.checkinId),
        compressed,
      );
    }
  }

  if (updateData.length > 0) {
    const batchRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        cleanSheetId,
      )}/values:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: updateData,
        }),
      },
    );
    if (!batchRes.ok) {
      const errBody = await batchRes.json().catch(() => ({}));
      throw new Error(
        errBody?.error?.message ||
          `更新 Google Sheet 簽名資料失敗 (${batchRes.status})`,
      );
    }
  }

  if (appendValues.length > 0) {
    const appendRange = encodeURIComponent(
      `${escapeA1TabName(resolvedTab)}!A:M`,
    );
    const appendRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        cleanSheetId,
      )}/values/${appendRange}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: appendValues,
        }),
      },
    );
    if (!appendRes.ok) {
      const errBody = await appendRes.json().catch(() => ({}));
      throw new Error(
        errBody?.error?.message ||
          `寫入簽名圖檔至 Google Sheet 失敗 (${appendRes.status})`,
      );
    }
  }

  return resolvedTab;
}

function cacheSheetRows(
  spreadsheetId: string,
  tabName: string,
  rows: unknown[][],
): void {
  if (rows.length === 0) return;
  const headerMap: Record<string, number> = {};
  rows[0].forEach((cell, idx) => {
    const key = String(cell ?? '')
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, '');
    if (key) headerMap[key] = idx;
  });

  const idIdx = headerMap['checkinid'] ?? 0;
  const dataIdx = headerMap['signaturedata'] ?? 9;
  const chunk2Idx = headerMap['signaturechunk2'] ?? 10;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r) continue;
    const checkinId = String(r[idIdx] ?? '').trim();
    if (!checkinId) continue;
    const part1 = String(r[dataIdx] ?? '').trim();
    const part2 = String(r[chunk2Idx] ?? '').trim();
    const combined = `${part1}${part2}`;
    if (combined.startsWith('data:image/')) {
      resolvedSheetSignatureCache.set(
        buildSheetSignatureRef(spreadsheetId, tabName, checkinId),
        combined,
      );
    }
  }
}

async function fetchSignaturesTabOnce(
  spreadsheetId: string,
  tabName: string,
  accessToken?: string | null,
): Promise<void> {
  const cleanSheetId = extractSpreadsheetId(spreadsheetId);
  if (accessToken) {
    try {
      const range = encodeURIComponent(
        `${escapeA1TabName(tabName)}!A1:K10000`,
      );
      const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          cleanSheetId,
        )}/values/${range}`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      );
      if (res.ok) {
        const json = await res.json();
        cacheSheetRows(cleanSheetId, tabName, json.values || []);
        return;
      }
    } catch {
      // Fall back to public GViz below
    }
  }

  try {
    const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
      cleanSheetId,
    )}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(tabName)}`;
    const res = await fetch(url);
    if (!res.ok) return;
    const text = await res.text();
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end === -1) return;
    const json = JSON.parse(text.slice(start, end + 1));
    if (json.status === 'error') return;

    const cols: Array<{label?: string; id?: string}> = json.table?.cols || [];
    const rows: Array<{c: Array<{v: unknown; f?: string} | null>}> =
      json.table?.rows || [];
    const headerRow = cols.map((c) => c.label || c.id || '');
    const dataRows = rows.map((r) =>
      (r.c || []).map((cell) => (cell ? cell.f ?? cell.v ?? '' : '')),
    );
    cacheSheetRows(cleanSheetId, tabName, [headerRow, ...dataRows]);
  } catch {
    // Public sheet not shared or offline; keep silent
  }
}

/**
 * 批次將 `sheet://{spreadsheetId}/{tab}/{checkinId}` 索引解析為實際 Base64 簽名圖檔 Data URL。
 */
export async function resolveSheetSignaturesMap(
  refs: string[],
  accessToken?: string | null,
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const tabsToFetch = new Map<string, {spreadsheetId: string; tabName: string}>();

  for (const ref of refs) {
    if (!ref || !ref.startsWith('sheet://')) continue;
    const cached = resolvedSheetSignatureCache.get(ref);
    if (cached) {
      result[ref] = cached;
      continue;
    }
    const parsed = parseSheetSignatureRef(ref);
    if (parsed) {
      const tabKey = `${parsed.spreadsheetId}::${parsed.tabName}`;
      if (!tabsToFetch.has(tabKey)) {
        tabsToFetch.set(tabKey, {
          spreadsheetId: parsed.spreadsheetId,
          tabName: parsed.tabName,
        });
      }
    }
  }

  if (tabsToFetch.size > 0) {
    await Promise.all(
      Array.from(tabsToFetch.entries()).map(async ([tabKey, info]) => {
        let inflight = inflightSheetTabFetches.get(tabKey);
        if (!inflight) {
          inflight = fetchSignaturesTabOnce(
            info.spreadsheetId,
            info.tabName,
            accessToken,
          ).finally(() => {
            inflightSheetTabFetches.delete(tabKey);
          });
          inflightSheetTabFetches.set(tabKey, inflight);
        }
        await inflight;
      }),
    );

    for (const ref of refs) {
      if (!ref || !ref.startsWith('sheet://') || result[ref]) continue;
      const cached = resolvedSheetSignatureCache.get(ref);
      if (cached) {
        result[ref] = cached;
      }
    }
  }

  return result;
}

/**
 * 將任何簽名來源（內嵌 Base64、Google Sheet 索引、或 Google Drive 連結）解析為可供 HTML5 Canvas
 * 安全繪製且不觸發 CORS 汙染的 Data URL。
 */
export async function resolveSignatureImageForCanvas(
  src: string,
  accessToken?: string | null,
): Promise<string | null> {
  if (!src) return null;
  if (src.startsWith('sheet://')) {
    const map = await resolveSheetSignaturesMap([src], accessToken);
    return map[src] || null;
  }
  const driveFileId = extractDriveFileIdFromSignatureUrl(src);
  if (driveFileId) {
    return fetchDriveFileAsDataUrl(driveFileId, accessToken);
  }
  if (isValidInlineSignatureDataUrl(src)) {
    return src;
  }
  return null;
}

export interface ArchiveSingleSignatureParams {
  audience: MeetingAudience;
  checkinId: string;
  meetingId: string;
  meetingTitle: string;
  signerName: string;
  signerMeta: string;
  attendanceStatus: string;
  checkedInAtMs: number;
  signatureDataUrl: string;
  storageConfig: SignatureStorageConfig;
  accessToken: string;
}

export interface ArchivedSignatureResult {
  signatureDataUrl: string;
  signatureStorageType: 'drive' | 'sheet';
  signatureDriveFileId?: string;
  signatureSheetId?: string;
  signatureSheetTab?: string;
}

/**
 * 將單筆簽名直接寫入教師指定的 Google 雲端硬碟或 Google Sheet 分頁，回傳輕量外部參照。
 */
export async function archiveSingleSignatureToWorkspace(
  params: ArchiveSingleSignatureParams,
): Promise<ArchivedSignatureResult> {
  const {storageConfig, accessToken} = params;
  if (!accessToken) {
    throw new Error('未取得 Google Workspace 授權憑證，請先完成授權登入。');
  }

  if (storageConfig.target === 'drive') {
    const uploadResult = await uploadSignatureImageToDrive(
      params.signatureDataUrl,
      accessToken,
      {
        meetingTitle: params.meetingTitle,
        meetingId: params.meetingId,
        signerLabel: params.signerName,
        folderName:
          storageConfig.driveFolderName || DEFAULT_SIGNATURE_DRIVE_FOLDER,
      },
    );
    return {
      signatureDataUrl: uploadResult.directImageUrl,
      signatureStorageType: 'drive',
      signatureDriveFileId: uploadResult.fileId,
      signatureSheetId: '',
      signatureSheetTab: '',
    };
  }

  const spreadsheetId = extractSpreadsheetId(storageConfig.sheetId || '');
  if (!spreadsheetId) {
    throw new Error('尚未指定簽名圖檔目標 Google Sheet 試算表 ID。');
  }
  const tabName =
    (storageConfig.sheetTabName || '').trim() || DEFAULT_SIGNATURE_SHEET_TAB;

  const resolvedTab = await upsertSignaturesToSheetTab(
    spreadsheetId,
    tabName,
    accessToken,
    [
      {
        checkinId: params.checkinId,
        audience: params.audience,
        meetingId: params.meetingId,
        meetingTitle: params.meetingTitle,
        signerName: params.signerName,
        signerMeta: params.signerMeta,
        attendanceStatus: params.attendanceStatus,
        checkedInAtMs: params.checkedInAtMs,
        storageMode: 'sheet',
        signatureDataUrl: params.signatureDataUrl,
      },
    ],
  );

  return {
    signatureDataUrl: buildSheetSignatureRef(
      spreadsheetId,
      resolvedTab,
      params.checkinId,
    ),
    signatureStorageType: 'sheet',
    signatureDriveFileId: '',
    signatureSheetId: spreadsheetId,
    signatureSheetTab: resolvedTab,
  };
}

export interface BatchSignatureArchiveItem {
  checkinId: string;
  audience: MeetingAudience;
  meetingId: string;
  meetingTitle: string;
  signerName: string;
  signerMeta: string;
  attendanceStatus: string;
  checkedInAtMs: number;
  signatureDataUrl: string;
}

export interface BatchArchiveSignaturesResult {
  archivedCount: number;
  savedBytes: number;
  failedCount: number;
  errors: string[];
}

/**
 * 將暫存於 Firestore 的 Base64 簽名圖檔批次轉存至教師個人 Google 雲端硬碟或 Google Sheet 分頁，
 * 轉存完成後立即以輕量外部參照覆寫 Firestore，釋放資料庫儲存空間。
 */
export async function batchArchiveSignaturesToWorkspace(params: {
  items: BatchSignatureArchiveItem[];
  target: SignatureStorageTarget;
  spreadsheetId?: string;
  sheetTabName?: string;
  driveFolderName?: string;
  accessToken: string;
  scope?: MeetingTenantScope;
  onProgress?: (processed: number, total: number) => void;
}): Promise<BatchArchiveSignaturesResult> {
  const {
    items,
    target,
    spreadsheetId,
    sheetTabName,
    driveFolderName,
    accessToken,
    scope,
    onProgress,
  } = params;

  if (!accessToken) {
    throw new Error('請先完成教師 Google Workspace 授權登入後再執行轉存。');
  }

  const pendingItems = items.filter((item) =>
    isSignaturePendingOffload(item.signatureDataUrl),
  );
  if (pendingItems.length === 0) {
    return {archivedCount: 0, savedBytes: 0, failedCount: 0, errors: []};
  }

  const updates: SignatureReferenceUpdateItem[] = [];
  const errors: string[] = [];
  let savedBytes = 0;

  if (target === 'sheet') {
    const cleanSheetId = extractSpreadsheetId(spreadsheetId || '');
    if (!cleanSheetId) {
      throw new Error('請先填入有效的目標 Google Sheet 連結或試算表 ID。');
    }
    const desiredTab =
      (sheetTabName || '').trim() || DEFAULT_SIGNATURE_SHEET_TAB;
    const resolvedTab = await ensureSignatureSheetTabExists(
      cleanSheetId,
      desiredTab,
      accessToken,
    );

    const CHUNK_SIZE = 20;
    for (let i = 0; i < pendingItems.length; i += CHUNK_SIZE) {
      const chunk = pendingItems.slice(i, i + CHUNK_SIZE);
      try {
        await upsertSignaturesToSheetTab(
          cleanSheetId,
          resolvedTab,
          accessToken,
          chunk.map((item) => ({
            checkinId: item.checkinId,
            audience: item.audience,
            meetingId: item.meetingId,
            meetingTitle: item.meetingTitle,
            signerName: item.signerName,
            signerMeta: item.signerMeta,
            attendanceStatus: item.attendanceStatus,
            checkedInAtMs: item.checkedInAtMs,
            storageMode: 'sheet',
            signatureDataUrl: item.signatureDataUrl,
          })),
        );
        for (const item of chunk) {
          const ref = buildSheetSignatureRef(
            cleanSheetId,
            resolvedTab,
            item.checkinId,
          );
          updates.push({
            checkinId: item.checkinId,
            audience: item.audience,
            signatureDataUrl: ref,
            signatureStorageType: 'sheet',
            signatureDriveFileId: '',
            signatureSheetId: cleanSheetId,
            signatureSheetTab: resolvedTab,
          });
          savedBytes += Math.max(0, item.signatureDataUrl.length - ref.length);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '寫入 Google Sheet 失敗';
        errors.push(`批次第 ${i + 1}~${i + chunk.length} 筆：${msg}`);
      }
      onProgress?.(Math.min(i + chunk.length, pendingItems.length), pendingItems.length);
    }
  } else {
    const folder =
      (driveFolderName || '').trim() || DEFAULT_SIGNATURE_DRIVE_FOLDER;
    for (let i = 0; i < pendingItems.length; i++) {
      const item = pendingItems[i];
      try {
        const uploaded = await uploadSignatureImageToDrive(
          item.signatureDataUrl,
          accessToken,
          {
            meetingTitle: item.meetingTitle,
            meetingId: item.meetingId,
            signerLabel: item.signerName,
            folderName: folder,
          },
        );
        updates.push({
          checkinId: item.checkinId,
          audience: item.audience,
          signatureDataUrl: uploaded.directImageUrl,
          signatureStorageType: 'drive',
          signatureDriveFileId: uploaded.fileId,
          signatureSheetId: '',
          signatureSheetTab: '',
        });
        savedBytes += Math.max(
          0,
          item.signatureDataUrl.length - uploaded.directImageUrl.length,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : '上傳 Google Drive 失敗';
        errors.push(`${item.signerName}：${msg}`);
      }
      onProgress?.(i + 1, pendingItems.length);
    }
  }

  if (updates.length > 0) {
    await batchUpdateCheckinSignatureReferencesForAdmin(updates, scope);
  }

  return {
    archivedCount: updates.length,
    savedBytes,
    failedCount: pendingItems.length - updates.length,
    errors,
  };
}
