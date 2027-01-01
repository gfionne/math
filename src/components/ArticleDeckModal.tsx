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
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  Presentation,
  QrCode,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Trash2,
  Video,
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
  handleJournalImageError,
  normalizeDriveImageUrl,
} from '../utils/postFormatting';
import {
  estimateAdaptiveSlidePlan,
  type ArticleSlideItem,
  type AudienceStyle,
  type DeckThemeId,
  type GeneratedArticleDeck,
  type SlideCountMode,
} from '../utils/slideDeckExport';
import {
  extractMediaFromArticle,
  getMediaHostLabel,
  getVideoThumbnailUrl,
  isDirectVideoFileUrl,
  isSafeMediaUrl,
  toSlideEmbeddableUrl,
  type ExtractedArticleMedia,
  type SlideMediaKind,
} from '../utils/slideMedia';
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
    explicitIsPublic?: boolean,
  ) => Promise<void>;
  onRemoveDeckFromArticle?: (post: JournalPost) => Promise<void>;
  onToggleDeckPublic?: (
    post: JournalPost,
    nextIsPublic: boolean,
  ) => Promise<SavedArticleDeck | void>;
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
    id: 'auto',
    label: '自動依內容',
    rangeText: '依篇幅彈性增減',
    hint: '依文章字數與段落自動增減頁數（短文精煉 5–8 頁，長文可延展至 20–35 頁）',
  },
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
    label: '詳盡 12 頁',
    rangeText: '10–14 頁',
    hint: '完整 10–14 頁，細分教學概念、課堂任務與提問引導',
  },
];

const DECK_THEME_STORAGE_KEY = 'pesmath_deck_theme_v1';

interface DeckThemeConfig {
  id: DeckThemeId;
  label: string;
  swatchClass: string;
  workbenchBackdrop: string;
  staticBackdrop: string;
  coverSection: string;
  coverAccentBar: string;
  coverMetaText: string;
  coverTitleText: string;
  coverSubText: string;
  coverAgendaIndex: string;
  coverAgendaRow: string;
  coverAgendaText: string;
  coverDivider: string;
  coverFooterText: string;
  coverPageText: string;
  slideSection: string;
  slideShadow: string;
  accentBar: string;
  kickerText: string;
  metaMutedText: string;
  headingText: string;
  divider: string;
  bulletText: string;
  bulletDot: string;
  stepCard: string;
  stepBadge: string;
  highlightBox: string;
  highlightLabel: string;
  highlightText: string;
  footerText: string;
  pageNumText: string;
  filmstripActiveRing: string;
  filmstripNumText: string;
  primaryButton: string;
}

const DECK_THEME_CONFIGS: Record<DeckThemeId, DeckThemeConfig> = {
  'slate-navy': {
    id: 'slate-navy',
    label: '報告藍靛',
    swatchClass: 'bg-[#1C3D6E]',
    workbenchBackdrop: 'bg-[#EDF1F5] text-slate-900',
    staticBackdrop: 'bg-[#121A26] text-slate-100',
    coverSection:
      'bg-gradient-to-br from-[#102542] via-[#17335D] to-[#1F4477] text-white ring-1 ring-white/15',
    coverAccentBar: 'bg-amber-400',
    coverMetaText: 'text-sky-200',
    coverTitleText: 'text-white',
    coverSubText: 'text-slate-200',
    coverAgendaIndex: 'bg-white/12 text-sky-200 ring-1 ring-white/15',
    coverAgendaRow: 'border-white/12',
    coverAgendaText: 'text-slate-100',
    coverDivider: 'border-white/15',
    coverFooterText: 'text-slate-300',
    coverPageText: 'text-sky-200',
    slideSection:
      'bg-gradient-to-b from-[#FFFFFF] to-[#F7FAFC] text-slate-900 ring-1 ring-slate-200/90',
    slideShadow: 'shadow-[0_22px_56px_-18px_rgba(15,23,42,0.22)]',
    accentBar: 'bg-[#1E40AF]',
    kickerText: 'text-[#1E40AF]',
    metaMutedText: 'text-slate-400',
    headingText: 'text-slate-900',
    divider: 'border-slate-200/85',
    bulletText: 'text-slate-800',
    bulletDot: 'bg-[#2563EB]',
    stepCard: 'bg-[#F8FAFC] border border-slate-200/85',
    stepBadge: 'bg-[#DBEAFE] text-[#1E3A8A]',
    highlightBox: 'bg-[#EFF6FF] border border-blue-200/80',
    highlightLabel: 'text-[#1E40AF]',
    highlightText: 'text-[#1E3A8A]',
    footerText: 'text-slate-500',
    pageNumText: 'text-[#1E40AF]',
    filmstripActiveRing: 'ring-[#1E40AF]/35',
    filmstripNumText: 'text-[#1E40AF]',
    primaryButton: 'bg-[#1E3A8A] hover:bg-[#172E6E] text-white',
  },
  'sage-chalk': {
    id: 'sage-chalk',
    label: '教室粉筆綠',
    swatchClass: 'bg-[#214E41]',
    workbenchBackdrop: 'bg-[#EDF2EF] text-slate-900',
    staticBackdrop: 'bg-[#10201B] text-slate-100',
    coverSection:
      'bg-gradient-to-br from-[#15332B] via-[#1C4237] to-[#245446] text-white ring-1 ring-white/15',
    coverAccentBar: 'bg-[#E9C46A]',
    coverMetaText: 'text-emerald-200',
    coverTitleText: 'text-white',
    coverSubText: 'text-emerald-50/90',
    coverAgendaIndex: 'bg-white/12 text-emerald-200 ring-1 ring-white/15',
    coverAgendaRow: 'border-white/12',
    coverAgendaText: 'text-emerald-50',
    coverDivider: 'border-white/15',
    coverFooterText: 'text-emerald-100/80',
    coverPageText: 'text-emerald-200',
    slideSection:
      'bg-gradient-to-b from-[#FFFFFF] to-[#F6FAF8] text-[#132A22] ring-1 ring-emerald-950/10',
    slideShadow: 'shadow-[0_22px_56px_-18px_rgba(19,42,34,0.18)]',
    accentBar: 'bg-[#2D6A4F]',
    kickerText: 'text-[#2D6A4F]',
    metaMutedText: 'text-slate-400',
    headingText: 'text-[#132A22]',
    divider: 'border-emerald-900/12',
    bulletText: 'text-slate-800',
    bulletDot: 'bg-[#2D6A4F]',
    stepCard: 'bg-[#F5FAF7] border border-emerald-900/12',
    stepBadge: 'bg-[#DCF2E7] text-[#1B4D38]',
    highlightBox: 'bg-[#ECF6F1] border border-emerald-200/85',
    highlightLabel: 'text-[#1B4D38]',
    highlightText: 'text-[#133A2A]',
    footerText: 'text-slate-500',
    pageNumText: 'text-[#2D6A4F]',
    filmstripActiveRing: 'ring-[#2D6A4F]/35',
    filmstripNumText: 'text-[#2D6A4F]',
    primaryButton: 'bg-[#23533D] hover:bg-[#1A402F] text-white',
  },
  'obsidian-stage': {
    id: 'obsidian-stage',
    label: '暗室深幕',
    swatchClass: 'bg-[#0F172A]',
    workbenchBackdrop: 'bg-[#E6EBF1] text-slate-900',
    staticBackdrop: 'bg-[#090E17] text-slate-100',
    coverSection:
      'bg-gradient-to-br from-[#0B1220] via-[#121D33] to-[#1A2945] text-slate-50 ring-1 ring-slate-700/80',
    coverAccentBar: 'bg-sky-400',
    coverMetaText: 'text-sky-300',
    coverTitleText: 'text-slate-50 tracking-[0.01em]',
    coverSubText: 'text-slate-300',
    coverAgendaIndex: 'bg-sky-400/15 text-sky-300 ring-1 ring-sky-400/25',
    coverAgendaRow: 'border-slate-700/70',
    coverAgendaText: 'text-slate-100',
    coverDivider: 'border-slate-700/80',
    coverFooterText: 'text-slate-400',
    coverPageText: 'text-sky-300',
    slideSection:
      'bg-gradient-to-b from-[#111827] to-[#172235] text-slate-100 ring-1 ring-slate-700/80',
    slideShadow: 'shadow-[0_24px_60px_-18px_rgba(0,0,0,0.55)]',
    accentBar: 'bg-sky-400',
    kickerText: 'text-sky-300',
    metaMutedText: 'text-slate-400',
    headingText: 'text-slate-50 tracking-[0.01em]',
    divider: 'border-slate-700/80',
    bulletText: 'text-slate-200',
    bulletDot: 'bg-sky-400',
    stepCard: 'bg-[#19263B] border border-slate-700/80',
    stepBadge: 'bg-[#1E3A5F] text-sky-300',
    highlightBox: 'bg-[#1C2C44] border border-sky-400/25',
    highlightLabel: 'text-sky-300',
    highlightText: 'text-slate-100',
    footerText: 'text-slate-400',
    pageNumText: 'text-sky-300',
    filmstripActiveRing: 'ring-sky-500/40',
    filmstripNumText: 'text-sky-700',
    primaryButton: 'bg-[#0F172A] hover:bg-[#1E293B] text-white',
  },
};

const DECK_THEME_LIST: DeckThemeConfig[] = [
  DECK_THEME_CONFIGS['slate-navy'],
  DECK_THEME_CONFIGS['sage-chalk'],
  DECK_THEME_CONFIGS['obsidian-stage'],
];

const ZOOM_STEPS = [1, 1.25, 1.5, 1.75, 2] as const;

function readInitialDeckTheme(): DeckThemeId {
  try {
    const raw = localStorage.getItem(DECK_THEME_STORAGE_KEY);
    if (
      raw === 'slate-navy' ||
      raw === 'sage-chalk' ||
      raw === 'obsidian-stage'
    ) {
      return raw;
    }
  } catch {
    // ignore storage access issues
  }
  return 'slate-navy';
}

export const ArticleDeckModal: React.FC<ArticleDeckModalProps> = ({
  post,
  siteTitle,
  savedDeck = null,
  initialMode = 'workbench',
  canManageDeck = true,
  onSaveDeckToArticle,
  onRemoveDeckFromArticle,
  onToggleDeckPublic,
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
    useState<SlideCountMode>('auto');
  const [deckTheme, setDeckTheme] = useState<DeckThemeId>(readInitialDeckTheme);
  const [deck, setDeck] = useState<GeneratedArticleDeck | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSavingDeck, setIsSavingDeck] = useState(false);
  const [isRemovingDeck, setIsRemovingDeck] = useState(false);
  const [isTogglingPublic, setIsTogglingPublic] = useState(false);
  const [pendingPublicOnAttach, setPendingPublicOnAttach] = useState(false);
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
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);
  const [isEditingSlide, setIsEditingSlide] = useState(false);
  const [playingVideoSlideIdx, setPlayingVideoSlideIdx] = useState<number | null>(
    null,
  );
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    caption: string;
  } | null>(null);
  const [embeddedPreview, setEmbeddedPreview] = useState<{
    url: string;
    title: string;
    originalUrl: string;
  } | null>(null);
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
  const activeTheme =
    DECK_THEME_CONFIGS[deckTheme] || DECK_THEME_CONFIGS['slate-navy'];

  const handleSelectDeckTheme = useCallback((nextTheme: DeckThemeId) => {
    setDeckTheme(nextTheme);
    try {
      localStorage.setItem(DECK_THEME_STORAGE_KEY, nextTheme);
    } catch {
      // ignore storage write errors
    }
  }, []);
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
    setIsTogglingPublic(false);
    setShowCornerQr(false);
    setCopiedShareUrl(false);
    setPlayingVideoSlideIdx(null);
    setLightboxImage(null);
    setEmbeddedPreview(null);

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
      setPendingPublicOnAttach(Boolean(activeSaved.isPublic));
      setDeck(hydrated);
      setViewSource('ai');
      setShowNotes(
        initialMode === 'workbench' && activeSaved.audienceStyle === 'co-prep',
      );
    } else if (presetDeck) {
      setSlideCountMode('auto');
      setPendingPublicOnAttach(
        Boolean(post?.isFeatured && post?.status !== 'Draft'),
      );
      setViewSource('preset');
    } else {
      setSlideCountMode('auto');
      setPendingPublicOnAttach(
        Boolean(post?.isFeatured && post?.status !== 'Draft'),
      );
      setViewSource('ai');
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
      }, 120000);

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
            coverImageUrl: targetPost.coverImageUrl,
            embedUrl: targetPost.embedUrl,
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

  const handleCopyShareUrl = useCallback(async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShareUrl(true);
      setTimeout(() => setCopiedShareUrl(false), 2200);
    } catch {
      // ignore clipboard errors on restricted contexts
    }
  }, [shareUrl]);

  const enterStaticPresentation = useCallback(() => {
    if (!canManageDeck) return;
    setIsEditingSlide(false);
    setZoomScale(1);
    setPresentationMode('static-presentation');
    setIsStageExpanded(true);
  }, [canManageDeck]);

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
      setPlayingVideoSlideIdx(null);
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
        if (lightboxImage) {
          setLightboxImage(null);
        } else if (embeddedPreview) {
          setEmbeddedPreview(null);
        } else if (showCornerQr) {
          setShowCornerQr(false);
        } else if (isEditingSlide) {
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
    lightboxImage,
    embeddedPreview,
    showCornerQr,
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
        deckTheme,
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
    deckTheme,
  ]);

  const handleSaveToArticle = useCallback(async () => {
    if (!post || !deck || !onSaveDeckToArticle || isSavingDeck || isLoading) {
      return;
    }
    setIsSavingDeck(true);
    setSaveError(null);
    setSaveFeedback(null);
    try {
      const nextPublic =
        savedDeck && savedDeck.postSlug === post.slug
          ? Boolean(savedDeck.isPublic)
          : pendingPublicOnAttach;
      await onSaveDeckToArticle(
        post,
        deck,
        audienceStyle,
        slideCountMode,
        nextPublic,
      );
      setSaveFeedback(
        nextPublic
          ? '已放進文章並同步開放前台演講（講者無須登入即可直接開啟簡報模式）。'
          : '已放進文章（目前僅限管理者檢視；演講前可隨時按「開放前台演講」讓未登入講者投影）。',
      );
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
    savedDeck,
    pendingPublicOnAttach,
    onSaveDeckToArticle,
    isSavingDeck,
    isLoading,
    audienceStyle,
    slideCountMode,
  ]);

  const handleToggleDeckPublic = useCallback(async () => {
    if (!post || isTogglingPublic || isSavingDeck || isRemovingDeck) return;
    const attached = Boolean(savedDeck && savedDeck.postSlug === post.slug);
    if (!attached) {
      setPendingPublicOnAttach((prev) => !prev);
      return;
    }
    if (!onToggleDeckPublic) return;
    const nextIsPublic = !savedDeck?.isPublic;
    setIsTogglingPublic(true);
    setSaveError(null);
    setSaveFeedback(null);
    try {
      await onToggleDeckPublic(post, nextIsPublic);
      setPendingPublicOnAttach(nextIsPublic);
      setSaveFeedback(
        nextIsPublic
          ? '已開放前台演講！講者在未登入狀態也能直接點開簡報投影，演講後可隨時關閉。'
          : '已關閉前台開放，目前僅限已登入之管理者檢視此簡報。',
      );
    } catch (err: unknown) {
      setSaveError(
        err instanceof Error
          ? err.message
          : '切換前台開放狀態失敗，請稍後再試。',
      );
    } finally {
      setIsTogglingPublic(false);
    }
  }, [
    post,
    savedDeck,
    onToggleDeckPublic,
    isTogglingPublic,
    isSavingDeck,
    isRemovingDeck,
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
  const articleMediaList = useMemo<ExtractedArticleMedia[]>(
    () =>
      extractMediaFromArticle({
        content: post.content,
        coverImageUrl: post.coverImageUrl,
        embedUrl: post.embedUrl,
        embedLabel: post.embedLabel,
        title: post.title,
      }),
    [
      post.slug,
      post.content,
      post.coverImageUrl,
      post.embedUrl,
      post.embedLabel,
      post.title,
    ],
  );
  const adaptivePlan = useMemo(
    () =>
      estimateAdaptiveSlidePlan({
        content: post.content,
        summary: post.summary,
        title: post.title,
        audienceStyle,
      }),
    [post.slug, post.content, post.summary, post.title, audienceStyle],
  );
  const rawCountMeta =
    SLIDE_COUNT_OPTIONS.find((opt) => opt.id === slideCountMode) ||
    SLIDE_COUNT_OPTIONS[0];
  const activeCountMeta =
    slideCountMode === 'auto'
      ? {...rawCountMeta, rangeText: adaptivePlan.rangeText}
      : rawCountMeta;

  const isAttachedToPost = Boolean(savedDeck && savedDeck.postSlug === post.slug);
  const effectiveDeckIsPublic = isAttachedToPost
    ? Boolean(savedDeck?.isPublic)
    : pendingPublicOnAttach;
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
      className={`fixed inset-0 z-[75] flex flex-col overflow-hidden transition-colors ${
        isStaticPresentation
          ? activeTheme.staticBackdrop
          : activeTheme.workbenchBackdrop
      }`}
    >
      {/* Top Presentation / Workbench Header Bar (mobile-wrap safe, zero horizontal overflow) */}
      <header
        className={`w-full min-w-0 px-3 sm:px-6 ${
          isEnlargedView ? 'py-2' : 'py-2.5 sm:py-3'
        } border-b flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2 shrink-0 ${
          isStaticPresentation
            ? 'bg-[#0F172A]/95 border-slate-800 text-slate-100'
            : 'bg-white border-slate-200/85 text-slate-800'
        }`}
      >
        {/* Title Row + Close on Mobile */}
        <div className="w-full xl:w-auto flex items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                isStaticPresentation
                  ? 'bg-white/10 text-sky-300'
                  : 'bg-[#EFF6FF] text-[#1E40AF]'
              }`}
            >
              <Presentation className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold min-w-0 flex-1">
              <span className="shrink-0 whitespace-nowrap">
                {isStaticPresentation
                  ? '簡報模式'
                  : effectiveSource === 'preset'
                    ? '期刊簡報投影'
                    : 'AI 簡報工作台'}
              </span>
              {isStaticPresentation && (
                <>
                  <span
                    aria-hidden="true"
                    className="hidden sm:inline text-slate-600 shrink-0"
                  >
                    ·
                  </span>
                  <span className="hidden sm:inline text-xs font-medium text-sky-300 shrink-0 whitespace-nowrap">
                    靜態報告
                  </span>
                </>
              )}
              <span
                aria-hidden="true"
                className={
                  isStaticPresentation ? 'text-slate-600' : 'text-slate-300'
                }
              >
                ·
              </span>
              <span
                className={`font-normal truncate min-w-0 ${
                  isStaticPresentation ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {post.title}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className={`xl:hidden px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
              isStaticPresentation
                ? 'bg-white/12 hover:bg-white/20 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <X className="w-3.5 h-3.5" />
            <span>{isStaticPresentation ? '結束簡報' : '返回'}</span>
          </button>
        </div>

        {/* Mode, Page-Count, Theme & Action Controls */}
        <div className="w-full xl:w-auto min-w-0 max-w-full flex flex-wrap items-center justify-between xl:justify-end gap-1.5 sm:gap-2">
          {!isEnlargedView && !isStaticPresentation && canManageDeck && (
            <div className="w-full xl:w-auto min-w-0 max-w-full flex flex-wrap items-center gap-1.5 sm:gap-2">
              {presetDeck && (
                <div
                  className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 max-w-full"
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
                    className={`px-2.5 py-1.5 text-xs rounded-lg transition-all whitespace-nowrap shrink-0 ${
                      effectiveSource === 'preset'
                        ? 'bg-white text-[#1E3A8A] font-semibold shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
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
                    className={`px-2.5 py-1.5 text-xs rounded-lg transition-all whitespace-nowrap shrink-0 ${
                      effectiveSource === 'ai'
                        ? 'bg-white text-[#1E3A8A] font-semibold shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    AI 生成文字版
                  </button>
                </div>
              )}

              {effectiveSource === 'ai' && (
                <>
                  <div
                    className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 max-w-full"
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
                          className={`px-2.5 sm:px-3 py-1.5 text-xs rounded-lg transition-all whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-white text-[#1E3A8A] font-semibold shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          } disabled:opacity-60`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 max-w-full"
                    role="group"
                    aria-label="AI 產出頁數模式"
                  >
                    <span className="hidden sm:inline pl-2 pr-1 text-[11px] font-medium text-slate-500 shrink-0">
                      頁數
                    </span>
                    {SLIDE_COUNT_OPTIONS.map((opt) => {
                      const active = slideCountMode === opt.id;
                      const rangeLabel =
                        opt.id === 'auto'
                          ? adaptivePlan.rangeText
                          : opt.rangeText;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isLoading}
                          onClick={() => setSlideCountMode(opt.id)}
                          title={`${opt.hint}（本篇預估 ${rangeLabel}）`}
                          className={`px-2.5 py-1.5 text-xs rounded-lg transition-all whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-white text-[#1E40AF] font-semibold shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          } disabled:opacity-60`}
                        >
                          {opt.id === 'auto'
                            ? `${opt.label}（${adaptivePlan.rangeText}）`
                            : opt.label}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Utility Buttons (never use shrink-0 on container so buttons wrap cleanly within mobile width) */}
          <div className="w-full xl:w-auto min-w-0 max-w-full flex flex-wrap items-center gap-1.5">
            {effectiveSource === 'ai' && (deck || isStaticPresentation) && (
              <div
                className={`inline-flex items-center gap-1 p-1 rounded-xl max-w-full ${
                  isStaticPresentation
                    ? 'bg-white/10 ring-1 ring-white/10'
                    : 'bg-slate-100'
                }`}
                role="group"
                aria-label="簡報報告色系切換"
              >
                {DECK_THEME_LIST.map((theme) => {
                  const active = deckTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => handleSelectDeckTheme(theme.id)}
                      title={`切換為「${theme.label}」色系`}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                        active
                          ? isStaticPresentation
                            ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                            : 'bg-white text-slate-900 font-semibold shadow-2xs'
                          : isStaticPresentation
                            ? 'text-slate-300 hover:text-white'
                            : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/15 ${theme.swatchClass}`}
                      />
                      <span className="hidden md:inline">{theme.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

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
                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#1E40AF] ${
                      isLoading ? 'animate-spin' : ''
                    }`}
                  />
                  <span className="hidden sm:inline">重新生成</span>
                </button>
              )}

            {showToolbarActions && (
              <>
                <div
                  className={`inline-flex items-center gap-0.5 p-0.5 rounded-xl shrink-0 ${
                    isStaticPresentation
                      ? 'bg-white/10 ring-1 ring-white/15'
                      : 'bg-slate-100 ring-1 ring-slate-200/80'
                  }`}
                  role="group"
                  aria-label="簡報顯示縮放"
                >
                  <button
                    type="button"
                    disabled={zoomScale <= 1 || isEditingSlide}
                    onClick={handleZoomOut}
                    title="縮小簡報"
                    aria-label="縮小簡報"
                    className={`p-1.5 rounded-lg disabled:opacity-35 transition-colors ${
                      isStaticPresentation
                        ? 'text-slate-200 hover:bg-white/10'
                        : 'text-slate-700 hover:bg-white'
                    }`}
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
                    className={`px-1.5 py-1 rounded-lg text-[11px] font-mono-tabular font-semibold transition-colors min-w-[42px] text-center ${
                      zoomScale > 1
                        ? isStaticPresentation
                          ? 'bg-sky-400/20 text-sky-200'
                          : 'bg-white text-[#1E40AF] shadow-2xs'
                        : isStaticPresentation
                          ? 'text-slate-200 hover:bg-white/10'
                          : 'text-slate-600 hover:bg-white'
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
                    className={`p-1.5 rounded-lg disabled:opacity-35 transition-colors ${
                      isStaticPresentation
                        ? 'text-slate-200 hover:bg-white/10'
                        : 'text-slate-700 hover:bg-white'
                    }`}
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
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        isEditingSlide
                          ? 'bg-[#1E3A8A] text-white font-semibold shadow-xs'
                          : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'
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
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      showNotes
                        ? isStaticPresentation
                          ? 'bg-sky-500/25 text-sky-200 font-semibold'
                          : 'bg-[#EFF6FF] text-[#1E40AF] font-semibold ring-1 ring-blue-200'
                        : isStaticPresentation
                          ? 'bg-white/10 hover:bg-white/15 text-slate-200'
                          : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'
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
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    showCornerQr
                      ? isStaticPresentation
                        ? 'bg-sky-500/25 text-sky-200 font-semibold'
                        : 'bg-[#EFF6FF] text-[#1E40AF] font-semibold ring-1 ring-blue-200'
                      : isStaticPresentation
                        ? 'bg-white/10 hover:bg-white/15 text-slate-200'
                        : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'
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
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 ${
                    isStaticPresentation
                      ? 'bg-white/10 hover:bg-white/15 text-slate-200'
                      : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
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
                    <>
                      <button
                        type="button"
                        disabled={isSavingDeck || isLoading}
                        onClick={() => void handleSaveToArticle()}
                        title={
                          isCurrentDeckSyncedToPost
                            ? '此簡報已放進文章，點按可再次同步'
                            : '將這份簡報直接儲存並放進文章，方便現場一鍵開啟簡報模式'
                        }
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-55 ${
                          isCurrentDeckSyncedToPost
                            ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-600/25 hover:bg-emerald-100/80'
                            : 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-2xs'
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

                      {(!isAttachedToPost || Boolean(onToggleDeckPublic)) && (
                        <button
                          type="button"
                          disabled={isTogglingPublic || isSavingDeck || isLoading}
                          onClick={() => void handleToggleDeckPublic()}
                          title={
                            isAttachedToPost
                              ? effectiveDeckIsPublic
                                ? '目前已開放前台演講（免登入可看），點按可關閉前台開放'
                                : '目前僅限管理者，點按可開放於前台供未登入講者直接演講'
                              : effectiveDeckIsPublic
                                ? '預設儲存後同步開放前台演講（點擊切換）'
                                : '預設儲存後僅限管理者（點擊切換為同時開放前台演講）'
                          }
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ring-1 disabled:opacity-55 ${
                            effectiveDeckIsPublic
                              ? 'bg-sky-50 text-sky-900 ring-sky-600/30 hover:bg-sky-100'
                              : 'bg-amber-50/80 text-amber-900 ring-amber-400/50 hover:bg-amber-100/80'
                          }`}
                        >
                          {isTogglingPublic ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : effectiveDeckIsPublic ? (
                            <Globe className="w-3.5 h-3.5 text-sky-700" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-amber-700" />
                          )}
                          <span>
                            {isTogglingPublic
                              ? '切換中...'
                              : isAttachedToPost
                                ? effectiveDeckIsPublic
                                  ? '前台已開放'
                                  : '開放前台演講'
                                : effectiveDeckIsPublic
                                  ? '放入並開放前台'
                                  : '放入僅限管理'}
                          </span>
                        </button>
                      )}
                    </>
                  )}

                {!isStaticPresentation && canManageDeck && (
                  <button
                    type="button"
                    onClick={enterStaticPresentation}
                    title="直接進入靜態簡報模式單獨放大報告"
                    className={`inline-flex px-3 py-1.5 rounded-xl text-xs font-semibold items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-2xs ${activeTheme.primaryButton}`}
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
                    className="hidden sm:inline-flex px-2.5 py-1.5 rounded-xl text-xs font-medium items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 bg-white/10 hover:bg-white/15 text-slate-100"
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
                    className={`inline-flex px-2.5 py-1.5 rounded-xl text-xs font-medium items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      isEnlargedView
                        ? activeTheme.primaryButton
                        : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'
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

                {isStaticPresentation &&
                  canManageDeck &&
                  isAttachedToPost &&
                  onToggleDeckPublic && (
                    <button
                      type="button"
                      disabled={isTogglingPublic}
                      onClick={() => void handleToggleDeckPublic()}
                      title={
                        effectiveDeckIsPublic
                          ? '前台已開放（未登入可投影），演講結束後點按可關閉'
                          : '目前僅限管理者，點按即可開放於前台供免登入演講'
                      }
                      className={`inline-flex px-2.5 py-1.5 rounded-xl text-xs font-semibold items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-55 ${
                        effectiveDeckIsPublic
                          ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/35'
                          : 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/35 hover:bg-amber-500/30'
                      }`}
                    >
                      {isTogglingPublic ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : effectiveDeckIsPublic ? (
                        <Globe className="w-3.5 h-3.5" />
                      ) : (
                        <Lock className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isTogglingPublic
                          ? '切換中...'
                          : effectiveDeckIsPublic
                            ? '前台已開放'
                            : '開放前台'}
                      </span>
                    </button>
                  )}

                {isStaticPresentation && canManageDeck && (
                  <button
                    type="button"
                    onClick={enterWorkbenchMode}
                    title="切換至編修工作台重新生成或微調簡報內容"
                    className="inline-flex px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-100 items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-sky-300" />
                    <span className="hidden sm:inline">編修工作台</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={handleClose}
              className={`hidden xl:inline-flex px-3 py-1.5 rounded-xl text-xs font-semibold items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ml-1 ${
                isStaticPresentation
                  ? 'bg-white text-slate-900 hover:bg-slate-100'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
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
            {!saveError && isAttachedToPost && onToggleDeckPublic && (
              <button
                type="button"
                disabled={isTogglingPublic}
                onClick={() => void handleToggleDeckPublic()}
                className={`px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1 transition-colors border disabled:opacity-55 ${
                  effectiveDeckIsPublic
                    ? 'bg-white text-amber-900 border-amber-300 hover:bg-amber-50'
                    : 'bg-white text-[#264A3E] border-[#9EC3B0] hover:bg-[#E4EFE9]'
                }`}
              >
                {effectiveDeckIsPublic ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )}
                <span>
                  {effectiveDeckIsPublic ? '關閉前台開放' : '開放前台演講'}
                </span>
              </button>
            )}
            {!saveError && currentSlide && (
              <button
                type="button"
                onClick={enterStaticPresentation}
                className={`px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1 transition-colors ${activeTheme.primaryButton}`}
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
              className="w-full lg:w-64 shrink-0 bg-slate-100/80 border-b lg:border-b-0 lg:border-r border-slate-200/85 p-2.5 sm:p-3.5 flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-y-auto"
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
                          ? `bg-white shadow-sm ring-1 ${activeTheme.filmstripActiveRing}`
                          : 'bg-white/60 hover:bg-white'
                      }`}
                    >
                      <div className="aspect-[16/9] w-full rounded-xl overflow-hidden bg-slate-100 flex items-center justify-center">
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={`第 ${pageNum} 頁縮圖`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <FileText className="w-5 h-5 text-slate-300" />
                        )}
                      </div>
                      <div className="flex items-start gap-1.5 px-1">
                        <span
                          className={`text-[11px] font-mono-tabular shrink-0 ${
                            isActive
                              ? `${activeTheme.filmstripNumText} font-bold`
                              : 'text-slate-400'
                          }`}
                        >
                          {String(pageNum).padStart(2, '0')}
                        </span>
                        <span
                          className={`text-[11px] line-clamp-2 leading-snug ${
                            isActive
                              ? 'font-semibold text-slate-900'
                              : 'font-medium text-slate-600'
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
            className="w-full lg:w-64 shrink-0 bg-slate-100/80 border-b lg:border-b-0 lg:border-r border-slate-200/85 p-2.5 sm:p-3.5 flex lg:flex-col gap-2 overflow-x-auto lg:overflow-y-auto"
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
                      ? `bg-white shadow-sm ring-1 ${activeTheme.filmstripActiveRing}`
                      : 'bg-white/60 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular mb-1">
                    <span
                      className={
                        isActive
                          ? `${activeTheme.filmstripNumText} font-bold`
                          : 'text-slate-400'
                      }
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-1 min-w-0">
                      {slide.mediaUrl && isSafeMediaUrl(slide.mediaUrl) && (
                        <span
                          title={
                            slide.mediaKind === 'video'
                              ? '含影片資源'
                              : slide.mediaKind === 'link'
                                ? '含外部連結'
                                : '含文章配圖'
                          }
                          className="text-[#1E40AF] shrink-0"
                        >
                          {slide.mediaKind === 'video' ? (
                            <Video className="w-3 h-3" />
                          ) : slide.mediaKind === 'link' ? (
                            <Link2 className="w-3 h-3" />
                          ) : (
                            <ImageIcon className="w-3 h-3" />
                          )}
                        </span>
                      )}
                      <span className="text-[10px] text-slate-400 truncate">
                        {slide.kicker}
                      </span>
                    </div>
                  </div>
                  <div
                    className={`text-xs line-clamp-2 leading-snug ${
                      isActive
                        ? 'font-semibold text-slate-900'
                        : 'font-medium text-slate-600'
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
          className="flex-1 min-w-0 min-h-0 flex flex-col justify-start lg:justify-between p-3.5 pb-8 sm:p-6 lg:p-8 overflow-x-hidden overflow-y-auto overscroll-contain"
        >
          {effectiveSource === 'preset' && presetDeck ? (
            pdfError ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center max-w-lg mx-auto space-y-4 py-12">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 ring-1 ring-rose-200 flex items-center justify-center text-rose-600">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {pdfError}
                </p>
                <a
                  href={presetDeck.pdfUrl}
                  download={presetDeck.downloadFileName}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${activeTheme.primaryButton}`}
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
                  className={`relative rounded-3xl bg-white ring-1 ring-slate-200/80 ${activeTheme.slideShadow} w-full shrink-0 ${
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
                        className="w-full h-full object-contain bg-white"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-3 text-slate-500">
                        <Loader2 className="w-7 h-7 animate-spin text-[#1E40AF]" />
                        <span className="text-xs sm:text-sm">
                          {pdfLoading
                            ? '正在載入精選圖文簡報...'
                            : `正在繪製第 ${activePresetPage} 頁投影片...`}
                        </span>
                      </div>
                    )}

                    {showCornerQr && qrDataUrl && (
                      <div className="hidden lg:block absolute bottom-4 right-4 bg-white ring-1 ring-slate-200/80 rounded-2xl p-2.5 text-center shadow-lg w-36 space-y-1">
                        <button
                          type="button"
                          onClick={() => setShowCornerQr(false)}
                          aria-label="關閉文章 QR Code"
                          className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-slate-800 text-white hover:bg-slate-900 flex items-center justify-center shadow-sm"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <img
                          src={qrDataUrl}
                          alt="文章原文 QR Code"
                          className="w-28 h-28 mx-auto object-contain"
                        />
                        <div className="text-[10px] font-semibold text-slate-700">
                          掃碼看文章原文
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <div
                    className={`flex-1 rounded-2xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed min-w-0 shadow-2xs ${
                      isStaticPresentation
                        ? 'bg-slate-800/90 text-slate-200 ring-1 ring-slate-700'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200/80'
                    }`}
                  >
                    <span
                      className={`font-semibold mr-2 ${
                        isStaticPresentation ? 'text-sky-300' : 'text-[#1E40AF]'
                      }`}
                    >
                      第 {String(activePresetPage).padStart(2, '0')} 頁：
                    </span>
                    <span
                      className={`font-semibold ${
                        isStaticPresentation ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      {activePresetSlideMeta?.title || presetDeck.deckTitle}
                    </span>
                    {activePresetSlideMeta?.subtitle && (
                      <span
                        className={`ml-2 hidden md:inline ${
                          isStaticPresentation ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        — {activePresetSlideMeta.subtitle}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={activeIndex <= 0}
                      onClick={() => goToSlide(activeIndex - 1)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors shadow-2xs ${
                        isStaticPresentation
                          ? 'bg-white/10 hover:bg-white/20 text-slate-100'
                          : 'bg-white hover:bg-slate-50 text-slate-700 ring-1 ring-slate-200/80'
                      }`}
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>上一頁</span>
                    </button>
                    <span
                      className={`px-2.5 text-xs font-mono-tabular font-semibold ${
                        isStaticPresentation ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {String(activePresetPage).padStart(2, '0')} /{' '}
                      {String(totalSlides).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      disabled={activeIndex >= totalSlides - 1}
                      onClick={() => goToSlide(activeIndex + 1)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors shadow-2xs ${activeTheme.primaryButton}`}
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
              <div className="w-14 h-14 rounded-3xl bg-white shadow-sm ring-1 ring-slate-200/80 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-[#1E40AF] animate-spin" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-editorial text-xl font-bold text-slate-900">
                  {audienceStyle === 'co-prep'
                    ? `正在整理共備說課手冊（${activeCountMeta.rangeText}）`
                    : `正在編排現場投影簡報（${activeCountMeta.rangeText}）`}
                </h3>
                <p className="text-sm text-slate-500 leading-relaxed">
                  {audienceStyle === 'co-prep'
                    ? `正在剖析「${post.title}」的教材脈絡、學生迷思概念與關鍵提問...`
                    : `正在提煉「${post.title}」的核心重點，編排成清楚好讀的 ${activeCountMeta.label}簡報...`}
                </p>
              </div>
            </div>
          ) : errorMsg ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center max-w-lg mx-auto space-y-4 py-12">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 ring-1 ring-rose-200 flex items-center justify-center text-rose-600">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-slate-900">
                  無法自動生成簡報
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {errorMsg}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    void generateDeck(post, audienceStyle, slideCountMode, true)
                  }
                  className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${activeTheme.primaryButton}`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>再試一次</span>
                </button>
                {deck && (
                  <button
                    type="button"
                    onClick={() => setErrorMsg(null)}
                    className="px-4 py-2 rounded-xl bg-white text-slate-700 ring-1 ring-slate-200 text-xs font-semibold hover:bg-slate-50 transition-colors"
                  >
                    繼續檢視目前簡報
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl bg-slate-200/75 text-slate-700 text-xs font-medium hover:bg-slate-300/75 transition-colors"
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
                <div className="bg-white text-slate-900 rounded-3xl ring-1 ring-slate-200/90 shadow-[0_18px_48px_-18px_rgba(15,23,42,0.12)] p-5 sm:p-8 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200/85">
                    <div className="text-sm font-bold text-[#1E40AF]">
                      微調第 {activeIndex + 1} 頁投影片內容
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsEditingSlide(false)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${activeTheme.primaryButton}`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>套用預覽</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">
                        段落標籤
                      </label>
                      <input
                        type="text"
                        value={currentSlide.kicker}
                        onChange={(e) =>
                          updateCurrentSlide({kicker: e.target.value})
                        }
                        className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#1E40AF]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">
                        投影片標題
                      </label>
                      <input
                        type="text"
                        value={currentSlide.heading}
                        onChange={(e) =>
                          updateCurrentSlide({heading: e.target.value})
                        }
                        className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#1E40AF]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">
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
                      className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#1E40AF]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">
                        教學亮點／提問框（選填）
                      </label>
                      <input
                        type="text"
                        value={currentSlide.highlightBox}
                        onChange={(e) =>
                          updateCurrentSlide({highlightBox: e.target.value})
                        }
                        className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#1E40AF]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700">
                        講者備忘講稿
                      </label>
                      <input
                        type="text"
                        value={currentSlide.speakerNotes}
                        onChange={(e) =>
                          updateCurrentSlide({speakerNotes: e.target.value})
                        }
                        className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#1E40AF]"
                      />
                    </div>
                  </div>

                  {/* Multimedia Attachment Picker / Editor */}
                  <div className="pt-3 border-t border-slate-200/80 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700">
                        搭配文章圖檔／影片／外部連結（選填）
                      </label>
                      {currentSlide.mediaUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentSlide({
                              mediaUrl: undefined,
                              mediaKind: undefined,
                              mediaCaption: undefined,
                            })
                          }
                          className="text-xs font-medium text-rose-700 hover:text-rose-800 inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>移除此頁媒體</span>
                        </button>
                      )}
                    </div>

                    {articleMediaList.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] text-slate-500">
                          從本篇文章已擷取的媒體資源一鍵挑選：
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                          {articleMediaList.map((item) => {
                            const selected = currentSlide.mediaUrl === item.url;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() =>
                                  updateCurrentSlide({
                                    mediaUrl: item.url,
                                    mediaKind: item.kind,
                                    mediaCaption: item.caption,
                                  })
                                }
                                title={item.url}
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium inline-flex items-center gap-1.5 transition-all max-w-[240px] ${
                                  selected
                                    ? 'bg-[#EFF6FF] text-[#1E3A8A] ring-1 ring-[#1E40AF]/45 font-semibold'
                                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 ring-1 ring-slate-200/80'
                                }`}
                              >
                                {item.kind === 'video' ? (
                                  <Video className="w-3 h-3 shrink-0 text-rose-600" />
                                ) : item.kind === 'link' ? (
                                  <Link2 className="w-3 h-3 shrink-0 text-emerald-700" />
                                ) : (
                                  <ImageIcon className="w-3 h-3 shrink-0 text-[#1E40AF]" />
                                )}
                                <span className="truncate">{item.caption}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-3 space-y-1">
                        <label className="text-[11px] font-medium text-slate-600">
                          資源類型
                        </label>
                        <select
                          value={currentSlide.mediaKind || 'image'}
                          onChange={(e) =>
                            updateCurrentSlide({
                              mediaKind: e.target.value as SlideMediaKind,
                            })
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#1E40AF]"
                        >
                          <option value="image">教學圖片</option>
                          <option value="video">教學影片</option>
                          <option value="link">外部資源連結</option>
                        </select>
                      </div>
                      <div className="sm:col-span-5 space-y-1">
                        <label className="text-[11px] font-medium text-slate-600">
                          媒體網址（URL）
                        </label>
                        <input
                          type="url"
                          placeholder="https://... 或 Google 雲端／YouTube 連結"
                          value={currentSlide.mediaUrl || ''}
                          onChange={(e) => {
                            const nextUrl = e.target.value.trim();
                            updateCurrentSlide(
                              nextUrl
                                ? {
                                    mediaUrl: nextUrl,
                                    mediaKind: currentSlide.mediaKind || 'image',
                                  }
                                : {
                                    mediaUrl: undefined,
                                    mediaKind: undefined,
                                    mediaCaption: undefined,
                                  },
                            );
                          }}
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#1E40AF]"
                        />
                      </div>
                      <div className="sm:col-span-4 space-y-1">
                        <label className="text-[11px] font-medium text-slate-600">
                          圖說或資源名稱
                        </label>
                        <input
                          type="text"
                          placeholder="簡短說明此圖／影片／連結"
                          value={currentSlide.mediaCaption || ''}
                          onChange={(e) =>
                            updateCurrentSlide({mediaCaption: e.target.value})
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#1E40AF]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (() => {
                const isCoverSlide =
                  activeIndex === 0 || currentSlide.slideType === 'cover';
                const cleanBullets = currentSlide.bullets.filter(Boolean);
                const maxStageBullets = audienceStyle === 'teaching' ? 4 : 5;
                const displayBullets = cleanBullets.slice(0, maxStageBullets);
                const isStepsSlide = currentSlide.slideType === 'steps';
                const isHighlightsSplit =
                  currentSlide.slideType === 'highlights' &&
                  Boolean(currentSlide.highlightBox);
                const isTakeawaySlide = currentSlide.slideType === 'takeaway';
                const hasSideCoverVisual =
                  isCoverSlide && hasCover && !(showCornerQr && qrDataUrl);
                const hasValidMedia = Boolean(
                  currentSlide.mediaUrl &&
                    currentSlide.mediaKind &&
                    isSafeMediaUrl(currentSlide.mediaUrl),
                );
                const isDarkSlideTheme = deckTheme === 'obsidian-stage';

                const renderSlideMediaPanel = (compact = false) => {
                  if (
                    !hasValidMedia ||
                    !currentSlide.mediaUrl ||
                    !currentSlide.mediaKind
                  ) {
                    return null;
                  }
                  const rawUrl = currentSlide.mediaUrl;
                  const kind = currentSlide.mediaKind;
                  const caption =
                    currentSlide.mediaCaption ||
                    getMediaHostLabel(rawUrl, kind);
                  const cardSurface = isDarkSlideTheme
                    ? 'bg-[#19263B] border border-slate-700/80 text-slate-100'
                    : 'bg-white border border-slate-200/90 text-slate-800 shadow-xs';
                  const subSurfaceText = isDarkSlideTheme
                    ? 'text-slate-300'
                    : 'text-slate-500';

                  if (kind === 'image') {
                    const imgSrc = normalizeDriveImageUrl(rawUrl);
                    return (
                      <div
                        className={`w-full rounded-2xl overflow-hidden flex flex-col ${cardSurface}`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({url: imgSrc, caption})
                          }
                          title="點擊放大檢視圖片"
                          className={`group relative w-full overflow-hidden flex items-center justify-center ${
                            isDarkSlideTheme ? 'bg-slate-950/45' : 'bg-slate-50'
                          } ${compact ? 'h-[155px] sm:h-[185px]' : 'aspect-[16/10] max-h-[250px]'}`}
                        >
                          <img
                            src={imgSrc}
                            alt={caption}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={(e) =>
                              handleJournalImageError(e.currentTarget)
                            }
                            className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                          <span className="absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-slate-950/70 text-white text-[11px] font-medium inline-flex items-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity">
                            <ZoomIn className="w-3 h-3" />
                            <span>放大圖檔</span>
                          </span>
                        </button>
                        <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium truncate min-w-0">
                            {caption}
                          </span>
                          <span
                            className={`text-[10px] shrink-0 ${subSurfaceText}`}
                          >
                            點圖可放大
                          </span>
                        </div>
                      </div>
                    );
                  }

                  if (kind === 'video') {
                    const embeddableVideo = toSlideEmbeddableUrl(rawUrl, 'video');
                    const directVideo = isDirectVideoFileUrl(rawUrl);
                    const canPlayInline = Boolean(embeddableVideo || directVideo);
                    const isPlayingHere = playingVideoSlideIdx === activeIndex;
                    const thumbUrl = getVideoThumbnailUrl(rawUrl);
                    const hostLabel = getMediaHostLabel(rawUrl, 'video');

                    return (
                      <div
                        className={`w-full rounded-2xl overflow-hidden flex flex-col ${cardSurface}`}
                      >
                        <div
                          className={`relative w-full bg-slate-950 overflow-hidden ${
                            compact ? 'h-[160px] sm:h-[190px]' : 'aspect-video max-h-[250px]'
                          }`}
                        >
                          {isPlayingHere && canPlayInline ? (
                            directVideo ? (
                              <video
                                src={rawUrl}
                                controls
                                autoPlay
                                playsInline
                                className="w-full h-full object-contain bg-black"
                              />
                            ) : (
                              <iframe
                                src={embeddableVideo || rawUrl}
                                title={caption}
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                                className="w-full h-full border-0"
                              />
                            )
                          ) : (
                            <div className="relative w-full h-full flex items-center justify-center">
                              {thumbUrl && (
                                <img
                                  src={thumbUrl}
                                  alt={caption}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="absolute inset-0 w-full h-full object-cover opacity-75"
                                />
                              )}
                              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-slate-950/30" />
                              <div className="relative z-10 flex flex-col items-center gap-2 px-4 text-center">
                                {canPlayInline ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPlayingVideoSlideIdx(activeIndex)
                                    }
                                    className="w-12 h-12 rounded-full bg-white text-slate-900 hover:scale-105 transition-transform shadow-lg flex items-center justify-center"
                                    aria-label="在簡報內播放影片"
                                  >
                                    <Play className="w-5 h-5 fill-current ml-0.5" />
                                  </button>
                                ) : (
                                  <div className="w-11 h-11 rounded-2xl bg-white/15 text-white flex items-center justify-center">
                                    <Video className="w-5 h-5" />
                                  </div>
                                )}
                                <span className="text-[11px] font-semibold text-white/95 line-clamp-1">
                                  {hostLabel}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-medium truncate min-w-0 flex-1">
                            {caption}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            {canPlayInline && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPlayingVideoSlideIdx(
                                    isPlayingHere ? null : activeIndex,
                                  )
                                }
                                className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${activeTheme.primaryButton}`}
                              >
                                {isPlayingHere ? '收合播放器' : '簡報內播放'}
                              </button>
                            )}
                            <a
                              href={rawUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                                isDarkSlideTheme
                                  ? 'bg-white/10 hover:bg-white/20 text-slate-100'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                              }`}
                            >
                              <span>開新分頁</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  // kind === 'link'
                  const embeddableLink = toSlideEmbeddableUrl(rawUrl, 'link');
                  const hostLabel = getMediaHostLabel(rawUrl, 'link');
                  return (
                    <div
                      className={`w-full rounded-2xl p-4 flex flex-col justify-between gap-3 ${cardSurface}`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${activeTheme.stepBadge}`}
                        >
                          <Link2 className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div
                            className={`text-[11px] font-bold ${activeTheme.kickerText}`}
                          >
                            隨附資源 · {hostLabel}
                          </div>
                          <div className="text-sm font-semibold leading-snug line-clamp-2">
                            {caption}
                          </div>
                          <div
                            className={`text-[11px] truncate font-mono-tabular ${subSurfaceText}`}
                          >
                            {rawUrl}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {embeddableLink && (
                          <button
                            type="button"
                            onClick={() =>
                              setEmbeddedPreview({
                                url: embeddableLink,
                                title: caption,
                                originalUrl: rawUrl,
                              })
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${activeTheme.primaryButton}`}
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                            <span>簡報內預覽互動</span>
                          </button>
                        )}
                        <a
                          href={rawUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                            embeddableLink
                              ? isDarkSlideTheme
                                ? 'bg-white/10 hover:bg-white/20 text-slate-100'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                              : activeTheme.primaryButton
                          }`}
                        >
                          <span>開啟外部資源</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  );
                };

                const renderCornerQrCard = (compact = false) =>
                  showCornerQr && qrDataUrl ? (
                    <div
                      className={`relative bg-white rounded-2xl ring-1 ring-slate-200/85 p-2.5 text-center shadow-sm ${
                        compact ? 'w-32 sm:w-36' : 'w-36 sm:w-44'
                      } space-y-1.5`}
                    >
                      <button
                        type="button"
                        onClick={() => setShowCornerQr(false)}
                        aria-label="關閉文章 QR Code"
                        className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-slate-800 text-white hover:bg-slate-900 flex items-center justify-center shadow-sm"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <img
                        src={qrDataUrl}
                        alt={`掃碼開啟「${post.title}」`}
                        className={`${
                          compact ? 'w-24 h-24 sm:w-28 sm:h-28' : 'w-28 h-28 sm:w-36 sm:h-36'
                        } mx-auto object-contain`}
                      />
                      <div className="text-[10px] font-semibold text-slate-700">
                        掃碼閱讀期刊原文
                      </div>
                    </div>
                  ) : null;

                const aiSlideElement = isCoverSlide ? (
                  /* Cover Slide: High-contrast presentation keynote cover with optional side media card (zero watermark bleed behind text) */
                  <section
                    ref={slideCardRef}
                    className={`relative w-full h-full shrink-0 rounded-3xl ${activeTheme.coverSection} ${activeTheme.slideShadow} overflow-hidden sm:min-h-[480px] lg:aspect-[16/9] flex flex-col justify-between gap-4 p-6 sm:p-10 lg:p-12`}
                  >
                    <div className="relative z-10 flex flex-col gap-3">
                      <span
                        aria-hidden="true"
                        className={`w-12 h-1.5 rounded-full ${activeTheme.coverAccentBar}`}
                      />
                      <div
                        className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm font-semibold ${activeTheme.coverMetaText}`}
                      >
                        <span>{siteTitle}</span>
                        <span aria-hidden="true" className="opacity-45">
                          ·
                        </span>
                        <span className="font-mono-tabular">
                          {post.academicYear}
                        </span>
                        {categoryText && (
                          <>
                            <span aria-hidden="true" className="opacity-45">
                              ·
                            </span>
                            <span className="font-normal opacity-90">
                              {categoryText}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center my-auto py-2">
                      <div
                        className={`${
                          (showCornerQr && qrDataUrl) || hasSideCoverVisual
                            ? 'lg:col-span-7 xl:col-span-8'
                            : 'lg:col-span-12'
                        } space-y-4 min-w-0`}
                      >
                        <h1
                          className={`font-editorial text-2xl sm:text-4xl lg:text-[42px] font-bold leading-[1.24] text-balance ${activeTheme.coverTitleText}`}
                        >
                          {deck.deckTitle || currentSlide.heading}
                        </h1>
                        <p
                          className={`text-sm sm:text-lg leading-relaxed max-w-3xl ${activeTheme.coverSubText}`}
                        >
                          {deck.deckSubtitle}
                        </p>

                        {displayBullets.length > 0 && (
                          <ul className="pt-2 space-y-2">
                            {displayBullets.slice(0, 3).map((item, idx) => (
                              <li
                                key={idx}
                                className={`flex items-start gap-3 py-1.5 border-b last:border-b-0 ${activeTheme.coverAgendaRow} text-sm sm:text-base ${activeTheme.coverAgendaText}`}
                              >
                                <span
                                  className={`mt-0.5 px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-bold shrink-0 ${activeTheme.coverAgendaIndex}`}
                                >
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                <span className="leading-snug">{item}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {showCornerQr && qrDataUrl ? (
                        <div className="hidden lg:flex lg:col-span-5 xl:col-span-4 justify-end">
                          {renderCornerQrCard(false)}
                        </div>
                      ) : hasSideCoverVisual ? (
                        <div className="hidden sm:flex lg:col-span-5 xl:col-span-4 justify-end">
                          <div className="w-full max-w-[320px] aspect-[4/3] rounded-2xl overflow-hidden ring-1 ring-white/20 shadow-xl bg-black/20">
                            <img
                              src={normalizedCover}
                              alt={post.title}
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() => setCoverBroken(true)}
                              className="w-full h-full object-cover object-center"
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <footer
                      className={`relative z-10 pt-3.5 border-t ${activeTheme.coverDivider} flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm ${activeTheme.coverFooterText}`}
                    >
                      <div className="truncate">
                        撰稿與彙整：{post.author || 'Pes'} · {post.publishedAt}
                      </div>
                      <div
                        className={`font-mono-tabular font-bold shrink-0 ${activeTheme.coverPageText}`}
                      >
                        01 / {String(totalSlides).padStart(2, '0')}
                      </div>
                    </footer>
                  </section>
                ) : (
                  /* Content Slides: Structured Layout Variants by slideType + Presentation Palette */
                  <section
                    ref={slideCardRef}
                    className={`relative w-full h-full shrink-0 rounded-3xl ${activeTheme.slideSection} ${activeTheme.slideShadow} overflow-hidden sm:min-h-[480px] lg:aspect-[16/9] flex flex-col justify-between gap-4 p-6 sm:p-10 lg:p-12`}
                  >
                    <div className={`space-y-2.5 pb-4 border-b ${activeTheme.divider}`}>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            aria-hidden="true"
                            className={`w-6 h-1.5 rounded-full shrink-0 ${activeTheme.accentBar}`}
                          />
                          <span
                            className={`text-xs sm:text-sm font-bold tracking-wide truncate ${activeTheme.kickerText}`}
                          >
                            {audienceStyle === 'co-prep'
                              ? `共備說課 · ${currentSlide.kicker}`
                              : currentSlide.kicker}
                          </span>
                        </div>
                        <span
                          className={`text-xs font-mono-tabular shrink-0 ${activeTheme.metaMutedText}`}
                        >
                          {audienceStyle === 'co-prep'
                            ? `${post.academicYear} · ${categoryText}`
                            : `${post.academicYear}`}
                        </span>
                      </div>
                      <h2
                        className={`font-editorial text-xl sm:text-3xl lg:text-[36px] font-bold leading-[1.26] text-balance ${activeTheme.headingText}`}
                      >
                        {currentSlide.heading}
                      </h2>
                    </div>

                    <div className="my-auto py-2 min-w-0">
                      {isStepsSlide ? (
                        /* Steps Layout: Horizontal Multi-Column Process Flow Cards + Optional Companion Media */
                        <div className="space-y-4">
                          <div
                            className={`grid grid-cols-1 gap-3.5 ${
                              displayBullets.length >= 3
                                ? 'md:grid-cols-3'
                                : displayBullets.length === 2
                                  ? 'md:grid-cols-2'
                                  : ''
                            }`}
                          >
                            {displayBullets.map((bullet, idx) => (
                              <div
                                key={idx}
                                className={`rounded-2xl p-4 sm:p-5 flex flex-col gap-2.5 ${activeTheme.stepCard}`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={`px-2.5 py-1 rounded-lg text-xs font-mono-tabular font-bold ${activeTheme.stepBadge}`}
                                  >
                                    步驟 {String(idx + 1).padStart(2, '0')}
                                  </span>
                                </div>
                                <p
                                  className={`${
                                    audienceStyle === 'teaching'
                                      ? 'text-base sm:text-xl font-semibold'
                                      : 'text-sm sm:text-base font-medium'
                                  } leading-relaxed ${activeTheme.bulletText}`}
                                >
                                  {bullet}
                                </p>
                              </div>
                            ))}
                          </div>

                          {(currentSlide.highlightBox ||
                            hasValidMedia ||
                            (showCornerQr && qrDataUrl)) && (
                            <div className="grid grid-cols-1 lg:grid-cols-12 items-end gap-4">
                              {currentSlide.highlightBox && (
                                <div
                                  className={`${
                                    hasValidMedia
                                      ? 'lg:col-span-6'
                                      : showCornerQr && qrDataUrl
                                        ? 'lg:col-span-9'
                                        : 'lg:col-span-12'
                                  } px-5 py-3.5 rounded-2xl ${activeTheme.highlightBox}`}
                                >
                                  <div
                                    className={`text-xs font-bold mb-1 ${activeTheme.highlightLabel}`}
                                  >
                                    {audienceStyle === 'co-prep'
                                      ? '流程關鍵提醒'
                                      : '課堂引導提示'}
                                  </div>
                                  <p
                                    className={`text-sm sm:text-base font-medium leading-relaxed ${activeTheme.highlightText}`}
                                  >
                                    {currentSlide.highlightBox}
                                  </p>
                                </div>
                              )}
                              {hasValidMedia && (
                                <div
                                  className={
                                    currentSlide.highlightBox
                                      ? showCornerQr && qrDataUrl
                                        ? 'lg:col-span-4'
                                        : 'lg:col-span-6'
                                      : showCornerQr && qrDataUrl
                                        ? 'lg:col-span-9'
                                        : 'lg:col-span-12'
                                  }
                                >
                                  {renderSlideMediaPanel(true)}
                                </div>
                              )}
                              {showCornerQr && qrDataUrl && (
                                <div className="hidden lg:flex lg:col-span-2 justify-end shrink-0">
                                  {renderCornerQrCard(true)}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : isHighlightsSplit ? (
                        /* Highlights Layout: Two-Zone Focal Split (Points + Highlight / Media Showcase) */
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-center">
                          <div className="lg:col-span-7 space-y-4">
                            <ul
                              className={
                                audienceStyle === 'teaching'
                                  ? 'space-y-4 sm:space-y-5'
                                  : 'space-y-3'
                              }
                            >
                              {displayBullets.map((bullet, idx) => (
                                <li
                                  key={idx}
                                  className={`flex items-start gap-3.5 ${
                                    audienceStyle === 'teaching'
                                      ? 'text-lg sm:text-2xl font-semibold leading-[1.45]'
                                      : 'text-sm sm:text-base lg:text-[18px] font-medium leading-[1.55]'
                                  } ${activeTheme.bulletText}`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`mt-2.5 w-2.5 h-2.5 rounded-xs shrink-0 ${activeTheme.bulletDot}`}
                                  />
                                  <span>{bullet}</span>
                                </li>
                              ))}
                            </ul>

                            {hasValidMedia && currentSlide.highlightBox && (
                              <div
                                className={`rounded-2xl p-4 space-y-1.5 ${activeTheme.highlightBox}`}
                              >
                                <div
                                  className={`text-xs font-bold tracking-wide ${activeTheme.highlightLabel}`}
                                >
                                  {audienceStyle === 'co-prep'
                                    ? '共備焦點 · 學生迷思與關鍵提問'
                                    : '核心教學亮點'}
                                </div>
                                <p
                                  className={`text-sm sm:text-base font-semibold leading-relaxed ${activeTheme.highlightText}`}
                                >
                                  {currentSlide.highlightBox}
                                </p>
                              </div>
                            )}
                          </div>

                          <div className="lg:col-span-5 flex flex-col gap-3 items-stretch lg:items-end">
                            {hasValidMedia ? (
                              renderSlideMediaPanel(false)
                            ) : (
                              <div
                                className={`w-full rounded-2xl p-5 sm:p-6 space-y-2 ${activeTheme.highlightBox}`}
                              >
                                <div
                                  className={`text-xs font-bold tracking-wide ${activeTheme.highlightLabel}`}
                                >
                                  {audienceStyle === 'co-prep'
                                    ? '共備焦點 · 學生迷思與關鍵提問'
                                    : '核心教學亮點'}
                                </div>
                                <p
                                  className={`text-base sm:text-lg font-semibold leading-relaxed ${activeTheme.highlightText}`}
                                >
                                  {currentSlide.highlightBox}
                                </p>
                              </div>
                            )}
                            {showCornerQr && qrDataUrl && (
                              <div className="hidden lg:flex">
                                {renderCornerQrCard(true)}
                              </div>
                            )}
                          </div>
                        </div>
                      ) : isTakeawaySlide ? (
                        /* Takeaway Layout: Executive Summary Grid + Synthesis Callout + Optional Media */
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                          <div
                            className={`${
                              hasValidMedia
                                ? 'lg:col-span-7'
                                : showCornerQr && qrDataUrl
                                  ? 'lg:col-span-9'
                                  : 'lg:col-span-12'
                            } space-y-4`}
                          >
                            <div
                              className={`grid grid-cols-1 gap-3 ${
                                displayBullets.length >= 2
                                  ? 'sm:grid-cols-2'
                                  : ''
                              }`}
                            >
                              {displayBullets.map((bullet, idx) => (
                                <div
                                  key={idx}
                                  className={`rounded-2xl p-4 flex items-start gap-3 ${activeTheme.stepCard}`}
                                >
                                  <span
                                    className={`mt-0.5 px-2 py-0.5 rounded-md text-xs font-mono-tabular font-bold shrink-0 ${activeTheme.stepBadge}`}
                                  >
                                    {String(idx + 1).padStart(2, '0')}
                                  </span>
                                  <p
                                    className={`${
                                      audienceStyle === 'teaching'
                                        ? 'text-base sm:text-lg font-semibold'
                                        : 'text-sm sm:text-base font-medium'
                                    } leading-relaxed ${activeTheme.bulletText}`}
                                  >
                                    {bullet}
                                  </p>
                                </div>
                              ))}
                            </div>

                            {currentSlide.highlightBox && (
                              <div
                                className={`px-5 py-4 rounded-2xl ${activeTheme.highlightBox}`}
                              >
                                <div
                                  className={`text-xs font-bold mb-1 ${activeTheme.highlightLabel}`}
                                >
                                  課堂總結與延伸思考
                                </div>
                                <p
                                  className={`text-sm sm:text-lg font-semibold leading-relaxed ${activeTheme.highlightText}`}
                                >
                                  {currentSlide.highlightBox}
                                </p>
                              </div>
                            )}
                          </div>

                          {(hasValidMedia || (showCornerQr && qrDataUrl)) && (
                            <div
                              className={`${
                                hasValidMedia ? 'lg:col-span-5' : 'hidden lg:flex lg:col-span-3'
                              } flex flex-col gap-3 items-stretch lg:items-end`}
                            >
                              {hasValidMedia && renderSlideMediaPanel(false)}
                              {showCornerQr && qrDataUrl && (
                                <div className="hidden lg:flex">
                                  {renderCornerQrCard(true)}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        /* Overview / Standard Editorial Presentation Layout */
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                          <div
                            className={`${
                              hasValidMedia
                                ? 'lg:col-span-7'
                                : showCornerQr && qrDataUrl
                                  ? 'lg:col-span-9'
                                  : 'lg:col-span-12'
                            } space-y-5`}
                          >
                            <ul
                              className={
                                audienceStyle === 'teaching'
                                  ? 'space-y-4 sm:space-y-5'
                                  : 'space-y-3 sm:space-y-3.5'
                              }
                            >
                              {displayBullets.map((bullet, idx) => (
                                <li
                                  key={idx}
                                  className={`flex items-start gap-3.5 ${
                                    audienceStyle === 'teaching'
                                      ? hasValidMedia
                                        ? 'text-base sm:text-xl lg:text-[22px] font-semibold leading-[1.46]'
                                        : 'text-lg sm:text-2xl lg:text-[25px] font-semibold leading-[1.46]'
                                      : 'text-sm sm:text-base lg:text-[18px] font-medium leading-[1.6]'
                                  } ${activeTheme.bulletText}`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`mt-2.5 w-2.5 h-2.5 rounded-xs shrink-0 ${activeTheme.bulletDot}`}
                                  />
                                  <span>{bullet}</span>
                                </li>
                              ))}
                            </ul>

                            {currentSlide.highlightBox && (
                              <div
                                className={`px-5 py-4 rounded-2xl ${activeTheme.highlightBox}`}
                              >
                                {audienceStyle === 'co-prep' && (
                                  <div
                                    className={`text-xs font-bold mb-1 ${activeTheme.highlightLabel}`}
                                  >
                                    共備焦點 · 學生迷思與關鍵提問
                                  </div>
                                )}
                                <p
                                  className={`text-sm sm:text-base font-medium leading-relaxed ${activeTheme.highlightText}`}
                                >
                                  {currentSlide.highlightBox}
                                </p>
                              </div>
                            )}
                          </div>

                          {(hasValidMedia || (showCornerQr && qrDataUrl)) && (
                            <div
                              className={`${
                                hasValidMedia ? 'lg:col-span-5' : 'hidden lg:flex lg:col-span-3'
                              } flex flex-col gap-3 items-stretch lg:items-end`}
                            >
                              {hasValidMedia && renderSlideMediaPanel(false)}
                              {showCornerQr && qrDataUrl && (
                                <div className="hidden lg:flex">
                                  {renderCornerQrCard(true)}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <footer
                      className={`pt-3.5 border-t ${activeTheme.divider} flex items-center justify-between gap-3 text-xs sm:text-sm ${activeTheme.footerText}`}
                    >
                      <span className="truncate min-w-0">
                        {siteTitle} · {post.title}
                      </span>
                      <span
                        className={`font-mono-tabular font-bold shrink-0 ${activeTheme.pageNumText}`}
                      >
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
                  <div className="w-full max-h-[70dvh] sm:max-h-[76dvh] overflow-auto overscroll-contain rounded-3xl">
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
                  <div
                    className={`flex-1 rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed shadow-2xs ${
                      isStaticPresentation
                        ? 'bg-slate-800/90 text-slate-200 ring-1 ring-slate-700'
                        : 'bg-white text-slate-700 ring-1 ring-slate-200/80'
                    }`}
                  >
                    <span
                      className={`font-semibold mr-2 ${
                        isStaticPresentation ? 'text-sky-300' : 'text-[#1E40AF]'
                      }`}
                    >
                      {audienceStyle === 'co-prep'
                        ? '說課備忘：'
                        : '講者備忘：'}
                    </span>
                    <span>{currentSlide.speakerNotes}</span>
                  </div>
                ) : (
                  <div
                    className={`text-xs flex flex-wrap items-center gap-2 ${
                      isStaticPresentation ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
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
                          className="text-rose-700 hover:text-rose-800 underline underline-offset-2 inline-flex items-center gap-1 disabled:opacity-50"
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
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors shadow-2xs ${
                      isStaticPresentation
                        ? 'bg-white/10 hover:bg-white/20 text-slate-100'
                        : 'bg-white hover:bg-slate-50 text-slate-700 ring-1 ring-slate-200/80'
                    }`}
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>上一頁</span>
                  </button>
                  <span
                    className={`px-2.5 text-xs font-mono-tabular font-semibold ${
                      isStaticPresentation ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {String(activeIndex + 1).padStart(2, '0')} /{' '}
                    {String(totalSlides).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    disabled={activeIndex >= totalSlides - 1}
                    onClick={() => goToSlide(activeIndex + 1)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors shadow-2xs ${activeTheme.primaryButton}`}
                  >
                    <span>下一頁</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Idle Setup Screen: Let user choose style, slide count & report theme before calling AI */
            <div className="flex-1 flex flex-col justify-center py-2 sm:py-6">
              <section className="my-auto w-full max-w-2xl mx-auto rounded-3xl ring-1 ring-slate-200/90 bg-white shadow-[0_18px_48px_-18px_rgba(15,23,42,0.12)] p-5 sm:p-9 space-y-6">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-[#EFF6FF] text-[#1E40AF] flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-semibold text-[#1E40AF]">
                      AI 簡報設定就緒
                    </p>
                    <h2 className="font-editorial text-lg sm:text-2xl font-bold text-slate-900 leading-snug text-balance">
                      {post.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                      請先選擇簡報呈現風格、產出頁數與報告配色，確認後再點擊「開始生成簡報」。
                    </p>
                    {articleMediaList.length > 0 && (
                      <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#1E40AF]">
                        <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          已偵測本篇文章含 {articleMediaList.length} 項圖文／影音／連結資源，AI 將自動配對置入對應投影片
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-600">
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
                                ? 'bg-[#EFF6FF] ring-1 ring-[#1E40AF]/40 shadow-2xs'
                                : 'bg-slate-50 hover:bg-slate-100/80 ring-1 ring-slate-200/70'
                            }`}
                          >
                            <div
                              className={`text-sm font-semibold mb-1 ${
                                active ? 'text-[#1E3A8A]' : 'text-slate-900'
                              }`}
                            >
                              {opt.label}
                            </div>
                            <p className="text-xs text-slate-500 leading-relaxed">
                              {opt.hint}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-600">
                        2. AI 產出頁數模式
                      </div>
                      <div className="text-[11px] font-mono-tabular text-slate-500">
                        本篇約 {adaptivePlan.charCount.toLocaleString()} 字 ·{' '}
                        {adaptivePlan.sectionCount} 個脈絡段
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {SLIDE_COUNT_OPTIONS.map((opt) => {
                        const active = slideCountMode === opt.id;
                        const displayRange =
                          opt.id === 'auto'
                            ? adaptivePlan.rangeText
                            : opt.rangeText;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSlideCountMode(opt.id)}
                            title={opt.hint}
                            className={`p-3 rounded-2xl text-center transition-all ${
                              active
                                ? 'bg-[#EFF6FF] ring-1 ring-[#1E40AF]/40 shadow-2xs'
                                : 'bg-slate-50 hover:bg-slate-100/80 ring-1 ring-slate-200/70'
                            }`}
                          >
                            <div
                              className={`text-xs sm:text-sm font-semibold ${
                                active ? 'text-[#1E3A8A]' : 'text-slate-900'
                              }`}
                            >
                              {opt.label}
                            </div>
                            <div
                              className={`text-[11px] font-mono-tabular mt-0.5 ${
                                active && opt.id === 'auto'
                                  ? 'text-[#1E40AF] font-semibold'
                                  : 'text-slate-500'
                              }`}
                            >
                              {displayRange}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {slideCountMode === 'auto'
                        ? `自動依本篇內容深度調整，預計產出 ${adaptivePlan.rangeText}；長篇文章會將各段重點獨立拆頁（最高支援 35 頁），不會被固定頁數截斷。`
                        : activeCountMeta.hint}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-600">
                      3. 報告投影片色系
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {DECK_THEME_LIST.map((theme) => {
                        const active = deckTheme === theme.id;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => handleSelectDeckTheme(theme.id)}
                            className={`p-2.5 rounded-2xl flex items-center justify-center gap-2 transition-all ${
                              active
                                ? 'bg-[#EFF6FF] ring-1 ring-[#1E40AF]/40 shadow-2xs'
                                : 'bg-slate-50 hover:bg-slate-100/80 ring-1 ring-slate-200/70'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`w-3.5 h-3.5 rounded-full shrink-0 ring-1 ring-black/15 ${theme.swatchClass}`}
                            />
                            <span
                              className={`text-xs font-semibold ${
                                active ? 'text-[#1E3A8A]' : 'text-slate-800'
                              }`}
                            >
                              {theme.label}
                            </span>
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
                    className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-medium transition-colors"
                  >
                    暫不生成，返回文章
                  </button>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() =>
                      void generateDeck(post, audienceStyle, slideCountMode, false)
                    }
                    className={`px-6 py-2.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-60 ${activeTheme.primaryButton}`}
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      開始生成簡報（{activeCountMeta.label} ·{' '}
                      {activeCountMeta.rangeText}）
                    </span>
                  </button>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Mobile & Tablet Scannable QR Code Modal Sheet (ensures QR button works immediately on every slide and viewport) */}
      {showCornerQr && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="文章原文 QR Code"
          onClick={() => setShowCornerQr(false)}
          className="lg:hidden fixed inset-0 z-30 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl bg-white text-slate-900 shadow-2xl ring-1 ring-slate-200 p-5 space-y-4 text-center"
          >
            <div className="flex items-start justify-between gap-2 text-left">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#1E40AF] flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 shrink-0" />
                  <span>文章原文 QR Code</span>
                </div>
                <h3 className="text-sm font-bold text-slate-900 mt-1 line-clamp-2 leading-snug">
                  {post.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCornerQr(false)}
                aria-label="關閉 QR Code 視窗"
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 flex items-center justify-center">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`掃碼開啟「${post.title}」`}
                  className="w-44 h-44 object-contain"
                />
              ) : (
                <div className="w-44 h-44 flex flex-col items-center justify-center gap-2 text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin text-[#1E40AF]" />
                  <span className="text-xs">正在產生條碼...</span>
                </div>
              )}
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              使用手機或平板相機掃描條碼，即可直接開啟並閱讀本篇文章原文。
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyShareUrl()}
                className="flex-1 px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                {copiedShareUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>已複製連結</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>複製原文網址</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowCornerQr(false)}
                className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors ${activeTheme.primaryButton}`}
              >
                關閉
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox Overlay */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="放大檢視投影片圖片"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-40 bg-slate-950/88 backdrop-blur-xs flex flex-col items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-3 text-white">
              <div className="text-sm font-semibold truncate min-w-0">
                {lightboxImage.caption}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lightboxImage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>開啟原圖</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="px-3 py-1.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>關閉</span>
                </button>
              </div>
            </div>
            <div className="rounded-2xl overflow-hidden bg-slate-900/90 ring-1 ring-white/15 flex items-center justify-center p-2 sm:p-4 max-h-[82vh]">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.caption}
                referrerPolicy="no-referrer"
                onError={(e) => handleJournalImageError(e.currentTarget)}
                className="max-w-full max-h-[76vh] object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}

      {/* In-Slide Interactive Embed Preview Overlay */}
      {embeddedPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="互動教學資源預覽"
          onClick={() => setEmbeddedPreview(null)}
          className="fixed inset-0 z-40 bg-slate-950/88 backdrop-blur-xs flex flex-col items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-6xl h-[86vh] rounded-3xl overflow-hidden bg-white shadow-2xl ring-1 ring-slate-200 flex flex-col"
          >
            <div className="px-4 sm:px-5 py-3 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Link2 className="w-4 h-4 text-sky-300 shrink-0" />
                <span className="text-sm font-semibold truncate">
                  {embeddedPreview.title}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={embeddedPreview.originalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>開新分頁開啟</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setEmbeddedPreview(null)}
                  className="px-3 py-1.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>返回簡報</span>
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100">
              <iframe
                src={embeddedPreview.url}
                title={embeddedPreview.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
