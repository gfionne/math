import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import HTMLFlipBook from 'react-pageflip';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import {formatResourceGradeBand} from '../data/seedResources';
import {TeachingResource} from '../types/journal';
import {EbookReadingTheme} from '../utils/epubLoader';
import {normalizeDriveImageUrl} from '../utils/postFormatting';
import {GeneratedEbookInlinePdfOverlay} from '../utils/resourcePdfEbook';
import {
  CoverImageFrame,
  GeometricMotifSvg,
  resolveResourceCoverTheme,
} from './CoverImageFrame';
import {destroyPageFlipInstance} from '../utils/pageFlipCleanup';
import {DriveVideoEmbedFrame} from './DriveVideoEmbedFrame';
import {
  isCompetencyAssessmentBookResource,
  isFoundationalMathBookResource,
  isMathPictureBookResource,
  isNtueLecture1131128Resource,
  isTake10MathBookResource,
} from '../utils/ebookToc';

interface FlipBookBoundsRect {
  left: number;
  top: number;
  width: number;
  height: number;
  pageWidth: number;
}

interface FlipBookControllerInternal {
  isPointOnCorners?: (pt: {x: number; y: number}) => boolean;
  flipPrev?: (corner?: 'top' | 'bottom') => void;
  flipNext?: (corner?: 'top' | 'bottom') => void;
  flip?: (pt: {x: number; y: number}) => void;
  __pesPatchedLeftFlip?: boolean;
}

interface FlipBookRenderInternal {
  getRect: () => FlipBookBoundsRect;
  getOrientation: () => 'portrait' | 'landscape';
  convertToBook: (pt: {x: number; y: number}) => {x: number; y: number};
  finishAnimation?: () => void;
  update?: () => void;
}

export interface PdfFlipBookHandle {
  flipToPdfPage: (pageNumber: number) => void;
  flipToCover: () => void;
  flipToBackCover: () => void;
  flipNext: () => void;
  flipPrev: () => void;
}

interface FlipBookApi {
  flipNext: (corner?: 'top' | 'bottom') => void;
  flipPrev: (corner?: 'top' | 'bottom') => void;
  flip: (page: number, corner?: 'top' | 'bottom') => void;
  turnToPage: (page: number) => void;
  getPageCount: () => number;
  getCurrentPageIndex: () => number;
  getOrientation: () => 'portrait' | 'landscape';
  getFlipController?: () => FlipBookControllerInternal | undefined;
  getRender?: () => FlipBookRenderInternal | undefined;
  getUI?: () => {update?: () => void} | undefined;
}

interface FlipBookComponentRef {
  pageFlip: () => FlipBookApi | undefined;
}

interface PdfFlipContextValue {
  activePdfPage: number;
  theme: EbookReadingTheme;
  inlinePdfOverlays: GeneratedEbookInlinePdfOverlay[];
  onJumpToCover: () => void;
}

const PdfFlipContext = createContext<PdfFlipContextValue>({
  activePdfPage: 1,
  theme: 'paper',
  inlinePdfOverlays: [],
  onJumpToCover: () => {},
});

interface PdfFlipPageLeafProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  numPages: number;
  isRightPageInSpread: boolean;
  resourceTitle: string;
}

const PdfFlipPageLeaf: React.FC<PdfFlipPageLeafProps> = React.memo(
  ({pdfDoc, pageNumber, numPages, isRightPageInSpread, resourceTitle}) => {
    const {activePdfPage, theme, inlinePdfOverlays} = useContext(PdfFlipContext);
    const canvasContainerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const renderedOnceRef = useRef(false);
    const [rendering, setRendering] = useState(true);
    const [canvasBox, setCanvasBox] = useState<{
      left: number;
      top: number;
      width: number;
      height: number;
    } | null>(null);
    const pageOverlays = useMemo(
      () => inlinePdfOverlays.filter((ov) => ov.pageNumber === pageNumber),
      [inlinePdfOverlays, pageNumber],
    );

    // Render pages within +-5 of current spread; release distant canvases (>9 pages away) to bound mobile GPU memory
    const distance = Math.abs(pageNumber - activePdfPage);
    const shouldMountRender =
      numPages <= 14
        ? distance <= 5 || renderedOnceRef.current
        : distance <= 5;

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
      if (!shouldMountRender) {
        const canvas = canvasRef.current;
        if (canvas && numPages > 14 && distance > 9) {
          canvas.width = 0;
          canvas.height = 0;
          renderedOnceRef.current = false;
          setRendering(true);
        }
        return;
      }

      if (renderedOnceRef.current) {
        setRendering(false);
        return;
      }

      let cancelled = false;
      let renderTask: ReturnType<pdfjsLib.PDFPageProxy['render']> | null = null;
      setRendering(true);

      void (async () => {
        try {
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const baseViewport = page.getViewport({scale: 1});
          const nativeDpr =
            typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
          const targetLongEdge = Math.min(2400, 1400 * Math.min(nativeDpr, 2));
          const longEdge = Math.max(baseViewport.width, baseViewport.height);
          let renderScale = Math.max(
            1.6,
            targetLongEdge / Math.max(1, longEdge),
          );

          const maxPixels = 4_500_000;
          const totalPixels =
            baseViewport.width *
            renderScale *
            (baseViewport.height * renderScale);
          if (totalPixels > maxPixels) {
            renderScale *= Math.sqrt(maxPixels / totalPixels);
          }

          const viewport = page.getViewport({scale: renderScale});
          const canvas = canvasRef.current;
          if (!canvas || cancelled) return;

          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));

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
            viewport,
          });
          await renderTask.promise;
          if (!cancelled) {
            renderedOnceRef.current = true;
            setRendering(false);
          }
        } catch (err: unknown) {
          const name = (err as {name?: string})?.name;
          if (name !== 'RenderingCancelledException' && !cancelled) {
            setRendering(false);
          }
        }
      })();

      return () => {
        cancelled = true;
        try {
          renderTask?.cancel();
        } catch {
          // ignore
        }
      };
    }, [pdfDoc, pageNumber, numPages, shouldMountRender, distance]);

    const isDark = theme === 'dark';
    const isSepia = theme === 'sepia';
    const paperClass = isDark
      ? 'bg-zinc-900 border-zinc-700 text-stone-200'
      : isSepia
        ? 'bg-[#FBF5E6] border-[#DECFAF] text-stone-900'
        : 'bg-[#FFFDF9] border-stone-200 text-stone-900';

    const filterStyle: React.CSSProperties = isSepia
      ? {filter: 'sepia(0.16) brightness(0.98)'}
      : isDark
        ? {filter: 'brightness(0.88) contrast(1.04)'}
        : {};

    useEffect(() => {
      if (pageOverlays.length === 0 || rendering) {
        setCanvasBox(null);
        return;
      }
      const container = canvasContainerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const updateBox = () => {
        if (!canvasRef.current) return;
        const w = canvasRef.current.offsetWidth;
        const h = canvasRef.current.offsetHeight;
        if (w > 0 && h > 0) {
          setCanvasBox({
            left: canvasRef.current.offsetLeft,
            top: canvasRef.current.offsetTop,
            width: w,
            height: h,
          });
        }
      };

      updateBox();
      const rafId = window.requestAnimationFrame(updateBox);
      if (typeof ResizeObserver === 'undefined') {
        return () => window.cancelAnimationFrame(rafId);
      }
      const ro = new ResizeObserver(updateBox);
      ro.observe(container);
      ro.observe(canvas);
      return () => {
        window.cancelAnimationFrame(rafId);
        ro.disconnect();
      };
    }, [pageOverlays.length, rendering]);

    return (
      <div
        className={`w-full h-full border relative overflow-hidden flex flex-col select-none ${paperClass}`}
      >
        {/* Inner Spine Gutter Shadow */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 w-7 z-10 ${
            isRightPageInSpread
              ? 'left-0 bg-gradient-to-r from-stone-900/[0.08] via-stone-900/[0.02] to-transparent'
              : 'right-0 bg-gradient-to-l from-stone-900/[0.08] via-stone-900/[0.02] to-transparent'
          }`}
        />

        {/* Subtle Dog-Ear Corner Indicators */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 left-0 w-6 h-6 z-10 bg-gradient-to-tr from-stone-400/20 via-stone-300/10 to-transparent ${
            isRightPageInSpread ? 'lg:hidden' : ''
          }`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 right-0 w-6 h-6 z-10 bg-gradient-to-tl from-stone-400/20 via-stone-300/10 to-transparent ${
            isRightPageInSpread ? '' : 'lg:hidden'
          }`}
        />

        {/* PDF Canvas Container */}
        <div
          ref={canvasContainerRef}
          className="relative flex-1 min-h-0 flex items-center justify-center p-0.5 sm:p-1"
        >
          <canvas
            ref={canvasRef}
            style={filterStyle}
            className="max-w-full max-h-full w-auto h-auto object-contain block"
          />
          {!rendering &&
            canvasBox &&
            pageOverlays.map((ov) => {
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
                      left: `${canvasBox.left + canvasBox.width * ov.xRatio}px`,
                      top: `${canvasBox.top + canvasBox.height * ov.yRatio}px`,
                      width: `${canvasBox.width * ov.wRatio}px`,
                      height: `${canvasBox.height * ov.hRatio}px`,
                    }}
                    className={`absolute z-20 overflow-hidden rounded-b-lg border-t border-stone-200 touch-auto ${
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
                    <div
                      style={{
                        left: `${canvasBox.left + canvasBox.width * ov.xRatio}px`,
                        top: `${
                          ov.headerCenterYRatio !== undefined
                            ? canvasBox.top + canvasBox.height * ov.headerCenterYRatio
                            : canvasBox.top + canvasBox.height * ov.yRatio - 14
                        }px`,
                        width: `${canvasBox.width * ov.wRatio}px`,
                        transform: 'translateY(-50%)',
                      }}
                      className="pointer-events-none absolute z-30 flex justify-end pr-2"
                    >
                      <a
                        href={ov.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onTouchMove={(e) => e.stopPropagation()}
                        onTouchEnd={(e) => e.stopPropagation()}
                        className="pointer-events-auto whitespace-nowrap shrink-0 px-2 py-[2px] rounded-full bg-white/95 hover:bg-white border border-stone-300 shadow-xs text-[9.5px] sm:text-[10px] font-semibold text-[#1E3A8A] inline-flex items-center gap-0.5 leading-none"
                      >
                        <span>另開</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          {rendering && (
            <div
              className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 ${
                isDark ? 'bg-zinc-900/80' : 'bg-[#FFFDF9]/80'
              }`}
            >
              <Loader2 className="w-5 h-5 animate-spin text-[#1E3A8A]" />
              <span className="text-[11px] font-mono-tabular opacity-65">
                載入第 {pageNumber} 頁…
              </span>
            </div>
          )}
        </div>

        {/* Minimal Running Folio */}
        <div
          className={`relative z-10 px-2.5 sm:px-3 py-0.5 border-t flex items-center justify-between text-[9px] sm:text-[10px] font-mono-tabular shrink-0 ${
            isDark
              ? 'border-zinc-800 text-stone-400'
              : isSepia
                ? 'border-[#DFD2B5] text-stone-600'
                : 'border-stone-200/80 text-stone-500'
          }`}
        >
          <span className="truncate max-w-[60%] opacity-80">
            {resourceTitle}
          </span>
          <span className="font-semibold">
            {pageNumber} / {numPages}
          </span>
        </div>
      </div>
    );
  },
);

const PdfFillerLeaf: React.FC<{resource: TeachingResource}> = ({resource}) => {
  const {theme} = useContext(PdfFlipContext);
  const isDark = theme === 'dark';
  const isSepia = theme === 'sepia';

  return (
    <div
      className={`w-full h-full border relative overflow-hidden flex flex-col justify-between p-6 sm:p-8 select-none ${
        isDark
          ? 'bg-zinc-900 border-zinc-700 text-stone-200'
          : isSepia
            ? 'bg-[#FBF5E6] border-[#DECFAF] text-stone-800'
            : 'bg-[#FFFDF9] border-stone-200 text-stone-800'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-stone-900/[0.06] to-transparent"
      />
      <div className="space-y-3">
        <div className="text-[11px] font-mono-tabular uppercase tracking-wider opacity-60">
          教學備註頁 · Notes
        </div>
        <h3 className="font-editorial text-lg font-bold">{resource.title}</h3>
        <p className="text-xs sm:text-sm leading-relaxed opacity-85">
          {resource.summary || '本冊內容到此結束，下一頁為電子書封底。'}
        </p>
      </div>
      <div className="text-[11px] font-mono-tabular opacity-60 border-t border-current/15 pt-2.5 flex items-center justify-between">
        <span>{formatResourceGradeBand(resource.gradeBand)}</span>
        <span>點擊右角翻至封底 →</span>
      </div>
    </div>
  );
};

const PdfBackCoverLeaf: React.FC<{
  resource: TeachingResource;
  numPages: number;
}> = ({resource, numPages}) => {
  const {theme, onJumpToCover} = useContext(PdfFlipContext);
  const isDark = theme === 'dark';
  const isSepia = theme === 'sepia';

  return (
    <div
      className={`w-full h-full border relative overflow-hidden flex flex-col justify-between p-4 sm:p-7 select-none ${
        isDark
          ? 'bg-zinc-900 border-zinc-700 text-stone-100'
          : isSepia
            ? 'bg-[#F5EBD4] text-stone-900 border-[#D8C7A4]'
            : 'bg-[#F7F4EE] text-stone-900 border-stone-300'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-4 bg-gradient-to-l from-black/[0.06] to-transparent"
      />

      <div className="relative z-10 space-y-2 sm:space-y-3 min-h-0 overflow-hidden">
        <div
          className={`text-[11px] sm:text-xs font-mono-tabular font-semibold ${
            isDark ? 'text-blue-300' : 'text-[#1E3A8A]'
          }`}
        >
          電子書閱讀完畢 · 全書共 {numPages} 頁
        </div>
        <h3 className="font-editorial text-base sm:text-xl font-bold leading-snug line-clamp-3">
          {resource.title}
        </h3>
        {resource.summary && (
          <p className="text-xs sm:text-sm opacity-80 leading-relaxed line-clamp-3 sm:line-clamp-5">
            {resource.summary}
          </p>
        )}
      </div>

      <div
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className="relative z-10 pt-2.5 sm:pt-4 border-t border-current/15 flex items-center justify-between gap-2 text-xs shrink-0"
      >
        <span className="font-mono-tabular opacity-70 truncate">
          {resource.author}
        </span>
        <button
          type="button"
          onClick={onJumpToCover}
          className="px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-[#1E3A8A] bg-white border border-[#1E3A8A]/25 rounded-lg hover:bg-[#1E3A8A]/5 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>回到封面</span>
        </button>
      </div>
    </div>
  );
};

interface PdfFlipBookStageProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  numPages: number;
  pageAspect: number;
  resource: TeachingResource;
  initialPage?: number | null;
  stageSize: {width: number; height: number};
  theme: EbookReadingTheme;
  inlinePdfOverlays?: GeneratedEbookInlinePdfOverlay[];
  onPageChange: (
    pdfPage: number,
    flipIdx: number,
    totalFlipPages: number,
  ) => void;
  handleRef?: React.MutableRefObject<PdfFlipBookHandle | null>;
}

export const PdfFlipBookStage: React.FC<PdfFlipBookStageProps> = ({
  pdfDoc,
  numPages,
  pageAspect,
  resource,
  initialPage,
  stageSize,
  theme,
  inlinePdfOverlays = [],
  onPageChange,
  handleRef,
}) => {
  const flipBookRef = useRef<FlipBookComponentRef | null>(null);
  const activePageFlipRef = useRef<FlipBookApi | null>(null);
  const isTornDownRef = useRef(false);
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

  const needsFillerPage = numPages % 2 === 1;
  // Index 0 = Front Cover, 1..numPages = PDF pages, optional filler, last = Back Cover
  const totalBookPages = 1 + numPages + (needsFillerPage ? 1 : 0) + 1;

  const initialFlipIdx =
    initialPage && initialPage >= 1 && initialPage <= numPages
      ? initialPage
      : 0;

  const [currentFlipIdx, setCurrentFlipIdx] = useState(initialFlipIdx);
  const currentFlipIdxRef = useRef(initialFlipIdx);
  currentFlipIdxRef.current = currentFlipIdx;

  const isLandscapePage = (pageAspect || 0.72) > 1.15;
  const isWideStage = isLandscapePage
    ? stageSize.width >= 1220 && stageSize.width >= stageSize.height * 1.35
    : stageSize.width >= 900 && stageSize.width >= stageSize.height * 1.05;

  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(
    isWideStage ? 'landscape' : 'portrait',
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Two-finger pinch-to-zoom & pan state for FlipBook stage
  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{x: number; y: number}>({x: 0, y: 0});
  const [isGestureActive, setIsGestureActive] = useState(false);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;

  const activePdfPage =
    currentFlipIdx <= 0
      ? 1
      : currentFlipIdx > numPages
        ? numPages
        : currentFlipIdx;

  const syncedInitialPageRef = useRef<number | null | undefined>(initialPage);

  useEffect(() => {
    syncedInitialPageRef.current = initialPage;
    currentFlipIdxRef.current = initialFlipIdx;
    setCurrentFlipIdx(initialFlipIdx);
    onPageChangeRef.current(
      initialFlipIdx <= 0 ? 1 : initialFlipIdx,
      initialFlipIdx,
      totalBookPages,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resource.id, pdfDoc, totalBookPages]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const ensureLeftFlipPatched = useCallback(() => {
    if (isTornDownRef.current) return;
    const pf = flipBookRef.current?.pageFlip();
    if (pf) {
      activePageFlipRef.current = pf;
    }
    const controller = pf?.getFlipController?.();
    const render = pf?.getRender?.();
    if (!controller || !render || controller.__pesPatchedLeftFlip) return;

    controller.__pesPatchedLeftFlip = true;

    controller.isPointOnCorners = (pt: {x: number; y: number}) => {
      const bounds = render.getRect();
      const pageWidth = bounds.pageWidth;
      const threshold =
        Math.sqrt(pageWidth * pageWidth + bounds.height * bounds.height) / 5;
      const bookPt = render.convertToBook(pt);
      const isPortrait = render.getOrientation() === 'portrait';
      const leftStart = isPortrait ? pageWidth : 0;

      const inYCorner =
        bookPt.y > 0 &&
        bookPt.y < bounds.height &&
        (bookPt.y < threshold || bookPt.y > bounds.height - threshold);
      const inLeftCorner =
        bookPt.x >= leftStart && bookPt.x < leftStart + threshold;
      const inRightCorner =
        bookPt.x > bounds.width - threshold && bookPt.x <= bounds.width;

      return inYCorner && (inLeftCorner || inRightCorner);
    };

    controller.flipPrev = (corner: 'top' | 'bottom' = 'top') => {
      const bounds = render.getRect();
      const isPortrait = render.getOrientation() === 'portrait';
      const targetX = isPortrait
        ? bounds.left + bounds.pageWidth + 10
        : bounds.left + 10;
      const targetY =
        bounds.top +
        (corner === 'top' ? 2 : Math.max(2, bounds.height - 2));
      controller.flip?.({x: targetX, y: targetY});
    };

    controller.flipNext = (corner: 'top' | 'bottom' = 'top') => {
      const bounds = render.getRect();
      const targetX = bounds.left + 2 * bounds.pageWidth - 10;
      const targetY =
        bounds.top +
        (corner === 'top' ? 2 : Math.max(2, bounds.height - 2));
      controller.flip?.({x: targetX, y: targetY});
    };
  }, []);

  // React clears flipBookRef.current before useEffect cleanup runs on unmount/remount,
  // so capture the live PageFlip instance and deterministically destroy it on cleanup.
  useEffect(() => {
    isTornDownRef.current = false;
    const mountedPf = flipBookRef.current?.pageFlip();
    if (mountedPf) {
      activePageFlipRef.current = mountedPf;
    }
    return () => {
      isTornDownRef.current = true;
      const pf = activePageFlipRef.current ?? flipBookRef.current?.pageFlip();
      activePageFlipRef.current = null;
      destroyPageFlipInstance(pf);
    };
  }, [resource.id, numPages, isWideStage]);

  const syncPageState = useCallback(
    (idx: number) => {
      if (isTornDownRef.current) return;
      currentFlipIdxRef.current = idx;
      setCurrentFlipIdx(idx);
      const pdfPage = idx <= 0 ? 1 : idx > numPages ? numPages : idx;
      syncedInitialPageRef.current = pdfPage;
      onPageChangeRef.current(pdfPage, idx, totalBookPages);
    },
    [numPages, totalBookPages],
  );

  const handleFlip = useCallback(
    (e: {data?: number}) => {
      if (isTornDownRef.current) return;
      if (typeof e?.data === 'number') {
        syncPageState(e.data);
      }
    },
    [syncPageState],
  );

  const handleInit = useCallback(
    (e: {data?: {page?: number; mode?: 'portrait' | 'landscape'}}) => {
      const pf = flipBookRef.current?.pageFlip();
      if (isTornDownRef.current) {
        if (pf) destroyPageFlipInstance(pf);
        return;
      }
      if (pf) {
        activePageFlipRef.current = pf;
      }
      ensureLeftFlipPatched();
      const intendedIdx = currentFlipIdxRef.current;
      if (intendedIdx > 0 && pf && e?.data?.page !== intendedIdx) {
        pf.turnToPage(intendedIdx);
        syncPageState(intendedIdx);
      } else if (typeof e?.data?.page === 'number') {
        syncPageState(e.data.page);
      }
      if (e?.data?.mode === 'portrait' || e?.data?.mode === 'landscape') {
        setOrientation(e.data.mode);
      }
    },
    [ensureLeftFlipPatched, syncPageState],
  );

  const handleOrientationChange = useCallback(
    (e: {data?: 'portrait' | 'landscape'}) => {
      if (isTornDownRef.current) return;
      ensureLeftFlipPatched();
      if (e?.data === 'portrait' || e?.data === 'landscape') {
        setOrientation(e.data);
      }
    },
    [ensureLeftFlipPatched],
  );

  const resetZoomAndPan = useCallback(() => {
    setZoom(1);
    setPan({x: 0, y: 0});
  }, []);

  useEffect(() => {
    resetZoomAndPan();
  }, [resource.id, resetZoomAndPan]);

  const flipPrev = useCallback(() => {
    resetZoomAndPan();
    ensureLeftFlipPatched();
    flipBookRef.current?.pageFlip()?.flipPrev('bottom');
  }, [ensureLeftFlipPatched, resetZoomAndPan]);

  const flipNext = useCallback(() => {
    resetZoomAndPan();
    ensureLeftFlipPatched();
    flipBookRef.current?.pageFlip()?.flipNext('bottom');
  }, [ensureLeftFlipPatched, resetZoomAndPan]);

  const flipToIndex = useCallback(
    (targetIdx: number, instant = false) => {
      resetZoomAndPan();
      ensureLeftFlipPatched();
      const clamped = Math.max(0, Math.min(totalBookPages - 1, targetIdx));
      const pf = flipBookRef.current?.pageFlip();
      if (!pf) return;
      try {
        pf.getRender?.()?.finishAnimation?.();
      } catch {
        // ignore if no active animation
      }
      const current = pf.getCurrentPageIndex();
      if (instant || Math.abs(clamped - current) > 12) {
        pf.turnToPage(clamped);
        syncPageState(clamped);
      } else if (clamped === current) {
        syncPageState(clamped);
      } else {
        pf.flip(clamped, 'bottom');
      }
    },
    [ensureLeftFlipPatched, totalBookPages, syncPageState, resetZoomAndPan],
  );

  useEffect(() => {
    if (
      initialPage &&
      initialPage >= 1 &&
      initialPage <= numPages &&
      syncedInitialPageRef.current !== initialPage
    ) {
      syncedInitialPageRef.current = initialPage;
      flipToIndex(initialPage, true);
    }
  }, [initialPage, numPages, flipToIndex]);

  useEffect(() => {
    if (!handleRef) return;
    handleRef.current = {
      flipToPdfPage: (pageNumber: number) => {
        const clamped = Math.max(1, Math.min(numPages, Math.floor(pageNumber)));
        // Use deterministic turnToPage so TOC/thumbnail/page-input jumps always land on the exact page
        // even on portrait mobile screens where PageFlip's flip(page) spread-1 offset can stall on the previous page.
        flipToIndex(clamped, true);
      },
      flipToCover: () => flipToIndex(0, true),
      flipToBackCover: () => flipToIndex(totalBookPages - 1, true),
      flipNext,
      flipPrev,
    };
    return () => {
      handleRef.current = null;
    };
  }, [handleRef, numPages, totalBookPages, flipToIndex, flipNext, flipPrev]);

  const contextValue = useMemo<PdfFlipContextValue>(
    () => ({
      activePdfPage,
      theme,
      inlinePdfOverlays,
      onJumpToCover: () => flipToIndex(0),
    }),
    [activePdfPage, theme, inlinePdfOverlays, flipToIndex],
  );

  const safeAspect = Math.max(0.62, Math.min(1.85, pageAspect || 0.72));
  const basePageWidth = safeAspect > 1.05 ? 600 : 450;
  const basePageHeight = Math.round(basePageWidth / safeAspect);
  const exactBookRatio = basePageWidth / basePageHeight;

  const isShortViewport = stageSize.height < 460;
  const sideGutter = isWideStage ? 76 : stageSize.width >= 480 ? 84 : 16;
  const availW = Math.max(180, stageSize.width - sideGutter);
  const availH = Math.max(160, stageSize.height - (isWideStage ? 14 : 10));
  const maxSingleW = isWideStage ? availW / 2 : availW;

  let fittedSingleW: number;
  let fittedSingleH: number;
  if (isShortViewport) {
    // On short landscape phone screens, allow a full legible reading size and smooth vertical scrolling inside the stage.
    const desiredLegibleH = Math.min(
      520,
      Math.floor(maxSingleW / exactBookRatio),
    );
    const targetH = Math.max(availH, desiredLegibleH);
    fittedSingleW = Math.floor(Math.min(maxSingleW, targetH * exactBookRatio));
    fittedSingleH = Math.round(fittedSingleW / exactBookRatio);
  } else {
    const targetMaxH = availH;
    fittedSingleW = Math.floor(
      Math.min(maxSingleW, targetMaxH * exactBookRatio),
    );
    fittedSingleH = Math.round(fittedSingleW / exactBookRatio);
    if (fittedSingleH > targetMaxH && fittedSingleW > 120) {
      fittedSingleW -= 1;
      fittedSingleH = Math.round(fittedSingleW / exactBookRatio);
    }
  }

  const totalBookW = isWideStage ? fittedSingleW * 2 : fittedSingleW;
  const totalBookH = fittedSingleH;
  const flipMinWidth = isWideStage
    ? 100
    : Math.max(120, Math.floor(fittedSingleW * 0.65));

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      if (isTornDownRef.current) return;
      const pf = flipBookRef.current?.pageFlip();
      pf?.getUI?.()?.update?.();
      pf?.getRender?.()?.update?.();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [totalBookW, totalBookH, isWideStage]);

  const clampFlipPan = useCallback(
    (x: number, y: number, z: number): {x: number; y: number} => {
      if (z <= 1.02) return {x: 0, y: 0};
      const maxX = Math.max(0, (totalBookW * z - stageSize.width) / 2 + 28);
      const maxY = Math.max(0, (totalBookH * z - stageSize.height) / 2 + 28);
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    [totalBookW, totalBookH, stageSize.width, stageSize.height],
  );

  useEffect(() => {
    const viewportEl = stageViewportRef.current;
    if (!viewportEl) return;

    let pinchSession: {
      startDist: number;
      startZoom: number;
      startPanX: number;
      startPanY: number;
      startMidX: number;
      startMidY: number;
    } | null = null;
    let panSession: {lastX: number; lastY: number} | null = null;

    const getMidpointRelativeToCenter = (t0: Touch, t1: Touch) => {
      const rect = viewportEl.getBoundingClientRect();
      const midClientX = (t0.clientX + t1.clientX) / 2;
      const midClientY = (t0.clientY + t1.clientY) / 2;
      return {
        x: midClientX - (rect.left + rect.width / 2),
        y: midClientY - (rect.top + rect.height / 2),
      };
    };

    const getDist = (t0: Touch, t1: Touch) =>
      Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        e.stopPropagation();
        panSession = null;
        const dist = Math.max(10, getDist(e.touches[0], e.touches[1]));
        const mid = getMidpointRelativeToCenter(e.touches[0], e.touches[1]);
        pinchSession = {
          startDist: dist,
          startZoom: zoomRef.current,
          startPanX: panRef.current.x,
          startPanY: panRef.current.y,
          startMidX: mid.x,
          startMidY: mid.y,
        };
        setIsGestureActive(true);
      } else if (e.touches.length === 1 && zoomRef.current > 1.03) {
        const targetEl = e.target as HTMLElement | null;
        if (targetEl?.closest('button, a, input, iframe, [data-inline-pdf-overlay="true"]')) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        pinchSession = null;
        panSession = {
          lastX: e.touches[0].clientX,
          lastY: e.touches[0].clientY,
        };
        setIsGestureActive(true);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (pinchSession && e.touches.length === 2) {
        e.preventDefault();
        e.stopPropagation();
        const dist = Math.max(10, getDist(e.touches[0], e.touches[1]));
        const mid = getMidpointRelativeToCenter(e.touches[0], e.touches[1]);
        const nextZoom = Math.max(
          1,
          Math.min(3, pinchSession.startZoom * (dist / pinchSession.startDist)),
        );
        const rawPanX =
          mid.x -
          ((pinchSession.startMidX - pinchSession.startPanX) /
            pinchSession.startZoom) *
            nextZoom;
        const rawPanY =
          mid.y -
          ((pinchSession.startMidY - pinchSession.startPanY) /
            pinchSession.startZoom) *
            nextZoom;
        const nextPan = clampFlipPan(rawPanX, rawPanY, nextZoom);
        zoomRef.current = nextZoom;
        panRef.current = nextPan;
        setZoom(nextZoom);
        setPan(nextPan);
      } else if (panSession && e.touches.length === 1 && zoomRef.current > 1.03) {
        e.preventDefault();
        e.stopPropagation();
        const dx = e.touches[0].clientX - panSession.lastX;
        const dy = e.touches[0].clientY - panSession.lastY;
        panSession.lastX = e.touches[0].clientX;
        panSession.lastY = e.touches[0].clientY;
        const nextPan = clampFlipPan(
          panRef.current.x + dx,
          panRef.current.y + dy,
          zoomRef.current,
        );
        panRef.current = nextPan;
        setPan(nextPan);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (pinchSession) {
        e.preventDefault();
        e.stopPropagation();
        if (e.touches.length < 2) {
          pinchSession = null;
          if (zoomRef.current < 1.05) {
            zoomRef.current = 1;
            panRef.current = {x: 0, y: 0};
            setZoom(1);
            setPan({x: 0, y: 0});
            panSession = null;
            setIsGestureActive(false);
          } else if (e.touches.length === 1) {
            panSession = {
              lastX: e.touches[0].clientX,
              lastY: e.touches[0].clientY,
            };
          } else {
            setIsGestureActive(false);
          }
        }
      } else if (panSession) {
        e.preventDefault();
        e.stopPropagation();
        if (e.touches.length === 0) {
          panSession = null;
          setIsGestureActive(false);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = viewportEl.getBoundingClientRect();
      const ptrX = e.clientX - (rect.left + rect.width / 2);
      const ptrY = e.clientY - (rect.top + rect.height / 2);
      const prevZoom = zoomRef.current;
      const factor = Math.exp(-e.deltaY * 0.008);
      const nextZoom = Math.max(1, Math.min(3, prevZoom * factor));
      if (nextZoom < 1.03) {
        zoomRef.current = 1;
        panRef.current = {x: 0, y: 0};
        setZoom(1);
        setPan({x: 0, y: 0});
        return;
      }
      const rawPanX =
        ptrX - ((ptrX - panRef.current.x) / prevZoom) * nextZoom;
      const rawPanY =
        ptrY - ((ptrY - panRef.current.y) / prevZoom) * nextZoom;
      const nextPan = clampFlipPan(rawPanX, rawPanY, nextZoom);
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
    };

    viewportEl.addEventListener('touchstart', onTouchStart, {
      capture: true,
      passive: false,
    });
    viewportEl.addEventListener('touchmove', onTouchMove, {
      capture: true,
      passive: false,
    });
    viewportEl.addEventListener('touchend', onTouchEnd, {
      capture: true,
      passive: false,
    });
    viewportEl.addEventListener('touchcancel', onTouchEnd, {
      capture: true,
      passive: false,
    });
    viewportEl.addEventListener('wheel', onWheel, {passive: false});

    return () => {
      viewportEl.removeEventListener('touchstart', onTouchStart, true);
      viewportEl.removeEventListener('touchmove', onTouchMove, true);
      viewportEl.removeEventListener('touchend', onTouchEnd, true);
      viewportEl.removeEventListener('touchcancel', onTouchEnd, true);
      viewportEl.removeEventListener('wheel', onWheel);
    };
  }, [clampFlipPan]);

  const isDark = theme === 'dark';

  const isAtStart = currentFlipIdx <= 0;
  const isAtEnd =
    orientation === 'landscape'
      ? currentFlipIdx >= totalBookPages - 2
      : currentFlipIdx >= totalBookPages - 1;

  // IMPORTANT: Direct children of HTMLFlipBook MUST be native <div> elements (for ref capture),
  // and this array MUST remain stable across page flips because react-pageflip uses renderOnlyPageLengthChange={true}.
  const bookPages = useMemo(() => {
    const pages: React.ReactElement[] = [];
    const coverTheme = resolveResourceCoverTheme(resource);
    const normalizedCoverSrc = normalizeDriveImageUrl(resource.coverImageUrl);
    const hasCoverImg = Boolean(normalizedCoverSrc);
    const isLightCover = Boolean(coverTheme.isLight);
    const useFullBleedPdfCover =
      hasCoverImg &&
      (isCompetencyAssessmentBookResource(resource) ||
        isMathPictureBookResource(resource) ||
        isFoundationalMathBookResource(resource) ||
        isTake10MathBookResource(resource) ||
        isNtueLecture1131128Resource(resource));

    // 0: Hardcover Front Cover (inner div avoids react-pageflip's inline display:block override)
    if (useFullBleedPdfCover && normalizedCoverSrc) {
      pages.push(
        <div
          key={`pdf-cover-front-${resource.id}`}
          data-density="hard"
          className="w-full h-full relative"
        >
          <div className="w-full h-full relative overflow-hidden bg-white border border-stone-300 select-none">
            <img
              src={normalizedCoverSrc}
              alt={resource.title}
              referrerPolicy="no-referrer"
              draggable={false}
              className="w-full h-full object-contain block"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-4 sm:w-5 bg-gradient-to-r from-black/15 via-black/5 to-transparent"
            />
            <div className="pointer-events-none absolute bottom-2.5 right-3 px-2.5 py-1 rounded-md bg-black/55 text-white text-[11px] font-medium flex items-center gap-0.5 backdrop-blur-xs">
              <span>點擊翻頁</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>,
      );
    } else {
      pages.push(
      <div
        key={`pdf-cover-front-${resource.id}`}
        data-density="hard"
        className="w-full h-full relative"
      >
        <div
          className={`w-full h-full relative overflow-hidden flex flex-col justify-between p-5 sm:p-7 md:p-8 select-none border ${
            coverTheme.gradientClass
          } ${
            isLightCover
              ? 'text-[#1C1917] border-[#D6C7B0]'
              : 'text-white border-black/25'
          }`}
        >
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute top-0 inset-x-0 h-1.5 sm:h-2 z-20 ${coverTheme.topBarGradient}`}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-4 sm:w-5 z-20 bg-gradient-to-r from-black/20 via-black/5 to-transparent"
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute right-[-8%] bottom-[4%] w-[58%] h-[58%] ${
              isLightCover ? 'opacity-45' : 'opacity-35'
            }`}
          >
            <GeometricMotifSvg
              motif={coverTheme.motif}
              strokeColor={coverTheme.strokeColor}
            />
          </div>

          <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-center gap-3 sm:gap-4 pl-2 overflow-hidden">
            <div
              className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm font-bold tracking-wide ${coverTheme.kickerColor}`}
            >
              <span>{resource.resourceType}</span>
              <span aria-hidden="true">·</span>
              <span>{formatResourceGradeBand(resource.gradeBand)}</span>
            </div>

            <h2
              className={`font-editorial text-xl sm:text-2xl md:text-[26px] font-bold leading-[1.32] text-balance line-clamp-3 ${
                isLightCover ? 'text-[#1C1917]' : 'text-white'
              }`}
            >
              {resource.title}
            </h2>

            {hasCoverImg && (
              <div className="shrink-0">
                <CoverImageFrame
                  src={resource.coverImageUrl}
                  alt={resource.title}
                  variant="detail"
                  className="shadow-md"
                />
              </div>
            )}

            {resource.summary && (
              <p
                className={`text-sm sm:text-[15px] leading-[1.6] ${coverTheme.subtitleColor} ${
                  hasCoverImg
                    ? 'line-clamp-2 sm:line-clamp-4'
                    : 'line-clamp-6 sm:line-clamp-7'
                }`}
              >
                {resource.summary}
              </p>
            )}
          </div>

          <div
            className={`relative z-10 pl-2 pt-3 sm:pt-4 border-t flex items-center justify-between gap-2 shrink-0 ${
              isLightCover ? 'border-stone-900/15' : 'border-white/20'
            }`}
          >
            <span
              className={`text-xs sm:text-sm font-medium truncate ${
                isLightCover ? 'text-stone-700' : 'text-white/85'
              }`}
            >
              {resource.author} · 共 {numPages} 頁
            </span>
            <div
              className={`text-right text-xs sm:text-sm font-semibold flex items-center gap-0.5 shrink-0 ${
                isLightCover ? 'text-[#9A3412]' : 'text-amber-200'
              }`}
            >
              <span>點擊書角翻頁</span>
              <ChevronRight className="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>,
      );
    }

    // 1..numPages: PDF Pages wrapped in native <div>
    for (let p = 1; p <= numPages; p++) {
      pages.push(
        <div
          key={`pdf-leaf-${resource.id}-${p}`}
          data-density="soft"
          className="w-full h-full"
        >
          <PdfFlipPageLeaf
            pdfDoc={pdfDoc}
            pageNumber={p}
            numPages={numPages}
            isRightPageInSpread={p % 2 === 0}
            resourceTitle={resource.title}
          />
        </div>,
      );
    }

    // Optional filler page if numPages is odd so Back Cover closes neatly on left
    if (needsFillerPage) {
      pages.push(
        <div
          key={`pdf-filler-${resource.id}`}
          data-density="soft"
          className="w-full h-full"
        >
          <PdfFillerLeaf resource={resource} />
        </div>,
      );
    }

    // Back Cover
    pages.push(
      <div
        key={`pdf-cover-back-${resource.id}`}
        data-density="hard"
        className="w-full h-full"
      >
        <PdfBackCoverLeaf resource={resource} numPages={numPages} />
      </div>,
    );

    return pages;
  }, [resource, numPages, pdfDoc, needsFillerPage]);

  return (
    <PdfFlipContext.Provider value={contextValue}>
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* FlipBook Interactive Stage (arrows stay centered in visible viewport; supports two-finger pinch zoom & pan) */}
        <div
          ref={stageViewportRef}
          data-custom-zoom-stage="true"
          className="flex-1 min-h-0 relative overflow-hidden"
        >
          {zoom > 1.03 && (
            <button
              type="button"
              onClick={resetZoomAndPan}
              onTouchStart={(e) => e.stopPropagation()}
              className={`absolute top-2.5 right-3 z-30 px-2.5 py-1 rounded-full border shadow-md text-xs font-mono-tabular font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm transition-colors ${
                isDark
                  ? 'bg-zinc-900/90 border-zinc-700 text-stone-100 hover:bg-zinc-800'
                  : 'bg-white/95 border-stone-300 text-stone-800 hover:bg-white'
              }`}
              title="重設為 100% 並恢復翻頁手勢"
            >
              <span>{Math.round(zoom * 100)}%</span>
              <span className="opacity-65">· 還原</span>
            </button>
          )}

          {/* Left Floating Page-Turn Button */}
          <button
            type="button"
            disabled={isAtStart}
            onClick={flipPrev}
            aria-label="翻至上一頁"
            title="翻至上一頁 (←)"
            className={`flex absolute left-1.5 sm:left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-11 sm:h-11 rounded-full border items-center justify-center shadow-md transition-all disabled:opacity-25 disabled:pointer-events-none ${
              isDark
                ? 'bg-zinc-900/90 border-zinc-700 text-stone-100 hover:bg-zinc-800'
                : 'bg-white/90 border-stone-200 text-stone-800 hover:bg-white hover:scale-105'
            }`}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div
            className={`w-full h-full ${
              isShortViewport && zoom <= 1.03
                ? 'overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y py-2 px-1 sm:px-2'
                : 'overflow-hidden flex items-center justify-center p-1 sm:p-1.5'
            }`}
          >
            <div
              className={isShortViewport && zoom <= 1.03 ? 'mx-auto shrink-0' : 'flex-none'}
              style={{
                width: `${totalBookW}px`,
                height: `${totalBookH}px`,
                transform:
                  zoom > 1.005 || pan.x !== 0 || pan.y !== 0
                    ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
                    : undefined,
                transformOrigin: 'center center',
                transition: isGestureActive
                  ? 'none'
                  : 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                willChange: zoom > 1.005 ? 'transform' : undefined,
              }}
            >
              <HTMLFlipBook
                key={`pdf-flipbook-${resource.id}-${numPages}-${isWideStage ? 'spread' : 'single'}`}
                ref={flipBookRef}
                width={basePageWidth}
                height={basePageHeight}
                size="stretch"
                minWidth={flipMinWidth}
                maxWidth={1400}
                minHeight={120}
                maxHeight={1600}
                startPage={currentFlipIdxRef.current}
                drawShadow={true}
                flippingTime={prefersReducedMotion ? 1 : 720}
                usePortrait={true}
                startZIndex={0}
                autoSize={true}
                maxShadowOpacity={0.42}
                showCover={true}
                mobileScrollSupport={true}
                swipeDistance={28}
                clickEventForward={true}
                useMouseEvents={true}
                showPageCorners={true}
                disableFlipByClick={true}
                renderOnlyPageLengthChange={true}
                onFlip={handleFlip}
                onInit={handleInit}
                onChangeOrientation={handleOrientationChange}
                className="mx-auto shadow-2xl rounded-sm"
                style={{margin: '0 auto'}}
              >
                {bookPages}
              </HTMLFlipBook>
            </div>
          </div>

          {/* Right Floating Page-Turn Button */}
          <button
            type="button"
            disabled={isAtEnd}
            onClick={flipNext}
            aria-label="翻至下一頁"
            title="翻至下一頁 (→)"
            className={`flex absolute right-1.5 sm:right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-11 sm:h-11 rounded-full border items-center justify-center shadow-md transition-all disabled:opacity-25 disabled:pointer-events-none ${
              isDark
                ? 'bg-zinc-900/90 border-zinc-700 text-stone-100 hover:bg-zinc-800'
                : 'bg-white/90 border-stone-200 text-stone-800 hover:bg-white hover:scale-105'
            }`}
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </PdfFlipContext.Provider>
  );
};
