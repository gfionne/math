import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {User} from 'firebase/auth';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Table2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {JournalPost, PostStatus} from '../types/journal';
import {ACADEMIC_YEAR_OPTIONS, CATEGORY_OPTIONS} from '../data/seedPosts';
import {isHmesStudentEmail} from '../services/googleAuth';
import {DriveUploadResult} from '../services/driveUpload';
import {inferEmbedProvider} from '../services/sheetsDb';
import {isEmbeddedReaderDocumentUrl} from '../utils/ebookToc';
import {
  estimateReadMinutes,
  formatCategories,
  formatCategoryDisplay,
  getCategoryAccent,
  groupPostsByTopic,
  normalizeAcademicYear,
  normalizeDriveImageUrl,
  parseCategories,
  TopicGroup,
} from '../utils/postFormatting';
import {InAppBrowserBanner} from './InAppBrowserBanner';

interface DomainCommunityModalProps {
  isOpen: boolean;
  onClose: () => void;
  siteTitle: string;
  channelLabel?: string;
  spreadsheetId: string;
  posts: JournalPost[];
  filteredPosts: JournalPost[];
  topicGroups: TopicGroup[];
  availableCategories: string[];
  categoryCounts: Map<string, number>;
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  selectedYear: string;
  onSelectYear: (year: string) => void;
  availableYears: string[];
  yearCounts: Map<string, number>;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  onResetFilters: () => void;
  includeDrafts: boolean;
  onToggleIncludeDrafts: (checked: boolean) => void;
  canShowDraftsToggle: boolean;
  isLocked: boolean;
  user: User | null;
  isSigningIn: boolean;
  authError: string | null;
  onClearAuthError: () => void;
  onRequestXimenSignIn: () => void;
  onOpenMeetingCheckin?: () => void;
  onSelectPost: (post: JournalPost) => void;
  onOpenPostEbook?: (post: JournalPost) => void;
  checkPostLocked: (post: JournalPost) => boolean;
  onOpenQuickSwipeDeck?: () => void;
  onOpenShareQr: (url: string, title: string) => void;
  onRefreshSync: () => void;
  isSyncing: boolean;
  canEdit: boolean;
  hasAccessToken?: boolean;
  defaultAuthorName?: string;
  onUploadAttachmentFile?: (
    file: File,
    categoryFolder?: string,
  ) => Promise<DriveUploadResult>;
  onQuickPublishPost?: (post: JournalPost) => Promise<void>;
  onOpenEditor: () => void;
  onOpenRssImport: () => void;
  disableEscapeClose?: boolean;
}

type CommunityViewMode = 'cards' | 'list';

export const DomainCommunityModal: React.FC<DomainCommunityModalProps> = ({
  isOpen,
  onClose,
  siteTitle,
  channelLabel = '領域社群',
  spreadsheetId,
  posts,
  filteredPosts,
  availableCategories,
  categoryCounts,
  selectedCategory,
  onSelectCategory,
  selectedYear,
  onSelectYear,
  availableYears,
  yearCounts,
  searchQuery,
  onSearchQueryChange,
  onResetFilters,
  includeDrafts,
  onToggleIncludeDrafts,
  canShowDraftsToggle,
  isLocked,
  user,
  isSigningIn,
  authError,
  onClearAuthError,
  onRequestXimenSignIn,
  onOpenMeetingCheckin,
  onSelectPost,
  onOpenPostEbook,
  checkPostLocked,
  onOpenShareQr,
  onRefreshSync,
  isSyncing,
  canEdit,
  hasAccessToken = false,
  defaultAuthorName = '西門數學領域教師',
  onUploadAttachmentFile,
  onQuickPublishPost,
  onOpenEditor,
  onOpenRssImport,
  disableEscapeClose = false,
}) => {
  const [viewMode, setViewMode] = useState<CommunityViewMode>('cards');
  const [activeTopicIdx, setActiveTopicIdx] = useState(0);
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const [zoneTransitionDir, setZoneTransitionDir] = useState<
    'up' | 'down' | null
  >(null);
  const [zoneAnimKey, setZoneAnimKey] = useState(0);
  const [isDraggingX, setIsDraggingX] = useState(false);
  const [verticalDragY, setVerticalDragY] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [showMobileSearch, setShowMobileSearch] = useState(false);

  // Streamlined Quick PDF / Ebook Upload Modal State
  const [isQuickPdfModalOpen, setIsQuickPdfModalOpen] = useState(false);
  const [stagedPdfFile, setStagedPdfFile] = useState<File | null>(null);
  const [isDraggingPdfDrop, setIsDraggingPdfDrop] = useState(false);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [isSavingQuickPost, setIsSavingQuickPost] = useState(false);
  const [quickPdfError, setQuickPdfError] = useState<string | null>(null);
  const [quickPdfNotice, setQuickPdfNotice] = useState<string | null>(null);
  const pdfFileInputRef = useRef<HTMLInputElement | null>(null);
  const [quickPostDraft, setQuickPostDraft] = useState<{
    title: string;
    category: string;
    academicYear: string;
    status: PostStatus;
    summary: string;
    embedUrl: string;
    embedLabel: string;
  }>({
    title: '',
    category: '領域會議',
    academicYear: ACADEMIC_YEAR_OPTIONS[0] || '114 學年度',
    status: 'Published',
    summary: '',
    embedUrl: '',
    embedLabel: '',
  });

  // Refs for top synced category ribbon & animated indicator
  const categoryBarRef = useRef<HTMLDivElement | null>(null);
  const categoryTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const listCategoryTabRefs = useRef<Record<string, HTMLButtonElement | null>>(
    {},
  );
  const desktopTopicRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [indicatorMetrics, setIndicatorMetrics] = useState<{
    x: number;
    width: number;
  }>({x: 0, width: 0});

  // Refs for 2D touch & pointer physics
  const stageRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const lastTopicSwitchRef = useRef<number>(0);

  const mouseDragRef = useRef<{
    isDown: boolean;
    startX: number;
    startScrollLeft: number;
    hasDragged: boolean;
  }>({
    isDown: false,
    startX: 0,
    startScrollLeft: 0,
    hasDragged: false,
  });

  const touchPhysicsRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startTime: number;
    lastY: number;
    axisLock: 'x' | 'y' | null;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    lastY: 0,
    axisLock: null,
  });

  // Build full swipeable category zones (filtered by year, drafts, and search — NEVER collapsed to 1 category so vertical swiping always works seamlessly across every zone)
  const swipeScopedPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts
      .filter((p) => {
        if (!includeDrafts && p.status === 'Draft') return false;
        if (
          selectedYear !== '全部年度' &&
          normalizeAcademicYear(p.academicYear) !== selectedYear
        ) {
          return false;
        }
        if (q) {
          const locked = checkPostLocked(p);
          const haystack = (
            locked
              ? [p.title, p.author, p.category, p.academicYear]
              : [
                  p.title,
                  p.summary,
                  p.content,
                  p.author,
                  p.category,
                  p.academicYear,
                ]
          )
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        }
        return true;
      })
      .sort((a, b) => {
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        return b.publishedAt.localeCompare(a.publishedAt);
      });
  }, [posts, includeDrafts, selectedYear, searchQuery, checkPostLocked]);

  const swipeGroups = useMemo<TopicGroup[]>(
    () => groupPostsByTopic(swipeScopedPosts, '全部分類'),
    [swipeScopedPosts],
  );

  // Clamp active indices cleanly whenever filters change
  const safeTopicIdx = Math.max(
    0,
    Math.min(Math.max(0, swipeGroups.length - 1), activeTopicIdx),
  );
  const currentGroup = swipeGroups[safeTopicIdx] ?? null;
  const currentPosts = currentGroup?.posts ?? [];
  const safeCardIdx = Math.max(
    0,
    Math.min(Math.max(0, currentPosts.length - 1), activeCardIdx),
  );
  const prevGroup = safeTopicIdx > 0 ? swipeGroups[safeTopicIdx - 1] : null;
  const nextGroup =
    safeTopicIdx < swipeGroups.length - 1 ? swipeGroups[safeTopicIdx + 1] : null;

  const currentAccent = useMemo(
    () => getCategoryAccent(currentGroup?.topic || '綜合專欄'),
    [currentGroup?.topic],
  );

  // Keep refs to latest indices/counts for native touchmove/touchend listeners
  const latestStateRef = useRef({
    safeTopicIdx,
    totalTopics: swipeGroups.length,
  });
  latestStateRef.current = {
    safeTopicIdx,
    totalTopics: swipeGroups.length,
  };

  // Initialize active topic when modal opens or selectedCategory changes externally
  useEffect(() => {
    if (!isOpen || swipeGroups.length === 0) return;
    if (selectedCategory && selectedCategory !== '全部分類') {
      const idx = swipeGroups.findIndex((g) => g.topic === selectedCategory);
      if (idx !== -1) {
        setActiveTopicIdx(idx);
        setActiveCardIdx(0);
      }
    }
  }, [isOpen, selectedCategory, swipeGroups]);

  const scrollToCard = useCallback(
    (cardIdx: number, behavior: ScrollBehavior = 'smooth') => {
      const rail = railRef.current;
      if (!rail) {
        setActiveCardIdx(Math.max(0, cardIdx));
        return;
      }
      const cards = Array.from(rail.children) as HTMLElement[];
      if (cards.length === 0) return;
      const clamped = Math.max(0, Math.min(cards.length - 1, cardIdx));
      const target = cards[clamped];
      if (!target) return;
      const targetLeft =
        target.offsetLeft - (rail.clientWidth - target.clientWidth) / 2;
      rail.scrollTo({
        left: Math.max(0, targetLeft),
        behavior,
      });
      setActiveCardIdx(clamped);
    },
    [],
  );

  const switchTopic = useCallback(
    (nextIdx: number) => {
      const total = swipeGroups.length;
      if (total === 0) return;
      const clamped = Math.max(0, Math.min(total - 1, nextIdx));
      if (clamped === safeTopicIdx) return;
      lastTopicSwitchRef.current = Date.now();
      setZoneTransitionDir(clamped > safeTopicIdx ? 'up' : 'down');
      setZoneAnimKey((k) => k + 1);
      setActiveTopicIdx(clamped);
      setActiveCardIdx(0);
      requestAnimationFrame(() => {
        if (railRef.current) {
          railRef.current.scrollTo({left: 0, behavior: 'auto'});
        }
      });
    },
    [swipeGroups.length, safeTopicIdx],
  );

  const switchTopicRef = useRef(switchTopic);
  switchTopicRef.current = switchTopic;

  // Measure active tab position for the sliding GPU-composited underline bar
  const updateIndicatorMetrics = useCallback(() => {
    if (viewMode !== 'cards' || !currentGroup) return;
    const activeBtn = categoryTabRefs.current[currentGroup.topic];
    if (!activeBtn) return;
    setIndicatorMetrics({
      x: activeBtn.offsetLeft,
      width: activeBtn.offsetWidth,
    });
  }, [viewMode, currentGroup]);

  useLayoutEffect(() => {
    updateIndicatorMetrics();
  }, [updateIndicatorMetrics, swipeGroups]);

  useEffect(() => {
    if (!isOpen || viewMode !== 'cards') return;
    const onResize = () => updateIndicatorMetrics();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [isOpen, viewMode, updateIndicatorMetrics]);

  // Smoothly scroll the top category ribbon & desktop sidebar so active category visibly glides into center
  useEffect(() => {
    if (!isOpen || viewMode !== 'cards' || !currentGroup) return;
    const raf = requestAnimationFrame(() => {
      const bar = categoryBarRef.current;
      const activeBtn = categoryTabRefs.current[currentGroup.topic];
      if (bar && activeBtn) {
        const targetLeft =
          activeBtn.offsetLeft - bar.clientWidth / 2 + activeBtn.offsetWidth / 2;
        bar.scrollTo({left: Math.max(0, targetLeft), behavior: 'smooth'});
      }
      const deskBtn = desktopTopicRefs.current[safeTopicIdx];
      deskBtn?.scrollIntoView({block: 'nearest', behavior: 'smooth'});
      updateIndicatorMetrics();
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen, viewMode, currentGroup, safeTopicIdx, updateIndicatorMetrics]);

  // Center active category in list mode too
  useEffect(() => {
    if (!isOpen || viewMode !== 'list') return;
    const bar = categoryBarRef.current;
    if (!bar) return;
    if (selectedCategory === '全部分類') {
      bar.scrollTo({left: 0, behavior: 'smooth'});
      return;
    }
    const activeBtn = listCategoryTabRefs.current[selectedCategory];
    if (!activeBtn) return;
    const targetLeft =
      activeBtn.offsetLeft - bar.clientWidth / 2 + activeBtn.offsetWidth / 2;
    bar.scrollTo({left: Math.max(0, targetLeft), behavior: 'smooth'});
  }, [isOpen, viewMode, selectedCategory]);

  // Native non-passive vertical touch swipe physics for silky-smooth zone-to-zone dragging
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!isOpen || isLocked || viewMode !== 'cards' || !stageEl) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      touchPhysicsRef.current = {
        active: true,
        startX: t.clientX,
        startY: t.clientY,
        startTime: Date.now(),
        lastY: t.clientY,
        axisLock: null,
      };
    };

    const handleTouchMove = (e: TouchEvent) => {
      const st = touchPhysicsRef.current;
      if (!st.active || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - st.startX;
      const dy = t.clientY - st.startY;
      st.lastY = t.clientY;

      if (!st.axisLock) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx) * 1.1) {
          st.axisLock = 'y';
        } else {
          st.axisLock = 'x';
        }
      }

      if (st.axisLock === 'y') {
        e.preventDefault();
        const {safeTopicIdx: idx, totalTopics} = latestStateRef.current;
        const canMoveUp = dy < 0 && idx < totalTopics - 1;
        const canMoveDown = dy > 0 && idx > 0;
        const damping = canMoveUp || canMoveDown ? 0.58 : 0.18;
        const clampedY = Math.max(-180, Math.min(180, dy * damping));
        setVerticalDragY(clampedY);
      }
    };

    const finishTouch = (e: TouchEvent) => {
      const st = touchPhysicsRef.current;
      if (!st.active) return;
      const wasY = st.axisLock === 'y';
      st.active = false;
      st.axisLock = null;

      if (!wasY) {
        setVerticalDragY(0);
        return;
      }

      const endY = e.changedTouches[0]?.clientY ?? st.lastY;
      const dy = endY - st.startY;
      const elapsed = Math.max(16, Date.now() - st.startTime);
      const velocity = Math.abs(dy) / elapsed;
      const {safeTopicIdx: idx, totalTopics} = latestStateRef.current;

      const shouldCommit =
        Math.abs(dy) > 54 || (velocity > 0.42 && Math.abs(dy) > 22);

      setVerticalDragY(0);

      if (shouldCommit) {
        if (dy < 0 && idx < totalTopics - 1) {
          switchTopicRef.current(idx + 1);
        } else if (dy > 0 && idx > 0) {
          switchTopicRef.current(idx - 1);
        }
      }
    };

    stageEl.addEventListener('touchstart', handleTouchStart, {passive: true});
    stageEl.addEventListener('touchmove', handleTouchMove, {passive: false});
    stageEl.addEventListener('touchend', finishTouch, {passive: true});
    stageEl.addEventListener('touchcancel', finishTouch, {passive: true});

    return () => {
      stageEl.removeEventListener('touchstart', handleTouchStart);
      stageEl.removeEventListener('touchmove', handleTouchMove);
      stageEl.removeEventListener('touchend', finishTouch);
      stageEl.removeEventListener('touchcancel', finishTouch);
    };
  }, [isOpen, isLocked, viewMode, swipeGroups.length]);

  // Keyboard navigation: Esc closes, ←/→ switches chapter card, ↑/↓ switches category zone
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (disableEscapeClose) return;
        if (isQuickPdfModalOpen) {
          setIsQuickPdfModalOpen(false);
          return;
        }
        onClose();
        return;
      }
      if (isLocked || viewMode !== 'cards' || isQuickPdfModalOpen) return;
      const activeTag = (e.target as HTMLElement)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA') {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        scrollToCard(safeCardIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        scrollToCard(safeCardIdx - 1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        switchTopic(safeTopicIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        switchTopic(safeTopicIdx - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    disableEscapeClose,
    isQuickPdfModalOpen,
    onClose,
    isLocked,
    viewMode,
    safeCardIdx,
    safeTopicIdx,
    scrollToCard,
    switchTopic,
  ]);

  const quickCategoryOptions = useMemo(() => {
    const set = new Set<string>(CATEGORY_OPTIONS);
    availableCategories.forEach((c) => {
      if (c && c !== '全部分類') set.add(c);
    });
    return Array.from(set);
  }, [availableCategories]);

  const handleOpenQuickPdfModal = useCallback(() => {
    const preferredCat =
      selectedCategory && selectedCategory !== '全部分類'
        ? selectedCategory
        : currentGroup?.topic || '領域會議';
    const preferredYear =
      selectedYear && selectedYear !== '全部年度'
        ? selectedYear
        : ACADEMIC_YEAR_OPTIONS[0] || '114 學年度';
    setStagedPdfFile(null);
    setQuickPdfError(null);
    setQuickPdfNotice(null);
    setQuickPostDraft({
      title: '',
      category: preferredCat,
      academicYear: preferredYear,
      status: 'Published',
      summary: '',
      embedUrl: '',
      embedLabel: '',
    });
    setIsQuickPdfModalOpen(true);
  }, [selectedCategory, selectedYear, currentGroup?.topic]);

  const stageSelectedPdfIntoDraft = (file: File) => {
    setStagedPdfFile(file);
    setQuickPdfError(null);
    const cleanTitle = file.name.replace(/\.[^/.]+$/, '').trim();
    setQuickPostDraft((prev) => ({
      ...prev,
      title: prev.title.trim() ? prev.title : cleanTitle,
      embedLabel: prev.embedLabel.trim() ? prev.embedLabel : cleanTitle,
    }));
    setQuickPdfNotice(
      `已選取「${file.name}」（${(file.size / (1024 * 1024)).toFixed(1)} MB），點擊下方「一鍵上傳並發布」即完成雲端存檔與電子書上架。`,
    );
  };

  const handleSubmitQuickPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onQuickPublishPost) return;
    const cleanTitle = quickPostDraft.title.trim();
    if (!cleanTitle) {
      setQuickPdfError('請輸入文章／電子書標題。');
      return;
    }
    if (!stagedPdfFile && !quickPostDraft.embedUrl.trim()) {
      setQuickPdfError('請選取 PDF / EPUB 檔案，或貼上雲端檔案連結。');
      return;
    }

    setQuickPdfError(null);
    setIsSavingQuickPost(true);
    try {
      let resolvedUrl = quickPostDraft.embedUrl.trim();
      let resolvedLabel = quickPostDraft.embedLabel.trim() || cleanTitle;

      if (stagedPdfFile) {
        if (!onUploadAttachmentFile) {
          throw new Error('目前環境尚未啟用檔案上傳服務，請貼上雲端檔案連結。');
        }
        setIsUploadingPdf(true);
        const primaryCat =
          parseCategories(quickPostDraft.category)[0] || '領域社群';
        const uploaded = await onUploadAttachmentFile(
          stagedPdfFile,
          primaryCat,
        );
        resolvedUrl = uploaded.webViewLink;
        resolvedLabel =
          quickPostDraft.embedLabel.trim() ||
          uploaded.name.replace(/\.[^/.]+$/, '') ||
          cleanTitle;
        setIsUploadingPdf(false);
      }

      const today = new Date().toISOString().slice(0, 10);
      const slugBase = cleanTitle
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32);
      const uniqueSlug = `${slugBase || 'community-ebook'}-${Date.now().toString(36).slice(-4)}`;
      const categoryDisplay =
        formatCategories(parseCategories(quickPostDraft.category)) ||
        '領域會議';

      const newPost: JournalPost = {
        slug: uniqueSlug,
        title: cleanTitle,
        summary:
          quickPostDraft.summary.trim() ||
          `${quickPostDraft.academicYear} · ${categoryDisplay}｜點擊「閱讀電子書」可開啟擬真翻頁或捲動閱讀。`,
        content: quickPostDraft.summary.trim()
          ? `## ${cleanTitle}\n\n${quickPostDraft.summary.trim()}`
          : `## ${cleanTitle}\n\n本篇收錄「${categoryDisplay}」相關檔案與紀錄，歡迎點擊上方或下方「閱讀電子書」瀏覽完整文件內容。`,
        category: categoryDisplay,
        academicYear:
          normalizeAcademicYear(quickPostDraft.academicYear) ||
          quickPostDraft.academicYear,
        publishedAt: today,
        author: user?.displayName || defaultAuthorName,
        isFeatured: false,
        status: quickPostDraft.status,
        coverImageUrl: '',
        embedUrl: resolvedUrl,
        embedLabel: resolvedLabel,
      };

      await onQuickPublishPost(newPost);
      setIsQuickPdfModalOpen(false);
      setStagedPdfFile(null);
      setQuickPdfNotice(null);
    } catch (err: any) {
      setQuickPdfError(err?.message || '上傳或發布文章失敗，請再試一次。');
    } finally {
      setIsUploadingPdf(false);
      setIsSavingQuickPost(false);
    }
  };

  const communityShareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}${
      spreadsheetId
        ? `?sheet=${encodeURIComponent(spreadsheetId)}&tab=community`
        : '?tab=community'
    }`;
  }, [spreadsheetId]);

  if (!isOpen) return null;

  const hasAnyFilter =
    searchQuery.trim() !== '' ||
    selectedYear !== '全部年度' ||
    (viewMode === 'list' && selectedCategory !== '全部分類');

  // Determine vertical drag preview state for live feedback in top ribbon + incoming zone peek
  const dragTargetDirection: 'next' | 'prev' | null =
    verticalDragY <= -14 && nextGroup
      ? 'next'
      : verticalDragY >= 14 && prevGroup
        ? 'prev'
        : null;
  const dragProgress = Math.min(1, Math.abs(verticalDragY) / 72);

  // Horizontal carousel scroll sync & desktop mouse drag handlers
  const handleRailScroll = () => {
    const rail = railRef.current;
    if (!rail) return;
    const cards = Array.from(rail.children) as HTMLElement[];
    if (cards.length === 0) return;

    const railCenter = rail.scrollLeft + rail.clientWidth / 2;
    let closestIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < cards.length; i++) {
      const cardCenter = cards[i].offsetLeft + cards[i].clientWidth / 2;
      const diff = Math.abs(cardCenter - railCenter);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = i;
      }
    }
    if (closestIdx !== activeCardIdx) {
      setActiveCardIdx(closestIdx);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const rail = railRef.current;
    if (!rail) return;
    mouseDragRef.current = {
      isDown: true,
      startX: e.clientX,
      startScrollLeft: rail.scrollLeft,
      hasDragged: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = mouseDragRef.current;
    if (!st.isDown) return;
    const dx = e.clientX - st.startX;
    if (Math.abs(dx) > 6 && !st.hasDragged) {
      st.hasDragged = true;
      setIsDraggingX(true);
    }
    if (st.hasDragged && railRef.current) {
      railRef.current.scrollLeft = st.startScrollLeft - dx;
    }
  };

  const handlePointerUpOrCancel = () => {
    const st = mouseDragRef.current;
    if (!st.isDown) return;
    st.isDown = false;
    const didDrag = st.hasDragged;
    setIsDraggingX(false);

    if (didDrag && railRef.current) {
      const rail = railRef.current;
      const cards = Array.from(rail.children) as HTMLElement[];
      const railCenter = rail.scrollLeft + rail.clientWidth / 2;
      let closestIdx = 0;
      let minDiff = Infinity;
      for (let i = 0; i < cards.length; i++) {
        const cardCenter = cards[i].offsetLeft + cards[i].clientWidth / 2;
        const diff = Math.abs(cardCenter - railCenter);
        if (diff < minDiff) {
          minDiff = diff;
          closestIdx = i;
        }
      }
      scrollToCard(closestIdx, 'smooth');
      setTimeout(() => {
        mouseDragRef.current.hasDragged = false;
      }, 0);
    } else {
      st.hasDragged = false;
    }
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (mouseDragRef.current.hasDragged) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (viewMode !== 'cards' || swipeGroups.length <= 1) return;
    if (
      Math.abs(e.deltaY) > 28 &&
      Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.25
    ) {
      const now = Date.now();
      if (now - lastTopicSwitchRef.current < 420) return;
      if (e.deltaY > 0 && safeTopicIdx < swipeGroups.length - 1) {
        switchTopic(safeTopicIdx + 1);
      } else if (e.deltaY < 0 && safeTopicIdx > 0) {
        switchTopic(safeTopicIdx - 1);
      }
    }
  };

  const renderEmbedIcon = (provider: string) => {
    if (provider === 'Google Meet') {
      return <Video className="w-4 h-4 text-[var(--site-primary)]" />;
    }
    if (provider === 'Google Sheets') {
      return <Table2 className="w-4 h-4 text-[var(--site-primary)]" />;
    }
    return <FileText className="w-4 h-4 text-[var(--site-primary)]" />;
  };

  return (
    <div
      className="fixed inset-0 z-[45] bg-[#FBF9F5] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={channelLabel}
    >
      {/* Top Bar: Clean 3-Zone Editorial Header */}
      <header className="bg-white border-b border-stone-200 shrink-0">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-13 sm:h-15 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>返回</span>
            </button>
            <div className="min-w-0 flex items-baseline gap-2">
              <h1 className="font-editorial text-sm sm:text-xl font-bold text-stone-950 whitespace-nowrap">
                {channelLabel}
              </h1>
              <span className="hidden md:inline-flex items-center gap-1 text-xs font-mono-tabular text-stone-500 whitespace-nowrap shrink-0">
                {isLocked ? (
                  <>
                    <Lock className="w-3 h-3 text-amber-700" />
                    <span className="text-amber-800 font-medium">
                      限西門教師 · @hmes.tp.edu.tw
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="text-emerald-800 font-medium">
                      已驗證西門教師 · 共 {swipeScopedPosts.length} 篇
                    </span>
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {!isLocked && (
              <>
                <div
                  className="inline-flex p-0.5 rounded-lg bg-[#F7F4EE] border border-stone-200"
                  role="tablist"
                  aria-label="領域社群檢視模式"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'cards'}
                    onClick={() => setViewMode('cards')}
                    className={`px-2 sm:px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === 'cards'
                        ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                        : 'text-stone-600 hover:text-stone-950'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                    <span>滑動</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'list'}
                    onClick={() => setViewMode('list')}
                    className={`px-2 sm:px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === 'list'
                        ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                        : 'text-stone-600 hover:text-stone-950'
                    }`}
                  >
                    <List className="w-3.5 h-3.5 shrink-0" />
                    <span>目錄</span>
                  </button>
                </div>

                {onOpenMeetingCheckin && (
                  <button
                    type="button"
                    onClick={onOpenMeetingCheckin}
                    className="hidden md:inline-flex min-h-[36px] px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>會議簽到</span>
                  </button>
                )}

                {canEdit && onQuickPublishPost && (
                  <button
                    type="button"
                    onClick={handleOpenQuickPdfModal}
                    className="min-h-[34px] sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>上傳 PDF</span>
                  </button>
                )}

                {canEdit && (
                  <button
                    type="button"
                    onClick={onOpenEditor}
                    className="hidden sm:inline-flex min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>新增文章</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowMobileSearch((v) => !v)}
                  aria-label="搜尋與篩選"
                  title="搜尋與篩選"
                  className={`sm:hidden min-h-[34px] min-w-[34px] p-1.5 rounded-lg border inline-flex items-center justify-center transition-colors shrink-0 ${
                    showMobileSearch || hasAnyFilter
                      ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)]'
                      : 'bg-white text-stone-700 border-stone-200'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onOpenShareQr(communityShareUrl, `${siteTitle} · ${channelLabel}`)
                  }
                  title="顯示領域社群專區 QR Code"
                  aria-label="顯示領域社群專區 QR Code"
                  className="min-h-[34px] min-w-[34px] p-1.5 sm:p-2 text-stone-700 bg-white border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] inline-flex items-center justify-center transition-colors shrink-0"
                >
                  <QrCode className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>

                <button
                  type="button"
                  onClick={onRefreshSync}
                  disabled={isSyncing}
                  title="從 Google Sheet 重新同步領域社群資料"
                  aria-label="重新同步領域社群"
                  className="min-h-[34px] min-w-[34px] p-1.5 sm:p-2 text-stone-700 bg-white border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] inline-flex items-center justify-center transition-colors disabled:opacity-50 shrink-0"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isSyncing ? 'animate-spin' : ''}`}
                  />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={`關閉${channelLabel}`}
              className="hidden sm:inline-flex min-h-[36px] min-w-[36px] p-2 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg items-center justify-center transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area: Strictly Gated for Ximen Teachers when Locked */}
      {isLocked ? (
        <div className="flex-1 overflow-y-auto flex items-center justify-center p-4 sm:p-8">
          <section
            aria-label="領域社群西門教師驗證閘門"
            className="max-w-lg w-full bg-white border border-stone-200 rounded-2xl shadow-sm p-6 sm:p-8 space-y-5"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-[#F7F4EE] border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-mono-tabular uppercase tracking-wider font-semibold text-[var(--site-primary)]">
                  HMES Math Community · 西門教師專屬專區
                </p>
                <h2 className="font-editorial text-xl sm:text-2xl font-bold text-stone-950 leading-snug">
                  「{channelLabel}」已全區鎖定
                </h2>
              </div>
            </div>

            <p className="text-sm text-stone-700 leading-relaxed">
              本專區彙整臺北市西門國小數學領域社群之共備會議紀錄、公開授課紀錄、校內教學研討與專屬雲端資源，僅提供
              <strong className="font-mono-tabular text-stone-950 mx-1">
                @hmes.tp.edu.tw
              </strong>
              西門國小教職員帳號登入開啟。
            </p>

            {user?.email && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                <div className="font-semibold">
                  {isHmesStudentEmail(user.email)
                    ? '只能西門教師登入'
                    : '目前帳號未具備西門教師專區存取權限'}
                </div>
                <div className="text-amber-900 break-all leading-relaxed">
                  {isHmesStudentEmail(user.email) ? (
                    <>
                      目前登入帳號為{' '}
                      <span className="font-mono-tabular font-semibold">
                        {user.email}
                      </span>
                      （學生帳號），「領域社群」只能西門教師登入開啟，請切換為 @hmes.tp.edu.tw 西門教師帳號。
                    </>
                  ) : (
                    <>
                      目前登入帳號為{' '}
                      <span className="font-mono-tabular font-semibold">
                        {user.email}
                      </span>
                      （非 @hmes.tp.edu.tw 西門國小教師信箱）。請切換並登入西門國小教師 Google 帳號即可解鎖全區內容。
                    </>
                  )}
                </div>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <span className="leading-relaxed break-words">{authError}</span>
                </div>
                <button
                  type="button"
                  onClick={onClearAuthError}
                  className="text-red-700 hover:underline shrink-0"
                >
                  關閉
                </button>
              </div>
            )}

            <InAppBrowserBanner />

            <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={onRequestXimenSignIn}
                disabled={isSigningIn}
                className="flex-1 min-h-[44px] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] disabled:opacity-60 rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {isSigningIn
                    ? '驗證西門帳號中...'
                    : user?.email
                      ? '切換為西門教師帳號（@hmes.tp.edu.tw）'
                      : '登入西門教師帳號（@hmes.tp.edu.tw）'}
                </span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2.5 text-xs sm:text-sm font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-xl transition-colors whitespace-nowrap"
              >
                返回
              </button>
            </div>
          </section>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Upper Synced Strip: Compact Search/Year + Animated Following Category Ribbon */}
          <div className="bg-white border-b border-stone-200 shrink-0">
            <div className="max-w-7xl mx-auto px-3 sm:px-6">
              {/* Collapsible on mobile / always shown on sm+ Search & Year Strip */}
              <div
                className={`${
                  showMobileSearch ? 'flex' : 'hidden sm:flex'
                } flex-col sm:flex-row sm:items-center gap-2 py-2 border-b border-stone-100`}
              >
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => onSearchQueryChange(e.target.value)}
                    placeholder={`搜尋 ${posts.length} 篇領域社群文章、會議紀錄或作者...`}
                    aria-label="搜尋領域社群文章"
                    className="w-full h-9 pl-8 pr-3 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] focus:bg-white"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    aria-label="篩選領域社群學年度"
                    value={selectedYear}
                    onChange={(e) => onSelectYear(e.target.value)}
                    className="h-9 pl-2.5 pr-7 text-xs font-medium text-stone-800 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer shrink-0"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr} ({yearCounts.get(yr) ?? 0})
                      </option>
                    ))}
                  </select>

                  {canShowDraftsToggle && (
                    <label className="px-2.5 h-9 inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 bg-[#FBF9F5] border border-stone-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                      <input
                        type="checkbox"
                        checked={includeDrafts}
                        onChange={(e) => onToggleIncludeDrafts(e.target.checked)}
                        className="rounded border-stone-300 text-[var(--site-primary)] focus:ring-[var(--site-primary)]"
                      />
                      <span>草稿</span>
                    </label>
                  )}

                  {hasAnyFilter && (
                    <button
                      type="button"
                      onClick={onResetFilters}
                      className="h-9 px-2.5 text-xs font-semibold text-stone-700 bg-white border border-stone-300 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] transition-colors whitespace-nowrap shrink-0"
                    >
                      重設
                    </button>
                  )}
                </div>
              </div>

              {/* Upper Category Ribbon: Clearly Syncs & Animates With Vertical Swipe */}
              {viewMode === 'cards' && swipeGroups.length > 0 && (
                <div className="py-2 flex items-center gap-2">
                  {/* Live Zone Index Badge on left so category changes are unmistakably visible */}
                  <div className="flex items-center gap-1 pr-2 border-r border-stone-200 shrink-0">
                    <span
                      key={`idx-badge-${safeTopicIdx}`}
                      className={`font-mono-tabular text-[11px] sm:text-xs font-bold px-1.5 sm:px-2 py-0.5 rounded-md bg-[#F7F4EE] border border-stone-200 animate-topic-slide-up ${currentAccent.textClass}`}
                    >
                      {String(safeTopicIdx + 1).padStart(2, '0')} /{' '}
                      {String(swipeGroups.length).padStart(2, '0')}
                    </span>
                  </div>

                  <div
                    ref={categoryBarRef}
                    role="tablist"
                    aria-label="領域社群類別項目（與上下滑動同步）"
                    className="relative flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1.5 pt-0.5 scroll-smooth"
                  >
                    {swipeGroups.map((grp, idx) => {
                      const active = idx === safeTopicIdx;
                      const accent = getCategoryAccent(grp.topic);
                      const isDragIncoming =
                        (dragTargetDirection === 'next' &&
                          idx === safeTopicIdx + 1) ||
                        (dragTargetDirection === 'prev' &&
                          idx === safeTopicIdx - 1);

                      return (
                        <button
                          key={grp.topic}
                          ref={(el) => {
                            categoryTabRefs.current[grp.topic] = el;
                          }}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => switchTopic(idx)}
                          className={`relative min-h-[36px] px-3 py-1.5 text-xs rounded-xl border transition-all duration-200 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                            active
                              ? `${accent.barClass} text-white border-transparent font-bold shadow-sm scale-[1.03]`
                              : isDragIncoming
                                ? 'bg-[#F7F4EE] text-stone-950 border-[var(--site-primary)] font-semibold scale-[1.04] ring-2 ring-[var(--site-primary)]/20'
                                : 'bg-[#FBF9F5] text-stone-600 border-stone-200 hover:border-stone-300 hover:text-stone-950 font-medium opacity-85'
                          }`}
                        >
                          <span
                            className={`font-mono-tabular text-[11px] ${
                              active ? 'opacity-90' : 'opacity-60'
                            }`}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span>{grp.topic}</span>
                          <span
                            className={`font-mono-tabular text-[11px] ${
                              active ? 'text-white/85' : 'text-stone-400'
                            }`}
                          >
                            ({grp.posts.length})
                          </span>
                        </button>
                      );
                    })}

                    {/* Sliding GPU-composited bottom indicator bar tracking active tab */}
                    {indicatorMetrics.width > 0 && (
                      <div
                        aria-hidden="true"
                        style={{
                          transform: `translate3d(${indicatorMetrics.x}px, 0, 0) scaleX(${
                            indicatorMetrics.width / 100
                          })`,
                        }}
                        className={`pointer-events-none absolute bottom-0 left-0 h-[3px] w-[100px] origin-left rounded-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${currentAccent.barClass}`}
                      />
                    )}
                  </div>
                </div>
              )}

              {viewMode === 'list' && (
                <div
                  ref={categoryBarRef}
                  role="tablist"
                  aria-label="領域社群主題分類"
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-2 scroll-smooth"
                >
                  {availableCategories.map((cat) => {
                    const isAll = cat === '全部分類';
                    const active = selectedCategory === cat;
                    const count = categoryCounts.get(cat) ?? 0;
                    return (
                      <button
                        key={cat}
                        ref={(el) => {
                          listCategoryTabRefs.current[cat] = el;
                        }}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => onSelectCategory(cat)}
                        className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                          active
                            ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] font-semibold'
                            : 'bg-white text-stone-700 border-stone-200 hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)]'
                        }`}
                      >
                        <span>{isAll ? '全部主題' : cat}</span>
                        <span
                          className={`font-mono-tabular text-[11px] ${
                            active
                              ? 'text-[var(--site-primary-contrast)]/85'
                              : 'text-stone-400'
                          }`}
                        >
                          ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Body Workspace */}
          {viewMode === 'list' ? (
            <div className="flex-1 overflow-y-auto">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
                {filteredPosts.length === 0 ? (
                  <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
                    <BookOpen className="w-8 h-8 text-stone-400 mx-auto" />
                    <p className="text-sm text-stone-600">
                      找不到符合目前篩選條件的領域社群文章。
                    </p>
                    <button
                      type="button"
                      onClick={onResetFilters}
                      className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] transition-colors"
                    >
                      重設篩選條件
                    </button>
                  </div>
                ) : (
                  <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-2xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-[#F7F4EE] border-b border-stone-200 text-xs font-semibold text-stone-700">
                            <th className="py-3.5 px-5 whitespace-nowrap">
                              學年度
                            </th>
                            <th className="py-3.5 px-4 whitespace-nowrap">
                              發布日期
                            </th>
                            <th className="py-3.5 px-4 whitespace-nowrap">
                              主題分類
                            </th>
                            <th className="py-3.5 px-4">文章標題</th>
                            <th className="py-3.5 px-4 whitespace-nowrap">
                              雲端資源
                            </th>
                            <th className="py-3.5 px-5 text-right whitespace-nowrap">
                              操作
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 text-sm">
                          {filteredPosts.map((post, idx) => {
                            const locked = checkPostLocked(post);
                            return (
                              <tr
                                key={`${post.slug}-${post.rowIndex ?? idx}`}
                                onClick={() => onSelectPost(post)}
                                className="group cursor-pointer hover:bg-[#F3EFE6] transition-colors"
                              >
                                <td className="py-3.5 px-5 font-mono-tabular text-xs text-stone-600 whitespace-nowrap">
                                  {post.academicYear}
                                </td>
                                <td className="py-3.5 px-4 font-mono-tabular text-xs text-stone-500 whitespace-nowrap">
                                  {post.publishedAt}
                                </td>
                                <td className="py-3.5 px-4 text-xs text-stone-700 whitespace-nowrap">
                                  {formatCategoryDisplay(post.category)}
                                </td>
                                <td className="py-3.5 px-4">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onSelectPost(post);
                                    }}
                                    className="text-left font-medium text-stone-900 group-hover:text-[var(--site-primary)] inline-flex items-center gap-1.5 transition-colors"
                                  >
                                    {locked && (
                                      <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                    )}
                                    <span>{post.title}</span>
                                  </button>
                                </td>
                                <td className="py-3.5 px-4 text-xs text-stone-500 whitespace-nowrap">
                                  {locked ? (
                                    <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                                      <Lock className="w-3 h-3" />
                                      <span>限西門教師</span>
                                    </span>
                                  ) : post.embedUrl ? (
                                    onOpenPostEbook &&
                                    isEmbeddedReaderDocumentUrl(post.embedUrl) ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onOpenPostEbook(post);
                                        }}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold text-[var(--site-primary)] bg-[var(--site-primary-soft)] hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] transition-colors"
                                      >
                                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                        <span>閱讀電子書</span>
                                      </button>
                                    ) : (
                                      <a
                                        href={post.embedUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex items-center gap-1 text-[var(--site-primary)] hover:underline"
                                      >
                                        <FileText className="w-3.5 h-3.5" />
                                        <span>開啟附件</span>
                                      </a>
                                    )
                                  ) : (
                                    <span>—</span>
                                  )}
                                </td>
                                <td className="py-3.5 px-5 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onSelectPost(post);
                                    }}
                                    className="text-xs font-semibold text-[var(--site-primary)] px-2.5 py-1 rounded-md group-hover:bg-[var(--site-primary)] group-hover:text-[var(--site-primary-contrast)] inline-flex items-center gap-1 transition-all"
                                  >
                                    {locked && <Lock className="w-3 h-3" />}
                                    <span>
                                      {locked ? '請登入觀看' : '閱讀全文'}
                                    </span>
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : swipeGroups.length === 0 || !currentGroup ? (
            <div className="flex-1 overflow-y-auto flex items-center justify-center p-6">
              {posts.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center space-y-4 max-w-md w-full">
                  <BookOpen className="w-8 h-8 text-[var(--site-primary)] mx-auto" />
                  <h2 className="font-editorial text-lg font-bold text-stone-900">
                    尚未建立領域社群文章
                  </h2>
                  <p className="text-sm text-stone-600">
                    目前試算表尚未寫入領域社群文章。管理教師可直接新增文章或從
                    RSS / Blogger 批次匯入。
                  </p>
                  {canEdit && (
                    <div className="flex flex-wrap items-center justify-center gap-3">
                      {onQuickPublishPost && (
                        <button
                          type="button"
                          onClick={handleOpenQuickPdfModal}
                          className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>上傳 PDF / 電子書</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onOpenEditor}
                        className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] transition-colors"
                      >
                        立即新增文章
                      </button>
                      <button
                        type="button"
                        onClick={onOpenRssImport}
                        className="px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 transition-colors"
                      >
                        從 RSS / Blogger 匯入
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center space-y-3 max-w-md w-full">
                  <BookOpen className="w-8 h-8 text-stone-400 mx-auto" />
                  <p className="text-sm text-stone-600">
                    找不到符合目前學年度或關鍵字篩選的領域社群文章。
                  </p>
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] transition-colors"
                  >
                    重設篩選條件
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* 2D Zone-by-Zone Swipe Workspace (Vertical = Category Zone, Horizontal = Chapter Card) */
            <div className="flex-1 min-h-0 flex bg-[#EFEAE0]/70">
              {/* Desktop Left Category Rail (follows vertical swipe selection) */}
              <aside className="hidden lg:flex w-64 shrink-0 border-r border-stone-200 bg-white flex-col justify-between p-4">
                <div className="space-y-1 overflow-y-auto pr-1">
                  <div className="px-3 pb-2 text-xs font-semibold text-stone-500">
                    {channelLabel} · 類別分區 ({swipeGroups.length})
                  </div>
                  {swipeGroups.map((g, idx) => {
                    const isAct = idx === safeTopicIdx;
                    const acc = getCategoryAccent(g.topic);
                    return (
                      <button
                        key={g.topic}
                        ref={(el) => {
                          desktopTopicRefs.current[idx] = el;
                        }}
                        type="button"
                        onClick={() => switchTopic(idx)}
                        className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition-all flex items-center justify-between gap-2 ${
                          isAct
                            ? `${acc.barClass} text-white font-bold shadow-xs`
                            : 'text-stone-700 hover:bg-[#F7F4EE] font-medium'
                        }`}
                      >
                        <span className="truncate">
                          <span className="font-mono-tabular text-xs mr-2 opacity-75">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          {g.topic}
                        </span>
                        <span
                          className={`font-mono-tabular text-xs shrink-0 ${
                            isAct ? 'text-white/85' : 'text-stone-400'
                          }`}
                        >
                          {g.posts.length}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-stone-100 text-xs text-stone-500 space-y-1 px-2">
                  <div>← → 左右滑動或拖曳切換篇章</div>
                  {swipeGroups.length > 1 && <div>↑ ↓ 上下滑動切換類別分區</div>}
                </div>
              </aside>

              {/* Main 2D Interactive Stage */}
              <div
                ref={stageRef}
                onWheel={handleStageWheel}
                className="flex-1 min-w-0 flex flex-col justify-between relative overflow-hidden overscroll-contain"
              >
                {/* Incoming Previous Zone Peek Indicator (visible when dragging down) */}
                {verticalDragY > 10 && prevGroup && (
                  <div
                    aria-hidden="true"
                    style={{
                      opacity: Math.min(1, dragProgress * 1.15),
                      transform: `translate3d(0, ${Math.min(14, verticalDragY * 0.16)}px, 0)`,
                    }}
                    className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-2xl bg-white/95 backdrop-blur-sm border border-stone-300 shadow-lg flex items-center gap-2 text-xs font-semibold text-stone-900 whitespace-nowrap"
                  >
                    <ArrowUp className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                    <span>
                      上一類：{String(safeTopicIdx).padStart(2, '0')} ·{' '}
                      {prevGroup.topic}（{prevGroup.posts.length} 篇）
                    </span>
                  </div>
                )}

                {/* Incoming Next Zone Peek Indicator (visible when dragging up) */}
                {verticalDragY < -10 && nextGroup && (
                  <div
                    aria-hidden="true"
                    style={{
                      opacity: Math.min(1, dragProgress * 1.15),
                      transform: `translate3d(0, ${Math.max(-14, verticalDragY * 0.16)}px, 0)`,
                    }}
                    className="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-2xl bg-white/95 backdrop-blur-sm border border-stone-300 shadow-lg flex items-center gap-2 text-xs font-semibold text-stone-900 whitespace-nowrap"
                  >
                    <ArrowDown className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                    <span>
                      下一類：{String(safeTopicIdx + 2).padStart(2, '0')} ·{' '}
                      {nextGroup.topic}（{nextGroup.posts.length} 篇）
                    </span>
                  </div>
                )}

                {/* Animated Zone Container: Reacts directly to finger drag + plays crisp zone entry animation */}
                <div
                  key={`${currentGroup.topic}-${zoneAnimKey}`}
                  style={
                    verticalDragY !== 0
                      ? {
                          transform: `translate3d(0, ${verticalDragY}px, 0) scale(${
                            1 - Math.min(0.035, Math.abs(verticalDragY) / 1400)
                          })`,
                          opacity: Math.max(
                            0.62,
                            1 - Math.abs(verticalDragY) / 360,
                          ),
                          transition: 'none',
                        }
                      : {
                          transition:
                            'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
                        }
                  }
                  className={`flex-1 min-h-0 flex flex-col justify-between ${
                    zoneTransitionDir === 'up'
                      ? 'animate-zone-enter-up'
                      : zoneTransitionDir === 'down'
                        ? 'animate-zone-enter-down'
                        : ''
                  }`}
                >
                  {/* Zone Header & Story-Style Chapter Progress Bar */}
                  <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 pt-3 sm:pt-4 pb-1.5 shrink-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`font-mono-tabular text-xs font-bold px-2 py-0.5 rounded-md bg-white border border-stone-200/90 shrink-0 ${currentAccent.textClass}`}
                        >
                          {String(safeTopicIdx + 1).padStart(2, '0')}
                        </span>
                        <h2 className="font-editorial text-base sm:text-xl font-bold text-stone-950 truncate">
                          {currentGroup.topic}
                        </h2>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs font-mono-tabular font-semibold text-stone-700 whitespace-nowrap">
                          第 {safeCardIdx + 1} / {currentPosts.length} 篇
                        </span>
                      </div>
                    </div>

                    {/* Chapter Progress Segments (tap any bar to jump to that article) */}
                    {currentPosts.length > 1 && (
                      <div className="flex items-center gap-1">
                        {currentPosts.map((p, idx) => (
                          <button
                            key={`${p.slug}-bar-${idx}`}
                            type="button"
                            onClick={() => scrollToCard(idx)}
                            aria-label={`跳至第 ${idx + 1} 篇：${p.title}`}
                            className="flex-1 py-1 focus-visible:outline-none group"
                          >
                            <span
                              className={`block h-1.5 w-full rounded-full transition-all duration-200 ${
                                idx === safeCardIdx
                                  ? `${currentAccent.barClass} scale-y-125`
                                  : idx < safeCardIdx
                                    ? 'bg-stone-500/60'
                                    : 'bg-stone-400/35 group-hover:bg-stone-400'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Horizontal Peekable Chapter Carousel */}
                  <div className="flex-1 min-h-0 relative flex items-center">
                    <div
                      ref={railRef}
                      onScroll={handleRailScroll}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUpOrCancel}
                      onPointerCancel={handlePointerUpOrCancel}
                      onClickCapture={handleClickCapture}
                      className={`w-full h-full flex items-center gap-3.5 sm:gap-6 overflow-x-auto no-scrollbar px-[8vw] sm:px-[14%] lg:px-[16%] py-2 select-none touch-pan-x ${
                        isDraggingX
                          ? 'cursor-grabbing'
                          : 'snap-x snap-mandatory scroll-smooth cursor-grab'
                      }`}
                    >
                      {currentPosts.map((post, idx) => {
                        const isActive = idx === safeCardIdx;
                        const locked = checkPostLocked(post);
                        const readMins = estimateReadMinutes(
                          post.content || post.summary,
                        );
                        const normalizedCover = normalizeDriveImageUrl(
                          post.coverImageUrl,
                        );
                        const hasCover = Boolean(
                          !locked &&
                            normalizedCover &&
                            !failedImages[post.slug],
                        );
                        const embedMeta = post.embedUrl
                          ? inferEmbedProvider(post.embedUrl)
                          : null;
                        const providerLabel = embedMeta?.provider;
                        const canOpenPostEbook = Boolean(
                          !locked &&
                            post.embedUrl &&
                            onOpenPostEbook &&
                            isEmbeddedReaderDocumentUrl(post.embedUrl),
                        );
                        const postAccent = getCategoryAccent(
                          post.category || currentGroup.topic,
                        );

                        return (
                          <div
                            key={`${currentGroup.topic}-${post.slug}-${post.rowIndex ?? idx}`}
                            onClick={() => {
                              if (!isActive) {
                                scrollToCard(idx);
                              }
                            }}
                            className={`w-[84vw] sm:w-[70%] md:w-[64%] max-w-xl h-full max-h-[540px] snap-center shrink-0 flex items-center transition-all duration-200 ${
                              isActive
                                ? 'opacity-100 scale-100'
                                : 'opacity-60 scale-[0.92] hover:opacity-85 cursor-pointer'
                            }`}
                          >
                            <article className="w-full h-full bg-white border border-stone-300/90 rounded-2xl overflow-hidden shadow-md flex flex-col">
                              {/* Top Category Accent Hairline */}
                              <div
                                className={`h-1.5 w-full shrink-0 ${postAccent.barClass}`}
                              />

                              {/* Cover Image OR Cloud Drive Attachment Banner */}
                              {hasCover ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isActive) onSelectPost(post);
                                  }}
                                  className="h-[34%] min-h-[140px] max-h-[210px] w-full bg-stone-100 border-b border-stone-200 overflow-hidden text-left shrink-0 group focus-visible:outline-none"
                                >
                                  <img
                                    src={normalizedCover}
                                    alt={post.title}
                                    draggable={false}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setFailedImages((prev) => ({
                                        ...prev,
                                        [post.slug]: true,
                                      }))
                                    }
                                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                                  />
                                </button>
                              ) : post.embedUrl && providerLabel ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!isActive) return;
                                    if (canOpenPostEbook && onOpenPostEbook) {
                                      onOpenPostEbook(post);
                                    } else {
                                      onSelectPost(post);
                                    }
                                  }}
                                  className="w-full bg-[#F7F4EE] border-b border-stone-200 px-5 py-3.5 flex items-center gap-3 text-left shrink-0 hover:bg-[#EFEAE0] transition-colors"
                                >
                                  <div className="w-9 h-9 rounded-lg bg-white border border-stone-200 flex items-center justify-center shrink-0">
                                    {canOpenPostEbook ? (
                                      <BookOpen className="w-4 h-4 text-[var(--site-primary)]" />
                                    ) : (
                                      renderEmbedIcon(providerLabel)
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-stone-500">
                                      {canOpenPostEbook
                                        ? `${providerLabel} · 電子書`
                                        : providerLabel}
                                    </div>
                                    <div className="text-xs sm:text-sm font-semibold text-stone-900 truncate mt-0.5">
                                      {post.embedLabel ||
                                        (canOpenPostEbook
                                          ? '點擊開啟電子書閱讀'
                                          : '檢視雲端教案與附件')}
                                    </div>
                                  </div>
                                  {canOpenPostEbook ? (
                                    <BookOpen className="w-4 h-4 text-[var(--site-primary)] shrink-0" />
                                  ) : (
                                    <ExternalLink className="w-4 h-4 text-stone-400 shrink-0" />
                                  )}
                                </button>
                              ) : null}

                              <div className="p-5 sm:p-6 flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-hidden">
                                <div className="space-y-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pb-2 border-b border-stone-100 text-xs">
                                    <span
                                      className={`font-bold truncate min-w-0 ${postAccent.textClass}`}
                                    >
                                      {formatCategoryDisplay(
                                        post.category,
                                        currentGroup.topic,
                                      )}
                                    </span>
                                    <div className="flex items-center gap-1.5 text-stone-500 font-mono-tabular whitespace-nowrap shrink-0">
                                      <span>{post.academicYear} 學年度</span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-sans">
                                        {readMins} 分鐘閱讀
                                      </span>
                                    </div>
                                  </div>

                                  <h3 className="font-editorial text-lg sm:text-2xl font-bold text-stone-950 leading-snug text-balance">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isActive) onSelectPost(post);
                                      }}
                                      className="text-left hover:text-[var(--site-primary)] transition-colors"
                                    >
                                      {post.title}
                                    </button>
                                  </h3>

                                  <p
                                    className={`text-sm text-stone-700 leading-[1.7] whitespace-pre-line ${
                                      hasCover ? 'line-clamp-4' : 'line-clamp-6'
                                    }`}
                                  >
                                    {post.summary ||
                                      '點擊「閱讀全文」檢視完整社群共備脈絡、教學檔案與附件資源。'}
                                  </p>
                                </div>

                                <div className="pt-3 border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
                                  <div className="text-xs text-stone-500 truncate max-w-[55%]">
                                    <span className="font-medium text-stone-700">
                                      {post.author}
                                    </span>
                                    <span className="mx-1.5" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="font-mono-tabular">
                                      {post.publishedAt}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    {canOpenPostEbook &&
                                      onOpenPostEbook &&
                                      isActive && (
                                        <button
                                          type="button"
                                          onClick={() => onOpenPostEbook(post)}
                                          className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
                                        >
                                          <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                          <span>閱讀電子書</span>
                                        </button>
                                      )}
                                    {!canOpenPostEbook &&
                                      post.embedUrl &&
                                      /^https?:\/\//i.test(post.embedUrl) &&
                                      isActive && (
                                        <a
                                          href={post.embedUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                                        >
                                          <span>附件</span>
                                          <ExternalLink className="w-3 h-3" />
                                        </a>
                                      )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isActive) {
                                          onSelectPost(post);
                                        } else {
                                          scrollToCard(idx);
                                        }
                                      }}
                                      className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                                        canOpenPostEbook && isActive
                                          ? 'text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] hover:bg-[var(--site-primary-soft)]'
                                          : 'text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)]'
                                      }`}
                                    >
                                      <span>
                                        {isActive ? '閱讀全文' : '看這篇'}
                                      </span>
                                      <ArrowUpRight className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </article>
                          </div>
                        );
                      })}
                    </div>

                    {safeCardIdx > 0 && (
                      <button
                        type="button"
                        onClick={() => scrollToCard(safeCardIdx - 1)}
                        aria-label="上一篇"
                        className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 min-h-[42px] min-w-[42px] items-center justify-center rounded-full bg-white border border-stone-300 text-stone-900 shadow-md hover:bg-stone-50 transition-all"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                    )}
                    {safeCardIdx < currentPosts.length - 1 && (
                      <button
                        type="button"
                        onClick={() => scrollToCard(safeCardIdx + 1)}
                        aria-label="下一篇"
                        className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 min-h-[42px] min-w-[42px] items-center justify-center rounded-full bg-white border border-stone-300 text-stone-900 shadow-md hover:bg-stone-50 transition-all"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Bottom Thumb-Reachable Category Switcher & Gesture Cue */}
                <div className="shrink-0 border-t border-stone-200 bg-white px-3 sm:px-6 py-2 flex items-center justify-between gap-2 min-w-0">
                  {prevGroup ? (
                    <button
                      type="button"
                      onClick={() => switchTopic(safeTopicIdx - 1)}
                      className="min-h-[38px] max-w-[44%] min-w-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-stone-700 bg-[#F7F4EE] border border-stone-300/80 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5"
                    >
                      <ArrowUp className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{prevGroup.topic}</span>
                    </button>
                  ) : (
                    <span className="text-xs text-stone-400 truncate">
                      {swipeGroups.length > 1 ? '首個類別' : currentGroup.topic}
                    </span>
                  )}

                  <span className="text-[11px] text-stone-500 whitespace-nowrap shrink-0">
                    ↑↓ 切換類別 · ←→ 切換篇章
                  </span>

                  {nextGroup ? (
                    <button
                      type="button"
                      onClick={() => switchTopic(safeTopicIdx + 1)}
                      className="min-h-[38px] max-w-[44%] min-w-0 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-[#F7F4EE] border border-stone-300/80 rounded-lg hover:bg-[var(--site-primary)] hover:text-white inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span className="truncate">
                        {nextGroup.topic} ({nextGroup.posts.length})
                      </span>
                      <ArrowDown className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  ) : (
                    <span className="text-xs text-stone-400 truncate">
                      {swipeGroups.length > 1 ? '最後類別' : '左右滑動瀏覽'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-Modal: Streamlined Quick Upload PDF / Ebook for Domain Community */}
      {isQuickPdfModalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="community-pdf-upload-title"
          onClick={() => setIsQuickPdfModalOpen(false)}
        >
          <div
            className="bg-white border border-stone-200 rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2
                  id="community-pdf-upload-title"
                  className="font-editorial text-lg font-bold text-stone-950"
                >
                  快速上傳領域社群 PDF / 電子書
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  {!spreadsheetId
                    ? '尚未連結試算表，將儲存於本機工作階段'
                    : hasAccessToken
                      ? '發布後將自動上傳檔案（若有）並寫入雲端文章試算表，支援電子書擬真翻頁閱讀'
                      : '按下「一鍵上傳並發布」時將先引導完成 Google 帳號授權'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsQuickPdfModalOpen(false)}
                className="min-h-[36px] min-w-[36px] p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center justify-center"
                aria-label="關閉上傳視窗"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitQuickPdf}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {quickPdfError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900">
                  {quickPdfError}
                </div>
              )}

              {/* Step 1: Drop / Select PDF or EPUB */}
              {onUploadAttachmentFile && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingPdfDrop(true);
                  }}
                  onDragLeave={() => setIsDraggingPdfDrop(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingPdfDrop(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) stageSelectedPdfIntoDraft(f);
                  }}
                  className={`p-3.5 rounded-xl border-2 border-dashed transition-colors space-y-2 ${
                    isDraggingPdfDrop
                      ? 'bg-[#1E3A8A]/8 border-[#1E3A8A]'
                      : stagedPdfFile
                        ? 'bg-emerald-50/70 border-emerald-400'
                        : 'bg-[#F7F4EE] border-stone-300'
                  }`}
                >
                  <input
                    ref={pdfFileInputRef}
                    type="file"
                    accept=".pdf,.epub,.md,.markdown,.html,.htm"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) stageSelectedPdfIntoDraft(f);
                    }}
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-stone-900">
                        {stagedPdfFile
                          ? `已選檔案：${stagedPdfFile.name}`
                          : '第 1 步：選取或拖曳 PDF / EPUB 檔案（支援 10MB+）'}
                      </div>
                      <div className="text-[11px] text-stone-600 mt-0.5">
                        {stagedPdfFile
                          ? `${(stagedPdfFile.size / (1024 * 1024)).toFixed(1)} MB · 發布後將自動顯示「閱讀電子書」`
                          : '選好檔案即自動帶入文章標題，發布後可使用電子書翻頁與捲動模式閱讀'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {stagedPdfFile && (
                        <button
                          type="button"
                          onClick={() => {
                            setStagedPdfFile(null);
                            setQuickPdfNotice(null);
                          }}
                          className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-stone-600 bg-white border border-stone-300 rounded-lg hover:bg-stone-50"
                        >
                          取消選檔
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => pdfFileInputRef.current?.click()}
                        disabled={isUploadingPdf || isSavingQuickPost}
                        className="min-h-[34px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        <span>{stagedPdfFile ? '更換檔案' : '選擇檔案'}</span>
                      </button>
                    </div>
                  </div>
                  {quickPdfNotice && (
                    <div className="text-[11px] text-emerald-900 font-medium">
                      {quickPdfNotice}
                    </div>
                  )}
                </div>
              )}

              {/* Step 2: Category & Academic Year & Visibility */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-stone-800 mb-1.5">
                    第 2 步：選擇主題分類 *
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {quickCategoryOptions.map((cat) => {
                      const selected = parseCategories(quickPostDraft.category);
                      const active = selected.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            const next = active
                              ? selected.length > 1
                                ? selected.filter((c) => c !== cat)
                                : selected
                              : [...selected, cat];
                            setQuickPostDraft((prev) => ({
                              ...prev,
                              category: formatCategories(next),
                            }));
                          }}
                          className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors ${
                            active
                              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                              : 'bg-white text-stone-700 border-stone-300 hover:border-stone-500'
                          }`}
                        >
                          {active ? `✓ ${cat}` : `+ ${cat}`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-stone-800 mb-1">
                      所屬學年度
                    </label>
                    <select
                      value={quickPostDraft.academicYear}
                      onChange={(e) =>
                        setQuickPostDraft((prev) => ({
                          ...prev,
                          academicYear: e.target.value,
                        }))
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    >
                      {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-800 mb-1">
                      發布權限
                    </label>
                    <select
                      value={quickPostDraft.status}
                      onChange={(e) =>
                        setQuickPostDraft((prev) => ({
                          ...prev,
                          status: e.target.value as PostStatus,
                        }))
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    >
                      <option value="Published">Published（公開發布）</option>
                      <option value="Restricted">
                        Restricted（限教師帳號觀看）
                      </option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Step 3: Title, Optional URL, Summary */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-stone-800 mb-1">
                    第 3 步：文章 / 電子書標題 *
                  </label>
                  <input
                    type="text"
                    required
                    value={quickPostDraft.title}
                    onChange={(e) =>
                      setQuickPostDraft((prev) => ({
                        ...prev,
                        title: e.target.value,
                      }))
                    }
                    placeholder="選檔後自動帶入檔名，亦可自行修改"
                    className="w-full min-h-[40px] px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>

                {!stagedPdfFile && (
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Google Drive PDF / 電子書網址（若未選擇上方檔案，可直接貼網址）
                    </label>
                    <div className="relative">
                      <Globe className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={quickPostDraft.embedUrl}
                        onChange={(e) =>
                          setQuickPostDraft((prev) => ({
                            ...prev,
                            embedUrl: e.target.value,
                          }))
                        }
                        placeholder="https://drive.google.com/file/d/... 或 .pdf 連結"
                        className="w-full min-h-[38px] pl-10 pr-3.5 py-1.5 text-sm font-mono-tabular border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    一句話說明 / 導讀簡介（選填）
                  </label>
                  <input
                    type="text"
                    value={quickPostDraft.summary}
                    onChange={(e) =>
                      setQuickPostDraft((prev) => ({
                        ...prev,
                        summary: e.target.value,
                      }))
                    }
                    placeholder="例如：114 學年度五年級分數除法共備教案與課堂回饋"
                    className="w-full min-h-[38px] px-3.5 py-1.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-stone-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsQuickPdfModalOpen(false)}
                  className="min-h-[40px] px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={isSavingQuickPost}
                  className="min-h-[40px] px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-400 inline-flex items-center gap-1.5 transition-colors"
                >
                  {isUploadingPdf ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>檔案上傳雲端中...</span>
                    </>
                  ) : isSavingQuickPost ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>寫入社群文章中...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>
                        {stagedPdfFile ? '一鍵上傳並發布' : '立即發布電子書'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
