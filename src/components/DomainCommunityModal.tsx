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
  Globe,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  MoreHorizontal,
  Plus,
  Presentation,
  QrCode,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import {JournalPost, PostStatus, SavedArticleDeck} from '../types/journal';
import {resolvePostCoverImageUrl} from '../data/postDefaultCovers';
import {findPresetDeckForPost} from '../config/presetDecks';
import {ACADEMIC_YEAR_OPTIONS, CATEGORY_OPTIONS} from '../data/seedPosts';
import {isHmesStudentEmail} from '../services/googleAuth';
import {DriveUploadResult} from '../services/driveUpload';
import {
  formatPostReadTimeLabel,
  isEmbeddedReaderDocumentUrl,
  PDF_READ_METRICS_UPDATED_EVENT,
} from '../utils/ebookToc';
import {
  formatCategories,
  formatCategoryDisplay,
  getCategoryAccent,
  groupPostsByTopic,
  normalizeAcademicYear,
  parseCategories,
  TopicGroup,
} from '../utils/postFormatting';
import {buildPostFallbackCover, CoverImageFrame} from './CoverImageFrame';
import {
  doesTextMatchQuery,
  extractMatchSnippet,
  HighlightedText,
} from './HighlightedText';
import {InAppBrowserBanner} from './InAppBrowserBanner';
import {VerticalCardStream} from './VerticalCardStream';
import {listPublicOpenDecks} from '../utils/publicDecks';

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
  savedDecksBySlug?: Record<string, SavedArticleDeck>;
  onOpenArticleStaticPresentation?: (post: JournalPost) => void;
  checkPostLocked: (post: JournalPost) => boolean;
  onOpenShareQr: (url: string, title: string) => void;
  canEdit: boolean;
  hasAccessToken?: boolean;
  defaultAuthorName?: string;
  onUploadAttachmentFile?: (
    file: File,
    categoryFolder?: string,
  ) => Promise<DriveUploadResult>;
  onQuickPublishPost?: (post: JournalPost) => Promise<void>;
  onOpenEditor: () => void;
  customCategories?: string[];
  disableEscapeClose?: boolean;
}

type CommunityViewMode = 'directory' | 'cards';

function formatSummaryPreview(raw?: string): string {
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

export const DomainCommunityModal: React.FC<DomainCommunityModalProps> = ({
  isOpen,
  onClose,
  siteTitle,
  channelLabel = '領域社群',
  spreadsheetId,
  posts,
  availableCategories,
  customCategories,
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
  savedDecksBySlug,
  onOpenArticleStaticPresentation,
  checkPostLocked,
  onOpenShareQr,
  canEdit,
  hasAccessToken = false,
  defaultAuthorName = '西門數學領域教師',
  onUploadAttachmentFile,
  onQuickPublishPost,
  onOpenEditor,
  disableEscapeClose = false,
}) => {
  const [viewMode, setViewMode] = useState<CommunityViewMode>('cards');
  const [, setPdfMetricsVersion] = useState(0);

  useEffect(() => {
    const handleMetricsUpdate = () => setPdfMetricsVersion((v) => v + 1);
    window.addEventListener(PDF_READ_METRICS_UPDATED_EVENT, handleMetricsUpdate);
    return () => {
      window.removeEventListener(
        PDF_READ_METRICS_UPDATED_EVENT,
        handleMetricsUpdate,
      );
    };
  }, []);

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

  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setIsMobileMenuOpen(false);
      setIsMobileFiltersOpen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(event.target as Node)
      ) {
        setIsMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [isMobileMenuOpen]);

  const publicOpenDecks = useMemo(
    () => listPublicOpenDecks(savedDecksBySlug, posts),
    [savedDecksBySlug, posts],
  );

  // Scope posts by year, draft toggle, and search query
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

  const allTopicSections = useMemo<TopicGroup[]>(
    () => groupPostsByTopic(scopedPosts, '全部分類'),
    [scopedPosts],
  );

  const visibleSections = useMemo<TopicGroup[]>(() => {
    if (selectedCategory && selectedCategory !== '全部分類') {
      return allTopicSections.filter((grp) => grp.topic === selectedCategory);
    }
    return allTopicSections;
  }, [allTopicSections, selectedCategory]);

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

  const handleChangeViewMode = useCallback(
    (nextMode: CommunityViewMode) => {
      if (nextMode === viewMode) return;
      setViewMode(nextMode);
    },
    [viewMode],
  );

  const quickCategoryOptions = useMemo(() => {
    if (customCategories !== undefined) {
      return customCategories;
    }
    const set = new Set<string>(CATEGORY_OPTIONS);
    availableCategories.forEach((c) => {
      if (c && c !== '全部分類') set.add(c);
    });
    return Array.from(set);
  }, [customCategories, availableCategories]);

  const handleOpenQuickPdfModal = useCallback(() => {
    if (!canEdit) return;
    const preferredCat =
      selectedCategory && selectedCategory !== '全部分類'
        ? selectedCategory
        : allTopicSections[0]?.topic || '領域會議';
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
  }, [canEdit, selectedCategory, selectedYear, allTopicSections]);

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
          `${quickPostDraft.academicYear} · ${categoryDisplay}｜點擊「閱讀電子書」可開啟翻頁或捲動閱讀。`,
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
    searchQuery.trim() !== '' ||
    selectedYear !== '全部年度' ||
    selectedCategory !== '全部分類';

  const activeMobileFilterCount =
    (selectedCategory !== '全部分類' ? 1 : 0) +
    (selectedYear !== '全部年度' ? 1 : 0) +
    (canShowDraftsToggle && includeDrafts ? 1 : 0);

  const hasSubModalOpen = Boolean(isQuickPdfModalOpen && canEdit);
  const hasMoreMenuItems = !isLocked;

  return (
    <>
      <div
        className={`fixed inset-0 z-[45] bg-[#FBF9F5] flex flex-col overflow-hidden ${
          hasSubModalOpen ? 'pointer-events-none' : ''
        }`}
        role="dialog"
        aria-modal="true"
        aria-hidden={hasSubModalOpen}
        aria-label={channelLabel}
      >
      {/* Unified Single-Row Top Bar */}
      <header className="bg-white border-b border-stone-200 px-3 sm:px-6 py-2 sm:py-3 shrink-0 relative z-30">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="返回"
              className="min-h-[36px] min-w-[36px] sm:min-w-0 px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 hover:text-stone-950 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">返回</span>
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

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isLocked && (
              <>
                {/* Desktop Inline Action Buttons */}
                {onOpenMeetingCheckin && (
                  <button
                    type="button"
                    onClick={onOpenMeetingCheckin}
                    className="hidden sm:inline-flex min-h-[36px] px-2.5 sm:px-3 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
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
                  className="hidden sm:inline-flex min-h-[36px] px-2.5 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <QrCode className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline">專區 QR</span>
                </button>

                {canEdit && onQuickPublishPost && (
                  <button
                    type="button"
                    onClick={handleOpenQuickPdfModal}
                    className="min-h-[36px] px-2.5 sm:px-3 py-1 text-xs sm:text-sm font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>上傳 PDF</span>
                  </button>
                )}

                {canEdit && (
                  <button
                    type="button"
                    onClick={onOpenEditor}
                    className="hidden sm:inline-flex min-h-[36px] px-2.5 sm:px-3 py-1 text-xs font-semibold text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>新增文章</span>
                  </button>
                )}

                {/* Mobile Compact More Menu (houses secondary actions without wrapping) */}
                {hasMoreMenuItems && (
                  <div className="relative sm:hidden" ref={mobileMenuRef}>
                    <button
                      type="button"
                      onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                      aria-label="更多功能選單"
                      aria-expanded={isMobileMenuOpen}
                      className={`min-h-[36px] min-w-[36px] p-1.5 rounded-lg border inline-flex items-center justify-center transition-colors ${
                        isMobileMenuOpen
                          ? 'bg-[var(--site-primary-soft)] border-[var(--site-primary-border)] text-[var(--site-primary)]'
                          : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <MoreHorizontal className="w-4 h-4 shrink-0" />
                    </button>
                    {isMobileMenuOpen && (
                      <div className="absolute right-0 top-full mt-1.5 w-44 bg-white border border-stone-200 rounded-xl shadow-lg py-1.5 z-50">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsMobileMenuOpen(false);
                              onOpenEditor();
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--site-primary)] hover:bg-[var(--site-primary-soft)] flex items-center gap-2.5"
                          >
                            <Plus className="w-4 h-4 shrink-0" />
                            <span>新增文章</span>
                          </button>
                        )}
                        {onOpenMeetingCheckin && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsMobileMenuOpen(false);
                              onOpenMeetingCheckin();
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 flex items-center gap-2.5"
                          >
                            <CalendarCheck className="w-4 h-4 shrink-0 text-stone-500" />
                            <span>會議簽到</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileMenuOpen(false);
                            onOpenShareQr(
                              communityShareUrl,
                              `${siteTitle} · ${channelLabel}`,
                            );
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 flex items-center gap-2.5"
                        >
                          <QrCode className="w-4 h-4 shrink-0 text-stone-500" />
                          <span>專區 QR Code</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={`關閉${channelLabel}`}
              className="hidden sm:inline-flex min-h-[36px] min-w-[36px] p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg items-center justify-center transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area: Strictly Gated for Ximen Teachers when Locked */}
      {isLocked ? (
        <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center p-4 sm:p-8 gap-5">
          {publicOpenDecks.length > 0 && onOpenArticleStaticPresentation && (
            <section
              aria-label="目前開放前台演講簡報"
              className="max-w-2xl w-full bg-white border-2 border-[#3E6B5C]/35 rounded-2xl shadow-sm p-5 sm:p-6 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-[#3E6B5C] text-white inline-flex items-center justify-center shrink-0">
                    <Presentation className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-stone-950 truncate">
                      目前開放前台演講簡報（免登入投影）
                    </h2>
                    <p className="text-xs text-stone-600">
                      管理者已開放以下簡報於前台演講，不需登入即可直接進入投影模式
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[#EBF3EF] text-[#264A3E] border border-[#C6DDD2] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap">
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span>{publicOpenDecks.length} 份開放中</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {publicOpenDecks.map(({deck, targetPost}) => (
                  <button
                    key={deck.id}
                    type="button"
                    onClick={() => onOpenArticleStaticPresentation(targetPost)}
                    className="text-left group rounded-xl bg-[#FBF9F5] border border-stone-200 hover:border-[#3E6B5C] p-3.5 flex flex-col justify-between gap-2.5 transition-all hover:-translate-y-0.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular text-[#3E6B5C] font-semibold">
                        <span className="inline-flex items-center gap-1 truncate">
                          <Globe className="w-3 h-3 shrink-0" />
                          <span>免登入投影</span>
                        </span>
                        <span className="shrink-0">{deck.slides.length} 頁</span>
                      </div>
                      <div className="font-editorial text-base font-bold text-stone-950 leading-snug line-clamp-2 group-hover:text-[#3E6B5C]">
                        {deck.deckTitle || deck.postTitle || targetPost.title}
                      </div>
                    </div>
                    <div className="flex items-center justify-end pt-2 border-t border-stone-200/80">
                      <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#3E6B5C] text-white group-hover:bg-[#2F574A] inline-flex items-center gap-1 whitespace-nowrap transition-colors">
                        <Presentation className="w-3.5 h-3.5 shrink-0" />
                        <span>開啟簡報演講</span>
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section
            aria-label="領域社群西門教師驗證閘門"
            className={`${
              publicOpenDecks.length > 0 ? 'max-w-2xl' : 'max-w-lg'
            } w-full bg-white border border-stone-200 rounded-2xl shadow-sm p-6 sm:p-8 space-y-5`}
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
          {/* Ultra-Compact Filter Bar (Strictly 1 row on both mobile and desktop; filters expand cleanly on mobile tap) */}
          <div className="shrink-0 bg-white border-b border-stone-200 px-3 sm:px-6 py-2 z-20">
            <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchQueryChange(e.target.value)}
                    placeholder={`搜尋 ${posts.length} 篇文章...`}
                    aria-label="搜尋領域社群文章"
                    className="w-full min-w-0 h-9 pl-8 pr-7 text-xs sm:text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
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

                {/* Mobile Filter Toggle Button */}
                <button
                  type="button"
                  onClick={() => setIsMobileFiltersOpen((prev) => !prev)}
                  aria-expanded={isMobileFiltersOpen}
                  aria-label="展開或收合分類與年度篩選"
                  className={`md:hidden h-9 px-2.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                    isMobileFiltersOpen || activeMobileFilterCount > 0
                      ? 'bg-[var(--site-primary-soft)] border-[var(--site-primary-border)] text-[var(--site-primary)]'
                      : 'bg-[#FBF9F5] border-stone-300 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {activeMobileFilterCount > 0
                      ? `篩選 ${activeMobileFilterCount}`
                      : '篩選'}
                  </span>
                </button>

                {/* Mobile Single-Button View Toggle */}
                <button
                  type="button"
                  onClick={() =>
                    handleChangeViewMode(
                      viewMode === 'cards' ? 'directory' : 'cards',
                    )
                  }
                  aria-label={
                    viewMode === 'cards' ? '切換為目錄列表檢視' : '切換為卡片檢視'
                  }
                  title={viewMode === 'cards' ? '切換為目錄' : '切換為卡片'}
                  className="md:hidden h-9 w-9 rounded-lg bg-[#F7F4EE] border border-stone-200 text-stone-700 hover:text-[var(--site-primary)] inline-flex items-center justify-center transition-colors shrink-0"
                >
                  {viewMode === 'cards' ? (
                    <List className="w-4 h-4 shrink-0" />
                  ) : (
                    <LayoutGrid className="w-4 h-4 shrink-0" />
                  )}
                </button>
              </div>

              {/* Filters: always inline on desktop (md+), collapsible drawer on mobile */}
              <div
                className={`${
                  isMobileFiltersOpen ? 'flex flex-col gap-2 pt-0.5' : 'hidden'
                } md:flex md:flex-row md:items-center md:gap-1.5 md:pt-0 min-w-0`}
              >
                <div className="grid grid-cols-2 md:flex md:items-center gap-1.5 min-w-0 w-full md:w-auto">
                  <select
                    aria-label="篩選領域社群分類"
                    value={selectedCategory}
                    onChange={(e) => {
                      onSelectCategory(e.target.value);
                      scrollAreaRef.current?.scrollTo({
                        top: 0,
                        behavior: 'smooth',
                      });
                    }}
                    className="w-full md:w-44 min-w-0 h-9 px-2.5 text-xs font-medium text-stone-800 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer truncate"
                  >
                    <option value="全部分類">
                      全部分類 ({scopedPosts.length})
                    </option>
                    {allTopicSections.map((grp) => (
                      <option key={grp.topic} value={grp.topic}>
                        {grp.topic} ({grp.posts.length})
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="篩選領域社群學年度"
                    value={selectedYear}
                    onChange={(e) => onSelectYear(e.target.value)}
                    className="w-full md:w-36 min-w-0 h-9 px-2.5 text-xs font-medium text-stone-800 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer truncate"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr === '全部年度'
                          ? '全部年度'
                          : `${yr} (${yearCounts.get(yr) ?? 0})`}
                      </option>
                    ))}
                  </select>
                </div>

                {(canShowDraftsToggle || hasAnyFilter) && (
                  <div className="flex items-center justify-between md:justify-start gap-2 min-w-0">
                    {canShowDraftsToggle && (
                      <label className="inline-flex px-2.5 h-8 md:h-9 items-center gap-1.5 text-xs font-medium text-stone-700 bg-[#FBF9F5] border border-stone-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                        <input
                          type="checkbox"
                          checked={includeDrafts}
                          onChange={(e) =>
                            onToggleIncludeDrafts(e.target.checked)
                          }
                          className="rounded border-stone-300 text-[var(--site-primary)] focus:ring-[var(--site-primary)]"
                        />
                        <span>草稿</span>
                      </label>
                    )}

                    {hasAnyFilter && (
                      <button
                        type="button"
                        onClick={onResetFilters}
                        className="h-8 md:h-9 px-2 text-xs font-semibold text-[var(--site-primary)] hover:underline whitespace-nowrap shrink-0 ml-auto md:ml-0"
                      >
                        重設
                      </button>
                    )}
                  </div>
                )}

                <div
                  className="hidden md:inline-flex bg-[#F7F4EE] border border-stone-200 rounded-lg p-0.5 shrink-0"
                  role="group"
                  aria-label="切換瀏覽檢視模式"
                >
                  <button
                    type="button"
                    onClick={() => handleChangeViewMode('directory')}
                    className={`h-8 px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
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
                    className={`h-8 px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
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
            </div>
          </div>

          {/* Main Browser Area: Scrollable Grouped Directory OR Card Grid */}
          <div
            key={`community-scroll-${viewMode}`}
            ref={scrollAreaRef}
            className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain ${
              viewMode === 'cards' && !hasSubModalOpen
                ? 'snap-y max-lg:snap-mandatory [@media(pointer:coarse)]:snap-mandatory lg:[@media(pointer:fine)]:snap-proximity scroll-pt-3 scroll-pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:scroll-pb-24'
                : ''
            }`}
          >
            <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-[calc(8.5rem+env(safe-area-inset-bottom))] sm:pb-36 space-y-6">
                {visibleSections.length === 0 ? (
                  <div className="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center space-y-4 max-w-lg mx-auto my-8">
                    <BookOpen className="w-8 h-8 text-[var(--site-primary)] mx-auto" />
                    {posts.length === 0 ? (
                      <>
                        <h2 className="font-editorial text-lg font-bold text-stone-900">
                          尚未建立領域社群文章
                        </h2>
                        <p className="text-sm text-stone-600">
                          目前試算表尚未寫入領域社群文章。管理教師可直接新增文章或上傳 PDF / 電子書。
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
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-stone-600">
                          找不到符合目前分類、學年度或關鍵字篩選的領域社群文章。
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
                ) : viewMode === 'cards' ? (
                  <div className="space-y-6">
                    {visibleSections.map((grp) => (
                      <section key={grp.topic} className="space-y-3">
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-300 snap-start snap-always scroll-mt-3">
                          <h2 className="font-editorial text-base sm:text-lg font-bold text-stone-950 truncate">
                            {grp.topic}
                          </h2>
                          <span className="text-xs font-mono-tabular font-semibold text-stone-600 shrink-0">
                            {grp.posts.length} 篇
                          </span>
                        </div>

                        <VerticalCardStream
                          items={grp.posts}
                          getKey={(post, idx) =>
                            `${grp.topic}-${post.slug}-${post.rowIndex ?? idx}`
                          }
                          ariaLabel={`${grp.topic}滑動卡片列表`}
                          renderCard={(post) => {
                            const locked = checkPostLocked(post);
                            const readLabel = formatPostReadTimeLabel(post);
                            const savedDeck = savedDecksBySlug?.[post.slug];
                            const hasPublicStaticDeck = Boolean(
                              savedDeck?.isPublic,
                            );
                            const canOpenStaticPresentation = Boolean(
                              onOpenArticleStaticPresentation &&
                                (hasPublicStaticDeck ||
                                  (canEdit &&
                                    !locked &&
                                    (savedDeck || findPresetDeckForPost(post)))),
                            );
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
                                onClick={() => onSelectPost(post)}
                                className="h-full rounded-2xl bg-white border-2 border-stone-400/80 shadow-[0_6px_18px_-4px_rgba(28,25,23,0.12)] hover:border-[var(--site-primary)] hover:shadow-[0_12px_24px_-6px_rgba(30,58,138,0.18)] flex flex-col justify-between overflow-hidden transition-all duration-200 cursor-pointer group"
                              >
                                <div>
                                  <div
                                    className={`h-1.5 w-full shrink-0 ${postAccent.barClass}`}
                                  />
                                  {locked ? (
                                    <div className="w-full bg-[#F7F4EE] border-b border-stone-200 px-4 py-3 flex items-center gap-3">
                                      <div className="w-8 h-8 rounded-lg bg-white border border-amber-300 flex items-center justify-center shrink-0">
                                        <Lock className="w-4 h-4 text-amber-700" />
                                      </div>
                                      <div className="min-w-0 flex-1">
                                        <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-amber-800 font-semibold">
                                          已鎖定 · 限西門教師觀看
                                        </div>
                                        <div className="text-xs font-semibold text-stone-900 truncate">
                                          請登入 @hmes.tp.edu.tw 西門教師帳號觀看
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <CoverImageFrame
                                      src={resolvePostCoverImageUrl(post)}
                                      alt={post.title}
                                      variant="card"
                                      hoverZoom
                                      fallbackCover={buildPostFallbackCover(
                                        post,
                                        grp.topic,
                                      )}
                                    />
                                  )}

                                  <div className="p-5 pb-3 space-y-2.5">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] sm:text-xs font-medium text-stone-500">
                                      <span
                                        className={`font-semibold ${postAccent.textClass}`}
                                      >
                                        <HighlightedText
                                          text={formatCategoryDisplay(
                                            post.category,
                                            grp.topic,
                                          )}
                                          query={searchQuery}
                                        />
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono-tabular">
                                        <HighlightedText
                                          text={
                                            normalizeAcademicYear(
                                              post.academicYear,
                                            ) || post.academicYear
                                          }
                                          query={searchQuery}
                                        />
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span>{readLabel}</span>
                                      {locked && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="text-amber-800 font-semibold inline-flex items-center gap-1">
                                            <Lock className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                            限西門教師
                                          </span>
                                        </>
                                      )}
                                    </div>

                                    <h3 className="font-editorial text-[22px] sm:text-lg font-bold text-stone-950 leading-snug group-hover:text-[var(--site-primary)] transition-colors">
                                      <HighlightedText
                                        text={post.title}
                                        query={searchQuery}
                                      />
                                    </h3>

                                    <p className="text-[16px] sm:text-sm text-stone-600 leading-relaxed line-clamp-3">
                                      <HighlightedText
                                        text={
                                          formatSummaryPreview(post.summary) ||
                                          '點擊「閱讀全文」檢視完整社群共備脈絡、教學檔案與附件資源。'
                                        }
                                        query={searchQuery}
                                      />
                                    </p>
                                    {!locked &&
                                      searchQuery.trim() !== '' &&
                                      !doesTextMatchQuery(
                                        [
                                          post.title,
                                          post.summary,
                                          post.category,
                                          post.author,
                                          post.academicYear,
                                        ].join(' '),
                                        searchQuery,
                                      ) &&
                                      (() => {
                                        const snippet = extractMatchSnippet(
                                          post.content,
                                          searchQuery,
                                        );
                                        if (!snippet) return null;
                                        return (
                                          <div className="px-2.5 py-1.5 rounded-lg bg-amber-50/75 border border-amber-200/80 text-xs text-stone-700 leading-snug line-clamp-2">
                                            <span className="font-semibold text-amber-900 mr-1">
                                              符合內文：
                                            </span>
                                            <HighlightedText
                                              text={snippet}
                                              query={searchQuery}
                                            />
                                          </div>
                                        );
                                      })()}
                                  </div>
                                </div>

                                <div
                                  className="px-5 pb-4 sm:pb-5 pt-3 border-t border-stone-200/80 space-y-2.5 sm:space-y-3"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="flex items-center justify-between gap-2 text-[13px] sm:text-xs text-stone-500">
                                    <span className="truncate">
                                      <HighlightedText
                                        text={post.author}
                                        query={searchQuery}
                                      />
                                    </span>
                                    <span className="font-mono-tabular shrink-0">
                                      {post.publishedAt}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    {canOpenStaticPresentation &&
                                      onOpenArticleStaticPresentation && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onOpenArticleStaticPresentation(post)
                                          }
                                          title={
                                            locked && hasPublicStaticDeck
                                              ? '管理者已開放此篇簡報免登入現場演講'
                                              : '單獨放大附設簡報進行現場報告'
                                          }
                                          className="min-h-[42px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 sm:py-1.5 text-[13px] sm:text-xs font-semibold text-white bg-[#3E6B5C] hover:bg-[#2F574A] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                        >
                                          <Presentation className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                                          <span>
                                            {locked && hasPublicStaticDeck
                                              ? '簡報演講'
                                              : '簡報模式'}
                                          </span>
                                        </button>
                                      )}

                                    {canOpenPostEbook && onOpenPostEbook && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenPostEbook(post)}
                                        className="min-h-[42px] sm:min-h-[38px] px-4 sm:px-3 py-2 sm:py-1.5 text-[13px] sm:text-xs font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                      >
                                        <BookOpen className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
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
                                          className="min-h-[42px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 sm:py-1.5 text-[13px] sm:text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                        >
                                          <ExternalLink className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                                          <span>附件</span>
                                        </a>
                                      )}

                                    <button
                                      type="button"
                                      onClick={() => onSelectPost(post)}
                                      className={`min-h-[42px] sm:min-h-[38px] px-4 sm:px-3 py-2 sm:py-1.5 text-[13px] sm:text-xs font-semibold rounded-lg inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                                        canOpenPostEbook
                                          ? 'text-stone-800 bg-[#F7F4EE] border border-stone-200 hover:bg-stone-200/70'
                                          : 'text-white bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)]'
                                      }`}
                                    >
                                      {locked && (
                                        <Lock className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
                                      )}
                                      <span>
                                        {locked ? '請登入觀看' : '閱讀全文'}
                                      </span>
                                      <ArrowUpRight className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                                    </button>
                                  </div>
                                </div>
                              </article>
                            );
                          }}
                        />
                      </section>
                    ))}
                    <div aria-hidden="true" className="h-px snap-end" />
                  </div>
                ) : (
                  <div className="space-y-4">
                    {visibleSections.map((grp) => (
                      <section
                        key={grp.topic}
                        className="bg-white rounded-2xl border border-stone-200 overflow-hidden"
                      >
                        <div className="px-4 py-2.5 border-b border-stone-200 bg-[#F7F4EE] flex items-center justify-between gap-2">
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
                            const savedDeck = savedDecksBySlug?.[post.slug];
                            const hasPublicStaticDeck = Boolean(
                              savedDeck?.isPublic,
                            );
                            const canOpenStaticPresentation = Boolean(
                              onOpenArticleStaticPresentation &&
                                (hasPublicStaticDeck ||
                                  (canEdit &&
                                    !locked &&
                                    (savedDeck || findPresetDeckForPost(post)))),
                            );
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
                                      {normalizeAcademicYear(post.academicYear) ||
                                        post.academicYear}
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
                                      <HighlightedText
                                        text={post.title}
                                        query={searchQuery}
                                      />
                                    </button>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-stone-500">
                                    <span className="line-clamp-1 text-stone-600">
                                      <HighlightedText
                                        text={formatSummaryPreview(post.summary)}
                                        query={searchQuery}
                                      />
                                    </span>
                                    <span className="hidden md:inline text-stone-300">
                                      |
                                    </span>
                                    <span className="hidden md:inline shrink-0">
                                      <HighlightedText
                                        text={post.author}
                                        query={searchQuery}
                                      />
                                    </span>
                                  </div>
                                </div>

                                <div
                                  className="flex flex-wrap items-center gap-1.5 shrink-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {canOpenStaticPresentation &&
                                    onOpenArticleStaticPresentation && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onOpenArticleStaticPresentation(post)
                                        }
                                        title={
                                          locked && hasPublicStaticDeck
                                            ? '管理者已開放此篇簡報免登入現場演講'
                                            : '單獨放大附設簡報進行現場報告'
                                        }
                                        className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-[#3E6B5C] hover:bg-[#2F574A] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                      >
                                        <Presentation className="w-3.5 h-3.5 shrink-0" />
                                        <span>
                                          {locked && hasPublicStaticDeck
                                            ? '簡報演講'
                                            : '簡報模式'}
                                        </span>
                                      </button>
                                    )}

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
                    ))}
                  </div>
                )}
              </div>
            </div>
        </div>
      )}
    </div>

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
                      ? '發布後將自動上傳檔案（若有）並寫入雲端文章試算表，支援電子書翻頁閱讀'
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
    </>
  );
};
