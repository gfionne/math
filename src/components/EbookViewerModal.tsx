import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  List,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  MoreHorizontal,
  PanelLeft,
  QrCode,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Sun,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {formatResourceGradeBand} from '../data/seedResources';
import {TeachingResource} from '../types/journal';
import {getAccessToken} from '../services/googleAuth';
import {
  EbookTocEntry,
  findActiveTocEntry,
  parseTocEntriesFromContent,
  recordObservedPdfMetrics,
  resolveBookTocMeta,
  stripGeneratedEbookTocSection,
} from '../utils/ebookToc';
import {
  EbookReadingTheme,
  LoadedEbookEpub,
  parseEpubBuffer,
} from '../utils/epubLoader';
import {PdfFlipBookHandle, PdfFlipBookStage} from './PdfFlipBookStage';
import {HighlightedText} from './HighlightedText';
import {
  InThreadPdfWorkerHandle,
  loadPdfDocumentWithFallback,
} from '../utils/pdfWorkerFallback';
import {
  GeneratedEbookInlinePdfOverlay,
  generateResourceEbookPdf,
} from '../utils/resourcePdfEbook';
import {analyzePdfAndBuildResourceGuide} from '../utils/pdfGuideGenerator';
import {
  handleJournalImageError,
  normalizeDriveImageUrl,
} from '../utils/postFormatting';
import {
  extractInlinePdfLinksFromLine,
  InlinePdfEmbed,
  isLikelyInlinePdfOrDocUrl,
  isLikelyInlineVideoUrl,
  isSafeInlineDocumentUrl,
} from './InlinePdfEmbed';
import {DriveVideoEmbedFrame} from './DriveVideoEmbedFrame';
import {
  extractVimeoVideoId,
  extractYouTubeVideoId,
  isDirectVideoFileUrl,
} from '../utils/slideMedia';

const LOCAL_DRIVE_PDF_MIRRORS: Record<string, string> = {
  '1QGX7XWqy3ZmtElQZQ9JCyCl2EYelTufv':
    './assets/ebooks/constructed-response-math.pdf',
  '1Aq1-Cr0Dj9fpXpAvyDJaKQiJoLgitgoF':
    './assets/ebooks/math-picture-book-2020.pdf',
  '1YYmyk92i4JqELzcLeX70Q3QoLuKtGj7u':
    './assets/aistudio/05___________________________________ca456282.pdf',
  '1ulefjKBs05u5mIfkzBw0q2HLO4uXyl3M':
    './assets/ebooks/steam-education-guide.pdf',
  '1SPlRj74Jz5Riji7RHuc8HD9vGCLQoeMy':
    './assets/ebooks/steam-education-guide.pdf',
  '12so5bcWti0VuhWyN44c9x2jW6CtvJAlu':
    './assets/ebooks/ntue-lecture-1131128.pdf?v=4',
};

function resolveLocalMirrorPdfByTitle(resourceTitle?: string): string | undefined {
  const normalizedTitle = (resourceTitle || '').replace(/\s+/g, '');
  if (!normalizedTitle) return undefined;
  const normalizedTitleLower = normalizedTitle.toLowerCase();

  if (normalizedTitle.includes('國小高年級數學探究教學實作設計')) {
    return './assets/ebooks/ntue-lecture-1131128.pdf?v=4';
  }
  if (normalizedTitle.includes('建構反應題融入數學領域素養教學活動設計')) {
    return './assets/ebooks/constructed-response-math.pdf';
  }
  if (normalizedTitle.includes('數學領域素養導向評量示例彙編')) {
    return './assets/aistudio/05___________________________________ca456282.pdf';
  }
  if (normalizedTitle.includes('數學繪本素養導向教學活動設計')) {
    return './assets/ebooks/math-picture-book-2020.pdf';
  }
  if (normalizedTitle.includes('奠基活動融入數學領域素養教學活動設計')) {
    return './assets/aistudio/02___________________e2336a77.pdf';
  }
  if (normalizedTitle.includes('身體活動融入數學領域教學活動設計')) {
    return './assets/aistudio/01___________________af36b5ba.pdf';
  }
  if (normalizedTitle.includes('跨域玩數學')) {
    return './assets/aistudio/_________4__6772eea7.pdf';
  }
  if (normalizedTitle.includes('打破學科界線')) {
    return './assets/ebooks/steam-education-guide.pdf';
  }
  if (
    normalizedTitleLower.includes('steam教學方法') &&
    normalizedTitleLower.includes('從真實問題到跨域課程設計')
  ) {
    return './assets/ebooks/steam-teaching-methods-2026.pdf';
  }
  if (
    (normalizedTitleLower.includes('點亮課堂的跨域魔法') ||
      normalizedTitleLower.includes('從aigc到xr的steam教案')) &&
    normalizedTitleLower.includes('aigc') &&
    normalizedTitleLower.includes('xr')
  ) {
    return './assets/ebooks/aigc-to-xr-steam-2026.pdf';
  }
  if (
    normalizedTitleLower.includes('steam科學實驗') &&
    normalizedTitleLower.includes('程式設計')
  ) {
    return './assets/ebooks/steam-science-programming-2026.pdf';
  }
  if (
    normalizedTitleLower.includes('百年西門') &&
    (normalizedTitleLower.includes('校訂') ||
      normalizedTitleLower.includes('課程成果')) &&
    !normalizedTitleLower.includes('互動學習網')
  ) {
    return './assets/aistudio/resource_1798866229957______Scratch____________________2eaad4ba.pdf';
  }
  return undefined;
}

interface EbookViewerModalProps {
  resource: TeachingResource | null;
  initialPage?: number | null;
  initialTocTitle?: string | null;
  isTeacherAdmin?: boolean;
  onSaveResourceGuide?: (updated: TeachingResource) => Promise<void>;
  onClose: () => void;
  onOpenShareQr?: (url: string, title: string) => void;
  hubShareUrl?: string;
  onRequestSchoolSignIn?: () => void;
  renderNotes?: (content: string) => React.ReactNode;
}

type ViewerMode = 'pdf' | 'epub' | 'markdown' | 'iframe' | 'notes-only';
type PdfViewLayout = 'flipbook' | 'single' | 'spread' | 'scroll';
type SidebarTab = 'toc' | 'thumbs' | 'bookmarks';
type TocGroupMode = 'order' | 'grade' | 'category';

interface ResolvedEbookSource {
  mode: ViewerMode;
  embedUrl: string;
  rawUrl: string;
  formatLabel: string;
  downloadUrl?: string;
  downloadExt?: string;
  driveFileId?: string;
  fallbackPreviewUrl?: string;
  fallbackMirrorUrl?: string;
  isGeneratedFromNotes?: boolean;
}

interface PdfOutlineNode {
  id: string;
  title: string;
  pageNumber: number | null;
  level: number;
}

interface SearchHitItem {
  id: string;
  targetType: 'pdf-page' | 'epub-chapter' | 'md-block' | 'notes';
  pageOrIndex: number;
  label: string;
  snippet: string;
  blockAnchorId?: string;
}

function extractDriveFileId(url: string): string | null {
  const pathMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (pathMatch?.[1]) return pathMatch[1];
  try {
    const parsed = new URL(url);
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam)) return idParam;
  } catch {
    // ignore
  }
  return null;
}

function isSafeMediaOrLinkUrl(raw: string, baseUrl?: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const fallbackBase =
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    const parsed = new URL(trimmed, baseUrl || fallbackBase);
    if (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'data:' ||
      parsed.protocol === 'blob:'
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function resolveEbookSource(
  rawUrl?: string,
  resourceTitle?: string,
  hasNotesContent?: boolean,
): ResolvedEbookSource {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    if (hasNotesContent) {
      return {
        mode: 'pdf',
        embedUrl: '__generated_notes_pdf__',
        rawUrl: '',
        formatLabel: '自動排版電子書 (PDF)',
        downloadExt: 'pdf',
        isGeneratedFromNotes: true,
      };
    }
    return {
      mode: 'notes-only',
      embedUrl: '',
      rawUrl: '',
      formatLabel: '電子書導讀',
    };
  }

  if (trimmed.startsWith('data:application/pdf')) {
    return {
      mode: 'pdf',
      embedUrl: trimmed,
      rawUrl: trimmed,
      formatLabel: 'PDF 電子書',
      downloadUrl: trimmed,
      downloadExt: 'pdf',
    };
  }

  try {
    const base =
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    const parsed = new URL(trimmed, base);
    if (
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'blob:'
    ) {
      if (hasNotesContent) {
        return {
          mode: 'pdf',
          embedUrl: '__generated_notes_pdf__',
          rawUrl: '',
          formatLabel: '自動排版電子書 (PDF)',
          downloadExt: 'pdf',
          isGeneratedFromNotes: true,
        };
      }
      return {
        mode: 'notes-only',
        embedUrl: '',
        rawUrl: '',
        formatLabel: '電子書導讀',
      };
    }

    const ytId = extractYouTubeVideoId(trimmed);
    if (ytId) {
      return {
        mode: 'iframe',
        embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?rel=0`,
        rawUrl: trimmed,
        formatLabel: 'YouTube 教學影片',
      };
    }

    const vimeoId = extractVimeoVideoId(trimmed);
    if (vimeoId) {
      return {
        mode: 'iframe',
        embedUrl: `https://player.vimeo.com/video/${vimeoId}`,
        rawUrl: trimmed,
        formatLabel: 'Vimeo 教學影片',
      };
    }

    if (isDirectVideoFileUrl(trimmed)) {
      return {
        mode: 'iframe',
        embedUrl: trimmed,
        rawUrl: trimmed,
        formatLabel: '教學影片播放器',
      };
    }

    if (
      parsed.hostname.includes('drive.google.com') ||
      parsed.hostname.includes('drive.usercontent.google.com')
    ) {
      const fileId = extractDriveFileId(trimmed);
      if (fileId) {
        if (isLikelyInlineVideoUrl(trimmed, resourceTitle || '')) {
          return {
            mode: 'iframe',
            embedUrl: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`,
            rawUrl: trimmed,
            formatLabel: '雲端教學影片',
            driveFileId: fileId,
            fallbackPreviewUrl: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`,
          };
        }
        const normalizedTitle = (resourceTitle || '').replace(/\s+/g, '');
        const titleMirrorUrl = resolveLocalMirrorPdfByTitle(resourceTitle);
        const exactDriveMirrorUrl =
          fileId === '1QGX7XWqy3ZmtElQZQ9JCyCl2EYelTufv'
            ? normalizedTitle.includes('建構反應題融入數學領域素養教學活動設計')
              ? LOCAL_DRIVE_PDF_MIRRORS[fileId]
              : undefined
            : LOCAL_DRIVE_PDF_MIRRORS[fileId];
        const directDownloadUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
        return {
          mode: 'pdf',
          embedUrl: exactDriveMirrorUrl || directDownloadUrl,
          rawUrl: trimmed,
          formatLabel: '雲端 PDF 電子書',
          downloadUrl: exactDriveMirrorUrl || directDownloadUrl,
          downloadExt: 'pdf',
          driveFileId: fileId,
          fallbackPreviewUrl: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`,
          fallbackMirrorUrl: exactDriveMirrorUrl ? undefined : titleMirrorUrl,
        };
      }
    }

    if (parsed.hostname.includes('docs.google.com')) {
      const docMatch = parsed.pathname.match(
        /\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i,
      );
      if (docMatch?.[1] && docMatch?.[2]) {
        const previewUrl = `https://docs.google.com/${docMatch[1]}/d/${docMatch[2]}/preview`;
        const titleMirrorUrl = resolveLocalMirrorPdfByTitle(resourceTitle);
        if (titleMirrorUrl) {
          return {
            mode: 'pdf',
            embedUrl: titleMirrorUrl,
            rawUrl: trimmed,
            formatLabel: 'PDF 電子書',
            downloadUrl: titleMirrorUrl,
            downloadExt: 'pdf',
            fallbackPreviewUrl: previewUrl,
          };
        }
        return {
          mode: 'iframe',
          embedUrl: previewUrl,
          rawUrl: trimmed,
          formatLabel: '線上文件檢視',
        };
      }
    }

    const sameOriginUrl =
      typeof window !== 'undefined' && parsed.origin === window.location.origin
        ? `${parsed.pathname}${parsed.search}${parsed.hash}`
        : trimmed;

    if (
      /\.pdf$/i.test(parsed.pathname) ||
      (parsed.protocol === 'blob:' && /\.pdf$/i.test(parsed.hash))
    ) {
      return {
        mode: 'pdf',
        embedUrl: sameOriginUrl,
        rawUrl: sameOriginUrl,
        formatLabel: 'PDF 閱讀器',
        downloadUrl: sameOriginUrl,
        downloadExt: 'pdf',
      };
    }

    if (
      /\.epub$/i.test(parsed.pathname) ||
      (parsed.protocol === 'blob:' && /\.epub$/i.test(parsed.hash))
    ) {
      return {
        mode: 'epub',
        embedUrl: sameOriginUrl,
        rawUrl: sameOriginUrl,
        formatLabel: 'EPUB 電子書',
        downloadUrl: sameOriginUrl,
        downloadExt: 'epub',
      };
    }

    if (
      /\.(md|markdown)$/i.test(parsed.pathname) ||
      (parsed.protocol === 'blob:' && /\.(md|markdown)$/i.test(parsed.hash))
    ) {
      return {
        mode: 'markdown',
        embedUrl: sameOriginUrl,
        rawUrl: sameOriginUrl,
        formatLabel: 'Markdown 文件',
        downloadUrl: sameOriginUrl,
        downloadExt: 'md',
      };
    }

    const titleMirrorUrl = resolveLocalMirrorPdfByTitle(resourceTitle);
    if (titleMirrorUrl) {
      return {
        mode: 'pdf',
        embedUrl: titleMirrorUrl,
        rawUrl: sameOriginUrl,
        formatLabel: 'PDF 電子書',
        downloadUrl: titleMirrorUrl,
        downloadExt: 'pdf',
        fallbackPreviewUrl: sameOriginUrl,
      };
    }

    return {
      mode: 'iframe',
      embedUrl: sameOriginUrl,
      rawUrl: sameOriginUrl,
      formatLabel: 'HTML5 電子書',
    };
  } catch {
    if (hasNotesContent) {
      return {
        mode: 'pdf',
        embedUrl: '__generated_notes_pdf__',
        rawUrl: '',
        formatLabel: '自動排版電子書 (PDF)',
        downloadExt: 'pdf',
        isGeneratedFromNotes: true,
      };
    }
    return {
      mode: 'notes-only',
      embedUrl: '',
      rawUrl: '',
      formatLabel: '電子書導讀',
    };
  }
}

interface MarkdownHeadingItem {
  id: string;
  level: 1 | 2 | 3;
  text: string;
}

function extractMarkdownHeadings(content: string): MarkdownHeadingItem[] {
  const headings: MarkdownHeadingItem[] = [];
  const lines = content.split(/\r?\n/);
  let inFence = false;
  let idx = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (match) {
      const level = match[1].length as 1 | 2 | 3;
      const text = match[2].replace(/\s*#+\s*$/, '').trim();
      headings.push({id: `md-heading-${idx++}`, level, text});
    }
  }
  return headings;
}

function renderHighlightedSegment(
  text: string,
  highlightQuery?: string,
): React.ReactNode {
  const needle = (highlightQuery || '').trim();
  if (!needle) return text;
  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  if (!lowerText.includes(lowerNeedle)) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let hitIdx = lowerText.indexOf(lowerNeedle, cursor);
  let k = 0;
  while (hitIdx !== -1) {
    if (hitIdx > cursor) {
      nodes.push(text.slice(cursor, hitIdx));
    }
    nodes.push(
      <mark
        key={`hl-${k++}`}
        className="bg-amber-200 text-stone-950 px-0.5 rounded-xs"
      >
        {text.slice(hitIdx, hitIdx + needle.length)}
      </mark>,
    );
    cursor = hitIdx + needle.length;
    hitIdx = lowerText.indexOf(lowerNeedle, cursor);
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return <>{nodes}</>;
}

function buildSnippet(text: string, query: string, radius = 36): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const idx = clean.toLowerCase().indexOf(query.trim().toLowerCase());
  if (idx === -1) return clean.slice(0, radius * 2);
  const start = Math.max(0, idx - radius);
  const end = Math.min(clean.length, idx + query.length + radius);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

function renderInlineMarkdown(
  text: string,
  baseUrl?: string,
  highlightQuery?: string,
  isDark = false,
): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex =
    /(!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <React.Fragment key={`t-${keyCounter++}`}>
          {renderHighlightedSegment(
            text.slice(lastIndex, match.index),
            highlightQuery,
          )}
        </React.Fragment>,
      );
    }
    const token = match[0];
    if (token.startsWith('![')) {
      const imgMatch = token.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (imgMatch) {
        const safeSrc = isSafeMediaOrLinkUrl(imgMatch[2], baseUrl);
        if (safeSrc) {
          const normalizedImgSrc = normalizeDriveImageUrl(safeSrc);
          parts.push(
            <img
              key={`img-${keyCounter++}`}
              src={normalizedImgSrc}
              alt={imgMatch[1] || '電子書插圖'}
              referrerPolicy="no-referrer"
              onError={(e) => handleJournalImageError(e.currentTarget)}
              className="max-w-full max-h-[420px] h-auto rounded-lg border border-stone-200 my-3 mx-auto block object-contain"
            />,
          );
        }
      }
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const safeHref = isSafeMediaOrLinkUrl(linkMatch[2], baseUrl);
        if (safeHref) {
          const isPdfOrDoc =
            /\.pdf(?:[?#]|$)/i.test(safeHref) ||
            /drive\.google\.com\/|docs\.google\.com\//i.test(safeHref);
          parts.push(
            <a
              key={`a-${keyCounter++}`}
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`underline underline-offset-2 inline-flex items-center gap-1 ${
                isDark
                  ? 'text-blue-300 hover:text-blue-200'
                  : 'text-[#1E3A8A] hover:text-[#172554]'
              }`}
            >
              {isPdfOrDoc && <FileText className="w-3.5 h-3.5 shrink-0" />}
              <span>{renderHighlightedSegment(linkMatch[1], highlightQuery)}</span>
            </a>,
          );
        } else {
          parts.push(linkMatch[1]);
        }
      }
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${keyCounter++}`}
          className={`px-1.5 py-0.5 mx-0.5 rounded border font-mono-tabular text-[0.88em] ${
            isDark
              ? 'bg-zinc-800 border-zinc-700 text-blue-300'
              : 'bg-[#F7F4EE] border-stone-200 text-[#1E3A8A]'
          }`}
        >
          {renderHighlightedSegment(token.slice(1, -1), highlightQuery)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong
          key={`b-${keyCounter++}`}
          className={`font-semibold ${isDark ? 'text-white' : 'text-stone-950'}`}
        >
          {renderHighlightedSegment(token.slice(2, -2), highlightQuery)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={`i-${keyCounter++}`} className="italic">
          {renderHighlightedSegment(token.slice(1, -1), highlightQuery)}
        </em>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(
      <React.Fragment key={`t-${keyCounter++}`}>
        {renderHighlightedSegment(text.slice(lastIndex), highlightQuery)}
      </React.Fragment>,
    );
  }
  return parts;
}

const MarkdownBookView: React.FC<{
  content: string;
  baseUrl?: string;
  fontSizePx: number;
  theme: EbookReadingTheme;
  highlightQuery?: string;
}> = ({content, baseUrl, fontSizePx, theme, highlightQuery}) => {
  const isDark = theme === 'dark';
  const normalizedContent = content
    .replace(/\r\n|\r|\u2028|\u2029/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|blockquote)>\s*<(?:p|div|li|blockquote)[^>]*>/gi, '\n\n')
    .replace(/<\/?(?:p|div)[^>]*>/gi, '');
  const lines = normalizedContent.split('\n');
  const blocks: React.ReactNode[] = [];
  let listState: {ordered: boolean; items: Array<{text: string; lineIdx: number}>} | null = null;
  let quoteLines: Array<{text: string; lineIdx: number}> = [];
  let codeFence: {lang: string; lines: string[]; startLineIdx: number} | null = null;
  let tableRows: {rows: string[][]; startLineIdx: number} | null = null;
  let keyIdx = 0;
  let headingCounter = 0;
  let pendingEmptyLines = 0;

  const textBodyClass = isDark ? 'text-stone-200' : 'text-stone-800';
  const borderClass = isDark ? 'border-zinc-700' : 'border-stone-200';
  const headingClass = isDark ? 'text-stone-100' : 'text-stone-950';
  const h3Class = isDark ? 'text-blue-300' : 'text-[#1E3A8A]';

  const flushSpacerIfNeeded = () => {
    if (pendingEmptyLines > 0 && blocks.length > 0) {
      blocks.push(
        <div
          key={`sp-${keyIdx++}`}
          aria-hidden="true"
          className={pendingEmptyLines >= 2 ? 'h-4' : 'h-2.5'}
        />,
      );
    }
    pendingEmptyLines = 0;
  };

  const flushList = () => {
    if (!listState) return;
    flushSpacerIfNeeded();
    const Tag = listState.ordered ? 'ol' : 'ul';
    const firstLine = listState.items[0]?.lineIdx ?? 0;
    const listPdfLinks: Array<{url: string; title: string}> = [];
    const seenListPdfUrls = new Set<string>();
    listState.items.forEach((item) => {
      extractInlinePdfLinksFromLine(item.text).forEach((link) => {
        if (!seenListPdfUrls.has(link.url)) {
          seenListPdfUrls.add(link.url);
          listPdfLinks.push(link);
        }
      });
    });
    blocks.push(
      <Tag
        key={`list-${keyIdx++}`}
        id={`md-line-${firstLine}`}
        className={`my-3.5 pl-6 space-y-1.5 leading-relaxed scroll-mt-6 ${textBodyClass} ${
          listState.ordered ? 'list-decimal' : 'list-disc'
        }`}
      >
        {listState.items.map((item, idx) => (
          <li key={idx} id={`md-line-${item.lineIdx}`} className="scroll-mt-6">
            {renderInlineMarkdown(item.text, baseUrl, highlightQuery, isDark)}
          </li>
        ))}
      </Tag>,
    );
    listPdfLinks.forEach((link) => {
      blocks.push(
        <InlinePdfEmbed
          key={`pdf-list-${keyIdx++}`}
          url={link.url}
          title={link.title}
          isDark={isDark}
        />,
      );
    });
    listState = null;
  };

  const flushQuote = () => {
    if (quoteLines.length === 0) return;
    const firstLine = quoteLines[0].lineIdx;
    blocks.push(
      <blockquote
        key={`q-${keyIdx++}`}
        id={`md-line-${firstLine}`}
        className={`my-4 py-3 px-4 border-y italic space-y-1.5 scroll-mt-6 ${
          isDark
            ? 'border-zinc-700 bg-zinc-800/60 text-stone-300'
            : 'border-stone-200 bg-[#FBF9F5] text-stone-700'
        }`}
      >
        {quoteLines.map((q, idx) => (
          <p key={idx} id={`md-line-${q.lineIdx}`} className="scroll-mt-6">
            {renderInlineMarkdown(q.text, baseUrl, highlightQuery, isDark)}
          </p>
        ))}
      </blockquote>,
    );
    quoteLines = [];
  };

  const flushTable = () => {
    if (!tableRows || tableRows.rows.length === 0) return;
    const header = tableRows.rows[0];
    const bodyStart =
      tableRows.rows.length > 1 &&
      tableRows.rows[1].every((cell) => /^:?-{2,}:?$/.test(cell.trim()))
        ? 2
        : 1;
    const body = tableRows.rows.slice(bodyStart);
    blocks.push(
      <div
        key={`tbl-${keyIdx++}`}
        id={`md-line-${tableRows.startLineIdx}`}
        className={`my-4 overflow-x-auto border rounded-lg scroll-mt-6 ${borderClass}`}
      >
        <table className="w-full border-collapse text-sm font-mono-tabular">
          <thead className={isDark ? 'bg-zinc-800' : 'bg-[#F7F4EE]'}>
            <tr>
              {header.map((cell, idx) => (
                <th
                  key={idx}
                  className={`text-left font-semibold px-3 py-2 border-b ${borderClass} ${headingClass}`}
                >
                  {renderInlineMarkdown(cell.trim(), baseUrl, highlightQuery, isDark)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((row, rIdx) => (
              <tr
                key={rIdx}
                className={`border-b last:border-0 ${
                  isDark ? 'border-zinc-800' : 'border-stone-100'
                }`}
              >
                {header.map((_, cIdx) => (
                  <td key={cIdx} className={`px-3 py-2 ${textBodyClass}`}>
                    {renderInlineMarkdown(
                      (row[cIdx] || '').trim(),
                      baseUrl,
                      highlightQuery,
                      isDark,
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>,
    );
    tableRows = null;
  };

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx];
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      flushList();
      flushQuote();
      flushTable();
      flushSpacerIfNeeded();
      if (codeFence) {
        blocks.push(
          <pre
            key={`code-${keyIdx++}`}
            id={`md-line-${codeFence.startLineIdx}`}
            className="my-4 p-4 rounded-xl bg-stone-900 text-stone-100 overflow-x-auto text-[0.85em] font-mono-tabular leading-relaxed scroll-mt-6"
          >
            <code>{codeFence.lines.join('\n')}</code>
          </pre>,
        );
        codeFence = null;
      } else {
        codeFence = {lang: trimmed.slice(3).trim(), lines: [], startLineIdx: lineIdx};
      }
      continue;
    }

    if (codeFence) {
      codeFence.lines.push(rawLine);
      continue;
    }

    if (!trimmed) {
      flushList();
      flushQuote();
      flushTable();
      pendingEmptyLines += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushList();
      flushQuote();
      flushTable();
      flushSpacerIfNeeded();
      blocks.push(<hr key={`hr-${keyIdx++}`} className={`my-6 ${borderClass}`} />);
      continue;
    }

    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      flushList();
      flushQuote();
      flushSpacerIfNeeded();
      const cells = trimmed.slice(1, -1).split('|');
      if (!tableRows) tableRows = {rows: [], startLineIdx: lineIdx};
      tableRows.rows.push(cells);
      continue;
    }
    flushTable();

    if (trimmed.startsWith('>')) {
      flushList();
      flushSpacerIfNeeded();
      quoteLines.push({text: trimmed.replace(/^>\s?/, ''), lineIdx});
      continue;
    }
    flushQuote();

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushList();
      flushSpacerIfNeeded();
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].replace(/\s*#+\s*$/, '').trim();
      const id = `md-heading-${headingCounter++}`;
      if (level === 1) {
        blocks.push(
          <h1
            key={id}
            id={id}
            data-line={lineIdx}
            className={`font-editorial text-[1.6em] font-bold mt-8 mb-4 pb-2 border-b scroll-mt-6 ${headingClass} ${borderClass}`}
          >
            {renderInlineMarkdown(headingText, baseUrl, highlightQuery, isDark)}
          </h1>,
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={id}
            id={id}
            data-line={lineIdx}
            className={`font-editorial text-[1.3em] font-bold mt-7 mb-3 pb-1.5 border-b scroll-mt-6 ${headingClass} ${borderClass}`}
          >
            {renderInlineMarkdown(headingText, baseUrl, highlightQuery, isDark)}
          </h2>,
        );
      } else {
        blocks.push(
          <h3
            key={id}
            id={id}
            data-line={lineIdx}
            className={`font-editorial text-[1.12em] font-bold mt-5 mb-2 scroll-mt-6 ${h3Class}`}
          >
            {renderInlineMarkdown(headingText, baseUrl, highlightQuery, isDark)}
          </h3>,
        );
      }
      continue;
    }

    const ulMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    if (ulMatch) {
      if (listState && listState.ordered) flushList();
      if (!listState) {
        flushSpacerIfNeeded();
        listState = {ordered: false, items: []};
      }
      listState.items.push({text: ulMatch[1], lineIdx});
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      if (listState && !listState.ordered) flushList();
      if (!listState) {
        flushSpacerIfNeeded();
        listState = {ordered: true, items: []};
      }
      listState.items.push({text: olMatch[1], lineIdx});
      continue;
    }

    flushList();
    flushSpacerIfNeeded();
    const standalonePdfLink = trimmed.match(/^\[([^\]]+)\]\(([^)\n]+)\)$/);
    if (
      standalonePdfLink &&
      isSafeInlineDocumentUrl(standalonePdfLink[2]) &&
      isLikelyInlinePdfOrDocUrl(standalonePdfLink[2])
    ) {
      blocks.push(
        <div key={`pdf-wrap-${keyIdx++}`} id={`md-line-${lineIdx}`} className="scroll-mt-6">
          <InlinePdfEmbed
            url={standalonePdfLink[2].trim()}
            title={standalonePdfLink[1].trim()}
            isDark={isDark}
          />
        </div>,
      );
      continue;
    }

    if (/^https?:\/\/\S+$/i.test(trimmed) && isLikelyInlinePdfOrDocUrl(trimmed)) {
      blocks.push(
        <div key={`pdf-bare-${keyIdx++}`} id={`md-line-${lineIdx}`} className="scroll-mt-6">
          <InlinePdfEmbed url={trimmed} title="內嵌 PDF／雲端文件" isDark={isDark} />
        </div>,
      );
      continue;
    }

    const inlinePdfLinks = extractInlinePdfLinksFromLine(trimmed);
    blocks.push(
      <p
        key={`p-${keyIdx++}`}
        id={`md-line-${lineIdx}`}
        className={`my-1.5 leading-[1.85] scroll-mt-6 ${textBodyClass}`}
      >
        {renderInlineMarkdown(trimmed, baseUrl, highlightQuery, isDark)}
      </p>,
    );
    inlinePdfLinks.forEach((link) => {
      blocks.push(
        <InlinePdfEmbed
          key={`pdf-inline-${keyIdx++}`}
          url={link.url}
          title={link.title}
          isDark={isDark}
        />,
      );
    });
  }

  flushList();
  flushQuote();
  flushTable();
  if (codeFence) {
    blocks.push(
      <pre
        key={`code-${keyIdx++}`}
        id={`md-line-${codeFence.startLineIdx}`}
        className="my-4 p-4 rounded-xl bg-stone-900 text-stone-100 overflow-x-auto text-[0.85em] font-mono-tabular leading-relaxed scroll-mt-6"
      >
        <code>{codeFence.lines.join('\n')}</code>
      </pre>,
    );
  }

  return (
    <div style={{fontSize: `${fontSizePx}px`}} className="leading-[1.85]">
      {blocks}
    </div>
  );
};

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  targetWidth: number;
  targetHeight: number;
  zoomFactor: number;
  theme?: EbookReadingTheme;
  spineEdge?: 'none' | 'left-page' | 'right-page';
  lazyVisibleOnly?: boolean;
  inlineOverlays?: GeneratedEbookInlinePdfOverlay[];
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pdfDoc,
  pageNumber,
  targetWidth,
  targetHeight,
  zoomFactor,
  theme = 'paper',
  spineEdge = 'none',
  lazyVisibleOnly = false,
  inlineOverlays,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseSizeRef = useRef<{width: number; height: number} | null>(null);
  const hasRenderedOnceRef = useRef(false);
  const renderedDocPageRef = useRef<{
    doc: pdfjsLib.PDFDocumentProxy;
    page: number;
  } | null>(null);
  const [rendering, setRendering] = useState(true);
  const [shouldRender, setShouldRender] = useState(!lazyVisibleOnly);

  if (
    renderedDocPageRef.current &&
    (renderedDocPageRef.current.doc !== pdfDoc ||
      renderedDocPageRef.current.page !== pageNumber)
  ) {
    renderedDocPageRef.current = null;
    hasRenderedOnceRef.current = false;
    baseSizeRef.current = null;
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, []);

  useEffect(() => {
    if (!lazyVisibleOnly) {
      setShouldRender(true);
      return;
    }
    const el = wrapperRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShouldRender(true);
          obs.disconnect();
        }
      },
      {rootMargin: '420px 0px'},
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [lazyVisibleOnly]);

  // Synchronously update CSS display dimensions before paint so pinch-zoom release
  // and parent scroll anchoring never wait for async PDF.js re-rendering.
  useLayoutEffect(() => {
    const base = baseSizeRef.current;
    const canvas = canvasRef.current;
    if (!shouldRender || !hasRenderedOnceRef.current || !base || !canvas) {
      return;
    }
    const fitWidthScale = targetWidth / base.width;
    const fitHeightScale = targetHeight / base.height;
    const fitScale = Math.max(0.25, Math.min(fitWidthScale, fitHeightScale));
    const cssScale = fitScale * zoomFactor;
    const cssWidth = Math.max(1, Math.round(base.width * cssScale));
    const cssHeight = Math.max(1, Math.round(base.height * cssScale));
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
  }, [shouldRender, targetWidth, targetHeight, zoomFactor]);

  useEffect(() => {
    if (!shouldRender) return;
    let cancelled = false;
    let renderTask: ReturnType<pdfjsLib.PDFPageProxy['render']> | null = null;
    const isIncrementalRerender = hasRenderedOnceRef.current;
    if (!isIncrementalRerender) {
      setRendering(true);
    }

    void (async () => {
      let offscreenCanvas: HTMLCanvasElement | null = null;
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({scale: 1});
        baseSizeRef.current = {
          width: baseViewport.width,
          height: baseViewport.height,
        };
        const fitWidthScale = targetWidth / baseViewport.width;
        const fitHeightScale = targetHeight / baseViewport.height;
        const fitScale = Math.max(
          0.25,
          Math.min(fitWidthScale, fitHeightScale),
        );
        const cssScale = fitScale * zoomFactor;
        const nativeDpr =
          typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

        // Supersample canvas backing store so CJK serif strokes & thin table lines
        // stay crisp on high-DPI Retina screens, 1x desktop monitors, and mobile pinch-zoom.
        const oversampleDpr = Math.max(nativeDpr, 2.5);
        const minRenderScale = lazyVisibleOnly ? 2.4 : 3.2;
        let renderScale = Math.max(cssScale * oversampleDpr, minRenderScale);

        // Keep backing canvas within browser (especially iOS Safari) per-canvas limits.
        const maxDim = lazyVisibleOnly ? 2800 : 3600;
        const maxPixels = lazyVisibleOnly ? 6_500_000 : 11_000_000;
        const rawWidth = baseViewport.width * renderScale;
        const rawHeight = baseViewport.height * renderScale;
        if (rawWidth > maxDim || rawHeight > maxDim) {
          renderScale *= Math.min(maxDim / rawWidth, maxDim / rawHeight);
        }
        const totalPixels =
          baseViewport.width * renderScale * (baseViewport.height * renderScale);
        if (totalPixels > maxPixels) {
          renderScale *= Math.sqrt(maxPixels / totalPixels);
        }

        const cssViewport = page.getViewport({scale: cssScale});
        const renderViewport = page.getViewport({scale: renderScale});

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const cssWidth = Math.max(1, Math.round(cssViewport.width));
        const cssHeight = Math.max(1, Math.round(cssViewport.height));
        const renderWidth = Math.max(1, Math.round(renderViewport.width));
        const renderHeight = Math.max(1, Math.round(renderViewport.height));

        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${cssHeight}px`;

        if (isIncrementalRerender && canvas.width > 0 && canvas.height > 0) {
          offscreenCanvas = document.createElement('canvas');
          offscreenCanvas.width = renderWidth;
          offscreenCanvas.height = renderHeight;
          const offCtx =
            offscreenCanvas.getContext('2d', {alpha: false}) ||
            offscreenCanvas.getContext('2d');
          if (!offCtx) return;

          offCtx.imageSmoothingEnabled = true;
          offCtx.imageSmoothingQuality = 'high';
          offCtx.fillStyle = '#ffffff';
          offCtx.fillRect(0, 0, renderWidth, renderHeight);

          renderTask = page.render({
            canvas: offscreenCanvas,
            canvasContext: offCtx,
            viewport: renderViewport,
          });
          await renderTask.promise;
          if (cancelled || !canvasRef.current) return;

          if (
            canvasRef.current.width !== renderWidth ||
            canvasRef.current.height !== renderHeight
          ) {
            canvasRef.current.width = renderWidth;
            canvasRef.current.height = renderHeight;
          }
          const visibleCtx =
            canvasRef.current.getContext('2d', {alpha: false}) ||
            canvasRef.current.getContext('2d');
          if (visibleCtx) {
            visibleCtx.drawImage(offscreenCanvas, 0, 0);
          }
          renderedDocPageRef.current = {doc: pdfDoc, page: pageNumber};
          hasRenderedOnceRef.current = true;
        } else {
          canvas.width = renderWidth;
          canvas.height = renderHeight;

          const ctx =
            canvas.getContext('2d', {alpha: false}) || canvas.getContext('2d');
          if (!ctx) return;

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          renderTask = page.render({
            canvas,
            canvasContext: ctx,
            viewport: renderViewport,
          });
          await renderTask.promise;
          if (!cancelled) {
            renderedDocPageRef.current = {doc: pdfDoc, page: pageNumber};
            hasRenderedOnceRef.current = true;
            setRendering(false);
          }
        }
      } catch (err: unknown) {
        const name = (err as {name?: string})?.name;
        if (name !== 'RenderingCancelledException' && !cancelled) {
          setRendering(false);
        }
      } finally {
        if (offscreenCanvas) {
          offscreenCanvas.width = 0;
          offscreenCanvas.height = 0;
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore cancel failure
      }
    };
  }, [
    pdfDoc,
    pageNumber,
    targetWidth,
    targetHeight,
    zoomFactor,
    shouldRender,
    lazyVisibleOnly,
  ]);

  const filterStyle: React.CSSProperties =
    theme === 'sepia'
      ? {filter: 'sepia(0.18) brightness(0.98)'}
      : theme === 'dark'
        ? {filter: 'brightness(0.88) contrast(1.04)'}
        : {};

  const roundedClass =
    spineEdge === 'left-page'
      ? 'rounded-l-md rounded-r-none border-r-0'
      : spineEdge === 'right-page'
        ? 'rounded-r-md rounded-l-none border-l-0'
        : 'rounded-lg';

  return (
    <div
      ref={wrapperRef}
      style={{
        minHeight: lazyVisibleOnly && !shouldRender ? Math.min(targetHeight, 540) : undefined,
        minWidth: lazyVisibleOnly && !shouldRender ? Math.min(targetWidth, 400) : undefined,
      }}
      className={`relative bg-white border overflow-hidden flex items-center justify-center shrink-0 ${roundedClass} ${
        theme === 'dark'
          ? 'border-zinc-700 shadow-2xl'
          : 'border-stone-300 shadow-[0_8px_24px_rgba(28,25,23,0.12)]'
      }`}
    >
      <div className="relative inline-block leading-none">
        <canvas ref={canvasRef} style={filterStyle} className="block" />
        {!rendering &&
          shouldRender &&
          inlineOverlays &&
          inlineOverlays.length > 0 &&
          inlineOverlays.map((ov) => {
            const isVideoOverlay =
              ov.mediaType === 'video' || ov.id.startsWith('inline-video-');
            return (
              <React.Fragment key={ov.id}>
                <div
                  data-inline-pdf-overlay="true"
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                  style={{
                    left: `${ov.xRatio * 100}%`,
                    top: `${ov.yRatio * 100}%`,
                    width: `${ov.wRatio * 100}%`,
                    height: `${ov.hRatio * 100}%`,
                  }}
                  className={`absolute z-10 overflow-hidden rounded-b-[14px] border-t border-stone-200 touch-auto ${
                    isVideoOverlay ? 'bg-black' : 'bg-white'
                  }`}
                >
                  {ov.mediaType === 'video' ? (
                    <video
                      controls
                      playsInline
                      preload="metadata"
                      src={ov.url}
                      className="w-full h-full object-contain bg-black block"
                    />
                  ) : isVideoOverlay && /drive\.google\.com/i.test(ov.iframeUrl) ? (
                    <DriveVideoEmbedFrame
                      src={ov.iframeUrl}
                      title={ov.title}
                      loading="lazy"
                      className="w-full h-full"
                    />
                  ) : (
                    <iframe
                      src={ov.iframeUrl}
                      title={ov.title}
                      loading="lazy"
                      allow="autoplay; fullscreen"
                      className={`w-full h-full border-0 block ${
                        isVideoOverlay ? 'bg-black' : 'bg-white'
                      }`}
                    />
                  )}
                </div>
                {!/(?:scratch\.mit\.edu\/projects\/\d+|turbowarp\.org\/\d+)/i.test(
                  ov.url,
                ) && (
                  <a
                    href={ov.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    style={
                      ov.headerCenterYRatio !== undefined
                        ? {
                            right: `${(1 - (ov.xRatio + ov.wRatio)) * 100 + 1.1}%`,
                            top: `${ov.headerCenterYRatio * 100}%`,
                            transform: 'translateY(-50%)',
                          }
                        : {
                            right: `${(1 - (ov.xRatio + ov.wRatio)) * 100 + 1.1}%`,
                            top: `${Math.max(0.5, ov.yRatio * 100 - 2.2)}%`,
                          }
                    }
                    className="absolute z-20 whitespace-nowrap shrink-0 px-2.5 py-0.5 rounded-full bg-white/95 hover:bg-white border border-stone-300 shadow-xs text-[11px] font-semibold text-[#1E3A8A] inline-flex items-center gap-1 leading-none"
                  >
                    <span>另開</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                )}
              </React.Fragment>
            );
          })}
      </div>
      {/* Book Spine Gutter Shadow for Facing Spread */}
      {spineEdge === 'left-page' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-black/15 via-black/5 to-transparent"
        />
      )}
      {spineEdge === 'right-page' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-black/15 via-black/5 to-transparent"
        />
      )}
      {rendering && (
        <div className="absolute inset-0 bg-white/75 flex items-center justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-[#1E3A8A]" />
        </div>
      )}
    </div>
  );
};

async function flattenPdfOutline(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
): Promise<PdfOutlineNode[]> {
  try {
    const rawOutline = await pdfDoc.getOutline();
    if (!rawOutline || rawOutline.length === 0) return [];
    const results: PdfOutlineNode[] = [];
    let counter = 0;

    const resolvePage = async (dest: unknown): Promise<number | null> => {
      try {
        let destArr: unknown[] | null = null;
        if (typeof dest === 'string') {
          destArr = await pdfDoc.getDestination(dest);
        } else if (Array.isArray(dest)) {
          destArr = dest;
        }
        if (destArr && destArr[0]) {
          const idx = await pdfDoc.getPageIndex(
            destArr[0] as Parameters<pdfjsLib.PDFDocumentProxy['getPageIndex']>[0],
          );
          return idx + 1;
        }
      } catch {
        // ignore unresolvable outline destination
      }
      return null;
    };

    const walk = async (
      nodes: typeof rawOutline,
      level: number,
    ): Promise<void> => {
      for (const node of nodes) {
        if (results.length >= 120) break;
        const pageNumber = node.dest ? await resolvePage(node.dest) : null;
        results.push({
          id: `outline-${counter++}`,
          title: (node.title || '未命名章節').trim(),
          pageNumber,
          level,
        });
        if (node.items && node.items.length > 0 && level < 3) {
          await walk(node.items, level + 1);
        }
      }
    };

    await walk(rawOutline, 0);
    return results;
  } catch {
    return [];
  }
}

async function extractAutoPdfPageToc(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  maxPages = 45,
): Promise<EbookTocEntry[]> {
  try {
    const total = Math.min(pdfDoc.numPages, maxPages);
    if (total <= 0) return [];

    interface PageCandidate {
      pageNum: number;
      title: string;
    }

    const pageLinesByPage: Array<{
      pageNum: number;
      lines: Array<{text: string; size: number; y: number}>;
    }> = [];
    const textFreq = new Map<string, number>();

    for (let pageNum = 1; pageNum <= total; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const tc = await page.getTextContent();
      const rawItems = (
        tc.items as Array<{
          str?: string;
          transform?: number[];
          height?: number;
        }>
      ).filter((it) => (it.str || '').trim().length > 0);

      if (rawItems.length === 0) continue;

      // Group text spans sharing roughly the same baseline (y)
      const groups: Array<{y: number; size: number; parts: string[]}> = [];
      for (const it of rawItems) {
        const text = (it.str || '').trim();
        if (!text) continue;
        const t = it.transform;
        const size = t
          ? Math.max(Math.hypot(t[0], t[1]), Math.abs(t[3]), it.height || 0)
          : it.height || 0;
        const y = t ? t[5] : 0;
        const existing = groups.find(
          (g) => Math.abs(g.y - y) <= Math.max(4, size * 0.45),
        );
        if (existing) {
          existing.parts.push(text);
          existing.size = Math.max(existing.size, size);
        } else {
          groups.push({y, size, parts: [text]});
        }
      }

      const cleanedLines = groups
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
        .filter((l) => {
          if (l.text.length < 2) return false;
          if (/^(?:第\s*)?\d+(?:\s*[/／]\s*\d+)?(?:\s*頁)?$/i.test(l.text))
            return false;
          if (/^p\.?\s*\d+$/i.test(l.text)) return false;
          if (/^https?:\/\//i.test(l.text)) return false;
          if (/^內嵌\s*PDF$/i.test(l.text)) return false;
          return true;
        });

      const seenOnPage = new Set<string>();
      for (const line of cleanedLines) {
        const key = line.text.toLowerCase();
        if (!seenOnPage.has(key)) {
          seenOnPage.add(key);
          textFreq.set(key, (textFreq.get(key) ?? 0) + 1);
        }
      }

      pageLinesByPage.push({pageNum, lines: cleanedLines});
    }

    if (pageLinesByPage.length === 0) return [];

    // Strip repeated running headers/footers appearing on >= 50% of pages (when total >= 4)
    const repeatThreshold = total >= 4 ? Math.ceil(total * 0.5) : total + 1;
    const candidates: PageCandidate[] = [];
    for (const p of pageLinesByPage) {
      const uniqueLines = p.lines.filter(
        (l) => (textFreq.get(l.text.toLowerCase()) ?? 0) < repeatThreshold,
      );
      const pool = uniqueLines.length > 0 ? uniqueLines : p.lines;
      if (pool.length === 0) continue;
      // Pick the largest font heading; break ties by highest y (topmost on page)
      const sorted = [...pool].sort(
        (a, b) =>
          (Math.abs(b.size - a.size) > 1.2 ? b.size - a.size : b.y - a.y),
      );
      const picked = sorted[0].text.replace(/\s+/g, ' ').trim();
      const shortTitle =
        picked.length > 34 ? `${picked.slice(0, 33)}…` : picked;
      if (shortTitle.length >= 2) {
        candidates.push({
          pageNum: p.pageNum,
          title:
            p.pageNum === 1 && !shortTitle.startsWith('封面')
              ? `封面：${shortTitle}`
              : shortTitle,
        });
      }
    }

    if (candidates.length === 0) return [];

    return candidates.map((c) => ({
      id: `auto-pdf-page-${c.pageNum}`,
      order: String(c.pageNum).padStart(2, '0'),
      title: c.title,
      startPage: c.pageNum,
      pageNote: String(c.pageNum),
      level: 1 as const,
    }));
  } catch {
    return [];
  }
}

export const EbookViewerModal: React.FC<EbookViewerModalProps> = ({
  resource,
  initialPage = null,
  initialTocTitle = null,
  isTeacherAdmin = false,
  onSaveResourceGuide,
  onClose,
  onOpenShareQr,
  hubShareUrl = '',
  onRequestSchoolSignIn,
  renderNotes,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{x: number; y: number} | null>(null);
  const pendingPageRef = useRef<number | null>(null);
  const pendingTocTitleRef = useRef<string | null>(null);
  const pdfFlipHandleRef = useRef<PdfFlipBookHandle | null>(null);
  const pdfTextCacheRef = useRef<Map<number, string>>(new Map());
  const epubTextCacheRef = useRef<Map<number, string>>(new Map());

  const hasNotesContent = Boolean(
    (resource?.content || '').trim() || (resource?.summary || '').trim(),
  );
  const source = useMemo(
    () =>
      resolveEbookSource(
        resource?.resourceUrl,
        resource?.title,
        hasNotesContent,
      ),
    [resource?.resourceUrl, resource?.title, hasNotesContent],
  );
  const [generatedPdfInfo, setGeneratedPdfInfo] = useState<{
    resourceId: string;
    downloadUrl: string;
    tocEntries: EbookTocEntry[];
    inlinePdfOverlays: GeneratedEbookInlinePdfOverlay[];
  } | null>(null);

  useEffect(() => {
    const url = generatedPdfInfo?.downloadUrl;
    if (!url) return;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [generatedPdfInfo?.downloadUrl]);

  const effectiveDownloadUrl =
    generatedPdfInfo?.resourceId === resource?.id &&
    generatedPdfInfo?.downloadUrl
      ? generatedPdfInfo.downloadUrl
      : source.isGeneratedFromNotes
        ? undefined
        : source.downloadUrl;

  const activeInlinePdfOverlays = useMemo(
    () =>
      generatedPdfInfo?.resourceId === resource?.id
        ? generatedPdfInfo?.inlinePdfOverlays ?? []
        : [],
    [generatedPdfInfo, resource?.id],
  );

  // Reading Theme & Layout states
  const [readingTheme, setReadingTheme] = useState<EbookReadingTheme>('paper');
  const [pdfLayout, setPdfLayout] = useState<PdfViewLayout>('flipbook');
  const [flipState, setFlipState] = useState<{
    dir: 'next' | 'prev' | 'none';
    key: number;
  }>({dir: 'none', key: 0});

  // PDF states
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pdfOutline, setPdfOutline] = useState<PdfOutlineNode[]>([]);
  const [autoPdfTocEntries, setAutoPdfTocEntries] = useState<EbookTocEntry[]>(
    [],
  );
  const [isAutoTocScanning, setIsAutoTocScanning] = useState(false);
  const [isGeneratingAiGuide, setIsGeneratingAiGuide] = useState(false);
  const [aiGuideProgress, setAiGuideProgress] = useState('');
  const [aiGuideError, setAiGuideError] = useState<string | null>(null);
  const [aiGuideNotice, setAiGuideNotice] = useState<string | null>(null);
  const [guideOverride, setGuideOverride] = useState<{
    resourceId: string;
    summary: string;
    content: string;
    topicTags: string;
  } | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pdfPageAspect, setPdfPageAspect] = useState(0.72);
  const [flipBookPosition, setFlipBookPosition] = useState({idx: 0, total: 2});
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfLoadProgress, setPdfLoadProgress] = useState<{
    loaded: number;
    total: number;
  } | null>(null);
  const [queuedTargetPage, setQueuedTargetPage] = useState<number | null>(null);
  const [pdfCorsFallback, setPdfCorsFallback] = useState(false);
  const [isPermissionLocked, setIsPermissionLocked] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [zoomFactor, setZoomFactor] = useState(1);
  const zoomFactorRef = useRef(zoomFactor);
  zoomFactorRef.current = zoomFactor;
  const pdfZoomViewportRef = useRef<HTMLDivElement | null>(null);
  const pdfZoomContentRef = useRef<HTMLDivElement | null>(null);
  const [livePinch, setLivePinch] = useState<{
    scale: number;
    originX: number;
    originY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const livePinchRef = useRef(livePinch);
  livePinchRef.current = livePinch;
  const pendingZoomAnchorRef = useRef<{
    ratio: number;
    offsetFromCenterX: number;
    offsetFromCenterY: number;
    offsetFromTopY: number;
    targetViewportX: number;
    targetViewportY: number;
    isScrollLayout: boolean;
  } | null>(null);
  const [showSidebar, setShowSidebar] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('thumbs');
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const thumbsRef = useRef<Record<number, string>>({});
  thumbsRef.current = thumbs;
  const [stageSize, setStageSize] = useState({width: 960, height: 640});

  // Sidebar Quick TOC Navigation states
  const [tocGroupMode, setTocGroupMode] = useState<TocGroupMode>('order');
  const [tocFilterQuery, setTocFilterQuery] = useState('');
  const [activeStrandId, setActiveStrandId] = useState<string | null>(null);
  const [selectedTocId, setSelectedTocId] = useState<string | null>(null);
  const [iframeTargetPage, setIframeTargetPage] = useState<number | null>(null);

  // EPUB states
  const [epubBook, setEpubBook] = useState<LoadedEbookEpub | null>(null);
  const [epubLoading, setEpubLoading] = useState(false);
  const [epubError, setEpubError] = useState<string | null>(null);
  const [epubChapterIdx, setEpubChapterIdx] = useState(0);
  const [epubChapterSrcDoc, setEpubChapterSrcDoc] = useState('');
  const [epubChapterRendering, setEpubChapterRendering] = useState(false);

  // Markdown file states
  const [mdText, setMdText] = useState('');
  const [mdLoading, setMdLoading] = useState(false);
  const [mdError, setMdError] = useState<string | null>(null);

  // Typography font size for EPUB & Markdown
  const [readerFontSize, setReaderFontSize] = useState<15 | 18 | 21>(18);

  // HTML5 / iframe states
  const [iframeKey, setIframeKey] = useState(0);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [detectedDriveVideo, setDetectedDriveVideo] = useState<{
    isVideo: boolean;
    aspect: number;
  } | null>(null);
  const [iframeVideoLayoutOverride, setIframeVideoLayoutOverride] = useState<
    'auto' | 'video' | 'full'
  >('auto');

  // Search & Bookmarks & Drawers
  const [showSearchDrawer, setShowSearchDrawer] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearchQuery, setSubmittedSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchProgress, setSearchProgress] = useState('');
  const [searchHits, setSearchHits] = useState<SearchHitItem[]>([]);
  const [activeHitIdx, setActiveHitIdx] = useState(-1);

  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showNotesDrawer, setShowNotesDrawer] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const activeMode: ViewerMode =
    source.mode === 'pdf' && pdfCorsFallback ? 'iframe' : source.mode;

  const isDirectVideoSource = isDirectVideoFileUrl(source.rawUrl);
  const isWebVideoSource = Boolean(
    isDirectVideoSource ||
      extractYouTubeVideoId(source.rawUrl) ||
      extractVimeoVideoId(source.rawUrl),
  );
  const autoVideoByText = isLikelyInlineVideoUrl(
    source.rawUrl,
    `${resource?.title || ''} ${resource?.summary || ''} ${resource?.topicTags || ''}`,
  );
  const isVideoIframeMode =
    isWebVideoSource ||
    (iframeVideoLayoutOverride === 'video'
      ? true
      : iframeVideoLayoutOverride === 'full'
        ? false
        : Boolean(detectedDriveVideo?.isVideo || autoVideoByText));

  const shareLinkUrl = source.rawUrl || hubShareUrl || '';
  const handleCopyShareLink = async () => {
    if (!shareLinkUrl || typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(shareLinkUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const mdHeadings = useMemo(
    () => (activeMode === 'markdown' && mdText ? extractMarkdownHeadings(mdText) : []),
    [activeMode, mdText],
  );

  const effectiveResource = useMemo(() => {
    if (!resource) return null;
    if (guideOverride && guideOverride.resourceId === resource.id) {
      return {
        ...resource,
        summary: guideOverride.summary,
        content: guideOverride.content,
        topicTags: guideOverride.topicTags,
      };
    }
    return resource;
  }, [resource, guideOverride]);

  const bookTocMeta = useMemo(() => {
    if (
      generatedPdfInfo &&
      generatedPdfInfo.resourceId === resource?.id &&
      generatedPdfInfo.tocEntries.length > 0
    ) {
      const cleanedGen = generatedPdfInfo.tocEntries.filter((e) => {
        const t = e.title.replace(/\*\*/g, '').trim();
        return t.length > 0 && t !== '電子書章節目錄';
      });
      const hasRealGenChapter = cleanedGen.some(
        (e) => e.title.replace(/\*\*/g, '').trim() !== '封面與內容提要',
      );
      if (hasRealGenChapter) {
        return {
          sourceLabel: '自動排版章節目錄',
          entries: cleanedGen,
        };
      }
    }
    const resolved = resolveBookTocMeta(effectiveResource ?? null, pdfOutline);
    if (resolved.entries.length > 0) {
      return resolved;
    }
    if (autoPdfTocEntries.length > 0) {
      return {
        sourceLabel: '自動偵測頁面目錄',
        entries: autoPdfTocEntries,
      };
    }
    return resolved;
  }, [resource?.id, effectiveResource, pdfOutline, generatedPdfInfo, autoPdfTocEntries]);

  const hasRichChapterMetadata = useMemo(
    () => bookTocMeta.entries.some((entry) => Boolean(entry.grade || entry.category)),
    [bookTocMeta.entries],
  );

  const filteredTocEntries = useMemo(() => {
    let base = bookTocMeta.entries;
    if (activeStrandId && bookTocMeta.crossTopicStrands) {
      const strand = bookTocMeta.crossTopicStrands.find(
        (s) => s.id === activeStrandId,
      );
      if (strand) {
        const orderSet = new Set(strand.chapterOrders);
        base = base.filter((e) => e.order && orderSet.has(e.order));
      }
    }
    const q = tocFilterQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((entry) => {
      const haystack = [
        entry.order || '',
        entry.title,
        entry.grade || '',
        entry.category || '',
        entry.designer || '',
        entry.resourceKind || '',
        entry.pageNote || '',
        entry.bookPageNote || '',
        String(entry.startPage),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [bookTocMeta, activeStrandId, tocFilterQuery]);

  const groupedTocSections = useMemo(() => {
    if (!hasRichChapterMetadata || tocGroupMode === 'order') {
      return [
        {
          key: 'all',
          label: bookTocMeta.sourceLabel,
          description: undefined as string | undefined,
          entries: filteredTocEntries,
        },
      ];
    }

    const buckets = new Map<string, EbookTocEntry[]>();
    for (const entry of filteredTocEntries) {
      const rawKey =
        tocGroupMode === 'grade'
          ? entry.grade || '通用'
          : entry.category || '其他篇章';
      const list = buckets.get(rawKey);
      if (list) list.push(entry);
      else buckets.set(rawKey, [entry]);
    }

    if (tocGroupMode === 'grade') {
      const gradeOrder = [
        '通用',
        '一年級',
        '一～四年級',
        '二年級',
        '三年級',
        '三、四年級',
        '三～五年級',
        '四年級',
        '四、五年級',
        '四～六年級',
        '五年級',
        '五、六年級',
        '六年級',
      ];
      const orderedKeys = [
        ...gradeOrder.filter((g) => buckets.has(g)),
        ...Array.from(buckets.keys()).filter((k) => !gradeOrder.includes(k)),
      ];
      return orderedKeys.map((k) => ({
        key: `grade-${k}`,
        label: k === '通用' ? '導覽與通用索引' : k,
        description: undefined as string | undefined,
        entries: buckets.get(k) || [],
      }));
    }

    return Array.from(buckets.entries()).map(([cat, list]) => ({
      key: `cat-${cat}`,
      label: cat,
      description: bookTocMeta.categoryDescriptions?.[cat],
      entries: list,
    }));
  }, [hasRichChapterMetadata, tocGroupMode, filteredTocEntries, bookTocMeta]);

  // Load saved bookmarks for this resource
  useEffect(() => {
    if (!resource?.id || typeof window === 'undefined') {
      setBookmarks([]);
      return;
    }
    try {
      const raw = window.localStorage.getItem(`pesmath_ebook_bookmarks_${resource.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setBookmarks(
            parsed.filter((n): n is number => typeof n === 'number' && n > 0),
          );
          return;
        }
      }
    } catch {
      // ignore localStorage read errors
    }
    setBookmarks([]);
  }, [resource?.id]);

  const persistBookmarks = useCallback(
    (next: number[]) => {
      setBookmarks(next);
      if (!resource?.id || typeof window === 'undefined') return;
      try {
        window.localStorage.setItem(
          `pesmath_ebook_bookmarks_${resource.id}`,
          JSON.stringify(next),
        );
      } catch {
        // ignore storage quota errors
      }
    },
    [resource?.id],
  );

  // Reset state when opening a new ebook resource
  useEffect(() => {
    if (!resource) return;
    const initialToc = resolveBookTocMeta(resource, []);
    const isDesktop =
      typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
    const shouldAutoOpenToc =
      initialToc.entries.length > 0 && isDesktop;

    const targetStartPage =
      initialPage && initialPage > 1 ? Math.floor(initialPage) : 1;
    const matchedInitialToc =
      targetStartPage > 1
        ? findActiveTocEntry(initialToc.entries, targetStartPage)
        : initialToc.entries[0] ?? null;

    setCurrentPage(targetStartPage);
    setPageInput(String(targetStartPage));
    pendingPageRef.current = targetStartPage > 1 ? targetStartPage : null;
    pendingTocTitleRef.current = initialTocTitle ? initialTocTitle.trim() : null;
    setQueuedTargetPage(targetStartPage > 1 ? targetStartPage : null);
    setPdfLoadProgress(null);
    setZoomFactor(1);
    setLivePinch(null);
    pendingZoomAnchorRef.current = null;
    setPdfCorsFallback(false);
    setIsPermissionLocked(false);
    setPdfError(null);
    setPdfOutline([]);
    setAutoPdfTocEntries([]);
    setIsAutoTocScanning(false);
    setAiGuideProgress('');
    setAiGuideError(null);
    setAiGuideNotice(null);
    setGuideOverride(null);
    setGeneratedPdfInfo(null);
    thumbsRef.current = {};
    setThumbs({});
    setShowSidebar(shouldAutoOpenToc);
    setSidebarTab(initialToc.entries.length > 0 ? 'toc' : 'thumbs');
    setTocGroupMode('order');
    setTocFilterQuery('');
    setActiveStrandId(null);
    setSelectedTocId(matchedInitialToc?.id ?? null);
    setIframeTargetPage(targetStartPage > 1 ? targetStartPage : null);
    setShowNotesDrawer(false);
    setShowToolsMenu(false);
    setShowSearchDrawer(false);
    setSearchQuery('');
    setSubmittedSearchQuery('');
    setSearchHits([]);
    setActiveHitIdx(-1);
    setSearchProgress('');
    setFlipState({dir: 'none', key: 0});
    pdfTextCacheRef.current.clear();
    epubTextCacheRef.current.clear();
    setEpubBook(null);
    setEpubError(null);
    setEpubChapterIdx(0);
    setEpubChapterSrcDoc('');
    setMdText('');
    setMdError(null);
    setCopiedLink(false);
    setIframeKey((k) => k + 1);
    setIframeLoading(true);
    setDetectedDriveVideo(null);
    setIframeVideoLayoutOverride('auto');
  }, [resource?.id, resource?.resourceUrl, initialPage, initialTocTitle]);

  // Close tools overflow menu on outside pointerdown or Escape
  useEffect(() => {
    if (!showToolsMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        toolsMenuRef.current &&
        !toolsMenuRef.current.contains(e.target as Node)
      ) {
        setShowToolsMenu(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowToolsMenu(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showToolsMenu]);

  // Keep pageInput synced with currentPage
  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  // Safety timeout for iframe loading indicator
  useEffect(() => {
    if (!resource || activeMode !== 'iframe') return;
    setIframeLoading(true);
    const timer = window.setTimeout(() => {
      setIframeLoading(false);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    resource?.id,
    source.embedUrl,
    source.fallbackPreviewUrl,
    activeMode,
    iframeKey,
  ]);

  // Detect whether a Drive /preview iframe is a widescreen video (via OAuth metadata or zero-CORS thumbnail aspect)
  useEffect(() => {
    if (!resource || activeMode !== 'iframe' || !source.driveFileId) return;
    let cancelled = false;
    const driveId = source.driveFileId;

    void (async () => {
      const token = getAccessToken();
      if (token) {
        try {
          const metaRes = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?fields=mimeType,videoMediaMetadata`,
            {headers: {Authorization: `Bearer ${token}`}},
          );
          if (metaRes.ok && !cancelled) {
            const meta = (await metaRes.json()) as {
              mimeType?: string;
              videoMediaMetadata?: {width?: number; height?: number};
            };
            if (meta?.mimeType?.startsWith('video/')) {
              const vw = Number(meta.videoMediaMetadata?.width || 0);
              const vh = Number(meta.videoMediaMetadata?.height || 0);
              const aspect =
                vw > 0 && vh > 0
                  ? Math.max(9 / 16, Math.min(2.2, vw / vh))
                  : 16 / 9;
              setDetectedDriveVideo({isVideo: true, aspect});
              return;
            }
            if (meta?.mimeType) {
              setDetectedDriveVideo({isVideo: false, aspect: 16 / 9});
              return;
            }
          }
        } catch {
          // Fall through to thumbnail aspect probe below
        }
      }

      if (cancelled || typeof Image === 'undefined') return;
      const docTitlePattern =
        /電子書|手冊|講義|學習單|試卷|測驗|評量|簡報|投影片|\.pdf/i;
      if (docTitlePattern.test(resource.title || '')) return;

      const probe = new Image();
      probe.referrerPolicy = 'no-referrer';
      probe.onload = () => {
        if (cancelled) return;
        const nw = probe.naturalWidth || 0;
        const nh = probe.naturalHeight || 0;
        if (nw > 0 && nh > 0) {
          const ratio = nw / nh;
          if (ratio >= 1.45) {
            setDetectedDriveVideo({
              isVideo: true,
              aspect: Math.min(2.1, ratio),
            });
          }
        }
      };
      probe.src = `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveId)}&sz=w640`;
    })();

    return () => {
      cancelled = true;
    };
  }, [resource?.id, resource?.title, activeMode, source.driveFileId]);

  // Track stage viewport dimensions for fit-to-screen PDF scaling
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 120 && rect.height > 120) {
        setStageSize({width: rect.width, height: rect.height});
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    resource,
    showSidebar,
    showNotesDrawer,
    showSearchDrawer,
    activeMode,
    isFullscreen,
  ]);

  // Load PDF document when in PDF mode (supports local mirrors + direct Drive OAuth stream + same-origin server proxy)
  useEffect(() => {
    if (!resource || source.mode !== 'pdf' || pdfCorsFallback) {
      setPdfDoc(null);
      setPdfOutline([]);
      setAutoPdfTocEntries([]);
      setIsAutoTocScanning(false);
      setNumPages(0);
      setPdfLoading(false);
      setPdfLoadProgress(null);
      return;
    }

    let cancelled = false;
    const abortController = new AbortController();
    const activeLoadingTaskRef: {
      current: pdfjsLib.PDFDocumentLoadingTask | null;
    } = {current: null};
    const activeFallbackWorkerRef: {current: InThreadPdfWorkerHandle | null} = {
      current: null,
    };
    setPdfLoading(true);
    setPdfLoadProgress(null);
    setPdfError(null);
    setPdfDoc(null);
    setPdfOutline([]);
    setAutoPdfTocEntries([]);
    setIsAutoTocScanning(false);
    setNumPages(0);
    pdfTextCacheRef.current.clear();

    const baseHref =
      typeof document !== 'undefined' && document.baseURI
        ? document.baseURI
        : typeof window !== 'undefined'
          ? window.location.href
          : 'http://localhost/';

    const resolveSafeUrl = (rawUrl: string): string => {
      if (/^(data|blob):/i.test(rawUrl)) return rawUrl;
      try {
        return new URL(rawUrl, baseHref).toString();
      } catch {
        return rawUrl;
      }
    };

    type PdfCandidate =
      | {
          kind: 'fetch-bytes';
          url: string;
          label: string;
          headers?: Record<string, string>;
          isProxy?: boolean;
          isLocalMirror?: boolean;
        }
      | {
          kind: 'pdfjs-url';
          url: string;
          label: string;
          httpHeaders?: Record<string, string>;
          isProxy?: boolean;
        };

    const candidates: PdfCandidate[] = [];
    const isStaticGithubPages =
      typeof window !== 'undefined' &&
      window.location.hostname.toLowerCase().endsWith('github.io');

    if (source.driveFileId) {
      const remoteDownloadUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
        source.driveFileId,
      )}&export=download&confirm=t`;

      // 1. Local pre-bundled mirror if configured (range-stream first so large PDFs open fast on mobile/Cloud Run without buffering 30MB+ in RAM)
      if (source.embedUrl && source.embedUrl !== remoteDownloadUrl) {
        const mirrorUrl = resolveSafeUrl(source.embedUrl);
        candidates.push({
          kind: 'pdfjs-url',
          url: mirrorUrl,
          label: 'local-mirror-stream',
        });
        candidates.push({
          kind: 'fetch-bytes',
          url: mirrorUrl,
          label: 'local-mirror',
          isLocalMirror: true,
        });
      }

      // 2. Same-origin server proxy (/api/drive-pdf/:fileId) FIRST on Node hosts (handles public ?usp=drive_link files without a wasted OAuth 404)
      if (!isStaticGithubPages && typeof window !== 'undefined') {
        const proxyUrl = new URL(
          `/api/drive-pdf/${encodeURIComponent(source.driveFileId)}`,
          window.location.origin,
        ).toString();
        candidates.push({
          kind: 'fetch-bytes',
          url: proxyUrl,
          label: 'server-proxy',
          isProxy: true,
        });
      }

      // 3. Authenticated Google Drive REST v3 direct stream (rescues restricted school files & works on static hosts for app-uploaded files)
      const oauthToken = getAccessToken();
      if (oauthToken) {
        candidates.push({
          kind: 'fetch-bytes',
          url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            source.driveFileId,
          )}?alt=media`,
          label: 'drive-oauth',
          headers: {Authorization: `Bearer ${oauthToken}`},
        });
      }

      // 4. Title-based pre-bundled mirror fallback (used on static hosts for anonymous visitors when remote Drive fetch isn't available, unless converted via 一鍵轉電子書)
      const isNotesGeneratedEbook = /^#{2,3}\s*電子書章節目錄/m.test(
        (resource.content || '').trim(),
      );
      if (source.fallbackMirrorUrl && !isNotesGeneratedEbook) {
        const titleMirrorResolved = resolveSafeUrl(source.fallbackMirrorUrl);
        candidates.push({
          kind: 'pdfjs-url',
          url: titleMirrorResolved,
          label: 'title-mirror-stream',
        });
        candidates.push({
          kind: 'fetch-bytes',
          url: titleMirrorResolved,
          label: 'title-mirror',
          isLocalMirror: true,
        });
      }

      // Note: drive.usercontent.google.com blocks anonymous browser CORS, so on static hosts without /api/drive-pdf
      // we fall back directly to notes-generated PDF or Google Drive /preview iframe if neither remote Drive nor local mirror succeeds.
    } else {
      const directResolvedUrl = resolveSafeUrl(source.embedUrl);
      candidates.push({
        kind: 'pdfjs-url',
        url: directResolvedUrl,
        label: 'direct-url',
      });
      candidates.push({
        kind: 'fetch-bytes',
        url: directResolvedUrl,
        label: 'direct-fetch-bytes',
      });

      const titleMirrorRaw = resolveLocalMirrorPdfByTitle(resource.title);
      if (titleMirrorRaw) {
        const titleMirrorResolved = resolveSafeUrl(titleMirrorRaw);
        if (titleMirrorResolved !== directResolvedUrl) {
          candidates.push({
            kind: 'pdfjs-url',
            url: titleMirrorResolved,
            label: 'title-mirror-stream',
          });
          candidates.push({
            kind: 'fetch-bytes',
            url: titleMirrorResolved,
            label: 'title-mirror',
            isLocalMirror: true,
          });
        }
      }
    }

    const fetchPdfBytes = async (
      url: string,
      headers?: Record<string, string>,
      isProxy?: boolean,
    ): Promise<
      {kind: 'bytes'; data: Uint8Array} | {kind: 'too-large'}
    > => {
      const isSameOriginRequest =
        isProxy ||
        (typeof window !== 'undefined' && url.startsWith(window.location.origin));
      const res = await fetch(url, {
        headers,
        credentials: isSameOriginRequest ? 'same-origin' : 'omit',
        signal: abortController.signal,
      });

      if (!res.ok) {
        const err = new Error(`PDF fetch failed (HTTP ${res.status})`) as Error & {
          status?: number;
          isProxy?: boolean;
        };
        err.status = res.status;
        err.isProxy = isProxy;
        throw err;
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) {
        const err = new Error('Response is HTML instead of PDF') as Error & {
          name: string;
          status?: number;
          isProxy?: boolean;
        };
        err.name = 'InvalidPDFException';
        err.status = 403;
        err.isProxy = isProxy;
        throw err;
      }

      const contentLengthHeader = Number(res.headers.get('content-length') || 0);
      const MAX_BUFFERED_BYTES = 45 * 1024 * 1024;
      if (contentLengthHeader > MAX_BUFFERED_BYTES) {
        void res.body?.cancel().catch(() => {});
        return {kind: 'too-large'};
      }

      let bytes: Uint8Array;
      if (!res.body) {
        const buf = await res.arrayBuffer();
        bytes = new Uint8Array(buf);
      } else {
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let loaded = 0;
        while (true) {
          const {done, value} = await reader.read();
          if (done) break;
          if (cancelled) {
            void reader.cancel().catch(() => {});
            throw new Error('Cancelled');
          }
          if (value && value.byteLength > 0) {
            loaded += value.byteLength;
            if (loaded > MAX_BUFFERED_BYTES) {
              void reader.cancel().catch(() => {});
              return {kind: 'too-large'};
            }
            chunks.push(value);
            setPdfLoadProgress({
              loaded,
              total: contentLengthHeader > 0 ? contentLengthHeader : 0,
            });
          }
        }
        bytes = new Uint8Array(loaded);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
      }

      const headSlice = bytes.subarray(0, Math.min(1024, bytes.byteLength));
      let headText = '';
      for (let i = 0; i < headSlice.length; i++) {
        headText += String.fromCharCode(headSlice[i]);
      }
      if (!headText.includes('%PDF-')) {
        const err = new Error('Invalid PDF header') as Error & {
          name: string;
          status?: number;
          isProxy?: boolean;
        };
        err.name = 'InvalidPDFException';
        err.status = 403;
        err.isProxy = isProxy;
        throw err;
      }

      return {kind: 'bytes', data: bytes};
    };

    void (async () => {
      let loadedDoc: pdfjsLib.PDFDocumentProxy | null = null;
      let generatedTocForEffect: EbookTocEntry[] = [];
      let lastErr: unknown = null;
      let lastStage: 'fetch' | 'pdfjs' = 'fetch';
      let proxyError: {
        status?: number;
        name?: string;
        message?: string;
        stage: 'fetch' | 'pdfjs';
      } | null = null;
      const attemptLogs: string[] = [];

      if (source.isGeneratedFromNotes) {
        try {
          const generated = await generateResourceEbookPdf(resource);
          if (cancelled) return;
          const dlUrl = URL.createObjectURL(generated.blob);
          if (cancelled) {
            URL.revokeObjectURL(dlUrl);
            return;
          }
          generatedTocForEffect = generated.tocEntries;
          setGeneratedPdfInfo({
            resourceId: resource.id,
            downloadUrl: dlUrl,
            tocEntries: generated.tocEntries,
            inlinePdfOverlays: generated.inlinePdfOverlays,
          });
          const {doc} = await loadPdfDocumentWithFallback({
            buildSourceParams: () => ({data: generated.bytes.slice()}),
            isCancelled: () => cancelled,
            onTaskChange: (task) => {
              activeLoadingTaskRef.current = task;
            },
            onFallbackWorkerChange: (handle) => {
              activeFallbackWorkerRef.current = handle;
            },
          });
          if (!doc) return;
          loadedDoc = doc;
        } catch (err) {
          lastErr = err;
          lastStage = 'pdfjs';
          attemptLogs.push(
            `generated-notes-pdf: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      } else {
        for (const candidate of candidates) {
        if (cancelled) return;
        setPdfLoadProgress(null);

        const maxTries = candidate.isProxy ? 2 : 1;
        for (let tryIdx = 0; tryIdx < maxTries; tryIdx++) {
          if (cancelled) return;
          let stage: 'fetch' | 'pdfjs' = 'fetch';
          try {
            if (candidate.kind === 'fetch-bytes') {
              const fetched = await fetchPdfBytes(
                candidate.url,
                candidate.headers,
                candidate.isProxy,
              );
              if (cancelled) return;

              stage = 'pdfjs';
              if (fetched.kind === 'bytes') {
                // Keep an intact copy because MessagePort / Worker transfers ArrayBuffer ownership
                const {doc} = await loadPdfDocumentWithFallback({
                  buildSourceParams: () => ({data: fetched.data.slice()}),
                  isCancelled: () => cancelled,
                  onTaskChange: (task) => {
                    activeLoadingTaskRef.current = task;
                  },
                  onFallbackWorkerChange: (handle) => {
                    activeFallbackWorkerRef.current = handle;
                  },
                });
                if (!doc) return;
                loadedDoc = doc;
                break;
              } else {
                const {doc} = await loadPdfDocumentWithFallback({
                  buildSourceParams: () => ({
                    url: candidate.url,
                    httpHeaders: candidate.headers,
                  }),
                  isCancelled: () => cancelled,
                  onTaskChange: (task) => {
                    activeLoadingTaskRef.current = task;
                  },
                  onFallbackWorkerChange: (handle) => {
                    activeFallbackWorkerRef.current = handle;
                  },
                });
                if (!doc) return;
                loadedDoc = doc;
                break;
              }
            } else {
              stage = 'pdfjs';
              const progressHandler = ({
                loaded,
                total,
              }: {
                loaded: number;
                total: number;
              }) => {
                if (cancelled) return;
                setPdfLoadProgress({loaded, total});
              };
              const {doc} = await loadPdfDocumentWithFallback({
                buildSourceParams: () => ({
                  url: candidate.url,
                  httpHeaders: candidate.httpHeaders,
                  disableAutoFetch: true,
                  rangeChunkSize: 524288,
                }),
                isCancelled: () => cancelled,
                onProgress: progressHandler,
                onTaskChange: (task) => {
                  activeLoadingTaskRef.current = task;
                },
                onFallbackWorkerChange: (handle) => {
                  activeFallbackWorkerRef.current = handle;
                },
              });
              if (!doc) return;
              loadedDoc = doc;
              break;
            }
          } catch (err) {
            lastErr = err;
            lastStage = stage;
            const typedErr = err as {
              status?: number;
              name?: string;
              message?: string;
            };
            attemptLogs.push(
              `${candidate.label}[${stage}]: ${typedErr?.status ?? typedErr?.name ?? 'err'} ${typedErr?.message || ''}`.trim(),
            );
            if (candidate.isProxy) {
              proxyError = {
                status: typedErr?.status,
                name: typedErr?.name,
                message: typedErr?.message,
                stage,
              };
            }
            if (activeLoadingTaskRef.current) {
              void activeLoadingTaskRef.current.destroy().catch(() => {});
              activeLoadingTaskRef.current = null;
            }
            const shouldRetryProxy =
              candidate.isProxy &&
              tryIdx === 0 &&
              stage === 'fetch' &&
              (typedErr?.status === 502 ||
                typedErr?.status === 503 ||
                typedErr?.status === 504 ||
                !typedErr?.status);
            if (shouldRetryProxy && !cancelled) {
              await new Promise((r) => window.setTimeout(r, 500));
              continue;
            }
            break;
          }
        }
        if (loadedDoc) break;
        }
      }

      if (cancelled) return;

      if (!loadedDoc) {
        if (source.isGeneratedFromNotes) {
          setPdfLoading(false);
          setPdfLoadProgress(null);
          setPdfCorsFallback(false);
          setPdfError('無法生成電子書 PDF，請稍後再試或改以「說明／目錄」檢視。');
          return;
        }
        const authoritativeErr =
          proxyError ||
          (lastErr as {status?: number; name?: string; message?: string});
        const errStatus = authoritativeErr?.status;
        const errStage = proxyError ? proxyError.stage : lastStage;
        const isExplicitAuthError =
          errStage === 'fetch' && (errStatus === 401 || errStatus === 403);
        if (source.driveFileId && isExplicitAuthError && !getAccessToken()) {
          setPdfLoading(false);
          setPdfLoadProgress(null);
          setIsPermissionLocked(true);
          setPdfCorsFallback(false);
          setPdfError(null);
          return;
        }

        // If direct Drive/CORS fetch fails on static hosts (e.g. github.io) but the resource has full multi-section body notes
        // (not just a page-indexed TOC or brief summary note for a separate uploaded PDF), render our interactive E-book reader directly from notes.
        const trimmedContent = (resource.content || '').trim();
        const headingCount = (trimmedContent.match(/^#{1,3}\s+/gm) || []).length;
        const hasGeneratedNotesToc = /^#{2,3}\s*電子書章節目錄/m.test(trimmedContent);
        const hasIndexedToc =
          parseTocEntriesFromContent(trimmedContent).length > 0 ||
          resolveBookTocMeta(resource, []).entries.length > 0;
        const hasFullNotesBody =
          hasGeneratedNotesToc ||
          (trimmedContent.length >= 450 &&
            headingCount >= 2 &&
            !hasIndexedToc);
        if (hasFullNotesBody) {
          try {
            const generated = await generateResourceEbookPdf(resource);
            if (cancelled) return;
            const dlUrl = URL.createObjectURL(generated.blob);
            if (cancelled) {
              URL.revokeObjectURL(dlUrl);
              return;
            }
            generatedTocForEffect = generated.tocEntries;
            setGeneratedPdfInfo({
              resourceId: resource.id,
              downloadUrl: dlUrl,
              tocEntries: generated.tocEntries,
              inlinePdfOverlays: generated.inlinePdfOverlays,
            });
            const {doc} = await loadPdfDocumentWithFallback({
              buildSourceParams: () => ({data: generated.bytes.slice()}),
              isCancelled: () => cancelled,
              onTaskChange: (task) => {
                activeLoadingTaskRef.current = task;
              },
              onFallbackWorkerChange: (handle) => {
                activeFallbackWorkerRef.current = handle;
              },
            });
            if (cancelled) return;
            if (doc) {
              loadedDoc = doc;
            }
          } catch (genErr) {
            console.warn('Notes e-book fallback generation failed:', genErr);
          }
        }

        if (!loadedDoc) {
          console.warn(
            'PDF.js load failed across all candidates, switching to embedded frame fallback:',
            attemptLogs,
            lastErr,
          );
          setPdfLoading(false);
          setPdfLoadProgress(null);
          setPdfCorsFallback(true);
          setPdfError(null);
          return;
        }
      }

      try {
        const firstPage = await loadedDoc.getPage(1);
        const vp1 = firstPage.getViewport({scale: 1});
        if (!cancelled && vp1.width > 0 && vp1.height > 0) {
          setPdfPageAspect(
            Math.max(0.62, Math.min(1.65, vp1.width / vp1.height)),
          );
        }
      } catch {
        // keep default aspect ratio
      }
      if (cancelled) return;

      setPdfDoc(loadedDoc);
      setNumPages(loadedDoc.numPages);
      setPdfLoading(false);
      setPdfLoadProgress(null);

      // Background sample up to 5 pages to cache accurate PDF reading time for cards & summaries
      void (async () => {
        try {
          const total = loadedDoc.numPages;
          const sampleCount = Math.min(total, 5);
          const samplePages = new Set<number>();
          for (let i = 0; i < sampleCount; i += 1) {
            const p =
              sampleCount === 1
                ? 1
                : Math.min(total, Math.max(1, Math.round(1 + (i * (total - 1)) / (sampleCount - 1))));
            samplePages.add(p);
          }
          let sampledChars = 0;
          for (const pageNum of samplePages) {
            if (cancelled) return;
            const pg = await loadedDoc.getPage(pageNum);
            const tc = await pg.getTextContent();
            const pageText = (tc.items as Array<{str?: string}>)
              .map((it) => it.str || '')
              .join('')
              .replace(/\s+/g, '');
            sampledChars += pageText.length;
          }
          if (!cancelled && samplePages.size > 0) {
            const estimatedTotalChars = Math.round(
              (sampledChars / samplePages.size) * total,
            );
            recordObservedPdfMetrics(resource, total, estimatedTotalChars);
          }
        } catch {
          // ignore non-critical background measurement failure
        }
      })();

      const requestedPage = pendingPageRef.current;
      if (requestedPage !== null) {
        const clampedTarget = Math.max(
          1,
          Math.min(loadedDoc.numPages, requestedPage),
        );
        pendingPageRef.current = null;
        pendingTocTitleRef.current = null;
        setQueuedTargetPage(null);
        setCurrentPage(clampedTarget);
        setPageInput(String(clampedTarget));
        window.setTimeout(() => {
          const targetEl = document.getElementById(
            `pdf-scroll-page-${clampedTarget}`,
          );
          targetEl?.scrollIntoView({behavior: 'smooth', block: 'start'});
        }, 160);
      }

      const outline = await flattenPdfOutline(loadedDoc);
      if (!cancelled) {
        setPdfOutline(outline);
        const cleanedGeneratedToc = generatedTocForEffect.filter((e) => {
          const t = e.title.replace(/\*\*/g, '').trim();
          return t.length > 0 && t !== '電子書章節目錄';
        });
        const hasRealGeneratedToc = cleanedGeneratedToc.some(
          (e) => e.title.replace(/\*\*/g, '').trim() !== '封面與內容提要',
        );
        const mergedToc = hasRealGeneratedToc
          ? {sourceLabel: '自動排版章節目錄', entries: cleanedGeneratedToc}
          : resolveBookTocMeta(resource, outline);
        if (mergedToc.entries.length > 0) {
          setSidebarTab('toc');
          if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
            setShowSidebar(true);
          }

          if (pendingTocTitleRef.current) {
            const normalizeTocKey = (t: string) =>
              t
                .replace(/^(?:\d+[.)、]\s*|（[一二三四五六七八九十]+）|[一二三四五六七八九十]+、)\s*/g, '')
                .replace(/[\s·｜|：:（）()「」『』]/g, '')
                .toLowerCase();
            const wantedRaw = pendingTocTitleRef.current;
            const wantedNorm = normalizeTocKey(wantedRaw);
            pendingTocTitleRef.current = null;

            const matchedEntry =
              mergedToc.entries.find((e) => e.title.trim() === wantedRaw) ||
              mergedToc.entries.find(
                (e) =>
                  wantedNorm.length >= 2 &&
                  normalizeTocKey(e.title) === wantedNorm,
              ) ||
              mergedToc.entries.find((e) => {
                const norm = normalizeTocKey(e.title);
                return (
                  wantedNorm.length >= 2 &&
                  (norm.includes(wantedNorm) || wantedNorm.includes(norm))
                );
              });

            if (matchedEntry && matchedEntry.startPage > 0) {
              const clamped = Math.max(
                1,
                Math.min(loadedDoc.numPages, matchedEntry.startPage),
              );
              setSelectedTocId(matchedEntry.id);
              setCurrentPage(clamped);
              setPageInput(String(clamped));
              pdfFlipHandleRef.current?.flipToPdfPage(clamped);
              window.setTimeout(() => {
                const targetEl = document.getElementById(
                  `pdf-scroll-page-${clamped}`,
                );
                targetEl?.scrollIntoView({behavior: 'smooth', block: 'start'});
              }, 160);
            }
          }
        } else {
          setIsAutoTocScanning(true);
          void extractAutoPdfPageToc(loadedDoc)
            .then((detected) => {
              if (cancelled) return;
              if (detected.length > 0) {
                setAutoPdfTocEntries(detected);
                setSidebarTab('toc');
                if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                  setShowSidebar(true);
                }
              } else {
                setSidebarTab('thumbs');
              }
            })
            .catch(() => {
              if (!cancelled) {
                setSidebarTab('thumbs');
              }
            })
            .finally(() => {
              if (!cancelled) {
                setIsAutoTocScanning(false);
              }
            });
        }
      }
    })();

    return () => {
      cancelled = true;
      abortController.abort();
      if (activeLoadingTaskRef.current) {
        void activeLoadingTaskRef.current.destroy().catch(() => {});
        activeLoadingTaskRef.current = null;
      }
      if (activeFallbackWorkerRef.current) {
        activeFallbackWorkerRef.current.destroy();
        activeFallbackWorkerRef.current = null;
      }
    };
  }, [
    resource,
    source.mode,
    source.embedUrl,
    source.driveFileId,
    source.isGeneratedFromNotes,
    pdfCorsFallback,
  ]);

  // Cleanup pdfDoc page/font caches when replaced or unmounted (activeLoadingTask.destroy handles worker teardown)
  useEffect(() => {
    return () => {
      if (pdfDoc) {
        void pdfDoc.cleanup(false).catch(() => {});
      }
    };
  }, [pdfDoc]);

  // Load EPUB archive when in EPUB mode
  useEffect(() => {
    if (!resource || source.mode !== 'epub') {
      setEpubBook(null);
      setEpubLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setEpubLoading(true);
    setEpubError(null);
    epubTextCacheRef.current.clear();

    void (async () => {
      try {
        const res = await fetch(source.embedUrl, {signal: controller.signal});
        if (!res.ok) {
          throw new Error(`讀取 EPUB 檔案失敗 (HTTP ${res.status})`);
        }
        const buffer = await res.arrayBuffer();
        if (cancelled) return;
        const parsed = await parseEpubBuffer(buffer);
        if (cancelled) return;
        setEpubBook(parsed);
        setEpubChapterIdx(0);
        setShowSidebar(parsed.chapters.length > 1);
        setSidebarTab('toc');
        setEpubLoading(false);
      } catch (err: unknown) {
        if (cancelled || (err as {name?: string})?.name === 'AbortError') return;
        const msg =
          err instanceof Error
            ? err.message
            : '無法讀取此 EPUB 檔案，可能因跨網域 CORS 限制或檔案格式不完整。';
        setEpubError(msg);
        setEpubLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [resource, source.mode, source.embedUrl]);

  // Render active EPUB chapter HTML with theme + search highlights
  useEffect(() => {
    if (!epubBook || activeMode !== 'epub') return;
    const chapter = epubBook.chapters[epubChapterIdx];
    if (!chapter) return;

    let cancelled = false;
    setEpubChapterRendering(true);

    void epubBook
      .renderChapterSrcDoc(chapter.href, readerFontSize, {
        theme: readingTheme,
        highlightQuery: submittedSearchQuery,
      })
      .then((srcDoc) => {
        if (cancelled) return;
        setEpubChapterSrcDoc(srcDoc);
        setEpubChapterRendering(false);
      })
      .catch(() => {
        if (!cancelled) {
          setEpubChapterRendering(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    epubBook,
    activeMode,
    epubChapterIdx,
    readerFontSize,
    readingTheme,
    submittedSearchQuery,
  ]);

  // Load Markdown file when in Markdown mode
  useEffect(() => {
    if (!resource || source.mode !== 'markdown') {
      setMdText('');
      setMdLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setMdLoading(true);
    setMdError(null);

    void (async () => {
      try {
        const res = await fetch(source.embedUrl, {signal: controller.signal});
        if (!res.ok) {
          throw new Error(`讀取 Markdown 檔案失敗 (HTTP ${res.status})`);
        }
        const text = await res.text();
        if (cancelled) return;
        setMdText(text);
        setMdLoading(false);
      } catch (err: unknown) {
        if (cancelled || (err as {name?: string})?.name === 'AbortError') return;
        const msg =
          err instanceof Error
            ? err.message
            : '無法讀取此 Markdown 檔案（可能因跨網域 CORS 限制）。';
        setMdError(msg);
        setMdLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [resource, source.mode, source.embedUrl]);

  // Lazy-render thumbnails only when thumbs sidebar tab is open in PDF mode
  useEffect(() => {
    if (
      !showSidebar ||
      sidebarTab !== 'thumbs' ||
      !pdfDoc ||
      activeMode !== 'pdf'
    ) {
      return;
    }
    let cancelled = false;

    void (async () => {
      for (let p = 1; p <= pdfDoc.numPages; p++) {
        if (cancelled) return;
        if (thumbsRef.current[p]) continue;
        let canvas: HTMLCanvasElement | null = null;
        try {
          const page = await pdfDoc.getPage(p);
          if (cancelled) return;
          const base = page.getViewport({scale: 1});
          const viewport = page.getViewport({scale: 360 / base.width});
          canvas = document.createElement('canvas');
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx =
            canvas.getContext('2d', {alpha: false}) || canvas.getContext('2d');
          if (!ctx) continue;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({canvas, canvasContext: ctx, viewport}).promise;
          if (cancelled) return;
          const url = canvas.toDataURL('image/jpeg', 0.88);
          thumbsRef.current = {...thumbsRef.current, [p]: url};
          setThumbs((prev) => (prev[p] ? prev : {...prev, [p]: url}));
        } catch {
          // ignore thumbnail error
        } finally {
          if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [showSidebar, sidebarTab, pdfDoc, activeMode]);

  // Track native Fullscreen API changes cleanly (when browser supports it)
  useEffect(() => {
    if (!resource) return;
    const onFsChange = () => {
      const docWithWebkit = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      const nativeActive = Boolean(
        document.fullscreenElement || docWithWebkit.webkitFullscreenElement,
      );
      if (nativeActive) {
        setIsFullscreen(true);
      } else {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [resource]);

  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false);
    const docWithWebkit = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      void document.exitFullscreen().catch(() => {});
    } else if (
      docWithWebkit.webkitFullscreenElement &&
      typeof docWithWebkit.webkitExitFullscreen === 'function'
    ) {
      try {
        void docWithWebkit.webkitExitFullscreen();
      } catch {
        // ignore
      }
    }
  }, []);

  const handleClose = useCallback(() => {
    exitFullscreen();
    onClose();
  }, [exitFullscreen, onClose]);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current as
      | (HTMLDivElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        })
      | null;
    if (!el) return;
    if (isFullscreen) {
      exitFullscreen();
      return;
    }

    // Enter immersive reading mode immediately (hides top/bottom chrome & sidebars even on iOS/iframes)
    setShowSidebar(false);
    setShowSearchDrawer(false);
    setShowNotesDrawer(false);
    setShowToolsMenu(false);
    setIsFullscreen(true);

    if (typeof el.requestFullscreen === 'function') {
      try {
        const res = el.requestFullscreen();
        if (res && typeof res.catch === 'function') {
          void res.catch(() => {
            // CSS immersive fullscreen remains active
          });
        }
      } catch {
        // CSS immersive fullscreen remains active
      }
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      try {
        void el.webkitRequestFullscreen();
      } catch {
        // CSS immersive fullscreen remains active
      }
    }
  }, [isFullscreen, exitFullscreen]);

  const isLandscapePdf = (pdfPageAspect || 0.72) > 1.15;
  const canSpread =
    activeMode === 'pdf' &&
    numPages > 1 &&
    (isLandscapePdf
      ? stageSize.width >= 1220 && stageSize.width >= stageSize.height * 1.35
      : stageSize.width >= 900 && stageSize.width >= stageSize.height * 1.05);
  const effectivePdfLayout: PdfViewLayout =
    pdfLayout === 'spread' && !canSpread ? 'single' : pdfLayout;
  const isSpreadActive = effectivePdfLayout === 'spread';
  const stepAmount = isSpreadActive ? 2 : 1;

  const goToPage = useCallback(
    (target: number) => {
      if (numPages <= 0) return;
      const clamped = Math.max(1, Math.min(numPages, target));
      if (effectivePdfLayout === 'flipbook') {
        setCurrentPage(clamped);
        pdfFlipHandleRef.current?.flipToPdfPage(clamped);
        return;
      }
      if (effectivePdfLayout === 'scroll') {
        setCurrentPage(clamped);
        const targetEl = document.getElementById(`pdf-scroll-page-${clamped}`);
        targetEl?.scrollIntoView({behavior: 'smooth', block: 'start'});
        return;
      }
      if (clamped !== currentPage) {
        setFlipState((prev) => ({
          dir: clamped > currentPage ? 'next' : 'prev',
          key: prev.key + 1,
        }));
      }
      setCurrentPage(clamped);
    },
    [numPages, currentPage, effectivePdfLayout],
  );

  const goToEpubChapter = useCallback(
    (targetIdx: number) => {
      if (!epubBook) return;
      const clamped = Math.max(
        0,
        Math.min(epubBook.chapters.length - 1, targetIdx),
      );
      if (clamped !== epubChapterIdx) {
        setFlipState((prev) => ({
          dir: clamped > epubChapterIdx ? 'next' : 'prev',
          key: prev.key + 1,
        }));
      }
      setEpubChapterIdx(clamped);
    },
    [epubBook, epubChapterIdx],
  );

  const toggleCurrentBookmark = useCallback(() => {
    const unit =
      activeMode === 'pdf'
        ? currentPage
        : activeMode === 'epub'
          ? epubChapterIdx + 1
          : 0;
    if (unit <= 0) return;
    const exists = bookmarks.includes(unit);
    const next = exists
      ? bookmarks.filter((b) => b !== unit)
      : [...bookmarks, unit].sort((a, b) => a - b);
    persistBookmarks(next);
  }, [activeMode, currentPage, epubChapterIdx, bookmarks, persistBookmarks]);

  const jumpToSearchHit = useCallback(
    (hit: SearchHitItem, hitIndex: number) => {
      setActiveHitIdx(hitIndex);
      if (hit.targetType === 'pdf-page') {
        goToPage(hit.pageOrIndex);
      } else if (hit.targetType === 'epub-chapter') {
        goToEpubChapter(hit.pageOrIndex);
      } else if (hit.targetType === 'md-block' && hit.blockAnchorId) {
        const el = document.getElementById(hit.blockAnchorId);
        el?.scrollIntoView({behavior: 'smooth', block: 'center'});
      } else if (hit.targetType === 'notes') {
        setShowNotesDrawer(true);
      }
    },
    [goToPage, goToEpubChapter],
  );

  const runBookSearch = useCallback(
    async (rawQuery: string) => {
      const q = rawQuery.trim();
      setSubmittedSearchQuery(q);
      setActiveHitIdx(-1);
      if (!q) {
        setSearchHits([]);
        setSearchProgress('');
        return;
      }

      const lowerQ = q.toLowerCase();
      setIsSearching(true);
      setSearchHits([]);

      try {
        const hits: SearchHitItem[] = [];

        if (activeMode === 'pdf' && pdfDoc) {
          for (let p = 1; p <= pdfDoc.numPages; p++) {
            setSearchProgress(`正在搜尋第 ${p} / ${pdfDoc.numPages} 頁…`);
            let pageText = pdfTextCacheRef.current.get(p);
            if (pageText === undefined) {
              const page = await pdfDoc.getPage(p);
              const tc = await page.getTextContent();
              pageText = tc.items
                .map((item) => ('str' in item ? item.str : ''))
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();
              pdfTextCacheRef.current.set(p, pageText);
            }
            if (pageText.toLowerCase().includes(lowerQ)) {
              hits.push({
                id: `pdf-hit-${p}`,
                targetType: 'pdf-page',
                pageOrIndex: p,
                label: `第 ${p} 頁`,
                snippet: buildSnippet(pageText, q),
              });
            }
          }
        } else if (activeMode === 'epub' && epubBook) {
          for (let idx = 0; idx < epubBook.chapters.length; idx++) {
            const chap = epubBook.chapters[idx];
            setSearchProgress(
              `正在搜尋第 ${idx + 1} / ${epubBook.chapters.length} 章…`,
            );
            let chapText = epubTextCacheRef.current.get(idx);
            if (chapText === undefined) {
              chapText = await epubBook.getChapterPlainText(chap.href);
              epubTextCacheRef.current.set(idx, chapText);
            }
            if (chapText.toLowerCase().includes(lowerQ)) {
              hits.push({
                id: `epub-hit-${idx}`,
                targetType: 'epub-chapter',
                pageOrIndex: idx,
                label: `${chap.index + 1}. ${chap.title}`,
                snippet: buildSnippet(chapText, q),
              });
            }
          }
        } else if (activeMode === 'markdown' && mdText) {
          const lines = mdText.split(/\r?\n/);
          let currentHeading = '文件開頭';
          let headingCounter = 0;
          lines.forEach((rawLine, lineIdx) => {
            const trimmed = rawLine.trim();
            const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
            if (headingMatch) {
              currentHeading = headingMatch[2].replace(/\s*#+\s*$/, '').trim();
              const headingAnchor = `md-heading-${headingCounter++}`;
              if (trimmed.toLowerCase().includes(lowerQ)) {
                hits.push({
                  id: `md-hit-${lineIdx}`,
                  targetType: 'md-block',
                  pageOrIndex: lineIdx,
                  label: currentHeading,
                  snippet: buildSnippet(currentHeading, q),
                  blockAnchorId: headingAnchor,
                });
              }
              return;
            }
            if (trimmed && trimmed.toLowerCase().includes(lowerQ)) {
              hits.push({
                id: `md-hit-${lineIdx}`,
                targetType: 'md-block',
                pageOrIndex: lineIdx,
                label: currentHeading,
                snippet: buildSnippet(trimmed, q),
                blockAnchorId: `md-line-${lineIdx}`,
              });
            }
          });
        }

        if (resource?.content && resource.content.toLowerCase().includes(lowerQ)) {
          hits.push({
            id: 'notes-hit',
            targetType: 'notes',
            pageOrIndex: 0,
            label: '教學導讀筆記',
            snippet: buildSnippet(resource.content, q),
          });
        }

        setSearchHits(hits);
        setSearchProgress('');
        if (hits.length > 0) {
          jumpToSearchHit(hits[0], 0);
        }
      } finally {
        setIsSearching(false);
      }
    },
    [activeMode, pdfDoc, epubBook, mdText, resource?.content, jumpToSearchHit],
  );

  // Keyboard navigation + Ctrl/Cmd+F search shortcut
  useEffect(() => {
    if (!resource) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen && !showToolsMenu) {
        e.preventDefault();
        exitFullscreen();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowSearchDrawer(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (activeMode === 'pdf' && numPages > 0 && effectivePdfLayout !== 'scroll') {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          e.preventDefault();
          if (effectivePdfLayout === 'flipbook') {
            pdfFlipHandleRef.current?.flipNext();
          } else {
            goToPage(currentPage + stepAmount);
          }
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault();
          if (effectivePdfLayout === 'flipbook') {
            pdfFlipHandleRef.current?.flipPrev();
          } else {
            goToPage(currentPage - stepAmount);
          }
        }
      } else if (activeMode === 'epub' && epubBook && epubBook.chapters.length > 0) {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          e.preventDefault();
          goToEpubChapter(epubChapterIdx + 1);
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault();
          goToEpubChapter(epubChapterIdx - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    resource,
    activeMode,
    effectivePdfLayout,
    numPages,
    currentPage,
    stepAmount,
    goToPage,
    epubBook,
    epubChapterIdx,
    goToEpubChapter,
    isFullscreen,
    showToolsMenu,
    exitFullscreen,
  ]);

  const secondPage =
    isSpreadActive && currentPage + 1 <= numPages ? currentPage + 1 : null;
  const hasStructuredToc = bookTocMeta.entries.length > 0;

  const activeTocEntry = useMemo(() => {
    if (!hasStructuredToc) return null;
    if (activeMode === 'pdf' && numPages > 0) {
      return findActiveTocEntry(bookTocMeta.entries, currentPage, secondPage);
    }
    return (
      bookTocMeta.entries.find((e) => e.id === selectedTocId) ||
      bookTocMeta.entries[0] ||
      null
    );
  }, [
    hasStructuredToc,
    activeMode,
    numPages,
    bookTocMeta.entries,
    currentPage,
    secondPage,
    selectedTocId,
  ]);

  const resolvedIframeSrc = useMemo(() => {
    const baseIframeUrl = source.fallbackPreviewUrl || source.embedUrl;
    if (activeMode !== 'iframe' || !baseIframeUrl) return baseIframeUrl;
    if (source.driveFileId) return baseIframeUrl;
    if (!iframeTargetPage || iframeTargetPage <= 0) return baseIframeUrl;
    const baseWithoutHash = baseIframeUrl.split('#')[0];
    return `${baseWithoutHash}#page=${iframeTargetPage}`;
  }, [
    activeMode,
    source.embedUrl,
    source.fallbackPreviewUrl,
    source.driveFileId,
    iframeTargetPage,
  ]);

  if (!resource) return null;

  const isDark = readingTheme === 'dark';

  const horizontalPadding = isSpreadActive
    ? 88
    : stageSize.width < 640
      ? 16
      : 48;
  const verticalPadding = stageSize.width < 640 ? 16 : 32;
  const scrollTargetWidth = Math.min(
    isLandscapePdf ? 1040 : 820,
    Math.max(260, stageSize.width - (stageSize.width < 640 ? 16 : 48)),
  );
  const pageTargetWidth =
    effectivePdfLayout === 'scroll'
      ? scrollTargetWidth
      : isSpreadActive
        ? Math.max(220, (stageSize.width - horizontalPadding - 12) / 2)
        : Math.max(260, stageSize.width - horizontalPadding);
  const pageTargetHeight =
    effectivePdfLayout === 'scroll'
      ? Math.max(1200, Math.round(scrollTargetWidth / (pdfPageAspect || 0.72)) + 80)
      : Math.max(420, stageSize.height - verticalPadding);

  const handlePageInputSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed)) {
      goToPage(parsed);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const resolvedMdBaseUrl =
    activeMode === 'markdown' && source.embedUrl && typeof window !== 'undefined'
      ? new URL(source.embedUrl, window.location.href).toString()
      : undefined;

  const activeTocIndex = activeTocEntry
    ? bookTocMeta.entries.findIndex((e) => e.id === activeTocEntry.id)
    : -1;

  const handleSelectTocEntry = (entry: EbookTocEntry) => {
    setSelectedTocId(entry.id);
    if (activeMode === 'pdf') {
      if (numPages > 0) {
        pendingPageRef.current = null;
        setQueuedTargetPage(null);
        goToPage(entry.startPage);
      } else {
        pendingPageRef.current = entry.startPage;
        setQueuedTargetPage(entry.startPage);
      }
    } else if (activeMode === 'iframe') {
      setIframeTargetPage(entry.startPage);
      if (!source.driveFileId) {
        setIframeLoading(true);
        setIframeKey((k) => k + 1);
      }
    } else if (activeMode === 'notes-only') {
      const topCard = document.getElementById('notes-selected-chapter-card');
      topCard?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    }
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setShowSidebar(false);
    }
  };

  const showTocButton =
    hasStructuredToc ||
    (activeMode === 'pdf' && numPages > 0) ||
    (activeMode === 'epub' && Boolean(epubBook && epubBook.chapters.length > 0)) ||
    (activeMode === 'markdown' && mdHeadings.length > 0);

  const canBookmark =
    (activeMode === 'pdf' && numPages > 0) ||
    (activeMode === 'epub' && Boolean(epubBook && epubBook.chapters.length > 0));
  const currentUnitNumber =
    activeMode === 'pdf'
      ? currentPage
      : activeMode === 'epub'
        ? epubChapterIdx + 1
        : 0;
  const isCurrentBookmarked =
    canBookmark && bookmarks.includes(currentUnitNumber);

  const canSearchContent =
    (activeMode === 'pdf' && numPages > 0) ||
    (activeMode === 'epub' && Boolean(epubBook)) ||
    (activeMode === 'markdown' && Boolean(mdText)) ||
    Boolean(resource.content);

  const totalUnits =
    activeMode === 'pdf'
      ? numPages
      : activeMode === 'epub' && epubBook
        ? epubBook.chapters.length
        : 0;
  const progressPercent =
    totalUnits > 0 ? Math.round((currentUnitNumber / totalUnits) * 100) : 0;

  const isPrevDisabled =
    activeMode === 'pdf'
      ? effectivePdfLayout === 'flipbook'
        ? flipBookPosition.idx <= 0
        : currentPage <= 1
      : epubChapterIdx <= 0;
  const isNextDisabled =
    activeMode === 'pdf'
      ? effectivePdfLayout === 'flipbook'
        ? flipBookPosition.idx >= flipBookPosition.total - 1
        : isSpreadActive
          ? currentPage + 1 >= numPages
          : currentPage >= numPages
      : !epubBook || epubChapterIdx >= epubBook.chapters.length - 1;

  const flipAnimationClass =
    flipState.dir === 'next'
      ? 'animate-book-flip-next'
      : flipState.dir === 'prev'
        ? 'animate-book-flip-prev'
        : '';

  const stageBgClass =
    readingTheme === 'dark'
      ? 'bg-[#141417]'
      : readingTheme === 'sepia'
        ? 'bg-[#EAE0CC]'
        : 'bg-[#EFECE6]';

  const chromeBgClass = isDark
    ? 'bg-zinc-900 border-zinc-800 text-stone-100'
    : readingTheme === 'sepia'
      ? 'bg-[#FBF5E6] border-[#DFD2B5] text-stone-900'
      : 'bg-white border-stone-200 text-stone-900';

  const subtlePanelClass = isDark
    ? 'bg-zinc-800 border-zinc-700 text-stone-200'
    : 'bg-[#F7F4EE] border-stone-200 text-stone-700';

  const btnNeutralClass = isDark
    ? 'bg-zinc-800 border-zinc-700 text-stone-200 hover:bg-zinc-700'
    : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50';

  // Keep focal point stationary after a pinch-zoom or Ctrl/Cmd+wheel zoom commit
  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    if (!anchor) return;
    pendingZoomAnchorRef.current = null;
    const viewport = pdfZoomViewportRef.current;
    const content = pdfZoomContentRef.current;
    if (!viewport || !content) return;

    const vRect = viewport.getBoundingClientRect();
    const cRect = content.getBoundingClientRect();

    const newPointInContentX =
      cRect.width / 2 + anchor.offsetFromCenterX * anchor.ratio;
    const currentPointViewportX = cRect.left - vRect.left + newPointInContentX;
    viewport.scrollLeft = Math.max(
      0,
      viewport.scrollLeft + (currentPointViewportX - anchor.targetViewportX),
    );

    const newPointInContentY = anchor.isScrollLayout
      ? anchor.offsetFromTopY * anchor.ratio
      : cRect.height / 2 + anchor.offsetFromCenterY * anchor.ratio;
    const currentPointViewportY = cRect.top - vRect.top + newPointInContentY;
    viewport.scrollTop = Math.max(
      0,
      viewport.scrollTop + (currentPointViewportY - anchor.targetViewportY),
    );
  }, [zoomFactor, effectivePdfLayout]);

  // Two-finger pinch-to-zoom & Ctrl/Cmd+wheel zoom for scroll, single, and spread PDF modes
  useEffect(() => {
    if (
      activeMode !== 'pdf' ||
      effectivePdfLayout === 'flipbook' ||
      !pdfDoc
    ) {
      setLivePinch(null);
      return;
    }
    const viewport = pdfZoomViewportRef.current;
    if (!viewport) return;

    let session: {
      startDist: number;
      startZoom: number;
      startMidClientX: number;
      startMidClientY: number;
      originX: number;
      originY: number;
      offsetFromCenterX: number;
      offsetFromCenterY: number;
      latestZoom: number;
      latestMidClientX: number;
      latestMidClientY: number;
    } | null = null;

    const getDist = (t0: Touch, t1: Touch) =>
      Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const content = pdfZoomContentRef.current;
      if (!content) return;
      e.preventDefault();
      e.stopPropagation();

      const cRect = content.getBoundingClientRect();
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      const originX = midX - cRect.left;
      const originY = midY - cRect.top;

      session = {
        startDist: Math.max(10, getDist(e.touches[0], e.touches[1])),
        startZoom: zoomFactorRef.current,
        startMidClientX: midX,
        startMidClientY: midY,
        originX,
        originY,
        offsetFromCenterX: midX - (cRect.left + cRect.width / 2),
        offsetFromCenterY: midY - (cRect.top + cRect.height / 2),
        latestZoom: zoomFactorRef.current,
        latestMidClientX: midX,
        latestMidClientY: midY,
      };
      setLivePinch({
        scale: 1,
        originX,
        originY,
        panX: 0,
        panY: 0,
      });
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!session || e.touches.length !== 2) return;
      e.preventDefault();
      e.stopPropagation();

      const dist = Math.max(10, getDist(e.touches[0], e.touches[1]));
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      const rawNextZoom = session.startZoom * (dist / session.startDist);
      const nextZoom = Math.max(0.75, Math.min(3, rawNextZoom));

      session.latestZoom = nextZoom;
      session.latestMidClientX = midX;
      session.latestMidClientY = midY;

      setLivePinch({
        scale: nextZoom / session.startZoom,
        originX: session.originX,
        originY: session.originY,
        panX: midX - session.startMidClientX,
        panY: midY - session.startMidClientY,
      });
    };

    const finishPinch = (e: TouchEvent) => {
      if (!session) return;
      if (e.touches.length >= 2) return;
      e.preventDefault();
      e.stopPropagation();

      const ended = session;
      session = null;
      setLivePinch(null);

      let finalZoom = +ended.latestZoom.toFixed(2);
      if (finalZoom > 0.96 && finalZoom < 1.04) {
        finalZoom = 1;
      }
      if (Math.abs(finalZoom - ended.startZoom) < 0.01) {
        return;
      }

      const vRect = viewport.getBoundingClientRect();
      pendingZoomAnchorRef.current = {
        ratio: finalZoom / ended.startZoom,
        offsetFromCenterX: ended.offsetFromCenterX,
        offsetFromCenterY: ended.offsetFromCenterY,
        offsetFromTopY: ended.originY,
        targetViewportX: ended.latestMidClientX - vRect.left,
        targetViewportY: ended.latestMidClientY - vRect.top,
        isScrollLayout: effectivePdfLayout === 'scroll',
      };
      setZoomFactor(finalZoom);
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      const content = pdfZoomContentRef.current;
      if (!content) return;
      e.preventDefault();

      const prevZoom = zoomFactorRef.current;
      const factor = Math.exp(-e.deltaY * 0.008);
      const nextZoom = Math.max(0.75, Math.min(3, +(prevZoom * factor).toFixed(2)));
      if (Math.abs(nextZoom - prevZoom) < 0.01) return;

      const vRect = viewport.getBoundingClientRect();
      const cRect = content.getBoundingClientRect();
      pendingZoomAnchorRef.current = {
        ratio: nextZoom / prevZoom,
        offsetFromCenterX: e.clientX - (cRect.left + cRect.width / 2),
        offsetFromCenterY: e.clientY - (cRect.top + cRect.height / 2),
        offsetFromTopY: e.clientY - cRect.top,
        targetViewportX: e.clientX - vRect.left,
        targetViewportY: e.clientY - vRect.top,
        isScrollLayout: effectivePdfLayout === 'scroll',
      };
      setZoomFactor(nextZoom);
    };

    viewport.addEventListener('touchstart', onTouchStart, {
      capture: true,
      passive: false,
    });
    viewport.addEventListener('touchmove', onTouchMove, {
      capture: true,
      passive: false,
    });
    viewport.addEventListener('touchend', finishPinch, {
      capture: true,
      passive: false,
    });
    viewport.addEventListener('touchcancel', finishPinch, {
      capture: true,
      passive: false,
    });
    viewport.addEventListener('wheel', onWheel, {passive: false});

    return () => {
      viewport.removeEventListener('touchstart', onTouchStart, true);
      viewport.removeEventListener('touchmove', onTouchMove, true);
      viewport.removeEventListener('touchend', finishPinch, true);
      viewport.removeEventListener('touchcancel', finishPinch, true);
      viewport.removeEventListener('wheel', onWheel);
    };
  }, [activeMode, effectivePdfLayout, pdfDoc]);

  const handleStageTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || livePinchRef.current) {
      touchStartRef.current = null;
      return;
    }
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleStageTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1 || livePinchRef.current) return;
    if (
      (effectivePdfLayout === 'scroll' || effectivePdfLayout === 'flipbook') &&
      activeMode === 'pdf'
    ) {
      return;
    }
    const viewportZoomed =
      typeof window !== 'undefined' &&
      (window.visualViewport?.scale ?? 1) > 1.05;
    if ((activeMode === 'pdf' && zoomFactor > 1.03) || viewportZoomed) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0 && !isNextDisabled) {
      if (activeMode === 'pdf') goToPage(currentPage + stepAmount);
      else if (activeMode === 'epub') goToEpubChapter(epubChapterIdx + 1);
    } else if (dx > 0 && !isPrevDisabled) {
      if (activeMode === 'pdf') goToPage(currentPage - stepAmount);
      else if (activeMode === 'epub') goToEpubChapter(epubChapterIdx - 1);
    }
  };

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 flex flex-col overflow-hidden ${
        isDark ? 'bg-zinc-950' : 'bg-[#FBF9F5]'
      } ${isFullscreen ? 'z-[80]' : 'z-[60]'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ebook-viewer-title"
    >
      {/* Top Reader Control Bar — hidden in immersive fullscreen; clean 1-row desktop / 2-row mobile */}
      {!isFullscreen && (
      <header className={`border-b px-2.5 sm:px-5 py-1.5 md:py-2 shrink-0 ${chromeBgClass}`}>
        <div className="max-w-[1440px] mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 md:gap-2">
          {/* Row 1 (Mobile) / Left (Desktop): Back + Title + Mobile Close */}
          <div className="flex items-center justify-between gap-2 min-w-0 md:flex-1">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={handleClose}
                className={`min-h-[36px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium border rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${subtlePanelClass}`}
              >
                <ArrowLeft className="w-4 h-4" />
                <span>返回</span>
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <BookOpen
                    className={`w-4 h-4 shrink-0 hidden sm:block ${
                      isDark ? 'text-blue-400' : 'text-[#1E3A8A]'
                    }`}
                  />
                  <h2
                    id="ebook-viewer-title"
                    className={`font-editorial text-sm sm:text-base font-bold truncate ${
                      isDark ? 'text-white' : 'text-stone-950'
                    }`}
                  >
                    {resource.title}
                  </h2>
                </div>
                <div
                  className={`hidden lg:flex items-center gap-1.5 text-xs truncate ${
                    isDark ? 'text-stone-400' : 'text-stone-500'
                  }`}
                >
                  <span
                    className={`font-semibold ${
                      isDark ? 'text-blue-400' : 'text-[#1E3A8A]'
                    }`}
                  >
                    {source.formatLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatResourceGradeBand(resource.gradeBand)}</span>
                  {activeMode === 'pdf' && numPages > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">共 {numPages} 頁</span>
                    </>
                  )}
                  {activeMode === 'epub' && epubBook && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        共 {epubBook.chapters.length} 章
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Mobile pinned close button (keeps Row 1 self-contained) */}
            <button
              type="button"
              onClick={handleClose}
              className={`md:hidden min-h-[36px] min-w-[36px] p-1.5 rounded-lg inline-flex items-center justify-center shrink-0 ${
                isDark
                  ? 'text-stone-400 hover:text-white hover:bg-zinc-800'
                  : 'text-stone-500 hover:text-stone-900 hover:bg-stone-100'
              }`}
              aria-label="關閉電子書檢視器"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Row 2 (Mobile) / Right (Desktop): Core Controls + Overflow Tools Menu */}
          <div className="flex items-center justify-between md:justify-end gap-1.5 shrink-0">
            <div className="flex items-center gap-1.5 shrink-0">
              {/* TOC / Sidebar toggle */}
              {showTocButton && (
                <button
                  type="button"
                  onClick={() => setShowSidebar((v) => !v)}
                  className={`min-h-[36px] px-2.5 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    showSidebar
                      ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                      : btnNeutralClass
                  }`}
                  title="開啟或關閉目錄 / 縮圖 / 書籤"
                >
                  {activeMode === 'pdf' ? (
                    <PanelLeft className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <List className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>目錄</span>
                </button>
              )}

              {/* PDF Reading Style ([捲動閱讀 | 電子書翻頁]) */}
              {activeMode === 'pdf' && numPages > 0 && (
                <div
                  className={`inline-flex items-center gap-0.5 p-0.5 border rounded-lg shrink-0 ${subtlePanelClass}`}
                  role="group"
                  aria-label="電子書閱讀顯示方式"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setZoomFactor(1);
                      setPdfLayout('scroll');
                    }}
                    className={`px-2 sm:px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap ${
                      effectivePdfLayout === 'scroll'
                        ? isDark
                          ? 'bg-zinc-950 text-blue-300 font-semibold shadow-2xs'
                          : 'bg-white text-[var(--site-primary,#1E3A8A)] font-semibold shadow-2xs'
                        : isDark
                          ? 'text-stone-300 hover:text-white'
                          : 'text-stone-600 hover:text-stone-950'
                    }`}
                    title="連續捲動閱讀所有頁面"
                  >
                    <ScrollText className="w-3.5 h-3.5 shrink-0" />
                    <span>捲動閱讀</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoomFactor(1);
                      setPdfLayout('flipbook');
                    }}
                    className={`px-2 sm:px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap ${
                      effectivePdfLayout === 'flipbook'
                        ? isDark
                          ? 'bg-zinc-950 text-blue-300 font-semibold shadow-2xs'
                          : 'bg-white text-[var(--site-primary,#1E3A8A)] font-semibold shadow-2xs'
                        : isDark
                          ? 'text-stone-300 hover:text-white'
                          : 'text-stone-600 hover:text-stone-950'
                    }`}
                    title="電子書翻頁模式（可點擊書角或拖曳翻頁）"
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>電子書翻頁</span>
                  </button>
                </div>
              )}

              {/* Full-Text Search Button (Large screens inline; inside Tools menu on mobile/tablet) */}
              {canSearchContent && (
                <button
                  type="button"
                  onClick={() => {
                    setShowSearchDrawer((prev) => {
                      const next = !prev;
                      if (next) {
                        window.setTimeout(() => searchInputRef.current?.focus(), 40);
                      }
                      return next;
                    });
                  }}
                  className={`hidden lg:inline-flex min-h-[36px] px-2.5 py-1.5 text-xs font-medium rounded-lg border items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    showSearchDrawer
                      ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                      : btnNeutralClass
                  }`}
                  title="全文關鍵字查詢 (Ctrl+F)"
                >
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span>查詢</span>
                </button>
              )}

              {/* Copy Share Link (Extra-large screens inline; inside Tools menu on smaller screens) */}
              {shareLinkUrl && (
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className={`hidden xl:inline-flex min-h-[36px] px-3 py-1.5 text-xs font-medium border rounded-lg items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${btnNeutralClass}`}
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>已複製連結</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      <span>複製分享連結</span>
                    </>
                  )}
                </button>
              )}

              {/* HTML5 / iframe reload + open-file buttons */}
              {activeMode === 'iframe' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (source.mode === 'pdf' && pdfCorsFallback) {
                        setPdfCorsFallback(false);
                        setPdfError(null);
                        return;
                      }
                      setIframeLoading(true);
                      setIframeKey((k) => k + 1);
                    }}
                    className={`min-h-[36px] px-2.5 py-1.5 text-xs font-medium border rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${btnNeutralClass}`}
                    title="重新載入電子書頁面"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>重載</span>
                  </button>
                  {source.driveFileId && (
                    <button
                      type="button"
                      onClick={() =>
                        setIframeVideoLayoutOverride(
                          isVideoIframeMode ? 'full' : 'video',
                        )
                      }
                      className={`min-h-[36px] px-2.5 py-1.5 text-xs font-medium border rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                        isVideoIframeMode
                          ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                          : btnNeutralClass
                      }`}
                      title={
                        isVideoIframeMode
                          ? '切換為滿版高度檢視'
                          : '切換為影片比例舞台（避免手機控制列遮擋畫面）'
                      }
                    >
                      <Film className="w-3.5 h-3.5 shrink-0" />
                      <span>{isVideoIframeMode ? '影片比例' : '滿版檢視'}</span>
                    </button>
                  )}
                  {source.rawUrl && (
                    <a
                      href={source.rawUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`min-h-[36px] px-2.5 py-1.5 text-xs font-medium border rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${btnNeutralClass}`}
                      title="於新分頁開啟原始檔案"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>另開檔案</span>
                    </a>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* Direct Download button (Large screens inline; inside Tools menu on mobile/tablet) */}
              {effectiveDownloadUrl && (
                <a
                  href={effectiveDownloadUrl}
                  target={
                    effectiveDownloadUrl.startsWith('blob:') ||
                    effectiveDownloadUrl.startsWith('data:')
                      ? undefined
                      : '_blank'
                  }
                  rel="noopener noreferrer"
                  download={
                    source.downloadExt
                      ? `${resource.title}.${source.downloadExt}`
                      : undefined
                  }
                  className="hidden lg:inline-flex min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] items-center gap-1.5 whitespace-nowrap transition-colors shrink-0"
                  title={`下載原檔 (.${source.downloadExt || 'file'})`}
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>{source.downloadExt === 'pdf' ? '下載 PDF' : '下載'}</span>
                </a>
              )}

              {/* Overflow Tools Menu (Zoom, Theme, Search, Copy Link, Bookmark, Notes, QR, Fullscreen, Download) */}
              <div ref={toolsMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowToolsMenu((v) => !v)}
                  className={`min-h-[36px] px-2.5 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    showToolsMenu
                      ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                      : btnNeutralClass
                  }`}
                  aria-expanded={showToolsMenu}
                  aria-label="更多閱讀工具與設定"
                  title="更多閱讀工具（縮放、主題、書籤、下載、分享）"
                >
                  <MoreHorizontal className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">工具</span>
                </button>

                {showToolsMenu && (
                  <div
                    className={`absolute right-0 mt-1.5 w-[min(18.5rem,calc(100vw-1rem))] max-h-[calc(100dvh-4.25rem)] overflow-y-auto overscroll-contain rounded-xl border shadow-xl p-2.5 z-50 space-y-2 ${chromeBgClass}`}
                  >
                    {/* Zoom controls for PDF */}
                    {activeMode === 'pdf' && numPages > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium opacity-70">
                          頁面縮放
                        </div>
                        <div
                          className={`flex items-center justify-between gap-1 p-0.5 border rounded-lg ${subtlePanelClass}`}
                        >
                          <button
                            type="button"
                            disabled={zoomFactor <= 0.75}
                            onClick={() => {
                              if (effectivePdfLayout === 'flipbook') {
                                setPdfLayout(canSpread ? 'spread' : 'single');
                              }
                              setZoomFactor((z) =>
                                Math.max(0.75, +(z - 0.25).toFixed(2)),
                              );
                            }}
                            aria-label="縮小"
                            className="min-h-[30px] flex-1 rounded-md hover:bg-black/5 disabled:opacity-35 inline-flex items-center justify-center"
                          >
                            <ZoomOut className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setZoomFactor(1);
                              if (
                                pdfLayout === 'single' ||
                                pdfLayout === 'spread'
                              ) {
                                setPdfLayout('flipbook');
                              }
                            }}
                            className="min-h-[30px] px-2 text-xs font-mono-tabular font-semibold hover:bg-black/5 rounded-md"
                          >
                            {Math.round(zoomFactor * 100)}%
                          </button>
                          <button
                            type="button"
                            disabled={zoomFactor >= 3}
                            onClick={() => {
                              if (effectivePdfLayout === 'flipbook') {
                                setPdfLayout(canSpread ? 'spread' : 'single');
                              }
                              setZoomFactor((z) =>
                                Math.min(3, +(z + 0.25).toFixed(2)),
                              );
                            }}
                            aria-label="放大"
                            className="min-h-[30px] flex-1 rounded-md hover:bg-black/5 disabled:opacity-35 inline-flex items-center justify-center"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Font size selector for EPUB / Markdown */}
                    {((activeMode === 'epub' && epubBook) ||
                      (activeMode === 'markdown' && mdText)) && (
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium opacity-70">
                          閱讀字級
                        </div>
                        <div
                          className={`grid grid-cols-3 gap-1 p-0.5 border rounded-lg ${subtlePanelClass}`}
                        >
                          {(
                            [
                              {size: 15, label: '小'},
                              {size: 18, label: '中'},
                              {size: 21, label: '大'},
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.size}
                              type="button"
                              onClick={() => setReaderFontSize(opt.size)}
                              className={`min-h-[28px] text-xs rounded-md transition-colors ${
                                readerFontSize === opt.size
                                  ? isDark
                                    ? 'bg-zinc-950 text-blue-300 font-semibold'
                                    : 'bg-white text-[#1E3A8A] font-semibold shadow-2xs'
                                  : ''
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Reading Theme Switcher */}
                    {activeMode !== 'notes-only' && (
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium opacity-70">
                          閱讀色調
                        </div>
                        <div
                          className={`grid grid-cols-3 gap-1 p-0.5 border rounded-lg ${subtlePanelClass}`}
                        >
                          <button
                            type="button"
                            onClick={() => setReadingTheme('paper')}
                            className={`min-h-[30px] px-2 text-xs rounded-md inline-flex items-center justify-center gap-1 transition-colors ${
                              readingTheme === 'paper'
                                ? isDark
                                  ? 'bg-zinc-950 text-blue-300 font-semibold'
                                  : 'bg-white text-[#1E3A8A] font-semibold shadow-2xs'
                                : ''
                            }`}
                          >
                            <Sun className="w-3.5 h-3.5" />
                            <span>紙本</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReadingTheme('sepia')}
                            className={`min-h-[30px] px-2 text-xs rounded-md inline-flex items-center justify-center gap-1 transition-colors ${
                              readingTheme === 'sepia'
                                ? 'bg-[#FBF5E6] text-[#7C2D12] font-semibold shadow-2xs'
                                : ''
                            }`}
                          >
                            <span className="w-2.5 h-2.5 rounded-full bg-[#E6D3A7] border border-amber-700/40 shrink-0" />
                            <span>護眼</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReadingTheme('dark')}
                            className={`min-h-[30px] px-2 text-xs rounded-md inline-flex items-center justify-center gap-1 transition-colors ${
                              readingTheme === 'dark'
                                ? 'bg-zinc-950 text-blue-300 font-semibold shadow-2xs'
                                : ''
                            }`}
                          >
                            <Moon className="w-3.5 h-3.5" />
                            <span>夜間</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <div
                      className={`pt-2 border-t grid grid-cols-2 gap-1.5 ${
                        isDark ? 'border-zinc-800' : 'border-stone-200'
                      }`}
                    >
                      {canSearchContent && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowToolsMenu(false);
                            setShowSearchDrawer((prev) => {
                              const next = !prev;
                              if (next) {
                                window.setTimeout(
                                  () => searchInputRef.current?.focus(),
                                  40,
                                );
                              }
                              return next;
                            });
                          }}
                          className={`min-h-[34px] px-2 rounded-lg border text-xs font-medium hover:bg-black/5 flex items-center gap-1.5 ${subtlePanelClass}`}
                        >
                          <Search className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">全文查詢</span>
                        </button>
                      )}

                      {canBookmark && (
                        <button
                          type="button"
                          onClick={() => {
                            toggleCurrentBookmark();
                            setShowToolsMenu(false);
                          }}
                          className={`min-h-[34px] px-2 rounded-lg border text-xs font-medium hover:bg-black/5 flex items-center gap-1.5 ${subtlePanelClass}`}
                        >
                          <Bookmark
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isCurrentBookmarked ? 'text-amber-600' : ''
                            }`}
                            fill={isCurrentBookmarked ? 'currentColor' : 'none'}
                          />
                          <span className="truncate">
                            {isCurrentBookmarked ? '移除書籤' : '加入書籤'}
                          </span>
                        </button>
                      )}

                      {Boolean(
                        effectiveResource?.content?.trim() ||
                          effectiveResource?.summary?.trim() ||
                          bookTocMeta.entries.length > 0,
                      ) &&
                        activeMode !== 'notes-only' && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowNotesDrawer((v) => !v);
                              setShowToolsMenu(false);
                            }}
                            className={`min-h-[34px] px-2 rounded-lg border text-xs font-medium hover:bg-black/5 flex items-center gap-1.5 ${subtlePanelClass}`}
                          >
                            <StickyNote className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {showNotesDrawer ? '關閉導讀' : '教學導讀'}
                            </span>
                          </button>
                        )}

                      {shareLinkUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            void handleCopyShareLink();
                            setShowToolsMenu(false);
                          }}
                          className={`min-h-[34px] px-2 rounded-lg border text-xs font-medium hover:bg-black/5 flex items-center gap-1.5 ${subtlePanelClass}`}
                        >
                          {copiedLink ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">
                            {copiedLink ? '已複製' : '複製連結'}
                          </span>
                        </button>
                      )}

                      {onOpenShareQr && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowToolsMenu(false);
                            onOpenShareQr(
                              source.rawUrl || hubShareUrl,
                              resource.title,
                            );
                          }}
                          className={`min-h-[34px] px-2 rounded-lg border text-xs font-medium hover:bg-black/5 flex items-center gap-1.5 ${subtlePanelClass}`}
                        >
                          <QrCode className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">QR Code</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          toggleFullscreen();
                          setShowToolsMenu(false);
                        }}
                        className={`min-h-[34px] px-2 rounded-lg border text-xs font-medium hover:bg-black/5 flex items-center gap-1.5 ${subtlePanelClass}`}
                      >
                        {isFullscreen ? (
                          <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate">
                          {isFullscreen ? '退出全螢幕' : '全螢幕閱讀'}
                        </span>
                      </button>

                      {effectiveDownloadUrl && (
                        <a
                          href={effectiveDownloadUrl}
                          target={
                            effectiveDownloadUrl.startsWith('blob:') ||
                            effectiveDownloadUrl.startsWith('data:')
                              ? undefined
                              : '_blank'
                          }
                          rel="noopener noreferrer"
                          download={
                            source.downloadExt
                              ? `${resource.title}.${source.downloadExt}`
                              : undefined
                          }
                          onClick={() => setShowToolsMenu(false)}
                          className={`lg:hidden min-h-[34px] px-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                            isDark
                              ? 'bg-blue-950/50 border-blue-800 text-blue-300 hover:bg-blue-950/70'
                              : 'bg-[#EEF2FF] border-[#C7D2FE] text-[#1E3A8A] hover:bg-[#E0E7FF]'
                          }`}
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {source.downloadExt === 'pdf'
                              ? '下載 PDF'
                              : '下載原檔'}
                          </span>
                        </a>
                      )}

                      {source.rawUrl && (
                        <a
                          href={source.rawUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setShowToolsMenu(false)}
                          className={`min-h-[34px] px-2 rounded-lg border text-xs font-medium hover:bg-black/5 flex items-center gap-1.5 ${subtlePanelClass}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">新分頁開啟</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Desktop close button */}
              <button
                type="button"
                onClick={handleClose}
                className={`hidden md:inline-flex min-h-[36px] min-w-[36px] p-1.5 rounded-lg items-center justify-center ${
                  isDark
                    ? 'text-stone-400 hover:text-white hover:bg-zinc-800'
                    : 'text-stone-500 hover:text-stone-900 hover:bg-stone-100'
                }`}
                aria-label="關閉電子書檢視器"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </header>
      )}

      {/* Main Reader Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Mobile Sidebar Backdrop */}
        {showSidebar && showTocButton && (
          <div
            aria-hidden="true"
            onClick={() => setShowSidebar(false)}
            className="absolute inset-0 z-20 bg-stone-950/35 md:hidden"
          />
        )}

        {/* Left Sidebar: Quick Chapter TOC / Thumbnails / Bookmarks */}
        {showSidebar && showTocButton && (
          <aside
            aria-label="電子書快速目錄導航"
            className={`absolute inset-y-0 left-0 z-30 w-[85vw] max-w-[330px] md:static md:w-72 lg:w-80 shrink-0 border-r flex flex-col overflow-hidden shadow-xl md:shadow-none ${chromeBgClass}`}
          >
            {/* Sidebar Tab Switcher */}
            <div
              className={`p-2 border-b flex items-center gap-1 shrink-0 ${
                isDark ? 'border-zinc-800' : 'border-stone-200'
              }`}
            >
              <button
                type="button"
                onClick={() => setSidebarTab('toc')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  sidebarTab === 'toc'
                    ? 'bg-[#1E3A8A] text-white'
                    : isDark
                      ? 'text-stone-300 hover:bg-zinc-800'
                      : 'text-stone-600 hover:bg-[#F7F4EE]'
                }`}
              >
                {activeMode === 'epub'
                  ? '章節'
                  : activeMode === 'markdown'
                    ? '大綱'
                    : hasStructuredToc
                      ? `快速目錄 (${bookTocMeta.entries.length})`
                      : '目錄'}
              </button>
              {activeMode === 'pdf' && (
                <button
                  type="button"
                  onClick={() => setSidebarTab('thumbs')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    sidebarTab === 'thumbs'
                      ? 'bg-[#1E3A8A] text-white'
                      : isDark
                        ? 'text-stone-300 hover:bg-zinc-800'
                        : 'text-stone-600 hover:bg-[#F7F4EE]'
                  }`}
                >
                  縮圖
                </button>
              )}
              {canBookmark && (
                <button
                  type="button"
                  onClick={() => setSidebarTab('bookmarks')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    sidebarTab === 'bookmarks'
                      ? 'bg-[#1E3A8A] text-white'
                      : isDark
                        ? 'text-stone-300 hover:bg-zinc-800'
                        : 'text-stone-600 hover:bg-[#F7F4EE]'
                  }`}
                >
                  書籤 ({bookmarks.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSidebar(false)}
                aria-label="收合側邊目錄"
                className="md:hidden min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-md opacity-70 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Chapter Filter & Grouping Controls for Structured / PDF TOC */}
            {sidebarTab === 'toc' &&
              (activeMode === 'pdf' ||
                activeMode === 'iframe' ||
                activeMode === 'notes-only') &&
              ((hasStructuredToc && bookTocMeta.entries.length > 5) ||
                hasRichChapterMetadata ||
                Boolean(
                  bookTocMeta.crossTopicStrands &&
                    bookTocMeta.crossTopicStrands.length > 0,
                ) ||
                (isTeacherAdmin &&
                  Boolean(onSaveResourceGuide) &&
                  !(
                    typeof window !== 'undefined' &&
                    window.location.hostname.endsWith('.github.io')
                  ) &&
                  activeMode === 'pdf' &&
                  Boolean(pdfDoc) &&
                  Boolean(resource))) && (
                <div
                  className={`p-2.5 border-b space-y-2 shrink-0 ${
                    isDark ? 'border-zinc-800' : 'border-stone-200'
                  }`}
                >
                  {hasStructuredToc && bookTocMeta.entries.length > 5 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50 pointer-events-none" />
                      <input
                        type="text"
                        value={tocFilterQuery}
                        onChange={(e) => setTocFilterQuery(e.target.value)}
                        placeholder="篩選章節、年級、主題或頁碼…"
                        aria-label="篩選快速目錄"
                        className={`w-full pl-8 pr-7 py-1.5 text-xs border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] ${
                          isDark
                            ? 'bg-zinc-800 border-zinc-700 text-white placeholder:text-stone-400'
                            : 'bg-[#FBF9F5] border-stone-300 text-stone-900 placeholder:text-stone-400'
                        }`}
                      />
                      {tocFilterQuery && (
                        <button
                          type="button"
                          onClick={() => setTocFilterQuery('')}
                          aria-label="清除目錄篩選"
                          className="absolute right-2 top-1/2 -translate-y-1/2 opacity-55 hover:opacity-100"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {isTeacherAdmin &&
                    Boolean(onSaveResourceGuide) &&
                    !(
                      typeof window !== 'undefined' &&
                      window.location.hostname.endsWith('.github.io')
                    ) &&
                    activeMode === 'pdf' &&
                    Boolean(pdfDoc) &&
                    Boolean(resource) && (
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          disabled={isGeneratingAiGuide}
                          onClick={() => {
                            if (!resource || !pdfDoc || !onSaveResourceGuide) return;
                            setIsGeneratingAiGuide(true);
                            setAiGuideError(null);
                            setAiGuideNotice(null);
                            setAiGuideProgress('準備辨識 PDF 各頁內容...');
                            void analyzePdfAndBuildResourceGuide({
                              resource,
                              pdfDoc,
                              onProgress: (msg) => setAiGuideProgress(msg),
                            })
                              .then(async (result) => {
                                const mergedTags =
                                  (resource.topicTags || '').trim() ||
                                  result.suggestedTags;
                                const updated: TeachingResource = {
                                  ...resource,
                                  summary: result.summary || resource.summary,
                                  content:
                                    result.contentMarkdown || resource.content,
                                  topicTags: mergedTags,
                                };
                                await onSaveResourceGuide(updated);
                                setGuideOverride({
                                  resourceId: updated.id,
                                  summary: updated.summary,
                                  content: updated.content || '',
                                  topicTags: updated.topicTags,
                                });
                                setSidebarTab('toc');
                                setAiGuideNotice(
                                  `已建立 ${result.pageEntries.length} 頁導讀目錄與摘要`,
                                );
                              })
                              .catch((err: unknown) => {
                                setAiGuideError(
                                  err instanceof Error
                                    ? err.message
                                    : 'AI 整理逐頁目錄失敗，請稍後再試。',
                                );
                              })
                              .finally(() => {
                                setIsGeneratingAiGuide(false);
                                setAiGuideProgress('');
                              });
                          }}
                          className={`w-full px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 ${
                            isDark
                              ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200 hover:bg-emerald-900/60'
                              : 'bg-[#0F766E]/8 border-[#0F766E]/35 text-[#0F766E] hover:bg-[#0F766E]/15'
                          }`}
                        >
                          {isGeneratingAiGuide ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">
                            {isGeneratingAiGuide
                              ? aiGuideProgress || 'AI 分析中...'
                              : hasStructuredToc &&
                                  bookTocMeta.sourceLabel === '導讀章節目錄'
                                ? 'AI 重新整理逐頁目錄與說明'
                                : 'AI 整理逐頁目錄與說明'}
                          </span>
                        </button>
                        {aiGuideError && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-300 leading-snug px-0.5">
                            {aiGuideError}
                          </p>
                        )}
                        {aiGuideNotice && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 leading-snug px-0.5">
                            {aiGuideNotice}
                          </p>
                        )}
                      </div>
                    )}

                  {hasRichChapterMetadata && (
                    <div
                      className={`grid grid-cols-3 gap-0.5 p-0.5 border rounded-lg ${subtlePanelClass}`}
                      role="group"
                      aria-label="目錄分群檢視方式"
                    >
                      {(
                        [
                          {id: 'order', label: '原書次序'},
                          {id: 'grade', label: '依年級'},
                          {id: 'category', label: '依篇別'},
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTocGroupMode(opt.id)}
                          className={`py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                            tocGroupMode === opt.id
                              ? isDark
                                ? 'bg-zinc-950 text-blue-300 font-semibold'
                                : 'bg-white text-[#1E3A8A] font-semibold shadow-2xs'
                              : isDark
                                ? 'text-stone-300 hover:text-white'
                                : 'text-stone-600 hover:text-stone-950'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {bookTocMeta.crossTopicStrands &&
                    bookTocMeta.crossTopicStrands.length > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] opacity-70 px-0.5">
                          <span>跨年級備課脈絡</span>
                          {activeStrandId && (
                            <button
                              type="button"
                              onClick={() => setActiveStrandId(null)}
                              className="text-[#1E3A8A] dark:text-blue-300 hover:underline font-medium"
                            >
                              顯示全部
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {bookTocMeta.crossTopicStrands.map((strand) => {
                            const selected = activeStrandId === strand.id;
                            return (
                              <button
                                key={strand.id}
                                type="button"
                                title={strand.description}
                                onClick={() =>
                                  setActiveStrandId((prev) =>
                                    prev === strand.id ? null : strand.id,
                                  )
                                }
                                className={`px-2 py-1 text-[11px] rounded-md border transition-colors whitespace-nowrap ${
                                  selected
                                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] font-semibold'
                                    : isDark
                                      ? 'bg-zinc-800 border-zinc-700 text-stone-200 hover:border-zinc-500'
                                      : 'bg-white border-stone-200 text-stone-700 hover:border-stone-400'
                                }`}
                              >
                                {strand.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                </div>
              )}

            {/* Sidebar Tab Body */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {/* Structured / PDF TOC (works across PDF, iframe Drive PDF, and notes-only) */}
              {sidebarTab === 'toc' &&
                (activeMode === 'pdf' ||
                  activeMode === 'iframe' ||
                  activeMode === 'notes-only') && (
                  <>
                    {hasStructuredToc ? (
                      filteredTocEntries.length > 0 ? (
                        <div className="space-y-3">
                          {groupedTocSections.map((section) => (
                            <div key={section.key} className="space-y-1">
                              {(tocGroupMode !== 'order' ||
                                groupedTocSections.length > 1) && (
                                <div
                                  className={`px-2 py-1.5 rounded-md border text-[11px] space-y-0.5 ${subtlePanelClass}`}
                                >
                                  <div className="flex items-center justify-between gap-2 font-semibold">
                                    <span>{section.label}</span>
                                    <span className="font-mono-tabular opacity-75">
                                      {section.entries.length} 篇
                                    </span>
                                  </div>
                                  {section.description && (
                                    <p className="text-[11px] opacity-75 leading-snug">
                                      {section.description}
                                    </p>
                                  )}
                                </div>
                              )}

                              {section.entries.map((entry) => {
                                const isActive =
                                  activeTocEntry?.id === entry.id;
                                const pageLabel = entry.pageNote
                                  ? `P.${entry.pageNote}`
                                  : `P.${entry.startPage}`;
                                const metaLine = [
                                  entry.grade && entry.grade !== '通用'
                                    ? entry.grade
                                    : null,
                                  entry.designer && entry.designer !== '—'
                                    ? entry.designer
                                    : null,
                                  entry.bookPageNote || null,
                                  tocGroupMode !== 'category' && entry.category
                                    ? entry.category
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ');

                                return (
                                  <button
                                    key={entry.id}
                                    type="button"
                                    onClick={() => handleSelectTocEntry(entry)}
                                    style={
                                      entry.level
                                        ? {
                                            paddingLeft: `${10 + entry.level * 12}px`,
                                          }
                                        : undefined
                                    }
                                    className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs leading-snug transition-colors space-y-1 ${
                                      isActive
                                        ? isDark
                                          ? 'bg-blue-500/20 border-blue-400/50 text-blue-200 font-semibold'
                                          : 'bg-[#1E3A8A]/10 border-[#1E3A8A]/35 text-[#1E3A8A] font-semibold'
                                        : isDark
                                          ? 'border-transparent text-stone-200 hover:bg-zinc-800'
                                          : 'border-transparent text-stone-800 hover:bg-[#F7F4EE]'
                                    }`}
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <span className="min-w-0 flex-1">
                                        {entry.order && (
                                          <span className="font-mono-tabular text-[11px] opacity-60 mr-1.5">
                                            <HighlightedText
                                              text={entry.order}
                                              query={tocFilterQuery}
                                            />
                                          </span>
                                        )}
                                        <span>
                                          <HighlightedText
                                            text={entry.title}
                                            query={tocFilterQuery}
                                          />
                                        </span>
                                      </span>
                                      <span
                                        className={`font-mono-tabular text-[11px] shrink-0 ${
                                          isActive
                                            ? 'opacity-95'
                                            : 'opacity-60'
                                        }`}
                                      >
                                        {pageLabel}
                                      </span>
                                    </div>
                                    {metaLine && (
                                      <div
                                        className={`text-[11px] font-normal truncate ${
                                          isDark
                                            ? 'text-stone-400'
                                            : 'text-stone-500'
                                        }`}
                                      >
                                        <HighlightedText
                                          text={metaLine}
                                          query={tocFilterQuery}
                                        />
                                      </div>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="py-6 px-3 text-center space-y-2">
                          <p
                            className={`text-xs ${
                              isDark ? 'text-stone-400' : 'text-stone-500'
                            }`}
                          >
                            找不到符合篩選條件的章節。
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setTocFilterQuery('');
                              setActiveStrandId(null);
                            }}
                            className="text-xs font-semibold text-[#1E3A8A] dark:text-blue-300 hover:underline"
                          >
                            清除篩選條件
                          </button>
                        </div>
                      )
                    ) : isAutoTocScanning ? (
                      <div className="py-8 px-3 text-center space-y-2.5">
                        <Loader2 className="w-5 h-5 animate-spin text-[#1E3A8A] mx-auto" />
                        <p
                          className={`text-xs leading-relaxed ${
                            isDark ? 'text-stone-400' : 'text-stone-500'
                          }`}
                        >
                          正在自動偵測各頁標題，建立可跳頁目錄...
                        </p>
                      </div>
                    ) : (
                      <div className="py-4 px-2 space-y-3">
                        <div className="px-1 text-center space-y-2">
                          <p
                            className={`text-xs leading-relaxed ${
                              isDark ? 'text-stone-400' : 'text-stone-500'
                            }`}
                          >
                            {isTeacherAdmin && onSaveResourceGuide && activeMode === 'pdf'
                              ? '此 PDF 尚未建立導讀章節目錄。點擊上方「AI 整理逐頁目錄與說明」即可自動辨識每頁簡報畫面（包含純圖檔），產生如專題講座範例般的資訊、摘要與跳頁目錄。'
                              : '此 PDF 為純圖檔或未內建文字書籤大綱，可直接點選下方頁碼快速跳轉，或切換至頁面縮圖瀏覽。'}
                          </p>
                          {activeMode === 'pdf' && (
                            <button
                              type="button"
                              onClick={() => setSidebarTab('thumbs')}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554]"
                            >
                              切換至頁面縮圖
                            </button>
                          )}
                        </div>
                        {activeMode === 'pdf' && numPages > 0 && (
                          <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-stone-200/70">
                            {Array.from(
                              {length: numPages},
                              (_, i) => i + 1,
                            ).map((pageNum) => {
                              const isCurrent =
                                pageNum === currentPage ||
                                (secondPage !== null && pageNum === secondPage);
                              return (
                                <button
                                  key={`quick-pg-${pageNum}`}
                                  type="button"
                                  onClick={() => {
                                    goToPage(pageNum);
                                    if (
                                      typeof window !== 'undefined' &&
                                      window.innerWidth < 1024
                                    ) {
                                      setShowSidebar(false);
                                    }
                                  }}
                                  className={`py-2 px-1 text-xs font-mono-tabular font-semibold rounded-lg border transition-colors ${
                                    isCurrent
                                      ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                      : isDark
                                        ? 'bg-stone-800/80 text-stone-200 border-stone-700 hover:border-blue-400'
                                        : 'bg-[#FBF9F5] text-stone-700 border-stone-200 hover:border-[#1E3A8A]/50 hover:text-[#1E3A8A]'
                                  }`}
                                >
                                  第 {pageNum} 頁
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

              {/* PDF: Page Thumbnails */}
              {activeMode === 'pdf' && sidebarTab === 'thumbs' && (
                <div className="space-y-2.5">
                  {Array.from({length: numPages}, (_, i) => i + 1).map(
                    (pageNum) => {
                      const isSelected =
                        pageNum === currentPage ||
                        (secondPage !== null && pageNum === secondPage);
                      const isMarked = bookmarks.includes(pageNum);
                      const thumb = thumbs[pageNum];
                      return (
                        <button
                          key={pageNum}
                          type="button"
                          onClick={() => goToPage(pageNum)}
                          className={`w-full text-left p-1.5 rounded-lg border transition-colors space-y-1.5 relative ${
                            isSelected
                              ? 'bg-[#1E3A8A]/10 border-[#1E3A8A]'
                              : isDark
                                ? 'bg-zinc-800/70 border-zinc-700 hover:border-zinc-500'
                                : 'bg-[#FBF9F5] border-stone-200 hover:border-stone-300'
                          }`}
                        >
                          {isMarked && (
                            <span
                              title="已加書籤"
                              className="absolute top-2.5 right-2.5 text-amber-600"
                            >
                              <Bookmark className="w-3.5 h-3.5" fill="currentColor" />
                            </span>
                          )}
                          <div className="aspect-[3/4] w-full rounded bg-stone-100 overflow-hidden flex items-center justify-center border border-stone-200/70">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={`第 ${pageNum} 頁縮圖`}
                                className="w-full h-full object-contain bg-white"
                              />
                            ) : (
                              <FileText className="w-5 h-5 text-stone-300" />
                            )}
                          </div>
                          <div
                            className={`text-xs font-mono-tabular text-center ${
                              isSelected
                                ? isDark
                                  ? 'text-blue-300 font-bold'
                                  : 'text-[#1E3A8A] font-bold'
                                : isDark
                                  ? 'text-stone-400'
                                  : 'text-stone-500'
                            }`}
                          >
                            第 {pageNum} 頁
                          </div>
                        </button>
                      );
                    },
                  )}
                </div>
              )}

              {/* EPUB: Chapters */}
              {activeMode === 'epub' && epubBook && sidebarTab === 'toc' && (
                <>
                  <div
                    className={`px-2 pb-2 mb-1 border-b ${
                      isDark ? 'border-zinc-800' : 'border-stone-100'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">
                      {epubBook.title}
                    </div>
                    {epubBook.creator && (
                      <div className="text-[11px] opacity-65 truncate mt-0.5">
                        {epubBook.creator}
                      </div>
                    )}
                  </div>
                  {epubBook.chapters.map((chap) => {
                    const isActive = chap.index === epubChapterIdx;
                    const isMarked = bookmarks.includes(chap.index + 1);
                    return (
                      <button
                        key={`${chap.id}-${chap.index}`}
                        type="button"
                        onClick={() => goToEpubChapter(chap.index)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg text-xs leading-snug flex items-start justify-between gap-2 transition-colors ${
                          isActive
                            ? isDark
                              ? 'bg-blue-500/20 text-blue-300 font-semibold'
                              : 'bg-[#1E3A8A]/12 text-[#1E3A8A] font-semibold'
                            : isDark
                              ? 'text-stone-200 hover:bg-zinc-800'
                              : 'text-stone-700 hover:bg-[#F7F4EE]'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="font-mono-tabular text-[11px] opacity-55 mr-1.5">
                            {String(chap.index + 1).padStart(2, '0')}
                          </span>
                          <span>{chap.title}</span>
                        </span>
                        {isMarked && (
                          <Bookmark
                            className="w-3 h-3 text-amber-600 shrink-0 mt-0.5"
                            fill="currentColor"
                          />
                        )}
                      </button>
                    );
                  })}
                </>
              )}

              {/* Markdown: Headings Outline */}
              {activeMode === 'markdown' && sidebarTab === 'toc' && (
                <>
                  {mdHeadings.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        const targetEl = document.getElementById(h.id);
                        targetEl?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        });
                      }}
                      className={`w-full text-left py-1.5 pr-2 rounded-md text-xs transition-colors line-clamp-2 ${
                        isDark
                          ? 'text-stone-200 hover:bg-zinc-800'
                          : 'text-stone-700 hover:bg-[#F7F4EE] hover:text-[#1E3A8A]'
                      } ${
                        h.level === 1
                          ? 'pl-2 font-semibold'
                          : h.level === 2
                            ? 'pl-4'
                            : 'pl-6 opacity-75'
                      }`}
                    >
                      {h.text}
                    </button>
                  ))}
                </>
              )}

              {/* Bookmarks List */}
              {canBookmark && sidebarTab === 'bookmarks' && (
                <>
                  {bookmarks.length === 0 ? (
                    <div className="py-8 px-3 text-center space-y-2">
                      <Bookmark className="w-6 h-6 mx-auto opacity-30" />
                      <p
                        className={`text-xs leading-relaxed ${
                          isDark ? 'text-stone-400' : 'text-stone-500'
                        }`}
                      >
                        尚未加入任何書籤。閱讀時點擊上方「書籤」圖示，即可儲存重點頁碼。
                      </p>
                    </div>
                  ) : (
                    bookmarks.map((unit) => {
                      const isCurrent = unit === currentUnitNumber;
                      const label =
                        activeMode === 'epub' && epubBook
                          ? epubBook.chapters[unit - 1]?.title || `第 ${unit} 章`
                          : `第 ${unit} 頁`;
                      return (
                        <div
                          key={unit}
                          className={`flex items-center justify-between gap-1 rounded-lg border px-2.5 py-2 ${
                            isCurrent
                              ? isDark
                                ? 'border-blue-400 bg-blue-500/15'
                                : 'border-[#1E3A8A] bg-[#1E3A8A]/10'
                              : isDark
                                ? 'border-zinc-700 bg-zinc-800/50'
                                : 'border-stone-200 bg-[#FBF9F5]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (activeMode === 'pdf') goToPage(unit);
                              else if (activeMode === 'epub')
                                goToEpubChapter(unit - 1);
                            }}
                            className="flex-1 text-left text-xs font-semibold truncate"
                          >
                            {activeMode === 'epub'
                              ? `第 ${unit} 章 · ${label}`
                              : label}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              persistBookmarks(
                                bookmarks.filter((b) => b !== unit),
                              )
                            }
                            aria-label={`移除書籤 ${label}`}
                            className="p-1 opacity-60 hover:opacity-100 rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </>
              )}
            </div>
          </aside>
        )}

        {/* Center Ebook Stage */}
        <main
          ref={stageRef}
          onTouchStart={handleStageTouchStart}
          onTouchEnd={handleStageTouchEnd}
          className={`flex-1 min-w-0 min-h-0 relative flex flex-col overflow-hidden transition-colors ${stageBgClass}`}
        >
          {/* Floating Exit Fullscreen Button when in Immersive Fullscreen Mode */}
          {isFullscreen && (
            <button
              type="button"
              onClick={exitFullscreen}
              className={`fixed top-3 right-3 z-[90] px-3 py-1.5 rounded-full border shadow-lg text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm transition-all ${
                isDark
                  ? 'bg-zinc-900/90 border-zinc-700 text-stone-100 hover:bg-zinc-800'
                  : 'bg-white/95 border-stone-300 text-stone-800 hover:bg-white'
              }`}
              title="退出全螢幕閱讀 (Esc)"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>退出全螢幕</span>
            </button>
          )}

          {/* Active Chapter Breadcrumb & Quick Prev/Next Chapter Strip (large screens only; hidden in fullscreen & landscape mobile) */}
          {!isFullscreen &&
            activeTocEntry &&
            (activeMode === 'pdf' || activeMode === 'iframe') && (
              <div
                className={`hidden lg:flex px-4 py-1 border-b items-center justify-between gap-2 text-xs shrink-0 ${chromeBgClass}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="truncate">
                    <span className="font-semibold">
                      {activeTocEntry.order ? `${activeTocEntry.order} · ` : ''}
                      {activeTocEntry.title}
                    </span>
                    {(() => {
                      const subMeta = [
                        activeTocEntry.grade && activeTocEntry.grade !== '通用'
                          ? activeTocEntry.grade
                          : null,
                        activeTocEntry.designer &&
                        activeTocEntry.designer !== '—'
                          ? activeTocEntry.designer
                          : null,
                        activeTocEntry.bookPageNote || null,
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return subMeta ? (
                        <span className="opacity-70 ml-1.5 hidden sm:inline">
                          （{subMeta}）
                        </span>
                      ) : null;
                    })()}
                  </span>
                  <span className="font-mono-tabular text-[11px] opacity-75 shrink-0">
                    P.{activeTocEntry.pageNote || activeTocEntry.startPage}
                  </span>
                </div>

                {bookTocMeta.entries.length > 1 && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={activeTocIndex <= 0}
                      onClick={() => {
                        if (activeTocIndex > 0) {
                          handleSelectTocEntry(
                            bookTocMeta.entries[activeTocIndex - 1],
                          );
                        }
                      }}
                      className={`px-2 py-0.5 rounded border text-[11px] disabled:opacity-35 whitespace-nowrap ${btnNeutralClass}`}
                    >
                      上一篇
                    </button>
                    <button
                      type="button"
                      disabled={
                        activeTocIndex === -1 ||
                        activeTocIndex >= bookTocMeta.entries.length - 1
                      }
                      onClick={() => {
                        if (
                          activeTocIndex >= 0 &&
                          activeTocIndex < bookTocMeta.entries.length - 1
                        ) {
                          handleSelectTocEntry(
                            bookTocMeta.entries[activeTocIndex + 1],
                          );
                        }
                      }}
                      className={`px-2 py-0.5 rounded border text-[11px] disabled:opacity-35 whitespace-nowrap ${btnNeutralClass}`}
                    >
                      下一篇
                    </button>
                  </div>
                )}
              </div>
            )}



          {/* Mode 1: PDF */}
          {activeMode === 'pdf' && (
            <div className="flex-1 min-h-0 relative flex flex-col overflow-hidden">
              {pdfDoc &&
                effectivePdfLayout !== 'flipbook' &&
                (zoomFactor > 1.02 ||
                  zoomFactor < 0.98 ||
                  livePinch !== null) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLivePinch(null);
                      setZoomFactor(1);
                    }}
                    className={`absolute top-2.5 right-3 z-30 px-2.5 py-1 rounded-full border shadow-md text-xs font-mono-tabular font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm transition-colors ${
                      isDark
                        ? 'bg-zinc-900/90 border-zinc-700 text-stone-100 hover:bg-zinc-800'
                        : 'bg-white/95 border-stone-300 text-stone-800 hover:bg-white'
                    }`}
                    title="點擊重設縮放為 100%"
                  >
                    <span>
                      {Math.round(
                        zoomFactor * (livePinch ? livePinch.scale : 1) * 100,
                      )}
                      %
                    </span>
                    <span className="opacity-65">· 還原</span>
                  </button>
                )}
              {pdfLoading ? (
                <div
                  className={`flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center ${
                    isDark ? 'text-stone-300' : 'text-stone-600'
                  }`}
                >
                  <Loader2 className="w-7 h-7 animate-spin text-[#1E3A8A]" />
                  <div className="space-y-1.5 max-w-xs w-full">
                    <div className="text-sm font-medium">
                      {pdfLoadProgress && pdfLoadProgress.total > 0
                        ? `正在載入電子書… ${Math.min(
                            100,
                            Math.round(
                              (pdfLoadProgress.loaded / pdfLoadProgress.total) *
                                100,
                            ),
                          )}%`
                        : pdfLoadProgress && pdfLoadProgress.loaded > 0
                          ? `正在下載電子書（${(
                              pdfLoadProgress.loaded /
                              (1024 * 1024)
                            ).toFixed(1)} MB）…`
                          : source.isGeneratedFromNotes
                            ? '正在排版並生成電子書書頁…'
                            : '正在連線並解析電子書書頁…'}
                    </div>
                    {pdfLoadProgress && pdfLoadProgress.total > 0 && (
                      <>
                        <div className="w-full h-1.5 rounded-full bg-stone-300/60 overflow-hidden">
                          <div
                            className="h-full bg-[#1E3A8A] transition-all duration-200"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round(
                                  (pdfLoadProgress.loaded /
                                    pdfLoadProgress.total) *
                                    100,
                                ),
                              )}%`,
                            }}
                          />
                        </div>
                        <div className="text-[11px] font-mono-tabular opacity-75">
                          {(pdfLoadProgress.loaded / (1024 * 1024)).toFixed(1)}{' '}
                          /{' '}
                          {(pdfLoadProgress.total / (1024 * 1024)).toFixed(1)}{' '}
                          MB
                        </div>
                      </>
                    )}
                    {queuedTargetPage !== null && (
                      <div className="text-xs font-medium text-[#1E3A8A] dark:text-blue-300 pt-1">
                        載入完成後將自動跳至第{' '}
                        <span className="font-mono-tabular font-bold">
                          {queuedTargetPage}
                        </span>{' '}
                        頁
                      </div>
                    )}
                  </div>
                </div>
              ) : pdfDoc && effectivePdfLayout === 'flipbook' ? (
                <PdfFlipBookStage
                  pdfDoc={pdfDoc}
                  numPages={numPages}
                  pageAspect={pdfPageAspect}
                  resource={resource}
                  initialPage={currentPage > 1 ? currentPage : initialPage}
                  stageSize={stageSize}
                  theme={readingTheme}
                  inlinePdfOverlays={activeInlinePdfOverlays}
                  handleRef={pdfFlipHandleRef}
                  onPageChange={(pdfPage, flipIdx, totalFlipPages) => {
                    setCurrentPage(pdfPage);
                    setFlipBookPosition({idx: flipIdx, total: totalFlipPages});
                  }}
                />
              ) : pdfDoc && effectivePdfLayout === 'scroll' ? (
                <div
                  ref={pdfZoomViewportRef}
                  data-custom-zoom-stage="true"
                  className="flex-1 overflow-auto touch-pan-x touch-pan-y overscroll-contain px-2 sm:px-4 py-3 sm:py-5"
                >
                  <div
                    ref={pdfZoomContentRef}
                    style={
                      livePinch
                        ? {
                            transform: `translate3d(${livePinch.panX}px, ${livePinch.panY}px, 0) scale(${livePinch.scale})`,
                            transformOrigin: `${livePinch.originX}px ${livePinch.originY}px`,
                            willChange: 'transform',
                          }
                        : undefined
                    }
                    className="w-max min-w-full flex flex-col items-center gap-4 sm:gap-5"
                  >
                    {Array.from({length: numPages}, (_, i) => i + 1).map(
                      (pageNum) => (
                        <div
                          key={pageNum}
                          id={`pdf-scroll-page-${pageNum}`}
                          onClick={() => setCurrentPage(pageNum)}
                          className="flex flex-col items-center gap-1.5 scroll-mt-4"
                        >
                          <PdfPageCanvas
                            pdfDoc={pdfDoc}
                            pageNumber={pageNum}
                            targetWidth={pageTargetWidth}
                            targetHeight={pageTargetHeight}
                            zoomFactor={zoomFactor}
                            theme={readingTheme}
                            lazyVisibleOnly
                            inlineOverlays={activeInlinePdfOverlays.filter(
                              (ov) => ov.pageNumber === pageNum,
                            )}
                          />
                          <span
                            className={`text-xs font-mono-tabular ${
                              isDark ? 'text-stone-400' : 'text-stone-500'
                            }`}
                          >
                            第 {pageNum} 頁 / 共 {numPages} 頁
                          </span>
                        </div>
                      ),
                    )}
                  </div>
                </div>
              ) : pdfDoc ? (
                <div
                  ref={pdfZoomViewportRef}
                  data-custom-zoom-stage="true"
                  className="flex-1 min-h-0 relative flex overflow-auto touch-pan-x touch-pan-y overscroll-contain p-2 sm:p-6"
                >
                  {/* Left Floating Page-Turn Edge Button */}
                  <button
                    type="button"
                    disabled={isPrevDisabled}
                    onClick={() => goToPage(currentPage - stepAmount)}
                    aria-label="上一頁"
                    title="翻至上一頁 (←)"
                    className={`hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full border items-center justify-center shadow-md transition-all disabled:opacity-25 disabled:pointer-events-none ${
                      isDark
                        ? 'bg-zinc-900/90 border-zinc-700 text-stone-100 hover:bg-zinc-800'
                        : 'bg-white/90 border-stone-200 text-stone-800 hover:bg-white hover:scale-105'
                    }`}
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>

                  {/* Book Spread / Single Page Leaf with 3D Flip Animation */}
                  <div
                    key={flipState.key}
                    ref={pdfZoomContentRef}
                    style={
                      livePinch
                        ? {
                            transform: `translate3d(${livePinch.panX}px, ${livePinch.panY}px, 0) scale(${livePinch.scale})`,
                            transformOrigin: `${livePinch.originX}px ${livePinch.originY}px`,
                            willChange: 'transform',
                          }
                        : undefined
                    }
                    className={`flex items-center justify-center m-auto min-h-min ${
                      isSpreadActive && secondPage !== null ? 'gap-0' : 'gap-4'
                    } ${flipAnimationClass}`}
                  >
                    <PdfPageCanvas
                      pdfDoc={pdfDoc}
                      pageNumber={currentPage}
                      targetWidth={pageTargetWidth}
                      targetHeight={pageTargetHeight}
                      zoomFactor={zoomFactor}
                      theme={readingTheme}
                      inlineOverlays={activeInlinePdfOverlays.filter(
                        (ov) => ov.pageNumber === currentPage,
                      )}
                      spineEdge={
                        isSpreadActive && secondPage !== null
                          ? 'left-page'
                          : 'none'
                      }
                    />
                    {secondPage !== null && (
                      <PdfPageCanvas
                        pdfDoc={pdfDoc}
                        pageNumber={secondPage}
                        targetWidth={pageTargetWidth}
                        targetHeight={pageTargetHeight}
                        zoomFactor={zoomFactor}
                        theme={readingTheme}
                        inlineOverlays={activeInlinePdfOverlays.filter(
                          (ov) => ov.pageNumber === secondPage,
                        )}
                        spineEdge="right-page"
                      />
                    )}
                  </div>

                  {/* Right Floating Page-Turn Edge Button */}
                  <button
                    type="button"
                    disabled={isNextDisabled}
                    onClick={() => goToPage(currentPage + stepAmount)}
                    aria-label="下一頁"
                    title="翻至下一頁 (→)"
                    className={`hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full border items-center justify-center shadow-md transition-all disabled:opacity-25 disabled:pointer-events-none ${
                      isDark
                        ? 'bg-zinc-900/90 border-zinc-700 text-stone-100 hover:bg-zinc-800'
                        : 'bg-white/90 border-stone-200 text-stone-800 hover:bg-white hover:scale-105'
                    }`}
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              ) : isPermissionLocked ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
                  <div className="max-w-md bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-4 shadow-sm">
                    <div className="w-12 h-12 rounded-xl bg-[#F7F4EE] border border-stone-200 flex items-center justify-center mx-auto text-stone-700">
                      <Lock className="w-6 h-6" />
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-xs font-mono-tabular font-semibold text-[var(--site-primary,#1E3A8A)]">
                        已鎖定 · 限登入教師觀看
                      </div>
                      <h3 className="font-editorial text-lg font-bold text-stone-950">
                        此雲端電子書／文件已鎖定
                      </h3>
                      <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                        此內容請先登入您的 Google 教師帳號後即可檢視完整內容。
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {onRequestSchoolSignIn && (
                        <button
                          type="button"
                          onClick={onRequestSchoolSignIn}
                          className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5"
                        >
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                          <span>請登入教師帳號解鎖</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIsPermissionLocked(false);
                          setPdfCorsFallback(true);
                        }}
                        className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70"
                      >
                        嘗試雲端預覽框
                      </button>
                    </div>
                  </div>
                </div>
              ) : pdfError ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
                  <div className="max-w-md bg-white border border-stone-200 rounded-2xl p-6 space-y-3 shadow-sm">
                    <div className="text-sm font-semibold text-stone-900">
                      {pdfError}
                    </div>
                    {onClose && (
                      <button
                        type="button"
                        onClick={onClose}
                        className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554]"
                      >
                        返回資源檢視
                      </button>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* Mode 2: EPUB */}
          {activeMode === 'epub' && (
            <div className="flex-1 min-h-0 relative flex flex-col">
              {epubLoading ? (
                <div
                  className={`flex-1 flex flex-col items-center justify-center gap-3 ${stageBgClass}`}
                >
                  <Loader2 className="w-7 h-7 animate-spin text-[#1E3A8A]" />
                  <span
                    className={`text-sm font-medium ${
                      isDark ? 'text-stone-300' : 'text-stone-600'
                    }`}
                  >
                    正在解析 EPUB 電子書章節…
                  </span>
                </div>
              ) : epubError ? (
                <div
                  className={`flex-1 flex flex-col items-center justify-center p-6 text-center ${stageBgClass}`}
                >
                  <div className="max-w-md bg-white border border-stone-200 rounded-2xl p-6 space-y-3 shadow-sm">
                    <BookOpen className="w-8 h-8 text-[#1E3A8A] mx-auto" />
                    <div className="font-editorial text-lg font-bold text-stone-950">
                      無法於站內直接開啟此 EPUB
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      {epubError}
                    </p>
                    {source.rawUrl && (
                      <a
                        href={source.rawUrl}
                        download={`${resource.title}.epub`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5"
                      >
                        <Download className="w-4 h-4" />
                        <span>下載 EPUB 原檔</span>
                      </a>
                    )}
                  </div>
                </div>
              ) : epubBook ? (
                <div
                  key={flipState.key}
                  className={`flex-1 min-h-0 relative ${flipAnimationClass}`}
                >
                  {epubChapterRendering && (
                    <div className="absolute inset-0 z-10 bg-black/10 flex items-center justify-center pointer-events-none">
                      <Loader2 className="w-6 h-6 animate-spin text-[#1E3A8A]" />
                    </div>
                  )}
                  <iframe
                    title={`${resource.title} - ${
                      epubBook.chapters[epubChapterIdx]?.title || 'EPUB'
                    }`}
                    sandbox=""
                    srcDoc={epubChapterSrcDoc}
                    className="w-full h-full border-0"
                  />
                  {epubBook.chapters.length > 1 && (
                    <>
                      <button
                        type="button"
                        disabled={isPrevDisabled}
                        onClick={() => goToEpubChapter(epubChapterIdx - 1)}
                        aria-label="上一章"
                        className={`hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full border items-center justify-center shadow-md transition-all disabled:opacity-25 disabled:pointer-events-none ${
                          isDark
                            ? 'bg-zinc-900/90 border-zinc-700 text-stone-100 hover:bg-zinc-800'
                            : 'bg-white/90 border-stone-200 text-stone-800 hover:bg-white'
                        }`}
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        disabled={isNextDisabled}
                        onClick={() => goToEpubChapter(epubChapterIdx + 1)}
                        aria-label="下一章"
                        className={`hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full border items-center justify-center shadow-md transition-all disabled:opacity-25 disabled:pointer-events-none ${
                          isDark
                            ? 'bg-zinc-900/90 border-zinc-700 text-stone-100 hover:bg-zinc-800'
                            : 'bg-white/90 border-stone-200 text-stone-800 hover:bg-white'
                        }`}
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {/* Mode 3: Markdown (.md) File */}
          {activeMode === 'markdown' && (
            <div className="flex-1 overflow-y-auto p-4 sm:p-8">
              {mdLoading ? (
                <div className="h-full flex flex-col items-center justify-center gap-3 text-stone-600">
                  <Loader2 className="w-7 h-7 animate-spin text-[#1E3A8A]" />
                  <span className="text-sm font-medium">
                    正在載入 Markdown 文件…
                  </span>
                </div>
              ) : mdError ? (
                <div className="h-full flex flex-col items-center justify-center p-4 text-center">
                  <div className="max-w-md bg-white border border-stone-200 rounded-2xl p-6 space-y-3 shadow-sm">
                    <FileText className="w-8 h-8 text-[#1E3A8A] mx-auto" />
                    <div className="font-editorial text-lg font-bold text-stone-950">
                      無法於站內直接載入此 Markdown 檔
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      {mdError}
                    </p>
                    {source.rawUrl && (
                      <a
                        href={source.rawUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>直接開啟或下載檔案</span>
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <article
                  className={`max-w-3xl mx-auto border rounded-2xl p-6 sm:p-10 shadow-sm ${
                    isDark
                      ? 'bg-[#18191D] border-zinc-800'
                      : readingTheme === 'sepia'
                        ? 'bg-[#FBF5E6] border-[#DFD2B5]'
                        : 'bg-white border-stone-200'
                  }`}
                >
                  <MarkdownBookView
                    content={mdText}
                    baseUrl={resolvedMdBaseUrl}
                    fontSizePx={readerFontSize}
                    theme={readingTheme}
                    highlightQuery={submittedSearchQuery}
                  />
                </article>
              )}
            </div>
          )}

          {/* Mode 4: HTML5 / Cloud Drive Embed / Theater Video Stage */}
          {activeMode === 'iframe' && (
            <div
              className={`flex-1 min-h-0 relative flex flex-col ${
                isVideoIframeMode ? 'bg-[#0B1120]' : 'bg-white'
              }`}
            >
              {iframeTargetPage !== null && !isVideoIframeMode && (
                <div className="px-3 py-1.5 bg-[#F7F4EE] border-b border-stone-200 text-[11px] text-stone-700 flex items-center justify-between gap-2 shrink-0">
                  <span>
                    已選取章節起始頁碼：第{' '}
                    <strong className="font-mono-tabular text-[#1E3A8A]">
                      {iframeTargetPage}
                    </strong>{' '}
                    頁（請於下方預覽框切換頁碼）
                  </span>
                </div>
              )}
              {isVideoIframeMode ? (
                (() => {
                  const isDriveTarget = /drive\.google\.com/i.test(
                    resolvedIframeSrc,
                  );
                  const baseAspect = detectedDriveVideo?.aspect || 16 / 9;
                  const stageAspect = isDriveTarget
                    ? Math.min(baseAspect, 1.56)
                    : baseAspect;
                  const padX = stageSize.width < 640 ? 16 : 48;
                  const padY = stageSize.width < 640 ? 24 : 48;
                  const availW = Math.min(
                    1024,
                    Math.max(240, stageSize.width - padX),
                  );
                  const availH = Math.max(180, stageSize.height - padY - 28);
                  const boxW = Math.min(
                    availW,
                    Math.round(availH * stageAspect),
                  );
                  const boxH = Math.round(boxW / stageAspect);

                  return (
                    <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-2 sm:p-6 gap-2.5 overflow-hidden">
                      <div
                        style={{width: `${boxW}px`, height: `${boxH}px`}}
                        className="relative rounded-xl overflow-hidden bg-black border border-white/10 shadow-2xl shrink-0"
                      >
                        {iframeLoading && !isDirectVideoSource && (
                          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3.5 py-1.5 rounded-full bg-white/95 border border-stone-200 shadow-md flex items-center gap-2 text-xs font-medium text-stone-700 pointer-events-none">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E3A8A]" />
                            <span>正在載入教學影片…</span>
                          </div>
                        )}
                        {isDirectVideoSource ? (
                          <video
                            key={`${source.rawUrl}-${iframeKey}`}
                            controls
                            playsInline
                            preload="metadata"
                            src={source.rawUrl}
                            onLoadedData={() => setIframeLoading(false)}
                            className="w-full h-full object-contain bg-black block"
                          />
                        ) : isDriveTarget ? (
                          <DriveVideoEmbedFrame
                            key={`${resolvedIframeSrc}-${iframeKey}`}
                            src={resolvedIframeSrc}
                            title={resource.title}
                            loading="eager"
                            onLoad={() => setIframeLoading(false)}
                            style={
                              readingTheme === 'dark'
                                ? {filter: 'brightness(0.92)'}
                                : readingTheme === 'sepia'
                                  ? {filter: 'sepia(0.12)'}
                                  : undefined
                            }
                            className="w-full h-full"
                          />
                        ) : (
                          <iframe
                            key={`${resolvedIframeSrc}-${iframeKey}`}
                            src={resolvedIframeSrc}
                            title={resource.title}
                            onLoad={() => setIframeLoading(false)}
                            allow="autoplay; fullscreen"
                            allowFullScreen
                            className="w-full h-full border-0 bg-black block"
                          />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-300/80 text-center px-3 leading-snug">
                        橫轉手機或點擊播放器右下角全螢幕圖示可放大觀看
                      </p>
                    </div>
                  );
                })()
              ) : (
                <div className="flex-1 min-h-0 relative overflow-auto flex flex-col">
                  {source.mode === 'pdf' &&
                    pdfCorsFallback &&
                    source.driveFileId && (
                      <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 text-[11px] sm:text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
                        <span>
                          目前以雲端預覽框開啟；登入 Google 帳號後即可切換為「電子書翻頁」與章節目錄模式。
                        </span>
                        {onRequestSchoolSignIn && (
                          <button
                            type="button"
                            onClick={() => {
                              onRequestSchoolSignIn();
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1E3A8A] rounded-md hover:bg-[#172554] inline-flex items-center gap-1 shrink-0"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>登入切換翻頁電子書</span>
                          </button>
                        )}
                      </div>
                    )}
                  <div className="flex-1 min-h-0 relative">
                  {iframeLoading && (
                    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3.5 py-1.5 rounded-full bg-white/95 border border-stone-200 shadow-md flex items-center gap-2 text-xs font-medium text-stone-700 pointer-events-none">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E3A8A]" />
                      <span>正在載入電子書預覽…</span>
                    </div>
                  )}
                  <iframe
                    key={`${resolvedIframeSrc}-${iframeKey}`}
                    src={resolvedIframeSrc}
                    title={resource.title}
                    onLoad={() => setIframeLoading(false)}
                    allow="autoplay; fullscreen"
                    allowFullScreen
                    style={
                      readingTheme === 'dark'
                        ? {filter: 'brightness(0.92)'}
                        : readingTheme === 'sepia'
                          ? {filter: 'sepia(0.12)'}
                          : undefined
                    }
                    className="w-full h-full border-0 bg-white block"
                  />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mode 5: Notes-only fallback */}
          {activeMode === 'notes-only' && (
            <div className="flex-1 overflow-y-auto p-4 sm:p-8">
              <div className="max-w-3xl mx-auto bg-white border border-stone-200 rounded-2xl p-6 sm:p-10 shadow-sm space-y-5">
                {activeTocEntry && (
                  <div
                    id="notes-selected-chapter-card"
                    className="p-4 rounded-xl bg-[#F7F4EE] border border-stone-200 space-y-1.5 scroll-mt-4"
                  >
                    <div className="text-xs font-medium text-stone-500 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {[
                          activeTocEntry.order
                            ? `篇章 ${activeTocEntry.order}`
                            : null,
                          activeTocEntry.category,
                          activeTocEntry.grade !== '通用'
                            ? activeTocEntry.grade
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      <span className="font-mono-tabular font-semibold text-[#1E3A8A]">
                        PDF 第 {activeTocEntry.pageNote || activeTocEntry.startPage} 頁
                        {activeTocEntry.bookPageNote
                          ? `（${activeTocEntry.bookPageNote}）`
                          : ''}
                      </span>
                    </div>
                    <div className="font-editorial text-lg font-bold text-stone-950">
                      {activeTocEntry.title}
                    </div>
                    <div className="text-xs text-stone-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      {activeTocEntry.designer &&
                        activeTocEntry.designer !== '—' && (
                          <span>設計者：{activeTocEntry.designer}</span>
                        )}
                      {activeTocEntry.resourceKind && (
                        <span>資源型態：{activeTocEntry.resourceKind}</span>
                      )}
                    </div>
                  </div>
                )}

                <div className="pb-4 border-b border-stone-200 space-y-2">
                  <div className="text-xs font-medium text-stone-500">
                    <span className="text-[#1E3A8A] font-semibold">
                      {formatResourceGradeBand(resource.gradeBand)}
                    </span>
                    <span className="mx-1.5">·</span>
                    <span>{resource.author}</span>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono-tabular">
                      {resource.publishedAt}
                    </span>
                  </div>
                  <h3 className="font-editorial text-2xl font-bold text-stone-950">
                    {resource.title}
                  </h3>
                  <p className="text-sm text-stone-600 leading-relaxed whitespace-pre-line">
                    {resource.summary}
                  </p>
                </div>

                {resource.content ? (
                  renderNotes ? (
                    renderNotes(resource.content)
                  ) : (
                    <div className="text-sm text-stone-700 whitespace-pre-wrap leading-relaxed">
                      {resource.content}
                    </div>
                  )
                ) : (
                  <div className="py-8 text-center text-sm text-stone-500 space-y-2">
                    <RefreshCw className="w-6 h-6 text-stone-300 mx-auto" />
                    <p>此電子書尚未設定檔案或網頁連結。</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bottom Scrubber & Quick Page-Jump Bar (PDF & EPUB multi-unit books; hidden in immersive fullscreen) */}
          {!isFullscreen && totalUnits > 1 && (
            <footer
              className={`border-t px-2.5 sm:px-5 py-1 md:py-1.5 shrink-0 ${chromeBgClass}`}
            >
              <div className="max-w-4xl mx-auto flex flex-wrap items-center gap-2 sm:gap-3">
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={isPrevDisabled}
                    onClick={() => {
                      if (activeMode === 'pdf') {
                        if (effectivePdfLayout === 'flipbook') {
                          pdfFlipHandleRef.current?.flipToCover();
                        } else {
                          goToPage(1);
                        }
                      } else {
                        goToEpubChapter(0);
                      }
                    }}
                    aria-label="跳至第一頁"
                    title="封面 / 第一章"
                    className="min-h-[34px] min-w-[34px] rounded-md hover:bg-black/5 disabled:opacity-30 inline-flex items-center justify-center"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={isPrevDisabled}
                    onClick={() => {
                      if (activeMode === 'pdf') {
                        if (effectivePdfLayout === 'flipbook') {
                          pdfFlipHandleRef.current?.flipPrev();
                        } else {
                          goToPage(currentPage - stepAmount);
                        }
                      } else {
                        goToEpubChapter(epubChapterIdx - 1);
                      }
                    }}
                    aria-label={activeMode === 'pdf' ? '上一頁' : '上一章'}
                    className="min-h-[34px] min-w-[34px] rounded-md hover:bg-black/5 disabled:opacity-30 inline-flex items-center justify-center"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>

                {/* Progress Range Slider */}
                <div className="flex-1 min-w-[120px] flex items-center gap-2.5">
                  <input
                    type="range"
                    min={1}
                    max={totalUnits}
                    value={currentUnitNumber}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (activeMode === 'pdf') goToPage(val);
                      else if (activeMode === 'epub') goToEpubChapter(val - 1);
                    }}
                    aria-label={
                      activeMode === 'pdf' ? '快速拖曳跳頁軸' : '快速切換章節軸'
                    }
                    className="w-full accent-[#1E3A8A] cursor-pointer h-1.5"
                  />
                  <span className="text-xs font-mono-tabular opacity-70 w-10 text-right shrink-0">
                    {progressPercent}%
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={isNextDisabled}
                    onClick={() => {
                      if (activeMode === 'pdf') {
                        if (effectivePdfLayout === 'flipbook') {
                          pdfFlipHandleRef.current?.flipNext();
                        } else {
                          goToPage(currentPage + stepAmount);
                        }
                      } else {
                        goToEpubChapter(epubChapterIdx + 1);
                      }
                    }}
                    aria-label={activeMode === 'pdf' ? '下一頁' : '下一章'}
                    className="min-h-[34px] min-w-[34px] rounded-md hover:bg-black/5 disabled:opacity-30 inline-flex items-center justify-center"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={isNextDisabled}
                    onClick={() => {
                      if (activeMode === 'pdf') {
                        if (effectivePdfLayout === 'flipbook') {
                          pdfFlipHandleRef.current?.flipToBackCover();
                        } else {
                          goToPage(numPages);
                        }
                      } else if (epubBook) {
                        goToEpubChapter(epubBook.chapters.length - 1);
                      }
                    }}
                    aria-label="跳至最後一頁"
                    title="封底 / 最末章"
                    className="min-h-[34px] min-w-[34px] rounded-md hover:bg-black/5 disabled:opacity-30 inline-flex items-center justify-center"
                  >
                    <ChevronsRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Quick Page / Chapter Jump Input */}
                {activeMode === 'pdf' ? (
                  <form
                    onSubmit={handlePageInputSubmit}
                    className="flex items-center gap-1.5 text-xs font-mono-tabular shrink-0"
                  >
                    <span className="opacity-70">跳至</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="輸入跳轉頁碼"
                      value={pageInput}
                      onChange={(e) => setPageInput(e.target.value)}
                      onBlur={handlePageInputSubmit}
                      className={`w-11 text-center py-1 border rounded text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#1E3A8A] ${
                        isDark
                          ? 'bg-zinc-800 border-zinc-700 text-white'
                          : 'bg-white border-stone-300 text-stone-950'
                      }`}
                    />
                    <span className="opacity-70">/ {numPages} 頁</span>
                  </form>
                ) : (
                  <span className="text-xs font-mono-tabular opacity-75 shrink-0">
                    第 {currentUnitNumber} / {totalUnits} 章
                  </span>
                )}
              </div>
            </footer>
          )}
        </main>

        {/* Right Drawer: Full-Text Search & Jump Results */}
        {showSearchDrawer && (
          <aside
            aria-label="電子書全文查詢"
            className={`w-80 sm:w-96 max-w-full shrink-0 border-l flex flex-col overflow-hidden ${chromeBgClass}`}
          >
            <div
              className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${
                isDark ? 'border-zinc-800' : 'border-stone-200'
              }`}
            >
              <span className="font-editorial text-sm font-bold">
                全文查詢與快速跳頁
              </span>
              <button
                type="button"
                onClick={() => setShowSearchDrawer(false)}
                className="p-1 opacity-70 hover:opacity-100 rounded-md"
                aria-label="關閉搜尋面板"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runBookSearch(searchQuery);
              }}
              className={`p-3 border-b space-y-2 shrink-0 ${
                isDark ? 'border-zinc-800' : 'border-stone-200'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="輸入數學概念、單元或關鍵字…"
                    className={`w-full pl-8 pr-7 py-2 text-xs border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] ${
                      isDark
                        ? 'bg-zinc-800 border-zinc-700 text-white placeholder:text-stone-400'
                        : 'bg-[#FBF9F5] border-stone-300 text-stone-900 placeholder:text-stone-400'
                    }`}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSubmittedSearchQuery('');
                        setSearchHits([]);
                        setActiveHitIdx(-1);
                      }}
                      aria-label="清除搜尋"
                      className="absolute right-2 top-1/2 -translate-y-1/2 opacity-50 hover:opacity-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={isSearching || !searchQuery.trim()}
                  className="min-h-[34px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:opacity-45 shrink-0"
                >
                  {isSearching ? '搜尋中' : '查詢'}
                </button>
              </div>

              {searchHits.length > 0 && (
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="font-mono-tabular opacity-75">
                    找到 {searchHits.length} 處符合結果
                    {activeHitIdx >= 0
                      ? `（第 ${activeHitIdx + 1} 筆）`
                      : ''}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const prevIdx =
                          activeHitIdx <= 0
                            ? searchHits.length - 1
                            : activeHitIdx - 1;
                        jumpToSearchHit(searchHits[prevIdx], prevIdx);
                      }}
                      className={`px-2 py-1 rounded border text-[11px] ${btnNeutralClass}`}
                    >
                      上一筆
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextIdx = (activeHitIdx + 1) % searchHits.length;
                        jumpToSearchHit(searchHits[nextIdx], nextIdx);
                      }}
                      className={`px-2 py-1 rounded border text-[11px] ${btnNeutralClass}`}
                    >
                      下一筆
                    </button>
                  </div>
                </div>
              )}
            </form>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {isSearching ? (
                <div className="py-10 flex flex-col items-center gap-2 text-xs opacity-75">
                  <Loader2 className="w-5 h-5 animate-spin text-[#1E3A8A]" />
                  <span>{searchProgress || '正在建立內文索引…'}</span>
                </div>
              ) : submittedSearchQuery && searchHits.length === 0 ? (
                <div className="py-8 px-3 text-center text-xs opacity-70 space-y-1.5">
                  <p>找不到符合「{submittedSearchQuery}」的內容。</p>
                  {activeMode === 'iframe' && (
                    <p className="text-[11px] opacity-80">
                      提示：Google 雲端硬碟預覽框請直接使用框內右上角搜尋或下載後查詢。
                    </p>
                  )}
                </div>
              ) : searchHits.length > 0 ? (
                searchHits.map((hit, idx) => {
                  const isActive = idx === activeHitIdx;
                  return (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => jumpToSearchHit(hit, idx)}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors space-y-1 ${
                        isActive
                          ? isDark
                            ? 'border-blue-400 bg-blue-500/15'
                            : 'border-[#1E3A8A] bg-[#1E3A8A]/10'
                          : isDark
                            ? 'border-zinc-700 bg-zinc-800/60 hover:border-zinc-500'
                            : 'border-stone-200 bg-[#FBF9F5] hover:border-stone-300'
                      }`}
                    >
                      <div
                        className={`text-xs font-semibold flex items-center justify-between gap-2 ${
                          isDark ? 'text-blue-300' : 'text-[#1E3A8A]'
                        }`}
                      >
                        <span className="truncate">{hit.label}</span>
                        <span className="text-[11px] font-normal opacity-75 shrink-0">
                          點此跳轉
                        </span>
                      </div>
                      <p
                        className={`text-xs leading-relaxed line-clamp-3 ${
                          isDark ? 'text-stone-300' : 'text-stone-600'
                        }`}
                      >
                        {renderHighlightedSegment(
                          hit.snippet,
                          submittedSearchQuery,
                        )}
                      </p>
                    </button>
                  );
                })
              ) : (
                <div className="py-8 px-3 text-center text-xs opacity-65 leading-relaxed space-y-1.5">
                  <p>輸入關鍵字後按 Enter 或點擊「查詢」。</p>
                  <p>支援 PDF 全書文字、EPUB 全章節、Markdown 文件與教學導讀查詢。</p>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Right Drawer: Optional Teaching Notes Side Panel */}
        {showNotesDrawer &&
          Boolean(
            effectiveResource?.content?.trim() ||
              effectiveResource?.summary?.trim() ||
              bookTocMeta.entries.length > 0,
          ) &&
          activeMode !== 'notes-only' && (
            <aside
              aria-label="電子書教學導讀"
              className={`w-80 sm:w-96 max-w-full shrink-0 border-l flex flex-col overflow-hidden ${chromeBgClass}`}
            >
              <div
                className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${
                  isDark ? 'border-zinc-800' : 'border-stone-200'
                }`}
              >
                <span className="font-editorial text-sm font-bold">
                  教學導讀與使用說明
                </span>
                <button
                  type="button"
                  onClick={() => setShowNotesDrawer(false)}
                  className="p-1 opacity-70 hover:opacity-100 rounded-md"
                  aria-label="收起教學導讀"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                {(() => {
                  const rawGuideResource = effectiveResource ?? resource;
                  const cleanGuideBody = stripGeneratedEbookTocSection(
                    rawGuideResource.content || '',
                  );
                  const tocTitles = bookTocMeta.entries
                    .map((e) => e.title.replace(/\*\*/g, '').trim())
                    .filter(
                      (t) =>
                        t &&
                        t !== '封面與內容提要' &&
                        t !== '電子書章節目錄',
                    );
                  const autoSummaryFallback =
                    tocTitles.length > 0
                      ? `收錄「${tocTitles.slice(0, 3).join('」、「')}」${
                          tocTitles.length > 3
                            ? `等 ${tocTitles.length} 個章節／頁面`
                            : ''
                        }${numPages > 0 ? `（全 ${numPages} 頁）` : ''}，可點選下方章節直接跳頁閱讀。`
                      : '';
                  const displaySummary =
                    (rawGuideResource.summary || '').trim() ||
                    autoSummaryFallback;

                  return (
                    <>
                      {displaySummary && (
                        <div
                          className={`p-3 border rounded-xl text-xs leading-relaxed whitespace-pre-line ${subtlePanelClass}`}
                        >
                          {displaySummary}
                        </div>
                      )}

                      {bookTocMeta.entries.length > 0 && (
                        <div
                          className={`rounded-xl border overflow-hidden ${
                            isDark
                              ? 'border-zinc-800 bg-zinc-900/50'
                              : 'border-stone-200 bg-white'
                          }`}
                        >
                          <div
                            className={`px-3 py-2 border-b text-[11px] font-semibold flex items-center justify-between gap-2 ${
                              isDark
                                ? 'border-zinc-800 bg-zinc-900 text-stone-200'
                                : 'border-stone-200 bg-[#FBF9F5] text-stone-700'
                            }`}
                          >
                            <span>{bookTocMeta.sourceLabel}</span>
                            <span className="font-mono-tabular opacity-70">
                              {bookTocMeta.entries.length} 項
                            </span>
                          </div>
                          <div className="divide-y divide-stone-200/60 dark:divide-zinc-800/80 max-h-64 overflow-y-auto">
                            {bookTocMeta.entries.map((entry) => {
                              const isActive = activeTocEntry?.id === entry.id;
                              const pageLabel = entry.pageNote
                                ? `P.${entry.pageNote}`
                                : entry.startPage > 0
                                  ? `P.${entry.startPage}`
                                  : '';
                              return (
                                <button
                                  key={`guide-toc-${entry.id}`}
                                  type="button"
                                  onClick={() => handleSelectTocEntry(entry)}
                                  className={`w-full px-3 py-2 text-left text-xs flex items-start justify-between gap-2 transition-colors ${
                                    isActive
                                      ? isDark
                                        ? 'bg-blue-500/20 text-blue-200 font-semibold'
                                        : 'bg-[#1E3A8A]/10 text-[#1E3A8A] font-semibold'
                                      : isDark
                                        ? 'text-stone-200 hover:bg-zinc-800'
                                        : 'text-stone-800 hover:bg-[#F7F4EE]'
                                  }`}
                                >
                                  <span className="min-w-0 flex-1 leading-snug">
                                    {entry.order && (
                                      <span className="font-mono-tabular opacity-60 mr-1.5">
                                        {entry.order}
                                      </span>
                                    )}
                                    {entry.title}
                                  </span>
                                  {pageLabel && (
                                    <span className="font-mono-tabular text-[11px] opacity-65 shrink-0">
                                      {pageLabel}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {cleanGuideBody &&
                        (bookTocMeta.entries.length > 0 ? (
                          <details
                            className={`rounded-xl border overflow-hidden ${
                              isDark
                                ? 'border-zinc-800 bg-zinc-900/40'
                                : 'border-stone-200 bg-white'
                            }`}
                          >
                            <summary
                              className={`px-3 py-2 text-[11px] font-semibold cursor-pointer select-none ${
                                isDark
                                  ? 'bg-zinc-900 text-stone-300 hover:bg-zinc-800'
                                  : 'bg-[#FBF9F5] text-stone-700 hover:bg-stone-100'
                              }`}
                            >
                              展開詳細導讀與原始筆記
                            </summary>
                            <div
                              className={`p-3 border-t ${
                                isDark ? 'border-zinc-800' : 'border-stone-200'
                              }`}
                            >
                              {renderNotes ? (
                                renderNotes(cleanGuideBody)
                              ) : (
                                <MarkdownBookView
                                  content={cleanGuideBody}
                                  fontSizePx={14}
                                  theme={readingTheme}
                                />
                              )}
                            </div>
                          </details>
                        ) : renderNotes ? (
                          renderNotes(cleanGuideBody)
                        ) : (
                          <MarkdownBookView
                            content={cleanGuideBody}
                            fontSizePx={14}
                            theme={readingTheme}
                          />
                        ))}
                    </>
                  );
                })()}
              </div>
            </aside>
          )}
      </div>
    </div>
  );
};
