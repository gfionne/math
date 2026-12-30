import {
  cleanRawImageUrlInput,
  extractGoogleDriveFileId,
  normalizeDriveImageUrl,
} from './postFormatting';

export type SlideMediaKind = 'image' | 'video' | 'link';

export interface ExtractedArticleMedia {
  id: string;
  kind: SlideMediaKind;
  url: string;
  caption: string;
}

export function isSafeMediaUrl(raw?: string): boolean {
  const val = String(raw ?? '').trim();
  if (!val) return false;
  if (/^javascript:/i.test(val) || /^vbscript:/i.test(val)) return false;
  if (val.startsWith('/') || val.startsWith('./') || val.startsWith('../')) {
    return true;
  }
  return /^https?:\/\//i.test(val);
}

export function extractYouTubeVideoId(rawUrl?: string): string | null {
  const str = String(rawUrl ?? '').trim();
  if (!str) return null;
  try {
    const parsed = new URL(str);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) {
        return vParam;
      }
      const match = parsed.pathname.match(
        /\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{6,20})/i,
      );
      if (match?.[1]) return match[1];
    }
  } catch {
    return null;
  }
  return null;
}

export function extractVimeoVideoId(rawUrl?: string): string | null {
  const str = String(rawUrl ?? '').trim();
  if (!str) return null;
  const match = str.match(/vimeo\.com\/(?:video\/)?(\d{5,15})/i);
  return match?.[1] ?? null;
}

export function isVideoLikeUrl(rawUrl?: string, label = ''): boolean {
  const str = String(rawUrl ?? '').trim();
  if (!str) return false;
  if (extractYouTubeVideoId(str) || extractVimeoVideoId(str)) return true;
  if (/\.(?:mp4|webm|mov|m4v)(?:[?#].*)?$/i.test(str)) return true;
  if (
    /drive\.google\.com/i.test(str) &&
    /影片|動畫|短片|視頻|實錄|錄影|影音|示範片|片段|video|mp4|mov|webm|clip|movie|animation/i.test(
      label,
    )
  ) {
    return true;
  }
  return false;
}

export function isDirectVideoFileUrl(rawUrl?: string): boolean {
  return /\.(?:mp4|webm|mov|m4v)(?:[?#].*)?$/i.test(String(rawUrl ?? '').trim());
}

export function getVideoThumbnailUrl(rawUrl?: string): string | null {
  const ytId = extractYouTubeVideoId(rawUrl);
  if (ytId) {
    return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  }
  return null;
}

export function toSlideEmbeddableUrl(
  rawUrl?: string,
  kind?: SlideMediaKind,
): string | null {
  const str = String(rawUrl ?? '').trim();
  if (!isSafeMediaUrl(str)) return null;

  const ytId = extractYouTubeVideoId(str);
  if (ytId) {
    return `https://www.youtube-nocookie.com/embed/${ytId}?rel=0`;
  }
  const vimeoId = extractVimeoVideoId(str);
  if (vimeoId) {
    return `https://player.vimeo.com/video/${vimeoId}`;
  }

  try {
    const base =
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    const parsed = new URL(str, base);
    if (
      (typeof window !== 'undefined' &&
        parsed.origin === window.location.origin &&
        /\.html?$/i.test(parsed.pathname)) ||
      str.startsWith('./') ||
      str.startsWith('/')
    ) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }

    if (parsed.hostname.includes('drive.google.com')) {
      const folderMatch = parsed.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
      if (folderMatch?.[1]) {
        return `https://drive.google.com/embeddedfolderview?id=${folderMatch[1]}#list`;
      }
      const fileId = extractGoogleDriveFileId(str);
      if (fileId) {
        return `https://drive.google.com/file/d/${fileId}/preview`;
      }
    }

    if (parsed.hostname.includes('docs.google.com')) {
      if (parsed.pathname.includes('/forms/')) {
        return str.includes('embedded=true')
          ? str
          : str.includes('?')
            ? `${str}&embedded=true`
            : `${str}?embedded=true`;
      }
      const docMatch = parsed.pathname.match(
        /\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i,
      );
      if (docMatch?.[1] && docMatch?.[2]) {
        return `https://docs.google.com/${docMatch[1]}/d/${docMatch[2]}/preview`;
      }
    }

    if (/geogebra\.org/i.test(parsed.hostname) && parsed.pathname.includes('/m/')) {
      const id = parsed.pathname.split('/m/')[1]?.split('/')[0];
      if (id) return `https://www.geogebra.org/material/iframe/id/${id}`;
    }

    if (kind === 'video' && parsed.pathname.endsWith('/preview')) {
      return str;
    }
  } catch {
    return null;
  }
  return null;
}

export function getMediaHostLabel(rawUrl?: string, kind?: SlideMediaKind): string {
  const str = String(rawUrl ?? '').trim();
  if (!str) return '附屬資源';
  if (extractYouTubeVideoId(str)) return 'YouTube 影片';
  if (extractVimeoVideoId(str)) return 'Vimeo 影片';
  try {
    const base =
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    const parsed = new URL(str, base);
    const host = parsed.hostname.replace(/^www\./i, '');
    if (host.includes('drive.google.com')) {
      return kind === 'video' ? 'Google Drive 影片' : 'Google 雲端資源';
    }
    if (host.includes('docs.google.com')) return 'Google 文件／表單';
    if (host.includes('geogebra.org')) return 'GeoGebra 互動幾何';
    if (host.includes('padlet.com')) return 'Padlet 共作牆';
    if (host.includes('wordwall.net')) return 'Wordwall 互動遊戲';
    if (host.includes('scratch.mit.edu')) return 'Scratch 互動作品';
    return host || '外部網頁資源';
  } catch {
    return kind === 'video' ? '教學影片' : '外部資源連結';
  }
}

function cleanCaption(raw?: string, fallback = ''): string {
  const cleaned = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned || fallback;
}

export function extractMediaFromArticle(params: {
  content?: string;
  coverImageUrl?: string;
  embedUrl?: string;
  embedLabel?: string;
  title?: string;
}): ExtractedArticleMedia[] {
  const results: ExtractedArticleMedia[] = [];
  const seen = new Set<string>();

  const pushItem = (
    kind: SlideMediaKind,
    rawUrl: string,
    caption: string,
  ) => {
    const cleaned =
      kind === 'image'
        ? normalizeDriveImageUrl(rawUrl)
        : cleanRawImageUrlInput(rawUrl);
    if (!cleaned || !isSafeMediaUrl(cleaned)) return;
    const dedupeKey = `${kind}:${cleaned}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    results.push({
      id: `M${results.length + 1}`,
      kind,
      url: cleaned,
      caption: cleanCaption(
        caption,
        kind === 'image'
          ? '文章教學圖片'
          : kind === 'video'
            ? '教學影片資源'
            : '外部教學資源連結',
      ),
    });
  };

  const content = String(params.content ?? '');

  // 1. Markdown images: ![alt](url "title")
  const mdImageRegex = /!\[([^\]]*)\]\(([^)\n]+?)(?:\s+"([^"]*)")?\)/gi;
  let match: RegExpExecArray | null;
  while ((match = mdImageRegex.exec(content)) !== null) {
    const alt = match[1] || match[3] || '';
    const url = match[2] || '';
    pushItem('image', url, alt || '文章內文插圖');
  }

  // 2. HTML <img src="..." alt="...">
  const htmlImgRegex = /<img\b([^>]*?)>/gi;
  while ((match = htmlImgRegex.exec(content)) !== null) {
    const attrs = match[1] || '';
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const altMatch = attrs.match(/\balt\s*=\s*["']([^"']*)["']/i);
    if (srcMatch?.[1]) {
      pushItem('image', srcMatch[1], altMatch?.[1] || '文章內文圖片');
    }
  }

  // 3. HTML <iframe src="..."> and <video src="...">
  const iframeRegex = /<(?:iframe|video)\b([^>]*?)>/gi;
  while ((match = iframeRegex.exec(content)) !== null) {
    const attrs = match[1] || '';
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const titleMatch = attrs.match(/\btitle\s*=\s*["']([^"']*)["']/i);
    if (srcMatch?.[1]) {
      const url = srcMatch[1];
      const title = titleMatch?.[1] || '內嵌互動／影音資源';
      pushItem(isVideoLikeUrl(url, title) ? 'video' : 'link', url, title);
    }
  }

  // 4. Markdown links [label](url) (ignoring images ![...])
  const mdLinkRegex = /(^|[^!])\[([^\]]+)\]\(([^)\n]+)\)/g;
  while ((match = mdLinkRegex.exec(content)) !== null) {
    const label = match[2] || '';
    const url = (match[3] || '').split(/\s+/)[0] || '';
    if (!url || url.startsWith('#') || /^mailto:/i.test(url)) continue;
    const isImgExt = /\.(?:png|jpe?g|gif|webp|svg|bmp)(?:[?#].*)?$/i.test(url);
    if (isImgExt) {
      pushItem('image', url, label);
    } else if (isVideoLikeUrl(url, label)) {
      pushItem('video', url, label);
    } else {
      pushItem('link', url, label);
    }
  }

  // 5. HTML <a href="...">label</a>
  const htmlLinkRegex = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  while ((match = htmlLinkRegex.exec(content)) !== null) {
    const url = match[1] || '';
    const label = (match[2] || '').replace(/<[^>]+>/g, ' ').trim();
    if (!url || url.startsWith('#') || /^mailto:/i.test(url)) continue;
    if (isVideoLikeUrl(url, label)) {
      pushItem('video', url, label || '教學影片');
    } else {
      pushItem('link', url, label || '外部參考連結');
    }
  }

  // 6. Bare URLs on lines (YouTube / Vimeo / Drive / GeoGebra / Padlet / Web)
  const strippedTags = content
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[[^\]]+\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  const bareUrlRegex = /\bhttps?:\/\/[^\s"'<>()]+/gi;
  while ((match = bareUrlRegex.exec(strippedTags)) !== null) {
    const url = match[0];
    if (/\.(?:png|jpe?g|gif|webp|svg)(?:[?#].*)?$/i.test(url)) {
      pushItem('image', url, '文章附圖');
    } else if (isVideoLikeUrl(url)) {
      pushItem('video', url, getMediaHostLabel(url, 'video'));
    } else {
      pushItem('link', url, getMediaHostLabel(url, 'link'));
    }
  }

  // 7. Attached post.embedUrl
  if (params.embedUrl && isSafeMediaUrl(params.embedUrl)) {
    const label = params.embedLabel || params.title || '隨附數位資源';
    pushItem(
      isVideoLikeUrl(params.embedUrl, label) ? 'video' : 'link',
      params.embedUrl,
      label,
    );
  }

  // 8. Custom post.coverImageUrl (appended if not already present)
  if (params.coverImageUrl && isSafeMediaUrl(params.coverImageUrl)) {
    pushItem('image', params.coverImageUrl, `${params.title || '文章'}封面配圖`);
  }

  return results.slice(0, 24);
}
