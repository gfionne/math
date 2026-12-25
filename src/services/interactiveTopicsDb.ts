import {
  InteractiveTopic,
  ResourceGradeBand,
  SpreadsheetTabInfo,
} from '../types/journal';

export const INTERACTIVE_TOPICS_TAB_NAME = 'InteractiveTopics';

export const INTERACTIVE_TOPIC_SHEET_HEADERS = [
  'Id',
  'Title',
  'Category',
  'GradeBand',
  'Kicker',
  'Summary',
  'Content',
  'TopicUrl',
  'ActionLabel',
  'CoverImageUrl',
  'Author',
  'PublishedAt',
  'IsPublic',
  'IsFeatured',
  'BuiltInKind',
  'HtmlCode',
  'Tags',
] as const;

export const MAX_INTERACTIVE_TOPIC_HTML_LENGTH = 48000;

const LOCAL_TOPICS_STORAGE_PREFIX = 'pesmath_interactive_topics_v1';

function escapeA1SheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

function normalizeHeaderKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function parseBool(val: unknown, defaultVal = false): boolean {
  if (val === undefined || val === null || String(val).trim() === '') {
    return defaultVal;
  }
  if (typeof val === 'boolean') return val;
  const s = String(val).trim().toLowerCase();
  if (s === 'false' || s === '0' || s === 'no' || s === '否') return false;
  return s === 'true' || s === '1' || s === 'yes' || s === '是';
}

function parseGradeBand(raw: string): ResourceGradeBand {
  const s = raw.trim();
  if (s.includes('低') || s.includes('1-2') || s.includes('一二')) {
    return '低年級 (1-2)';
  }
  if (s.includes('中') || s.includes('3-4') || s.includes('三四')) {
    return '中年級 (3-4)';
  }
  if (s.includes('高') || s.includes('5-6') || s.includes('五六')) {
    return '高年級 (5-6)';
  }
  return '跨年級通用';
}

function topicToRow(topic: InteractiveTopic): string[] {
  return [
    topic.id,
    topic.title,
    topic.category,
    topic.gradeBand,
    topic.kicker,
    topic.summary,
    topic.content || '',
    topic.topicUrl,
    topic.actionLabel || '開啟互動專題',
    topic.coverImageUrl || '',
    topic.author,
    topic.publishedAt,
    topic.isPublic || topic.isFeatured ? 'TRUE' : 'FALSE',
    topic.isFeatured ? 'TRUE' : 'FALSE',
    topic.builtInKind || '',
    topic.htmlCode || '',
    topic.tags || '',
  ];
}

function getColumnLetter(colIndexZeroBased: number): string {
  let n = colIndexZeroBased + 1;
  let col = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col || 'A';
}

function getTopicFieldForNormalizedHeader(
  topic: InteractiveTopic,
  normHeader: string,
): string | null {
  if (['id', '代碼', 'slug'].includes(normHeader)) return topic.id;
  if (['title', '專題標題', '標題', '名稱'].includes(normHeader)) return topic.title;
  if (['category', '分類', '專題分類', '類別'].includes(normHeader)) {
    return topic.category;
  }
  if (['gradeband', '年段', '適用年段', '年級'].includes(normHeader)) {
    return topic.gradeBand;
  }
  if (['kicker', '副標題', '亮點', '關鍵標籤'].includes(normHeader)) {
    return topic.kicker;
  }
  if (['summary', '摘要', '簡介', '說明'].includes(normHeader)) {
    return topic.summary;
  }
  if (['content', '導引', '課程說明', '內文'].includes(normHeader)) {
    return topic.content || '';
  }
  if (['topicurl', '專題網址', '互動網址', '網址', '連結', 'url'].includes(normHeader)) {
    return topic.topicUrl;
  }
  if (['actionlabel', '按鈕文字', '動作標籤'].includes(normHeader)) {
    return topic.actionLabel || '開啟互動專題';
  }
  if (['coverimageurl', '封面圖片', '封面網址'].includes(normHeader)) {
    return topic.coverImageUrl || '';
  }
  if (['author', '設計者', '作者', '提供者'].includes(normHeader)) {
    return topic.author;
  }
  if (['publishedat', '發布日期', '更新日期', '日期'].includes(normHeader)) {
    return topic.publishedAt;
  }
  if (['ispublic', '公開', '對外公開'].includes(normHeader)) {
    return topic.isPublic || topic.isFeatured ? 'TRUE' : 'FALSE';
  }
  if (['isfeatured', '精選', '全部精選', '置頂'].includes(normHeader)) {
    return topic.isFeatured ? 'TRUE' : 'FALSE';
  }
  if (['builtinkind', '內建類型'].includes(normHeader)) {
    return topic.builtInKind || '';
  }
  if (['htmlcode', 'html', 'html程式碼', '網頁程式', '網頁程式碼'].includes(normHeader)) {
    return topic.htmlCode || '';
  }
  if (['tags', 'tag', '標籤', '專題標籤'].includes(normHeader)) {
    return topic.tags || '';
  }
  return null;
}

function topicToAlignedRow(
  topic: InteractiveTopic,
  headerRow?: unknown[],
): string[] {
  if (!headerRow || headerRow.length === 0) {
    return topicToRow(topic);
  }
  const normalized = headerRow.map((h) => normalizeHeaderKey(String(h ?? '')));
  const mappedCount = normalized.filter(
    (k) => k && getTopicFieldForNormalizedHeader(topic, k) !== null,
  ).length;
  if (mappedCount < 3) {
    return topicToRow(topic);
  }
  return normalized.map((k) => {
    const val = k ? getTopicFieldForNormalizedHeader(topic, k) : null;
    return val ?? '';
  });
}

function buildHeaderMap(headerRow: unknown[]): Record<string, number> {
  const map: Record<string, number> = {};
  headerRow.forEach((cell, idx) => {
    const norm = normalizeHeaderKey(String(cell ?? ''));
    if (norm) map[norm] = idx;
  });
  return map;
}

function isInteractiveTopicHeaderMap(headerMap: Record<string, number>): boolean {
  const keys = Object.keys(headerMap);
  if (keys.includes('slug') || keys.includes('academicyear')) {
    return false;
  }
  return keys.some((k) =>
    [
      'topicurl',
      '專題網址',
      '互動網址',
      'builtinkind',
      '內建類型',
      'actionlabel',
      'kicker',
      'htmlcode',
      'html程式碼',
      'tags',
      '專題標籤',
    ].includes(k),
  );
}

function rowToInteractiveTopic(
  row: unknown[],
  headerMap: Record<string, number>,
  rowIndex: number,
): InteractiveTopic | null {
  const getCell = (keys: string[]): string => {
    for (const k of keys) {
      const idx = headerMap[k];
      if (idx !== undefined && row[idx] !== undefined && row[idx] !== null) {
        return String(row[idx]).trim();
      }
    }
    return '';
  };

  const title = getCell(['title', '專題標題', '標題', '名稱']);
  if (!title) return null;

  const rawId = getCell(['id', '代碼', 'slug']);
  const id =
    rawId ||
    `topic-${rowIndex}-${title.slice(0, 10).replace(/\s+/g, '-').toLowerCase()}`;
  const isFeatured = parseBool(
    getCell(['isfeatured', '精選', '全部精選', '置頂']),
    false,
  );
  const topicUrl = getCell([
    'topicurl',
    '專題網址',
    '互動網址',
    '網址',
    '連結',
    'url',
  ]);
  const rawBuiltIn = getCell(['builtinkind', '內建類型']);
  const htmlCodeRaw = getCell([
    'htmlcode',
    'html',
    'html程式碼',
    '網頁程式',
    '網頁程式碼',
  ]);
  const tagsRaw = getCell(['tags', 'tag', '標籤', '專題標籤']);
  const builtInKind: InteractiveTopic['builtInKind'] =
    rawBuiltIn === 'ximen-scratch' || topicUrl.includes('ximen-scratch.html')
      ? 'ximen-scratch'
      : undefined;

  return {
    id,
    title,
    category: getCell(['category', '分類', '專題分類', '類別']) || '跨領域 STEAM',
    ...(tagsRaw ? {tags: tagsRaw} : {}),
    gradeBand: parseGradeBand(
      getCell(['gradeband', '年段', '適用年段', '年級']),
    ),
    kicker: getCell(['kicker', '副標題', '亮點', '關鍵標籤']) || '互動學習專題',
    summary: getCell(['summary', '摘要', '簡介', '說明']),
    content: getCell(['content', '導引', '課程說明', '內文']) || undefined,
    topicUrl,
    ...(htmlCodeRaw ? {htmlCode: htmlCodeRaw} : {}),
    actionLabel:
      getCell(['actionlabel', '按鈕文字', '動作標籤']) || '開啟互動專題',
    coverImageUrl:
      getCell(['coverimageurl', '封面圖片', '封面網址']) || undefined,
    author:
      getCell(['author', '設計者', '作者', '提供者']) || 'PesMath 數學領域社群',
    publishedAt:
      getCell(['publishedat', '發布日期', '更新日期', '日期']) ||
      new Date().toISOString().slice(0, 10),
    isPublic: parseBool(getCell(['ispublic', '公開', '對外公開']), true) || isFeatured,
    isFeatured,
    ...(builtInKind ? {builtInKind} : {}),
    rowIndex,
  };
}

function deduplicateTopicIds(items: InteractiveTopic[]): InteractiveTopic[] {
  const seen = new Set<string>();
  return items.map((item, idx) => {
    let uniqueId = item.id;
    if (seen.has(uniqueId)) {
      const suffix = item.rowIndex ? `r${item.rowIndex}` : `${idx + 1}`;
      let candidate = `${item.id}-${suffix}`;
      let counter = 2;
      while (seen.has(candidate)) {
        candidate = `${item.id}-${suffix}-${counter}`;
        counter++;
      }
      uniqueId = candidate;
    }
    seen.add(uniqueId);
    return uniqueId === item.id ? item : {...item, id: uniqueId};
  });
}

export function findInteractiveTopicsTab(
  tabs: SpreadsheetTabInfo[],
): SpreadsheetTabInfo | undefined {
  return tabs.find(
    (t) =>
      t.title.trim().toLowerCase() ===
        INTERACTIVE_TOPICS_TAB_NAME.toLowerCase() ||
      t.title.trim() === '互動專題',
  );
}

export function isInteractiveTopicsTabName(tabTitle: string): boolean {
  const norm = tabTitle.trim().toLowerCase();
  return norm === INTERACTIVE_TOPICS_TAB_NAME.toLowerCase() || norm === '互動專題';
}

export async function fetchInteractiveTopicsHeaderRow(
  spreadsheetId: string,
  tabName: string,
  accessToken: string,
): Promise<unknown[] | undefined> {
  try {
    const range = encodeURIComponent(`${escapeA1SheetName(tabName)}!A1:Z1`);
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
    if (!res.ok) return undefined;
    const data = await res.json();
    const firstRow = data.values?.[0];
    return Array.isArray(firstRow) ? firstRow : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchInteractiveTopicsFromSheetsApi(
  spreadsheetId: string,
  tabs: SpreadsheetTabInfo[],
  accessToken: string,
): Promise<{
  hasTab: boolean;
  tabName: string;
  topics: InteractiveTopic[];
  headerRow?: unknown[];
}> {
  const targetTab = findInteractiveTopicsTab(tabs);
  if (!targetTab) {
    return {
      hasTab: false,
      tabName: INTERACTIVE_TOPICS_TAB_NAME,
      topics: [],
    };
  }

  const range = encodeURIComponent(`${escapeA1SheetName(targetTab.title)}!A1:Z1000`);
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
      errBody?.error?.message || `讀取 InteractiveTopics 互動專題分頁失敗 (${res.status})`,
    );
  }

  const data = await res.json();
  const values: unknown[][] = data.values || [];
  if (values.length === 0) {
    return {hasTab: true, tabName: targetTab.title, topics: []};
  }
  if (values.length < 2) {
    return {
      hasTab: true,
      tabName: targetTab.title,
      topics: [],
      headerRow: values[0],
    };
  }

  const headerMap = buildHeaderMap(values[0]);
  const parsed: InteractiveTopic[] = [];
  for (let i = 1; i < values.length; i++) {
    const item = rowToInteractiveTopic(values[i], headerMap, i + 1);
    if (item) parsed.push(item);
  }

  return {
    hasTab: true,
    tabName: targetTab.title,
    topics: deduplicateTopicIds(parsed),
    headerRow: values[0],
  };
}

async function fetchInteractiveTopicsGvizByTabName(
  spreadsheetId: string,
  sheetName: string,
): Promise<{hasTab: boolean; topics: InteractiveTopic[]}> {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId,
  )}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(sheetName)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let res: Response;
  try {
    res = await fetch(url, {cache: 'no-store', signal: controller.signal});
  } catch {
    return {hasTab: false, topics: []};
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    return {hasTab: false, topics: []};
  }

  const text = await res.text();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) {
    return {hasTab: false, topics: []};
  }

  const json = JSON.parse(text.slice(start, end + 1));
  if (json.status === 'error') {
    return {hasTab: false, topics: []};
  }

  const cols: Array<{label?: string; id?: string}> = json.table?.cols || [];
  const rows: Array<{c: Array<{v: unknown; f?: string} | null>}> =
    json.table?.rows || [];

  const headerLabels = cols.map((c) => c.label || c.id || '');
  let headerMap = buildHeaderMap(headerLabels);
  let dataRows = rows.map((r) =>
    (r.c || []).map((cell) => (cell ? cell.f ?? cell.v ?? '' : '')),
  );

  if (!isInteractiveTopicHeaderMap(headerMap)) {
    if (dataRows.length > 0) {
      const firstRowMap = buildHeaderMap(dataRows[0]);
      if (isInteractiveTopicHeaderMap(firstRowMap)) {
        headerMap = firstRowMap;
        dataRows = dataRows.slice(1);
      } else {
        return {hasTab: false, topics: []};
      }
    } else {
      return {hasTab: false, topics: []};
    }
  }

  const parsed: InteractiveTopic[] = [];
  dataRows.forEach((row, idx) => {
    const item = rowToInteractiveTopic(row, headerMap, idx + 2);
    if (item) parsed.push(item);
  });

  return {
    hasTab: true,
    topics: deduplicateTopicIds(parsed),
  };
}

export async function fetchInteractiveTopicsFromPublicGviz(
  spreadsheetId: string,
): Promise<{hasTab: boolean; topics: InteractiveTopic[]}> {
  try {
    const primary = await fetchInteractiveTopicsGvizByTabName(
      spreadsheetId,
      INTERACTIVE_TOPICS_TAB_NAME,
    );
    if (primary.hasTab) return primary;

    return await fetchInteractiveTopicsGvizByTabName(spreadsheetId, '互動專題');
  } catch {
    return {hasTab: false, topics: []};
  }
}

export async function ensureInteractiveTopicsTabExists(
  spreadsheetId: string,
  existingTabs: SpreadsheetTabInfo[],
  accessToken: string,
): Promise<{tabs: SpreadsheetTabInfo[]; tabName: string; createdNow: boolean}> {
  const existing = findInteractiveTopicsTab(existingTabs);
  if (existing) {
    return {tabs: existingTabs, tabName: existing.title, createdNow: false};
  }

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
                title: INTERACTIVE_TOPICS_TAB_NAME,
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
      errBody?.error?.message || `建立 InteractiveTopics 互動專題分頁失敗 (${addRes.status})`,
    );
  }

  const addJson = await addRes.json();
  const addedProps = addJson?.replies?.[0]?.addSheet?.properties;
  const updatedTabs = [...existingTabs];
  const createdTabName = addedProps?.title || INTERACTIVE_TOPICS_TAB_NAME;
  if (addedProps) {
    updatedTabs.push({
      sheetId: addedProps.sheetId,
      title: createdTabName,
    });
  }

  const headerRange = encodeURIComponent(`${escapeA1SheetName(createdTabName)}!A1:Q1`);
  const writeHeaderRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values/${headerRange}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({values: [[...INTERACTIVE_TOPIC_SHEET_HEADERS]]}),
    },
  );

  if (!writeHeaderRes.ok) {
    const errBody = await writeHeaderRes.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `寫入 InteractiveTopics 表頭失敗 (${writeHeaderRes.status})`,
    );
  }

  return {tabs: updatedTabs, tabName: createdTabName, createdNow: true};
}

function validateTopicHtmlSize(topics: InteractiveTopic[]) {
  for (const t of topics) {
    if (t.htmlCode && t.htmlCode.length > MAX_INTERACTIVE_TOPIC_HTML_LENGTH) {
      throw new Error(
        `HTML 程式碼長度（${t.htmlCode.length.toLocaleString()} 字元）超過 Google 試算表單一儲存格安全上限（${MAX_INTERACTIVE_TOPIC_HTML_LENGTH.toLocaleString()} 字元），請精簡程式或改用「上傳 .html 檔至雲端硬碟」。`,
      );
    }
  }
}

async function ensureInteractiveTopicExtraColumns(
  spreadsheetId: string,
  tabName: string,
  accessToken: string,
  headerRow: unknown[] | undefined,
  topics: InteractiveTopic[],
): Promise<unknown[] | undefined> {
  if (!headerRow || headerRow.length === 0) return headerRow;
  const normalized = headerRow.map((h) => normalizeHeaderKey(String(h ?? '')));
  const needsHtmlCol = topics.some((t) => Boolean(t.htmlCode?.trim()));
  const needsTagsCol = topics.some((t) => Boolean(t.tags?.trim()));

  const hasHtmlHeader = normalized.some((k) =>
    ['htmlcode', 'html', 'html程式碼', '網頁程式', '網頁程式碼'].includes(k),
  );
  const hasTagsHeader = normalized.some((k) =>
    ['tags', 'tag', '標籤', '專題標籤'].includes(k),
  );

  const missingHeaders: string[] = [];
  if (needsHtmlCol && !hasHtmlHeader) missingHeaders.push('HtmlCode');
  if (needsTagsCol && !hasTagsHeader) missingHeaders.push('Tags');
  if (missingHeaders.length === 0) return headerRow;

  const startColIndex = headerRow.length;
  const endColIndex = startColIndex + missingHeaders.length - 1;
  const startLetter = getColumnLetter(startColIndex);
  const endLetter = getColumnLetter(endColIndex);
  const rangeSpec =
    startLetter === endLetter
      ? `${startLetter}1`
      : `${startLetter}1:${endLetter}1`;
  const range = encodeURIComponent(`${escapeA1SheetName(tabName)}!${rangeSpec}`);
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
      body: JSON.stringify({values: [missingHeaders]}),
    },
  );
  if (!res.ok) return headerRow;
  return [...headerRow, ...missingHeaders];
}

export async function appendInteractiveTopicToSheet(
  spreadsheetId: string,
  tabName: string,
  topic: InteractiveTopic,
  accessToken: string,
  headerRow?: unknown[],
): Promise<void> {
  validateTopicHtmlSize([topic]);
  const baseHeaders =
    headerRow ??
    (await fetchInteractiveTopicsHeaderRow(spreadsheetId, tabName, accessToken));
  const resolvedHeaders = await ensureInteractiveTopicExtraColumns(
    spreadsheetId,
    tabName,
    accessToken,
    baseHeaders,
    [topic],
  );
  const row = topicToAlignedRow(topic, resolvedHeaders);
  const endCol = getColumnLetter(Math.max(row.length - 1, 16));
  const range = encodeURIComponent(`${escapeA1SheetName(tabName)}!A:${endCol}`);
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
        values: [row],
      }),
    },
  );

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `新增互動專題至 Google Sheet 失敗 (${res.status})`,
    );
  }
}

export async function batchAppendInteractiveTopicsToSheet(
  spreadsheetId: string,
  tabName: string,
  topics: InteractiveTopic[],
  accessToken: string,
  headerRow?: unknown[],
): Promise<void> {
  if (topics.length === 0) return;
  validateTopicHtmlSize(topics);
  const baseHeaders =
    headerRow ??
    (await fetchInteractiveTopicsHeaderRow(spreadsheetId, tabName, accessToken));
  const resolvedHeaders = await ensureInteractiveTopicExtraColumns(
    spreadsheetId,
    tabName,
    accessToken,
    baseHeaders,
    topics,
  );
  const rows = topics.map((t) => topicToAlignedRow(t, resolvedHeaders));
  const endCol = getColumnLetter(Math.max((rows[0]?.length ?? 17) - 1, 16));
  const range = encodeURIComponent(`${escapeA1SheetName(tabName)}!A:${endCol}`);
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
      errBody?.error?.message || `批次寫入互動專題至 Google Sheet 失敗 (${res.status})`,
    );
  }
}

export async function updateInteractiveTopicInSheet(
  spreadsheetId: string,
  tabName: string,
  rowIndex: number,
  topic: InteractiveTopic,
  accessToken: string,
  headerRow?: unknown[],
): Promise<void> {
  validateTopicHtmlSize([topic]);
  const baseHeaders =
    headerRow ??
    (await fetchInteractiveTopicsHeaderRow(spreadsheetId, tabName, accessToken));
  const resolvedHeaders = await ensureInteractiveTopicExtraColumns(
    spreadsheetId,
    tabName,
    accessToken,
    baseHeaders,
    [topic],
  );
  const row = topicToAlignedRow(topic, resolvedHeaders);
  const endCol = getColumnLetter(Math.max(row.length - 1, 16));
  const range = encodeURIComponent(
    `${escapeA1SheetName(tabName)}!A${rowIndex}:${endCol}${rowIndex}`,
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
        values: [row],
      }),
    },
  );

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `更新 Google Sheet 互動專題失敗 (${res.status})`,
    );
  }
}

export async function deleteInteractiveTopicFromSheet(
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
      errBody?.error?.message || `刪除 Google Sheet 互動專題失敗 (${res.status})`,
    );
  }
}

function getStorageKey(spreadsheetId?: string): string {
  const suffix = spreadsheetId?.trim() || 'default';
  return `${LOCAL_TOPICS_STORAGE_PREFIX}_${suffix}`;
}

export function readLocalInteractiveTopicsCache(
  spreadsheetId?: string,
): InteractiveTopic[] | null {
  try {
    const raw = localStorage.getItem(getStorageKey(spreadsheetId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed as InteractiveTopic[];
  } catch {
    return null;
  }
}

export function writeLocalInteractiveTopicsCache(
  spreadsheetId: string | undefined,
  topics: InteractiveTopic[],
): void {
  try {
    localStorage.setItem(getStorageKey(spreadsheetId), JSON.stringify(topics));
  } catch {
    // ignore storage quota errors
  }
}
