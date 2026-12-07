import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {User} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CalendarCheck,
  Check,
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

type CommunityViewMode = 'directory' | 'cards';

export const DomainCommunityModal: React.FC<DomainCommunityModalProps> = ({
  isOpen,
  onClose,
  siteTitle,
  channelLabel = '領域社群',
  spreadsheetId,
  posts,
  availableCategories,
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
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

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
    isFeatured: boolean;
    summary: string;
    embedUrl: string;
    embedLabel: string;
  }>({
    title: '',
    category: '領域會議',
    academicYear: ACADEMIC_YEAR_OPTIONS[0] || '114 學年度',
    status: 'Published',
    isFeatured: false,
    summary: '',
    embedUrl: '',
    embedLabel: '',
  });

  // Scroll & scroll-spy refs matching TeachingResourcesHubModal
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const sectionsWrapperRef = useRef<HTMLDivElement | null>(null);
  const categoryStripRef = useRef<HTMLDivElement | null>(null);
  const categoryTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const scrollSpyLockUntilRef = useRef<number>(0);

  // Scope posts by year, draft toggle, and search query so topic jump strip always covers all matching categories
  const scopedPosts = useMemo(() => {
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

  const groupedSections = useMemo<TopicGroup[]>(
    () => groupPostsByTopic(scopedPosts, '全部分類'),
    [scopedPosts],
  );

  const effectiveActiveTopic = useMemo(() => {
    if (
      activeTopic &&
      groupedSections.some((g) => g.topic === activeTopic)
    ) {
      return activeTopic;
    }
    return groupedSections[0]?.topic ?? null;
  }, [activeTopic, groupedSections]);

  // Center active topic button in pinned horizontal strip
  useEffect(() => {
    if (!isOpen || isLocked || !effectiveActiveTopic) return;
    const strip = categoryStripRef.current;
    const btn = categoryTabRefs.current[effectiveActiveTopic];
    if (!strip || !btn) return;
    const targetLeft =
      btn.offsetLeft - strip.clientWidth / 2 + btn.offsetWidth / 2;
    strip.scrollTo({left: Math.max(0, targetLeft), behavior: 'smooth'});
  }, [isOpen, isLocked, effectiveActiveTopic]);

  // Scroll-spy sync on vertical scroll
  useEffect(() => {
    const scroller = scrollAreaRef.current;
    if (!isOpen || isLocked || !scroller || groupedSections.length === 0) return;

    let rafId = 0;

    const updateActiveFromScroll = () => {
      rafId = 0;
      if (Date.now() < scrollSpyLockUntilRef.current) return;
      const scrollerRect = scroller.getBoundingClientRect();
      const anchorY = scrollerRect.top + 36;
      const nearBottom =
        scroller.scrollHeight - (scroller.scrollTop + scroller.clientHeight) <=
        24;

      if (nearBottom) {
        const last = groupedSections[groupedSections.length - 1];
        if (last) {
          setActiveTopic((prev) => (prev === last.topic ? prev : last.topic));
        }
        return;
      }

      let bestTopic = groupedSections[0].topic;
      for (const grp of groupedSections) {
        const idx = groupedSections.indexOf(grp);
        const el = document.getElementById(`community-sec-${idx}`);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= anchorY) {
          bestTopic = grp.topic;
        }
      }
      setActiveTopic((prev) => (prev === bestTopic ? prev : bestTopic));
    };

    const scheduleSync = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateActiveFromScroll);
    };

    const cancelLock = () => {
      scrollSpyLockUntilRef.current = 0;
    };

    scheduleSync();
    scroller.addEventListener('scroll', scheduleSync, {passive: true});
    scroller.addEventListener('touchstart', cancelLock, {passive: true});
    scroller.addEventListener('wheel', cancelLock, {passive: true});

    const wrapper = sectionsWrapperRef.current;
    const resizeObserver =
      wrapper && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => scheduleSync())
        : null;
    if (wrapper && resizeObserver) {
      resizeObserver.observe(wrapper);
    }

    return () => {
      scroller.removeEventListener('scroll', scheduleSync);
      scroller.removeEventListener('touchstart', cancelLock);
      scroller.removeEventListener('wheel', cancelLock);
      resizeObserver?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isOpen, isLocked, viewMode, groupedSections]);

  // If opened from a homepage topic filter, scroll to that topic section cleanly
  useEffect(() => {
    if (!isOpen || isLocked || groupedSections.length === 0) return;
    if (selectedCategory && selectedCategory !== '全部分類') {
      const idx = groupedSections.findIndex(
        (g) => g.topic === selectedCategory,
      );
      if (idx !== -1) {
        setActiveTopic(selectedCategory);
        requestAnimationFrame(() => {
          const scroller = scrollAreaRef.current;
          const el = document.getElementById(`community-sec-${idx}`);
          if (scroller && el) {
            const scrollerRect = scroller.getBoundingClientRect();
            const elRect = el.getBoundingClientRect();
            const targetTop = Math.max(
              0,
              scroller.scrollTop + (elRect.top - scrollerRect.top) - 12,
            );
            scrollSpyLockUntilRef.current = Date.now() + 700;
            scroller.scrollTo({top: targetTop, behavior: 'smooth'});
          }
        });
      }
    }
  }, [isOpen, isLocked, selectedCategory, groupedSections]);

  // Escape key closes quick PDF modal or full-screen hub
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, disableEscapeClose, isQuickPdfModalOpen, onClose]);

  const scrollToTopicSection = useCallback(
    (topic: string, idx: number) => {
      const scroller = scrollAreaRef.current;
      const el = document.getElementById(`community-sec-${idx}`);
      scrollSpyLockUntilRef.current = Date.now() + 700;
      setActiveTopic(topic);
      if (scroller && el) {
        const scrollerRect = scroller.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const targetTop = Math.max(
          0,
          scroller.scrollTop + (elRect.top - scrollerRect.top) - 12,
        );
        scroller.scrollTo({top: targetTop, behavior: 'smooth'});
      }
    },
    [],
  );

  const scrollToTop = useCallback(() => {
    scrollSpyLockUntilRef.current = Date.now() + 700;
    setActiveTopic(groupedSections[0]?.topic ?? null);
    if (selectedCategory !== '全部分類') {
      onSelectCategory('全部分類');
    }
    scrollAreaRef.current?.scrollTo({top: 0, behavior: 'smooth'});
  }, [groupedSections, selectedCategory, onSelectCategory]);

  const handleChangeViewMode = useCallback(
    (nextMode: CommunityViewMode) => {
      if (nextMode === viewMode) return;
      scrollSpyLockUntilRef.current = 0;
      setViewMode(nextMode);
    },
    [viewMode],
  );

  const quickCategoryOptions = useMemo(() => {
    const set = new Set<string>(CATEGORY_OPTIONS);
    availableCategories.forEach((c) => {
      if (c && c !== '全部分類') set.add(c);
    });
    return Array.from(set);
  }, [availableCategories]);

  const handleOpenQuickPdfModal = useCallback(() => {
    if (!canEdit) return;
    const preferredCat =
      selectedCategory && selectedCategory !== '全部分類'
        ? selectedCategory
        : effectiveActiveTopic || '領域會議';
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
      isFeatured: false,
      summary: '',
      embedUrl: '',
      embedLabel: '',
    });
    setIsQuickPdfModalOpen(true);
  }, [canEdit, selectedCategory, selectedYear, effectiveActiveTopic]);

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
    if (!canEdit || !onQuickPublishPost) return;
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
        isFeatured: quickPostDraft.isFeatured,
        status:
          quickPostDraft.isFeatured && quickPostDraft.status === 'Restricted'
            ? 'Published'
            : quickPostDraft.status,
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
    searchQuery.trim() !== '' || selectedYear !== '全部年度';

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
      {/* Unified Top Bar */}
      <header className="bg-white border-b border-stone-200 px-3.5 sm:px-6 py-2.5 sm:py-3 shrink-0">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 hover:text-stone-950 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>返回</span>
            </button>
            <div className="min-w-0">
              <h1 className="font-editorial text-base sm:text-xl font-bold text-stone-950 truncate">
                {channelLabel}
              </h1>
              <p className="text-xs text-stone-500 hidden sm:flex items-center gap-1.5 truncate">
                {isLocked ? (
                  <>
                    <Lock className="w-3 h-3 text-amber-700 shrink-0" />
                    <span>限西門國小教師帳號（@hmes.tp.edu.tw）解鎖檢視</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>
                      已驗證西門教師 · 共 {scopedPosts.length} 篇共備紀錄與教學文件
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap shrink-0">
            {!isLocked && (
              <>
                {onOpenMeetingCheckin && (
                  <button
                    type="button"
                    onClick={onOpenMeetingCheckin}
                    className="min-h-[36px] px-2.5 sm:px-3 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>會議簽到</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onOpenShareQr(
                      communityShareUrl,
                      `${siteTitle} · ${channelLabel}`,
                    )
                  }
                  title="顯示領域社群專區 QR Code"
                  aria-label="顯示領域社群專區 QR Code"
                  className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <QrCode className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline">專區 QR</span>
                </button>

                <button
                  type="button"
                  onClick={onRefreshSync}
                  disabled={isSyncing}
                  title="從 Google Sheet 重新同步領域社群資料"
                  aria-label="重新同步領域社群"
                  className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50 shrink-0"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isSyncing ? 'animate-spin' : ''
                    }`}
                  />
                  <span className="hidden md:inline">重新同步</span>
                </button>

                {canEdit && onQuickPublishPost && (
                  <button
                    type="button"
                    onClick={handleOpenQuickPdfModal}
                    className="min-h-[36px] px-3 py-1 text-xs sm:text-sm font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>上傳 PDF</span>
                  </button>
                )}

                {canEdit && (
                  <button
                    type="button"
                    onClick={onOpenEditor}
                    className="inline-flex min-h-[36px] px-2.5 sm:px-3 py-1 text-xs font-semibold text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="sm:hidden">新增</span>
                    <span className="hidden sm:inline">新增文章</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={`關閉${channelLabel}`}
              className="min-h-[36px] min-w-[36px] p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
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
              <div className="p-3.5 rounded-xl bg-[#F7F4EE] border border-stone-200 text-xs text-stone-800 space-y-1">
                <div className="font-semibold text-stone-950">
                  {isHmesStudentEmail(user.email)
                    ? '只能西門教師登入'
                    : '目前帳號未具備西門教師專區存取權限'}
                </div>
                <div className="text-stone-600 break-all leading-relaxed">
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
          {/* Pinned 2-Row Filter & Category Strip (matches TeachingResourcesHubModal) */}
          <div className="shrink-0 bg-white border-b border-stone-200 px-3.5 sm:px-6 py-2 z-20 shadow-[0_4px_14px_-8px_rgba(28,25,23,0.12)]">
            <div className="max-w-7xl mx-auto space-y-2">
              {/* Row 1: Search + Count + View Toggle */}
              <div className="flex items-center gap-2 min-w-0">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchQueryChange(e.target.value)}
                    placeholder={`搜尋 ${posts.length} 篇文章、會議紀錄或作者...`}
                    aria-label="搜尋領域社群文章"
                    className="w-full h-8.5 pl-8 pr-7 text-xs sm:text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => onSearchQueryChange('')}
                      aria-label="清除搜尋"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <span className="hidden sm:inline text-xs font-mono-tabular text-stone-500 whitespace-nowrap shrink-0">
                  共 {scopedPosts.length} 篇
                </span>

                <div
                  className="inline-flex bg-[#F7F4EE] border border-stone-200 rounded-lg p-0.5 shrink-0"
                  role="group"
                  aria-label="切換瀏覽檢視模式"
                >
                  <button
                    type="button"
                    onClick={() => handleChangeViewMode('directory')}
                    className={`h-7.5 px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                      viewMode === 'directory'
                        ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                        : 'text-stone-600 hover:text-stone-950'
                    }`}
                  >
                    <List className="w-3.5 h-3.5 shrink-0" />
                    <span>目錄</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeViewMode('cards')}
                    className={`h-7.5 px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                      viewMode === 'cards'
                        ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                        : 'text-stone-600 hover:text-stone-950'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                    <span>卡片</span>
                  </button>
                </div>
              </div>

              {/* Row 2: Horizontal Category Jump Strip + Year / Drafts Filters */}
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-stone-100 min-w-0">
                <div
                  ref={categoryStripRef}
                  role="tablist"
                  aria-label="領域社群類別導覽"
                  className="relative flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar scroll-smooth"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={false}
                    onClick={scrollToTop}
                    className="sticky left-0 z-10 h-8 px-2.5 mr-1 text-xs rounded-lg transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-1 bg-white text-stone-700 border border-stone-200 hover:text-[var(--site-primary)] hover:border-[var(--site-primary-border)] font-semibold shadow-2xs"
                  >
                    <span>全部</span>
                    <span className="font-mono-tabular text-[11px] text-stone-400">
                      {scopedPosts.length}
                    </span>
                  </button>

                  {groupedSections.map((grp, idx) => {
                    const isSelected = effectiveActiveTopic === grp.topic;
                    return (
                      <button
                        key={grp.topic}
                        ref={(el) => {
                          categoryTabRefs.current[grp.topic] = el;
                        }}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => scrollToTopicSection(grp.topic, idx)}
                        className={`h-8 px-2.5 text-xs rounded-lg transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] font-bold shadow-xs ring-2 ring-[var(--site-primary)]/20'
                            : 'text-stone-600 bg-[#F7F4EE]/70 border border-stone-200/80 hover:text-[var(--site-primary)] hover:bg-white font-medium'
                        }`}
                      >
                        <span>{grp.topic}</span>
                        <span
                          className={`font-mono-tabular text-[11px] ${
                            isSelected
                              ? 'text-[var(--site-primary-contrast)]/85 font-semibold'
                              : 'text-stone-400'
                          }`}
                        >
                          {grp.posts.length}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5 pl-2 border-l border-stone-200 shrink-0">
                  <select
                    aria-label="篩選領域社群學年度"
                    value={selectedYear}
                    onChange={(e) => onSelectYear(e.target.value)}
                    className="h-8 pl-2 pr-5 text-xs font-medium text-stone-800 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr === '全部年度'
                          ? '全部年度'
                          : `${yr} (${yearCounts.get(yr) ?? 0})`}
                      </option>
                    ))}
                  </select>

                  {canShowDraftsToggle && (
                    <label className="hidden sm:inline-flex px-2 h-8 items-center gap-1.5 text-xs font-medium text-stone-700 bg-[#FBF9F5] border border-stone-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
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
                      className="h-8 px-1.5 text-xs font-medium text-[var(--site-primary)] hover:underline whitespace-nowrap"
                    >
                      重設
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Unified Vertical Scroll Workspace */}
          <div
            key={`community-scroll-${viewMode}`}
            ref={scrollAreaRef}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch]"
          >
            <div
              ref={sectionsWrapperRef}
              className="max-w-7xl mx-auto px-3.5 sm:px-6 pt-3 sm:pt-4 pb-28 sm:pb-36 space-y-4 [overflow-anchor:none]"
            >
              {groupedSections.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center space-y-4 max-w-lg mx-auto my-8">
                  <BookOpen className="w-8 h-8 text-[var(--site-primary)] mx-auto" />
                  {posts.length === 0 ? (
                    <>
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
                              className="px-4 py-2 text-xs font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>上傳 PDF / 電子書</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={onOpenEditor}
                            className="px-4 py-2 text-xs font-semibold text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] transition-colors"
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
                    </>
                  ) : (
                    <>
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
                    </>
                  )}
                </div>
              ) : viewMode === 'directory' ? (
                <div className="space-y-4">
                  {groupedSections.map((grp, secIdx) => {
                    const isSectionFocused = effectiveActiveTopic === grp.topic;
                    return (
                      <section
                        key={grp.topic}
                        id={`community-sec-${secIdx}`}
                        className={`bg-white rounded-2xl overflow-hidden transition-all duration-200 ${
                          isSectionFocused
                            ? 'border-2 border-[var(--site-primary)] ring-2 ring-[var(--site-primary)]/10 shadow-sm'
                            : 'border border-stone-200'
                        }`}
                      >
                        <div
                          className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 transition-colors ${
                            isSectionFocused
                              ? 'bg-[#EDF2FA] border-[var(--site-primary)]/20'
                              : 'bg-[#F7F4EE] border-stone-200'
                          }`}
                        >
                          <h2 className="font-editorial text-sm sm:text-base font-bold text-stone-950 truncate">
                            {grp.topic}
                          </h2>
                          <span className="text-xs font-mono-tabular font-semibold text-stone-600 shrink-0">
                            {grp.posts.length} 篇
                          </span>
                        </div>

                        <div className="divide-y divide-stone-100">
                          {grp.posts.map((post, idx) => {
                            const locked = checkPostLocked(post);
                            const canOpenEbook = Boolean(
                              !locked &&
                                post.embedUrl &&
                                onOpenPostEbook &&
                                isEmbeddedReaderDocumentUrl(post.embedUrl),
                            );
                            return (
                              <div
                                key={`${grp.topic}-${post.slug}-${post.rowIndex ?? idx}`}
                                onClick={() => onSelectPost(post)}
                                className="px-4 py-3.5 hover:bg-[#FBF9F5] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer group"
                              >
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <span className="text-xs font-mono-tabular font-semibold text-[var(--site-primary)] shrink-0">
                                      {post.academicYear} 學年度
                                    </span>
                                    <span className="text-stone-300 text-xs">·</span>
                                    <span className="text-xs font-mono-tabular text-stone-500 shrink-0">
                                      {post.publishedAt}
                                    </span>
                                    {locked && (
                                      <span className="text-xs font-semibold text-amber-800 inline-flex items-center gap-1 shrink-0">
                                        <Lock className="w-3 h-3" />
                                        限西門教師
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectPost(post);
                                      }}
                                      className="text-left font-editorial text-base sm:text-[17px] font-bold text-stone-950 group-hover:text-[var(--site-primary)] transition-colors leading-snug"
                                    >
                                      {post.title}
                                    </button>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-stone-500">
                                    <span className="line-clamp-1 text-stone-600">
                                      {post.summary}
                                    </span>
                                    <span className="hidden md:inline text-stone-300">
                                      |
                                    </span>
                                    <span className="hidden md:inline shrink-0">
                                      {post.author}
                                    </span>
                                  </div>
                                </div>

                                <div
                                  className="flex flex-wrap items-center gap-1.5 shrink-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {canOpenEbook && onOpenPostEbook ? (
                                    <button
                                      type="button"
                                      onClick={() => onOpenPostEbook(post)}
                                      className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                    >
                                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                      <span>閱讀電子書</span>
                                    </button>
                                  ) : (
                                    !locked &&
                                    post.embedUrl && (
                                      <a
                                        href={post.embedUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                        <span>附件</span>
                                      </a>
                                    )
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => onSelectPost(post)}
                                    className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                                      canOpenEbook
                                        ? 'text-stone-800 bg-[#F7F4EE] border border-stone-200 hover:bg-stone-200/70'
                                        : 'text-white bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)]'
                                    }`}
                                  >
                                    {locked && <Lock className="w-3 h-3" />}
                                    <span>{locked ? '請登入觀看' : '閱讀全文'}</span>
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-5">
                  {groupedSections.map((grp, secIdx) => {
                    const isSectionFocused = effectiveActiveTopic === grp.topic;
                    return (
                      <section
                        key={grp.topic}
                        id={`community-sec-${secIdx}`}
                        className={`bg-white rounded-2xl overflow-hidden transition-all duration-200 ${
                          isSectionFocused
                            ? 'border border-[var(--site-primary)]/45 shadow-sm'
                            : 'border border-stone-200'
                        }`}
                      >
                        <div
                          className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 transition-colors ${
                            isSectionFocused
                              ? 'bg-[#EDF2FA] border-[var(--site-primary)]/20'
                              : 'bg-[#F7F4EE] border-stone-200'
                          }`}
                        >
                          <h2 className="font-editorial text-sm sm:text-base font-bold text-stone-950 truncate">
                            {grp.topic}
                          </h2>
                          <span className="text-xs font-mono-tabular font-semibold text-stone-600 shrink-0">
                            {grp.posts.length} 篇
                          </span>
                        </div>

                        <div className="p-3.5 sm:p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {grp.posts.map((post, idx) => {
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
                              post.category || grp.topic,
                            );

                            return (
                              <article
                                key={`${grp.topic}-${post.slug}-${post.rowIndex ?? idx}`}
                                onClick={() => onSelectPost(post)}
                                className="w-full rounded-2xl bg-white border border-stone-200/90 shadow-[0_2px_10px_rgba(28,25,23,0.04)] hover:border-[var(--site-primary)]/50 hover:shadow-md flex flex-col justify-between overflow-hidden transition-all duration-200 cursor-pointer group"
                              >
                                <div>
                                  {hasCover ? (
                                    <div className="h-40 w-full bg-stone-100 border-b border-stone-200 overflow-hidden">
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
                                    </div>
                                  ) : post.embedUrl && providerLabel ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (canOpenPostEbook && onOpenPostEbook) {
                                          onOpenPostEbook(post);
                                        } else {
                                          onSelectPost(post);
                                        }
                                      }}
                                      className="w-full bg-[#F7F4EE] border-b border-stone-200 px-4 py-3 flex items-center gap-3 text-left hover:bg-[#EFEAE0] transition-colors"
                                    >
                                      <div className="w-8 h-8 rounded-lg bg-white border border-stone-200 flex items-center justify-center shrink-0">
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
                                        <div className="text-xs font-semibold text-stone-900 truncate">
                                          {post.embedLabel ||
                                            (canOpenPostEbook
                                              ? '點擊開啟電子書閱讀'
                                              : '檢視雲端教案與附件')}
                                        </div>
                                      </div>
                                    </button>
                                  ) : null}

                                  <div className="p-5 pb-3 space-y-2.5">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-stone-500">
                                      <span
                                        className={`font-semibold ${postAccent.textClass}`}
                                      >
                                        {formatCategoryDisplay(
                                          post.category,
                                          grp.topic,
                                        )}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono-tabular">
                                        {post.academicYear} 學年度
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span>{readMins} 分鐘閱讀</span>
                                      {locked && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="text-amber-800 font-semibold inline-flex items-center gap-1">
                                            <Lock className="w-3 h-3" />
                                            限西門教師
                                          </span>
                                        </>
                                      )}
                                    </div>

                                    <h3 className="font-editorial text-lg font-bold text-stone-950 leading-snug group-hover:text-[var(--site-primary)] transition-colors">
                                      {post.title}
                                    </h3>

                                    <p className="text-sm text-stone-600 leading-relaxed line-clamp-3">
                                      {post.summary ||
                                        '點擊「閱讀全文」檢視完整社群共備脈絡、教學檔案與附件資源。'}
                                    </p>
                                  </div>
                                </div>

                                <div
                                  className="px-5 pb-5 pt-3 border-t border-stone-100 space-y-3"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
                                    <span className="truncate">{post.author}</span>
                                    <span className="font-mono-tabular shrink-0">
                                      {post.publishedAt}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    {canOpenPostEbook && onOpenPostEbook && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenPostEbook(post)}
                                        className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                      >
                                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                        <span>閱讀電子書</span>
                                      </button>
                                    )}

                                    {!canOpenPostEbook &&
                                      !locked &&
                                      post.embedUrl &&
                                      /^https?:\/\//i.test(post.embedUrl) && (
                                        <a
                                          href={post.embedUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                          <span>附件</span>
                                        </a>
                                      )}

                                    <button
                                      type="button"
                                      onClick={() => onSelectPost(post)}
                                      className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                                        canOpenPostEbook
                                          ? 'text-stone-800 bg-[#F7F4EE] border border-stone-200 hover:bg-stone-200/70'
                                          : 'text-white bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)]'
                                      }`}
                                    >
                                      {locked && <Lock className="w-3 h-3 shrink-0" />}
                                      <span>{locked ? '請登入觀看' : '閱讀全文'}</span>
                                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                                    </button>
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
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
                      value={
                        quickPostDraft.isFeatured
                          ? 'Published'
                          : quickPostDraft.status
                      }
                      disabled={quickPostDraft.isFeatured}
                      onChange={(e) =>
                        setQuickPostDraft((prev) => ({
                          ...prev,
                          status: e.target.value as PostStatus,
                        }))
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] disabled:bg-stone-100 disabled:text-stone-700"
                    >
                      <option value="Published">Published（公開發布）</option>
                      <option value="Restricted">
                        Restricted（限教師帳號觀看）
                      </option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F7F4EE] border border-stone-200 text-xs font-semibold text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={quickPostDraft.isFeatured}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setQuickPostDraft((prev) => ({
                        ...prev,
                        isFeatured: checked,
                        status: checked ? 'Published' : prev.status,
                      }));
                    }}
                    className="w-4 h-4 accent-[#1E3A8A]"
                  />
                  <span>
                    加入「全部精選」（勾選即開放公開免登入觀看，不用鎖住）
                  </span>
                </label>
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
