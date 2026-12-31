import React, {useEffect, useMemo, useRef, useState} from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Film,
  Loader2,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {extractGoogleDriveFileId} from '../utils/postFormatting';
import {getAccessToken} from '../services/googleAuth';
import {
  extractVimeoVideoId,
  extractYouTubeVideoId,
  isDirectVideoFileUrl,
} from '../utils/slideMedia';
import {
  InThreadPdfWorkerHandle,
  loadPdfDocumentWithFallback,
} from '../utils/pdfWorkerFallback';
import {DriveVideoEmbedFrame} from './DriveVideoEmbedFrame';

export function isSafeInlineDocumentUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('./') || trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isLikelyInlineImageUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  return (
    /\.(png|jpe?g|webp|gif|svg|bmp|avif)(?:[?#].*)?$/i.test(trimmed) ||
    /lh3\.googleusercontent\.com\/(?:u\/\d+\/)?d\//i.test(trimmed) ||
    /drive\.google\.com\/thumbnail\?/i.test(trimmed)
  );
}

export function isLikelyInlineInteractiveUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || !isSafeInlineDocumentUrl(trimmed)) return false;
  return (
    /^https?:\/\/(?:www\.)?scratch\.mit\.edu\/projects\/\d+/i.test(trimmed) ||
    /^https?:\/\/(?:www\.)?turbowarp\.org\/\d+/i.test(trimmed) ||
    /^https?:\/\/(?:www\.)?geogebra\.org\/(?:m|classic|graphing|geometry)\//i.test(
      trimmed,
    )
  );
}

export function isLikelyInlinePdfOrDocUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || !isSafeInlineDocumentUrl(trimmed)) return false;
  if (isLikelyInlineImageUrl(trimmed)) return false;
  return (
    /\.pdf(?:[?#].*)?$/i.test(trimmed) ||
    /drive\.google\.com\/(?:file\/d\/|open\?|uc\?)/i.test(trimmed) ||
    /drive\.usercontent\.google\.com\//i.test(trimmed) ||
    /docs\.google\.com\/(?:document|presentation|spreadsheets|forms)\//i.test(
      trimmed,
    ) ||
    isLikelyInlineInteractiveUrl(trimmed)
  );
}

export function isLikelyInlineVideoUrl(
  rawUrl?: string,
  title = '',
): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || !isSafeInlineDocumentUrl(trimmed)) return false;
  if (
    extractYouTubeVideoId(trimmed) ||
    extractVimeoVideoId(trimmed) ||
    isDirectVideoFileUrl(trimmed)
  ) {
    return true;
  }
  if (
    /drive\.google\.com/i.test(trimmed) &&
    /影片|動畫|短片|視頻|實錄|錄影|影音|示範片|片段|video|mp4|mov|webm|clip|movie|animation/i.test(
      title,
    )
  ) {
    return true;
  }
  return false;
}

export interface ResolvedInlinePdfTarget {
  mode: 'pdf-canvas' | 'iframe' | 'video-iframe' | 'video-tag';
  iframeUrl: string;
  sourceUrl: string;
  badge: string;
}

export function resolveInlinePdfTarget(
  rawUrl: string,
  title = '',
): ResolvedInlinePdfTarget | null {
  const trimmed = rawUrl.trim();
  if (!isSafeInlineDocumentUrl(trimmed)) return null;

  try {
    const ytId = extractYouTubeVideoId(trimmed);
    if (ytId) {
      return {
        mode: 'video-iframe',
        iframeUrl: `https://www.youtube-nocookie.com/embed/${ytId}?rel=0`,
        sourceUrl: trimmed,
        badge: '內嵌 YouTube 影片',
      };
    }

    const vimeoId = extractVimeoVideoId(trimmed);
    if (vimeoId) {
      return {
        mode: 'video-iframe',
        iframeUrl: `https://player.vimeo.com/video/${vimeoId}`,
        sourceUrl: trimmed,
        badge: '內嵌 Vimeo 影片',
      };
    }

    if (isDirectVideoFileUrl(trimmed)) {
      return {
        mode: 'video-tag',
        iframeUrl: trimmed,
        sourceUrl: trimmed,
        badge: '內嵌教學影片',
      };
    }

    const base =
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    const parsed = new URL(trimmed, base);

    if (parsed.hostname.includes('drive.google.com')) {
      const folderMatch = parsed.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
      if (folderMatch?.[1]) {
        return {
          mode: 'iframe',
          iframeUrl: `https://drive.google.com/embeddedfolderview?id=${folderMatch[1]}#list`,
          sourceUrl: trimmed,
          badge: 'Google Drive 資料夾',
        };
      }
      const fileId = extractGoogleDriveFileId(trimmed);
      if (fileId) {
        if (isLikelyInlineVideoUrl(trimmed, title)) {
          return {
            mode: 'video-iframe',
            iframeUrl: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`,
            sourceUrl: trimmed,
            badge: '內嵌教學影片／動畫',
          };
        }
        return {
          mode: 'pdf-canvas',
          iframeUrl: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`,
          sourceUrl: trimmed,
          badge: '內嵌 PDF／雲端文件',
        };
      }
    }

    if (parsed.hostname.includes('scratch.mit.edu')) {
      const scratchMatch = parsed.pathname.match(/\/projects\/(\d+)/i);
      if (scratchMatch?.[1]) {
        return {
          mode: 'iframe',
          iframeUrl: `https://scratch.mit.edu/projects/${scratchMatch[1]}/embed`,
          sourceUrl: trimmed,
          badge: '內嵌 Scratch 互動作品',
        };
      }
    }

    if (parsed.hostname.includes('turbowarp.org')) {
      const twMatch = parsed.pathname.match(/\/(\d+)/);
      if (twMatch?.[1]) {
        return {
          mode: 'iframe',
          iframeUrl: `https://turbowarp.org/${twMatch[1]}/embed`,
          sourceUrl: trimmed,
          badge: '內嵌 TurboWarp 互動作品',
        };
      }
    }

    if (parsed.hostname.includes('geogebra.org')) {
      const mMatch = parsed.pathname.match(/\/m\/([a-zA-Z0-9_-]+)/i);
      return {
        mode: 'iframe',
        iframeUrl: mMatch?.[1]
          ? `https://www.geogebra.org/material/iframe/id/${mMatch[1]}`
          : trimmed,
        sourceUrl: trimmed,
        badge: '內嵌 GeoGebra 動態幾何',
      };
    }

    if (parsed.hostname.includes('docs.google.com')) {
      if (parsed.pathname.includes('/forms/')) {
        const formUrl = trimmed.includes('embedded=true')
          ? trimmed
          : trimmed.includes('?')
            ? `${trimmed}&embedded=true`
            : `${trimmed}?embedded=true`;
        return {
          mode: 'iframe',
          iframeUrl: formUrl,
          sourceUrl: trimmed,
          badge: '內嵌 Google 表單',
        };
      }
      const docMatch = parsed.pathname.match(
        /\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i,
      );
      if (docMatch?.[1] && docMatch?.[2]) {
        return {
          mode: 'iframe',
          iframeUrl: `https://docs.google.com/${docMatch[1]}/d/${docMatch[2]}/preview`,
          sourceUrl: trimmed,
          badge: '內嵌 Google 文件',
        };
      }
    }

    const sameOriginOrExternal =
      typeof window !== 'undefined' && parsed.origin === window.location.origin
        ? `${parsed.pathname}${parsed.search}${parsed.hash}`
        : trimmed;

    if (
      /\.pdf$/i.test(parsed.pathname) ||
      /drive\.usercontent\.google\.com\//i.test(trimmed)
    ) {
      return {
        mode: 'pdf-canvas',
        iframeUrl: `${sameOriginOrExternal}${sameOriginOrExternal.includes('#') ? '' : '#view=FitH'}`,
        sourceUrl: sameOriginOrExternal,
        badge: '內嵌 PDF 文件',
      };
    }

    return {
      mode: 'iframe',
      iframeUrl: sameOriginOrExternal,
      sourceUrl: sameOriginOrExternal,
      badge: '內嵌文件預覽',
    };
  } catch {
    return null;
  }
}

export function extractInlinePdfLinksFromLine(
  line: string,
): Array<{url: string; title: string}> {
  const results: Array<{url: string; title: string}> = [];
  const seen = new Set<string>();

  const mdLinkRegex = /(?<!!)\[([^\]]+)\]\(([^)\n]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = mdLinkRegex.exec(line)) !== null) {
    const title = match[1].trim();
    const url = match[2].trim();
    if (isLikelyInlinePdfOrDocUrl(url) && !seen.has(url)) {
      seen.add(url);
      results.push({url, title: title || '內嵌 PDF 文件'});
    }
  }

  const strippedMdLinks = line.replace(mdLinkRegex, ' ');
  const bareUrlRegex = /https?:\/\/[^\s)<>"]+/gi;
  while ((match = bareUrlRegex.exec(strippedMdLinks)) !== null) {
    const url = match[0].trim();
    if (isLikelyInlinePdfOrDocUrl(url) && !seen.has(url)) {
      seen.add(url);
      const resolved = resolveInlinePdfTarget(url);
      results.push({
        url,
        title: resolved?.badge || '內嵌 PDF／雲端文件',
      });
    }
  }

  return results;
}

interface InlinePdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  containerWidth: number;
  zoomScale: number;
}

const InlinePdfPageCanvas: React.FC<InlinePdfPageCanvasProps> = ({
  pdfDoc,
  pageNumber,
  containerWidth,
  zoomScale,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(pageNumber <= 2);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    if (visible) return;
    const el = wrapperRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      {rootMargin: '400px 0px'},
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let renderTask: ReturnType<pdfjsLib.PDFPageProxy['render']> | null = null;
    setRendering(true);

    void (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const baseViewport = page.getViewport({scale: 1});
        const targetCssWidth = Math.max(
          220,
          Math.round((containerWidth - 24) * zoomScale),
        );
        const cssScale = targetCssWidth / Math.max(1, baseViewport.width);
        const dpr = Math.min(2.2, window.devicePixelRatio || 1.5);
        const renderViewport = page.getViewport({scale: cssScale * dpr});
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        canvas.width = Math.max(1, Math.floor(renderViewport.width));
        canvas.height = Math.max(1, Math.floor(renderViewport.height));
        canvas.style.width = `${Math.max(1, Math.round(baseViewport.width * cssScale))}px`;
        canvas.style.height = `${Math.max(1, Math.round(baseViewport.height * cssScale))}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        renderTask = page.render({
          canvasContext: ctx,
          viewport: renderViewport,
          canvas,
        });
        await renderTask.promise;
        if (!cancelled) {
          setRendering(false);
        }
      } catch {
        if (!cancelled) {
          setRendering(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore cancel
      }
    };
  }, [pdfDoc, pageNumber, containerWidth, zoomScale, visible]);

  return (
    <div
      ref={wrapperRef}
      className="relative flex flex-col items-center py-2 first:pt-1"
    >
      <div className="relative bg-white shadow-sm border border-stone-200 rounded-md overflow-hidden min-h-[180px] flex items-center justify-center">
        <canvas ref={canvasRef} className="block max-w-full h-auto" />
        {rendering && (
          <div className="absolute inset-0 flex items-center justify-center bg-stone-50/80 text-[11px] text-stone-500 gap-1.5">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E3A8A]" />
            <span>第 {pageNumber} 頁載入中...</span>
          </div>
        )}
      </div>
      <div className="mt-1 text-[10px] font-mono-tabular text-stone-400">
        第 {pageNumber} 頁
      </div>
    </div>
  );
};

export interface InlinePdfEmbedProps {
  url: string;
  title?: string;
  isDark?: boolean;
  defaultCollapsed?: boolean;
  frameHeightClass?: string;
  onOpenReader?: (url: string, title: string) => void;
}

const MAX_INLINE_PDF_BYTES = 25 * 1024 * 1024;
const INITIAL_FULL_PAGES_LIMIT = 12;

async function fetchPdfBytesForInline(
  url: string,
  headers?: Record<string, string>,
): Promise<Uint8Array | null> {
  if (typeof window === 'undefined') return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {headers, signal: controller.signal});
    if (!res.ok) return null;
    const lenHeader = Number(res.headers.get('content-length') || 0);
    if (lenHeader > MAX_INLINE_PDF_BYTES) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_INLINE_PDF_BYTES) {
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

export const InlinePdfEmbed: React.FC<InlinePdfEmbedProps> = ({
  url,
  title,
  isDark = false,
  defaultCollapsed = false,
  frameHeightClass,
  onOpenReader,
}) => {
  const target = useMemo(() => resolveInlinePdfTarget(url, title), [url, title]);
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [showAllPages, setShowAllPages] = useState(false);
  const [canvasLoading, setCanvasLoading] = useState(false);
  const [canvasFailed, setCanvasFailed] = useState(false);
  const [detectedVideoAspect, setDetectedVideoAspect] = useState<number | null>(
    null,
  );
  const [zoomScale, setZoomScale] = useState(1);
  const [containerWidth, setContainerWidth] = useState(640);
  const scrollBoxRef = useRef<HTMLDivElement | null>(null);

  const isVideoTarget =
    target?.mode === 'video-iframe' ||
    target?.mode === 'video-tag' ||
    detectedVideoAspect !== null;
  const displayBadge =
    detectedVideoAspect !== null
      ? '內嵌教學影片／動畫'
      : target?.badge || '內嵌 PDF 文件';
  const displayTitle = (title || '').trim() || displayBadge;
  const isPresentationEmbed = /docs\.google\.com\/presentation\//i.test(url);
  const isScratchEmbed =
    /(?:scratch\.mit\.edu\/projects\/\d+|turbowarp\.org\/\d+)/i.test(url);
  const isGeogebraEmbed = /geogebra\.org\//i.test(url);

  useEffect(() => {
    const el = scrollBoxRef.current;
    if (!el || collapsed) return;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) setContainerWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [collapsed]);

  useEffect(() => {
    if (collapsed || !target) {
      setPdfDoc(null);
      setNumPages(0);
      setShowAllPages(false);
      setCanvasLoading(false);
      setCanvasFailed(false);
      setDetectedVideoAspect(null);
      return;
    }

    if (target.mode === 'video-iframe' || target.mode === 'video-tag') {
      setPdfDoc(null);
      setNumPages(0);
      setCanvasLoading(false);
      setCanvasFailed(false);
      setDetectedVideoAspect(null);
      return;
    }

    if (target.mode !== 'pdf-canvas') {
      setPdfDoc(null);
      setNumPages(0);
      setShowAllPages(false);
      setCanvasLoading(false);
      setCanvasFailed(false);
      setDetectedVideoAspect(null);
      return;
    }

    let cancelled = false;
    let activeTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let fallbackWorkerHandle: InThreadPdfWorkerHandle | null = null;
    let loadedDoc: pdfjsLib.PDFDocumentProxy | null = null;

    setCanvasLoading(true);
    setCanvasFailed(false);
    setPdfDoc(null);
    setNumPages(0);
    setShowAllPages(false);
    setDetectedVideoAspect(null);

    void (async () => {
      try {
        const driveId = extractGoogleDriveFileId(target.sourceUrl);
        let directBytes: Uint8Array | null = null;

        if (driveId) {
          const isGitHubPages =
            typeof window !== 'undefined' &&
            window.location.hostname.endsWith('.github.io');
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
                  setDetectedVideoAspect(aspect);
                  setCanvasLoading(false);
                  setCanvasFailed(true);
                  return;
                }
              }
            } catch {
              // ignore metadata probe failure and continue
            }

            if (!cancelled) {
              directBytes = await fetchPdfBytesForInline(
                `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?alt=media`,
                {Authorization: `Bearer ${token}`},
              );
            }
          }
          if (!directBytes && !isGitHubPages && !cancelled) {
            directBytes = await fetchPdfBytesForInline(
              `/api/drive-pdf/${encodeURIComponent(driveId)}`,
            );
          }
          if (!directBytes) {
            if (!cancelled) {
              setCanvasLoading(false);
              setCanvasFailed(true);
            }
            return;
          }
        }

        const result = await loadPdfDocumentWithFallback({
          buildSourceParams: () =>
            directBytes
              ? {data: directBytes.slice()}
              : {
                  url: target.sourceUrl,
                  withCredentials: false,
                },
          isCancelled: () => cancelled,
          onTaskChange: (task) => {
            activeTask = task;
          },
          onFallbackWorkerChange: (handle) => {
            fallbackWorkerHandle = handle;
          },
        });
        if (cancelled) {
          void result.doc?.cleanup().catch(() => {});
          result.fallbackWorker?.destroy();
          return;
        }
        if (result.doc) {
          loadedDoc = result.doc;
          setPdfDoc(result.doc);
          setNumPages(result.doc.numPages);
          setCanvasLoading(false);
        } else {
          setCanvasLoading(false);
          setCanvasFailed(true);
        }
      } catch {
        if (!cancelled) {
          setCanvasLoading(false);
          setCanvasFailed(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (activeTask) {
        void activeTask.destroy().catch(() => {});
      }
      if (loadedDoc) {
        void loadedDoc.cleanup().catch(() => {});
      }
      fallbackWorkerHandle?.destroy();
    };
  }, [collapsed, target]);

  if (!target) return null;

  const useIframeFallback =
    target.mode === 'iframe' ||
    target.mode === 'video-iframe' ||
    target.mode === 'video-tag' ||
    canvasFailed;
  const visiblePageCount =
    showAllPages || numPages <= INITIAL_FULL_PAGES_LIMIT
      ? numPages
      : INITIAL_FULL_PAGES_LIMIT;

  const isDriveVideoEmbed =
    isVideoTarget &&
    target.mode === 'video-iframe' &&
    /drive\.google\.com/i.test(target.iframeUrl);

  return (
    <div
      className={`my-4 rounded-xl border overflow-hidden shadow-2xs ${
        isDark
          ? 'border-zinc-700 bg-zinc-900'
          : 'border-stone-200 bg-[#FBF9F5]'
      }`}
    >
      {/* Compact Header Toolbar */}
      <div
        className={`px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 ${
          isDark
            ? 'border-zinc-700 bg-zinc-800/80 text-stone-100'
            : 'border-stone-200 bg-[#F7F4EE] text-stone-900'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              isVideoTarget
                ? 'bg-amber-600/15 text-amber-700'
                : 'bg-[#1E3A8A]/10 text-[#1E3A8A]'
            }`}
          >
            {isVideoTarget ? (
              <Film className="w-3.5 h-3.5" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
          </span>
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">{displayTitle}</div>
            <div
              className={`text-[10px] font-mono-tabular ${
                isDark ? 'text-stone-400' : 'text-stone-500'
              }`}
            >
              {numPages > 0 ? `${displayBadge} · 共 ${numPages} 頁` : displayBadge}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!collapsed && !useIframeFallback && numPages > 0 && (
            <div className="hidden sm:inline-flex items-center bg-white border border-stone-200 rounded-lg p-0.5 text-stone-700">
              <button
                type="button"
                onClick={() =>
                  setZoomScale((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))
                }
                aria-label="縮小"
                className="p-1 hover:bg-stone-100 rounded"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[10px] font-mono-tabular">
                {Math.round(zoomScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setZoomScale((z) => Math.min(2, Number((z + 0.15).toFixed(2))))
                }
                aria-label="放大"
                className="p-1 hover:bg-stone-100 rounded"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {onOpenReader && (
            <button
              type="button"
              onClick={() => onOpenReader(url, displayTitle)}
              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              title="全螢幕放大閱讀"
            >
              <Maximize2 className="w-3 h-3" />
              <span>放大</span>
            </button>
          )}

          {!isScratchEmbed && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={`px-2 py-1 text-[11px] font-medium rounded-lg border inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                isDark
                  ? 'border-zinc-600 bg-zinc-800 text-stone-200 hover:bg-zinc-700'
                  : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
              }`}
              title="於新分頁開啟原始檔案"
            >
              <span>另開</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className={`p-1 rounded-lg border transition-colors ${
              isDark
                ? 'border-zinc-600 bg-zinc-800 text-stone-300 hover:bg-zinc-700'
                : 'border-stone-300 bg-white text-stone-600 hover:bg-stone-100'
            }`}
            aria-label={collapsed ? '展開內嵌內容' : '收合內嵌內容'}
            title={collapsed ? '展開內嵌內容' : '收合內嵌內容'}
          >
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Inline Media / PDF Body */}
      {!collapsed && (
        <div
          ref={scrollBoxRef}
          style={{
            WebkitOverflowScrolling: 'touch',
            ...(isVideoTarget && !frameHeightClass
              ? {
                  aspectRatio: String(
                    isDriveVideoEmbed
                      ? Math.min(detectedVideoAspect || 16 / 9, 1.55)
                      : detectedVideoAspect || 16 / 9,
                  ),
                }
              : undefined),
          }}
          className={`w-full relative ${
            isVideoTarget
              ? `${
                  frameHeightClass ||
                  (isDriveVideoEmbed
                    ? 'min-h-[265px] sm:min-h-[380px]'
                    : 'min-h-[210px]')
                } bg-black`
              : useIframeFallback
                ? `${
                    frameHeightClass ||
                    (isScratchEmbed
                      ? 'aspect-[485/402] min-h-[290px] sm:min-h-[420px]'
                      : isGeogebraEmbed || isPresentationEmbed
                        ? 'aspect-[16/10] min-h-[260px] sm:min-h-[400px]'
                        : 'aspect-[1/1.414] min-h-[500px] sm:min-h-[680px]')
                  } ${isDark ? 'bg-zinc-950' : 'bg-stone-100/80'}`
                : `${
                    frameHeightClass
                      ? `overflow-auto ${frameHeightClass}`
                      : 'overflow-x-auto'
                  } ${isDark ? 'bg-zinc-950' : 'bg-stone-100/80'}`
          }`}
        >
          {target.mode === 'video-tag' ? (
            <video
              controls
              playsInline
              preload="metadata"
              src={target.sourceUrl}
              className="w-full h-full object-contain bg-black block"
            />
          ) : !useIframeFallback ? (
            canvasLoading ? (
              <div className="min-h-[220px] flex flex-col items-center justify-center gap-2 text-xs text-stone-500 p-6">
                <Loader2 className="w-5 h-5 animate-spin text-[#1E3A8A]" />
                <span>正在載入完整內嵌內容...</span>
              </div>
            ) : pdfDoc && numPages > 0 ? (
              <div className="px-2 sm:px-3 py-2 flex flex-col items-center gap-2">
                {Array.from({length: visiblePageCount}, (_, i) => i + 1).map(
                  (pageNum) => (
                    <InlinePdfPageCanvas
                      key={`${target.sourceUrl}-p-${pageNum}`}
                      pdfDoc={pdfDoc}
                      pageNumber={pageNum}
                      containerWidth={containerWidth}
                      zoomScale={zoomScale}
                    />
                  ),
                )}
                {numPages > INITIAL_FULL_PAGES_LIMIT && !showAllPages && (
                  <button
                    type="button"
                    onClick={() => setShowAllPages(true)}
                    className="my-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] transition-colors shadow-xs"
                  >
                    展開其餘 {numPages - INITIAL_FULL_PAGES_LIMIT} 頁（共 {numPages} 頁）
                  </button>
                )}
              </div>
            ) : null
          ) : isDriveVideoEmbed ? (
            <DriveVideoEmbedFrame
              src={target.iframeUrl}
              title={displayTitle}
              loading="lazy"
              className="w-full h-full"
            />
          ) : (
            <iframe
              src={target.iframeUrl}
              title={displayTitle}
              loading="lazy"
              allow="autoplay; fullscreen"
              className={`w-full h-full border-0 block ${
                isVideoTarget ? 'bg-black' : 'bg-white'
              }`}
            />
          )}
        </div>
      )}
    </div>
  );
};
