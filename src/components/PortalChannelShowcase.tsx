import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Edit3,
  ExternalLink,
  FolderOpen,
  Globe,
  GraduationCap,
  Lock,
  Map as MapIcon,
  MessageSquare,
  MonitorPlay,
  Pause,
  Play,
  Plus,
  Presentation,
  Puzzle,
  Sparkles,
} from 'lucide-react';
import {formatResourceGradeBand} from '../data/seedResources';
import {parseInteractiveTopicList} from '../data/seedInteractiveTopics';
import {findPresetDeckForPost} from '../config/presetDecks';
import {
  ASSESSMENT_LITERACY_COVER,
  getAssessmentGradeCover,
} from '../data/assessmentCovers';
import {isLiteracyQuestion} from '../services/assessmentDb';
import {
  AssessmentQuestion,
  ClassBoardCategory,
  ClassBoardItem,
  InteractiveTopic,
  JournalPost,
  ResourceGradeBand,
  SavedArticleDeck,
  SpotlightEntry,
  TeachingResource,
} from '../types/journal';
import {
  cleanMarkdownPlainText,
  TopicGroup,
} from '../utils/postFormatting';
import {
  enrichTeachingResourceMetadata,
  formatResourceReadTimeLabel,
  isResourceEbookReadable,
  PDF_READ_METRICS_UPDATED_EVENT,
} from '../utils/ebookToc';
import {
  CLASS403_CARDS,
  Class403TabId,
  CLASSBOARD_CARDS,
  InteractiveModuleCardMeta,
  PORTAL_MAJOR_CHANNELS,
  PortalMajorChannel,
  sortAssessmentGradeGroups,
  XimenTabId,
} from '../utils/swipeDeckBuilder';
import {
  buildResourceDeckPost,
  listPublicOpenDecks,
} from '../utils/publicDecks';
import {ArticleCard} from './ArticleCard';
import {
  CoverImageFrame,
  resolveResourceCoverSrc,
  resolveResourceCoverTheme,
} from './CoverImageFrame';
import {VerticalCardStream} from './VerticalCardStream';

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
  savedDecksBySlug?: Record<string, SavedArticleDeck>;
  onOpenArticleStaticPresentation?: (post: JournalPost) => void;
  onEditPost?: (post: JournalPost) => void;
  checkPostLocked: (post: JournalPost) => boolean;
  onOpenPresentationMode?: () => void;
  includeDrafts: boolean;
  onToggleIncludeDrafts: (checked: boolean) => void;
  canShowDraftsToggle: boolean;
  canEditJournal?: boolean;
  onOpenEditor: () => void;
  // Teaching Resources state
  resources: TeachingResource[];
  resourceGradeFilter: '全部年段' | ResourceGradeBand;
  onChangeResourceGradeFilter: (grade: '全部年段' | ResourceGradeBand) => void;
  isTeacherAdmin: boolean;
  onOpenResourcesHub: (initialResource?: TeachingResource) => void;
  onEditResource?: (resource: TeachingResource) => void;
  onOpenDeckForResource?: (resource: TeachingResource) => void;
  // Assessment Bank state
  assessmentQuestions: AssessmentQuestion[];
  assessmentGradeFilter: string;
  onChangeAssessmentGradeFilter: (grade: string) => void;
  assessmentTabName: string;
  onOpenAssessmentBank: (
    initialGrade?: string | null,
    initialQuestionId?: string | null,
  ) => void;
  // Interactive Stages & Interactive Topics state
  interactiveTopics?: InteractiveTopic[];
  onOpenInteractiveTopicsHub?: (initialTopic?: InteractiveTopic) => void;
  onOpenInteractiveTopic?: (topic: InteractiveTopic) => void;
  onEditInteractiveTopic?: (topic: InteractiveTopic) => void;
  checkInteractiveTopicLocked?: (topic: InteractiveTopic) => boolean;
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
  // Whole-Site Template
  isDarkTemplate?: boolean;
  // Homepage Slots
  topHeroSlot?: React.ReactNode;
  bottomFooterSlot?: React.ReactNode;
}

function renderInteractiveIcon(
  iconKey: InteractiveModuleCardMeta<string>['iconKey'],
): React.ReactNode {
  switch (iconKey) {
    case 'map':
      return <MapIcon className="w-4 h-4 text-[var(--site-primary-text)]" />;
    case 'sparkles':
      return <Sparkles className="w-4 h-4 text-[var(--site-primary-text)]" />;
    case 'puzzle':
      return <Puzzle className="w-4 h-4 text-[var(--site-primary-text)]" />;
    case 'clipboard':
      return <ClipboardCheck className="w-4 h-4 text-[var(--site-primary-text)]" />;
    case 'book':
      return <BookOpen className="w-4 h-4 text-[var(--site-primary-text)]" />;
    case 'calendar':
      return <CalendarDays className="w-4 h-4 text-[var(--site-primary-text)]" />;
    case 'folder':
      return <FolderOpen className="w-4 h-4 text-[var(--site-primary-text)]" />;
    case 'message':
      return <MessageSquare className="w-4 h-4 text-[var(--site-primary-text)]" />;
  }
}

interface UnifiedSectionFrameProps {
  id: string;
  sectionIndex: number;
  title: string;
  headerAction?: React.ReactNode;
  headerRef?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}

const UnifiedSectionFrame: React.FC<UnifiedSectionFrameProps> = ({
  id,
  sectionIndex,
  title,
  headerAction,
  headerRef,
  children,
}) => {
  const sectionNumber = String(sectionIndex).padStart(2, '0');
  return (
    <section id={id} className="space-y-4 min-w-0">
      {/* Unified Single-Row Header: Index + Title + Primary CTA */}
      <div
        ref={headerRef}
        className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--site-border)] min-w-0 snap-start scroll-mt-3"
      >
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded-md bg-[var(--site-primary)] text-[var(--site-primary-contrast)] shrink-0">
            {sectionNumber}
          </span>
          <h2 className="font-editorial text-lg sm:text-2xl font-bold text-[var(--site-ink)] tracking-tight truncate">
            {title}
          </h2>
        </div>

        {headerAction && (
          <div className="flex items-center gap-2 shrink-0">{headerAction}</div>
        )}
      </div>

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
  featuredPosts,
  spotlightItems,
  onSelectPost,
  onOpenPostEbook,
  savedDecksBySlug,
  onOpenArticleStaticPresentation,
  onEditPost,
  checkPostLocked,
  onOpenPresentationMode,
  includeDrafts,
  canEditJournal = false,
  onOpenEditor,
  resources,
  isTeacherAdmin,
  onOpenResourcesHub,
  onEditResource,
  onOpenDeckForResource,
  assessmentQuestions,
  assessmentTabName,
  onOpenAssessmentBank,
  interactiveTopics = [],
  onOpenInteractiveTopicsHub,
  onOpenInteractiveTopic,
  onEditInteractiveTopic,
  checkInteractiveTopicLocked,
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
  isDarkTemplate = false,
  topHeroSlot,
  bottomFooterSlot,
}) => {
  const channelListRef = useRef<HTMLDivElement | null>(null);
  const channelTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const stageScrollRef = useRef<HTMLDivElement | null>(null);
  const sectionHeaderRef = useRef<HTMLDivElement | null>(null);
  const spotlightTrackRef = useRef<HTMLDivElement | null>(null);
  const spotlightViewportRef = useRef<HTMLDivElement | null>(null);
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
  const spotlightSwipeRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    lockedAxis: 'x' | 'y' | null;
    pointerId: number | null;
    source: 'touch' | 'mouse';
  } | null>(null);
  const spotlightSuppressClickRef = useRef(false);
  const spotlightSuppressTimerRef = useRef<number | null>(null);
  const [spotlightSlide, setSpotlightSlide] = useState<{
    index: number;
    instant: boolean;
  }>({index: 0, instant: false});
  const spotlightSlideIndex = spotlightSlide.index;
  const isSpotlightSnapReset = spotlightSlide.instant;
  const [spotlightDragOffsetPx, setSpotlightDragOffsetPx] = useState(0);
  const [isSpotlightDragging, setIsSpotlightDragging] = useState(false);
  const [isSpotlightPaused, setIsSpotlightPaused] = useState(false);
  const [isSpotlightHovering, setIsSpotlightHovering] = useState(false);
  const [spotlightTimerNonce, setSpotlightTimerNonce] = useState(0);
  const [showFloatingSectionCta, setShowFloatingSectionCta] = useState(false);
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

  const publicOpenDecks = useMemo(
    () => listPublicOpenDecks(savedDecksBySlug, posts, resources),
    [savedDecksBySlug, posts, resources],
  );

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
      if (
        c.id === 'all' &&
        resolvedSpotlightItems.length === 0 &&
        publicOpenDecks.length === 0
      ) {
        return false;
      }
      return true;
    }).map((c) => ({
      id: c.id,
      label: channelLabelOverrides?.[c.id] || c.label,
    }));
  }, [
    visibleChannels,
    channelLabelOverrides,
    resolvedSpotlightItems.length,
    publicOpenDecks.length,
  ]);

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
  const prevDeckIdxRef = useRef(activeDeckIdx);
  const [channelSlideAnim, setChannelSlideAnim] = useState('');

  useEffect(() => {
    if (prevDeckIdxRef.current === activeDeckIdx) return;
    setChannelSlideAnim(
      activeDeckIdx > prevDeckIdxRef.current
        ? 'animate-channel-slide-next'
        : 'animate-channel-slide-prev',
    );
    prevDeckIdxRef.current = activeDeckIdx;
  }, [activeDeckIdx]);

  const getSectionIndexNumber = (channel: PortalMajorChannel): number => {
    const idx = sectionDescriptors.findIndex((s) => s.channel === channel);
    return idx >= 0 ? idx + 1 : 1;
  };

  const showcaseJournalPosts = useMemo(() => {
    return posts
      .filter((p) => includeDrafts || p.status !== 'Draft')
      .sort((a, b) => {
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        return b.publishedAt.localeCompare(a.publishedAt);
      });
  }, [posts, includeDrafts]);

  const visibleResources = useMemo(() => {
    return resources
      .map(enrichTeachingResourceMetadata)
      .filter((r) => isTeacherAdmin || r.isPublic || r.isPinned)
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.publishedAt.localeCompare(a.publishedAt);
      });
  }, [resources, isTeacherAdmin]);

  const visibleInteractiveTopics = useMemo(() => {
    return interactiveTopics
      .filter((t) => isTeacherAdmin || t.isPublic || t.isFeatured)
      .sort((a, b) => {
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        return b.publishedAt.localeCompare(a.publishedAt);
      });
  }, [interactiveTopics, isTeacherAdmin]);

  const publishedAssessmentQuestions = useMemo(
    () =>
      assessmentQuestions.filter((item) => item.isPublished || item.isFeatured),
    [assessmentQuestions],
  );

  const literacyAssessmentQuestions = useMemo(
    () => publishedAssessmentQuestions.filter(isLiteracyQuestion),
    [publishedAssessmentQuestions],
  );

  const assessmentGradeGroups = useMemo(
    () => sortAssessmentGradeGroups(publishedAssessmentQuestions),
    [publishedAssessmentQuestions],
  );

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

  const updateFloatingCtaVisibility = useCallback(() => {
    const scroller = stageScrollRef.current;
    const header = sectionHeaderRef.current;
    if (!scroller || !header) {
      setShowFloatingSectionCta(false);
      return;
    }
    const headerRect = header.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    const scrolledPastHeader =
      headerRect.bottom <= scrollerRect.top + 8 && scroller.scrollTop > 16;
    setShowFloatingSectionCta((prev) =>
      prev === scrolledPastHeader ? prev : scrolledPastHeader,
    );
  }, []);

  useEffect(() => {
    setShowFloatingSectionCta(false);
    const rafId = window.requestAnimationFrame(updateFloatingCtaVisibility);
    const scroller = stageScrollRef.current;
    let resizeObserver: ResizeObserver | null = null;
    if (scroller && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateFloatingCtaVisibility);
      resizeObserver.observe(scroller);
    }
    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
    };
  }, [safeActiveChannel, updateFloatingCtaVisibility]);

  const activeFloatingAction = useMemo<{
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
  } | null>(() => {
    if (
      safeActiveChannel === 'all' &&
      resolvedSpotlightItems.length > 0 &&
      onOpenPresentationMode
    ) {
      return {
        label: '簡報模式',
        icon: <Presentation className="w-4 h-4 shrink-0" />,
        onClick: onOpenPresentationMode,
      };
    }
    if (safeActiveChannel === 'journal') {
      const journalTitle =
        channelLabelOverrides?.journal ||
        (isPersonalSite ? '教學專欄' : '領域社群');
      if (!isPersonalSite && onOpenDomainCommunity) {
        return {
          label: `進入${journalTitle}專區`,
          icon: <BookOpen className="w-4 h-4 shrink-0" />,
          onClick: onOpenDomainCommunity,
        };
      }
      if (canEditJournal) {
        return {
          label: '新增文章',
          icon: <Plus className="w-4 h-4 shrink-0" />,
          onClick: onOpenEditor,
        };
      }
      return null;
    }
    if (safeActiveChannel === 'classboard' && onOpenClassBoard) {
      const boardTitle = channelLabelOverrides?.classboard || '班網';
      return {
        label: `進入${boardTitle}專區`,
        icon: <GraduationCap className="w-4 h-4 shrink-0" />,
        onClick: () => onOpenClassBoard('聯絡簿'),
      };
    }
    if (safeActiveChannel === 'resources') {
      return {
        label: '進入教學資源專區',
        icon: <BookOpen className="w-4 h-4 shrink-0" />,
        onClick: () => onOpenResourcesHub(),
      };
    }
    if (safeActiveChannel === 'assessment') {
      return {
        label: '進入檢測題庫專區',
        icon: <ClipboardCheck className="w-4 h-4 shrink-0" />,
        onClick: () => onOpenAssessmentBank(null),
      };
    }
    if (safeActiveChannel === 'ximen' && onOpenInteractiveTopicsHub) {
      const ximenTitle = channelLabelOverrides?.ximen || '互動專題';
      return {
        label: `進入${ximenTitle}專區`,
        icon: <MonitorPlay className="w-4 h-4 shrink-0" />,
        onClick: () => onOpenInteractiveTopicsHub(),
      };
    }
    if (safeActiveChannel === 'class403') {
      return {
        label: isClass403Locked ? '已鎖定・請登入' : '進入 403 班網專區',
        icon: isClass403Locked ? (
          <Lock className="w-4 h-4 shrink-0" />
        ) : (
          <GraduationCap className="w-4 h-4 shrink-0" />
        ),
        onClick: () => onOpenClass403Stage('agenda'),
      };
    }
    return null;
  }, [
    safeActiveChannel,
    resolvedSpotlightItems.length,
    onOpenPresentationMode,
    channelLabelOverrides,
    isPersonalSite,
    onOpenDomainCommunity,
    canEditJournal,
    onOpenEditor,
    onOpenClassBoard,
    onOpenResourcesHub,
    onOpenAssessmentBank,
    onOpenInteractiveTopicsHub,
    isClass403Locked,
    onOpenClass403Stage,
  ]);

  const spotlightCount = resolvedSpotlightItems.length;
  const spotlightTrackItems = useMemo(() => {
    if (spotlightCount <= 1) return resolvedSpotlightItems;
    return [
      ...resolvedSpotlightItems,
      ...resolvedSpotlightItems.slice(0, Math.min(2, spotlightCount)),
    ];
  }, [resolvedSpotlightItems, spotlightCount]);

  // Clamp spotlight index if featured items shrink
  useEffect(() => {
    if (spotlightSlideIndex > spotlightCount) {
      setSpotlightSlide({index: 0, instant: true});
    }
  }, [spotlightCount, spotlightSlideIndex]);

  // Double-RAF re-enable transition after instant loop wrap reset
  useEffect(() => {
    if (!isSpotlightSnapReset) return;
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setSpotlightSlide((prev) =>
          prev.instant ? {...prev, instant: false} : prev,
        );
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [isSpotlightSnapReset]);

  const snapSpotlightToStart = useCallback(() => {
    setSpotlightSlide({index: 0, instant: true});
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
    setSpotlightSlide((prev) =>
      prev.index >= spotlightCount
        ? {index: 0, instant: true}
        : {index: prev.index + 1, instant: false},
    );
  }, [spotlightCount]);

  const stepSpotlightLeft = useCallback(() => {
    if (spotlightCount <= 1) return;
    setSpotlightSlide((prev) => {
      const normalized = prev.index % spotlightCount;
      return {
        index: normalized === 0 ? spotlightCount - 1 : normalized - 1,
        instant: false,
      };
    });
  }, [spotlightCount]);

  // Auto-advance every 5 seconds continuously in an infinite loop
  useEffect(() => {
    if (
      safeActiveChannel !== 'all' ||
      spotlightCount <= 1 ||
      isSpotlightPaused ||
      isSpotlightHovering ||
      isSpotlightDragging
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
    isSpotlightDragging,
    spotlightTimerNonce,
    advanceSpotlightRight,
  ]);

  useEffect(() => {
    if (safeActiveChannel !== 'all') {
      setIsSpotlightHovering(false);
      setIsSpotlightDragging(false);
      setSpotlightDragOffsetPx(0);
      spotlightSwipeRef.current = null;
    }
  }, [safeActiveChannel]);

  useEffect(() => {
    return () => {
      if (spotlightSuppressTimerRef.current !== null) {
        window.clearTimeout(spotlightSuppressTimerRef.current);
      }
    };
  }, []);

  const suppressSpotlightClickBriefly = useCallback(() => {
    spotlightSuppressClickRef.current = true;
    if (spotlightSuppressTimerRef.current !== null) {
      window.clearTimeout(spotlightSuppressTimerRef.current);
    }
    spotlightSuppressTimerRef.current = window.setTimeout(() => {
      spotlightSuppressClickRef.current = false;
      spotlightSuppressTimerRef.current = null;
    }, 280);
  }, []);

  const beginSpotlightSwipe = useCallback(
    (
      clientX: number,
      clientY: number,
      source: 'touch' | 'mouse',
      pointerId: number | null = null,
    ) => {
      if (spotlightCount <= 1) return;
      if (spotlightSuppressTimerRef.current !== null) {
        window.clearTimeout(spotlightSuppressTimerRef.current);
        spotlightSuppressTimerRef.current = null;
      }
      spotlightSuppressClickRef.current = false;
      spotlightSwipeRef.current = {
        startX: clientX,
        startY: clientY,
        startTime: Date.now(),
        lockedAxis: null,
        pointerId,
        source,
      };
    },
    [spotlightCount],
  );

  const moveSpotlightSwipe = useCallback(
    (clientX: number, clientY: number) => {
      const swipe = spotlightSwipeRef.current;
      if (!swipe || spotlightCount <= 1) return;

      const dx = clientX - swipe.startX;
      const dy = clientY - swipe.startY;

      if (!swipe.lockedAxis) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.05) {
          swipe.lockedAxis = 'x';
          setIsSpotlightDragging(true);
          spotlightSuppressClickRef.current = true;
        } else {
          swipe.lockedAxis = 'y';
          return;
        }
      }

      if (swipe.lockedAxis === 'x') {
        const isDampedRightAtStart =
          spotlightSlideIndex % spotlightCount === 0 && dx > 0;
        const clampedDx = isDampedRightAtStart ? dx * 0.45 : dx;
        setSpotlightDragOffsetPx(clampedDx);
      }
    },
    [spotlightCount, spotlightSlideIndex],
  );

  const endSpotlightSwipe = useCallback(
    (clientX: number) => {
      const swipe = spotlightSwipeRef.current;
      spotlightSwipeRef.current = null;
      if (!swipe) return;

      const dx = clientX - swipe.startX;
      const elapsed = Math.max(1, Date.now() - swipe.startTime);
      const velocity = Math.abs(dx) / elapsed;

      setIsSpotlightDragging(false);
      setSpotlightDragOffsetPx(0);

      if (swipe.lockedAxis === 'x') {
        suppressSpotlightClickBriefly();
        if (Math.abs(dx) >= 36 || (Math.abs(dx) >= 16 && velocity >= 0.25)) {
          setSpotlightTimerNonce((n) => n + 1);
          if (dx < 0) {
            advanceSpotlightRight();
          } else {
            stepSpotlightLeft();
          }
        }
      }
    },
    [advanceSpotlightRight, stepSpotlightLeft, suppressSpotlightClickBriefly],
  );

  const cancelSpotlightSwipe = useCallback(() => {
    spotlightSwipeRef.current = null;
    setIsSpotlightDragging(false);
    setSpotlightDragOffsetPx(0);
  }, []);

  useEffect(() => {
    const el = spotlightViewportRef.current;
    if (!el || safeActiveChannel !== 'all' || spotlightCount <= 1) return;

    const handleNativeTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const swipe = spotlightSwipeRef.current;
      if (!swipe || swipe.source !== 'touch') return;
      const t = e.touches[0];
      const dx = t.clientX - swipe.startX;
      const dy = t.clientY - swipe.startY;
      if (
        swipe.lockedAxis === 'x' ||
        (!swipe.lockedAxis &&
          (Math.abs(dx) >= 6 || Math.abs(dy) >= 6) &&
          Math.abs(dx) > Math.abs(dy) * 1.05)
      ) {
        if (e.cancelable) {
          e.preventDefault();
        }
      }
    };

    el.addEventListener('touchmove', handleNativeTouchMove, {passive: false});
    return () => {
      el.removeEventListener('touchmove', handleNativeTouchMove);
    };
  }, [safeActiveChannel, spotlightCount]);

  // Ensure mouse drag never stays stuck if pointer is released outside the carousel
  useEffect(() => {
    if (!isSpotlightDragging) return;
    const handleWindowPointerUp = (e: PointerEvent) => {
      if (spotlightSwipeRef.current?.source === 'mouse') {
        endSpotlightSwipe(e.clientX);
      }
    };
    const handleWindowCancel = () => {
      if (spotlightSwipeRef.current?.source === 'mouse') {
        cancelSpotlightSwipe();
      }
    };
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowCancel);
    window.addEventListener('blur', handleWindowCancel);
    return () => {
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowCancel);
      window.removeEventListener('blur', handleWindowCancel);
    };
  }, [isSpotlightDragging, endSpotlightSwipe, cancelSpotlightSwipe]);

  const renderResourceCard = (rawRes: TeachingResource, spotlightMode = false) => {
    const res = enrichTeachingResourceMetadata(rawRes);
    const isEbook = isResourceEbookReadable(res);
    const readLabel = formatResourceReadTimeLabel(res);
    return (
      <article
        key={res.id}
        onClick={() => onOpenResourcesHub(res)}
        style={{
          borderRadius: 'var(--site-card-radius)',
          boxShadow: 'var(--site-card-shadow)',
        }}
        className={`group h-full cursor-pointer bg-[var(--site-surface)] overflow-hidden flex flex-col justify-between transition-all duration-200 ease-out hover:-translate-y-1 active:scale-[0.99] ${
          spotlightMode
            ? 'border-2 border-[var(--site-primary-border)] hover:border-[var(--site-primary)]'
            : 'border-2 border-[var(--site-card-border)] hover:border-[var(--site-primary)]'
        }`}
      >
        <div>
          <div
            style={{height: 'var(--site-card-accent-h, 6px)'}}
            className={`w-full transition-all duration-200 ${
              spotlightMode
                ? 'bg-gradient-to-r from-[var(--site-primary)] via-[#7E9FD9] to-[#D4A373]'
                : 'bg-[var(--site-primary)]'
            }`}
          />
          <CoverImageFrame
            src={resolveResourceCoverSrc(res)}
            alt={res.title}
            variant="card"
            hoverZoom
            fallbackCover={{
              title: res.title,
              kicker: `${formatResourceGradeBand(res.gradeBand)} · ${res.resourceType}`,
              subtitle: res.summary,
              footerLeft: res.author,
              footerRight: res.publishedAt,
              theme: resolveResourceCoverTheme(res),
            }}
          />
          <div className="p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pb-2 border-b border-[var(--site-divider)] text-[13px] sm:text-xs min-w-0">
              <span className="font-bold text-[var(--site-primary-text)] truncate min-w-0">
                {spotlightMode
                  ? `教學資源 · ${res.resourceType}`
                  : res.resourceType}
              </span>
              <div className="flex flex-wrap items-center gap-1.5 text-[var(--site-ink-muted)] font-mono-tabular whitespace-nowrap shrink-0">
                {(spotlightMode || res.isPinned) && (
                  <>
                    <span className="font-sans font-semibold text-[var(--site-primary-text)]">
                      {spotlightMode ? '精選公開' : '置頂精選'}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{formatResourceGradeBand(res.gradeBand)}</span>
                {readLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans">{readLabel}</span>
                  </>
                )}
              </div>
            </div>

            <h3
              className={`font-editorial font-bold text-[var(--site-ink)] leading-[1.35] line-clamp-2 ${
                spotlightMode ? 'text-[22px] sm:text-xl' : 'text-[22px] sm:text-[19px]'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenResourcesHub(res);
                }}
                className="text-left group-hover:text-[var(--site-primary-text)] transition-colors focus-visible:outline-none focus-visible:underline"
              >
                {res.title}
              </button>
            </h3>

            <p className="text-[16px] sm:text-sm text-[var(--site-ink-secondary)] leading-[1.65] line-clamp-3 whitespace-pre-line">
              {cleanMarkdownPlainText(res.summary) ||
                '點擊開啟完整教材說明與互動電子書閱覽。'}
            </p>

            {res.topicTags && (
              <div className="text-[13px] sm:text-xs text-[var(--site-ink-muted)] truncate pt-0.5">
                {res.topicTags}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 pb-5 pt-3.5 border-t border-[var(--site-border)] flex items-center justify-between gap-3 text-[13px] sm:text-xs">
          <span className="text-[var(--site-ink-muted)] truncate">
            <span className="font-medium text-[var(--site-ink-secondary)]">{res.author}</span>
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
            <span className="font-mono-tabular">{res.publishedAt}</span>
          </span>
          <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-0">
            {isTeacherAdmin && onEditResource && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditResource(res);
                }}
                title="修改此筆教學資源"
                aria-label={`修改 ${res.title}`}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[var(--site-primary-text)] bg-[var(--site-primary-soft)] border border-[var(--site-primary-border)] hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] hover:border-[var(--site-primary)] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5 shrink-0" />
                <span>修改</span>
              </button>
            )}
            {(() => {
              const savedResourceDeck = savedDecksBySlug?.[`resource-${res.id}`];
              const hasPublicResourceDeck = Boolean(savedResourceDeck?.isPublic);
              return (
                <>
                  {hasPublicResourceDeck && onOpenArticleStaticPresentation && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenArticleStaticPresentation(
                          buildResourceDeckPost(res),
                        );
                      }}
                      title="本場講座簡報已開放前台演講（免登入即可單獨投影）"
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold text-white bg-[#3E6B5C] border border-[#3E6B5C] hover:bg-[#2F574A] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
                    >
                      <Presentation className="w-3.5 h-3.5 shrink-0" />
                      <span>簡報演講</span>
                    </button>
                  )}
                  {isTeacherAdmin &&
                    res.resourceType === '專題講座' &&
                    res.isPublic &&
                    onOpenDeckForResource && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenDeckForResource(res);
                        }}
                        title="利用 AI 整理此場專題講座重點生成投影簡報"
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] border border-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Presentation className="w-3.5 h-3.5 shrink-0" />
                        <span>AI 簡報</span>
                      </button>
                    )}
                </>
              );
            })()}
            <span
              className={`font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all ${
                spotlightMode
                  ? 'px-3 py-1.5 sm:py-1 rounded-lg bg-[var(--site-primary-soft)] text-[var(--site-primary-text)] border border-[var(--site-primary-border)] group-hover:bg-[var(--site-primary)] group-hover:text-[var(--site-primary-contrast)] group-hover:border-[var(--site-primary)]'
                  : 'text-[var(--site-primary-text)]'
              }`}
            >
              <span>{isEbook ? '閱讀電子書' : '開啟精選資源'}</span>
              <ArrowUpRight className="w-4 h-4 sm:w-3.5 sm:h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </div>
        </div>
      </article>
    );
  };

  const renderInteractiveTopicCard = (
    topic: InteractiveTopic,
    spotlightMode = false,
  ) => {
    const isLocked = checkInteractiveTopicLocked
      ? checkInteractiveTopicLocked(topic)
      : topic.builtInKind === 'ximen-scratch' &&
        !topic.isFeatured &&
        isXimenLocked;
    const topicCategories = parseInteractiveTopicList(topic.category);
    const displayCategory = topicCategories.join(' · ') || '跨領域 STEAM';
    const topicTags = parseInteractiveTopicList(topic.tags);
    const handleOpen = () => {
      if (onOpenInteractiveTopic) {
        onOpenInteractiveTopic(topic);
      } else if (topic.builtInKind === 'ximen-scratch') {
        onOpenXimenStage('map');
      } else {
        onOpenInteractiveTopicsHub?.(topic);
      }
    };

    return (
      <article
        key={topic.id}
        onClick={handleOpen}
        style={{
          borderRadius: 'var(--site-card-radius)',
          boxShadow: 'var(--site-card-shadow)',
        }}
        className={`group h-full cursor-pointer bg-[var(--site-surface)] overflow-hidden flex flex-col justify-between transition-all duration-200 ease-out hover:-translate-y-1 active:scale-[0.99] ${
          spotlightMode
            ? 'border-2 border-[var(--site-primary-border)] hover:border-[var(--site-primary)]'
            : 'border-2 border-[var(--site-card-border)] hover:border-[var(--site-primary)]'
        }`}
      >
        <div>
          <div
            style={{height: 'var(--site-card-accent-h, 6px)'}}
            className={`w-full transition-all duration-200 ${
              spotlightMode
                ? 'bg-gradient-to-r from-[var(--site-primary)] via-[#7E9FD9] to-[#D4A373]'
                : 'bg-[var(--site-primary)]'
            }`}
          />
          <CoverImageFrame
            src={topic.coverImageUrl}
            alt={topic.title}
            variant="card"
            hoverZoom
            fallbackCover={{
              title: topic.title,
              kicker: `${formatResourceGradeBand(topic.gradeBand)} · ${displayCategory}`,
              subtitle: topic.summary,
              footerLeft: topic.author,
              footerRight: topic.publishedAt,
              theme: resolveResourceCoverTheme({
                id: topic.id,
                resourceType: topicCategories[0] || topic.category,
                title: topic.title,
              }),
            }}
          />
          <div className="p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--site-divider)] text-[13px] sm:text-xs">
              <span className="font-bold text-[var(--site-primary-text)] truncate">
                {spotlightMode
                  ? `互動專題 · ${displayCategory}`
                  : displayCategory}
              </span>
              <span className="font-mono-tabular text-[var(--site-ink-muted)] whitespace-nowrap shrink-0 inline-flex items-center gap-1">
                {isLocked && <Lock className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-amber-600" />}
                <span>
                  {isLocked
                    ? '已鎖定'
                    : spotlightMode
                      ? `${formatResourceGradeBand(topic.gradeBand)} · 精選公開`
                      : topic.isFeatured
                        ? `${formatResourceGradeBand(topic.gradeBand)} · 精選公開`
                        : formatResourceGradeBand(topic.gradeBand)}
                </span>
              </span>
            </div>

            <div className="text-[13px] sm:text-xs text-[var(--site-ink-muted)] truncate">
              {topic.kicker}
            </div>

            <h3
              className={`font-editorial font-bold text-[var(--site-ink)] leading-[1.35] line-clamp-2 ${
                spotlightMode ? 'text-[22px] sm:text-xl' : 'text-[22px] sm:text-[19px]'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpen();
                }}
                className="text-left group-hover:text-[var(--site-primary-text)] transition-colors focus-visible:outline-none focus-visible:underline"
              >
                {topic.title}
              </button>
            </h3>

            <p className="text-[16px] sm:text-sm text-[var(--site-ink-secondary)] leading-[1.65] line-clamp-3">
              {topic.summary || '點擊立即進入互動專題網頁與操作指引。'}
            </p>

            {topicTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {topicTags.slice(0, 4).map((tag) => (
                  <span
                    key={tag}
                    className="px-1.5 py-0.5 text-[11px] font-medium bg-[var(--site-surface-alt)] border border-[var(--site-border)] rounded text-[var(--site-ink-secondary)]"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 pb-5 pt-3.5 border-t border-[var(--site-border)] flex items-center justify-between gap-3 text-[13px] sm:text-xs">
          <span className="text-[var(--site-ink-muted)] truncate">
            <span className="font-medium text-[var(--site-ink-secondary)]">{topic.author}</span>
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
            <span className="font-mono-tabular">{topic.publishedAt}</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {isTeacherAdmin && onEditInteractiveTopic && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditInteractiveTopic(topic);
                }}
                title="修改此筆互動專題"
                aria-label={`修改 ${topic.title}`}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[var(--site-primary-text)] bg-[var(--site-primary-soft)] border border-[var(--site-primary-border)] hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] hover:border-[var(--site-primary)] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5 shrink-0" />
                <span>修改</span>
              </button>
            )}
            <span
              className={`font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all ${
                spotlightMode
                  ? 'px-3 py-1.5 sm:py-1 rounded-lg bg-[var(--site-primary-soft)] text-[var(--site-primary-text)] border border-[var(--site-primary-border)] group-hover:bg-[var(--site-primary)] group-hover:text-[var(--site-primary-contrast)] group-hover:border-[var(--site-primary)]'
                  : 'text-[var(--site-primary-text)]'
              }`}
            >
              {isLocked && <Lock className="w-3.5 h-3.5 sm:w-3 sm:h-3" />}
              <span>
                {isLocked
                  ? '請登入觀看'
                  : topic.actionLabel || '開啟互動專題'}
              </span>
              <ArrowUpRight className="w-4 h-4 sm:w-3.5 sm:h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </div>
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
      style={{
        borderRadius: 'var(--site-card-radius)',
        boxShadow: 'var(--site-card-shadow)',
      }}
      className="group h-full cursor-pointer bg-[var(--site-surface)] border-2 border-[var(--site-card-border)] overflow-hidden flex flex-col justify-between transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-[var(--site-primary)] active:scale-[0.99]"
    >
      <div>
        <div
          style={{height: 'var(--site-card-accent-h, 6px)'}}
          className="w-full bg-[var(--site-primary)] transition-all duration-200"
        />
        {item.coverImageUrl && (
          <CoverImageFrame
            src={item.coverImageUrl}
            alt={item.title}
            variant="card"
            hoverZoom
          />
        )}
        <div className="p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--site-divider)] text-xs">
            <span className="font-mono-tabular font-bold text-[var(--site-primary-text)] truncate">
              {item.indexLabel}
            </span>
            <span className="text-[var(--site-ink-muted)] whitespace-nowrap shrink-0 inline-flex items-center gap-1">
              {isLocked && <Lock className="w-3 h-3 text-amber-600" />}
              <span>
                {isLocked ? '已鎖定' : metaRightText || systemLabel}
              </span>
            </span>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--site-surface-alt)] border border-[var(--site-border)] flex items-center justify-center shrink-0 mt-0.5">
              {renderInteractiveIcon(item.iconKey)}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs text-[var(--site-ink-muted)] truncate">{item.kicker}</div>
              <h3 className="font-editorial text-[18px] font-bold text-[var(--site-ink)] leading-[1.35]">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen();
                  }}
                  className="text-left group-hover:text-[var(--site-primary-text)] transition-colors focus-visible:outline-none focus-visible:underline"
                >
                  {item.title}
                </button>
              </h3>
            </div>
          </div>

          <p className="text-sm text-[var(--site-ink-secondary)] leading-[1.65] line-clamp-3">
            {summaryOverride || item.summary}
          </p>
        </div>
      </div>

      <div className="px-5 pb-5 pt-3 border-t border-[var(--site-border)] flex items-center justify-between gap-3 text-xs">
        <span className="text-[var(--site-ink-muted)] truncate">
          {footerLeftText || systemLabel}
        </span>
        <span className="font-semibold text-[var(--site-primary-text)] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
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
      style={{
        borderRadius: 'var(--site-card-radius)',
        boxShadow: 'var(--site-card-shadow)',
      }}
      className={`group h-full cursor-pointer bg-[var(--site-surface)] overflow-hidden flex flex-col justify-between transition-all duration-200 ease-out hover:-translate-y-1 active:scale-[0.99] ${
        spotlightMode
          ? 'border-2 border-[var(--site-primary-border)] hover:border-[var(--site-primary)]'
          : 'border-2 border-[var(--site-card-border)] hover:border-[var(--site-primary)]'
      }`}
    >
      <div>
        <div
          style={{height: 'var(--site-card-accent-h, 6px)'}}
          className={`w-full transition-all duration-200 ${
            spotlightMode
              ? 'bg-gradient-to-r from-[var(--site-primary)] via-[#7E9FD9] to-[#D4A373]'
              : 'bg-[var(--site-primary)]'
          }`}
        />
        <CoverImageFrame
          src={q.imageUrl || getAssessmentGradeCover(q.grade)}
          alt={`${q.grade}${q.unitTitle ? ` ${q.unitTitle}` : ''} 檢測題庫封面`}
          variant="card"
          hoverZoom
          fallbackCover={{
            title: q.unitTitle || `${q.grade}數學素養評量`,
            kicker: `${q.grade} · ${isLiteracyQuestion(q) ? '素養題' : q.domainTopic}`,
            theme: resolveResourceCoverTheme({
              id: q.id,
              resourceType: q.domainTopic,
              title: q.unitTitle || q.stem,
            }),
          }}
        />
        <div className="p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--site-divider)] text-xs">
            <span className="font-bold text-[var(--site-primary-text)] truncate">
              {spotlightMode
                ? `檢測題庫 · ${q.grade}${isLiteracyQuestion(q) ? ' · 素養題' : ''}`
                : `${q.grade} · ${isLiteracyQuestion(q) ? '素養題' : q.domainTopic}`}
            </span>
            <span className="font-mono-tabular text-[var(--site-ink-muted)] whitespace-nowrap shrink-0">
              {spotlightMode
                ? `${q.cognitiveLevel} · 精選公開`
                : `#${idx + 1} · ${q.cognitiveLevel}`}
            </span>
          </div>
          <div className="text-xs font-medium text-[var(--site-ink-muted)]">
            {q.unitTitle || '數學素養評量'} ·{' '}
            {q.questionType === 'single-choice' ? '單選題' : '建構反應題'}
          </div>
          <h3
            className={`font-editorial font-bold text-[var(--site-ink)] leading-[1.45] line-clamp-4 ${
              spotlightMode ? 'text-lg' : 'text-[17px]'
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAssessmentBank(q.grade, q.id);
              }}
              className="text-left group-hover:text-[var(--site-primary-text)] transition-colors focus-visible:outline-none focus-visible:underline"
            >
              {q.stem}
            </button>
          </h3>
        </div>
      </div>
      <div className="px-5 pb-5 pt-3.5 border-t border-[var(--site-border)] flex items-center justify-between text-xs">
        <span className="text-[var(--site-ink-muted)]">難度：{q.difficulty}</span>
        <span
          className={`font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all ${
            spotlightMode
              ? 'px-3 py-1 rounded-lg bg-[var(--site-primary-soft)] text-[var(--site-primary-text)] border border-[var(--site-primary-border)] group-hover:bg-[var(--site-primary)] group-hover:text-[var(--site-primary-contrast)] group-hover:border-[var(--site-primary)]'
              : 'text-[var(--site-primary-text)]'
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
      style={{
        borderRadius: 'var(--site-card-radius)',
        boxShadow: 'var(--site-card-shadow)',
      }}
      className="group h-full cursor-pointer bg-[var(--site-surface)] border-2 border-[var(--site-primary-border)] overflow-hidden flex flex-col justify-between transition-all duration-200 ease-out hover:-translate-y-1 hover:border-[var(--site-primary)] active:scale-[0.99]"
    >
      <div>
        <div
          style={{height: 'var(--site-card-accent-h, 4px)'}}
          className="w-full bg-gradient-to-r from-[var(--site-primary)] via-[#7E9FD9] to-[#D4A373]"
        />
        <CoverImageFrame
          src=""
          alt={cb.title}
          variant="card"
          hoverZoom
          fallbackCover={{
            title: cb.title,
            kicker: `${channelLabelOverrides?.classboard || '班網'} · ${cb.category}`,
            subtitle: cb.summary,
            footerLeft: cb.date,
            theme: resolveResourceCoverTheme({
              id: cb.id,
              resourceType: cb.category,
              title: cb.title,
            }),
          }}
        />
        <div className="p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--site-divider)] text-xs">
            <span className="font-bold text-[var(--site-primary-text)] truncate">
              {channelLabelOverrides?.classboard || '班網'} · {cb.category}
            </span>
            <span className="font-mono-tabular text-[var(--site-ink-muted)] whitespace-nowrap shrink-0">
              {cb.date} · 精選公開
            </span>
          </div>
          <h3 className="font-editorial text-xl font-bold text-[var(--site-ink)] leading-[1.35] line-clamp-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenClassBoard?.(cb.category);
              }}
              className="text-left group-hover:text-[var(--site-primary-text)] transition-colors focus-visible:outline-none focus-visible:underline"
            >
              {cb.title}
            </button>
          </h3>
          <p className="text-sm text-[var(--site-ink-secondary)] leading-[1.65] line-clamp-4">
            {cb.summary || cb.content || '點擊進入班級網頁檢視完整公告與附件內容。'}
          </p>
        </div>
      </div>
      <div className="px-5 pb-5 pt-3.5 border-t border-[var(--site-border)] flex items-center justify-between text-xs">
        <span className="text-[var(--site-ink-muted)]">
          {cb.fileLabel ? `附件：${cb.fileLabel}` : '班級公開資訊'}
        </span>
        <span className="px-3 py-1 rounded-lg bg-[var(--site-primary-soft)] text-[var(--site-primary-text)] border border-[var(--site-primary-border)] group-hover:bg-[var(--site-primary)] group-hover:text-[var(--site-primary-contrast)] group-hover:border-[var(--site-primary)] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all">
          <span>前往查看</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </article>
  );

  const renderSpotlightEntryCard = (entry: SpotlightEntry, idx: number) => {
    if (entry.kind === 'post') {
      const savedDeck = savedDecksBySlug?.[entry.post.slug];
      const hasPublicStaticDeck = Boolean(savedDeck?.isPublic);
      const hasStaticDeck = Boolean(
        hasPublicStaticDeck ||
          ((isTeacherAdmin || canEditJournal) &&
            (savedDeck || findPresetDeckForPost(entry.post))),
      );
      return (
        <ArticleCard
          post={entry.post}
          onSelect={onSelectPost}
          onOpenEbook={onOpenPostEbook}
          hasStaticDeck={hasStaticDeck}
          hasPublicStaticDeck={hasPublicStaticDeck}
          onOpenPresentation={onOpenArticleStaticPresentation}
          canEdit={canEditJournal}
          onEdit={onEditPost}
          isLocked={false}
          spotlightMode
          isDarkTemplate={isDarkTemplate}
        />
      );
    }
    if (entry.kind === 'resource') {
      return renderResourceCard(entry.resource, true);
    }
    if (entry.kind === 'assessment') {
      return renderAssessmentQuestionCard(entry.question, idx, true);
    }
    if (entry.kind === 'interactive') {
      return renderInteractiveTopicCard(entry.topic, true);
    }
    return renderSpotlightClassBoardCard(entry.item);
  };

  const getSpotlightTitle = (entry: SpotlightEntry): string => {
    if (entry.kind === 'post') return entry.post.title;
    if (entry.kind === 'resource') return entry.resource.title;
    if (entry.kind === 'assessment') return entry.question.stem;
    if (entry.kind === 'interactive') return entry.topic.title;
    return entry.item.title;
  };

  return (
    <section
      id="portal-showcase"
      aria-label="知識頻道分類瀏覽"
      className="relative flex-1 min-h-0 flex flex-col w-full overflow-hidden"
    >
      {/* Mobile & Tablet Single-Row Major Channel Bar */}
      <div
        style={{backgroundColor: 'var(--site-bg-translucent)'}}
        className="lg:hidden shrink-0 z-20 w-full backdrop-blur-md border-b border-[var(--site-border)] transition-colors duration-200"
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-0.5">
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
                    if (
                      e.key === 'ArrowRight' &&
                      idx < effectiveChannelTabs.length - 1
                    ) {
                      e.preventDefault();
                      selectChannelAndScrollTop(
                        effectiveChannelTabs[idx + 1].id,
                      );
                    } else if (e.key === 'ArrowLeft' && idx > 0) {
                      e.preventDefault();
                      selectChannelAndScrollTop(
                        effectiveChannelTabs[idx - 1].id,
                      );
                    }
                  }}
                  className={`relative min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm transition-colors duration-150 whitespace-nowrap shrink-0 inline-flex items-center gap-1 active:scale-[0.98] ${
                    isActive
                      ? 'text-[var(--site-primary-text)] font-bold'
                      : 'text-[var(--site-ink-muted)] hover:text-[var(--site-ink)] font-medium'
                  }`}
                >
                  {tab.id === 'journal' &&
                    !isPersonalSite &&
                    isDomainCommunityLocked && (
                      <Lock
                        className={`w-3 h-3 shrink-0 ${
                          isActive
                            ? 'text-[var(--site-primary-text)]'
                            : 'text-amber-600'
                        }`}
                      />
                    )}
                  {tab.id === 'class403' && isClass403Locked && (
                    <Lock
                      className={`w-3 h-3 shrink-0 ${
                        isActive ? 'text-[var(--site-primary-text)]' : 'text-amber-600'
                      }`}
                    />
                  )}
                  <span>{tab.label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-[var(--site-primary-text)]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Vertical Scroll Stage (Full-width scroller so scrollbar stays cleanly at viewport edge) */}
      <div
        ref={stageScrollRef}
        onScroll={updateFloatingCtaVisibility}
        className={`flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden overscroll-contain ${
          safeActiveChannel !== 'all'
            ? 'snap-y max-lg:snap-mandatory [@media(pointer:coarse)]:snap-mandatory lg:[@media(pointer:fine)]:snap-proximity scroll-pt-3 scroll-pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:scroll-pb-24'
            : ''
        }`}
      >
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-0 space-y-5 min-w-0">
        {activeDeckIdx === 0 && topHeroSlot && (
          <div className="snap-start space-y-4 sm:space-y-5">{topHeroSlot}</div>
        )}

        <div key={`channel-view-${safeActiveChannel}`} className={channelSlideAnim}>
        {/* 01: 全部精選 */}
        {safeActiveChannel === 'all' &&
          (resolvedSpotlightItems.length > 0 || publicOpenDecks.length > 0) && (
          <UnifiedSectionFrame
            id="sec-all"
            headerRef={sectionHeaderRef}
            sectionIndex={getSectionIndexNumber('all')}
            title="全部精選"
            headerAction={
              onOpenPresentationMode && resolvedSpotlightItems.length > 0 ? (
                <button
                  type="button"
                  onClick={onOpenPresentationMode}
                  className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Presentation className="w-3.5 h-3.5 shrink-0" />
                  <span>簡報模式</span>
                </button>
              ) : undefined
            }
          >
            {publicOpenDecks.length > 0 && onOpenArticleStaticPresentation && (
              <div
                style={{borderRadius: 'var(--site-card-radius)'}}
                className="mb-4 bg-[var(--site-surface)] border-2 border-[#3E6B5C]/35 p-4 sm:p-5 space-y-3 shadow-2xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-[#3E6B5C] text-white inline-flex items-center justify-center shrink-0">
                      <Presentation className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-bold text-[var(--site-ink)] truncate">
                        開放前台演講簡報
                      </h3>
                      <p className="text-xs text-[var(--site-ink-secondary)]">
                        管理者已開放前台免登入投影，點擊即可直接進入全螢幕演講簡報
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-[#EBF3EF] text-[#264A3E] border border-[#C6DDD2] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap">
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span>{publicOpenDecks.length} 份開放中</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {publicOpenDecks.map(({deck, targetPost}) => (
                    <div
                      key={deck.id}
                      onClick={() => onOpenArticleStaticPresentation(targetPost)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenArticleStaticPresentation(targetPost);
                        }
                      }}
                      className="group cursor-pointer rounded-xl bg-[var(--site-surface-alt)] border border-[var(--site-border)] hover:border-[#3E6B5C] p-3.5 flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular text-[#3E6B5C] font-semibold">
                          <span className="inline-flex items-center gap-1 truncate">
                            <Globe className="w-3 h-3 shrink-0" />
                            <span>免登入投影</span>
                          </span>
                          <span className="shrink-0">{deck.slides.length} 頁</span>
                        </div>
                        <div className="font-editorial text-base font-bold text-[var(--site-ink)] leading-snug line-clamp-2 group-hover:text-[#3E6B5C] transition-colors">
                          {deck.deckTitle || deck.postTitle || targetPost.title}
                        </div>
                        {deck.postTitle &&
                          deck.deckTitle &&
                          deck.postTitle !== deck.deckTitle && (
                            <div className="text-xs text-[var(--site-ink-muted)] truncate">
                              文章：{deck.postTitle}
                            </div>
                          )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--site-divider)]">
                        <span className="text-[11px] text-[var(--site-ink-muted)] truncate">
                          {deck.audienceStyle === 'co-prep' ? '社群共備版本' : '現場演講版本'}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#3E6B5C] text-white group-hover:bg-[#2F574A] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors">
                          <Presentation className="w-3.5 h-3.5 shrink-0" />
                          <span>開啟簡報演講</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {resolvedSpotlightItems.length === 0 ? null : resolvedSpotlightItems.length === 1 ? (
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
                <div
                  ref={spotlightViewportRef}
                  onTouchStart={(e) => {
                    if (e.touches.length !== 1) {
                      cancelSpotlightSwipe();
                      return;
                    }
                    const t = e.touches[0];
                    beginSpotlightSwipe(t.clientX, t.clientY, 'touch');
                  }}
                  onTouchMove={(e) => {
                    if (e.touches.length !== 1) return;
                    const t = e.touches[0];
                    moveSpotlightSwipe(t.clientX, t.clientY);
                  }}
                  onTouchEnd={(e) => {
                    const t = e.changedTouches[0];
                    if (t) {
                      endSpotlightSwipe(t.clientX);
                    } else {
                      cancelSpotlightSwipe();
                    }
                  }}
                  onTouchCancel={cancelSpotlightSwipe}
                  onPointerDown={(e) => {
                    if (e.pointerType !== 'mouse' || e.button !== 0) return;
                    beginSpotlightSwipe(
                      e.clientX,
                      e.clientY,
                      'mouse',
                      e.pointerId,
                    );
                  }}
                  onPointerMove={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    if (spotlightSwipeRef.current?.source !== 'mouse') return;
                    moveSpotlightSwipe(e.clientX, e.clientY);
                  }}
                  onPointerUp={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    if (spotlightSwipeRef.current?.source !== 'mouse') return;
                    endSpotlightSwipe(e.clientX);
                  }}
                  onPointerCancel={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    cancelSpotlightSwipe();
                  }}
                  onDragStart={(e) => e.preventDefault()}
                  onClickCapture={(e) => {
                    if (spotlightSuppressClickRef.current) {
                      e.preventDefault();
                      e.stopPropagation();
                    }
                  }}
                  className="w-full overflow-hidden select-none touch-pan-y cursor-grab active:cursor-grabbing"
                >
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
                    style={{
                      transform: `translate3d(calc(-1 * ${spotlightSlideIndex} * var(--spotlight-step) + ${spotlightDragOffsetPx}px), 0, 0)`,
                    }}
                    className={`flex items-stretch [--spotlight-step:100%] md:[--spotlight-step:50%] motion-reduce:transition-none ${
                      isSpotlightSnapReset || isSpotlightDragging
                        ? 'transition-none'
                        : 'transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]'
                    }`}
                  >
                    {spotlightTrackItems.map((entry, idx) => (
                      <div
                        key={`spotlight-${entry.id}-slot-${idx}`}
                        className="w-full md:w-1/2 shrink-0 min-w-0 px-0.5 md:px-2 py-1.5"
                      >
                        {renderSpotlightEntryCard(entry, idx)}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Clean Carousel Indicator & Step Controls */}
                <div className="pt-2 border-t border-[var(--site-divider)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-tabular text-xs font-semibold text-[var(--site-ink-secondary)] whitespace-nowrap shrink-0">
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
                              setSpotlightSlide({index: idx, instant: false});
                              setSpotlightTimerNonce((n) => n + 1);
                            }}
                            className="py-2 px-0.5 focus-visible:outline-none group"
                          >
                            <span
                              className={`block h-1.5 rounded-full transition-all duration-300 ${
                                isActive
                                  ? 'w-7 bg-[var(--site-primary-text)]'
                                  : 'w-2 bg-[var(--site-border)] group-hover:bg-[var(--site-ink-muted)]'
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
                      className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-[var(--site-ink-secondary)] bg-[var(--site-surface)] border border-[var(--site-border)] rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary-text)] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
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
                      onClick={() => {
                        setSpotlightTimerNonce((n) => n + 1);
                        stepSpotlightLeft();
                      }}
                      aria-label="上一則精選"
                      className="min-h-[36px] min-w-[36px] p-1.5 text-[var(--site-ink-secondary)] bg-[var(--site-surface)] border border-[var(--site-border)] rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary-text)] inline-flex items-center justify-center transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSpotlightTimerNonce((n) => n + 1);
                        advanceSpotlightRight();
                      }}
                      aria-label="往右下一個精選"
                      className="min-h-[36px] min-w-[36px] p-1.5 text-[var(--site-ink-secondary)] bg-[var(--site-surface)] border border-[var(--site-border)] rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary-text)] inline-flex items-center justify-center transition-colors"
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
                  headerRef={sectionHeaderRef}
                  sectionIndex={getSectionIndexNumber('journal')}
                  title={journalTitle}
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
                  <div className="space-y-4">
                    {publicOpenDecks.length > 0 && onOpenArticleStaticPresentation && (
                      <div
                        style={{borderRadius: 'var(--site-card-radius)'}}
                        className="bg-[var(--site-surface)] border-2 border-[#3E6B5C]/35 p-4 sm:p-5 space-y-3 shadow-2xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-7 h-7 rounded-lg bg-[#3E6B5C] text-white inline-flex items-center justify-center shrink-0">
                              <Presentation className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <h3 className="text-sm sm:text-base font-bold text-[var(--site-ink)] truncate">
                                目前開放前台演講簡報
                              </h3>
                              <p className="text-xs text-[var(--site-ink-secondary)]">
                                雖然「{journalTitle}」全文限校內教師登入觀看，但以下簡報已開放免登入直接投影演講
                              </p>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-md bg-[#EBF3EF] text-[#264A3E] border border-[#C6DDD2] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap">
                            <Globe className="w-3.5 h-3.5 shrink-0" />
                            <span>{publicOpenDecks.length} 份開放中</span>
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {publicOpenDecks.map(({deck, targetPost}) => (
                            <div
                              key={deck.id}
                              onClick={() =>
                                onOpenArticleStaticPresentation(targetPost)
                              }
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onOpenArticleStaticPresentation(targetPost);
                                }
                              }}
                              className="group cursor-pointer rounded-xl bg-[var(--site-surface-alt)] border border-[var(--site-border)] hover:border-[#3E6B5C] p-3.5 flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5"
                            >
                              <div className="space-y-1.5 min-w-0">
                                <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular text-[#3E6B5C] font-semibold">
                                  <span className="inline-flex items-center gap-1 truncate">
                                    <Globe className="w-3 h-3 shrink-0" />
                                    <span>免登入投影</span>
                                  </span>
                                  <span className="shrink-0">
                                    {deck.slides.length} 頁
                                  </span>
                                </div>
                                <div className="font-editorial text-base font-bold text-[var(--site-ink)] leading-snug line-clamp-2 group-hover:text-[#3E6B5C] transition-colors">
                                  {deck.deckTitle || deck.postTitle || targetPost.title}
                                </div>
                              </div>
                              <div className="flex items-center justify-end pt-2 border-t border-[var(--site-divider)]">
                                <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#3E6B5C] text-white group-hover:bg-[#2F574A] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors">
                                  <Presentation className="w-3.5 h-3.5 shrink-0" />
                                  <span>開啟簡報演講</span>
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div
                      style={{borderRadius: 'var(--site-card-radius)'}}
                      className="bg-[var(--site-surface-alt)] border border-[var(--site-border)] px-5 py-8 text-center space-y-4"
                    >
                      <div className="w-12 h-12 rounded-xl bg-[var(--site-surface)] border border-amber-400/50 flex items-center justify-center mx-auto text-amber-600 shadow-2xs">
                        <Lock className="w-5 h-5" />
                      </div>
                      <div className="space-y-1.5 max-w-xl mx-auto">
                        <h3 className="font-editorial text-lg sm:text-xl font-bold text-[var(--site-ink)]">
                          西門國小「{journalTitle}」僅限校內教師登入瀏覽
                        </h3>
                        <p className="text-xs sm:text-sm text-[var(--site-ink-secondary)] leading-relaxed">
                          本專區收錄數學社群共備議程、公開觀議課教案紀錄與會議資料。請使用西門國小教師 Google 帳號（
                          <span className="font-mono-tabular font-semibold text-[var(--site-ink)]">
                            @hmes.tp.edu.tw
                          </span>
                          ）登入或切換帳號後解鎖觀看。
                        </p>
                        {currentUserEmail && (
                          <p className="text-xs text-[var(--site-ink-secondary)] bg-[var(--site-surface)] border border-[var(--site-border)] rounded-lg px-3 py-2 inline-block">
                            目前登入帳號（
                            <span className="font-mono-tabular font-semibold text-[var(--site-ink)]">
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
                            className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-[var(--site-ink)] bg-[var(--site-surface)] border border-[var(--site-border)] hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary-text)] rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <BookOpen className="w-4 h-4 shrink-0" />
                            <span>開啟{journalTitle}專區</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </UnifiedSectionFrame>
              );
            }

            return (
              <UnifiedSectionFrame
                id="sec-journal"
                headerRef={sectionHeaderRef}
                sectionIndex={getSectionIndexNumber('journal')}
                title={journalTitle}
                headerAction={
                  !isPersonalSite && onOpenDomainCommunity ? (
                    <button
                      type="button"
                      onClick={onOpenDomainCommunity}
                      className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span>進入專區</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  ) : canEditJournal ? (
                    <button
                      type="button"
                      onClick={onOpenEditor}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-text)] bg-[var(--site-surface)] border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>新增文章</span>
                    </button>
                  ) : undefined
                }
              >
                {showcaseJournalPosts.length === 0 ? (
                  <div
                    style={{borderRadius: 'var(--site-panel-radius)'}}
                    className="bg-[var(--site-surface)] border border-[var(--site-border)] p-8 text-center space-y-3"
                  >
                    <BookOpen className="w-8 h-8 text-[var(--site-primary-text)] mx-auto" />
                    <h3 className="font-editorial text-lg font-medium text-[var(--site-ink)]">
                      此資料庫目前尚未建立文章
                    </h3>
                    <p className="text-sm text-[var(--site-ink-secondary)] max-w-md mx-auto">
                      試算表結構已就緒，現在可以立即新增文章。
                    </p>
                    {canEditJournal && (
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={onOpenEditor}
                          className="px-4 py-2 text-xs font-medium text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] transition-colors"
                        >
                          立即新增文章
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <VerticalCardStream
                    items={showcaseJournalPosts}
                    getKey={(post, idx) => `${post.slug}-${post.rowIndex ?? idx}`}
                    ariaLabel={`${journalTitle}滑動卡片列表`}
                    renderCard={(post) => {
                      const isPostLocked = checkPostLocked(post);
                      const savedDeck = savedDecksBySlug?.[post.slug];
                      const hasPublicStaticDeck = Boolean(savedDeck?.isPublic);
                      const hasStaticDeck = Boolean(
                        hasPublicStaticDeck ||
                          ((isTeacherAdmin || canEditJournal) &&
                            !isPostLocked &&
                            (savedDeck || findPresetDeckForPost(post))),
                      );
                      return (
                        <ArticleCard
                          post={post}
                          onSelect={onSelectPost}
                          onOpenEbook={onOpenPostEbook}
                          hasStaticDeck={hasStaticDeck}
                          hasPublicStaticDeck={hasPublicStaticDeck}
                          onOpenPresentation={onOpenArticleStaticPresentation}
                          canEdit={canEditJournal}
                          onEdit={onEditPost}
                          isLocked={isPostLocked}
                          isDarkTemplate={isDarkTemplate}
                        />
                      );
                    }}
                  />
                )}
              </UnifiedSectionFrame>
            );
          })()}

        {/* 班網（個人教師網站） */}
        {safeActiveChannel === 'classboard' && (
          <UnifiedSectionFrame
            id="sec-classboard"
            headerRef={sectionHeaderRef}
            sectionIndex={getSectionIndexNumber('classboard')}
            title={channelLabelOverrides?.classboard || '班網'}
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
            <VerticalCardStream
              items={CLASSBOARD_CARDS}
              desktopCols={4}
              getKey={(card) => `classboard-${card.id}`}
              ariaLabel={`${channelLabelOverrides?.classboard || '班網'}滑動卡片列表`}
              renderCard={(card) => {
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
              }}
            />
          </UnifiedSectionFrame>
        )}

        {/* 教學資源 */}
        {safeActiveChannel === 'resources' && (
          <UnifiedSectionFrame
            id="sec-resources"
            headerRef={sectionHeaderRef}
            sectionIndex={getSectionIndexNumber('resources')}
            title="教學資源"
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
          >
            {visibleResources.length > 0 ? (
              <VerticalCardStream
                items={visibleResources}
                getKey={(res) => res.id}
                ariaLabel="教學資源滑動卡片列表"
                renderCard={(res) => renderResourceCard(res)}
              />
            ) : (
              <div
                style={{borderRadius: 'var(--site-panel-radius)'}}
                className="bg-[var(--site-surface)] border-2 border-[var(--site-border)] p-8 text-center space-y-3"
              >
                <BookOpen className="w-7 h-7 text-[var(--site-ink-muted)] mx-auto" />
                <p className="text-sm text-[var(--site-ink-secondary)]">
                  目前尚無公開教學資源。
                </p>
              </div>
            )}
          </UnifiedSectionFrame>
        )}

        {/* 檢測題庫 */}
        {safeActiveChannel === 'assessment' && (
          <UnifiedSectionFrame
            id="sec-assessment"
            headerRef={sectionHeaderRef}
            sectionIndex={getSectionIndexNumber('assessment')}
            title="檢測題庫"
            headerAction={
              <button
                type="button"
                onClick={() => onOpenAssessmentBank(null)}
                className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                <span>進入專區</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            }
          >
            {publishedAssessmentQuestions.length === 0 ? (
              <div
                style={{borderRadius: 'var(--site-panel-radius)'}}
                className="bg-[var(--site-surface)] border-2 border-[var(--site-border)] p-8 text-center space-y-3"
              >
                <ClipboardCheck className="w-7 h-7 text-[var(--site-ink-muted)] mx-auto" />
                <p className="text-sm text-[var(--site-ink-secondary)]">
                  目前尚無已發佈的測驗題目。
                </p>
              </div>
            ) : (
              <VerticalCardStream
                items={[
                  {kind: 'summary' as const},
                  ...(literacyAssessmentQuestions.length > 0
                    ? [{kind: 'literacy' as const}]
                    : []),
                  ...assessmentGradeGroups.map((grp) => ({
                    kind: 'grade' as const,
                    grp,
                  })),
                ]}
                getKey={(entry) =>
                  entry.kind === 'summary'
                    ? 'assess-summary'
                    : entry.kind === 'literacy'
                      ? 'assess-literacy'
                      : `assess-grade-${entry.grp.grade}`
                }
                ariaLabel="檢測題庫滑動卡片列表"
                renderCard={(entry) => {
                  if (entry.kind === 'summary') {
                    return (
                      <article
                        onClick={() => onOpenAssessmentBank(null)}
                        style={{
                          borderRadius: 'var(--site-card-radius)',
                          boxShadow: 'var(--site-card-shadow)',
                        }}
                        className="group h-full cursor-pointer bg-[var(--site-surface)] border-2 border-[var(--site-card-border)] overflow-hidden flex flex-col justify-between transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-[var(--site-primary)] active:scale-[0.99]"
                      >
                        <div>
                          <div
                            style={{height: 'var(--site-card-accent-h, 6px)'}}
                            className="w-full bg-[var(--site-primary)] transition-all duration-200"
                          />
                          <div className="aspect-[16/9] w-full bg-[var(--site-surface-alt)] border-b border-[var(--site-border)] relative overflow-hidden flex items-center justify-center p-5">
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 320 180"
                              className="absolute inset-0 w-full h-full opacity-45 pointer-events-none"
                            >
                              <defs>
                                <pattern
                                  id="assess-overview-grid"
                                  width="24"
                                  height="24"
                                  patternUnits="userSpaceOnUse"
                                >
                                  <path
                                    d="M 24 0 L 0 0 0 24"
                                    fill="none"
                                    stroke="#9EB5DC"
                                    strokeWidth="0.7"
                                  />
                                </pattern>
                              </defs>
                              <rect
                                width="320"
                                height="180"
                                fill="url(#assess-overview-grid)"
                              />
                              <circle
                                cx="268"
                                cy="44"
                                r="32"
                                fill="var(--site-primary)"
                                fillOpacity="0.14"
                              />
                              <polygon
                                points="42,148 76,94 110,148"
                                fill="#D97706"
                                fillOpacity="0.16"
                              />
                              <rect
                                x="232"
                                y="106"
                                width="48"
                                height="48"
                                rx="8"
                                fill="#047857"
                                fillOpacity="0.14"
                              />
                            </svg>
                            <div className="relative z-10 text-center space-y-1.5">
                              <div className="font-mono-tabular text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--site-primary-text)]">
                                1–6 年級
                              </div>
                              <div className="text-xs font-semibold text-[var(--site-ink-secondary)] tracking-wide">
                                全年段綜合練習 · 共 {publishedAssessmentQuestions.length} 題
                              </div>
                            </div>
                          </div>
                          <div className="p-5 space-y-2.5">
                            <div className="flex items-center justify-between pb-2 border-b border-[var(--site-divider)] text-xs">
                              <span className="font-bold text-[var(--site-primary-text)]">
                                全題庫綜合練習
                              </span>
                              <span className="font-mono-tabular text-[var(--site-ink-muted)]">
                                共 {publishedAssessmentQuestions.length} 題
                              </span>
                            </div>
                            <h3 className="font-editorial text-[19px] font-bold text-[var(--site-ink)] leading-[1.35]">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenAssessmentBank(null);
                                }}
                                className="text-left group-hover:text-[var(--site-primary-text)] transition-colors focus-visible:outline-none focus-visible:underline"
                              >
                                國小學力檢測跨年級互動挑戰
                              </button>
                            </h3>
                            <p className="text-sm text-[var(--site-ink-secondary)] leading-[1.65] line-clamp-3">
                              涵蓋單選題與建構反應題，作答後立即獲得迷思診斷解析與錯題複習。
                            </p>
                          </div>
                        </div>
                        <div className="px-5 pb-5 pt-3 border-t border-[var(--site-border)] flex items-center justify-between text-xs">
                          <span className="text-[var(--site-ink-muted)]">
                            概念理解 · 情境應用
                          </span>
                          <span className="font-semibold text-[var(--site-primary-text)] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                            <span>立即練習</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </article>
                    );
                  }
                  if (entry.kind === 'literacy') {
                    return (
                      <article
                        onClick={() => onOpenAssessmentBank('素養題')}
                        style={{
                          borderRadius: 'var(--site-card-radius)',
                          boxShadow: 'var(--site-card-shadow)',
                        }}
                        className="group h-full cursor-pointer bg-[var(--site-surface)] border-2 border-[var(--site-card-border)] overflow-hidden flex flex-col justify-between transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-[var(--site-primary)] active:scale-[0.99]"
                      >
                        <div>
                          <div
                            style={{height: 'var(--site-card-accent-h, 6px)'}}
                            className="w-full bg-[var(--site-primary)] transition-all duration-200"
                          />
                          <CoverImageFrame
                            src={ASSESSMENT_LITERACY_COVER}
                            alt="國小數學素養題專區封面"
                            variant="card"
                            hoverZoom
                          />
                          <div className="p-5 space-y-2.5">
                            <div className="flex items-center justify-between pb-2 border-b border-[var(--site-divider)] text-xs">
                              <span className="font-bold text-[var(--site-primary-text)]">
                                素養題專區
                              </span>
                              <span className="font-mono-tabular text-[var(--site-ink-muted)]">
                                各年級 5 題 · 共 {literacyAssessmentQuestions.length} 題
                              </span>
                            </div>
                            <h3 className="font-editorial text-[19px] font-bold text-[var(--site-ink)] leading-[1.35]">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenAssessmentBank('素養題');
                                }}
                                className="text-left group-hover:text-[var(--site-primary-text)] transition-colors focus-visible:outline-none focus-visible:underline"
                              >
                                素養題（1–6 年級各 5 題）
                              </button>
                            </h3>
                            <p className="text-sm text-[var(--site-ink-secondary)] leading-[1.65] line-clamp-3">
                              特別收錄生活情境、閱讀理解與圖表推理等數學素養試題，一年級至六年級各安排 5 題分年級挑戰。
                            </p>
                          </div>
                        </div>
                        <div className="px-5 pb-5 pt-3 border-t border-[var(--site-border)] flex items-center justify-between text-xs">
                          <span className="text-[var(--site-ink-muted)]">
                            生活情境 · 跨單元推理
                          </span>
                          <span className="font-semibold text-[var(--site-primary-text)] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                            <span>練習素養題</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </article>
                    );
                  }
                  const grp = entry.grp;
                  const grpLiteracyCount = grp.items.filter(
                    isLiteracyQuestion,
                  ).length;
                  const sampleUnits = Array.from(
                    new Set(
                      grp.items
                        .filter((i) => !isLiteracyQuestion(i))
                        .map((i) => i.unitTitle)
                        .filter(Boolean),
                    ),
                  ).slice(0, 3);
                  const gradeCoverSrc = getAssessmentGradeCover(grp.grade);
                  return (
                    <article
                      onClick={() => onOpenAssessmentBank(grp.grade)}
                      style={{
                        borderRadius: 'var(--site-card-radius)',
                        boxShadow: 'var(--site-card-shadow)',
                      }}
                      className="group h-full cursor-pointer bg-[var(--site-surface)] border-2 border-[var(--site-card-border)] overflow-hidden flex flex-col justify-between transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-[var(--site-primary)] active:scale-[0.99]"
                    >
                      <div>
                        <div
                          style={{height: 'var(--site-card-accent-h, 6px)'}}
                          className="w-full bg-[var(--site-primary)] transition-all duration-200"
                        />
                        <CoverImageFrame
                          src={gradeCoverSrc}
                          alt={`${grp.grade}數學學力檢測題庫封面`}
                          variant="card"
                          hoverZoom
                        />
                        <div className="p-5 space-y-2.5">
                          <div className="flex items-center justify-between pb-2 border-b border-[var(--site-divider)] text-xs">
                            <span className="font-bold text-[var(--site-primary-text)]">
                              {grp.grade}專區
                            </span>
                            <span className="font-mono-tabular text-[var(--site-ink-muted)]">
                              {grp.items.length} 題精選
                            </span>
                          </div>
                          <h3 className="font-editorial text-[19px] font-bold text-[var(--site-ink)] leading-[1.35]">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenAssessmentBank(grp.grade);
                              }}
                              className="text-left group-hover:text-[var(--site-primary-text)] transition-colors focus-visible:outline-none focus-visible:underline"
                            >
                              {grp.grade}數學學力檢測題庫
                            </button>
                          </h3>
                          <p className="text-sm text-[var(--site-ink-secondary)] leading-[1.65] line-clamp-3">
                            {sampleUnits.length > 0
                              ? `精選單元：${sampleUnits.join('、')}等概念理解與素養檢測題組。`
                              : grp.items[0]?.stem ||
                                '點擊進入年級互動練習與即時解析。'}
                          </p>
                        </div>
                      </div>
                      <div className="px-5 pb-5 pt-3 border-t border-[var(--site-border)] flex items-center justify-between text-xs">
                        <span className="text-[var(--site-ink-muted)]">
                          {grpLiteracyCount > 0
                            ? `含素養題 ${grpLiteracyCount} 題`
                            : '即時回饋 · 錯題複習'}
                        </span>
                        <span className="font-semibold text-[var(--site-primary-text)] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                          <span>練習 {grp.grade}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </article>
                  );
                }}
              />
            )}
          </UnifiedSectionFrame>
        )}

        {/* 互動專題 */}
        {safeActiveChannel === 'ximen' && (
          <UnifiedSectionFrame
            id="sec-ximen"
            headerRef={sectionHeaderRef}
            sectionIndex={getSectionIndexNumber('ximen')}
            title={channelLabelOverrides?.ximen || '互動專題'}
            headerAction={
              <button
                type="button"
                onClick={() => onOpenInteractiveTopicsHub?.()}
                className="min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
                <span>進入專區</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            }
          >
            {visibleInteractiveTopics.length > 0 ? (
              <VerticalCardStream
                items={visibleInteractiveTopics}
                getKey={(topic) => topic.id}
                ariaLabel={`${channelLabelOverrides?.ximen || '互動專題'}滑動卡片列表`}
                renderCard={(topic) => renderInteractiveTopicCard(topic)}
              />
            ) : (
              <div
                style={{borderRadius: 'var(--site-panel-radius)'}}
                className="bg-[var(--site-surface)] border-2 border-[var(--site-border)] p-8 text-center space-y-3"
              >
                <MonitorPlay className="w-7 h-7 text-[var(--site-ink-muted)] mx-auto" />
                <p className="text-sm text-[var(--site-ink-secondary)]">
                  目前尚無公開互動專題。
                </p>
              </div>
            )}
          </UnifiedSectionFrame>
        )}

        {/* 403 班網 */}
        {safeActiveChannel === 'class403' && (
          <UnifiedSectionFrame
            id="sec-class403"
            headerRef={sectionHeaderRef}
            sectionIndex={getSectionIndexNumber('class403')}
            title="403 班網"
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
                    className="hidden sm:inline-flex min-h-[36px] px-3 py-1.5 text-xs font-medium text-[var(--site-ink-secondary)] bg-[var(--site-surface)] border border-[var(--site-border)] rounded-lg hover:bg-[var(--site-surface-alt)] items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>獨立分頁</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </>
            }
          >
            <VerticalCardStream
              items={CLASS403_CARDS}
              desktopCols={4}
              getKey={(card) => `class403-${card.id}`}
              ariaLabel="403 班網滑動卡片列表"
              renderCard={(card) =>
                renderUnifiedModuleCard(
                  card,
                  isClass403Locked,
                  () => onOpenClass403Stage(card.id),
                  '403 班級網站',
                )
              }
            />
          </UnifiedSectionFrame>
        )}
        </div>

        {bottomFooterSlot ? (
          <div className="pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:pb-28 snap-end">
            {bottomFooterSlot}
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="h-[calc(6.5rem+env(safe-area-inset-bottom))] sm:h-28 snap-end"
          />
        )}
        </div>
      </div>

      {/* Floating Quick-Access Bar (Appears once the section header scrolls above the fold) */}
      <div
        aria-hidden={!showFloatingSectionCta}
        className={`pointer-events-none absolute inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] sm:bottom-6 z-[34] transition-all duration-200 ease-out ${
          showFloatingSectionCta
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 translate-y-3'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex justify-start">
          {activeFloatingAction ? (
            <div
              className={`${
                showFloatingSectionCta ? 'pointer-events-auto' : 'pointer-events-none'
              } max-w-[calc(100vw-9.5rem)] sm:max-w-none min-w-0 inline-flex items-center gap-2`}
            >
              <button
                type="button"
                tabIndex={showFloatingSectionCta ? 0 : -1}
                onClick={activeFloatingAction.onClick}
                className="min-w-0 h-11 sm:h-12 px-3 sm:px-3.5 text-xs sm:text-sm font-semibold tracking-tight text-[var(--site-primary-text)] bg-[var(--site-surface)]/95 backdrop-blur-md hover:bg-[var(--site-primary-tint)] border border-[var(--site-primary-border)] hover:border-[var(--site-primary)] rounded-2xl inline-flex items-center gap-1.5 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.18)] transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97] whitespace-nowrap"
              >
                {activeFloatingAction.icon}
                <span className="truncate">{activeFloatingAction.label}</span>
                {safeActiveChannel !== 'all' && (
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
              <button
                type="button"
                tabIndex={showFloatingSectionCta ? 0 : -1}
                onClick={() =>
                  stageScrollRef.current?.scrollTo({top: 0, behavior: 'smooth'})
                }
                title="回到頁面頂端"
                aria-label="回到頁面頂端"
                className="shrink-0 h-11 sm:h-12 px-3 sm:px-3.5 text-xs sm:text-sm font-semibold tracking-tight text-[var(--site-primary-text)] bg-[var(--site-surface)]/95 backdrop-blur-md hover:bg-[var(--site-primary-tint)] border border-[var(--site-primary-border)] hover:border-[var(--site-primary)] rounded-2xl inline-flex items-center justify-center gap-1.5 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.18)] transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97] whitespace-nowrap"
              >
                <ArrowUp className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                <span>頂端</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              tabIndex={showFloatingSectionCta ? 0 : -1}
              onClick={() =>
                stageScrollRef.current?.scrollTo({top: 0, behavior: 'smooth'})
              }
              title="回到頁面頂端"
              aria-label="回到頁面頂端"
              className={`${
                showFloatingSectionCta ? 'pointer-events-auto' : 'pointer-events-none'
              } h-11 sm:h-12 px-3.5 sm:px-4 text-xs sm:text-sm font-semibold tracking-tight text-[var(--site-primary-text)] bg-[var(--site-surface)]/95 backdrop-blur-md hover:bg-[var(--site-primary-tint)] border border-[var(--site-primary-border)] hover:border-[var(--site-primary)] rounded-2xl inline-flex items-center justify-center gap-1.5 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.18)] transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97] whitespace-nowrap`}
            >
              <ArrowUp className="w-4 h-4 shrink-0" strokeWidth={2.2} />
              <span>回頂端</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
