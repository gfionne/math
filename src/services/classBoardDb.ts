import {
  ClassBoardCategory,
  ClassBoardItem,
  SpreadsheetTabInfo,
} from '../types/journal';

export const DEFAULT_CLASS_BOARD_TAB_NAME = 'ClassBoard';

export const CLASS_BOARD_CATEGORIES: readonly ClassBoardCategory[] = [
  '聯絡簿',
  '最新消息',
  '行事曆',
  '檔案下載',
] as const;

export const CLASS_BOARD_HEADERS = [
  'Id',
  'Category',
  'Title',
  'Date',
  'EndDate',
  'Summary',
  'Content',
  'FileUrl',
  'FileLabel',
  'IsPinned',
  'IsPublished',
  'UpdatedAt',
] as const;

const CLASS_BOARD_CACHE_PREFIX = 'pesmath_classboard_cache_v1_';

function escapeA1SheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

function normalizeHeaderKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function parseBool(val: unknown, fallback = false): boolean {
  if (typeof val === 'boolean') return val;
  const s = String(val ?? '')
    .trim()
    .toLowerCase();
  if (!s) return fallback;
  return s === 'true' || s === '1' || s === 'yes' || s === '是';
}

export function normalizeClassBoardCategory(raw: unknown): ClassBoardCategory {
  const s = String(raw ?? '').trim();
  if (s === '聯絡簿' || s.toLowerCase() === 'homework' || s.toLowerCase() === 'agenda') {
    return '聯絡簿';
  }
  if (s === '最新消息' || s.toLowerCase() === 'news' || s === '公告') {
    return '最新消息';
  }
  if (s === '行事曆' || s.toLowerCase() === 'calendar' || s === '日程') {
    return '行事曆';
  }
  if (s === '檔案下載' || s.toLowerCase() === 'files' || s.toLowerCase() === 'download' || s === '資源下載') {
    return '檔案下載';
  }
  return '最新消息';
}

export function isClassBoardTabName(tabName: string): boolean {
  const norm = tabName.trim().toLowerCase();
  return (
    norm === 'classboard' ||
    norm === 'class_board' ||
    norm === '班網' ||
    norm === '班級網站'
  );
}

export function findClassBoardTab(
  tabs: SpreadsheetTabInfo[],
  preferredTabName?: string,
): SpreadsheetTabInfo | undefined {
  if (preferredTabName) {
    const exact = tabs.find(
      (t) => t.title.toLowerCase() === preferredTabName.trim().toLowerCase(),
    );
    if (exact) return exact;
  }
  return tabs.find((t) => isClassBoardTabName(t.title));
}

export function classBoardItemToRow(item: ClassBoardItem): string[] {
  return [
    item.id,
    item.category,
    item.title,
    item.date,
    item.endDate || '',
    item.summary,
    item.content,
    item.fileUrl || '',
    item.fileLabel || '',
    item.isPinned ? 'TRUE' : 'FALSE',
    item.isPublished ? 'TRUE' : 'FALSE',
    item.updatedAt || new Date().toISOString().slice(0, 10),
  ];
}

function buildHeaderMap(headerRow: unknown[]): Record<string, number> {
  const map: Record<string, number> = {};
  headerRow.forEach((cell, idx) => {
    const norm = normalizeHeaderKey(String(cell ?? ''));
    if (norm) map[norm] = idx;
  });
  return map;
}

function rowToClassBoardItem(
  row: unknown[],
  headerMap: Record<string, number>,
  rowIndex: number,
): ClassBoardItem | null {
  const getCell = (keys: string[]): string => {
    for (const k of keys) {
      const idx = headerMap[k];
      if (idx !== undefined && row[idx] !== undefined && row[idx] !== null) {
        return String(row[idx]).trim();
      }
    }
    return '';
  };

  const title = getCell(['title', '標題', '項目名稱']);
  if (!title) return null;

  const rawId = getCell(['id', '代碼']);
  const id = rawId || `cb-${rowIndex}`;
  const category = normalizeClassBoardCategory(
    getCell(['category', '分類', '類別']),
  );
  const date =
    getCell(['date', '日期', 'startDate', '發布日期']) ||
    new Date().toISOString().slice(0, 10);

  const isPinned = parseBool(getCell(['ispinned', '置頂', '精選']), false);

  return {
    id,
    category,
    title,
    date,
    endDate: getCell(['enddate', '結束日期']) || undefined,
    summary: getCell(['summary', '摘要', '簡述']),
    content: getCell(['content', '內容', '詳情']),
    fileUrl: getCell(['fileurl', '連結', '檔案連結', '下載連結']) || undefined,
    fileLabel: getCell(['filelabel', '檔案名稱', '按鈕文字']) || undefined,
    isPinned,
    isPublished: parseBool(getCell(['ispublished', '公開', '發布']), true) || isPinned,
    updatedAt: getCell(['updatedat', '更新日期']) || date,
    rowIndex,
  };
}

export function sortClassBoardItems(items: ClassBoardItem[]): ClassBoardItem[] {
  return [...items].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    const dateCompare = (b.date || '').localeCompare(a.date || '');
    if (dateCompare !== 0) return dateCompare;
    return (b.rowIndex ?? 0) - (a.rowIndex ?? 0);
  });
}

export function readLocalClassBoardCache(
  spreadsheetId: string,
): ClassBoardItem[] | null {
  if (!spreadsheetId) return null;
  try {
    const raw = localStorage.getItem(
      `${CLASS_BOARD_CACHE_PREFIX}${spreadsheetId}`,
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ClassBoardItem[]) : null;
  } catch {
    return null;
  }
}

export function writeLocalClassBoardCache(
  spreadsheetId: string,
  items: ClassBoardItem[],
): void {
  if (!spreadsheetId) return;
  try {
    localStorage.setItem(
      `${CLASS_BOARD_CACHE_PREFIX}${spreadsheetId}`,
      JSON.stringify(items),
    );
  } catch {
    // ignore storage errors
  }
}

export async function fetchClassBoardFromSheetsApi(
  spreadsheetId: string,
  tabName: string,
  accessToken: string,
): Promise<ClassBoardItem[]> {
  const range = encodeURIComponent(`${escapeA1SheetName(tabName)}!A1:L1000`);
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values/${range}`,
    {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `讀取班網試算表資料失敗 (${res.status})`,
    );
  }
  const data = await res.json();
  const values: unknown[][] = data.values || [];
  if (values.length < 2) return [];
  const headerMap = buildHeaderMap(values[0]);
  const items: ClassBoardItem[] = [];
  for (let i = 1; i < values.length; i++) {
    const parsed = rowToClassBoardItem(values[i], headerMap, i + 1);
    if (parsed) items.push(parsed);
  }
  return sortClassBoardItems(items);
}

export async function fetchClassBoardFromPublicGviz(
  spreadsheetId: string,
  tabName: string = DEFAULT_CLASS_BOARD_TAB_NAME,
): Promise<ClassBoardItem[]> {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId,
  )}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(tabName)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let res: Response;
  try {
    res = await fetch(url, {cache: 'no-store', signal: controller.signal});
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    return [];
  }
  const text = await res.text();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) return [];
  const json = JSON.parse(text.slice(start, end + 1));
  if (json.status === 'error') return [];

  const cols: Array<{label?: string; id?: string}> = json.table?.cols || [];
  const rows: Array<{c: Array<{v: unknown; f?: string} | null>}> =
    json.table?.rows || [];
  const headerLabels = cols.map((c) => c.label || c.id || '');
  const hasExplicitHeaders = headerLabels.some((h) =>
    ['id', 'title', 'category', '標題', '分類'].includes(normalizeHeaderKey(h)),
  );

  let dataRows = rows.map((r) =>
    (r.c || []).map((cell) => (cell ? cell.f ?? cell.v ?? '' : '')),
  );
  let headerMap: Record<string, number>;
  if (hasExplicitHeaders) {
    headerMap = buildHeaderMap(headerLabels);
  } else if (dataRows.length > 0) {
    headerMap = buildHeaderMap(dataRows[0]);
    dataRows = dataRows.slice(1);
  } else {
    return [];
  }

  const items: ClassBoardItem[] = [];
  dataRows.forEach((row, idx) => {
    const parsed = rowToClassBoardItem(row, headerMap, idx + 2);
    if (parsed) items.push(parsed);
  });
  return sortClassBoardItems(items);
}

export async function ensureClassBoardTabExists(
  spreadsheetId: string,
  existingTabs: SpreadsheetTabInfo[],
  accessToken: string,
  seedItems: ClassBoardItem[] = [],
  preferredTabName: string = DEFAULT_CLASS_BOARD_TAB_NAME,
): Promise<{tabs: SpreadsheetTabInfo[]; tabName: string}> {
  const found = findClassBoardTab(existingTabs, preferredTabName);
  if (found) {
    return {tabs: existingTabs, tabName: found.title};
  }

  const targetTitle = preferredTabName.trim() || DEFAULT_CLASS_BOARD_TAB_NAME;
  const addRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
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
                title: targetTitle,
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
      errBody?.error?.message || `建立 ClassBoard 班網分頁失敗 (${addRes.status})`,
    );
  }
  const addJson = await addRes.json();
  const addedProps = addJson?.replies?.[0]?.addSheet?.properties;
  const nextTabs = addedProps
    ? [...existingTabs, {sheetId: addedProps.sheetId, title: addedProps.title}]
    : existingTabs;

  const rows = [
    [...CLASS_BOARD_HEADERS],
    ...seedItems.map((item) => classBoardItemToRow(item)),
  ];
  const range = encodeURIComponent(
    `${escapeA1SheetName(targetTitle)}!A1:L${rows.length}`,
  );
  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values/${range}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({values: rows}),
    },
  );
  if (!writeRes.ok) {
    const errBody = await writeRes.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `寫入班網初始資料失敗 (${writeRes.status})`,
    );
  }

  return {tabs: nextTabs, tabName: targetTitle};
}

export async function appendClassBoardItemToSheet(
  spreadsheetId: string,
  tabName: string,
  item: ClassBoardItem,
  accessToken: string,
): Promise<void> {
  const range = encodeURIComponent(`${escapeA1SheetName(tabName)}!A:L`);
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({values: [classBoardItemToRow(item)]}),
    },
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `新增班網項目失敗 (${res.status})`,
    );
  }
}

export async function updateClassBoardItemInSheet(
  spreadsheetId: string,
  tabName: string,
  rowIndex: number,
  item: ClassBoardItem,
  accessToken: string,
): Promise<void> {
  const range = encodeURIComponent(
    `${escapeA1SheetName(tabName)}!A${rowIndex}:L${rowIndex}`,
  );
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values/${range}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({values: [classBoardItemToRow(item)]}),
    },
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `更新班網項目失敗 (${res.status})`,
    );
  }
}

export async function deleteClassBoardItemFromSheet(
  spreadsheetId: string,
  sheetId: number,
  rowIndex: number,
  accessToken: string,
): Promise<void> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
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
            deleteDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: rowIndex - 1,
                endIndex: rowIndex,
              },
            },
          },
        ],
      }),
    },
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `刪除班網項目失敗 (${res.status})`,
    );
  }
}
