import {jsPDF} from 'jspdf';
import {
  extractInlinePdfLinksFromLine,
  isLikelyInlineInteractiveUrl,
  isLikelyInlineVideoUrl,
  isSafeInlineDocumentUrl,
  resolveInlinePdfTarget,
} from '../components/InlinePdfEmbed';
import {resolveResourceCoverTheme} from '../components/CoverImageFrame';
import {formatResourceGradeBand} from '../data/seedResources';
import {getAccessToken} from '../services/googleAuth';
import {TeachingResource} from '../types/journal';
import {EbookTocEntry, stripGeneratedEbookTocSection} from './ebookToc';
import {
  InThreadPdfWorkerHandle,
  loadPdfDocumentWithFallback,
} from './pdfWorkerFallback';
import {
  extractGoogleDriveFileId,
  normalizeDriveImageUrl,
} from './postFormatting';
import {
  isDirectVideoFileUrl,
  isVideoLikeUrl,
  toSlideEmbeddableUrl,
} from './slideMedia';

const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN_X = 92;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 1056
const HEADER_Y = 70;
const BODY_TOP_Y = 132;
const CONTENT_BOTTOM_Y = 1618;
const FOOTER_Y = 1682;

const SANS_FONT =
  '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "Heiti TC", sans-serif';
const SERIF_FONT =
  '"Noto Serif TC", "PMingLiU", "Noto Sans TC", "PingFang TC", serif';
const MONO_FONT =
  '"JetBrains Mono", "SFMono-Regular", Menlo, Consolas, monospace';

interface PdfThemePalette {
  primary: string;
  deep: string;
  accent: string;
  tint: string;
  border: string;
  badgeText: string;
}

const THEME_PALETTES: Record<string, PdfThemePalette> = {
  terracotta: {
    primary: '#8A2D15',
    deep: '#431407',
    accent: '#EA580C',
    tint: '#FFF7ED',
    border: '#FDBA74',
    badgeText: '#9A3412',
  },
  emerald: {
    primary: '#065F46',
    deep: '#022C22',
    accent: '#059669',
    tint: '#ECFDF5',
    border: '#6EE7B7',
    badgeText: '#065F46',
  },
  sand: {
    primary: '#9A3412',
    deep: '#292524',
    accent: '#D97706',
    tint: '#FBF6EC',
    border: '#DFC99B',
    badgeText: '#9A3412',
  },
  plum: {
    primary: '#4C1D95',
    deep: '#1E0B3D',
    accent: '#7C3AED',
    tint: '#F5F3FF',
    border: '#C4B5FD',
    badgeText: '#4C1D95',
  },
  ochre: {
    primary: '#78350F',
    deep: '#2F1304',
    accent: '#B45309',
    tint: '#FFFBEB',
    border: '#FCD34D',
    badgeText: '#92400E',
  },
  sagePaper: {
    primary: '#1E3A8A',
    deep: '#0F172A',
    accent: '#0F766E',
    tint: '#F3F8F5',
    border: '#99F6E4',
    badgeText: '#0F766E',
  },
};

function resolvePalette(resource: TeachingResource): PdfThemePalette {
  const coverTheme = resolveResourceCoverTheme(resource);
  return THEME_PALETTES[coverTheme.id] || THEME_PALETTES.sagePaper;
}

async function waitForDocumentFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.ready) return;
  await Promise.race([
    document.fonts.ready.catch(() => undefined),
    new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
  ]);
}

async function loadSafeCoverImage(
  rawUrl?: string,
): Promise<HTMLImageElement | null> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  const resolved = normalizeDriveImageUrl(trimmed);
  if (!resolved) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const probe = document.createElement('canvas');
        probe.width = 4;
        probe.height = 4;
        const pCtx = probe.getContext('2d');
        if (!pCtx) {
          resolve(null);
          return;
        }
        pCtx.drawImage(img, 0, 0, 4, 4);
        probe.toDataURL('image/png');
        resolve(img);
      } catch {
        // Cross-origin image tainted canvas; fall back gracefully to vector cover
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = resolved;
  });
}

function createPaperPageCanvas(bgColor = '#FFFFFF'): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return {canvas, ctx};
}

function wrapPlainText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines?: number,
): string[] {
  const rawParagraphs = String(text || '')
    .replace(/\r\n|\r|\u2028|\u2029/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim());

  while (rawParagraphs.length > 0 && !rawParagraphs[0]) rawParagraphs.shift();
  while (rawParagraphs.length > 0 && !rawParagraphs[rawParagraphs.length - 1]) {
    rawParagraphs.pop();
  }
  if (rawParagraphs.length === 0) return [];

  const lines: string[] = [];
  let truncated = false;

  for (let pIdx = 0; pIdx < rawParagraphs.length; pIdx++) {
    if (maxLines && lines.length >= maxLines) {
      truncated = true;
      break;
    }
    const clean = rawParagraphs[pIdx];
    if (!clean) {
      if (lines.length > 0 && (!maxLines || lines.length < maxLines)) {
        lines.push('');
      }
      continue;
    }

    let current = '';
    for (const ch of Array.from(clean)) {
      const next = current + ch;
      if (ctx.measureText(next).width > maxWidth && current.length > 0) {
        lines.push(current.trimEnd());
        current = ch === ' ' ? '' : ch;
        if (maxLines && lines.length >= maxLines) {
          truncated = true;
          break;
        }
      } else {
        current = next;
      }
    }

    if (truncated) break;

    if (current.trim()) {
      if (!maxLines || lines.length < maxLines) {
        lines.push(current.trimEnd());
      } else {
        truncated = true;
        break;
      }
    }
  }

  if (truncated && maxLines && lines.length === maxLines) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length > 2 ? `${last.slice(0, -1)}…` : `${last}…`;
  }

  return lines;
}

interface InlineRun {
  text: string;
  bold?: boolean;
  code?: boolean;
}

function parseInlineRuns(rawText: string): InlineRun[] {
  const cleaned = rawText
    .replace(/!\[([^\]]*)\]\(([^)\n]+)\)/g, (_, alt) =>
      alt?.trim() ? `[附圖：${alt.trim()}]` : '[教學附圖]',
    )
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    .replace(/\r/g, '');
  const runs: InlineRun[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(cleaned)) !== null) {
    if (match.index > lastIdx) {
      runs.push({text: cleaned.slice(lastIdx, match.index)});
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push({text: token.slice(2, -2), bold: true});
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push({text: token.slice(1, -1), code: true});
    } else {
      runs.push({text: token});
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < cleaned.length) {
    runs.push({text: cleaned.slice(lastIdx)});
  }

  return runs.length > 0 ? runs : [{text: cleaned}];
}

interface PositionedSegment {
  text: string;
  bold?: boolean;
  code?: boolean;
  width: number;
}

function setRunFont(
  ctx: CanvasRenderingContext2D,
  run: Pick<InlineRun, 'bold' | 'code'>,
  fontSize: number,
  baseBold = false,
): void {
  if (run.code) {
    ctx.font = `500 ${Math.max(16, fontSize - 2)}px ${MONO_FONT}`;
  } else if (run.bold || baseBold) {
    ctx.font = `700 ${fontSize}px ${SANS_FONT}`;
  } else {
    ctx.font = `400 ${fontSize}px ${SANS_FONT}`;
  }
}

function layoutInlineLines(
  ctx: CanvasRenderingContext2D,
  runs: InlineRun[],
  maxWidth: number,
  fontSize: number,
  baseBold = false,
): PositionedSegment[][] {
  const lines: PositionedSegment[][] = [];
  let currentLine: PositionedSegment[] = [];
  let currentLineWidth = 0;

  const pushCurrentLine = () => {
    lines.push(currentLine);
    currentLine = [];
    currentLineWidth = 0;
  };

  for (const run of runs) {
    const chars = Array.from(run.text);
    if (chars.length === 0) continue;

    setRunFont(ctx, run, fontSize, baseBold);
    const padExtra = run.code ? 14 : 0;

    let chunk = '';
    let chunkWidth = 0;

    const flushChunk = () => {
      if (!chunk) return;
      const totalSegW = chunkWidth + (run.code ? padExtra : 0);
      currentLine.push({
        text: chunk,
        bold: run.bold || baseBold,
        code: run.code,
        width: totalSegW,
      });
      currentLineWidth += totalSegW;
      chunk = '';
      chunkWidth = 0;
    };

    for (const ch of chars) {
      if (ch === '\n') {
        flushChunk();
        pushCurrentLine();
        continue;
      }

      const chW = ctx.measureText(ch).width;
      const projected =
        currentLineWidth +
        chunkWidth +
        chW +
        (run.code && chunk.length === 0 ? padExtra : 0);

      if (projected > maxWidth && (currentLine.length > 0 || chunk.length > 0)) {
        flushChunk();
        pushCurrentLine();
        if (ch === ' ') continue;
      }

      chunk += ch;
      chunkWidth += chW;
    }
    flushChunk();
  }

  if (currentLine.length > 0 || lines.length === 0) {
    lines.push(currentLine);
  }

  return lines;
}

function drawInlineLine(
  ctx: CanvasRenderingContext2D,
  segments: PositionedSegment[],
  startX: number,
  y: number,
  fontSize: number,
  textColor: string,
  palette: PdfThemePalette,
  baseBold = false,
): void {
  let cursorX = startX;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  for (const seg of segments) {
    setRunFont(ctx, seg, fontSize, baseBold);
    if (seg.code) {
      const pillH = Math.round(fontSize * 1.24);
      const pillY = y - 2;
      ctx.fillStyle = '#F3EFE6';
      ctx.strokeStyle = '#DFD8C8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(cursorX + 1, pillY, Math.max(8, seg.width - 2), pillH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.badgeText;
      ctx.fillText(seg.text, cursorX + 7, y + 1);
    } else {
      ctx.fillStyle = seg.bold ? '#111827' : textColor;
      ctx.fillText(seg.text, cursorX, y);
    }
    cursorX += seg.width;
  }
}

function isLikelyPdfOrDriveUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    /\.pdf(?:[?#].*)?$/i.test(trimmed) ||
    /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?)/i.test(trimmed) ||
    /docs\.google\.com\/(?:document|presentation|spreadsheets|forms)\//i.test(trimmed) ||
    isLikelyInlineInteractiveUrl(trimmed)
  );
}

function isLikelyImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    /\.(png|jpe?g|webp|gif|svg|bmp|avif)(?:[?#].*)?$/i.test(trimmed) ||
    /lh3\.googleusercontent\.com\/(?:u\/\d+\/)?d\//i.test(trimmed) ||
    /drive\.google\.com\/thumbnail\?/i.test(trimmed)
  );
}

function isVideoAttachmentUrl(url: string, label = ''): boolean {
  const trimmed = url.trim();
  if (!trimmed || !isSafeInlineDocumentUrl(trimmed)) return false;
  return (
    isVideoLikeUrl(trimmed, label) || isLikelyInlineVideoUrl(trimmed, label)
  );
}

type MarkdownBlock =
  | {kind: 'h2'; text: string}
  | {kind: 'h3'; text: string}
  | {kind: 'blockquote'; text: string}
  | {kind: 'ordered'; marker: string; indent: number; text: string}
  | {kind: 'bullet'; indent: number; text: string}
  | {kind: 'image'; alt: string; url: string}
  | {
      kind: 'attachmentLink';
      label: string;
      url: string;
      isPdf: boolean;
      isVideo?: boolean;
    }
  | {kind: 'hr'}
  | {kind: 'spacer'; height: number}
  | {kind: 'paragraph'; text: string; tight?: boolean};

function htmlEmbedsToMarkdownLinks(raw: string): string {
  if (!/<(?:div|iframe)\b/i.test(raw)) return raw;

  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(`<div>${raw}</div>`, 'text/html');
      const root = doc.body.firstElementChild;
      if (root) {
        doc.querySelectorAll('[data-inline-pdf-embed="true"]').forEach((box) => {
          const url =
            box.getAttribute('data-pdf-url') ||
            box.querySelector('a')?.getAttribute('href') ||
            box.querySelector('iframe')?.getAttribute('src') ||
            '';
          const title = (
            box.getAttribute('data-pdf-title') ||
            box.querySelector('span')?.textContent?.replace(/^📄\s*/, '') ||
            '內嵌 PDF 文件'
          )
            .trim()
            .replace(/[\[\]]/g, '');
          const replacement = doc.createTextNode(
            isSafeInlineDocumentUrl(url) ? `\n[${title}](${url})\n` : '',
          );
          box.parentNode?.replaceChild(replacement, box);
        });

        doc.querySelectorAll('.journal-embed-frame').forEach((box) => {
          const src = (box.querySelector('iframe')?.getAttribute('src') || '').trim();
          const isVideo = isVideoAttachmentUrl(src);
          const replacement = doc.createTextNode(
            isVideo
              ? `\n[內嵌教學影片](${src})\n`
              : isLikelyPdfOrDriveUrl(src) && isSafeInlineDocumentUrl(src)
                ? `\n[內嵌 PDF／雲端文件](${src})\n`
                : '',
          );
          box.parentNode?.replaceChild(replacement, box);
        });

        const linesOut: string[] = [];
        root.childNodes.forEach((node) => {
          if (node.nodeType === Node.TEXT_NODE) {
            linesOut.push(node.textContent || '');
          } else if (node.nodeType === Node.ELEMENT_NODE) {
            linesOut.push((node as Element).outerHTML);
          }
        });
        return linesOut.join('\n');
      }
    } catch {
      // Fall through to regex fallback below
    }
  }

  let out = raw.replace(
    /<div[^>]*data-inline-pdf-embed=["']true["'][^>]*>[\s\S]*?<iframe[\s\S]*?<\/iframe>\s*<\/div>\s*<\/div>/gi,
    (block) => {
      const urlMatch =
        block.match(/data-pdf-url=["']([^"']+)["']/i) ||
        block.match(/<iframe[^>]*src=["']([^"']+)["']/i);
      const titleMatch =
        block.match(/data-pdf-title=["']([^"']+)["']/i) ||
        block.match(/<iframe[^>]*title=["']([^"']+)["']/i);
      const url = urlMatch?.[1]?.trim() || '';
      const title = (titleMatch?.[1]?.trim() || '內嵌 PDF 文件').replace(/[\[\]]/g, '');
      return isSafeInlineDocumentUrl(url) ? `\n[${title}](${url})\n` : '';
    },
  );
  out = out.replace(
    /<div[^>]*>\s*<iframe[^>]*src=["']([^"']+)["'][^>]*>[\s\S]*?<\/iframe>\s*<\/div>/gi,
    (_, src: string) => {
      const trimmed = (src || '').trim();
      if (isVideoAttachmentUrl(trimmed)) {
        return `\n[內嵌教學影片](${trimmed})\n`;
      }
      return isLikelyPdfOrDriveUrl(trimmed) && isSafeInlineDocumentUrl(trimmed)
        ? `\n[內嵌 PDF／雲端文件](${trimmed})\n`
        : '';
    },
  );
  return out;
}

function parseMarkdownBlocks(
  rawMarkdown: string,
  bookTitle: string,
): MarkdownBlock[] {
  const withEmbedLinks = htmlEmbedsToMarkdownLinks(
    rawMarkdown.replace(/\r\n|\r|\u2028|\u2029/g, '\n'),
  );
  const sanitized = withEmbedLinks
    .replace(/<div[^>]*>\s*<iframe[^>]*>[\s\S]*?<\/iframe>\s*<\/div>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|blockquote)>\s*<(?:p|div|li|blockquote)[^>]*>/gi, '\n\n')
    .replace(/<\/?(?:p|div|iframe)[^>]*>/gi, '');
  const lines = sanitized.split('\n');
  const blocks: MarkdownBlock[] = [];
  let paragraphBuf: string[] = [];
  let quoteBuf: string[] = [];
  let emptyStreak = 0;

  const pushInlineAttachmentBlocks = (lineText: string) => {
    const seenUrls = new Set<string>();
    const pushIfNew = (url: string, label: string, isVideo: boolean) => {
      if (!isSafeInlineDocumentUrl(url) || seenUrls.has(url)) return;
      const last = blocks[blocks.length - 1];
      if (last && last.kind === 'attachmentLink' && last.url === url) return;
      seenUrls.add(url);
      blocks.push({
        kind: 'attachmentLink',
        label: label || (isVideo ? '內嵌教學影片／動畫' : '內嵌 PDF／雲端文件'),
        url,
        isPdf: !isVideo,
        isVideo,
      });
    };

    const inlineLinks = extractInlinePdfLinksFromLine(lineText);
    for (const link of inlineLinks) {
      const isVideo = isVideoAttachmentUrl(link.url, link.title);
      pushIfNew(link.url, link.title, isVideo);
    }

    const mdLinkRegex = /(?<!!)\[([^\]]+)\]\(([^)\n]+)\)/g;
    let m: RegExpExecArray | null;
    while ((m = mdLinkRegex.exec(lineText)) !== null) {
      const label = m[1].trim();
      const url = m[2].trim();
      if (isVideoAttachmentUrl(url, label)) {
        pushIfNew(url, label, true);
      }
    }

    const stripped = lineText.replace(mdLinkRegex, ' ');
    const bareRegex = /https?:\/\/[^\s)<>"]+/gi;
    while ((m = bareRegex.exec(stripped)) !== null) {
      const url = m[0].trim();
      if (isVideoAttachmentUrl(url)) {
        pushIfNew(url, '內嵌教學影片／動畫', true);
      }
    }
  };

  const flushParagraph = () => {
    if (paragraphBuf.length > 0) {
      paragraphBuf.forEach((pLine, idx) => {
        const cleanLine = pLine.trim();
        if (cleanLine) {
          blocks.push({
            kind: 'paragraph',
            text: cleanLine,
            tight: idx < paragraphBuf.length - 1,
          });
          pushInlineAttachmentBlocks(cleanLine);
        }
      });
      paragraphBuf = [];
    }
  };

  const flushQuote = () => {
    if (quoteBuf.length > 0) {
      const joined = quoteBuf.join('\n').trim();
      if (joined) blocks.push({kind: 'blockquote', text: joined});
      quoteBuf = [];
    }
  };

  const normalizedTitle = bookTitle.replace(/\s+/g, '').trim();

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushParagraph();
      flushQuote();
      emptyStreak += 1;
      if (blocks.length > 0 && emptyStreak >= 2) {
        blocks.push({kind: 'spacer', height: 14});
      }
      continue;
    }
    emptyStreak = 0;

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      flushQuote();
      blocks.push({kind: 'hr'});
      continue;
    }

    if (trimmed.startsWith('>')) {
      flushParagraph();
      quoteBuf.push(trimmed.replace(/^>\s?/, ''));
      continue;
    } else {
      flushQuote();
    }

    if (trimmed.startsWith('# ') && !trimmed.startsWith('## ')) {
      flushParagraph();
      const h1Text = trimmed.slice(2).trim();
      if (h1Text.replace(/\s+/g, '') !== normalizedTitle) {
        blocks.push({kind: 'h2', text: h1Text});
      }
      continue;
    }

    if (trimmed.startsWith('## ') && !trimmed.startsWith('### ')) {
      flushParagraph();
      blocks.push({kind: 'h2', text: trimmed.slice(3).trim()});
      continue;
    }

    if (trimmed.startsWith('### ') || trimmed.startsWith('#### ')) {
      flushParagraph();
      blocks.push({
        kind: 'h3',
        text: trimmed.replace(/^#{3,4}\s+/, '').trim(),
      });
      continue;
    }

    // Recognize Chinese major section headings (e.g. 一、背景說明) & standalone short bold lines as headings
    const zhSectionMatch = trimmed.match(/^([一二三四五六七八九十]{1,3}、.{2,38})$/);
    if (zhSectionMatch && !/[。！？]$/.test(trimmed)) {
      flushParagraph();
      blocks.push({
        kind: 'h2',
        text: zhSectionMatch[1].replace(/\*\*/g, '').trim(),
      });
      continue;
    }

    const standaloneBoldMatch = trimmed.match(/^\*\*([^*]{2,36})\*\*$/);
    if (standaloneBoldMatch && !/[：:。！？]$/.test(standaloneBoldMatch[1].trim())) {
      flushParagraph();
      blocks.push({
        kind: 'h3',
        text: standaloneBoldMatch[1].trim(),
      });
      continue;
    }

    const orderedMatch = rawLine.match(/^(\s*)(\d+)\.\s+(.*)$/);
    if (orderedMatch) {
      flushParagraph();
      const itemText = orderedMatch[3].trim();
      const indentSpaces = orderedMatch[1].replace(/\t/g, '  ').length;
      blocks.push({
        kind: 'ordered',
        marker: `${orderedMatch[2]}.`,
        indent: Math.min(2, Math.floor(indentSpaces / 2)),
        text: itemText,
      });
      pushInlineAttachmentBlocks(itemText);
      continue;
    }

    const bulletMatch = rawLine.match(/^(\s*)[*•\-–]\s+(.*)$/);
    if (bulletMatch) {
      flushParagraph();
      const itemText = bulletMatch[2].trim();
      const indentSpaces = bulletMatch[1].replace(/\t/g, '  ').length;
      blocks.push({
        kind: 'bullet',
        indent: Math.min(2, Math.floor(indentSpaces / 2)),
        text: itemText,
      });
      pushInlineAttachmentBlocks(itemText);
      continue;
    }

    const standaloneImgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\n]+)\)$/);
    if (standaloneImgMatch) {
      flushParagraph();
      flushQuote();
      blocks.push({
        kind: 'image',
        alt: standaloneImgMatch[1].trim() || '教學附圖',
        url: standaloneImgMatch[2].trim(),
      });
      continue;
    }

    const standaloneLinkMatch = trimmed.match(/^\[([^\]]+)\]\(([^)\n]+)\)$/);
    if (standaloneLinkMatch) {
      const linkLabel = standaloneLinkMatch[1].trim();
      const linkUrl = standaloneLinkMatch[2].trim();
      if (isLikelyImageUrl(linkUrl)) {
        flushParagraph();
        flushQuote();
        blocks.push({
          kind: 'image',
          alt: linkLabel || '教學附圖',
          url: linkUrl,
        });
        continue;
      }
      if (isVideoAttachmentUrl(linkUrl, linkLabel)) {
        flushParagraph();
        flushQuote();
        blocks.push({
          kind: 'attachmentLink',
          label: linkLabel || '內嵌教學影片／動畫',
          url: linkUrl,
          isPdf: false,
          isVideo: true,
        });
        continue;
      }
      if (isLikelyPdfOrDriveUrl(linkUrl) && isSafeInlineDocumentUrl(linkUrl)) {
        flushParagraph();
        flushQuote();
        blocks.push({
          kind: 'attachmentLink',
          label: linkLabel || '內嵌 PDF／雲端文件',
          url: linkUrl,
          isPdf: true,
          isVideo: false,
        });
        continue;
      }
    }

    if (/^https?:\/\/\S+$/i.test(trimmed)) {
      if (isLikelyImageUrl(trimmed)) {
        flushParagraph();
        flushQuote();
        blocks.push({
          kind: 'image',
          alt: '教學附圖',
          url: trimmed,
        });
        continue;
      }
      if (isVideoAttachmentUrl(trimmed)) {
        flushParagraph();
        flushQuote();
        blocks.push({
          kind: 'attachmentLink',
          label: '內嵌教學影片／動畫',
          url: trimmed,
          isPdf: false,
          isVideo: true,
        });
        continue;
      }
      if (isLikelyPdfOrDriveUrl(trimmed) && isSafeInlineDocumentUrl(trimmed)) {
        flushParagraph();
        flushQuote();
        const resolved = resolveInlinePdfTarget(trimmed);
        blocks.push({
          kind: 'attachmentLink',
          label: resolved?.badge || '內嵌 PDF／雲端文件',
          url: trimmed,
          isPdf: true,
          isVideo: false,
        });
        continue;
      }
    }

    paragraphBuf.push(trimmed);
  }

  flushParagraph();
  flushQuote();
  while (blocks.length > 0 && blocks[blocks.length - 1].kind === 'spacer') {
    blocks.pop();
  }
  return blocks;
}

function drawCoverDecorativeMotif(
  ctx: CanvasRenderingContext2D,
  palette: PdfThemePalette,
): void {
  ctx.save();
  ctx.strokeStyle = palette.border;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 2;

  // Concentric editorial compass arcs in top-right corner
  const cx = PAGE_W - 140;
  const cy = 220;
  for (const r of [90, 150, 210]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.4, Math.PI * 1.45);
    ctx.stroke();
  }

  // Subtle geometric grid dots
  ctx.fillStyle = palette.accent;
  ctx.globalAlpha = 0.16;
  for (let gx = PAGE_W - 320; gx <= PAGE_W - 92; gx += 28) {
    for (let gy = 84; gy <= 280; gy += 28) {
      ctx.beginPath();
      ctx.arc(gx, gy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function sanitizePdfFileName(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return `${cleaned || 'teaching-resource-ebook'}.pdf`;
}

export interface GeneratedEbookInlinePdfOverlay {
  id: string;
  pageNumber: number;
  title: string;
  url: string;
  iframeUrl: string;
  mediaType?: 'iframe' | 'video';
  headerCenterYRatio?: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
}

export interface GeneratedResourcePdfResult {
  blob: Blob;
  bytes: Uint8Array;
  file: File;
  tocEntries: EbookTocEntry[];
  pageCount: number;
  inlinePdfOverlays: GeneratedEbookInlinePdfOverlay[];
}

interface RasterizedAttachmentPdf {
  totalPdfPages: number;
  renderedCanvases: HTMLCanvasElement[];
  pageHeadings: string[];
}

const MAX_ATTACHMENT_PDF_BYTES = 20 * 1024 * 1024;
const MAX_ATTACHMENT_EMBED_PAGES = 24;

async function fetchPdfBytesWithTimeout(
  url: string,
  headers?: Record<string, string>,
): Promise<Uint8Array | null> {
  if (typeof window === 'undefined') return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, {
      headers,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const lenHeader = Number(res.headers.get('content-length') || 0);
    if (lenHeader > MAX_ATTACHMENT_PDF_BYTES) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_ATTACHMENT_PDF_BYTES) {
      return null;
    }
    const bytes = new Uint8Array(buf);
    const headLen = Math.min(1024, bytes.byteLength);
    let headText = '';
    for (let i = 0; i < headLen; i++) {
      headText += String.fromCharCode(bytes[i]);
    }
    return headText.includes('%PDF-') ? bytes : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchAndRasterizeAttachmentPdf(
  rawUrl: string,
): Promise<RasterizedAttachmentPdf | null> {
  if (typeof document === 'undefined' || !isSafeInlineDocumentUrl(rawUrl)) {
    return null;
  }

  const trimmed = rawUrl.trim();
  // Google Docs/Slides/Sheets/Forms are HTML web viewers, not raw PDF binaries — use interactive iframe overlay
  if (/docs\.google\.com\//i.test(trimmed)) {
    return null;
  }

  const driveFileId = extractGoogleDriveFileId(trimmed);
  const candidates: Array<{url: string; headers?: Record<string, string>}> = [];

  if (driveFileId) {
    const isGitHubPages =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.github.io');
    const token = getAccessToken();
    if (token) {
      candidates.push({
        url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
        headers: {Authorization: `Bearer ${token}`},
      });
    }
    if (!isGitHubPages) {
      candidates.push({
        url: `/api/drive-pdf/${encodeURIComponent(driveFileId)}`,
      });
    }
  } else if (
    trimmed.startsWith('./') ||
    trimmed.startsWith('/') ||
    /\.pdf(?:[?#].*)?$/i.test(trimmed)
  ) {
    candidates.push({url: trimmed});
  }

  if (candidates.length === 0) return null;

  let pdfBytes: Uint8Array | null = null;
  for (const cand of candidates) {
    pdfBytes = await fetchPdfBytesWithTimeout(cand.url, cand.headers);
    if (pdfBytes) break;
  }
  if (!pdfBytes) return null;

  let loadedDoc: Awaited<ReturnType<typeof loadPdfDocumentWithFallback>>['doc'] | null =
    null;
  let workerHandle: InThreadPdfWorkerHandle | null = null;
  const renderedCanvases: HTMLCanvasElement[] = [];
  const pageHeadings: string[] = [];

  try {
    const res = await loadPdfDocumentWithFallback({
      buildSourceParams: () => ({data: pdfBytes!.slice()}),
      onFallbackWorkerChange: (handle) => {
        workerHandle = handle;
      },
    });
    const pdfDoc = res.doc;
    if (!pdfDoc) return null;
    loadedDoc = pdfDoc;
    const totalPdfPages = pdfDoc.numPages;
    const renderCount = Math.min(totalPdfPages, MAX_ATTACHMENT_EMBED_PAGES);
    const maxDrawW = CONTENT_W - 16;
    const maxDrawH = 1384;

    for (let p = 1; p <= renderCount; p++) {
      const page = await pdfDoc.getPage(p);
      const vp1 = page.getViewport({scale: 1});
      if (vp1.width <= 0 || vp1.height <= 0) continue;

      let detectedHeading = '';
      try {
        const tc = await page.getTextContent();
        const items = (
          tc.items as Array<{str?: string; transform?: number[]; height?: number}>
        ).filter((it) => (it.str || '').trim().length > 0);
        const groups: Array<{y: number; size: number; parts: string[]}> = [];
        for (const it of items) {
          const text = (it.str || '').trim();
          const t = it.transform;
          const size = t
            ? Math.max(Math.hypot(t[0], t[1]), Math.abs(t[3]), it.height || 0)
            : it.height || 0;
          const yPos = t ? t[5] : 0;
          const existing = groups.find(
            (g) => Math.abs(g.y - yPos) <= Math.max(4, size * 0.45),
          );
          if (existing) {
            existing.parts.push(text);
            existing.size = Math.max(existing.size, size);
          } else {
            groups.push({y: yPos, size, parts: [text]});
          }
        }
        const candidateLines = groups
          .map((g) => ({
            text: g.parts
              .reduce((acc, part) => {
                if (!acc) return part;
                const prevChar = acc[acc.length - 1];
                const nextChar = part[0];
                const bothCjk =
                  /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(prevChar) &&
                  /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(nextChar);
                return bothCjk ? `${acc}${part}` : `${acc} ${part}`;
              }, '')
              .replace(/\s+/g, ' ')
              .trim(),
            size: g.size,
            y: g.y,
          }))
          .filter(
            (l) =>
              l.text.length >= 2 &&
              !/^(?:第\s*)?\d+(?:\s*[/／]\s*\d+)?(?:\s*頁)?$/i.test(l.text) &&
              !/^https?:\/\//i.test(l.text),
          )
          .sort((a, b) =>
            Math.abs(b.size - a.size) > 1.2 ? b.size - a.size : b.y - a.y,
          );
        if (candidateLines[0]) {
          const picked = candidateLines[0].text;
          detectedHeading =
            picked.length > 34 ? `${picked.slice(0, 33)}…` : picked;
        }
      } catch {
        detectedHeading = '';
      }

      const targetW = Math.min(maxDrawW, maxDrawH * (vp1.width / vp1.height));
      const scale = Math.max(1.2, (targetW / vp1.width) * 1.45);
      const renderVp = page.getViewport({scale});

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = Math.max(1, Math.round(renderVp.width));
      pageCanvas.height = Math.max(1, Math.round(renderVp.height));
      const pCtx =
        pageCanvas.getContext('2d', {alpha: false}) ||
        pageCanvas.getContext('2d');
      if (!pCtx) continue;

      pCtx.fillStyle = '#FFFFFF';
      pCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      await page.render({
        canvas: pageCanvas,
        canvasContext: pCtx,
        viewport: renderVp,
      }).promise;

      renderedCanvases.push(pageCanvas);
      pageHeadings.push(detectedHeading);
    }

    if (renderedCanvases.length === 0) return null;
    return {totalPdfPages, renderedCanvases, pageHeadings};
  } catch {
    renderedCanvases.forEach((c) => {
      c.width = 0;
      c.height = 0;
    });
    return null;
  } finally {
    if (loadedDoc) {
      await loadedDoc.cleanup().catch(() => {});
    }
    const handleToDestroy = workerHandle as InThreadPdfWorkerHandle | null;
    handleToDestroy?.destroy();
  }
}

export async function generateResourceEbookPdf(
  resource: TeachingResource,
): Promise<GeneratedResourcePdfResult> {
  await waitForDocumentFonts();

  const palette = resolvePalette(resource);
  const coverImage = await loadSafeCoverImage(resource.coverImageUrl);
  const pages: HTMLCanvasElement[] = [];

  // ==========================================
  // PAGE 1: Editorial Book Cover
  // ==========================================
  {
    const {canvas, ctx} = createPaperPageCanvas('#FBF9F5');

    // Top structural accent stripe
    const grad = ctx.createLinearGradient(0, 0, PAGE_W, 0);
    grad.addColorStop(0, palette.deep);
    grad.addColorStop(0.55, palette.primary);
    grad.addColorStop(1, palette.accent);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, PAGE_W, 24);

    // Subtle left spine rule
    ctx.fillStyle = palette.primary;
    ctx.globalAlpha = 0.08;
    ctx.fillRect(0, 24, 34, PAGE_H - 24);
    ctx.globalAlpha = 1;

    drawCoverDecorativeMotif(ctx, palette);

    let y = 112;

    // Publisher masthead line
    ctx.fillStyle = palette.primary;
    ctx.font = `700 22px ${SANS_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('臺北市西門國小數學領域社群 · PesMath 數位藏書閣', MARGIN_X, y);
    y += 42;

    ctx.strokeStyle = '#E5DFD3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, y);
    ctx.lineTo(PAGE_W - MARGIN_X, y);
    ctx.stroke();
    y += 56;

    // Kicker metadata
    const kickerText = [
      formatResourceGradeBand(resource.gradeBand),
      resource.resourceType,
      resource.sourceOrigin,
    ]
      .filter(Boolean)
      .join('  ·  ');
    ctx.fillStyle = palette.accent;
    ctx.font = `700 24px ${SANS_FONT}`;
    ctx.fillText(kickerText, MARGIN_X, y);
    y += 50;

    // Book Title
    const titleStr = (resource.title || '教學資源電子書').trim();
    const titleFontSize = titleStr.length > 26 ? 48 : 56;
    const titleLineH = titleStr.length > 26 ? 68 : 78;
    ctx.fillStyle = '#141210';
    ctx.font = `700 ${titleFontSize}px ${SERIF_FONT}`;
    const titleLines = wrapPlainText(ctx, titleStr, CONTENT_W, 4);
    for (const line of titleLines) {
      ctx.fillText(line, MARGIN_X, y);
      y += titleLineH;
    }
    y += 18;

    // Short accent divider under title
    ctx.fillStyle = palette.primary;
    ctx.fillRect(MARGIN_X, y, 132, 7);
    y += 42;

    // Optional Cover Image showcase frame
    if (coverImage && coverImage.naturalWidth > 0) {
      const boxH = 380;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(MARGIN_X, y, CONTENT_W, boxH, 18);
      ctx.clip();

      const scale = Math.max(
        CONTENT_W / coverImage.naturalWidth,
        boxH / coverImage.naturalHeight,
      );
      const drawW = coverImage.naturalWidth * scale;
      const drawH = coverImage.naturalHeight * scale;
      ctx.drawImage(
        coverImage,
        MARGIN_X + (CONTENT_W - drawW) / 2,
        y + (boxH - drawH) / 2,
        drawW,
        drawH,
      );
      ctx.restore();

      ctx.strokeStyle = '#E5DFD3';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(MARGIN_X, y, CONTENT_W, boxH, 18);
      ctx.stroke();

      y += boxH + 38;
    } else {
      y += 16;
    }

    // Editorial Summary Box
    const summaryText = (resource.summary || '').trim();
    if (summaryText) {
      ctx.font = `400 25px ${SANS_FONT}`;
      const sumLines = wrapPlainText(ctx, summaryText, CONTENT_W - 88, 7);
      const boxH = 74 + sumLines.length * 42 + 28;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E5DFD3';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(MARGIN_X, y, CONTENT_W, boxH, 16);
      ctx.fill();
      ctx.stroke();

      // Left accent bar inside box
      ctx.fillStyle = palette.primary;
      ctx.beginPath();
      ctx.roundRect(MARGIN_X, y, 10, boxH, [16, 0, 0, 16]);
      ctx.fill();

      ctx.fillStyle = palette.primary;
      ctx.font = `700 20px ${SANS_FONT}`;
      ctx.fillText('內容提要與編撰導讀', MARGIN_X + 40, y + 30);

      ctx.fillStyle = '#292524';
      ctx.font = `400 25px ${SANS_FONT}`;
      let sy = y + 72;
      for (const sLine of sumLines) {
        ctx.fillText(sLine, MARGIN_X + 40, sy);
        sy += 42;
      }
      y += boxH + 36;
    }

    // Tags Row
    const tags = (resource.topicTags || '')
      .split(/[,，、;；]/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tags.length > 0 && y < 1420) {
      ctx.fillStyle = '#57534E';
      ctx.font = `500 22px ${SANS_FONT}`;
      const tagsLine = tags.map((t) => `#${t}`).join('    ');
      const wrappedTagLines = wrapPlainText(ctx, tagsLine, CONTENT_W, 2);
      for (const tl of wrappedTagLines) {
        ctx.fillText(tl, MARGIN_X, y);
        y += 34;
      }
    }

    // Cover Footer Metadata Card
    const footerCardY = 1480;
    ctx.fillStyle = palette.tint;
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(MARGIN_X, footerCardY, CONTENT_W, 132, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#57534E';
    ctx.font = `500 20px ${SANS_FONT}`;
    ctx.fillText('編撰／整理者', MARGIN_X + 36, footerCardY + 30);
    ctx.fillText('收錄與發布日期', MARGIN_X + CONTENT_W * 0.52, footerCardY + 30);

    ctx.fillStyle = '#1C1917';
    ctx.font = `700 27px ${SANS_FONT}`;
    ctx.fillText(
      resource.author || 'PesMath 數學領域社群',
      MARGIN_X + 36,
      footerCardY + 66,
    );
    ctx.font = `700 27px ${MONO_FONT}`;
    ctx.fillText(
      resource.publishedAt || new Date().toISOString().slice(0, 10),
      MARGIN_X + CONTENT_W * 0.52,
      footerCardY + 66,
    );

    pages.push(canvas);
  }

  // ==========================================
  // PAGES 2..N: Paginated Content Pages
  // ==========================================
  const strippedContent = stripGeneratedEbookTocSection(resource.content || '');
  const rawBody =
    strippedContent ||
    (resource.summary || '').trim() ||
    '此教學資源尚未填寫詳細內文筆記。';

  const blocks = parseMarkdownBlocks(rawBody, resource.title || '');
  const uniqueInlineImageUrls = Array.from(
    new Set(
      blocks
        .filter((b): b is Extract<MarkdownBlock, {kind: 'image'}> => b.kind === 'image')
        .map((b) => b.url),
    ),
  ).slice(0, 12);
  const inlineImagesMap = new Map<string, HTMLImageElement>();
  if (uniqueInlineImageUrls.length > 0) {
    const loadedPairs = await Promise.all(
      uniqueInlineImageUrls.map(async (u) => {
        const img = await loadSafeCoverImage(u);
        return img ? ([u, img] as const) : null;
      }),
    );
    loadedPairs.forEach((pair) => {
      if (pair) inlineImagesMap.set(pair[0], pair[1]);
    });
  }

  const driveVideoMetaMap = new Map<string, {aspect: number}>();
  const driveAttachmentUrls = Array.from(
    new Set(
      blocks
        .filter(
          (b): b is Extract<MarkdownBlock, {kind: 'attachmentLink'}> =>
            b.kind === 'attachmentLink' && Boolean(extractGoogleDriveFileId(b.url)),
        )
        .map((b) => b.url),
    ),
  ).slice(0, 8);
  const accessToken = getAccessToken();
  if (accessToken && driveAttachmentUrls.length > 0 && typeof window !== 'undefined') {
    await Promise.all(
      driveAttachmentUrls.map(async (u) => {
        const fileId = extractGoogleDriveFileId(u);
        if (!fileId) return;
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3500);
        try {
          const res = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=mimeType,videoMediaMetadata`,
            {
              headers: {Authorization: `Bearer ${accessToken}`},
              signal: controller.signal,
            },
          );
          if (!res.ok) return;
          const meta = (await res.json()) as {
            mimeType?: string;
            videoMediaMetadata?: {width?: number; height?: number};
          };
          if (meta.mimeType && /^video\//i.test(meta.mimeType)) {
            const vw = meta.videoMediaMetadata?.width || 0;
            const vh = meta.videoMediaMetadata?.height || 0;
            const aspect =
              vw > 0 && vh > 0
                ? Math.max(0.5, Math.min(2.4, vw / vh))
                : 16 / 9;
            driveVideoMetaMap.set(u, {aspect});
          }
        } catch {
          // Ignore Drive metadata probe failures cleanly
        } finally {
          window.clearTimeout(timer);
        }
      }),
    );
  }

  const uniqueAttachmentUrls = Array.from(
    new Set(
      blocks
        .filter(
          (b): b is Extract<MarkdownBlock, {kind: 'attachmentLink'}> =>
            b.kind === 'attachmentLink' &&
            b.isPdf &&
            !b.isVideo &&
            !isLikelyInlineInteractiveUrl(b.url) &&
            !driveVideoMetaMap.has(b.url),
        )
        .map((b) => b.url),
    ),
  ).slice(0, 6);
  const attachmentPdfMap = new Map<string, RasterizedAttachmentPdf>();
  if (uniqueAttachmentUrls.length > 0) {
    const loadedPdfPairs = await Promise.all(
      uniqueAttachmentUrls.map(async (u) => {
        const rendered = await fetchAndRasterizeAttachmentPdf(u);
        return rendered ? ([u, rendered] as const) : null;
      }),
    );
    loadedPdfPairs.forEach((pair) => {
      if (pair) attachmentPdfMap.set(pair[0], pair[1]);
    });
  }

  const inlinePdfOverlays: GeneratedEbookInlinePdfOverlay[] = [];
  const pdfLinkAnnotations: Array<{
    pageNumber: number;
    x: number;
    y: number;
    w: number;
    h: number;
    url: string;
  }> = [];

  const tocEntries: EbookTocEntry[] = [
    {
      id: 'ebook-cover',
      order: '00',
      title: '封面與內容提要',
      startPage: 1,
      pageNote: '1',
      level: 1,
    },
  ];

  let {canvas, ctx} = createPaperPageCanvas('#FFFFFF');
  let y = BODY_TOP_Y;
  let sectionCounter = 0;

  const commitPageAndStartNext = () => {
    pages.push(canvas);
    const next = createPaperPageCanvas('#FFFFFF');
    canvas = next.canvas;
    ctx = next.ctx;
    y = BODY_TOP_Y;
  };

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > CONTENT_BOTTOM_Y && y > BODY_TOP_Y + 20) {
      commitPageAndStartNext();
    }
  };

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const block = blocks[bIdx];
    const currentPdfPageNumber = () => pages.length + 1;

    if (block.kind === 'spacer') {
      if (y > BODY_TOP_Y + 8) {
        if (y + block.height > CONTENT_BOTTOM_Y) {
          commitPageAndStartNext();
        } else {
          y += block.height;
        }
      }
      continue;
    }

    if (block.kind === 'image') {
      const loadedImg = inlineImagesMap.get(block.url) || null;
      if (loadedImg && loadedImg.naturalWidth > 0) {
        const maxImgW = CONTENT_W;
        const maxImgH = 680;
        const ratio = Math.min(
          maxImgW / loadedImg.naturalWidth,
          maxImgH / loadedImg.naturalHeight,
          1,
        );
        const drawW = Math.max(160, Math.round(loadedImg.naturalWidth * ratio));
        const drawH = Math.max(120, Math.round(loadedImg.naturalHeight * ratio));
        const drawX = MARGIN_X + Math.round((CONTENT_W - drawW) / 2);
        const captionH = block.alt ? 34 : 0;
        ensureSpace(drawH + captionH + 30);

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(drawX, y, drawW, drawH, 14);
        ctx.clip();
        ctx.drawImage(loadedImg, drawX, y, drawW, drawH);
        ctx.restore();

        ctx.strokeStyle = '#E5DFD3';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(drawX, y, drawW, drawH, 14);
        ctx.stroke();

        y += drawH + 10;
        if (block.alt) {
          ctx.fillStyle = '#57534E';
          ctx.font = `500 18px ${SANS_FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(`圖：${block.alt}`, PAGE_W / 2, y);
          y += 28;
        }
        y += 14;
      } else {
        ctx.font = `700 22px ${SANS_FONT}`;
        const labelLines = wrapPlainText(ctx, block.alt || '教學附圖', CONTENT_W - 60, 2);
        ctx.font = `400 17px ${MONO_FONT}`;
        const urlLines = wrapPlainText(ctx, block.url, CONTENT_W - 60, 2);
        const cardH = 38 + labelLines.length * 32 + urlLines.length * 26 + 22;
        ensureSpace(cardH + 16);

        ctx.fillStyle = '#FBF9F5';
        ctx.strokeStyle = '#E5DFD3';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(MARGIN_X, y, CONTENT_W, cardH, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = palette.primary;
        ctx.font = `700 17px ${SANS_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('連結附圖', MARGIN_X + 24, y + 18);

        let ty = y + 48;
        ctx.fillStyle = '#1C1917';
        ctx.font = `700 22px ${SANS_FONT}`;
        for (const l of labelLines) {
          ctx.fillText(l, MARGIN_X + 24, ty);
          ty += 32;
        }
        ctx.fillStyle = '#57534E';
        ctx.font = `400 17px ${MONO_FONT}`;
        for (const u of urlLines) {
          ctx.fillText(u, MARGIN_X + 24, ty);
          ty += 26;
        }
        y += cardH + 18;
      }
      continue;
    }

    if (block.kind === 'attachmentLink') {
      const isVideoAttachment = Boolean(
        block.isVideo || driveVideoMetaMap.has(block.url),
      );
      const rasterized =
        !isVideoAttachment && block.isPdf
          ? attachmentPdfMap.get(block.url) || null
          : null;

      if (rasterized && rasterized.renderedCanvases.length > 0) {
        const totalAttachmentPages = rasterized.totalPdfPages;
        const maxDrawW = CONTENT_W - 16;
        const maxDrawH = 1382;

        rasterized.renderedCanvases.forEach((attCanvas, attIdx) => {
          const attPageNo = attIdx + 1;
          const aspect = attCanvas.width / Math.max(1, attCanvas.height);
          const drawW = Math.min(maxDrawW, Math.round(maxDrawH * aspect));
          const drawH = Math.min(maxDrawH, Math.round(drawW / Math.max(0.25, aspect)));
          const headerH = 44;
          const padY = 8;
          const footerNoteH =
            attIdx === rasterized.renderedCanvases.length - 1 &&
            totalAttachmentPages > rasterized.renderedCanvases.length
              ? 34
              : 0;
          const frameH = headerH + padY + drawH + padY + footerNoteH;

          ensureSpace(frameH + 14);

          const bookPageNo = currentPdfPageNumber();
          const slideHeading = (rasterized.pageHeadings[attIdx] || '').trim();
          const hasMultipleAttPages = rasterized.renderedCanvases.length > 1;
          if (attIdx === 0 && !hasMultipleAttPages) {
            tocEntries.push({
              id: `pdf-att-${bIdx}-${bookPageNo}`,
              title: slideHeading || block.label,
              startPage: bookPageNo,
              pageNote: String(bookPageNo),
              level: 2,
            });
          } else if (hasMultipleAttPages) {
            const pageLabelTitle = slideHeading
              ? attIdx === 0
                ? `封面：${slideHeading}`
                : slideHeading
              : `${block.label}（第 ${attPageNo} 頁）`;
            tocEntries.push({
              id: `pdf-att-${bIdx}-p${attPageNo}-${bookPageNo}`,
              order: String(attPageNo).padStart(2, '0'),
              title: pageLabelTitle,
              startPage: bookPageNo,
              pageNote: String(bookPageNo),
              level: attIdx === 0 ? 1 : 2,
            });
          }

          // Outer frame
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = palette.border;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(MARGIN_X, y, CONTENT_W, frameH, 16);
          ctx.fill();
          ctx.stroke();

          // Header strip
          ctx.fillStyle = palette.tint;
          ctx.beginPath();
          ctx.roundRect(MARGIN_X, y, CONTENT_W, headerH, [16, 16, 0, 0]);
          ctx.fill();

          ctx.fillStyle = palette.primary;
          ctx.beginPath();
          ctx.roundRect(MARGIN_X + 16, y + 8, 88, 28, 8);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `700 14px ${SANS_FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('內嵌 PDF', MARGIN_X + 60, y + 22);

          ctx.fillStyle = '#141210';
          ctx.font = `700 19px ${SANS_FONT}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          const titleLine =
            wrapPlainText(ctx, block.label, CONTENT_W - 290, 1)[0] || block.label;
          ctx.fillText(titleLine, MARGIN_X + 116, y + 22);

          ctx.fillStyle = '#57534E';
          ctx.font = `600 15px ${MONO_FONT}`;
          ctx.textAlign = 'right';
          ctx.fillText(
            `第 ${attPageNo} / ${totalAttachmentPages} 頁`,
            MARGIN_X + CONTENT_W - 18,
            y + 22,
          );

          // Draw PDF page cleanly centered at maximum natural proportion inside the frame
          const drawX = MARGIN_X + Math.round((CONTENT_W - drawW) / 2);
          const drawY = y + headerH + padY;
          ctx.drawImage(attCanvas, drawX, drawY, drawW, drawH);
          ctx.strokeStyle = '#E7E5E4';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(drawX, drawY, drawW, drawH);

          // Register clickable link on the header strip for exported PDF readers
          if (isSafeInlineDocumentUrl(block.url)) {
            pdfLinkAnnotations.push({
              pageNumber: currentPdfPageNumber(),
              x: MARGIN_X,
              y,
              w: CONTENT_W,
              h: headerH,
              url: block.url,
            });
          }

          if (footerNoteH > 0) {
            ctx.fillStyle = palette.primary;
            ctx.font = `500 15px ${SANS_FONT}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(
              `以上為前 ${rasterized.renderedCanvases.length} 頁完整預覽（原檔共 ${totalAttachmentPages} 頁，點擊上方標題可開啟全檔）`,
              PAGE_W / 2,
              y + headerH + padY + drawH + padY + 13,
            );
          }

          attCanvas.width = 0;
          attCanvas.height = 0;
          y += frameH + 18;
        });
        continue;
      }

      // Tier 2A: Widescreen interactive video / animation viewer overlay (no giant letterbox bars)
      const inlineTarget =
        isVideoAttachment || block.isPdf
          ? resolveInlinePdfTarget(block.url, block.label)
          : null;

      if (isVideoAttachment) {
        const videoAspect = driveVideoMetaMap.get(block.url)?.aspect || 16 / 9;
        const headerH = 62;
        const innerW = CONTENT_W - 4;
        const embeddableVideoUrl =
          toSlideEmbeddableUrl(block.url, 'video') ||
          inlineTarget?.iframeUrl ||
          block.url;
        const isDirectVideo = isDirectVideoFileUrl(block.url);
        const isDriveVideoViewer =
          !isDirectVideo && /drive\.google\.com/i.test(embeddableVideoUrl);
        const baseVideoH = Math.round(innerW / Math.max(0.45, videoAspect));
        const innerH = Math.min(
          1240,
          Math.max(360, baseVideoH + (isDriveVideoViewer ? 76 : 0)),
        );
        const slotH = headerH + innerH;
        ensureSpace(slotH + 18);

        const bookPageNo = currentPdfPageNumber();
        tocEntries.push({
          id: `video-att-${bIdx}-${bookPageNo}`,
          title: `🎬 ${block.label}`,
          startPage: bookPageNo,
          pageNote: String(bookPageNo),
          level: 2,
        });

        // Outer rounded frame
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(MARGIN_X, y, CONTENT_W, slotH, 16);
        ctx.fill();
        ctx.stroke();

        // Clean top header bar (right edge kept clear for interactive 另開 button)
        ctx.fillStyle = palette.tint;
        ctx.beginPath();
        ctx.roundRect(MARGIN_X, y, CONTENT_W, headerH, [16, 16, 0, 0]);
        ctx.fill();

        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.roundRect(MARGIN_X + 18, y + 16, 96, 30, 8);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 15px ${SANS_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('內嵌影片', MARGIN_X + 66, y + 31);

        ctx.fillStyle = '#141210';
        ctx.font = `700 20px ${SANS_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const headingText =
          wrapPlainText(ctx, block.label, CONTENT_W - 290, 1)[0] || block.label;
        ctx.fillText(headingText, MARGIN_X + 128, y + 31);

        // Dark fallback backdrop under interactive player
        const innerY = y + headerH;
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(MARGIN_X + 2, innerY, innerW, innerH - 2);

        ctx.fillStyle = '#E2E8F0';
        ctx.font = `600 20px ${SANS_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          `教學影片／動畫：${headingText}`,
          PAGE_W / 2,
          innerY + innerH * 0.44,
        );
        ctx.fillStyle = '#94A3B8';
        ctx.font = `400 15px ${MONO_FONT}`;
        const shortUrlLine =
          wrapPlainText(ctx, block.url, CONTENT_W - 120, 1)[0] || block.url;
        ctx.fillText(shortUrlLine, PAGE_W / 2, innerY + innerH * 0.54);

        inlinePdfOverlays.push({
          id: `inline-video-ov-${bIdx}-${bookPageNo}`,
          pageNumber: bookPageNo,
          title: block.label,
          url: block.url,
          iframeUrl: embeddableVideoUrl,
          mediaType: isDirectVideo ? 'video' : 'iframe',
          headerCenterYRatio: (y + headerH / 2) / PAGE_H,
          xRatio: (MARGIN_X + 2) / PAGE_W,
          yRatio: innerY / PAGE_H,
          wRatio: innerW / PAGE_W,
          hRatio: (innerH - 2) / PAGE_H,
        });

        if (isSafeInlineDocumentUrl(block.url)) {
          pdfLinkAnnotations.push({
            pageNumber: bookPageNo,
            x: MARGIN_X,
            y,
            w: CONTENT_W,
            h: slotH,
            url: block.url,
          });
        }

        y += slotH + 22;
        continue;
      }

      // Tier 2B: Interactive embedded PDF / Google Docs / Scratch / GeoGebra viewer frame
      if (inlineTarget) {
        const headerH = 58;
        const isScratchInteractive =
          /(?:scratch\.mit\.edu\/projects\/\d+|turbowarp\.org\/\d+)/i.test(
            block.url,
          );
        const isGeogebraInteractive = /geogebra\.org\//i.test(block.url);
        const isPresentation = /docs\.google\.com\/presentation\//i.test(block.url);
        const fullBodyH = CONTENT_BOTTOM_Y - BODY_TOP_Y - 12; // ~1474px -> full A4 portrait aspect
        let slotH: number;

        if (isScratchInteractive) {
          slotH = headerH + Math.round((CONTENT_W - 4) * (402 / 485));
          ensureSpace(slotH + 18);
        } else if (isPresentation || isGeogebraInteractive) {
          slotH = headerH + Math.round((CONTENT_W - 4) * 0.625);
          ensureSpace(slotH + 18);
        } else {
          const remainingH = CONTENT_BOTTOM_Y - y - 16;
          if (remainingH >= 1260) {
            slotH = Math.min(fullBodyH, remainingH);
          } else {
            if (y > BODY_TOP_Y + 20) {
              commitPageAndStartNext();
            }
            slotH = fullBodyH;
          }
        }

        const bookPageNo = currentPdfPageNumber();
        tocEntries.push({
          id: `pdf-att-${bIdx}-${bookPageNo}`,
          title: `${isScratchInteractive || isGeogebraInteractive ? '🧩' : '📄'} ${block.label}`,
          startPage: bookPageNo,
          pageNote: String(bookPageNo),
          level: 2,
        });

        // Outer frame drawn onto backing canvas (provides crisp border & clean fallback when downloaded)
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(MARGIN_X, y, CONTENT_W, slotH, 16);
        ctx.fill();
        ctx.stroke();

        // Top frame bar (right edge kept clear for interactive 另開 button)
        ctx.fillStyle = palette.tint;
        ctx.beginPath();
        ctx.roundRect(MARGIN_X, y, CONTENT_W, headerH, [16, 16, 0, 0]);
        ctx.fill();

        const badgeColor = isScratchInteractive
          ? '#D97706'
          : isGeogebraInteractive
            ? '#0F766E'
            : palette.primary;
        const badgeLabel = isScratchInteractive
          ? '互動舞台'
          : isGeogebraInteractive
            ? '互動幾何'
            : '內嵌 PDF';

        ctx.fillStyle = badgeColor;
        ctx.beginPath();
        ctx.roundRect(MARGIN_X + 18, y + 14, 96, 30, 8);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 15px ${SANS_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeLabel, MARGIN_X + 66, y + 29);

        ctx.fillStyle = '#141210';
        ctx.font = `700 20px ${SANS_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const headingText =
          wrapPlainText(ctx, block.label, CONTENT_W - 290, 1)[0] || block.label;
        ctx.fillText(headingText, MARGIN_X + 128, y + 29);

        // Interior print/fallback box under the live iframe overlay
        const innerY = y + headerH;
        const innerH = slotH - headerH;
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(MARGIN_X + 2, innerY, CONTENT_W - 4, innerH - 2);

        ctx.fillStyle = '#475569';
        ctx.font = `600 21px ${SANS_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          `內嵌文件：${headingText}`,
          PAGE_W / 2,
          innerY + innerH * 0.44,
        );
        ctx.fillStyle = '#64748B';
        ctx.font = `400 16px ${MONO_FONT}`;
        const shortUrlLine =
          wrapPlainText(ctx, block.url, CONTENT_W - 120, 1)[0] || block.url;
        ctx.fillText(shortUrlLine, PAGE_W / 2, innerY + innerH * 0.53);

        inlinePdfOverlays.push({
          id: `inline-pdf-ov-${bIdx}-${bookPageNo}`,
          pageNumber: bookPageNo,
          title: block.label,
          url: block.url,
          iframeUrl: inlineTarget.iframeUrl,
          mediaType: 'iframe',
          headerCenterYRatio: (y + headerH / 2) / PAGE_H,
          xRatio: (MARGIN_X + 2) / PAGE_W,
          yRatio: innerY / PAGE_H,
          wRatio: (CONTENT_W - 4) / PAGE_W,
          hRatio: (innerH - 2) / PAGE_H,
        });

        if (isSafeInlineDocumentUrl(block.url)) {
          pdfLinkAnnotations.push({
            pageNumber: bookPageNo,
            x: MARGIN_X,
            y,
            w: CONTENT_W,
            h: slotH,
            url: block.url,
          });
        }

        y += slotH + 22;
        continue;
      }

      ctx.font = `700 23px ${SANS_FONT}`;
      const labelLines = wrapPlainText(ctx, block.label, CONTENT_W - 64, 2);
      ctx.font = `400 17px ${MONO_FONT}`;
      const urlLines = wrapPlainText(ctx, block.url, CONTENT_W - 64, 2);
      const cardH = 44 + labelLines.length * 34 + urlLines.length * 26 + 20;
      ensureSpace(cardH + 16);

      ctx.fillStyle = palette.tint;
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(MARGIN_X, y, CONTENT_W, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.primary;
      ctx.beginPath();
      ctx.roundRect(MARGIN_X, y, 8, cardH, [12, 0, 0, 12]);
      ctx.fill();

      ctx.fillStyle = palette.primary;
      ctx.font = `700 17px ${SANS_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(block.isPdf ? '串聯 PDF／文件附件' : '串聯外部資源', MARGIN_X + 28, y + 18);

      let ty = y + 48;
      ctx.fillStyle = '#141210';
      ctx.font = `700 23px ${SANS_FONT}`;
      for (const l of labelLines) {
        ctx.fillText(l, MARGIN_X + 28, ty);
        ty += 34;
      }
      ctx.fillStyle = '#57534E';
      ctx.font = `400 17px ${MONO_FONT}`;
      for (const u of urlLines) {
        ctx.fillText(u, MARGIN_X + 28, ty);
        ty += 26;
      }
      if (isSafeInlineDocumentUrl(block.url)) {
        pdfLinkAnnotations.push({
          pageNumber: currentPdfPageNumber(),
          x: MARGIN_X,
          y,
          w: CONTENT_W,
          h: cardH,
          url: block.url,
        });
      }
      y += cardH + 18;
      continue;
    }

    if (block.kind === 'hr') {
      ensureSpace(44);
      y += 14;
      ctx.strokeStyle = '#E7E5E4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, y);
      ctx.lineTo(PAGE_W - MARGIN_X, y);
      ctx.stroke();
      y += 28;
      continue;
    }

    if (block.kind === 'h2') {
      sectionCounter += 1;
      const cleanHeading = block.text.replace(/\*\*/g, '').trim();
      ctx.font = `700 34px ${SERIF_FONT}`;
      const headingLines = wrapPlainText(ctx, cleanHeading, CONTENT_W - 84, 3);
      const blockHeight = headingLines.length * 46 + 44;

      // Never leave a major section heading near the bottom of the page
      ensureSpace(blockHeight + 120);
      if (y > BODY_TOP_Y + 8) {
        y += 16;
      }

      const pageNo = currentPdfPageNumber();
      const orderStr = String(sectionCounter).padStart(2, '0');
      tocEntries.push({
        id: `sec-${sectionCounter}-${pageNo}`,
        order: orderStr,
        title: cleanHeading,
        startPage: pageNo,
        pageNote: String(pageNo),
        level: 1,
      });

      // Section pill badge
      ctx.fillStyle = palette.primary;
      ctx.beginPath();
      ctx.roundRect(MARGIN_X, y + 4, 58, 38, 8);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 20px ${MONO_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(orderStr, MARGIN_X + 29, y + 23);

      ctx.fillStyle = '#141210';
      ctx.font = `700 34px ${SERIF_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      let hy = y;
      for (const hLine of headingLines) {
        ctx.fillText(hLine, MARGIN_X + 74, hy);
        hy += 46;
      }

      y = hy + 6;
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, y);
      ctx.lineTo(PAGE_W - MARGIN_X, y);
      ctx.stroke();
      y += 26;
      continue;
    }

    if (block.kind === 'h3') {
      const cleanHeading = block.text.replace(/\*\*/g, '').trim();
      ctx.font = `700 27px ${SANS_FONT}`;
      const headingLines = wrapPlainText(ctx, cleanHeading, CONTENT_W - 26, 3);
      const blockHeight = headingLines.length * 38 + 24;
      ensureSpace(blockHeight + 90);

      if (y > BODY_TOP_Y + 8) {
        y += 10;
      }

      const pageNo = currentPdfPageNumber();
      tocEntries.push({
        id: `sub-${bIdx}-${pageNo}`,
        title: cleanHeading,
        startPage: pageNo,
        pageNote: String(pageNo),
        level: 2,
      });

      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.roundRect(MARGIN_X, y + 6, 8, Math.max(24, headingLines.length * 34 - 8), 4);
      ctx.fill();

      ctx.fillStyle = palette.deep;
      ctx.font = `700 27px ${SANS_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      for (const hLine of headingLines) {
        ctx.fillText(hLine, MARGIN_X + 22, y);
        y += 38;
      }
      y += 12;
      continue;
    }

    if (block.kind === 'blockquote') {
      const runs = parseInlineRuns(block.text);
      const lines = layoutInlineLines(ctx, runs, CONTENT_W - 72, 23);
      const lineH = 38;
      const boxH = lines.length * lineH + 36;
      ensureSpace(boxH + 14);

      ctx.fillStyle = palette.tint;
      ctx.beginPath();
      ctx.roundRect(MARGIN_X, y, CONTENT_W, boxH, 12);
      ctx.fill();

      ctx.fillStyle = palette.primary;
      ctx.beginPath();
      ctx.roundRect(MARGIN_X, y, 8, boxH, [12, 0, 0, 12]);
      ctx.fill();

      let qy = y + 20;
      for (const segs of lines) {
        drawInlineLine(ctx, segs, MARGIN_X + 34, qy, 23, '#334155', palette);
        qy += lineH;
      }
      y += boxH + 22;
      continue;
    }

    if (block.kind === 'ordered' || block.kind === 'bullet') {
      const fontSize = 24;
      const lineH = 40;
      const indentPx = block.indent * 40;
      const markerAreaW = block.kind === 'ordered' ? 42 : 28;
      const textStartX = MARGIN_X + indentPx + markerAreaW;
      const availW = PAGE_W - MARGIN_X - textStartX;
      const runs = parseInlineRuns(block.text);
      const lines = layoutInlineLines(ctx, runs, availW, fontSize);

      // Draw line by line, keeping at least the first line with its marker
      for (let i = 0; i < lines.length; i++) {
        if (y + lineH > CONTENT_BOTTOM_Y) {
          commitPageAndStartNext();
        }
        if (i === 0) {
          if (block.kind === 'ordered') {
            ctx.fillStyle = palette.primary;
            ctx.font = `700 22px ${MONO_FONT}`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(block.marker, MARGIN_X + indentPx, y + 2);
          } else {
            ctx.fillStyle = block.indent === 0 ? palette.primary : palette.accent;
            if (block.indent === 0) {
              ctx.beginPath();
              ctx.arc(MARGIN_X + indentPx + 10, y + 16, 5, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.strokeStyle = palette.accent;
              ctx.lineWidth = 2.2;
              ctx.beginPath();
              ctx.arc(MARGIN_X + indentPx + 10, y + 16, 4.5, 0, Math.PI * 2);
              ctx.stroke();
            }
          }
        }
        drawInlineLine(ctx, lines[i], textStartX, y, fontSize, '#292524', palette);
        y += lineH;
      }
      y += 10;
      continue;
    }

    // Standard Paragraph
    {
      const fontSize = 25;
      const lineH = 42;
      const runs = parseInlineRuns(block.text);
      const lines = layoutInlineLines(ctx, runs, CONTENT_W, fontSize);

      for (let i = 0; i < lines.length; i++) {
        if (y + lineH > CONTENT_BOTTOM_Y) {
          commitPageAndStartNext();
        }
        drawInlineLine(ctx, lines[i], MARGIN_X, y, fontSize, '#292524', palette);
        y += lineH;
      }
      y += block.tight ? 6 : 18;
    }
  }

  // Closing colophon mark
  if (y + 90 <= CONTENT_BOTTOM_Y) {
    y += 24;
    ctx.strokeStyle = '#E5DFD3';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X + 260, y);
    ctx.lineTo(PAGE_W - MARGIN_X - 260, y);
    ctx.stroke();

    ctx.fillStyle = '#78716C';
    ctx.font = `500 18px ${SANS_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      '— 全篇完 · 臺北市西門國小數學領域教學資源電子書 —',
      PAGE_W / 2,
      y + 18,
    );
  }

  pages.push(canvas);

  // ==========================================
  // Stamp Running Headers & Footers
  // ==========================================
  const totalPages = pages.length;
  const shortHeaderTitle =
    (resource.title || '').length > 34
      ? `${resource.title.slice(0, 33)}…`
      : resource.title || '教學資源電子書';

  pages.forEach((pageCanvas, idx) => {
    const pCtx = pageCanvas.getContext('2d')!;
    const pageNo = idx + 1;

    if (idx > 0) {
      // Running header on content pages
      pCtx.fillStyle = '#78716C';
      pCtx.font = `500 17px ${SANS_FONT}`;
      pCtx.textAlign = 'left';
      pCtx.textBaseline = 'middle';
      pCtx.fillText(shortHeaderTitle, MARGIN_X, HEADER_Y);

      pCtx.textAlign = 'right';
      pCtx.fillStyle = palette.primary;
      pCtx.font = `600 16px ${SANS_FONT}`;
      pCtx.fillText(resource.resourceType || '教學資源電子書', PAGE_W - MARGIN_X, HEADER_Y);

      pCtx.strokeStyle = '#E7E5E4';
      pCtx.lineWidth = 1.5;
      pCtx.beginPath();
      pCtx.moveTo(MARGIN_X, HEADER_Y + 26);
      pCtx.lineTo(PAGE_W - MARGIN_X, HEADER_Y + 26);
      pCtx.stroke();
    }

    // Footer rule & page numbering on all pages
    pCtx.strokeStyle = idx === 0 ? palette.border : '#E7E5E4';
    pCtx.lineWidth = 1.5;
    pCtx.beginPath();
    pCtx.moveTo(MARGIN_X, FOOTER_Y - 26);
    pCtx.lineTo(PAGE_W - MARGIN_X, FOOTER_Y - 26);
    pCtx.stroke();

    pCtx.fillStyle = '#78716C';
    pCtx.font = `400 17px ${SANS_FONT}`;
    pCtx.textAlign = 'left';
    pCtx.textBaseline = 'middle';
    pCtx.fillText('臺北市西門國小數學領域社群 · PesMath', MARGIN_X, FOOTER_Y);

    pCtx.textAlign = 'right';
    pCtx.font = `600 17px ${MONO_FONT}`;
    pCtx.fillText(`第 ${pageNo} / ${totalPages} 頁`, PAGE_W - MARGIN_X, FOOTER_Y);
  });

  // ==========================================
  // Assemble Multi-Page A4 PDF
  // ==========================================
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((pageCanvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = pageCanvas.toDataURL('image/jpeg', 0.92);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    const pageNo = idx + 1;
    pdfLinkAnnotations
      .filter((link) => link.pageNumber === pageNo)
      .forEach((link) => {
        pdf.link(
          (link.x / PAGE_W) * 210,
          (link.y / PAGE_H) * 297,
          (link.w / PAGE_W) * 210,
          (link.h / PAGE_H) * 297,
          {url: link.url},
        );
      });
  });

  const arrayBuffer = pdf.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuffer);
  const blob = new Blob([bytes], {type: 'application/pdf'});
  const fileName = sanitizePdfFileName(resource.title);
  const file = new File([blob], fileName, {type: 'application/pdf'});

  return {
    blob,
    bytes,
    file,
    tocEntries,
    pageCount: totalPages,
    inlinePdfOverlays,
  };
}
