import {
  JournalPost,
  PostStatus,
  SiteSettings,
  SpreadsheetMeta,
  SpreadsheetTabInfo,
} from '../types/journal';
import {
  normalizeAcademicYear,
  normalizeDriveImageUrl,
} from '../utils/postFormatting';
import {isAssessmentTabName} from './assessmentDb';
import {isInteractiveTopicsTabName} from './interactiveTopicsDb';
import {
  DEFAULT_SITE_PRIMARY_COLOR,
  DEFAULT_SITE_TEMPLATE,
  normalizeHexColor,
  normalizeSiteTemplate,
} from '../config/siteConfig';
import {sanitizeRichInlineHtml} from '../utils/richInlineText';

export const SETTINGS_TAB_NAME = 'Settings';

export const SHEET_HEADERS = [
  'Slug',
  'Title',
  'Summary',
  'Content',
  'Category',
  'AcademicYear',
  'PublishedAt',
  'Author',
  'IsFeatured',
  'Status',
  'CoverImageUrl',
  'EmbedUrl',
  'EmbedLabel',
] as const;

/**
 * Extracts a Google Spreadsheet ID from either a raw ID or a full Google Sheets URL.
 */
export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return trimmed;
}

function escapeA1SheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

function postToRow(post: JournalPost): string[] {
  return [
    post.slug,
    post.title,
    post.summary,
    post.content,
    post.category,
    normalizeAcademicYear(post.academicYear) || post.academicYear,
    post.publishedAt,
    post.author,
    post.isFeatured ? 'TRUE' : 'FALSE',
    post.status,
    post.coverImageUrl ? normalizeDriveImageUrl(post.coverImageUrl) : '',
    post.embedUrl || '',
    post.embedLabel || '',
  ];
}

function normalizeHeaderKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function parseBool(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  const s = String(val ?? '')
    .trim()
    .toLowerCase();
  return s === 'true' || s === '1' || s === 'yes' || s === '是';
}

function parseStatus(val: unknown): PostStatus {
  const s = String(val ?? '')
    .trim()
    .toLowerCase();
  if (s === 'draft' || s === '草稿') return 'Draft';
  if (
    s === 'restricted' ||
    s === '校內限定' ||
    s === '社群限定' ||
    s === '限校內' ||
    s === 'locked'
  ) {
    return 'Restricted';
  }
  return 'Published';
}

function rowToPost(
  row: unknown[],
  headerMap: Record<string, number>,
  rowIndex: number,
): JournalPost | null {
  const getCell = (keys: string[]): string => {
    for (const k of keys) {
      const idx = headerMap[k];
      if (idx !== undefined && row[idx] !== undefined && row[idx] !== null) {
        return String(row[idx]).trim();
      }
    }
    return '';
  };

  const title = getCell(['title', '標題', '文章標題']);
  if (!title) return null;

  const rawSlug = getCell(['slug', '代碼', 'id']);
  const slug =
    rawSlug ||
    `post-${rowIndex}-${title
      .slice(0, 12)
      .replace(/\s+/g, '-')
      .toLowerCase()}`;

  const rawCover = getCell(['coverimageurl', '封面圖片', 'cover']);
  const coverImageUrl = rawCover
    ? normalizeDriveImageUrl(rawCover)
    : undefined;

  return {
    slug,
    title,
    summary: getCell(['summary', '摘要', '簡介']),
    content: getCell(['content', '內文', '本文', 'markdown']),
    category: getCell(['category', '分類', '類別']) || '領域會議',
    academicYear:
      normalizeAcademicYear(getCell(['academicyear', '學年度', '年度'])) ||
      '113 學年度',
    publishedAt: getCell(['publishedat', '發布日期', '日期']) || '2025-01-01',
    author: getCell(['author', '作者', '發布者']) || '數學領域社群',
    isFeatured: parseBool(getCell(['isfeatured', '精選', '置頂'])),
    status: parseStatus(getCell(['status', '狀態'])),
    coverImageUrl,
    embedUrl: getCell(['embedurl', '嵌入連結', '資源連結']) || undefined,
    embedLabel: getCell(['embedlabel', '嵌入標題', '資源說明']) || undefined,
    rowIndex,
  };
}

function buildHeaderMap(headerRow: unknown[]): Record<string, number> {
  const map: Record<string, number> = {};
  headerRow.forEach((cell, idx) => {
    const norm = normalizeHeaderKey(String(cell ?? ''));
    if (norm) map[norm] = idx;
  });
  return map;
}

function deduplicatePostSlugs(posts: JournalPost[]): JournalPost[] {
  const seen = new Set<string>();
  return posts.map((post, idx) => {
    let uniqueSlug = post.slug;
    if (seen.has(uniqueSlug)) {
      const suffixBase = post.rowIndex ? `r${post.rowIndex}` : `${idx + 1}`;
      let candidate = `${post.slug}-${suffixBase}`;
      let counter = 2;
      while (seen.has(candidate)) {
        candidate = `${post.slug}-${suffixBase}-${counter}`;
        counter++;
      }
      uniqueSlug = candidate;
    }
    seen.add(uniqueSlug);
    return uniqueSlug === post.slug ? post : {...post, slug: uniqueSlug};
  });
}

/**
 * Fetches spreadsheet metadata (title and actual tab names) via Google Sheets API v4.
 * Never assumes the first tab is named 'Sheet1'.
 */
export async function fetchSpreadsheetMeta(
  spreadsheetId: string,
  accessToken: string,
): Promise<SpreadsheetMeta> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title)`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `讀取試算表結構失敗 (${res.status})`,
    );
  }

  const data = await res.json();
  const tabs = (data.sheets || []).map((s: any) => ({
    sheetId: s.properties.sheetId as number,
    title: s.properties.title as string,
  }));

  if (tabs.length === 0) {
    throw new Error('試算表中沒有任何工作表分頁。');
  }

  const preferred =
    tabs.find((t: {title: string}) => t.title.toLowerCase() === 'posts') ||
    tabs.find(
      (t: {title: string}) =>
        t.title.toLowerCase() !== SETTINGS_TAB_NAME.toLowerCase() &&
        t.title.toLowerCase() !== 'resources' &&
        !isInteractiveTopicsTabName(t.title) &&
        !isAssessmentTabName(t.title),
    ) ||
    tabs[0];

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || '未命名試算表',
    tabs,
    activeTab: preferred.title,
  };
}

/**
 * Fetches all journal posts from a connected Google Sheet via Sheets API v4.
 */
export async function fetchPostsFromSheetsApi(
  spreadsheetId: string,
  tabName: string,
  accessToken: string,
): Promise<JournalPost[]> {
  const range = encodeURIComponent(`${escapeA1SheetName(tabName)}!A1:M1000`);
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
      errBody?.error?.message || `無法讀取工作表資料 (${res.status})`,
    );
  }

  const data = await res.json();
  const values: unknown[][] = data.values || [];
  if (values.length < 2) {
    return [];
  }

  const headerMap = buildHeaderMap(values[0]);
  const posts: JournalPost[] = [];
  for (let i = 1; i < values.length; i++) {
    const parsed = rowToPost(values[i], headerMap, i + 1);
    if (parsed) posts.push(parsed);
  }
  return deduplicatePostSlugs(posts);
}

/**
 * Creates a brand-new Google Sheet database and seeds it with starter journal posts.
 */
export async function createAndSeedJournalSheet(
  accessToken: string,
  seedPosts: JournalPost[],
  title = 'PesMath 數學教學社群資料庫',
): Promise<{meta: SpreadsheetMeta; posts: JournalPost[]}> {
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {title},
      sheets: [
        {
          properties: {
            title: 'Posts',
            gridProperties: {frozenRowCount: 1},
          },
        },
      ],
    }),
  });

  if (!createRes.ok) {
    const errBody = await createRes.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `建立 Google Sheet 失敗 (${createRes.status})`,
    );
  }

  const created = await createRes.json();
  const spreadsheetId: string = created.spreadsheetId;
  const tabId: number = created.sheets?.[0]?.properties?.sheetId ?? 0;

  // Strip bundled local data-URL/asset hashes for clean portable spreadsheet URLs if needed
  const rows = [
    [...SHEET_HEADERS],
    ...seedPosts.map((p) =>
      postToRow({
        ...p,
        coverImageUrl:
          p.coverImageUrl && p.coverImageUrl.startsWith('data:')
            ? ''
            : p.coverImageUrl,
      }),
    ),
  ];

  const writeRange = encodeURIComponent(`'Posts'!A1:M${rows.length}`);
  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values/${writeRange}?valueInputOption=USER_ENTERED`,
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
      errBody?.error?.message || `寫入示範文章資料失敗 (${writeRes.status})`,
    );
  }

  const meta: SpreadsheetMeta = {
    spreadsheetId,
    title,
    tabs: [{sheetId: tabId, title: 'Posts'}],
    activeTab: 'Posts',
  };

  const posts = await fetchPostsFromSheetsApi(
    spreadsheetId,
    'Posts',
    accessToken,
  );
  return {meta, posts};
}

/**
 * Creates a personal Google Sheet for a teacher website with Posts, ClassBoard, and Settings tabs pre-seeded,
 * and attempts to grant public read-only link sharing so students/parents can browse without logging in.
 */
export async function createAndSeedTeacherSiteSheet(
  accessToken: string,
  options: {
    siteTitle: string;
    siteSubtitle: string;
    heroHeading: string;
    heroDescription: string;
    sitePrimaryColor: string;
    siteTemplate?: string;
    seedPosts: JournalPost[];
    seedClassBoardRows: string[][];
    classBoardHeaders: readonly string[];
  },
): Promise<{
  meta: SpreadsheetMeta;
  posts: JournalPost[];
  publicShareGranted: boolean;
}> {
  const sheetTitle = `${options.siteTitle} · 專屬雲端資料庫`;
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {title: sheetTitle},
      sheets: [
        {
          properties: {
            title: 'Posts',
            gridProperties: {frozenRowCount: 1},
          },
        },
        {
          properties: {
            title: 'ClassBoard',
            gridProperties: {frozenRowCount: 1},
          },
        },
        {
          properties: {
            title: SETTINGS_TAB_NAME,
            gridProperties: {frozenRowCount: 1},
          },
        },
      ],
    }),
  });

  if (!createRes.ok) {
    const errBody = await createRes.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `建立個人 Google Sheet 失敗 (${createRes.status})`,
    );
  }

  const created = await createRes.json();
  const spreadsheetId: string = created.spreadsheetId;
  const tabs: SpreadsheetTabInfo[] = (created.sheets || []).map((s: any) => ({
    sheetId: s.properties.sheetId as number,
    title: s.properties.title as string,
  }));

  const postRows = [
    [...SHEET_HEADERS],
    ...options.seedPosts.map((p) =>
      postToRow({
        ...p,
        coverImageUrl:
          p.coverImageUrl && p.coverImageUrl.startsWith('data:')
            ? ''
            : p.coverImageUrl,
      }),
    ),
  ];
  const classBoardRows = [
    [...options.classBoardHeaders],
    ...options.seedClassBoardRows,
  ];
  const settingsRows = [
    ['Key', 'Value'],
    ['siteTitle', options.siteTitle],
    ['siteSubtitle', options.siteSubtitle],
    ['heroHeading', options.heroHeading],
    ['heroDescription', options.heroDescription],
    [
      'sitePrimaryColor',
      normalizeHexColor(options.sitePrimaryColor, DEFAULT_SITE_PRIMARY_COLOR),
    ],
    [
      'siteTemplate',
      normalizeSiteTemplate(options.siteTemplate, DEFAULT_SITE_TEMPLATE),
    ],
    ['autoDynamicTitle', 'TRUE'],
    ['autoTitleFromSheet', 'FALSE'],
  ];

  const batchWriteRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {range: `'Posts'!A1:M${postRows.length}`, values: postRows},
          {
            range: `'ClassBoard'!A1:L${classBoardRows.length}`,
            values: classBoardRows,
          },
          {
            range: `'${SETTINGS_TAB_NAME}'!A1:B${settingsRows.length}`,
            values: settingsRows,
          },
        ],
      }),
    },
  );

  if (!batchWriteRes.ok) {
    const errBody = await batchWriteRes.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `寫入教師網站初始範本資料失敗 (${batchWriteRes.status})`,
    );
  }

  let publicShareGranted = false;
  try {
    const permRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        spreadsheetId,
      )}/permissions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          role: 'reader',
          type: 'anyone',
        }),
      },
    );
    publicShareGranted = permRes.ok;
  } catch {
    publicShareGranted = false;
  }

  const meta: SpreadsheetMeta = {
    spreadsheetId,
    title: sheetTitle,
    tabs,
    activeTab: 'Posts',
  };
  const posts = await fetchPostsFromSheetsApi(
    spreadsheetId,
    'Posts',
    accessToken,
  );
  return {meta, posts, publicShareGranted};
}

/**
 * Appends a new post row to the connected Google Sheet.
 */
export async function appendPostToSheet(
  spreadsheetId: string,
  tabName: string,
  post: JournalPost,
  accessToken: string,
): Promise<void> {
  const range = encodeURIComponent(`${escapeA1SheetName(tabName)}!A:M`);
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
      body: JSON.stringify({
        values: [postToRow(post)],
      }),
    },
  );

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `新增文章至 Google Sheet 失敗 (${res.status})`,
    );
  }
}

/**
 * Batch appends multiple post rows to the connected Google Sheet in a single request.
 */
export async function batchAppendPostsToSheet(
  spreadsheetId: string,
  tabName: string,
  posts: JournalPost[],
  accessToken: string,
): Promise<void> {
  if (posts.length === 0) return;
  const range = encodeURIComponent(`${escapeA1SheetName(tabName)}!A:M`);
  const rows = posts.map((post) =>
    postToRow({
      ...post,
      coverImageUrl:
        post.coverImageUrl && post.coverImageUrl.startsWith('data:')
          ? ''
          : post.coverImageUrl,
    }),
  );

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
      body: JSON.stringify({
        values: rows,
      }),
    },
  );

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `批次寫入 Google Sheet 失敗 (${res.status})`,
    );
  }
}

/**
 * Updates an existing post row (1-based rowIndex) in the connected Google Sheet.
 */
export async function updatePostInSheet(
  spreadsheetId: string,
  tabName: string,
  rowIndex: number,
  post: JournalPost,
  accessToken: string,
): Promise<void> {
  const range = encodeURIComponent(
    `${escapeA1SheetName(tabName)}!A${rowIndex}:M${rowIndex}`,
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
      body: JSON.stringify({
        values: [postToRow(post)],
      }),
    },
  );

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `更新 Google Sheet 資料列失敗 (${res.status})`,
    );
  }
}

/**
 * Deletes a post row (1-based rowIndex) from the connected Google Sheet using batchUpdate.
 */
export async function deletePostFromSheet(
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
      errBody?.error?.message || `刪除 Google Sheet 資料列失敗 (${res.status})`,
    );
  }
}

/**
 * Public unauthenticated read via Google Visualization API (works on GitHub Pages
 * when the Google Sheet is shared as "Anyone with the link can view").
 */
async function fetchPublicGvizWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs: number = 12000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {...init, signal: controller.signal});
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('讀取公開 Google Sheet 逾時，請檢查網路後再試。');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPostsFromPublicGviz(
  spreadsheetId: string,
  tabName?: string,
): Promise<JournalPost[]> {
  const sheetParam = tabName ? `&sheet=${encodeURIComponent(tabName)}` : '';
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId,
  )}/gviz/tq?tqx=out:json&headers=1${sheetParam}`;

  const res = await fetchPublicGvizWithTimeout(url, {cache: 'no-store'});
  if (!res.ok) {
    throw new Error(
      `無法讀取公開試算表 (${res.status})，請確認試算表權限已設為「知道連結的任何人均可檢視」。`,
    );
  }

  const text = await res.text();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) {
    throw new Error('公開試算表回應格式無法解析，請確認試算表已公開分享。');
  }

  const json = JSON.parse(text.slice(start, end + 1));
  if (json.status === 'error') {
    throw new Error(json.errors?.[0]?.detailed_message || '讀取公開試算表錯誤');
  }

  const cols: Array<{label?: string; id?: string}> = json.table?.cols || [];
  const rows: Array<{c: Array<{v: unknown; f?: string} | null>}> =
    json.table?.rows || [];

  const headerLabels = cols.map((c) => c.label || c.id || '');
  const hasExplicitHeaderLabels = headerLabels.some((h) =>
    ['slug', 'title', '標題', '文章標題'].includes(normalizeHeaderKey(h)),
  );

  let dataRows = rows.map((r) =>
    (r.c || []).map((cell) => (cell ? cell.f ?? cell.v ?? '' : '')),
  );
  let headerMap: Record<string, number>;

  if (hasExplicitHeaderLabels) {
    headerMap = buildHeaderMap(headerLabels);
  } else if (dataRows.length > 0) {
    headerMap = buildHeaderMap(dataRows[0]);
    dataRows = dataRows.slice(1);
  } else {
    return [];
  }

  const posts: JournalPost[] = [];
  dataRows.forEach((row, idx) => {
    const parsed = rowToPost(row, headerMap, idx + 2);
    if (parsed) posts.push(parsed);
  });
  return deduplicatePostSlugs(posts);
}

export function exportPostsAsJson(posts: JournalPost[]): string {
  return JSON.stringify(
    posts.map(({rowIndex: _row, ...rest}) => rest),
    null,
    2,
  );
}

export function exportPostsAsCsv(posts: JournalPost[]): string {
  const escapeCsv = (val: string) => {
    const safe = val.replace(/"/g, '""');
    return `"${safe}"`;
  };
  const header = SHEET_HEADERS.map((h) => escapeCsv(h)).join(',');
  const lines = posts.map((p) =>
    postToRow(p)
      .map((cell) => escapeCsv(cell))
      .join(','),
  );
  return [header, ...lines].join('\n');
}

export function inferEmbedProvider(url?: string): {
  provider:
    | 'Google Drive'
    | 'Google Meet'
    | 'Google Forms'
    | 'Google Sheets'
    | '站內互動網頁'
    | 'External';
  domain: string;
} {
  if (!url) return {provider: 'External', domain: ''};
  const trimmed = url.trim();
  if (
    trimmed.startsWith('./') ||
    trimmed.startsWith('/') ||
    /\.html?(?:[?#].*)?$/i.test(trimmed)
  ) {
    try {
      const base =
        typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
      const parsed = new URL(trimmed, base);
      const isSameOrigin =
        typeof window === 'undefined' || parsed.origin === window.location.origin;
      if (isSameOrigin || trimmed.startsWith('./') || trimmed.startsWith('/')) {
        return {provider: '站內互動網頁', domain: 'Interactive HTML5'};
      }
    } catch {
      return {provider: '站內互動網頁', domain: 'Interactive HTML5'};
    }
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname;
    if (host.includes('drive.google.com')) {
      return {provider: 'Google Drive', domain: host};
    }
    if (host.includes('meet.google.com')) {
      return {provider: 'Google Meet', domain: host};
    }
    if (host.includes('docs.google.com')) {
      if (parsed.pathname.includes('/forms/')) {
        return {provider: 'Google Forms', domain: host};
      }
      if (parsed.pathname.includes('/spreadsheets/')) {
        return {provider: 'Google Sheets', domain: host};
      }
      return {provider: 'Google Drive', domain: host};
    }
    return {provider: 'External', domain: host};
  } catch {
    return {provider: 'External', domain: ''};
  }
}

function parseSettingsKeyValues(rows: unknown[][]): Partial<SiteSettings> | null {
  if (!rows || rows.length === 0) return null;
  const parsed: Partial<SiteSettings> = {};
  let hasAny = false;

  for (const row of rows) {
    const rawKey = String(row?.[0] ?? '')
      .trim()
      .toLowerCase();
    const rawVal = String(row?.[1] ?? '').trim();
    if (!rawKey || rawKey === 'key' || rawKey === '欄位') continue;

    if (rawKey === 'sitetitle' || rawKey === 'title' || rawKey === '網頁標題' || rawKey === '網站標題') {
      if (rawVal) {
        parsed.siteTitle = rawVal;
        hasAny = true;
      }
    } else if (rawKey === 'sitesubtitle' || rawKey === 'subtitle' || rawKey === '副標題') {
      if (rawVal) {
        parsed.siteSubtitle = rawVal;
        hasAny = true;
      }
    } else if (rawKey === 'heroheading' || rawKey === 'heading' || rawKey === '主標語') {
      if (rawVal) {
        parsed.heroHeading = rawVal;
        hasAny = true;
      }
    } else if (rawKey === 'herodescription' || rawKey === 'description' || rawKey === '網站簡介') {
      if (rawVal) {
        parsed.heroDescription = rawVal;
        hasAny = true;
      }
    } else if (
      rawKey === 'siteprimarycolor' ||
      rawKey === 'primarycolor' ||
      rawKey === 'themecolor' ||
      rawKey === '主題色' ||
      rawKey === '品牌主色' ||
      rawKey === '網站主色'
    ) {
      if (rawVal) {
        const normalized = normalizeHexColor(rawVal, '');
        if (normalized) {
          parsed.sitePrimaryColor = normalized;
          hasAny = true;
        }
      }
    } else if (
      rawKey === 'sitetemplate' ||
      rawKey === 'template' ||
      rawKey === '網頁模板' ||
      rawKey === '網站模板' ||
      rawKey === '整體模板'
    ) {
      if (rawVal) {
        parsed.siteTemplate = normalizeSiteTemplate(
          rawVal,
          DEFAULT_SITE_TEMPLATE,
        );
        hasAny = true;
      }
    } else if (rawKey === 'autodynamictitle') {
      parsed.autoDynamicTitle = parseBool(rawVal);
      hasAny = true;
    } else if (rawKey === 'autotitlefromsheet') {
      parsed.autoTitleFromSheet = parseBool(rawVal);
      hasAny = true;
    } else if (rawKey === 'footertitle' || rawKey === '頁尾標題') {
      parsed.footerTitle = sanitizeRichInlineHtml(rawVal, false).slice(0, 4000);
      hasAny = true;
    } else if (
      rawKey === 'footertitlecolor' ||
      rawKey === '頁尾標題顏色' ||
      rawKey === '頁尾標題色'
    ) {
      parsed.footerTitleColor = rawVal ? normalizeHexColor(rawVal, '') : '';
      hasAny = true;
    } else if (rawKey === 'footercopyright' || rawKey === '頁尾版權' || rawKey === '頁尾說明') {
      parsed.footerCopyright = sanitizeRichInlineHtml(rawVal, false).slice(0, 4000);
      hasAny = true;
    } else if (rawKey === 'footercontactemail' || rawKey === '頁尾信箱' || rawKey === '聯絡信箱') {
      parsed.footerContactEmail = rawVal.slice(0, 160);
      hasAny = true;
    } else if (rawKey === 'footerextranote' || rawKey === '頁尾補充' || rawKey === '頁尾備註') {
      parsed.footerExtraNote = sanitizeRichInlineHtml(rawVal, true).slice(0, 6000);
      hasAny = true;
    } else if (
      rawKey === 'customcategories' ||
      rawKey === '自訂分類' ||
      rawKey === '文章分類'
    ) {
      let list: string[] | null = null;
      if (rawVal.startsWith('[')) {
        try {
          const decoded = JSON.parse(rawVal);
          if (Array.isArray(decoded)) {
            list = decoded
              .map((item) => String(item ?? '').trim().slice(0, 40))
              .filter(Boolean);
          }
        } catch {
          list = null;
        }
      }
      if (list === null) {
        list = rawVal
          ? rawVal
              .split(/[,，、\n]+/)
              .map((item) => item.trim().slice(0, 40))
              .filter(Boolean)
          : [];
      }
      parsed.customCategories = Array.from(new Set(list)).slice(0, 30);
      hasAny = true;
    } else if (
      rawKey === 'customtopictags' ||
      rawKey === '數學單元標籤' ||
      rawKey === '資源標籤'
    ) {
      let list: string[] | null = null;
      if (rawVal.startsWith('[')) {
        try {
          const decoded = JSON.parse(rawVal);
          if (Array.isArray(decoded)) {
            list = decoded
              .map((item) => String(item ?? '').trim().slice(0, 40))
              .filter(Boolean);
          }
        } catch {
          list = null;
        }
      }
      if (list === null) {
        list = rawVal
          ? rawVal
              .split(/[,，、\n]+/)
              .map((item) => item.trim().slice(0, 40))
              .filter(Boolean)
          : [];
      }
      parsed.customTopicTags = Array.from(new Set(list)).slice(0, 30);
      hasAny = true;
    } else if (
      rawKey === 'custominteractivetags' ||
      rawKey === '互動專題標籤'
    ) {
      let list: string[] | null = null;
      if (rawVal.startsWith('[')) {
        try {
          const decoded = JSON.parse(rawVal);
          if (Array.isArray(decoded)) {
            list = decoded
              .map((item) => String(item ?? '').trim().slice(0, 40))
              .filter(Boolean);
          }
        } catch {
          list = null;
        }
      }
      if (list === null) {
        list = rawVal
          ? rawVal
              .split(/[,，、\n]+/)
              .map((item) => item.trim().slice(0, 40))
              .filter(Boolean)
          : [];
      }
      parsed.customInteractiveTags = Array.from(new Set(list)).slice(0, 30);
      hasAny = true;
    }
  }

  return hasAny ? parsed : null;
}

/**
 * Reads optional site settings (SiteTitle, SiteSubtitle, etc.) from a 'Settings' tab via Sheets API v4.
 */
export async function fetchSiteSettingsFromSheetsApi(
  spreadsheetId: string,
  tabs: SpreadsheetTabInfo[],
  accessToken: string,
): Promise<Partial<SiteSettings> | null> {
  const settingsTab = tabs.find(
    (t) => t.title.toLowerCase() === SETTINGS_TAB_NAME.toLowerCase(),
  );
  if (!settingsTab) return null;

  try {
    const range = encodeURIComponent(`${escapeA1SheetName(settingsTab.title)}!A1:B30`);
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId,
      )}/values/${range}`,
      {
        headers: {Authorization: `Bearer ${accessToken}`},
      },
    );
    if (!res.ok) return null;
    const data = await res.json();
    return parseSettingsKeyValues(data.values || []);
  } catch {
    return null;
  }
}

/**
 * Reads optional site settings from a public Google Sheet's 'Settings' tab via GViz.
 * Gracefully returns null if no Settings tab exists.
 */
export async function fetchSiteSettingsFromPublicGviz(
  spreadsheetId: string,
): Promise<Partial<SiteSettings> | null> {
  try {
    const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
      spreadsheetId,
    )}/gviz/tq?tqx=out:json&headers=0&sheet=${encodeURIComponent(
      SETTINGS_TAB_NAME,
    )}`;
    const res = await fetchPublicGvizWithTimeout(url, {cache: 'no-store'});
    if (!res.ok) return null;
    const text = await res.text();
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end === -1) return null;
    const json = JSON.parse(text.slice(start, end + 1));
    if (json.status === 'error') return null;

    const cols: Array<{label?: string; id?: string}> = json.table?.cols || [];
    const rows: Array<{c: Array<{v: unknown; f?: string} | null>}> =
      json.table?.rows || [];
    const dataRows = rows.map((r) =>
      (r.c || []).map((cell) => (cell ? cell.f ?? cell.v ?? '' : '')),
    );
    const headerRow = cols.map((c) => c.label || c.id || '');
    return parseSettingsKeyValues([headerRow, ...dataRows]);
  } catch {
    return null;
  }
}

/**
 * Saves site title and branding settings to a 'Settings' tab inside the connected Google Sheet.
 * Creates the 'Settings' tab automatically if it does not exist yet.
 */
export async function saveSiteSettingsToSheet(
  spreadsheetId: string,
  settings: SiteSettings,
  existingTabs: SpreadsheetTabInfo[],
  accessToken: string,
): Promise<SpreadsheetTabInfo[]> {
  let updatedTabs = [...existingTabs];
  const hasSettingsTab = updatedTabs.some(
    (t) => t.title.toLowerCase() === SETTINGS_TAB_NAME.toLowerCase(),
  );

  const fetchWithTimeout = async (
    input: string,
    init: RequestInit,
  ): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      return await fetch(input, {...init, signal: controller.signal});
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('連線 Google Sheets 逾時，請檢查網路後再試。');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  if (!hasSettingsTab) {
    const addRes = await fetchWithTimeout(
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
                  title: SETTINGS_TAB_NAME,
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
        errBody?.error?.message || `建立 Settings 設定分頁失敗 (${addRes.status})`,
      );
    }
    const addJson = await addRes.json();
    const addedProps = addJson?.replies?.[0]?.addSheet?.properties;
    if (addedProps) {
      updatedTabs.push({
        sheetId: addedProps.sheetId,
        title: addedProps.title,
      });
    }
  }

  const targetTabName =
    updatedTabs.find(
      (t) => t.title.toLowerCase() === SETTINGS_TAB_NAME.toLowerCase(),
    )?.title || SETTINGS_TAB_NAME;

  const rows = [
    ['Key', 'Value'],
    ['siteTitle', settings.siteTitle],
    ['siteSubtitle', settings.siteSubtitle],
    ['heroHeading', settings.heroHeading],
    ['heroDescription', settings.heroDescription],
    [
      'sitePrimaryColor',
      normalizeHexColor(settings.sitePrimaryColor, DEFAULT_SITE_PRIMARY_COLOR),
    ],
    [
      'siteTemplate',
      normalizeSiteTemplate(settings.siteTemplate, DEFAULT_SITE_TEMPLATE),
    ],
    ['autoDynamicTitle', settings.autoDynamicTitle ? 'TRUE' : 'FALSE'],
    ['autoTitleFromSheet', settings.autoTitleFromSheet ? 'TRUE' : 'FALSE'],
    ...(settings.footerTitle !== undefined
      ? [['footerTitle', sanitizeRichInlineHtml(settings.footerTitle, false).slice(0, 4000)]]
      : []),
    ['footerTitleColor', normalizeHexColor(settings.footerTitleColor, '')],
    ...(settings.footerCopyright !== undefined
      ? [['footerCopyright', sanitizeRichInlineHtml(settings.footerCopyright, false).slice(0, 4000)]]
      : []),
    ...(settings.footerContactEmail !== undefined
      ? [['footerContactEmail', settings.footerContactEmail.trim().slice(0, 160)]]
      : []),
    ...(settings.footerExtraNote !== undefined
      ? [['footerExtraNote', sanitizeRichInlineHtml(settings.footerExtraNote, true).slice(0, 6000)]]
      : []),
    ...(settings.customCategories !== undefined
      ? [
          [
            'customCategories',
            JSON.stringify(
              Array.from(
                new Set(
                  settings.customCategories
                    .map((c) => String(c).trim().slice(0, 40))
                    .filter(Boolean),
                ),
              ).slice(0, 30),
            ),
          ],
        ]
      : []),
    ...(settings.customTopicTags !== undefined
      ? [
          [
            'customTopicTags',
            JSON.stringify(
              Array.from(
                new Set(
                  settings.customTopicTags
                    .map((c) => String(c).trim().slice(0, 40))
                    .filter(Boolean),
                ),
              ).slice(0, 30),
            ),
          ],
        ]
      : []),
    ...(settings.customInteractiveTags !== undefined
      ? [
          [
            'customInteractiveTags',
            JSON.stringify(
              Array.from(
                new Set(
                  settings.customInteractiveTags
                    .map((c) => String(c).trim().slice(0, 40))
                    .filter(Boolean),
                ),
              ).slice(0, 30),
            ),
          ],
        ]
      : []),
  ];

  const range = encodeURIComponent(`${escapeA1SheetName(targetTabName)}!A1:B${rows.length}`);
  const writeRes = await fetchWithTimeout(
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
      errBody?.error?.message || `寫入 Settings 分頁失敗 (${writeRes.status})`,
    );
  }

  return updatedTabs;
}
