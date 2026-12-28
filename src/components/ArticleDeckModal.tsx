import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import QRCode from 'qrcode';
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  Presentation,
  QrCode,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {JournalPost, SavedArticleDeck} from '../types/journal';
import {resolvePostCoverImageUrl} from '../data/postDefaultCovers';
import {findPresetDeckForPost} from '../config/presetDecks';
import {auth} from '../services/googleAuth';
import {
  formatCategoryDisplay,
  normalizeDriveImageUrl,
} from '../utils/postFormatting';
import type {
  ArticleSlideItem,
  AudienceStyle,
  GeneratedArticleDeck,
  SlideCountMode,
} from '../utils/slideDeckExport';
import type {InThreadPdfWorkerHandle} from '../utils/pdfWorkerFallback';

interface ArticleDeckModalProps {
  post: JournalPost | null;
  siteTitle: string;
  savedDeck?: SavedArticleDeck | null;
  initialMode?: 'workbench' | 'static-presentation';
  canManageDeck?: boolean;
  onSaveDeckToArticle?: (
    post: JournalPost,
    deck: GeneratedArticleDeck,
    audienceStyle: AudienceStyle,
    slideCountMode: SlideCountMode,
  ) => Promise<void>;
  onRemoveDeckFromArticle?: (post: JournalPost) => Promise<void>;
  onClose: () => void;
}

const STYLE_OPTIONS: Array<{id: AudienceStyle; label: string; hint: string}> = [
  {
    id: 'teaching',
    label: '現場投影',
    hint: '大字精簡版：每頁最多 3 條短重點，適合教室大螢幕輕鬆閱讀',
  },
  {
    id: 'co-prep',
    label: '共備說課',
    hint: '詳細手冊版：保留完整教學脈絡、學生迷思與關鍵提問',
  },
];

const SLIDE_COUNT_OPTIONS: Array<{
  id: SlideCountMode;
  label: string;
  rangeText: string;
  hint: string;
}> = [
  {
    id: 'compact',
    label: '精簡 5 頁',
    rangeText: '4–5 頁',
    hint: '精簡 4–5 頁，適合短時間重點導讀或快速分享',
  },
  {
    id: 'standard',
    label: '標準 7 頁',
    rangeText: '6–8 頁',
    hint: '標準 6–8 頁，均衡呈現單元脈絡、步驟與提問',
  },
  {
    id: 'detailed',
    label: '詳盡 10 頁',
    rangeText: '9–12 頁',
    hint: '完整 9–12 頁，細分教學概念、課堂任務與提問引導',
  },
];

const ZOOM_STEPS = [1, 1.25, 1.5, 1.75, 2] as const;

export const ArticleDeckModal: React.FC<ArticleDeckModalProps> = ({
  post,
  siteTitle,
  savedDeck = null,
  initialMode = 'workbench',
  canManageDeck = true,
  onSaveDeckToArticle,
  onRemoveDeckFromArticle,
  onClose,
}) => {
  const presetDeck = useMemo(
    () => findPresetDeckForPost(post),
    [post?.slug, post?.title],
  );

  const [presentationMode, setPresentationMode] = useState<
    'workbench' | 'static-presentation'
  >(initialMode);
  const [viewSource, setViewSource] = useState<'preset' | 'ai'>('preset');
  const [audienceStyle, setAudienceStyle] =
    useState<AudienceStyle>('teaching');
  const [slideCountMode, setSlideCountMode] =
    useState<SlideCountMode>('standard');
  const [deck, setDeck] = useState<GeneratedArticleDeck | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSavingDeck, setIsSavingDeck] = useState(false);
  const [isRemovingDeck, setIsRemovingDeck] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isStageExpanded, setIsStageExpanded] = useState(
    initialMode === 'static-presentation',
  );
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [slideMetrics, setSlideMetrics] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [showCornerQr, setShowCornerQr] = useState(false);
  const [isEditingSlide, setIsEditingSlide] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [coverBroken, setCoverBroken] = useState(false);

  // Preset PDF Deck rendering states
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfSlides, setPdfSlides] = useState<Record<number, string>>({});
  const [pdfThumbs, setPdfThumbs] = useState<Record<number, string>>({});

  const cacheRef = useRef<Record<string, GeneratedArticleDeck>>({});
  const abortRef = useRef<AbortController | null>(null);
  const isLoadingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const savedDeckRef = useRef<SavedArticleDeck | null>(savedDeck);
  savedDeckRef.current = savedDeck;
  const touchSwipeStartRef = useRef<{x: number; y: number} | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const mainViewportRef = useRef<HTMLElement | null>(null);
  const slideCardRef = useRef<HTMLElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const renderedSlideCacheRef = useRef<Record<string, string>>({});
  const renderedThumbCacheRef = useRef<Record<string, string>>({});

  const isStaticPresentation = presentationMode === 'static-presentation';
  const effectiveSource: 'preset' | 'ai' =
    presetDeck && viewSource === 'preset' ? 'preset' : 'ai';

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined' || !post) return '';
    return `${window.location.origin}${window.location.pathname}${window.location.search}#post=${encodeURIComponent(post.slug)}`;
  }, [post]);

  useEffect(() => {
    if (!post || !shareUrl) return;
    let cancelled = false;
    void QRCode.toDataURL(shareUrl, {
      margin: 2,
      width: 320,
      errorCorrectionLevel: 'M',
      color: {dark: '#2C3E50', light: '#FFFFFF'},
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        // ignore qr generation error
      });
    return () => {
      cancelled = true;
    };
  }, [post, shareUrl]);

  // Reset source & active slide whenever switching posts or launch mode
  useEffect(() => {
    const activeSaved = savedDeckRef.current;
    setPresentationMode(initialMode);
    setCoverBroken(false);
    setActiveIndex(0);
    setIsEditingSlide(false);
    setZoomScale(1);
    setIsStageExpanded(initialMode === 'static-presentation');
    setErrorMsg(null);
    setPdfError(null);
    setSaveFeedback(null);
    setSaveError(null);

    if (activeSaved && post?.slug && activeSaved.postSlug === post.slug) {
      const hydrated: GeneratedArticleDeck = {
        deckTitle: activeSaved.deckTitle,
        deckSubtitle: activeSaved.deckSubtitle,
        slides: activeSaved.slides,
      };
      const key = `${post.slug}::${activeSaved.audienceStyle}::${activeSaved.slideCountMode}`;
      cacheRef.current[key] = hydrated;
      setAudienceStyle(activeSaved.audienceStyle);
      setSlideCountMode(activeSaved.slideCountMode);
      setDeck(hydrated);
      setViewSource('ai');
      setShowNotes(
        initialMode === 'workbench' && activeSaved.audienceStyle === 'co-prep',
      );
      setShowCornerQr(false);
    } else if (presetDeck) {
      setViewSource('preset');
      setShowCornerQr(false);
    } else {
      setViewSource('ai');
      setShowCornerQr(initialMode !== 'static-presentation');
    }
  }, [post?.slug, presetDeck, initialMode]);

  const releasePdfDoc = useCallback((doc: pdfjsLib.PDFDocumentProxy | null) => {
    if (!doc) return;
    void doc.cleanup(false).catch(() => {});
    void doc.loadingTask?.destroy().catch(() => {});
    const maybeDestroy = (doc as {destroy?: () => Promise<void>}).destroy;
    if (typeof maybeDestroy === 'function') {
      void maybeDestroy.call(doc).catch(() => {});
    }
  }, []);

  // Load and render preset PDF document when in preset mode; release memory immediately when leaving
  useEffect(() => {
    if (!post || effectiveSource !== 'preset' || !presetDeck) {
      renderedSlideCacheRef.current = {};
      renderedThumbCacheRef.current = {};
      setPdfSlides({});
      setPdfThumbs({});
      setPdfPageCount(0);
      setPdfLoading(false);
      if (pdfDocRef.current) {
        releasePdfDoc(pdfDocRef.current);
        pdfDocRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let activeTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let activeFallbackWorker: InThreadPdfWorkerHandle | null = null;
    const isMobileViewport =
      typeof window !== 'undefined' && window.innerWidth < 768;
    const slideRenderWidth = isMobileViewport ? 1152 : 1440;
    const thumbRenderWidth = isMobileViewport ? 200 : 280;

    setPdfLoading(true);
    setPdfError(null);
    setPdfSlides({});
    setPdfThumbs({});
    setPdfPageCount(presetDeck.slides.length);

    void import('../utils/pdfWorkerFallback')
      .then(({loadPdfDocumentWithFallback}) =>
        loadPdfDocumentWithFallback({
          buildSourceParams: () => ({url: presetDeck.pdfUrl}),
          isCancelled: () => cancelled,
          onTaskChange: (task) => {
            activeTask = task;
          },
          onFallbackWorkerChange: (handle) => {
            activeFallbackWorker = handle;
          },
        }),
      )
      .then(async ({doc}) => {
        if (!doc || cancelled) {
          releasePdfDoc(doc);
          return;
        }
        pdfDocRef.current = doc;
        setPdfPageCount(doc.numPages);
        setPdfLoading(false);

        const renderPageToDataUrl = async (
          pageNum: number,
          targetWidth: number,
        ): Promise<string> => {
          const page = await doc.getPage(pageNum);
          const canvas = document.createElement('canvas');
          try {
            const baseViewport = page.getViewport({scale: 1});
            const scale = targetWidth / baseViewport.width;
            const viewport = page.getViewport({scale});
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            const ctx = canvas.getContext('2d');
            if (!ctx) return '';
            await page.render({canvas, canvasContext: ctx, viewport}).promise;
            return canvas.toDataURL('image/jpeg', 0.85);
          } finally {
            canvas.width = 0;
            canvas.height = 0;
            page.cleanup?.();
          }
        };

        const firstUrl =
          renderedSlideCacheRef.current[`${presetDeck.id}:1`] ||
          (await renderPageToDataUrl(1, slideRenderWidth));
        if (!cancelled && firstUrl) {
          renderedSlideCacheRef.current[`${presetDeck.id}:1`] = firstUrl;
          setPdfSlides((prev) => ({...prev, 1: firstUrl}));
        }

        for (let p = 1; p <= doc.numPages; p++) {
          if (cancelled) return;
          const thumbKey = `${presetDeck.id}:${p}`;
          const thumbUrl =
            renderedThumbCacheRef.current[thumbKey] ||
            (await renderPageToDataUrl(p, thumbRenderWidth));
          if (!cancelled && thumbUrl) {
            renderedThumbCacheRef.current[thumbKey] = thumbUrl;
            setPdfThumbs((prev) => ({...prev, [p]: thumbUrl}));
          }
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load preset presentation PDF:', err);
        setPdfError('無法載入預設簡報 PDF，請嘗試重新整理或改用下載檢視。');
        setPdfLoading(false);
      });

    return () => {
      cancelled = true;
      renderedSlideCacheRef.current = {};
      renderedThumbCacheRef.current = {};
      if (activeTask) {
        void activeTask.destroy().catch(() => {});
      }
      if (activeFallbackWorker) {
        activeFallbackWorker.destroy();
        activeFallbackWorker = null;
      }
      if (pdfDocRef.current) {
        releasePdfDoc(pdfDocRef.current);
        pdfDocRef.current = null;
      }
    };
  }, [post, effectiveSource, presetDeck, releasePdfDoc]);

  // Render active PDF page at high resolution on demand when navigating slides
  useEffect(() => {
    if (effectiveSource !== 'preset' || !presetDeck) return;
    const doc = pdfDocRef.current;
    if (!doc) return;

    const targetPage = activeIndex + 1;
    if (targetPage < 1 || targetPage > doc.numPages) return;

    const cacheKey = `${presetDeck.id}:${targetPage}`;
    if (renderedSlideCacheRef.current[cacheKey]) {
      setPdfSlides((prev) =>
        prev[targetPage]
          ? prev
          : {...prev, [targetPage]: renderedSlideCacheRef.current[cacheKey]},
      );
      return;
    }

    const slideRenderWidth =
      typeof window !== 'undefined' && window.innerWidth < 768 ? 1152 : 1440;
    let cancelled = false;
    void (async () => {
      const canvas = document.createElement('canvas');
      let pageRef: Awaited<ReturnType<typeof doc.getPage>> | null = null;
      try {
        const page = await doc.getPage(targetPage);
        pageRef = page;
        if (cancelled) return;
        const baseViewport = page.getViewport({scale: 1});
        const scale = slideRenderWidth / baseViewport.width;
        const viewport = page.getViewport({scale});
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        await page.render({canvas, canvasContext: ctx, viewport}).promise;
        if (cancelled) return;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        renderedSlideCacheRef.current[cacheKey] = dataUrl;
        setPdfSlides((prev) => ({...prev, [targetPage]: dataUrl}));
      } catch {
        // ignore transient page render cancellation
      } finally {
        canvas.width = 0;
        canvas.height = 0;
        pageRef?.cleanup?.();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [effectiveSource, presetDeck, activeIndex, pdfPageCount]);

  const generateDeck = useCallback(
    async (
      targetPost: JournalPost,
      style: AudienceStyle,
      countMode: SlideCountMode,
      forceRefresh = false,
    ) => {
      const cacheKey = `${targetPost.slug}::${style}::${countMode}`;
      if (!forceRefresh && cacheRef.current[cacheKey]) {
        setDeck(cacheRef.current[cacheKey]);
        setActiveIndex(0);
        setErrorMsg(null);
        setIsLoading(false);
        setIsEditingSlide(false);
        return;
      }

      if (isLoadingRef.current && !forceRefresh) {
        return;
      }

      if (!forceRefresh) {
        setDeck(null);
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 85000);

      isLoadingRef.current = true;
      setIsLoading(true);
      setErrorMsg(null);
      setIsEditingSlide(false);
      mainViewportRef.current?.scrollTo({top: 0, behavior: 'auto'});

      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) {
          throw new Error(
            '此功能僅限已登入之管理者使用，請先登入管理者帳號。',
          );
        }

        const response = await fetch('/api/ai/generate-slides', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            title: targetPost.title,
            summary: targetPost.summary,
            content: targetPost.content,
            author: targetPost.author,
            academicYear: targetPost.academicYear,
            category: formatCategoryDisplay(targetPost.category),
            publishedAt: targetPost.publishedAt,
            embedLabel: targetPost.embedLabel,
            audienceStyle: style,
            slideCountMode: countMode,
          }),
        });

        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          if (response.status >= 500) {
            throw new Error(
              `AI 雲端服務回應逾時或暫時忙碌（${response.status}），請點擊「再試一次」。`,
            );
          }
          throw new Error(
            '目前所在的靜態網址環境未啟用後端 AI 服務，請於 AI Studio 預覽或全端伺服器環境中使用 AI 生成簡報功能。',
          );
        }

        const payload = (await response.json()) as Partial<GeneratedArticleDeck> & {
          error?: string;
        };

        if (!response.ok || payload.error) {
          throw new Error(
            payload.error || `伺服器回應錯誤（${response.status}）`,
          );
        }

        if (!Array.isArray(payload.slides) || payload.slides.length === 0) {
          throw new Error('AI 未產生任何投影片，請點擊「重新生成」再試。');
        }

        const readyDeck: GeneratedArticleDeck = {
          deckTitle: payload.deckTitle || targetPost.title,
          deckSubtitle:
            payload.deckSubtitle ||
            targetPost.summary ||
            `${siteTitle} · 單篇教學精華簡報`,
          slides: payload.slides,
        };

        cacheRef.current[cacheKey] = readyDeck;
        setDeck(readyDeck);
        setActiveIndex(0);
      } catch (err: unknown) {
        if ((err as {name?: string})?.name === 'AbortError') {
          if (timedOut) {
            setErrorMsg('AI 生成簡報連線時間過長，請點擊「再試一次」。');
          }
          return;
        }
        setErrorMsg(
          err instanceof Error ? err.message : '生成簡報時發生錯誤，請稍後再試。',
        );
      } finally {
        clearTimeout(timeoutId);
        if (abortRef.current === controller) {
          isLoadingRef.current = false;
          setIsLoading(false);
        }
      }
    },
    [siteTitle],
  );

  const postSlug = post?.slug ?? '';

  // Restore cached AI deck if already generated for this combination, otherwise stay idle until user starts
  useEffect(() => {
    abortRef.current?.abort();
    isLoadingRef.current = false;
    setIsLoading(false);
    setErrorMsg(null);
    setIsEditingSlide(false);

    if (!postSlug || effectiveSource !== 'ai') {
      if (!postSlug) {
        setDeck(null);
      }
      return;
    }

    const cacheKey = `${postSlug}::${audienceStyle}::${slideCountMode}`;
    const cached = cacheRef.current[cacheKey];
    if (cached) {
      setDeck(cached);
      setActiveIndex(0);
    } else if (
      savedDeckRef.current &&
      savedDeckRef.current.postSlug === postSlug &&
      savedDeckRef.current.audienceStyle === audienceStyle &&
      savedDeckRef.current.slideCountMode === slideCountMode
    ) {
      const hydrated: GeneratedArticleDeck = {
        deckTitle: savedDeckRef.current.deckTitle,
        deckSubtitle: savedDeckRef.current.deckSubtitle,
        slides: savedDeckRef.current.slides,
      };
      cacheRef.current[cacheKey] = hydrated;
      setDeck(hydrated);
      setActiveIndex(0);
    } else {
      setDeck(null);
      setActiveIndex(0);
    }
  }, [postSlug, effectiveSource, audienceStyle, slideCountMode]);

  const isEnlargedView = isFullscreen || isStageExpanded || isStaticPresentation;

  // Measure unzoomed AI slide card so zooming uses exact layout dimensions for smooth panning
  useEffect(() => {
    if (!post || effectiveSource !== 'ai' || isEditingSlide || zoomScale !== 1) {
      return;
    }
    const el = slideCardRef.current;
    if (!el) return;
    const measure = () => {
      if (el.offsetWidth > 0 && el.offsetHeight > 0) {
        setSlideMetrics({width: el.offsetWidth, height: el.offsetHeight});
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [post, effectiveSource, isEditingSlide, zoomScale, activeIndex, deck, audienceStyle, isEnlargedView, showCornerQr]);

  // Reset zoom when switching to editing mode or viewport width changes drastically
  useEffect(() => {
    if (isEditingSlide) {
      setZoomScale(1);
    }
  }, [isEditingSlide]);

  useEffect(() => {
    if (zoomScale <= 1) return;
    const handleResize = () => {
      setZoomScale(1);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [zoomScale]);

  const handleZoomIn = useCallback(() => {
    if (zoomScale === 1 && slideCardRef.current) {
      const el = slideCardRef.current;
      if (el.offsetWidth > 0 && el.offsetHeight > 0) {
        setSlideMetrics({width: el.offsetWidth, height: el.offsetHeight});
      }
    }
    setZoomScale((prev) => {
      const next = ZOOM_STEPS.find((step) => step > prev + 0.01);
      return next ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
    });
  }, [zoomScale]);

  const handleZoomOut = useCallback(() => {
    setZoomScale((prev) => {
      const lower = [...ZOOM_STEPS].reverse().find((step) => step < prev - 0.01);
      return lower ?? ZOOM_STEPS[0];
    });
  }, []);

  const handleResetZoom = useCallback(() => {
    setZoomScale(1);
  }, []);

  // Track browser fullscreen state
  useEffect(() => {
    if (!post) return;
    const handleFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        setIsStageExpanded(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
    };
  }, [post]);

  const handleClose = useCallback(() => {
    setIsStageExpanded(false);
    setZoomScale(1);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    onCloseRef.current();
  }, []);

  const toggleEnlargedView = useCallback(() => {
    if (isStaticPresentation) {
      const target = stageContainerRef.current;
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      } else if (target?.requestFullscreen) {
        void target.requestFullscreen().catch(() => {});
      }
      return;
    }
    if (isEnlargedView) {
      setIsStageExpanded(false);
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
      return;
    }
    setIsStageExpanded(true);
    const target = stageContainerRef.current;
    if (target?.requestFullscreen) {
      void target.requestFullscreen().catch(() => {
        // iOS Safari & embedded preview frames fall back cleanly to CSS enlarged stage
      });
    }
  }, [isStaticPresentation, isEnlargedView]);

  const enterStaticPresentation = useCallback(() => {
    setIsEditingSlide(false);
    setZoomScale(1);
    setPresentationMode('static-presentation');
    setIsStageExpanded(true);
  }, []);

  const enterWorkbenchMode = useCallback(() => {
    if (!canManageDeck) return;
    setPresentationMode('workbench');
    setIsStageExpanded(false);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }, [canManageDeck]);

  const totalSlides =
    effectiveSource === 'preset'
      ? pdfPageCount || presetDeck?.slides.length || 0
      : deck?.slides.length ?? 0;

  const goToSlide = useCallback(
    (nextIdx: number) => {
      if (totalSlides === 0) return;
      const bounded = Math.max(0, Math.min(totalSlides - 1, nextIdx));
      setActiveIndex(bounded);
      setIsEditingSlide(false);
      setErrorMsg(null);
    },
    [totalSlides],
  );

  // Keyboard navigation & zoom
  useEffect(() => {
    if (!post) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditableField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (e.key === 'Escape') {
        e.stopPropagation();
        if (isEditingSlide) {
          setIsEditingSlide(false);
        } else if (zoomScale > 1) {
          setZoomScale(1);
        } else if (isEnlargedView) {
          setIsStageExpanded(false);
          if (document.fullscreenElement) {
            void document.exitFullscreen().catch(() => {});
          }
        } else {
          handleClose();
        }
        return;
      }

      if (inEditableField || totalSlides === 0) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        goToSlide(activeIndex + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goToSlide(activeIndex - 1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        handleResetZoom();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    post,
    isEditingSlide,
    zoomScale,
    isEnlargedView,
    totalSlides,
    activeIndex,
    goToSlide,
    handleClose,
    handleZoomIn,
    handleZoomOut,
    handleResetZoom,
  ]);

  const updateCurrentSlide = useCallback(
    (patch: Partial<ArticleSlideItem>) => {
      if (!post) return;
      setDeck((prev) => {
        if (!prev) return prev;
        const nextSlides = prev.slides.map((s, idx) =>
          idx === activeIndex ? {...s, ...patch} : s,
        );
        const updated = {...prev, slides: nextSlides};
        cacheRef.current[`${post.slug}::${audienceStyle}::${slideCountMode}`] =
          updated;
        return updated;
      });
    },
    [post, activeIndex, audienceStyle, slideCountMode],
  );

  const handleDownloadPdf = useCallback(async () => {
    if (!post || isExportingPdf) return;
    if (effectiveSource === 'preset' && presetDeck) {
      const link = document.createElement('a');
      link.href = presetDeck.pdfUrl;
      link.download = presetDeck.downloadFileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }
    if (!deck) return;
    setIsExportingPdf(true);
    try {
      const {exportArticleDeckPdf} = await import('../utils/slideDeckExport');
      await exportArticleDeckPdf(
        deck,
        post,
        siteTitle,
        qrDataUrl,
        audienceStyle,
      );
    } finally {
      setIsExportingPdf(false);
    }
  }, [
    post,
    isExportingPdf,
    effectiveSource,
    presetDeck,
    deck,
    siteTitle,
    qrDataUrl,
    audienceStyle,
  ]);

  const handleSaveToArticle = useCallback(async () => {
    if (!post || !deck || !onSaveDeckToArticle || isSavingDeck || isLoading) {
      return;
    }
    setIsSavingDeck(true);
    setSaveError(null);
    setSaveFeedback(null);
    try {
      await onSaveDeckToArticle(post, deck, audienceStyle, slideCountMode);
      setSaveFeedback('已放進文章！之後可從文章按「簡報模式」單獨放大報告。');
    } catch (err: unknown) {
      setSaveError(
        err instanceof Error ? err.message : '放進文章失敗，請稍後再試。',
      );
    } finally {
      setIsSavingDeck(false);
    }
  }, [
    post,
    deck,
    onSaveDeckToArticle,
    isSavingDeck,
    isLoading,
    audienceStyle,
    slideCountMode,
  ]);

  const handleRemoveFromArticle = useCallback(async () => {
    if (!post || !onRemoveDeckFromArticle || isRemovingDeck || isSavingDeck) {
      return;
    }
    setIsRemovingDeck(true);
    setSaveError(null);
    setSaveFeedback(null);
    try {
      await onRemoveDeckFromArticle(post);
      setSaveFeedback('已從文章移除附加簡報。');
    } catch (err: unknown) {
      setSaveError(
        err instanceof Error ? err.message : '移除文章簡報失敗，請稍後再試。',
      );
    } finally {
      setIsRemovingDeck(false);
    }
  }, [post, onRemoveDeckFromArticle, isRemovingDeck, isSavingDeck]);

  const handleStageTouchStart = useCallback(
    (e: React.TouchEvent) => {
      e.stopPropagation();
      if (zoomScale > 1 || isEditingSlide || e.touches.length !== 1) {
        touchSwipeStartRef.current = null;
        return;
      }
      touchSwipeStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
    },
    [zoomScale, isEditingSlide],
  );

  const handleStageTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      e.stopPropagation();
      const start = touchSwipeStartRef.current;
      touchSwipeStartRef.current = null;
      if (!start || zoomScale > 1 || isEditingSlide) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        if (dx < 0) {
          goToSlide(activeIndex + 1);
        } else {
          goToSlide(activeIndex - 1);
        }
      }
    },
    [zoomScale, isEditingSlide, activeIndex, goToSlide],
  );

  if (!post) return null;

  const currentSlide = deck?.slides[activeIndex] ?? null;
  const normalizedCover = normalizeDriveImageUrl(
    resolvePostCoverImageUrl(post),
  );
  const hasCover = Boolean(normalizedCover && !coverBroken);
  const categoryText = formatCategoryDisplay(post.category);
  const activePresetPage = activeIndex + 1;
  const activePresetSlideMeta = presetDeck?.slides[activeIndex];
  const activePresetImage = pdfSlides[activePresetPage] || '';
  const activeCountMeta =
    SLIDE_COUNT_OPTIONS.find((opt) => opt.id === slideCountMode) ||
    SLIDE_COUNT_OPTIONS[1];

  const isAttachedToPost = Boolean(savedDeck && savedDeck.postSlug === post.slug);
  const isCurrentDeckSyncedToPost = Boolean(
    isAttachedToPost &&
      deck &&
      savedDeck &&
      savedDeck.audienceStyle === audienceStyle &&
      savedDeck.slideCountMode === slideCountMode &&
      savedDeck.deckTitle === deck.deckTitle &&
      savedDeck.deckSubtitle === deck.deckSubtitle &&
      JSON.stringify(savedDeck.slides) === JSON.stringify(deck.slides),
  );

  const showToolbarActions =
    effectiveSource === 'preset'
      ? Boolean(presetDeck && !pdfError)
      : Boolean(currentSlide && !isLoading);

  return (
    <div
      ref={stageContainerRef}
      role="dialog"
      aria-modal="true"
      aria-label={isStaticPresentation ? '靜態簡報模式' : '期刊簡報投影工作台'}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[75] bg-[#F4EFE6] text-stone-800 flex flex-col overflow-hidden"
    >
      {/* Top Soft Editorial Studio / Presenter Bar */}
      <header
        className={`px-3.5 sm:px-6 ${
          isEnlargedView ? 'py-2' : 'py-2.5 sm:py-3'
        } bg-[#FAF7F2] border-b border-stone-200/70 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2 shrink-0`}
      >
        {/* Title Row + Close on Mobile */}
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                isStaticPresentation
                  ? 'bg-[#E6EFEA] text-[#3E6B5C]'
                  : 'bg-[#E8EFF6] text-[#355C7D]'
              }`}
            >
              <Presentation className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-stone-800 min-w-0">
              <span className="shrink-0">
                {isStaticPresentation
                  ? '簡報模式'
                  : effectiveSource === 'preset'
                    ? '期刊簡報投影'
                    : 'AI 簡報工作台'}
              </span>
              {isStaticPresentation && (
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#E6EFEA] text-[#3E6B5C] shrink-0">
                  靜態報告
                </span>
              )}
              <span aria-hidden="true" className="text-stone-300">
                ·
              </span>
              <span className="font-normal text-stone-500 truncate max-w-[165px] sm:max-w-[300px]">
                {post.title}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="xl:hidden px-3 py-1.5 rounded-xl bg-stone-200/65 hover:bg-stone-300/70 text-stone-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>{isStaticPresentation ? '結束簡報' : '返回'}</span>
          </button>
        </div>

        {/* Mode, Page-Count & Action Controls */}
        <div className="flex flex-wrap items-center justify-between xl:justify-end gap-2 max-w-full">
          {!isEnlargedView && !isStaticPresentation && canManageDeck && (
            <div className="flex flex-wrap items-center gap-2 max-w-full">
              {presetDeck && (
                <div
                  className="flex items-center gap-1 p-1 rounded-2xl bg-[#EAE3D7]/75"
                  role="group"
                  aria-label="簡報來源切換"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setViewSource('preset');
                      setActiveIndex(0);
                      setIsEditingSlide(false);
                    }}
                    className={`px-2.5 py-1.5 text-xs rounded-xl transition-all whitespace-nowrap ${
                      effectiveSource === 'preset'
                        ? 'bg-white text-[#355C7D] font-semibold shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    精選圖文 ({presetDeck.slides.length}頁)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewSource('ai');
                      setActiveIndex(0);
                    }}
                    className={`px-2.5 py-1.5 text-xs rounded-xl transition-all whitespace-nowrap ${
                      effectiveSource === 'ai'
                        ? 'bg-white text-[#355C7D] font-semibold shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    AI 生成文字版
                  </button>
                </div>
              )}

              {effectiveSource === 'ai' && (
                <>
                  <div
                    className="flex items-center gap-1 p-1 rounded-2xl bg-[#EAE3D7]/75 overflow-x-auto max-w-full"
                    role="group"
                    aria-label="簡報整理風格"
                  >
                    {STYLE_OPTIONS.map((opt) => {
                      const active = audienceStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isLoading}
                          onClick={() => {
                            setAudienceStyle(opt.id);
                            setShowNotes(opt.id === 'co-prep');
                          }}
                          title={opt.hint}
                          className={`px-3 py-1.5 text-xs rounded-xl transition-all whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-white text-[#355C7D] font-semibold shadow-xs'
                              : 'text-stone-600 hover:text-stone-900'
                          } disabled:opacity-60`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    className="flex items-center gap-1 p-1 rounded-2xl bg-[#EAE3D7]/75 overflow-x-auto max-w-full"
                    role="group"
                    aria-label="AI 產出頁數模式"
                  >
                    <span className="hidden sm:inline pl-2 pr-1 text-[11px] font-medium text-stone-500 shrink-0">
                      頁數
                    </span>
                    {SLIDE_COUNT_OPTIONS.map((opt) => {
                      const active = slideCountMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isLoading}
                          onClick={() => setSlideCountMode(opt.id)}
                          title={opt.hint}
                          className={`px-2.5 py-1.5 text-xs rounded-xl transition-all whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-white text-[#3E6B5C] font-semibold shadow-xs'
                              : 'text-stone-600 hover:text-stone-900'
                          } disabled:opacity-60`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Utility Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {!isStaticPresentation &&
              canManageDeck &&
              effectiveSource === 'ai' &&
              (deck || errorMsg) && (
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() =>
                    void generateDeck(post, audienceStyle, slideCountMode, true)
                  }
                  title="重新呼叫 AI 整理此篇期刊簡報"
                  className="px-2.5 py-1.5 rounded-xl bg-white/75 hover:bg-white text-xs font-medium text-stone-700 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shadow-2xs"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#355C7D] ${
                      isLoading ? 'animate-spin' : ''
                    }`}
                  />
                  <span className="hidden sm:inline">重新生成</span>
                </button>
              )}

            {showToolbarActions && (
              <>
                <div
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-white/85 ring-1 ring-stone-200/70 shadow-2xs"
                  role="group"
                  aria-label="簡報顯示縮放"
                >
                  <button
                    type="button"
                    disabled={zoomScale <= 1 || isEditingSlide}
                    onClick={handleZoomOut}
                    title="縮小簡報"
                    aria-label="縮小簡報"
                    className="p-1.5 rounded-lg text-stone-700 hover:bg-stone-100 disabled:opacity-35 transition-colors"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={isEditingSlide}
                    onClick={() =>
                      zoomScale > 1 ? handleResetZoom() : handleZoomIn()
                    }
                    title={
                      zoomScale > 1 ? '點選恢復 100%' : '點選放大至 125%'
                    }
                    className={`px-1.5 py-1 rounded-lg text-[11px] font-mono-tabular font-semibold transition-colors min-w-[44px] text-center ${
                      zoomScale > 1
                        ? 'bg-[#E8EFF6] text-[#355C7D]'
                        : 'text-stone-600 hover:bg-stone-100'
                    } disabled:opacity-40`}
                  >
                    {Math.round(zoomScale * 100)}%
                  </button>
                  <button
                    type="button"
                    disabled={
                      zoomScale >= ZOOM_STEPS[ZOOM_STEPS.length - 1] ||
                      isEditingSlide
                    }
                    onClick={handleZoomIn}
                    title="放大簡報"
                    aria-label="放大簡報"
                    className="p-1.5 rounded-lg text-stone-700 hover:bg-stone-100 disabled:opacity-35 transition-colors"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>

                {!isStaticPresentation &&
                  canManageDeck &&
                  effectiveSource === 'ai' && (
                    <button
                      type="button"
                      onClick={() => setIsEditingSlide((v) => !v)}
                      title={isEditingSlide ? '完成微調' : '微調此頁'}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        isEditingSlide
                          ? 'bg-[#355C7D] text-white font-semibold shadow-xs'
                          : 'bg-white/75 hover:bg-white text-stone-700 shadow-2xs'
                      }`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">
                        {isEditingSlide ? '完成微調' : '微調此頁'}
                      </span>
                    </button>
                  )}

                {effectiveSource === 'ai' && (
                  <button
                    type="button"
                    onClick={() => setShowNotes((v) => !v)}
                    title="切換顯示講稿"
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      showNotes
                        ? 'bg-[#E6EFEA] text-[#3E6B5C] font-semibold'
                        : 'bg-white/75 hover:bg-white text-stone-600 shadow-2xs'
                    }`}
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span className="hidden lg:inline">講稿</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowCornerQr((v) => !v)}
                  title="切換顯示文章 QR Code"
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    showCornerQr
                      ? 'bg-[#E8EFF6] text-[#355C7D] font-semibold'
                      : 'bg-white/75 hover:bg-white text-stone-600 shadow-2xs'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">文章 QR</span>
                </button>

                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => void handleDownloadPdf()}
                  title={effectiveSource === 'preset' ? '下載原版 PDF' : '匯出 PDF'}
                  className="px-2.5 py-1.5 rounded-xl bg-white/75 hover:bg-white text-xs font-medium text-stone-700 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shadow-2xs"
                >
                  <Download className="w-3.5 h-3.5 text-[#355C7D]" />
                  <span className="hidden sm:inline">
                    {isExportingPdf
                      ? '匯出中...'
                      : effectiveSource === 'preset'
                        ? '下載原版 PDF'
                        : '匯出 PDF'}
                  </span>
                </button>

                {!isStaticPresentation &&
                  canManageDeck &&
                  effectiveSource === 'ai' &&
                  onSaveDeckToArticle && (
                    <button
                      type="button"
                      disabled={isSavingDeck || isLoading}
                      onClick={() => void handleSaveToArticle()}
                      title={
                        isCurrentDeckSyncedToPost
                          ? '此簡報已放進文章，點按可再次同步'
                          : '將這份 AI 生成簡報直接儲存並放進文章，方便現場一鍵開啟簡報模式'
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs disabled:opacity-55 ${
                        isCurrentDeckSyncedToPost
                          ? 'bg-[#E6EFEA] text-[#2F594B] ring-1 ring-[#3E6B5C]/30 hover:bg-[#DCE8E2]'
                          : 'bg-[#3E6B5C] hover:bg-[#2F574A] text-white'
                      }`}
                    >
                      {isSavingDeck ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isCurrentDeckSyncedToPost ? (
                        <BookmarkCheck className="w-3.5 h-3.5" />
                      ) : (
                        <BookmarkPlus className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isSavingDeck
                          ? '儲存中...'
                          : isCurrentDeckSyncedToPost
                            ? '已放進文章'
                            : isAttachedToPost
                              ? '更新文章簡報'
                              : '放進文章'}
                      </span>
                    </button>
                  )}

                {!isStaticPresentation && (
                  <button
                    type="button"
                    onClick={enterStaticPresentation}
                    title="直接進入靜態簡報模式單獨放大報告"
                    className="inline-flex px-2.5 py-1.5 rounded-xl text-xs font-semibold items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs bg-[#355C7D] hover:bg-[#2B4B68] text-white"
                  >
                    <Presentation className="w-3.5 h-3.5" />
                    <span>簡報模式</span>
                  </button>
                )}

                {isStaticPresentation && (
                  <button
                    type="button"
                    onClick={toggleEnlargedView}
                    title={isFullscreen ? '退出全螢幕' : '切換瀏覽器全螢幕'}
                    className="hidden sm:inline-flex px-2.5 py-1.5 rounded-xl text-xs font-medium items-center gap-1.5 transition-colors whitespace-nowrap shadow-2xs bg-white/85 hover:bg-white text-stone-700"
                  >
                    {isFullscreen ? (
                      <>
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>退出全螢幕</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>全螢幕</span>
                      </>
                    )}
                  </button>
                )}

                {!isStaticPresentation && (
                  <button
                    type="button"
                    onClick={toggleEnlargedView}
                    title={isEnlargedView ? '縮小回工作台' : '放大檢視簡報'}
                    className={`inline-flex px-2.5 py-1.5 rounded-xl text-xs font-medium items-center gap-1.5 transition-colors whitespace-nowrap shadow-2xs ${
                      isEnlargedView
                        ? 'bg-[#355C7D] text-white font-semibold'
                        : 'bg-white/85 hover:bg-white text-stone-700'
                    }`}
                  >
                    {isEnlargedView ? (
                      <>
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>退出放大</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>放大檢視</span>
                      </>
                    )}
                  </button>
                )}

                {isStaticPresentation && canManageDeck && (
                  <button
                    type="button"
                    onClick={enterWorkbenchMode}
                    title="切換至編修工作台重新生成或微調簡報內容"
                    className="inline-flex px-2.5 py-1.5 rounded-xl bg-white/85 hover:bg-white text-xs font-medium text-stone-700 items-center gap-1.5 transition-colors whitespace-nowrap shadow-2xs"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#355C7D]" />
                    <span className="hidden sm:inline">編修工作台</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={handleClose}
              className={`hidden xl:inline-flex px-3 py-1.5 rounded-xl text-xs font-semibold items-center gap-1.5 transition-colors whitespace-nowrap ml-1 ${
                isStaticPresentation
                  ? 'bg-stone-800 hover:bg-stone-900 text-white'
                  : 'bg-stone-200/70 hover:bg-stone-300/75 text-stone-700'
              }`}
            >
              <X className="w-3.5 h-3.5" />
              <span>{isStaticPresentation ? '結束簡報' : '返回'}</span>
            </button>
          </div>
        </div>
      </header>

      {(saveFeedback || saveError) && !isStaticPresentation && (
        <div
          role="status"
          className={`px-4 sm:px-6 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border-b shrink-0 ${
            saveError
              ? 'bg-rose-50 text-rose-800 border-rose-200'
              : 'bg-[#E6EFEA] text-[#264A3E] border-[#C9DED3]'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {saveError ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            ) : (
              <BookmarkCheck className="w-4 h-4 shrink-0 text-[#3E6B5C]" />
            )}
            <span>{saveError || saveFeedback}</span>
          </div>
          <div className="flex items-center gap-2">
            {!saveError && currentSlide && (
              <button
                type="button"
                onClick={enterStaticPresentation}
                className="px-2.5 py-1 rounded-lg bg-[#355C7D] hover:bg-[#2B4B68] text-white font-semibold inline-flex items-center gap-1 transition-colors"
              >
                <Presentation className="w-3.5 h-3.5" />
                <span>立即開啟簡報模式</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSaveFeedback(null);
                setSaveError(null);
              }}
              className="p-1 rounded-md hover:bg-black/5"
              aria-label="關閉提示"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Studio Body */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Preset PDF Filmstrip Sidebar */}
        {effectiveSource === 'preset' &&
          presetDeck &&
          !isEnlargedView &&
          !pdfError && (
            <aside
              aria-label="簡報頁面縮圖目錄"
              className="lg:w-64 shrink-0 bg-[#EFE9DF]/65 border-b lg:border-b-0 lg:border-r border-stone-200/65 p-2.5 sm:p-3.5 flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-y-auto"
            >
              {Array.from(
                {length: pdfPageCount || presetDeck.slides.length},
                (_, idx) => {
                  const pageNum = idx + 1;
                  const meta = presetDeck.slides[idx];
                  const thumbUrl = pdfThumbs[pageNum];
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => goToSlide(idx)}
                      className={`min-w-[164px] lg:min-w-0 w-auto lg:w-full text-left p-2 rounded-2xl transition-all shrink-0 space-y-1.5 ${
                        isActive
                          ? 'bg-white shadow-sm ring-1 ring-[#355C7D]/25'
                          : 'bg-white/45 hover:bg-white/80'
                      }`}
                    >
                      <div className="aspect-[16/9] w-full rounded-xl overflow-hidden bg-stone-100 flex items-center justify-center">
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={`第 ${pageNum} 頁縮圖`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <FileText className="w-5 h-5 text-stone-300" />
                        )}
                      </div>
                      <div className="flex items-start gap-1.5 px-1">
                        <span
                          className={`text-[11px] font-mono-tabular shrink-0 ${
                            isActive
                              ? 'text-[#355C7D] font-bold'
                              : 'text-stone-400'
                          }`}
                        >
                          {String(pageNum).padStart(2, '0')}
                        </span>
                        <span
                          className={`text-[11px] line-clamp-2 leading-snug ${
                            isActive
                              ? 'font-semibold text-stone-800'
                              : 'font-medium text-stone-600'
                          }`}
                        >
                          {meta?.title || `第 ${pageNum} 頁`}
                        </span>
                      </div>
                    </button>
                  );
                },
              )}
            </aside>
          )}

        {/* AI Generated Slide Filmstrip Sidebar */}
        {effectiveSource === 'ai' && !isEnlargedView && deck && !isLoading && (
          <aside
            aria-label="投影片頁面目錄"
            className="lg:w-64 shrink-0 bg-[#EFE9DF]/65 border-b lg:border-b-0 lg:border-r border-stone-200/65 p-2.5 sm:p-3.5 flex lg:flex-col gap-2 overflow-x-auto lg:overflow-y-auto"
          >
            {deck.slides.map((slide, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={`${idx}-${slide.heading}`}
                  type="button"
                  onClick={() => goToSlide(idx)}
                  className={`min-w-[164px] lg:min-w-0 w-auto lg:w-full text-left px-3 py-2.5 rounded-2xl transition-all shrink-0 ${
                    isActive
                      ? 'bg-white shadow-sm ring-1 ring-[#355C7D]/20'
                      : 'bg-white/45 hover:bg-white/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular mb-1">
                    <span
                      className={
                        isActive
                          ? audienceStyle === 'co-prep'
                            ? 'text-[#3E6B5C] font-bold'
                            : 'text-[#355C7D] font-bold'
                          : 'text-stone-400'
                      }
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-[10px] text-stone-400 truncate">
                      {slide.kicker}
                    </span>
                  </div>
                  <div
                    className={`text-xs line-clamp-2 leading-snug ${
                      isActive
                        ? 'font-semibold text-stone-800'
                        : 'font-medium text-stone-600'
                    }`}
                  >
                    {slide.heading}
                  </div>
                </button>
              );
            })}
          </aside>
        )}

        {/* Center Projector Viewport */}
        <main
          ref={mainViewportRef}
          onTouchStart={handleStageTouchStart}
          onTouchEnd={handleStageTouchEnd}
          className="flex-1 min-w-0 min-h-0 flex flex-col justify-start lg:justify-between p-3.5 pb-8 sm:p-6 lg:p-8 overflow-y-auto overscroll-contain"
        >
          {effectiveSource === 'preset' && presetDeck ? (
            pdfError ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center max-w-lg mx-auto space-y-4 py-12">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 ring-1 ring-rose-200 flex items-center justify-center text-rose-600">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <p className="text-sm text-stone-600 leading-relaxed">
                  {pdfError}
                </p>
                <a
                  href={presetDeck.pdfUrl}
                  download={presetDeck.downloadFileName}
                  className="px-4 py-2 rounded-xl bg-[#355C7D] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>直接下載原版 PDF</span>
                </a>
              </div>
            ) : (
              <div
                className={`w-full ${
                  isEnlargedView ? 'max-w-7xl' : 'max-w-6xl'
                } mx-auto flex flex-col justify-start lg:flex-1 lg:min-h-0 lg:justify-center gap-3.5 sm:gap-4`}
              >
                <div
                  className={`relative rounded-3xl bg-white ring-1 ring-stone-200/70 shadow-[0_18px_48px_-18px_rgba(68,54,39,0.12)] w-full shrink-0 ${
                    zoomScale > 1
                      ? 'overflow-auto overscroll-contain max-h-[70dvh] sm:max-h-[76dvh]'
                      : 'overflow-hidden'
                  }`}
                >
                  <div
                    className="relative aspect-[16/9] flex items-center justify-center"
                    style={
                      zoomScale > 1
                        ? {width: `${Math.round(zoomScale * 100)}%`}
                        : {width: '100%'}
                    }
                  >
                    {activePresetImage ? (
                      <img
                        src={activePresetImage}
                        alt={
                          activePresetSlideMeta?.title ||
                          `第 ${activePresetPage} 頁簡報`
                        }
                        className="w-full h-full object-contain bg-[#FAF7F2]"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-3 text-stone-500">
                        <Loader2 className="w-7 h-7 animate-spin text-[#355C7D]" />
                        <span className="text-xs sm:text-sm">
                          {pdfLoading
                            ? '正在載入精選圖文簡報...'
                            : `正在繪製第 ${activePresetPage} 頁投影片...`}
                        </span>
                      </div>
                    )}

                    {showCornerQr && qrDataUrl && (
                      <div className="hidden sm:block absolute bottom-4 right-4 bg-white ring-1 ring-stone-200/80 rounded-2xl p-2.5 text-center shadow-lg w-32 sm:w-36 space-y-1">
                        <img
                          src={qrDataUrl}
                          alt="文章原文 QR Code"
                          className="w-24 h-24 sm:w-28 sm:h-28 mx-auto object-contain"
                        />
                        <div className="text-[10px] font-semibold text-[#355C7D]">
                          掃碼看文章原文
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <div className="flex-1 bg-white/80 rounded-2xl px-4 py-2.5 text-xs sm:text-sm text-stone-600 leading-relaxed min-w-0 shadow-2xs">
                    <span className="font-semibold text-[#355C7D] mr-2">
                      第 {String(activePresetPage).padStart(2, '0')} 頁：
                    </span>
                    <span className="font-semibold text-stone-800">
                      {activePresetSlideMeta?.title || presetDeck.deckTitle}
                    </span>
                    {activePresetSlideMeta?.subtitle && (
                      <span className="text-stone-500 ml-2 hidden md:inline">
                        — {activePresetSlideMeta.subtitle}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={activeIndex <= 0}
                      onClick={() => goToSlide(activeIndex - 1)}
                      className="px-3.5 py-2 rounded-xl bg-white/85 hover:bg-white text-xs font-semibold text-stone-700 inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors shadow-2xs"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>上一頁</span>
                    </button>
                    <span className="px-2.5 text-xs font-mono-tabular text-stone-500 font-semibold">
                      {String(activePresetPage).padStart(2, '0')} /{' '}
                      {String(totalSlides).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      disabled={activeIndex >= totalSlides - 1}
                      onClick={() => goToSlide(activeIndex + 1)}
                      className="px-3.5 py-2 rounded-xl bg-[#355C7D] hover:bg-[#2B4B68] text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors shadow-2xs"
                    >
                      <span>下一頁</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )
          ) : isLoading ? (
            <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4 py-12">
              <div className="w-14 h-14 rounded-3xl bg-white shadow-sm ring-1 ring-stone-200/70 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-[#355C7D] animate-spin" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-editorial text-xl font-bold text-stone-800">
                  {audienceStyle === 'co-prep'
                    ? `正在整理共備說課手冊（${activeCountMeta.rangeText}）`
                    : `正在編排現場投影簡報（${activeCountMeta.rangeText}）`}
                </h3>
                <p className="text-sm text-stone-500 leading-relaxed">
                  {audienceStyle === 'co-prep'
                    ? `正在剖析「${post.title}」的教材脈絡、學生迷思概念與關鍵提問...`
                    : `正在提煉「${post.title}」的核心重點，編排成柔和好讀的 ${activeCountMeta.label}簡報...`}
                </p>
              </div>
            </div>
          ) : errorMsg ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center max-w-lg mx-auto space-y-4 py-12">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 ring-1 ring-rose-200 flex items-center justify-center text-rose-600">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-stone-800">
                  無法自動生成簡報
                </h3>
                <p className="text-sm text-stone-600 leading-relaxed">
                  {errorMsg}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    void generateDeck(post, audienceStyle, slideCountMode, true)
                  }
                  className="px-4 py-2 rounded-xl bg-[#355C7D] text-white text-xs font-semibold hover:bg-[#2B4B68] inline-flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>再試一次</span>
                </button>
                {deck && (
                  <button
                    type="button"
                    onClick={() => setErrorMsg(null)}
                    className="px-4 py-2 rounded-xl bg-white text-stone-700 ring-1 ring-stone-200 text-xs font-semibold hover:bg-stone-50 transition-colors"
                  >
                    繼續檢視目前簡報
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl bg-stone-200/70 text-stone-700 text-xs font-medium hover:bg-stone-300/70 transition-colors"
                >
                  返回
                </button>
              </div>
            </div>
          ) : currentSlide && deck ? (
            <div
              className={`w-full ${
                isEnlargedView ? 'max-w-7xl' : 'max-w-6xl'
              } mx-auto flex flex-col justify-start lg:flex-1 lg:min-h-0 lg:justify-center gap-3.5 sm:gap-4 pb-2`}
            >
              {/* 16:9 Slide Canvas */}
              {isEditingSlide ? (
                <div className="bg-[#FAF7F2] text-stone-800 rounded-3xl ring-1 ring-stone-200/75 shadow-[0_18px_48px_-18px_rgba(68,54,39,0.12)] p-5 sm:p-8 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-stone-200/80">
                    <div className="text-sm font-bold text-[#355C7D]">
                      微調第 {activeIndex + 1} 頁投影片內容
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsEditingSlide(false)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#355C7D] hover:bg-[#2B4B68] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>套用預覽</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-stone-700">
                        段落標籤
                      </label>
                      <input
                        type="text"
                        value={currentSlide.kicker}
                        onChange={(e) =>
                          updateCurrentSlide({kicker: e.target.value})
                        }
                        className="w-full px-3.5 py-2 text-sm bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-[#355C7D]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-stone-700">
                        投影片標題
                      </label>
                      <input
                        type="text"
                        value={currentSlide.heading}
                        onChange={(e) =>
                          updateCurrentSlide({heading: e.target.value})
                        }
                        className="w-full px-3.5 py-2 text-sm bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-[#355C7D]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-stone-700">
                      投影重點條列（每行一條）
                    </label>
                    <textarea
                      rows={5}
                      value={currentSlide.bullets.join('\n')}
                      onChange={(e) =>
                        updateCurrentSlide({
                          bullets: e.target.value
                            .split('\n')
                            .map((line) => line.trim()),
                        })
                      }
                      className="w-full px-3.5 py-2 text-sm bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-[#355C7D]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-stone-700">
                        教學亮點／提問框（選填）
                      </label>
                      <input
                        type="text"
                        value={currentSlide.highlightBox}
                        onChange={(e) =>
                          updateCurrentSlide({highlightBox: e.target.value})
                        }
                        className="w-full px-3.5 py-2 text-sm bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-[#355C7D]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-stone-700">
                        講者備忘講稿
                      </label>
                      <input
                        type="text"
                        value={currentSlide.speakerNotes}
                        onChange={(e) =>
                          updateCurrentSlide({speakerNotes: e.target.value})
                        }
                        className="w-full px-3.5 py-2 text-sm bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-[#355C7D]"
                      />
                    </div>
                  </div>
                </div>
              ) : (() => {
                const isCoverSlide =
                  activeIndex === 0 || currentSlide.slideType === 'cover';
                const aiSlideElement = isCoverSlide ? (
                  /* Cover Slide Layout: Warm soft parchment wash */
                  <section
                    ref={slideCardRef}
                    className="relative w-full h-full shrink-0 rounded-3xl ring-1 ring-stone-200/75 bg-gradient-to-br from-[#FAF6EE] via-[#F7F3EA] to-[#EFE8DB] text-stone-800 shadow-[0_18px_48px_-18px_rgba(68,54,39,0.12)] overflow-hidden sm:min-h-[480px] lg:aspect-[16/9] flex flex-col justify-between gap-4 p-6 sm:p-10 lg:p-12"
                  >
                  {hasCover && (
                    <div aria-hidden="true" className="absolute inset-0">
                      <img
                        src={normalizedCover}
                        alt=""
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() => setCoverBroken(true)}
                        className="w-full h-full object-cover object-center opacity-15"
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-[#FAF6EE] via-[#FAF6EE]/92 to-[#F7F3EA]/75" />
                    </div>
                  )}

                  <div className="relative z-10 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-[#476589] font-semibold">
                    <span>{siteTitle}</span>
                    <span aria-hidden="true" className="text-stone-300">
                      ·
                    </span>
                    <span className="font-mono-tabular text-stone-500 font-medium">
                      {post.academicYear}
                    </span>
                    {categoryText && (
                      <>
                        <span aria-hidden="true" className="text-stone-300">
                          ·
                        </span>
                        <span className="text-stone-500 font-normal">
                          {categoryText}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center my-auto py-4">
                    <div
                      className={`${
                        showCornerQr && qrDataUrl
                          ? 'lg:col-span-8'
                          : 'lg:col-span-12'
                      } space-y-4`}
                    >
                      <h1 className="font-editorial text-2xl sm:text-4xl lg:text-[42px] font-bold text-stone-800 leading-[1.26] text-balance">
                        {deck.deckTitle || currentSlide.heading}
                      </h1>
                      <p className="text-base sm:text-lg text-stone-600 leading-relaxed max-w-3xl">
                        {deck.deckSubtitle}
                      </p>

                      {currentSlide.bullets.filter(Boolean).length > 0 && (
                        <ul className="pt-2 space-y-2.5">
                          {currentSlide.bullets
                            .filter(Boolean)
                            .slice(0, 4)
                            .map((item, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-2.5 text-sm sm:text-base text-stone-700"
                              >
                                <span
                                  aria-hidden="true"
                                  className="mt-2 w-2 h-2 rounded-full bg-[#6B8E78] shrink-0"
                                />
                                <span>{item}</span>
                              </li>
                            ))}
                        </ul>
                      )}
                    </div>

                    {showCornerQr && qrDataUrl && (
                      <div className="lg:col-span-4 flex justify-start lg:justify-end">
                        <div className="bg-white/95 rounded-2xl ring-1 ring-stone-200/70 p-3 sm:p-3.5 text-center shadow-sm w-36 sm:w-48 space-y-1.5 sm:space-y-2">
                          <img
                            src={qrDataUrl}
                            alt={`掃碼開啟「${post.title}」`}
                            className="w-28 h-28 sm:w-40 sm:h-40 mx-auto object-contain"
                          />
                          <div className="text-[11px] font-semibold text-[#355C7D]">
                            掃碼閱讀期刊原文
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <footer className="relative z-10 pt-4 border-t border-stone-200/75 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-stone-500">
                    <div>
                      撰稿與彙整：{post.author || 'Pes'} · {post.publishedAt}
                    </div>
                    <div className="font-mono-tabular font-semibold text-[#355C7D]">
                      01 / {String(totalSlides).padStart(2, '0')}
                    </div>
                  </footer>
                </section>
              ) : audienceStyle === 'teaching' ? (
                  /* Stage Projection Content Slide: Gentle warm ivory canvas, large calm typography, soft muted badges */
                  <section
                    ref={slideCardRef}
                    className="relative w-full h-full shrink-0 rounded-3xl ring-1 ring-stone-200/75 bg-gradient-to-b from-[#FFFFFF] to-[#FAF7F1] text-stone-800 shadow-[0_18px_48px_-18px_rgba(68,54,39,0.12)] overflow-hidden sm:min-h-[480px] lg:aspect-[16/9] flex flex-col justify-between gap-4 p-6 sm:p-10 lg:p-14"
                  >
                  <div className="space-y-3 pb-5 border-b border-stone-200/70">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="w-5 h-1 rounded-full bg-[#7C9885]"
                        />
                        <span className="text-xs sm:text-sm font-semibold tracking-wide text-[#476589]">
                          {currentSlide.kicker}
                        </span>
                      </div>
                      <span className="text-xs font-mono-tabular text-stone-400">
                        現場投影 · {post.academicYear}
                      </span>
                    </div>
                    <h2 className="font-editorial text-2xl sm:text-4xl lg:text-[38px] font-bold text-stone-800 leading-[1.26] text-balance">
                      {currentSlide.heading}
                    </h2>
                  </div>

                  <div className="my-auto py-4 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                    <div
                      className={
                        showCornerQr && qrDataUrl
                          ? 'lg:col-span-9 space-y-6'
                          : 'lg:col-span-12 space-y-6'
                      }
                    >
                      <ul className="space-y-5 sm:space-y-6">
                        {currentSlide.bullets
                          .filter(Boolean)
                          .slice(0, 3)
                          .map((bullet, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-4 text-xl sm:text-2xl lg:text-[26px] font-semibold text-stone-800 leading-[1.48]"
                            >
                              {currentSlide.slideType === 'steps' ? (
                                <span className="mt-1 w-8 h-8 sm:w-9 sm:h-9 rounded-2xl bg-[#E8EFF6] text-[#355C7D] text-sm sm:text-base font-mono-tabular font-bold flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className="mt-3 w-2.5 h-2.5 rounded-full bg-[#7C9885] shrink-0"
                                />
                              )}
                              <span>{bullet}</span>
                            </li>
                          ))}
                      </ul>

                      {currentSlide.highlightBox && (
                        <div className="px-5 py-4 rounded-2xl bg-[#F3ECE1]/85 text-base sm:text-lg font-medium text-[#6B4E2E] leading-relaxed">
                          {currentSlide.highlightBox}
                        </div>
                      )}
                    </div>

                    {showCornerQr && qrDataUrl && (
                      <div className="hidden lg:flex lg:col-span-3 justify-end self-end">
                        <div className="bg-white rounded-2xl ring-1 ring-stone-200/70 p-2.5 text-center shadow-sm w-36 space-y-1.5">
                          <img
                            src={qrDataUrl}
                            alt="文章原文 QR Code"
                            className="w-28 h-28 mx-auto object-contain"
                          />
                          <div className="text-[10px] font-semibold text-[#355C7D]">
                            掃碼看原文與附件
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <footer className="pt-3.5 border-t border-stone-200/70 flex items-center justify-between gap-3 text-xs sm:text-sm text-stone-400">
                    <span className="truncate">
                      {siteTitle} · {post.title}
                    </span>
                    <span className="font-mono-tabular font-semibold text-[#355C7D] shrink-0">
                      {String(activeIndex + 1).padStart(2, '0')} /{' '}
                      {String(totalSlides).padStart(2, '0')}
                    </span>
                  </footer>
                </section>
              ) : (
                  /* Co-Prep Handbook Content Slide: Warm botanical-linen editorial handbook */
                  <section
                    ref={slideCardRef}
                    className="relative w-full h-full shrink-0 rounded-3xl ring-1 ring-stone-200/75 bg-[#FAF7F2] text-stone-800 shadow-[0_18px_48px_-18px_rgba(68,54,39,0.12)] overflow-hidden sm:min-h-[480px] lg:aspect-[16/9] flex flex-col justify-between gap-4 p-6 sm:p-10 lg:p-12"
                  >
                  <div className="space-y-2.5 pb-4 border-b border-stone-200/75">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="w-5 h-1 rounded-full bg-[#6B8E78]"
                        />
                        <span className="text-xs sm:text-sm font-semibold tracking-wide text-[#3E6B5C]">
                          共備說課 · {currentSlide.kicker}
                        </span>
                      </div>
                      <span className="text-xs font-mono-tabular text-stone-400">
                        {post.academicYear} · {categoryText}
                      </span>
                    </div>
                    <h2 className="font-editorial text-xl sm:text-3xl lg:text-[32px] font-bold text-stone-800 leading-[1.28] text-balance">
                      {currentSlide.heading}
                    </h2>
                  </div>

                  <div className="my-auto py-4 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div
                      className={
                        showCornerQr && qrDataUrl
                          ? 'lg:col-span-9 space-y-4'
                          : 'lg:col-span-12 space-y-4'
                      }
                    >
                      <ul className="space-y-3 sm:space-y-3.5">
                        {currentSlide.bullets
                          .filter(Boolean)
                          .slice(0, 5)
                          .map((bullet, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-3 text-sm sm:text-base lg:text-[18px] text-stone-700 leading-[1.6]"
                            >
                              {currentSlide.slideType === 'steps' ? (
                                <span className="mt-0.5 w-6 h-6 sm:w-7 sm:h-7 rounded-xl bg-[#E6EFEA] text-[#3E6B5C] text-xs sm:text-sm font-mono-tabular font-bold flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className="mt-2.5 w-2 h-2 rounded-full bg-[#6B8E78] shrink-0"
                                />
                              )}
                              <span>{bullet}</span>
                            </li>
                          ))}
                      </ul>

                      {currentSlide.highlightBox && (
                        <div className="mt-3 p-4 sm:p-5 rounded-2xl bg-[#EFE8DC]/75 space-y-1">
                          <div className="text-xs font-semibold text-[#7C5A34]">
                            共備焦點 · 學生迷思與關鍵提問
                          </div>
                          <p className="text-sm sm:text-base font-medium text-stone-800 leading-relaxed">
                            {currentSlide.highlightBox}
                          </p>
                        </div>
                      )}
                    </div>

                    {showCornerQr && qrDataUrl && (
                      <div className="hidden lg:flex lg:col-span-3 justify-end self-end">
                        <div className="bg-white rounded-2xl ring-1 ring-stone-200/70 p-2.5 text-center shadow-xs w-36 space-y-1.5">
                          <img
                            src={qrDataUrl}
                            alt="文章原文 QR Code"
                            className="w-28 h-28 mx-auto object-contain"
                          />
                          <div className="text-[10px] font-semibold text-[#3E6B5C]">
                            掃碼看原文與附件
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <footer className="pt-3.5 border-t border-stone-200/75 flex items-center justify-between gap-3 text-xs sm:text-sm text-stone-400">
                    <span className="truncate">
                      {siteTitle} · {post.title}
                    </span>
                    <span className="font-mono-tabular font-semibold text-[#3E6B5C] shrink-0">
                      {String(activeIndex + 1).padStart(2, '0')} /{' '}
                      {String(totalSlides).padStart(2, '0')}
                    </span>
                  </footer>
                </section>
                );

                if (zoomScale <= 1) {
                  return aiSlideElement;
                }

                const baseW = slideMetrics?.width || 960;
                const baseH = slideMetrics?.height || Math.round((baseW * 9) / 16);

                return (
                  <div className="w-full max-h-[70dvh] sm:max-h-[76dvh] overflow-auto overscroll-contain rounded-3xl ring-1 ring-stone-200/75 shadow-[0_18px_48px_-18px_rgba(68,54,39,0.12)] bg-[#FAF7F2]">
                    <div
                      style={{
                        width: `${Math.round(baseW * zoomScale)}px`,
                        height: `${Math.round(baseH * zoomScale)}px`,
                      }}
                    >
                      <div
                        style={{
                          width: `${baseW}px`,
                          height: `${baseH}px`,
                          transform: `scale(${zoomScale})`,
                          transformOrigin: 'top left',
                        }}
                      >
                        {aiSlideElement}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Bottom Navigation & Speaker Notes Bar */}
              <div className="shrink-0 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                {showNotes && currentSlide.speakerNotes ? (
                  <div className="flex-1 bg-white/80 rounded-2xl px-4 py-3 text-xs sm:text-sm text-stone-700 leading-relaxed shadow-2xs">
                    <span className="font-semibold text-[#355C7D] mr-2">
                      {audienceStyle === 'co-prep'
                        ? '說課備忘：'
                        : '講者備忘：'}
                    </span>
                    <span>{currentSlide.speakerNotes}</span>
                  </div>
                ) : (
                  <div className="text-xs text-stone-500 flex flex-wrap items-center gap-2">
                    <span>
                      {isStaticPresentation
                        ? '靜態簡報模式：支援左右滑動、鍵盤 ← / → 切換與「+ / -」縮放'
                        : '提示：可用「+ / -」縮放、點選「簡報模式」或按鍵盤 ← / → 切換'}
                    </span>
                    {!isStaticPresentation &&
                      canManageDeck &&
                      isAttachedToPost &&
                      onRemoveDeckFromArticle && (
                        <button
                          type="button"
                          disabled={isRemovingDeck}
                          onClick={() => void handleRemoveFromArticle()}
                          className="text-rose-700/80 hover:text-rose-800 underline underline-offset-2 inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{isRemovingDeck ? '移除中...' : '從文章移除簡報'}</span>
                        </button>
                      )}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={activeIndex <= 0}
                    onClick={() => goToSlide(activeIndex - 1)}
                    className="px-3.5 py-2 rounded-xl bg-white/85 hover:bg-white text-xs font-semibold text-stone-700 inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors shadow-2xs"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>上一頁</span>
                  </button>
                  <span className="px-2.5 text-xs font-mono-tabular text-stone-500 font-semibold">
                    {String(activeIndex + 1).padStart(2, '0')} /{' '}
                    {String(totalSlides).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    disabled={activeIndex >= totalSlides - 1}
                    onClick={() => goToSlide(activeIndex + 1)}
                    className="px-3.5 py-2 rounded-xl bg-[#355C7D] hover:bg-[#2B4B68] text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors shadow-2xs"
                  >
                    <span>下一頁</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Idle Setup Screen: Let user choose style & slide count before calling AI */
            <div className="flex-1 flex flex-col justify-center py-2 sm:py-6">
              <section className="my-auto w-full max-w-2xl mx-auto rounded-3xl ring-1 ring-stone-200/80 bg-[#FAF7F2] shadow-[0_18px_48px_-18px_rgba(68,54,39,0.12)] p-5 sm:p-9 space-y-6">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-[#E8EFF6] text-[#355C7D] flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-semibold text-[#476589]">
                      AI 簡報設定就緒
                    </p>
                    <h2 className="font-editorial text-lg sm:text-2xl font-bold text-stone-800 leading-snug text-balance">
                      {post.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-stone-500 leading-relaxed">
                      請先選擇簡報呈現風格與產出頁數，確認後再點擊「開始生成簡報」。
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-stone-600">
                      1. 簡報整理風格
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {STYLE_OPTIONS.map((opt) => {
                        const active = audienceStyle === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setAudienceStyle(opt.id);
                              setShowNotes(opt.id === 'co-prep');
                            }}
                            className={`text-left p-3.5 rounded-2xl transition-all ${
                              active
                                ? 'bg-white ring-1 ring-[#355C7D]/35 shadow-sm'
                                : 'bg-[#EFE9DF]/65 hover:bg-white/80'
                            }`}
                          >
                            <div
                              className={`text-sm font-semibold mb-1 ${
                                active ? 'text-[#355C7D]' : 'text-stone-800'
                              }`}
                            >
                              {opt.label}
                            </div>
                            <p className="text-xs text-stone-500 leading-relaxed">
                              {opt.hint}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-stone-600">
                      2. AI 產出頁數模式
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {SLIDE_COUNT_OPTIONS.map((opt) => {
                        const active = slideCountMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSlideCountMode(opt.id)}
                            title={opt.hint}
                            className={`p-3 rounded-2xl text-center transition-all ${
                              active
                                ? 'bg-white ring-1 ring-[#3E6B5C]/35 shadow-sm'
                                : 'bg-[#EFE9DF]/65 hover:bg-white/80'
                            }`}
                          >
                            <div
                              className={`text-xs sm:text-sm font-semibold ${
                                active ? 'text-[#3E6B5C]' : 'text-stone-800'
                              }`}
                            >
                              {opt.label}
                            </div>
                            <div className="text-[11px] font-mono-tabular text-stone-500 mt-0.5">
                              {opt.rangeText}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-4 py-2.5 rounded-xl bg-stone-200/70 hover:bg-stone-300/70 text-stone-700 text-xs sm:text-sm font-medium transition-colors"
                  >
                    暫不生成，返回文章
                  </button>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() =>
                      void generateDeck(post, audienceStyle, slideCountMode, false)
                    }
                    className="px-6 py-2.5 rounded-xl bg-[#355C7D] hover:bg-[#2B4B68] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>開始生成簡報（{activeCountMeta.label}）</span>
                  </button>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
