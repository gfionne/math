import {JournalPost} from '../types/journal';

export interface TopicGroup {
  topic: string;
  posts: JournalPost[];
}

export interface CategoryAccent {
  textClass: string;
  barClass: string;
}

const CATEGORY_PALETTE: CategoryAccent[] = [
  {textClass: 'text-[#1E3A8A]', barClass: 'bg-[#1E3A8A]'}, // Deep Lapis
  {textClass: 'text-[#14532D]', barClass: 'bg-[#14532D]'}, // Forest Ink
  {textClass: 'text-[#9A3412]', barClass: 'bg-[#9A3412]'}, // Terracotta
  {textClass: 'text-[#115E59]', barClass: 'bg-[#115E59]'}, // Deep Teal
  {textClass: 'text-[#78350F]', barClass: 'bg-[#78350F]'}, // Bronze
  {textClass: 'text-[#4C1D95]', barClass: 'bg-[#4C1D95]'}, // Deep Plum
];

/**
 * Normalizes academic year strings (e.g. "114學年度", "114 學年", "１１４", "114  學年度")
 * into a consistent "114 學年度" format so spacing/style differences don't split counts.
 */
export function normalizeAcademicYear(raw?: string): string {
  if (!raw) return '';
  const halfWidth = raw
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!halfWidth) return '';

  const singleMatch = halfWidth.match(/^(\d{2,3})\s*(?:學年度|學年)?$/);
  if (singleMatch) {
    return `${singleMatch[1]} 學年度`;
  }

  const rangeMatch = halfWidth.match(
    /^(\d{2,3})\s*[-~～—]\s*(\d{2,3})\s*(?:學年度|學年)?$/,
  );
  if (rangeMatch) {
    return `${rangeMatch[1]}-${rangeMatch[2]} 學年度`;
  }

  return halfWidth.replace(/\s*(學年度|學年)\s*$/, ' 學年度').trim();
}

/**
 * Splits a post's Category string (e.g. "STEAM, 教學資源" or "STEAM、探究教學")
 * into deduplicated individual category names.
 */
export function parseCategories(categoryStr?: string): string[] {
  if (!categoryStr) return [];
  const parts = categoryStr
    .split(/[,，、;；|/]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    if (!seen.has(part)) {
      seen.add(part);
      unique.push(part);
    }
  }
  return unique;
}

export function formatCategories(categories: string[]): string {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of categories) {
    const trimmed = raw.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      unique.push(trimmed);
    }
  }
  return unique.join(', ');
}

export function getPrimaryCategory(categoryStr?: string): string {
  return parseCategories(categoryStr)[0] || '綜合專欄';
}

export function formatCategoryDisplay(
  categoryStr?: string,
  fallback = '綜合專欄',
): string {
  const list = parseCategories(categoryStr);
  return list.length > 0 ? list.join(' · ') : fallback;
}

export function getCategoryAccent(category?: string): CategoryAccent {
  const key = getPrimaryCategory(category);
  if (!key) return CATEGORY_PALETTE[0];
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_PALETTE[hash % CATEGORY_PALETTE.length];
}

export interface NestedTopicTheme {
  textClass: string;
  barClass: string;
  cardFrame: string;
  traySurface: string;
  statusTag: string;
  tabActiveClass: string;
  tabCountClass: string;
  dotClass: string;
}

export function getNestedTopicTheme(category?: string): NestedTopicTheme {
  const accent = getCategoryAccent(category);
  switch (accent.barClass) {
    case 'bg-[#14532D]':
      return {
        textClass: 'text-[#14532D]',
        barClass: 'bg-[#14532D]',
        cardFrame:
          'bg-white border-2 border-[#14532D] ring-2 ring-[#14532D]/12 shadow-md',
        traySurface: 'bg-[#F0F7F3] border-[#14532D]/25',
        statusTag: 'bg-emerald-50 text-[#14532D]',
        tabActiveClass:
          'border-[#14532D] text-[#14532D] bg-[#F0F7F3] font-bold shadow-2xs',
        tabCountClass: 'text-[#14532D]/80 font-semibold',
        dotClass: 'bg-[#14532D]',
      };
    case 'bg-[#9A3412]':
      return {
        textClass: 'text-[#9A3412]',
        barClass: 'bg-[#9A3412]',
        cardFrame:
          'bg-white border-2 border-[#9A3412] ring-2 ring-[#9A3412]/12 shadow-md',
        traySurface: 'bg-[#FDF4EF] border-[#9A3412]/25',
        statusTag: 'bg-orange-50 text-[#9A3412]',
        tabActiveClass:
          'border-[#9A3412] text-[#9A3412] bg-[#FDF4EF] font-bold shadow-2xs',
        tabCountClass: 'text-[#9A3412]/80 font-semibold',
        dotClass: 'bg-[#9A3412]',
      };
    case 'bg-[#115E59]':
      return {
        textClass: 'text-[#115E59]',
        barClass: 'bg-[#115E59]',
        cardFrame:
          'bg-white border-2 border-[#115E59] ring-2 ring-[#115E59]/12 shadow-md',
        traySurface: 'bg-[#EFF7F6] border-[#115E59]/25',
        statusTag: 'bg-teal-50 text-[#115E59]',
        tabActiveClass:
          'border-[#115E59] text-[#115E59] bg-[#EFF7F6] font-bold shadow-2xs',
        tabCountClass: 'text-[#115E59]/80 font-semibold',
        dotClass: 'bg-[#115E59]',
      };
    case 'bg-[#78350F]':
      return {
        textClass: 'text-[#78350F]',
        barClass: 'bg-[#78350F]',
        cardFrame:
          'bg-white border-2 border-[#78350F] ring-2 ring-[#78350F]/12 shadow-md',
        traySurface: 'bg-[#FBF6EE] border-[#78350F]/25',
        statusTag: 'bg-amber-50 text-[#78350F]',
        tabActiveClass:
          'border-[#78350F] text-[#78350F] bg-[#FBF6EE] font-bold shadow-2xs',
        tabCountClass: 'text-[#78350F]/80 font-semibold',
        dotClass: 'bg-[#78350F]',
      };
    case 'bg-[#4C1D95]':
      return {
        textClass: 'text-[#4C1D95]',
        barClass: 'bg-[#4C1D95]',
        cardFrame:
          'bg-white border-2 border-[#4C1D95] ring-2 ring-[#4C1D95]/12 shadow-md',
        traySurface: 'bg-[#F6F2FB] border-[#4C1D95]/25',
        statusTag: 'bg-violet-50 text-[#4C1D95]',
        tabActiveClass:
          'border-[#4C1D95] text-[#4C1D95] bg-[#F6F2FB] font-bold shadow-2xs',
        tabCountClass: 'text-[#4C1D95]/80 font-semibold',
        dotClass: 'bg-[#4C1D95]',
      };
    default:
      return {
        textClass: 'text-amber-800',
        barClass: 'bg-amber-700',
        cardFrame:
          'bg-white border-2 border-amber-700 ring-2 ring-amber-700/12 shadow-md',
        traySurface: 'bg-[#FAF5EB] border-amber-700/25',
        statusTag: 'bg-amber-50 text-amber-800',
        tabActiveClass:
          'border-amber-700 text-amber-800 bg-[#FAF5EB] font-bold shadow-2xs',
        tabCountClass: 'text-amber-700/80 font-semibold',
        dotClass: 'bg-amber-700',
      };
  }
}

export function extractReadablePlainText(content: string): string {
  const raw = (content || '').trim();
  if (!raw) return '';

  return raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(
      /data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*;base64,[a-z0-9+/=\s]+/gi,
      ' ',
    )
    .replace(/data:[^\s"'`<>()]+/gi, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#\d+;/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/```[^\n]*\n?|```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_>|~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function estimateReadMinutes(content: string): number {
  const raw = (content || '').trim();
  if (!raw) return 1;

  const cleanForStructure = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/data:[^\s"'`<>()]+/gi, ' ');

  const tableRows = (
    cleanForStructure.match(/^\|(?!\s*:?-+:?\s*\|).*\|$/gm) || []
  ).length;
  const headingCount = (cleanForStructure.match(/^#{1,6}\s+/gm) || []).length;

  const readable = extractReadablePlainText(raw);
  if (!readable) return 1;

  const cjkChars = (
    readable.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g) || []
  ).length;
  const latinWords = (readable.match(/[A-Za-z0-9]+/g) || []).length;
  const effectiveChars =
    cjkChars + latinWords * 2 + tableRows * 12 + headingCount * 8;

  const normalizedUnits =
    effectiveChars > 0 ? effectiveChars : readable.replace(/\s+/g, '').length;

  return Math.max(1, Math.round(normalizedUnits / 400));
}

export function cleanMarkdownPlainText(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();
}

const TEACHING_TOPIC_FLOW_ORDER = [
  '社群計畫',
  '夥伴教師',
  '會議紀錄',
  '探究教學',
  '趣味數學',
  'STEAM',
  '教學資源',
  '學力檢測',
  '成果報告',
  '綜合專欄',
];

function getTopicFlowRank(topic: string): number {
  const exactIdx = TEACHING_TOPIC_FLOW_ORDER.indexOf(topic);
  if (exactIdx !== -1) return exactIdx;
  const fuzzyIdx = TEACHING_TOPIC_FLOW_ORDER.findIndex((key) =>
    topic.includes(key),
  );
  return fuzzyIdx !== -1 ? fuzzyIdx : TEACHING_TOPIC_FLOW_ORDER.length;
}

export function groupPostsByTopic(
  posts: JournalPost[],
  selectedCategory?: string,
): TopicGroup[] {
  const map = new Map<string, JournalPost[]>();
  const activeFilter =
    selectedCategory && selectedCategory !== '全部分類'
      ? selectedCategory.trim()
      : '';

  for (const post of posts) {
    const categories = parseCategories(post.category);
    const topics = activeFilter
      ? [activeFilter]
      : categories.length > 0
      ? categories
      : ['綜合專欄'];

    for (const topic of topics) {
      const list = map.get(topic);
      if (list) {
        list.push(post);
      } else {
        map.set(topic, [post]);
      }
    }
  }

  return Array.from(map.entries())
    .map(([topic, topicPosts]) => ({
      topic,
      posts: topicPosts,
    }))
    .sort((a, b) => {
      const rankDiff = getTopicFlowRank(a.topic) - getTopicFlowRank(b.topic);
      if (rankDiff !== 0) return rankDiff;
      return b.posts.length - a.posts.length;
    });
}

export function isPostLocked(
  post: JournalPost,
  lockedCategories: string[] = [],
  isSchoolAuthorized = false,
): boolean {
  if (post.isFeatured && post.status !== 'Draft') return false;
  if (isSchoolAuthorized) return false;
  if (post.status === 'Restricted') return true;
  if (lockedCategories.length === 0) return false;
  const postCats = parseCategories(post.category);
  return postCats.some((cat) => lockedCategories.includes(cat));
}

/**
 * Cleans user-pasted raw image URLs (strips surrounding quotes/brackets, decodes &amp;,
 * normalizes Dropbox share links to raw=1, and safely escapes spaces/parentheses for Markdown).
 */
export function cleanRawImageUrlInput(rawUrl?: string): string {
  if (!rawUrl) return '';
  let trimmed = rawUrl
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
  if (!trimmed) return '';

  if (
    (trimmed.startsWith('<') && trimmed.endsWith('>')) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  trimmed = trimmed.replace(/&amp;/gi, '&');

  if (!trimmed) return '';

  if (/^www\./i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }

  // Convert Dropbox viewer links (?dl=0 or ?dl=1) to direct raw image links (?raw=1)
  if (/^https?:\/\/(?:www\.)?dropbox\.com\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      parsed.searchParams.delete('dl');
      parsed.searchParams.set('raw', '1');
      trimmed = parsed.toString();
    } catch {
      // Keep original if URL parsing fails
    }
  }

  // Prevent spaces or unescaped parentheses from breaking Markdown ![alt](url) syntax
  if (!trimmed.startsWith('data:')) {
    trimmed = trimmed
      .replace(/ /g, '%20')
      .replace(/\(/g, '%28')
      .replace(/\)/g, '%29');
  }

  return trimmed;
}

/**
 * Detects Google Photos share page links that require webpage metadata extraction.
 */
export function isGooglePhotosShareUrl(rawUrl?: string): boolean {
  const cleaned = cleanRawImageUrlInput(rawUrl);
  if (!cleaned) return false;
  return /(?:photos\.app\.goo\.gl|photos\.google\.com\/(?:share|album|photo))/i.test(
    cleaned,
  );
}

/**
 * Detects common non-image webpage URLs that cannot render directly inside an <img> tag.
 */
export function detectNonDirectImageUrlReason(rawUrl?: string): string | null {
  const cleaned = cleanRawImageUrlInput(rawUrl);
  if (!cleaned) return null;

  if (/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|embeddedfolderview)/i.test(cleaned)) {
    return '這是 Google 雲端硬碟「資料夾」連結，無法直接當作圖片顯示，請改貼單張圖片的分享連結或上傳圖片。';
  }
  if (/docs\.google\.com\/(?:document|spreadsheets|presentation|forms)\//i.test(cleaned)) {
    return '這是 Google 文件／簡報／表單網頁連結，並非單張圖片網址；若要附於文中，請改用工具列的「連結」或「嵌入影片/連結」。';
  }
  if (isGooglePhotosShareUrl(cleaned)) {
    return '這是 Google 相簿的「分享網頁連結」，無法直接以 <img> 顯示；可點擊下方「自動擷取並轉存至 Google Drive」，或先存入手機後改用「選擇本機圖片上傳」。';
  }
  return null;
}

/**
 * Extracts a Google Drive File ID from various Drive URL formats:
 * - https://drive.google.com/file/d/{id}/view...
 * - https://drive.google.com/file/d/{id}
 * - https://drive.google.com/open?id={id}
 * - https://drive.google.com/uc?id={id}
 * - https://drive.google.com/uc?export=view&id={id}
 * - https://drive.google.com/thumbnail?id={id}
 * - https://drive.usercontent.google.com/download?id={id}
 * - https://lh3.googleusercontent.com/d/{id}
 * - https://docs.google.com/file/d/{id}
 */
export function extractGoogleDriveFileId(url?: string): string | null {
  if (!url) return null;
  const str = url.trim();
  if (!str) return null;

  if (
    /drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|embeddedfolderview)/i.test(str) ||
    /docs\.google\.com\/(?:document|spreadsheets|presentation|forms)\//i.test(str)
  ) {
    return null;
  }

  // 1. /file/d/{id}
  const fileDMatch = str.match(/\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileDMatch && fileDMatch[1]) return fileDMatch[1];

  // 2. lh3.googleusercontent.com/d/{id}
  const lh3Match = str.match(/lh3\.googleusercontent\.com\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i);
  if (lh3Match && lh3Match[1]) return lh3Match[1];

  // 3. Query param id={id}
  const idMatch = str.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (idMatch && idMatch[1]) return idMatch[1];

  return null;
}

/**
 * Normalizes any image URL (especially Google Drive links) into a direct image CDN URL.
 * Preserves already-working thumbnail / usercontent direct URLs instead of forcing them back to lh3.
 */
export function normalizeDriveImageUrl(url?: string): string {
  const cleaned = cleanRawImageUrlInput(url);
  if (!cleaned) return '';

  if (cleaned.startsWith('/src/assets/')) {
    return `.${cleaned}`;
  }

  if (
    /drive\.google\.com\/thumbnail\?/i.test(cleaned) ||
    /drive\.usercontent\.google\.com\//i.test(cleaned)
  ) {
    return cleaned;
  }

  const fileId = extractGoogleDriveFileId(cleaned);
  if (fileId) {
    return `https://lh3.googleusercontent.com/d/${fileId}`;
  }

  return cleaned;
}

/**
 * Secondary fallback thumbnail URL for Google Drive images in case lh3 CDN is restricted.
 */
export function getDriveThumbnailFallbackUrl(fileIdOrUrl: string, size = 'w1600'): string {
  const fileId = extractGoogleDriveFileId(fileIdOrUrl) || fileIdOrUrl.trim();
  if (!fileId) return '';
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=${size}`;
}

export interface ImageLoadCandidate {
  url: string;
  referrerPolicy: '' | 'no-referrer';
}

/**
 * Generates an ordered list of image load strategies (Drive CDN -> Drive thumbnail -> Drive uc/usercontent,
 * plus referrer policy & https upgrade fallbacks for external URLs).
 */
export function buildImageFallbackCandidates(rawUrl?: string): ImageLoadCandidate[] {
  const cleaned = cleanRawImageUrlInput(rawUrl);
  if (!cleaned) return [];

  const primary = normalizeDriveImageUrl(cleaned);
  const candidates: ImageLoadCandidate[] = [];
  const seen = new Set<string>();

  const pushCandidate = (url: string, referrerPolicy: '' | 'no-referrer') => {
    if (!url) return;
    const key = `${url}::${referrerPolicy}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({url, referrerPolicy});
  };

  pushCandidate(primary, 'no-referrer');

  const driveId = extractGoogleDriveFileId(cleaned) || extractGoogleDriveFileId(primary);
  if (driveId) {
    pushCandidate(`https://lh3.googleusercontent.com/d/${driveId}`, 'no-referrer');
    pushCandidate(`https://drive.google.com/thumbnail?id=${encodeURIComponent(driveId)}&sz=w1600`, 'no-referrer');
    pushCandidate(`https://drive.google.com/uc?export=view&id=${encodeURIComponent(driveId)}`, 'no-referrer');
    pushCandidate(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=view`, 'no-referrer');
  } else {
    pushCandidate(primary, '');
    if (/^http:\/\//i.test(primary)) {
      const httpsUrl = primary.replace(/^http:\/\//i, 'https://');
      pushCandidate(httpsUrl, 'no-referrer');
      pushCandidate(httpsUrl, '');
    }
  }

  return candidates;
}

/**
 * Automatically retries a failed <img> element against fallback URLs / referrer policies.
 * Returns true if a fallback attempt was triggered, or false when all candidates are exhausted.
 */
export function handleJournalImageError(
  img: HTMLImageElement,
  onResolved?: (resolvedUrl: string) => void,
): boolean {
  const currentSrc = img.getAttribute('src') || '';
  if (!currentSrc || currentSrc.startsWith('data:')) return false;

  const originalSrc = img.dataset.origSrc || currentSrc;
  img.dataset.origSrc = originalSrc;

  const candidates = buildImageFallbackCandidates(originalSrc);
  const prevIdx = Number(img.dataset.retryIdx ?? '0');
  const currentRef = (img.getAttribute('referrerpolicy') || '') as '' | 'no-referrer';

  for (let i = prevIdx; i < candidates.length; i++) {
    const candidate = candidates[i];
    if (candidate.url === currentSrc && candidate.referrerPolicy === currentRef) {
      continue;
    }
    img.dataset.retryIdx = String(i + 1);
    if (candidate.referrerPolicy) {
      img.setAttribute('referrerpolicy', candidate.referrerPolicy);
    } else {
      img.removeAttribute('referrerpolicy');
    }
    if (onResolved) {
      img.addEventListener(
        'load',
        () => {
          onResolved(candidate.url);
        },
        {once: true},
      );
    }
    img.setAttribute('src', candidate.url);
    return true;
  }

  img.dataset.imgFailed = 'true';
  return false;
}

/**
 * Normalizes Google Drive / Dropbox links inside Markdown and HTML image tags to direct image URLs.
 */
export function normalizeMarkdownDriveImages(markdown: string): string {
  if (!markdown) return '';
  let out = markdown.replace(
    /!\[([^\]]*)\]\(([^)\n]+?)(?:\s+"([^"]*)")?\)/gi,
    (_, alt, rawUrl, title) => {
      const normalized = normalizeDriveImageUrl(rawUrl);
      return title ? `![${alt}](${normalized} "${title}")` : `![${alt}](${normalized})`;
    },
  );
  out = out.replace(
    /(<img\b[^>]*\bsrc\s*=\s*["'])([^"']+)(["'][^>]*>)/gi,
    (_, prefix, rawUrl, suffix) => `${prefix}${normalizeDriveImageUrl(rawUrl)}${suffix}`,
  );
  return out;
}



