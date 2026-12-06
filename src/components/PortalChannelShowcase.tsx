import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FileText,
  FolderOpen,
  GraduationCap,
  LayoutGrid,
  List,
  Lock,
  Map as MapIcon,
  MessageSquare,
  MonitorPlay,
  Pause,
  Play,
  Plus,
  Presentation,
  Puzzle,
  Search,
  Sparkles,
} from 'lucide-react';
import {formatResourceGradeBand} from '../data/seedResources';
import {
  AssessmentQuestion,
  ClassBoardCategory,
  ClassBoardItem,
  JournalPost,
  ResourceGradeBand,
  SpotlightEntry,
  TeachingResource,
} from '../types/journal';
import {formatCategoryDisplay, TopicGroup} from '../utils/postFormatting';
import {
  isEmbeddedReaderDocumentUrl,
  isResourceEbookReadable,
} from '../utils/ebookToc';
import {
  CLASS403_CARDS,
  Class403TabId,
  CLASSBOARD_CARDS,
  groupAssessmentByCognitive,
  InteractiveModuleCardMeta,
  PORTAL_MAJOR_CHANNELS,
  PortalMajorChannel,
  sortAssessmentGradeGroups,
  XIMEN_CARDS,
  XimenTabId,
} from '../utils/swipeDeckBuilder';
import {ArticleCard} from './ArticleCard';

export {PORTAL_MAJOR_CHANNELS};
export type {PortalMajorChannel};

interface PortalChannelShowcaseProps {
  activeChannel: PortalMajorChannel;
  onSelectChannel: (channel: PortalMajorChannel) => void;
  channelJumpRequest?: {channel: PortalMajorChannel; nonce: number} | null;
  // Journal state
  posts: JournalPost[];
  filteredPosts: JournalPost[];
  featuredPosts: JournalPost[];
  spotlightItems?: SpotlightEntry[];
  topicGroups?: TopicGroup[];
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
  viewMode: 'cards' | 'list';
  onChangeViewMode: (mode: 'cards' | 'list') => void;
  onSelectPost: (post: JournalPost) => void;
  onOpenPostEbook?: (post: JournalPost) => void;
  checkPostLocked: (post: JournalPost) => boolean;
  onOpenPresentationMode: () => void;
  includeDrafts: boolean;
  onToggleIncludeDrafts: (checked: boolean) => void;
  canShowDraftsToggle: boolean;
  canEditJournal?: boolean;
  onOpenEditor: () => void;
  onOpenRssImport: () => void;
  // Teaching Resources state
  resources: TeachingResource[];
  resourceGradeFilter: '全部年段' | ResourceGradeBand;
  onChangeResourceGradeFilter: (grade: '全部年段' | ResourceGradeBand) => void;
  isTeacherAdmin: boolean;
  onOpenResourcesHub: (initialResource?: TeachingResource) => void;
  // Assessment Bank state
  assessmentQuestions: AssessmentQuestion[];
  assessmentGradeFilter: string;
  onChangeAssessmentGradeFilter: (grade: string) => void;
  assessmentTabName: string;
  onOpenAssessmentBank: (
    initialGrade?: string | null,
    initialQuestionId?: string | null,
  ) => void;
  // Interactive Stages state
  isXimenLocked: boolean;
  isClass403Locked: boolean;
  onOpenXimenStage: (tab: XimenTabId) => void;
  onOpenClass403Stage: (tab: Class403TabId) => void;
  // Multi-tenant Personal Site customization
  visibleChannels?: PortalMajorChannel[];
  channelLabelOverrides?: Partial<Record<PortalMajorChannel, string>>;
  isPersonalSite?: boolean;
  isDomainCommunityLocked?: boolean;
  currentUserEmail?: string | null;
  classBoardItems?: ClassBoardItem[];
  onOpenClassBoard?: (tab?: ClassBoardCategory) => void;
  onOpenDomainCommunity?: () => void;
  onRequestXimenSignIn?: () => void;
  // Homepage Slots
  topHeroSlot?: React.ReactNode;
  bottomFooterSlot?: React.ReactNode;
}

const RESOURCE_GRADE_OPTIONS: Array<'全部年段' | ResourceGradeBand> = [
  '全部年段',
  '低年級 (1-2)',
  '中年級 (3-4)',
  '高年級 (5-6)',
];

function renderInteractiveIcon(
  iconKey: InteractiveModuleCardMeta<string>['iconKey'],
): React.ReactNode {
  switch (iconKey) {
    case 'map':
      return <MapIcon className="w-4 h-4 text-[var(--site-primary)]" />;
    case 'sparkles':
      return <Sparkles className="w-4 h-4 text-[var(--site-primary)]" />;
    case 'puzzle':
      return <Puzzle className="w-4 h-4 text-[var(--site-primary)]" />;
    case 'clipboard':
      return <ClipboardCheck className="w-4 h-4 text-[var(--site-primary)]" />;
    case 'book':
      return <BookOpen className="w-4 h-4 text-[var(--site-primary)]" />;
    case 'calendar':
      return <CalendarDays className="w-4 h-4 text-[var(--site-primary)]" />;
    case 'folder':
      return <FolderOpen className="w-4 h-4 text-[var(--site-primary)]" />;
    case 'message':
      return <MessageSquare className="w-4 h-4 text-[var(--site-primary)]" />;
  }
}

interface UnifiedSectionFrameProps {
  id: string;
  sectionIndex: number;
  title: string;
  metaText: string;
  headerAction?: React.ReactNode;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
}

const UnifiedSectionFrame: React.FC<UnifiedSectionFrameProps> = ({
  id,
  sectionIndex,
  title,
  metaText,
  headerAction,
  toolbar,
  children,
}) => {
  const sectionNumber = String(sectionIndex).padStart(2, '0');
  return (
    <section
      id={id}
      className="bg-white border border-stone-200/90 rounded-2xl p-4 sm:p-6 shadow-[0_2px_12px_rgba(28,25,23,0.04)] space-y-4 min-w-0"
    >
      {/* Unified Single-Row Header: Index + Title + Primary CTA */}
      <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-stone-100 min-w-0">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded-md bg-[var(--site-primary)] text-[var(--site-primary-contrast)] shrink-0">
              {sectionNumber}
            </span>
            <h2 className="font-editorial text-lg sm:text-2xl font-bold text-stone-950 tracking-tight truncate">
              {title}
            </h2>
          </div>
          {metaText && (
            <p className="text-xs font-mono-tabular text-stone-500 truncate pl-0.5">
              {metaText}
            </p>
          )}
        </div>

        {headerAction && (
          <div className="flex items-center gap-2 shrink-0">{headerAction}</div>
        )}
      </div>

      {/* Unified Optional Filter / Search / View Switcher Bar */}
      {toolbar && <div className="space-y-2.5 min-w-0">{toolbar}</div>}

      {/* Unified Content Body */}
      <div className="min-w-0">{children}</div>
    </section>
  );
};

export const PortalChannelShowcase: React.FC<PortalChannelShowcaseProps> = ({
  activeChannel,
  onSelectChannel,
  channelJumpRequest,
  posts,
  filteredPosts,
  featuredPosts,
  spotlightItems,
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
  viewMode,
  onChangeViewMode,
  onSelectPost,
  onOpenPostEbook,
  checkPostLocked,
  onOpenPresentationMode,
  includeDrafts,
  onToggleIncludeDrafts,
  canShowDraftsToggle,
  canEditJournal = false,
  onOpenEditor,
  onOpenRssImport,
  resources,
  resourceGradeFilter,
  onChangeResourceGradeFilter,
  isTeacherAdmin,
  onOpenResourcesHub,
  assessmentQuestions,
  assessmentGradeFilter,
  onChangeAssessmentGradeFilter,
  assessmentTabName,
  onOpenAssessmentBank,
  isXimenLocked,
  isClass403Locked,
  onOpenXimenStage,
  onOpenClass403Stage,
  visibleChannels,
  channelLabelOverrides,
  isPersonalSite = false,
  isDomainCommunityLocked = false,
  currentUserEmail = null,
  classBoardItems = [],
  onOpenClassBoard,
  onOpenDomainCommunity,
  onRequestXimenSignIn,
  topHeroSlot,
  bottomFooterSlot,
}) => {
  const channelListRef = useRef<HTMLDivElement | null>(null);
  const categoryBarRef = useRef<HTMLDivElement | null>(null);
  const channelTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const categoryTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const stageScrollRef = useRef<HTMLDivElement | null>(null);
  const spotlightTrackRef = useRef<HTMLDivElement | null>(null);
  const [isJournalSearchOpen, setIsJournalSearchOpen] = useState(false);
  const [spotlightSlideIndex, setSpotlightSlideIndex] = useState(0);
  const [isSpotlightSnapReset, setIsSpotlightSnapReset] = useState(false);
  const [isSpotlightPaused, setIsSpotlightPaused] = useState(false);
  const [isSpotlightHovering, setIsSpotlightHovering] = useState(false);
  const lastHandledJumpNonceRef = useRef<number>(0);

  const resolvedSpotlightItems: SpotlightEntry[] = useMemo(() => {
    if (spotlightItems && spotlightItems.length > 0) {
      return spotlightItems;
    }
    return featuredPosts.map((p) => ({
      kind: 'post' as const,
      id: `post:${p.slug}`,
      post: p,
    }));
  }, [spotlightItems, featuredPosts]);

  const effectiveChannelTabs = useMemo(() => {
    const allowedSet = visibleChannels
      ? new Set<PortalMajorChannel>(visibleChannels)
      : new Set<PortalMajorChannel>([
          'all',
          'journal',
          'resources',
          'assessment',
          'ximen',
          'class403',
        ]);
    return PORTAL_MAJOR_CHANNELS.filter((c) => {
      if (!allowedSet.has(c.id)) return false;
      if (c.id === 'all' && resolvedSpotlightItems.length === 0) return false;
      return true;
    }).map((c) => ({
      id: c.id,
      label: channelLabelOverrides?.[c.id] || c.label,
    }));
  }, [visibleChannels, channelLabelOverrides, resolvedSpotlightItems.length]);

  const safeActiveChannel: PortalMajorChannel = useMemo(() => {
    if (effectiveChannelTabs.some((c) => c.id === activeChannel)) {
      return activeChannel;
    }
    return effectiveChannelTabs[0]?.id || 'journal';
  }, [activeChannel, effectiveChannelTabs]);

  const sectionDescriptors = useMemo(
    () =>
      effectiveChannelTabs.map((tab) => ({
        domId: `sec-${tab.id}`,
        channel: tab.id,
        label: tab.label,
      })),
    [effectiveChannelTabs],
  );

  const activeDeckIdx = Math.max(
    0,
    sectionDescriptors.findIndex((s) => s.channel === safeActiveChannel),
  );

  const getSectionIndexNumber = (channel: PortalMajorChannel): number => {
    const idx = sectionDescriptors.findIndex((s) => s.channel === channel);
    return idx >= 0 ? idx + 1 : 1;
  };

  const visibleResources = useMemo(() => {
    return resources
      .filter((r) => isTeacherAdmin || r.isPublic || r.isPinned)
      .filter((r) => {
        if (
          resourceGradeFilter !== '全部年段' &&
          r.gradeBand !== resourceGradeFilter
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.publishedAt.localeCompare(a.publishedAt);
      });
  }, [resources, isTeacherAdmin, resourceGradeFilter]);

  const publishedAssessmentQuestions = useMemo(
    () =>
      assessmentQuestions.filter((item) => item.isPublished || item.isFeatured),
    [assessmentQuestions],
  );

  const assessmentGradeGroups = useMemo(
    () => sortAssessmentGradeGroups(publishedAssessmentQuestions),
    [publishedAssessmentQuestions],
  );

  const assessmentCognitiveGroups = useMemo(() => {
    if (assessmentGradeFilter === '全部年級') return [];
    const filtered = publishedAssessmentQuestions.filter(
      (q) => q.grade === assessmentGradeFilter,
    );
    return groupAssessmentByCognitive(filtered);
  }, [publishedAssessmentQuestions, assessmentGradeFilter]);

  const selectChannelAndScrollTop = useCallback(
    (channel: PortalMajorChannel) => {
      const resolvedChannel: PortalMajorChannel = sectionDescriptors.some(
        (s) => s.channel === channel,
      )
        ? channel
        : sectionDescriptors[0]?.channel || 'journal';
      onSelectChannel(resolvedChannel);
      window.requestAnimationFrame(() => {
        stageScrollRef.current?.scrollTo({top: 0, behavior: 'smooth'});
      });
    },
    [sectionDescriptors, onSelectChannel],
  );

  useEffect(() => {
    if (
      !channelJumpRequest ||
      channelJumpRequest.nonce === lastHandledJumpNonceRef.current
    ) {
      return;
    }
    lastHandledJumpNonceRef.current = channelJumpRequest.nonce;
    selectChannelAndScrollTop(channelJumpRequest.channel);
  }, [channelJumpRequest, selectChannelAndScrollTop]);

  useEffect(() => {
    const list = channelListRef.current;
    const activeTabEl = channelTabRefs.current[safeActiveChannel];
    if (!list || !activeTabEl) return;

    const targetLeft =
      activeTabEl.offsetLeft - list.clientWidth / 2 + activeTabEl.offsetWidth / 2;
    list.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });
  }, [safeActiveChannel]);

  useEffect(() => {
    const bar = categoryBarRef.current;
    if (!bar) return;

    if (selectedCategory === '全部分類') {
      bar.scrollTo({left: 0, behavior: 'smooth'});
      return;
    }
    const activeBtn = categoryTabRefs.current[selectedCategory];
    if (!activeBtn) return;

    const targetLeft =
      activeBtn.offsetLeft - bar.clientWidth / 2 + activeBtn.offsetWidth / 2;

    bar.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });
  }, [selectedCategory, viewMode, safeActiveChannel]);

  const spotlightCount = resolvedSpotlightItems.length;
  const spotlightTrackItems = useMemo(() => {
    if (spotlightCount <= 1) return resolvedSpotlightItems;
    return [
      ...resolvedSpotlightItems,
      ...resolvedSpotlightItems.slice(0, Math.min(2, spotlightCount)),
    ];
  }, [resolvedSpotlightItems, spotlightCount]);

  // Clamp spotlight index if featuredPosts shrinks
  useEffect(() => {
    if (spotlightSlideIndex > spotlightCount) {
      setSpotlightSlideIndex(0);
    }
  }, [spotlightCount, spotlightSlideIndex]);

  // Double-RAF re-enable transition after instant loop wrap reset
  useEffect(() => {
    if (!isSpotlightSnapReset) return;
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setIsSpotlightSnapReset(false);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [isSpotlightSnapReset]);

  const snapSpotlightToStart = useCallback(() => {
    setIsSpotlightSnapReset(true);
    setSpotlightSlideIndex(0);
  }, []);

  // Safety timeout for wrap-around reset (handles reduced-motion or background tabs)
  useEffect(() => {
    if (spotlightCount <= 1 || spotlightSlideIndex < spotlightCount) return;
    const timer = window.setTimeout(() => {
      snapSpotlightToStart();
    }, 560);
    return () => window.clearTimeout(timer);
  }, [spotlightSlideIndex, spotlightCount, snapSpotlightToStart]);

  const advanceSpotlightRight = useCallback(() => {
    if (spotlightCount <= 1) return;
    setIsSpotlightSnapReset(false);
    setSpotlightSlideIndex((prev) =>
      prev >= spotlightCount ? 1 : prev + 1,
    );
  }, [spotlightCount]);

  const stepSpotlightLeft = useCallback(() => {
    if (spotlightCount <= 1) return;
    setIsSpotlightSnapReset(false);
    setSpotlightSlideIndex((prev) => {
      const normalized = prev % spotlightCount;
      return normalized === 0 ? spotlightCount - 1 : normalized - 1;
    });
  }, [spotlightCount]);

  // Auto-advance every 5 seconds to the next item on the right
  useEffect(() => {
    if (
      safeActiveChannel !== 'all' ||
      spotlightCount <= 1 ||
      isSpotlightPaused ||
      isSpotlightHovering
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      advanceSpotlightRight();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [
    safeActiveChannel,
    spotlightCount,
    isSpotlightPaused,
    isSpotlightHovering,
    spotlightSlideIndex,
    advanceSpotlightRight,
  ]);

  const renderResourceCard = (res: TeachingResource, spotlightMode = false) => {
    const isEbook = isResourceEbookReadable(res);
    return (
      <article
        key={res.id}
        onClick={() => onOpenResourcesHub(res)}
        className={`group h-full cursor-pointer rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-200 ease-out hover:-translate-y-1 active:scale-[0.99] ${
          spotlightMode
            ? 'bg-white border border-[#C2D0E8] shadow-[0_8px_22px_-10px_rgba(30,58,138,0.14)] hover:border-[var(--site-primary)] hover:shadow-[0_14px_30px_-10px_rgba(30,58,138,0.2)]'
            : 'bg-white border border-stone-300/85 shadow-[0_2px_10px_rgba(28,25,23,0.05)] hover:border-[var(--site-primary-border)] hover:shadow-[0_12px_24px_-6px_rgba(30,58,138,0.14)]'
        }`}
      >
        <div>
          <div
            className={`w-full transition-all duration-200 ${
              spotlightMode
                ? 'h-1 bg-gradient-to-r from-[#4A6FB5] via-[#7E9FD9] to-[#D4A373]'
                : 'h-1 bg-[var(--site-primary)] group-hover:h-1.5'
            }`}
          />
          <div className="p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100 text-xs">
              <span className="font-bold text-[var(--site-primary)] truncate">
                {spotlightMode
                  ? `教學資源 · ${res.resourceType}`
                  : res.resourceType}
              </span>
              <span className="font-mono-tabular text-stone-500 whitespace-nowrap shrink-0">
                {formatResourceGradeBand(res.gradeBand)}
                {spotlightMode
                  ? ' · 精選公開'
                  : res.isPinned
                    ? ' · 置頂精選'
                    : ''}
              </span>
            </div>

            <h3
              className={`font-editorial font-bold text-stone-950 leading-[1.35] line-clamp-2 group-hover:text-[var(--site-primary)] transition-colors ${
                spotlightMode ? 'text-xl' : 'text-[19px]'
              }`}
            >
              {res.title}
            </h3>

            <p className="text-sm text-stone-700 leading-[1.65] line-clamp-3">
              {res.summary || '點擊開啟完整教材說明與互動電子書閱覽。'}
            </p>

            {res.topicTags && (
              <div className="text-xs text-stone-500 truncate pt-0.5">
                {res.topicTags}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 pb-5 pt-3.5 border-t border-stone-200/80 flex items-center justify-between gap-3 text-xs">
          <span className="text-stone-500 truncate">
            <span className="font-medium text-stone-700">{res.author}</span>
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
            <span className="font-mono-tabular">{res.publishedAt}</span>
          </span>
          <span
            className={`font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all ${
              spotlightMode
                ? 'px-3 py-1 rounded-lg bg-[var(--site-primary-soft)] text-[var(--site-primary)] border border-[var(--site-primary-border)] group-hover:bg-[var(--site-primary)] group-hover:text-[var(--site-primary-contrast)] group-hover:border-[var(--site-primary)]'
                : 'text-[var(--site-primary)]'
            }`}
          >
            <span>{isEbook ? '閱讀電子書' : '開啟精選資源'}</span>
            <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>
        </div>
      </article>
    );
  };

  const renderUnifiedModuleCard = (
    item: InteractiveModuleCardMeta<string>,
    isLocked: boolean,
    onOpen: () => void,
    systemLabel: string,
    metaRightText?: string,
    summaryOverride?: string,
    footerLeftText?: string,
  ) => (
    <article
      key={`${systemLabel}-${item.id}`}
      onClick={onOpen}
      className="group h-full cursor-pointer bg-white border border-stone-300/85 rounded-xl overflow-hidden flex flex-col justify-between shadow-[0_2px_10px_rgba(28,25,23,0.05)] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-[var(--site-primary-border)] hover:shadow-[0_12px_24px_-6px_rgba(30,58,138,0.14)] active:scale-[0.99]"
    >
      <div>
        <div className="h-1 w-full bg-[var(--site-primary)] group-hover:h-1.5 transition-all duration-200" />
        <div className="p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100 text-xs">
            <span className="font-mono-tabular font-bold text-[var(--site-primary)] truncate">
              {item.indexLabel}
            </span>
            <span className="text-stone-500 whitespace-nowrap shrink-0 inline-flex items-center gap-1">
              {isLocked && <Lock className="w-3 h-3 text-amber-700" />}
              <span>
                {isLocked ? '已鎖定' : metaRightText || systemLabel}
              </span>
            </span>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#F7F4EE] border border-stone-200 flex items-center justify-center shrink-0 mt-0.5">
              {renderInteractiveIcon(item.iconKey)}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs text-stone-500 truncate">{item.kicker}</div>
              <h3 className="font-editorial text-[18px] font-bold text-stone-950 leading-[1.35] group-hover:text-[var(--site-primary)] transition-colors">
                {item.title}
              </h3>
            </div>
          </div>

          <p className="text-sm text-stone-700 leading-[1.65] line-clamp-3">
            {summaryOverride || item.summary}
          </p>
        </div>
      </div>

      <div className="px-5 pb-5 pt-3 border-t border-stone-200/80 flex items-center justify-between gap-3 text-xs">
        <span className="text-stone-500 truncate">
          {footerLeftText || systemLabel}
        </span>
        <span className="font-semibold text-[var(--site-primary)] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
          {isLocked && <Lock className="w-3 h-3" />}
          <span>{isLocked ? '請登入觀看' : item.actionLabel}</span>
          <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </div>
    </article>
  );

  const renderAssessmentQuestionCard = (
    q: AssessmentQuestion,
    idx: number,
    spotlightMode = false,
  ) => (
    <article
      key={q.id}
      onClick={() => onOpenAssessmentBank(q.grade, q.id)}
      className={`group h-full cursor-pointer rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-200 ease-out hover:-translate-y-1 active:scale-[0.99] ${
        spotlightMode
          ? 'bg-white border border-[#C2D0E8] shadow-[0_8px_22px_-10px_rgba(30,58,138,0.14)] hover:border-[var(--site-primary)] hover:shadow-[0_14px_30px_-10px_rgba(30,58,138,0.2)]'
          : 'bg-white border border-stone-300/85 shadow-[0_2px_10px_rgba(28,25,23,0.05)] hover:border-[var(--site-primary-border)] hover:shadow-[0_12px_24px_-6px_rgba(30,58,138,0.14)]'
      }`}
    >
      <div>
        <div
          className={`w-full transition-all duration-200 ${
            spotlightMode
              ? 'h-1 bg-gradient-to-r from-[#4A6FB5] via-[#7E9FD9] to-[#D4A373]'
              : 'h-1 bg-[var(--site-primary)] group-hover:h-1.5'
          }`}
        />
        <div className="p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100 text-xs">
            <span className="font-bold text-[var(--site-primary)] truncate">
              {spotlightMode ? `檢測題庫 · ${q.grade}` : `${q.grade} · ${q.domainTopic}`}
            </span>
            <span className="font-mono-tabular text-stone-500 whitespace-nowrap shrink-0">
              {spotlightMode
                ? `${q.cognitiveLevel} · 精選公開`
                : `#${idx + 1} · ${q.cognitiveLevel}`}
            </span>
          </div>
          <div className="text-xs font-medium text-stone-500">
            {q.unitTitle || '數學素養評量'} ·{' '}
            {q.questionType === 'single-choice' ? '單選題' : '建構反應題'}
          </div>
          <h3
            className={`font-editorial font-bold text-stone-950 leading-[1.45] line-clamp-4 group-hover:text-[var(--site-primary)] transition-colors ${
              spotlightMode ? 'text-lg' : 'text-[17px]'
            }`}
          >
            {q.stem}
          </h3>
        </div>
      </div>
      <div className="px-5 pb-5 pt-3.5 border-t border-stone-200/80 flex items-center justify-between text-xs">
        <span className="text-stone-500">難度：{q.difficulty}</span>
        <span
          className={`font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all ${
            spotlightMode
              ? 'px-3 py-1 rounded-lg bg-[var(--site-primary-soft)] text-[var(--site-primary)] border border-[var(--site-primary-border)] group-hover:bg-[var(--site-primary)] group-hover:text-[var(--site-primary-contrast)] group-hover:border-[var(--site-primary)]'
              : 'text-[var(--site-primary)]'
          }`}
        >
          <span>立即作答</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </article>
  );

  const renderSpotlightClassBoardCard = (cb: ClassBoardItem) => (
    <article
      key={cb.id}
      onClick={() => onOpenClassBoard?.(cb.category)}
      className="group h-full cursor-pointer bg-white border border-[#C2D0E8] rounded-xl overflow-hidden flex flex-col justify-between shadow-[0_8px_22px_-10px_rgba(30,58,138,0.14)] transition-all duration-200 ease-out hover:-translate-y-1 hover:border-[var(--site-primary)] hover:shadow-[0_14px_30px_-10px_rgba(30,58,138,0.2)] active:scale-[0.99]"
    >
      <div>
        <div className="h-1 w-full bg-gradient-to-r from-[#4A6FB5] via-[#7E9FD9] to-[#D4A373]" />
        <div className="p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100 text-xs">
            <span className="font-bold text-[var(--site-primary)] truncate">
              {channelLabelOverrides?.classboard || '班網'} · {cb.category}
            </span>
            <span className="font-mono-tabular text-stone-500 whitespace-nowrap shrink-0">
              {cb.date} · 精選公開
            </span>
          </div>
          <h3 className="font-editorial text-xl font-bold text-stone-950 leading-[1.35] line-clamp-2 group-hover:text-[var(--site-primary)] transition-colors">
            {cb.title}
          </h3>
          <p className="text-sm text-stone-700 leading-[1.65] line-clamp-4">
            {cb.summary || cb.content || '點擊進入班級網頁檢視完整公告與附件內容。'}
          </p>
        </div>
      </div>
      <div className="px-5 pb-5 pt-3.5 border-t border-stone-200/80 flex items-center justify-between text-xs">
        <span className="text-stone-500">
          {cb.fileLabel ? `附件：${cb.fileLabel}` : '班級公開資訊'}
        </span>
        <span className="px-3 py-1 rounded-lg bg-[var(--site-primary-soft)] text-[var(--site-primary)] border border-[var(--site-primary-border)] group-hover:bg-[var(--site-primary)] group-hover:text-[var(--site-primary-contrast)] group-hover:border-[var(--site-primary)] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all">
          <span>前往查看</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </article>
  );

  const renderSpotlightEntryCard = (entry: SpotlightEntry, idx: number) => {
    if (entry.kind === 'post') {
      return (
        <ArticleCard
          post={entry.post}
          onSelect={onSelectPost}
          onOpenEbook={onOpenPostEbook}
          isLocked={false}
          spotlightMode
        />
      );
    }
    if (entry.kind === 'resource') {
      return renderResourceCard(entry.resource, true);
    }
    if (entry.kind === 'assessment') {
      return renderAssessmentQuestionCard(entry.question, idx, true);
    }
    return renderSpotlightClassBoardCard(entry.item);
  };

  const getSpotlightTitle = (entry: SpotlightEntry): string => {
    if (entry.kind === 'post') return entry.post.title;
    if (entry.kind === 'resource') return entry.resource.title;
    if (entry.kind === 'assessment') return entry.question.stem;
    return entry.item.title;
  };

  return (
    <section
      id="portal-showcase"
      aria-label="知識頻道分類瀏覽"
      className="flex-1 min-h-0 flex flex-col w-full max-w-7xl mx-auto px-4 sm:px-6 overflow-hidden"
    >
      {/* Mobile & Tablet Single-Row Major Channel Bar */}
      <div className="lg:hidden shrink-0 z-20 -mx-4 sm:mx-0 px-3 sm:px-0 py-0.5 bg-[#FBF9F5]/95 backdrop-blur-md border-b border-stone-200">
        <div
          ref={channelListRef}
          role="tablist"
          aria-label="網站主要類型項目"
          className="relative flex items-center gap-1 overflow-x-auto no-scrollbar scroll-smooth min-w-0"
        >
          {effectiveChannelTabs.map((tab, idx) => {
            const isActive = safeActiveChannel === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  channelTabRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => selectChannelAndScrollTop(tab.id)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' && idx < effectiveChannelTabs.length - 1) {
                    e.preventDefault();
                    selectChannelAndScrollTop(effectiveChannelTabs[idx + 1].id);
                  } else if (e.key === 'ArrowLeft' && idx > 0) {
                    e.preventDefault();
                    selectChannelAndScrollTop(effectiveChannelTabs[idx - 1].id);
                  }
                }}
                className={`relative min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm transition-colors duration-150 whitespace-nowrap shrink-0 inline-flex items-center gap-1 active:scale-[0.98] ${
                  isActive
                    ? 'text-[var(--site-primary)] font-bold'
                    : 'text-stone-600 hover:text-stone-950 font-medium'
                }`}
              >
                {tab.id === 'journal' &&
                  !isPersonalSite &&
                  isDomainCommunityLocked && (
                    <Lock
                      className={`w-3 h-3 shrink-0 ${
                        isActive
                          ? 'text-[var(--site-primary)]'
                          : 'text-amber-700'
                      }`}
                    />
                  )}
                {tab.id === 'ximen' && isXimenLocked && (
                  <Lock
                    className={`w-3 h-3 shrink-0 ${
                      isActive ? 'text-[var(--site-primary)]' : 'text-amber-700'
                    }`}
                  />
                )}
                {tab.id === 'class403' && isClass403Locked && (
                  <Lock
                    className={`w-3 h-3 shrink-0 ${
                      isActive ? 'text-[var(--site-primary)]' : 'text-amber-700'
                    }`}
                  />
                )}
                <span>{tab.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-[var(--site-primary)]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Vertical Scroll Stage (Unified Non-Swipe Browsing) */}
      <div
        ref={stageScrollRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y py-3 sm:py-5 space-y-5"
      >
        {activeDeckIdx === 0 && topHeroSlot}

        {/* 01: 全部精選 */}
        {safeActiveChannel === 'all' && resolvedSpotlightItems.length > 0 && (
          <UnifiedSectionFrame
            id="sec-all"
            sectionIndex={getSectionIndexNumber('all')}
            title="全部精選"
            metaText={`共 ${resolvedSpotlightItems.length} 則跨專區公開精選（免登入觀看）${
              resolvedSpotlightItems.length > 1 ? ' · 每 5 秒自動往右下一個' : ''
            }`}
            headerAction={
              <button
                type="button"
                onClick={onOpenPresentationMode}
                className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Presentation className="w-3.5 h-3.5 shrink-0" />
                <span>簡報模式</span>
              </button>
            }
          >
            {resolvedSpotlightItems.length === 1 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {renderSpotlightEntryCard(resolvedSpotlightItems[0], 0)}
              </div>
            ) : (
              <div
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') setIsSpotlightHovering(true);
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === 'mouse') setIsSpotlightHovering(false);
                }}
                className="space-y-3.5"
              >
                <div className="-mx-1.5 sm:-mx-2 overflow-hidden">
                  <div
                    ref={spotlightTrackRef}
                    onTransitionEnd={(e) => {
                      if (
                        e.target === spotlightTrackRef.current &&
                        e.propertyName === 'transform' &&
                        spotlightSlideIndex >= spotlightCount
                      ) {
                        snapSpotlightToStart();
                      }
                    }}
                    style={
                      {
                        '--spotlight-step': '100%',
                        transform: `translate3d(calc(-1 * ${spotlightSlideIndex} * var(--spotlight-step)), 0, 0)`,
                      } as React.CSSProperties
                    }
                    className={`flex items-stretch md:[--spotlight-step:50%] motion-reduce:transition-none ${
                      isSpotlightSnapReset
                        ? 'transition-none'
                        : 'transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]'
                    }`}
                  >
                    {spotlightTrackItems.map((entry, idx) => (
                      <div
                        key={`spotlight-${entry.id}-slot-${idx}`}
                        className="w-full md:w-1/2 shrink-0 px-1.5 sm:px-2 py-1"
                      >
                        {renderSpotlightEntryCard(entry, idx)}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Clean Carousel Indicator & Step Controls */}
                <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-tabular text-xs font-semibold text-stone-600 whitespace-nowrap shrink-0">
                      {String(
                        (spotlightSlideIndex % spotlightCount) + 1,
                      ).padStart(2, '0')}{' '}
                      / {String(spotlightCount).padStart(2, '0')}
                    </span>

                    <div
                      className="flex items-center gap-1.5"
                      role="tablist"
                      aria-label="精選內容切換指示"
                    >
                      {resolvedSpotlightItems.map((entry, idx) => {
                        const activeIdx = spotlightSlideIndex % spotlightCount;
                        const isActive = idx === activeIdx;
                        return (
                          <button
                            key={`spotlight-dot-${entry.id}-${idx}`}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            aria-label={`顯示第 ${idx + 1} 則精選：${getSpotlightTitle(entry)}`}
                            onClick={() => {
                              setIsSpotlightSnapReset(false);
                              setSpotlightSlideIndex(idx);
                            }}
                            className="py-2 px-0.5 focus-visible:outline-none group"
                          >
                            <span
                              className={`block h-1.5 rounded-full transition-all duration-300 ${
                                isActive
                                  ? 'w-7 bg-[var(--site-primary)]'
                                  : 'w-2 bg-stone-300 group-hover:bg-stone-400'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsSpotlightPaused((prev) => !prev)}
                      aria-label={
                        isSpotlightPaused ? '恢復每 5 秒自動切換' : '暫停自動切換'
                      }
                      title={
                        isSpotlightPaused ? '恢復每 5 秒自動切換' : '暫停自動切換'
                      }
                      className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-stone-700 bg-[#FBF9F5] border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                    >
                      {isSpotlightPaused ? (
                        <>
                          <Play className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden sm:inline">自動切換</span>
                        </>
                      ) : (
                        <>
                          <Pause className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden sm:inline">暫停</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={stepSpotlightLeft}
                      aria-label="上一則精選"
                      className="min-h-[36px] min-w-[36px] p-1.5 text-stone-700 bg-white border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] inline-flex items-center justify-center transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={advanceSpotlightRight}
                      aria-label="往右下一個精選"
                      className="min-h-[36px] min-w-[36px] p-1.5 text-stone-700 bg-white border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] inline-flex items-center justify-center transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </UnifiedSectionFrame>
        )}

        {/* 02: 領域社群 / 教學專欄 */}
        {safeActiveChannel === 'journal' &&
          (() => {
            const journalTitle =
              channelLabelOverrides?.journal ||
              (isPersonalSite ? '教學專欄' : '領域社群');
            const isCommunityLocked = !isPersonalSite && isDomainCommunityLocked;

            if (isCommunityLocked) {
              return (
                <UnifiedSectionFrame
                  id="sec-journal"
                  sectionIndex={getSectionIndexNumber('journal')}
                  title={journalTitle}
                  metaText="已鎖定 · 限西門教師 @hmes.tp.edu.tw 開啟"
                  headerAction={
                    onOpenDomainCommunity && (
                      <button
                        type="button"
                        onClick={onOpenDomainCommunity}
                        className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>進入專區</span>
                        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    )
                  }
                >
                  <div className="rounded-xl bg-[#F7F4EE] border border-stone-200 px-5 py-8 text-center space-y-4">
                    <div className="w-12 h-12 rounded-xl bg-white border border-amber-200 flex items-center justify-center mx-auto text-amber-800 shadow-2xs">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div className="space-y-1.5 max-w-xl mx-auto">
                      <h3 className="font-editorial text-lg sm:text-xl font-bold text-stone-950">
                        西門國小「{journalTitle}」僅限校內教師登入瀏覽
                      </h3>
                      <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                        本專區收錄數學社群共備議程、公開觀議課教案紀錄與會議資料。請使用西門國小教師 Google 帳號（
                        <span className="font-mono-tabular font-semibold text-stone-800">
                          @hmes.tp.edu.tw
                        </span>
                        ）登入或切換帳號後解鎖觀看。
                      </p>
                      {currentUserEmail && (
                        <p className="text-xs text-stone-700 bg-white border border-stone-200 rounded-lg px-3 py-2 inline-block">
                          目前登入帳號（
                          <span className="font-mono-tabular font-semibold text-stone-900">
                            {currentUserEmail}
                          </span>
                          ）非 @hmes.tp.edu.tw 西門教師信箱。
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                      {onRequestXimenSignIn && (
                        <button
                          type="button"
                          onClick={onRequestXimenSignIn}
                          className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Lock className="w-4 h-4 shrink-0" />
                          <span>
                            {currentUserEmail
                              ? '切換為西門教師帳號'
                              : '登入西門教師帳號'}
                          </span>
                        </button>
                      )}
                      {onOpenDomainCommunity && (
                        <button
                          type="button"
                          onClick={onOpenDomainCommunity}
                          className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-stone-800 bg-white border border-stone-300 hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <BookOpen className="w-4 h-4 shrink-0" />
                          <span>開啟{journalTitle}專區</span>
                        </button>
                      )}
                    </div>
                  </div>
                </UnifiedSectionFrame>
              );
            }

            const hasSearchOrYearFilter =
              searchQuery.trim() !== '' || selectedYear !== '全部年度';
            const hasAnyJournalFilter =
              hasSearchOrYearFilter || selectedCategory !== '全部分類';
            const showSearchRow = isJournalSearchOpen || hasSearchOrYearFilter;

            const journalMetaParts = [
              `共 ${filteredPosts.length} 篇文章`,
              selectedYear !== '全部年度' ? selectedYear : null,
              selectedCategory !== '全部分類' ? selectedCategory : null,
            ].filter(Boolean);

            return (
              <UnifiedSectionFrame
                id="sec-journal"
                sectionIndex={getSectionIndexNumber('journal')}
                title={journalTitle}
                metaText={journalMetaParts.join(' · ')}
                headerAction={
                  canEditJournal || (!isPersonalSite && onOpenDomainCommunity) ? (
                    <div className="flex items-center gap-2 shrink-0">
                      {canEditJournal && (
                        <button
                          type="button"
                          onClick={onOpenEditor}
                          className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span>新增文章</span>
                        </button>
                      )}
                      {!isPersonalSite && onOpenDomainCommunity && (
                        <button
                          type="button"
                          onClick={onOpenDomainCommunity}
                          className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <BookOpen className="w-3.5 h-3.5 shrink-0" />
                          <span>進入專區</span>
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      )}
                    </div>
                  ) : undefined
                }
                toolbar={
                  <>
                    {/* Row 1: Search & Mode Switcher */}
                    <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => setIsJournalSearchOpen((prev) => !prev)}
                          aria-expanded={showSearchRow}
                          className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                            showSearchRow || hasSearchOrYearFilter
                              ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] font-semibold'
                              : 'bg-[#FBF9F5] text-stone-700 border-stone-200 hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)]'
                          }`}
                        >
                          <Search className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {selectedYear !== '全部年度'
                              ? selectedYear
                              : '搜尋與年度'}
                          </span>
                        </button>

                        {hasAnyJournalFilter && (
                          <button
                            type="button"
                            onClick={() => {
                              onResetFilters();
                              setIsJournalSearchOpen(false);
                            }}
                            className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-[var(--site-primary)] hover:underline whitespace-nowrap shrink-0"
                          >
                            重設
                          </button>
                        )}
                      </div>

                      <div
                        className="inline-flex bg-[#F7F4EE] border border-stone-200 rounded-lg p-0.5 shrink-0"
                        role="group"
                        aria-label="切換顯示方式"
                      >
                        <button
                          type="button"
                          onClick={() => onChangeViewMode('cards')}
                          className={`min-h-[32px] px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                            viewMode === 'cards'
                              ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                              : 'text-stone-600 hover:text-stone-950'
                          }`}
                        >
                          <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                          <span>卡片</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeViewMode('list')}
                          className={`min-h-[32px] px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                            viewMode === 'list'
                              ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                              : 'text-stone-600 hover:text-stone-950'
                          }`}
                        >
                          <List className="w-3.5 h-3.5 shrink-0" />
                          <span>目錄</span>
                        </button>
                      </div>
                    </div>

                    {showSearchRow && (
                      <form
                        onSubmit={(e) => e.preventDefault()}
                        className="bg-[#FBF9F5] border border-stone-200 rounded-xl p-2 flex flex-col sm:flex-row sm:items-center gap-2 min-w-0"
                      >
                        <div className="relative flex-1 min-w-0">
                          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => onSearchQueryChange(e.target.value)}
                            placeholder={`搜尋 ${posts.length} 篇文章、教案或作者...`}
                            aria-label="搜尋領域社群文章"
                            className="w-full h-9 pl-8 pr-2.5 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 bg-white rounded-lg border border-stone-200 focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] min-w-0"
                          />
                        </div>
                        <select
                          id="academic-year-select"
                          aria-label="篩選領域社群學年度"
                          value={selectedYear}
                          onChange={(e) => onSelectYear(e.target.value)}
                          className="h-9 pl-2.5 pr-7 text-xs font-medium text-stone-800 bg-white border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer shrink-0"
                        >
                          {availableYears.map((yr) => (
                            <option key={yr} value={yr}>
                              {yr} ({yearCounts.get(yr) ?? 0})
                            </option>
                          ))}
                        </select>
                        {canShowDraftsToggle && (
                          <label className="px-2 h-9 inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 cursor-pointer whitespace-nowrap shrink-0">
                            <input
                              type="checkbox"
                              checked={includeDrafts}
                              onChange={(e) =>
                                onToggleIncludeDrafts(e.target.checked)
                              }
                              className="rounded border-stone-300 text-[var(--site-primary)] focus:ring-[var(--site-primary)]"
                            />
                            <span>顯示草稿</span>
                          </label>
                        )}
                      </form>
                    )}

                    {/* Row 2: Category Filter Strip */}
                    <div
                      ref={categoryBarRef}
                      className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
                      role="tablist"
                      aria-label="領域社群主題分類"
                    >
                      {availableCategories.map((cat) => {
                        const isAllTab = cat === '全部分類';
                        const active = selectedCategory === cat;
                        const count = categoryCounts.get(cat) ?? 0;
                        return (
                          <button
                            key={cat}
                            ref={(el) => {
                              categoryTabRefs.current[cat] = el;
                            }}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => onSelectCategory(cat)}
                            className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                              active
                                ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] font-semibold'
                                : 'bg-white text-stone-700 border-stone-200 hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)]'
                            }`}
                          >
                            <span>{isAllTab ? '全部主題' : cat}</span>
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
                  </>
                }
              >
                {filteredPosts.length === 0 ? (
                  posts.length === 0 ? (
                    <div className="bg-[#FBF9F5] border border-stone-200 rounded-xl p-8 text-center space-y-3">
                      <BookOpen className="w-8 h-8 text-[var(--site-primary)] mx-auto" />
                      <h3 className="font-editorial text-lg font-medium text-stone-900">
                        此資料庫目前尚未建立文章
                      </h3>
                      <p className="text-sm text-stone-600 max-w-md mx-auto">
                        試算表結構已就緒，現在可以立即新增文章或匯入既有內容。
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={onOpenEditor}
                          className="px-4 py-2 text-xs font-medium text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] transition-colors"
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
                    </div>
                  ) : (
                    <div className="bg-[#FBF9F5] border border-stone-200 rounded-xl p-8 text-center space-y-3">
                      <BookOpen className="w-7 h-7 text-stone-400 mx-auto" />
                      <p className="text-sm text-stone-600">
                        找不到符合篩選條件的文章。
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onResetFilters();
                          setIsJournalSearchOpen(false);
                        }}
                        className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)]"
                      >
                        重設所有篩選條件
                      </button>
                    </div>
                  )
                ) : viewMode === 'list' ? (
                  <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-[#F7F4EE] border-b border-stone-200 text-xs font-semibold text-stone-700">
                            <th className="py-3 px-4 whitespace-nowrap">
                              學年度
                            </th>
                            <th className="py-3 px-4 whitespace-nowrap">
                              發布日期
                            </th>
                            <th className="py-3 px-4 whitespace-nowrap">分類</th>
                            <th className="py-3 px-4">文章標題</th>
                            <th className="py-3 px-4 whitespace-nowrap">
                              雲端資源
                            </th>
                            <th className="py-3 px-4 text-right whitespace-nowrap">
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
                                <td className="py-3 px-4 font-mono-tabular text-xs text-stone-600 whitespace-nowrap">
                                  {post.academicYear}
                                </td>
                                <td className="py-3 px-4 font-mono-tabular text-xs text-stone-500 whitespace-nowrap">
                                  {post.publishedAt}
                                </td>
                                <td className="py-3 px-4 text-xs text-stone-700 whitespace-nowrap">
                                  {formatCategoryDisplay(post.category)}
                                </td>
                                <td className="py-3 px-4">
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
                                <td className="py-3 px-4 text-xs text-stone-500 whitespace-nowrap">
                                  {locked ? (
                                    <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                                      <Lock className="w-3 h-3" />
                                      <span>限校內教師</span>
                                    </span>
                                  ) : post.embedUrl ? (
                                    onOpenPostEbook &&
                                    isEmbeddedReaderDocumentUrl(
                                      post.embedUrl,
                                    ) ? (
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
                                <td className="py-3 px-4 text-right whitespace-nowrap">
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
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredPosts.map((post, idx) => (
                      <ArticleCard
                        key={`${post.slug}-${post.rowIndex ?? idx}`}
                        post={post}
                        onSelect={onSelectPost}
                        onOpenEbook={onOpenPostEbook}
                        isLocked={checkPostLocked(post)}
                      />
                    ))}
                  </div>
                )}
              </UnifiedSectionFrame>
            );
          })()}

        {/* 班網（個人教師網站） */}
        {safeActiveChannel === 'classboard' && (
          <UnifiedSectionFrame
            id="sec-classboard"
            sectionIndex={getSectionIndexNumber('classboard')}
            title={channelLabelOverrides?.classboard || '班網'}
            metaText={`共 ${CLASSBOARD_CARDS.length} 個班務模組 · 聯絡簿 · 最新消息 · 行事曆 · 檔案下載`}
            headerAction={
              <button
                type="button"
                onClick={() => onOpenClassBoard?.('聯絡簿')}
                className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                <span>進入專區</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {CLASSBOARD_CARDS.map((card) => {
                const catItems = classBoardItems.filter(
                  (i) => (i.isPublished || i.isPinned) && i.category === card.id,
                );
                const latest = catItems[0];
                return renderUnifiedModuleCard(
                  card,
                  false,
                  () => onOpenClassBoard?.(card.id),
                  channelLabelOverrides?.classboard || '班網',
                  `${catItems.length} 則公開資料`,
                  latest
                    ? `最新：${latest.title}${latest.summary ? ` — ${latest.summary}` : ''}`
                    : card.summary,
                  latest ? latest.date : '尚未發布內容',
                );
              })}
            </div>
          </UnifiedSectionFrame>
        )}

        {/* 教學資源 */}
        {safeActiveChannel === 'resources' && (
          <UnifiedSectionFrame
            id="sec-resources"
            sectionIndex={getSectionIndexNumber('resources')}
            title="教學資源"
            metaText={`共 ${visibleResources.length} 項資源 · ${resourceGradeFilter}`}
            headerAction={
              <button
                type="button"
                onClick={() => onOpenResourcesHub()}
                className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>進入專區</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            }
            toolbar={
              <div
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
                role="tablist"
                aria-label="教學資源年段篩選"
              >
                {RESOURCE_GRADE_OPTIONS.map((opt) => {
                  const active = resourceGradeFilter === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onChangeResourceGradeFilter(opt)}
                      className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] font-semibold'
                          : 'bg-white text-stone-700 border-stone-200 hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)]'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            }
          >
            {visibleResources.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleResources.map((res) => renderResourceCard(res))}
              </div>
            ) : (
              <div className="bg-[#FBF9F5] border border-stone-200 rounded-xl p-8 text-center space-y-3">
                <BookOpen className="w-7 h-7 text-stone-400 mx-auto" />
                <p className="text-sm text-stone-600">
                  目前年段篩選條件下尚無教學資源。
                </p>
                <button
                  type="button"
                  onClick={() => onChangeResourceGradeFilter('全部年段')}
                  className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)]"
                >
                  顯示全部教學資源
                </button>
              </div>
            )}
          </UnifiedSectionFrame>
        )}

        {/* 檢測題庫 */}
        {safeActiveChannel === 'assessment' && (
          <UnifiedSectionFrame
            id="sec-assessment"
            sectionIndex={getSectionIndexNumber('assessment')}
            title="檢測題庫"
            metaText={`共 ${publishedAssessmentQuestions.length} 題 · ${assessmentGradeFilter} · 分頁：${assessmentTabName}`}
            headerAction={
              <button
                type="button"
                onClick={() =>
                  onOpenAssessmentBank(
                    assessmentGradeFilter === '全部年級'
                      ? null
                      : assessmentGradeFilter,
                  )
                }
                className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                <span>進入專區</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            }
            toolbar={
              publishedAssessmentQuestions.length > 0 ? (
                <div
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
                  role="tablist"
                  aria-label="檢測題庫年級篩選"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={assessmentGradeFilter === '全部年級'}
                    onClick={() => onChangeAssessmentGradeFilter('全部年級')}
                    className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      assessmentGradeFilter === '全部年級'
                        ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] font-semibold'
                        : 'bg-white text-stone-700 border-stone-200 hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)]'
                    }`}
                  >
                    全部年級 ({publishedAssessmentQuestions.length})
                  </button>
                  {assessmentGradeGroups.map(({grade, items}) => (
                    <button
                      key={grade}
                      type="button"
                      role="tab"
                      aria-selected={assessmentGradeFilter === grade}
                      onClick={() => onChangeAssessmentGradeFilter(grade)}
                      className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        assessmentGradeFilter === grade
                          ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] font-semibold'
                          : 'bg-white text-stone-700 border-stone-200 hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)]'
                      }`}
                    >
                      {grade} ({items.length})
                    </button>
                  ))}
                </div>
              ) : undefined
            }
          >
            {publishedAssessmentQuestions.length === 0 ? (
              <div className="bg-[#FBF9F5] border border-stone-200 rounded-xl p-8 text-center space-y-3">
                <ClipboardCheck className="w-7 h-7 text-stone-400 mx-auto" />
                <p className="text-sm text-stone-600">
                  目前尚無已發佈的測驗題目。
                </p>
              </div>
            ) : assessmentGradeFilter === '全部年級' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <article
                  onClick={() => onOpenAssessmentBank(null)}
                  className="group h-full cursor-pointer bg-white border border-stone-300/85 rounded-xl overflow-hidden flex flex-col justify-between shadow-[0_2px_10px_rgba(28,25,23,0.05)] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-[var(--site-primary-border)] hover:shadow-[0_12px_24px_-6px_rgba(30,58,138,0.14)] active:scale-[0.99]"
                >
                  <div>
                    <div className="h-1 w-full bg-[var(--site-primary)] group-hover:h-1.5 transition-all duration-200" />
                    <div className="p-5 space-y-2.5">
                      <div className="flex items-center justify-between pb-2 border-b border-stone-100 text-xs">
                        <span className="font-bold text-[var(--site-primary)]">
                          全題庫綜合練習
                        </span>
                        <span className="font-mono-tabular text-stone-500">
                          共 {publishedAssessmentQuestions.length} 題
                        </span>
                      </div>
                      <h3 className="font-editorial text-[19px] font-bold text-stone-950 leading-[1.35] group-hover:text-[var(--site-primary)] transition-colors">
                        國小學力檢測跨年級互動挑戰
                      </h3>
                      <p className="text-sm text-stone-700 leading-[1.65] line-clamp-3">
                        涵蓋單選題與建構反應題，作答後立即獲得迷思診斷解析與錯題複習。
                      </p>
                    </div>
                  </div>
                  <div className="px-5 pb-5 pt-3 border-t border-stone-200/80 flex items-center justify-between text-xs">
                    <span className="text-stone-500">概念理解 · 情境應用</span>
                    <span className="font-semibold text-[var(--site-primary)] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                      <span>立即練習</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </article>

                {assessmentGradeGroups.map(({grade, items}) => {
                  const sampleUnits = Array.from(
                    new Set(items.map((i) => i.unitTitle).filter(Boolean)),
                  ).slice(0, 3);
                  return (
                    <article
                      key={`assess-grade-${grade}`}
                      onClick={() => onOpenAssessmentBank(grade)}
                      className="group h-full cursor-pointer bg-white border border-stone-300/85 rounded-xl overflow-hidden flex flex-col justify-between shadow-[0_2px_10px_rgba(28,25,23,0.05)] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-[var(--site-primary-border)] hover:shadow-[0_12px_24px_-6px_rgba(30,58,138,0.14)] active:scale-[0.99]"
                    >
                      <div>
                        <div className="h-1 w-full bg-[var(--site-primary)] group-hover:h-1.5 transition-all duration-200" />
                        <div className="p-5 space-y-2.5">
                          <div className="flex items-center justify-between pb-2 border-b border-stone-100 text-xs">
                            <span className="font-bold text-[var(--site-primary)]">
                              {grade}專區
                            </span>
                            <span className="font-mono-tabular text-stone-500">
                              {items.length} 題精選
                            </span>
                          </div>
                          <h3 className="font-editorial text-[19px] font-bold text-stone-950 leading-[1.35] group-hover:text-[var(--site-primary)] transition-colors">
                            {grade}數學學力檢測題庫
                          </h3>
                          <p className="text-sm text-stone-700 leading-[1.65] line-clamp-3">
                            {sampleUnits.length > 0
                              ? `精選單元：${sampleUnits.join('、')}等概念理解與實作檢測題組。`
                              : items[0]?.stem ||
                                '點擊進入年級互動練習與即時解析。'}
                          </p>
                        </div>
                      </div>
                      <div className="px-5 pb-5 pt-3 border-t border-stone-200/80 flex items-center justify-between text-xs">
                        <span className="text-stone-500">即時回饋 · 錯題複習</span>
                        <span className="font-semibold text-[var(--site-primary)] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                          <span>練習 {grade}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-5">
                {assessmentCognitiveGroups.map(({level, items}) => (
                  <div
                    key={`${assessmentGradeFilter}-${level}`}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-stone-200/80">
                      <h3 className="font-editorial text-sm sm:text-base font-bold text-stone-900">
                        {assessmentGradeFilter} · {level}
                      </h3>
                      <span className="text-xs font-mono-tabular text-stone-500 shrink-0">
                        {items.length} 題
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {items.map((q, qIdx) =>
                        renderAssessmentQuestionCard(q, qIdx),
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </UnifiedSectionFrame>
        )}

        {/* 互動專題 */}
        {safeActiveChannel === 'ximen' && (
          <UnifiedSectionFrame
            id="sec-ximen"
            sectionIndex={getSectionIndexNumber('ximen')}
            title="互動專題"
            metaText={`百年西門 Scratch 舞台秀互動學習網 · 共 ${XIMEN_CARDS.length} 個功能模組`}
            headerAction={
              <>
                <button
                  type="button"
                  onClick={() => onOpenXimenStage('map')}
                  className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  {isXimenLocked ? (
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{isXimenLocked ? '已鎖定・請登入' : '進入專區'}</span>
                  {!isXimenLocked && (
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                  )}
                </button>
                {!isXimenLocked && (
                  <a
                    href="./ximen-scratch.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden sm:inline-flex min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>獨立分頁</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {XIMEN_CARDS.map((card) =>
                renderUnifiedModuleCard(
                  card,
                  isXimenLocked,
                  () => onOpenXimenStage(card.id),
                  '百年西門 Scratch',
                ),
              )}
            </div>
          </UnifiedSectionFrame>
        )}

        {/* 403 班網 */}
        {safeActiveChannel === 'class403' && (
          <UnifiedSectionFrame
            id="sec-class403"
            sectionIndex={getSectionIndexNumber('class403')}
            title="403 班網"
            metaText={`403 班級網站與互動聯絡簿 · Pes Class 115 · 共 ${CLASS403_CARDS.length} 項班務系統`}
            headerAction={
              <>
                <button
                  type="button"
                  onClick={() => onOpenClass403Stage('agenda')}
                  className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  {isClass403Locked ? (
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {isClass403Locked ? '已鎖定・請登入' : '進入專區'}
                  </span>
                  {!isClass403Locked && (
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                  )}
                </button>
                {!isClass403Locked && (
                  <a
                    href="./class-403.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden sm:inline-flex min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>獨立分頁</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {CLASS403_CARDS.map((card) =>
                renderUnifiedModuleCard(
                  card,
                  isClass403Locked,
                  () => onOpenClass403Stage(card.id),
                  '403 班級網站',
                ),
              )}
            </div>
          </UnifiedSectionFrame>
        )}

        {bottomFooterSlot}
      </div>
    </section>
  );
};
