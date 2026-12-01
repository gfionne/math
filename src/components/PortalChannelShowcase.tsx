import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ExternalLink,
  FileText,
  FolderOpen,
  GalleryHorizontalEnd,
  GraduationCap,
  List,
  Lock,
  Map as MapIcon,
  MessageSquare,
  MonitorPlay,
  Presentation,
  Puzzle,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  AssessmentQuestion,
  ClassBoardCategory,
  ClassBoardItem,
  JournalPost,
  ResourceGradeBand,
  TeachingResource,
} from '../types/journal';
import {
  formatCategoryDisplay,
  TopicGroup,
} from '../utils/postFormatting';
import {
  buildChannelSwipeDeck,
  CLASS403_CARDS,
  Class403TabId,
  CLASSBOARD_CARDS,
  groupAssessmentByCognitive,
  InteractiveModuleCardMeta,
  PORTAL_MAJOR_CHANNELS,
  PortalMajorChannel,
  sortAssessmentGradeGroups,
  SwipeDeckGroup,
  XIMEN_CARDS,
  XimenTabId,
} from '../utils/swipeDeckBuilder';
import {ArticleCard} from './ArticleCard';
import {HorizontalCardTray} from './HorizontalCardTray';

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
  viewMode: 'swipe' | 'grid' | 'list';
  onChangeViewMode: (mode: 'swipe' | 'grid' | 'list') => void;
  onSelectPost: (post: JournalPost) => void;
  checkPostLocked: (post: JournalPost) => boolean;
  onOpenQuickSwipeDeck: (
    scopeLabel: string,
    groups: SwipeDeckGroup[],
    topicIndex: number,
    cardIndex: number,
  ) => void;
  onOpenPresentationMode: () => void;
  includeDrafts: boolean;
  onToggleIncludeDrafts: (checked: boolean) => void;
  canShowDraftsToggle: boolean;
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
  // Vertical Card-Deck Homepage Slots
  topHeroSlot?: React.ReactNode;
  bottomFooterSlot?: React.ReactNode;
  isInteractionPaused?: boolean;
}

const RESOURCE_GRADE_OPTIONS: Array<'全部年段' | ResourceGradeBand> = [
  '全部年段',
  '低年級 (1-2)',
  '中年級 (3-4)',
  '高年級 (5-6)',
  '跨年級通用',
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

export const PortalChannelShowcase: React.FC<PortalChannelShowcaseProps> = ({
  activeChannel,
  onSelectChannel,
  channelJumpRequest,
  posts,
  filteredPosts,
  featuredPosts,
  topicGroups,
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
  checkPostLocked,
  onOpenQuickSwipeDeck,
  onOpenPresentationMode,
  includeDrafts,
  onToggleIncludeDrafts,
  canShowDraftsToggle,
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
  isInteractionPaused = false,
}) => {
  const stickyBarRef = useRef<HTMLDivElement | null>(null);
  const channelListRef = useRef<HTMLDivElement | null>(null);
  const categoryBarRef = useRef<HTMLDivElement | null>(null);
  const channelTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const categoryTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const stageScrollRef = useRef<HTMLDivElement | null>(null);
  const cardFrameRef = useRef<HTMLDivElement | null>(null);
  const [isJournalSearchOpen, setIsJournalSearchOpen] = useState(false);
  const [channelTransition, setChannelTransition] = useState<{
    channel: PortalMajorChannel;
    dir: 'next' | 'prev';
    nonce: number;
  } | null>(null);
  const [dragEdgeHint, setDragEdgeHint] = useState<
    'next' | 'next-ready' | 'prev' | 'prev-ready' | null
  >(null);
  const activeChannelRef = useRef<PortalMajorChannel>(activeChannel);
  const lastHandledJumpNonceRef = useRef<number>(0);
  const wheelAccumRef = useRef<number>(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const lastWheelSwitchRef = useRef<number>(0);
  const touchDeckRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    axis: 'x' | 'y' | null;
    startedAtTop: boolean;
    startedAtBottom: boolean;
    hasDragged: boolean;
    ignored: boolean;
  } | null>(null);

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
      if (c.id === 'all' && featuredPosts.length === 0) return false;
      return true;
    }).map((c) => ({
      id: c.id,
      label: channelLabelOverrides?.[c.id] || c.label,
    }));
  }, [visibleChannels, channelLabelOverrides, featuredPosts.length]);

  const enabledChannelIds = useMemo(
    () => effectiveChannelTabs.map((c) => c.id),
    [effectiveChannelTabs],
  );

  const safeActiveChannel: PortalMajorChannel = useMemo(() => {
    if (effectiveChannelTabs.some((c) => c.id === activeChannel)) {
      return activeChannel;
    }
    return effectiveChannelTabs[0]?.id || 'journal';
  }, [activeChannel, effectiveChannelTabs]);

  activeChannelRef.current = safeActiveChannel;

  const publishedClassBoardCount = useMemo(
    () => classBoardItems.filter((item) => item.isPublished).length,
    [classBoardItems],
  );

  const visibleResources = useMemo(() => {
    return resources
      .filter((r) => isTeacherAdmin || r.isPublic)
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
    () => assessmentQuestions.filter((item) => item.isPublished),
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

  const fullOverviewDeck = useMemo(
    () =>
      buildChannelSwipeDeck({
        activeChannel: 'all',
        featuredPosts,
        topicGroups,
        checkPostLocked,
        visibleResources,
        publishedAssessmentQuestions,
        assessmentGradeFilter,
        assessmentTabName,
        isXimenLocked,
        isClass403Locked,
        isDomainCommunityLocked: !isPersonalSite && isDomainCommunityLocked,
        enabledChannels: enabledChannelIds,
        channelLabelOverrides,
        classBoardItems,
        onSelectPost,
        onOpenResourcesHub,
        onOpenAssessmentBank,
        onOpenXimenStage,
        onOpenClass403Stage,
        onOpenClassBoard,
        onOpenDomainCommunity,
        onRequestXimenSignIn,
      }),
    [
      featuredPosts,
      topicGroups,
      checkPostLocked,
      visibleResources,
      publishedAssessmentQuestions,
      assessmentGradeFilter,
      assessmentTabName,
      isXimenLocked,
      isClass403Locked,
      isPersonalSite,
      isDomainCommunityLocked,
      enabledChannelIds,
      channelLabelOverrides,
      classBoardItems,
      onSelectPost,
      onOpenResourcesHub,
      onOpenAssessmentBank,
      onOpenXimenStage,
      onOpenClass403Stage,
      onOpenClassBoard,
      onOpenDomainCommunity,
      onRequestXimenSignIn,
    ],
  );

  const currentChannelDeck = useMemo(
    () =>
      buildChannelSwipeDeck({
        activeChannel: safeActiveChannel,
        featuredPosts,
        topicGroups,
        checkPostLocked,
        visibleResources,
        publishedAssessmentQuestions,
        assessmentGradeFilter,
        assessmentTabName,
        isXimenLocked,
        isClass403Locked,
        isDomainCommunityLocked: !isPersonalSite && isDomainCommunityLocked,
        enabledChannels: enabledChannelIds,
        channelLabelOverrides,
        classBoardItems,
        onSelectPost,
        onOpenResourcesHub,
        onOpenAssessmentBank,
        onOpenXimenStage,
        onOpenClass403Stage,
        onOpenClassBoard,
        onOpenDomainCommunity,
        onRequestXimenSignIn,
      }),
    [
      safeActiveChannel,
      featuredPosts,
      topicGroups,
      checkPostLocked,
      visibleResources,
      publishedAssessmentQuestions,
      assessmentGradeFilter,
      assessmentTabName,
      isXimenLocked,
      isClass403Locked,
      isPersonalSite,
      isDomainCommunityLocked,
      enabledChannelIds,
      channelLabelOverrides,
      classBoardItems,
      onSelectPost,
      onOpenResourcesHub,
      onOpenAssessmentBank,
      onOpenXimenStage,
      onOpenClass403Stage,
      onOpenClassBoard,
      onOpenDomainCommunity,
      onRequestXimenSignIn,
    ],
  );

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

  const prevChannelMeta = useMemo(() => {
    if (activeDeckIdx <= 0) return null;
    const prev = sectionDescriptors[activeDeckIdx - 1];
    return {id: prev.channel, label: prev.label};
  }, [activeDeckIdx, sectionDescriptors]);

  const nextChannelMeta = useMemo(() => {
    if (activeDeckIdx >= sectionDescriptors.length - 1) return null;
    const next = sectionDescriptors[activeDeckIdx + 1];
    return {id: next.channel, label: next.label};
  }, [activeDeckIdx, sectionDescriptors]);

  const scrollToChannel = useCallback(
    (channel: PortalMajorChannel) => {
      const resolvedChannel: PortalMajorChannel = sectionDescriptors.some(
        (s) => s.channel === channel,
      )
        ? channel
        : sectionDescriptors[0]?.channel || 'journal';
      const prevIdx = sectionDescriptors.findIndex(
        (c) => c.channel === activeChannelRef.current,
      );
      const nextIdx = sectionDescriptors.findIndex(
        (c) => c.channel === resolvedChannel,
      );
      if (prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx) {
        setChannelTransition({
          channel: resolvedChannel,
          dir: nextIdx > prevIdx ? 'next' : 'prev',
          nonce: Date.now(),
        });
      }

      if (cardFrameRef.current) {
        cardFrameRef.current.style.transition = '';
        cardFrameRef.current.style.transform = '';
        cardFrameRef.current.style.opacity = '';
      }
      setDragEdgeHint(null);
      onSelectChannel(resolvedChannel);

      window.requestAnimationFrame(() => {
        stageScrollRef.current?.scrollTo({top: 0});
      });
    },
    [sectionDescriptors, onSelectChannel],
  );

  useEffect(() => {
    if (!channelTransition) return;
    const t = window.setTimeout(() => setChannelTransition(null), 310);
    return () => window.clearTimeout(t);
  }, [channelTransition]);

  const getChannelSlideClass = useCallback(
    (channel: PortalMajorChannel): string => {
      if (channelTransition?.channel !== channel) return '';
      return channelTransition.dir === 'next'
        ? 'animate-deck-card-next'
        : 'animate-deck-card-prev';
    },
    [channelTransition],
  );

  const activateChannelFromInteract = useCallback(
    (channel: PortalMajorChannel) => {
      if (activeChannelRef.current === channel) return;
      onSelectChannel(channel);
    },
    [onSelectChannel],
  );

  const stepChannelBy = useCallback(
    (delta: -1 | 1) => {
      const curIdx = sectionDescriptors.findIndex(
        (c) => c.channel === activeChannelRef.current,
      );
      const baseIdx = curIdx === -1 ? 0 : curIdx;
      const nextIdx = baseIdx + delta;
      if (nextIdx < 0 || nextIdx >= sectionDescriptors.length) return;
      scrollToChannel(sectionDescriptors[nextIdx].channel);
    },
    [sectionDescriptors, scrollToChannel],
  );

  // Native touch gesture tracking with vertical-axis lock & live finger rubber-band card drag
  useEffect(() => {
    const viewportEl = stageViewportRef.current;
    if (!viewportEl) return;

    const resetDragTransform = (animate: boolean) => {
      const frame = cardFrameRef.current;
      if (!frame) return;
      if (animate) {
        frame.style.transition =
          'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease';
        frame.style.transform = 'translate3d(0, 0, 0) scale(1)';
        frame.style.opacity = '1';
      } else {
        frame.style.transition = '';
        frame.style.transform = '';
        frame.style.opacity = '';
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (isInteractionPaused || e.touches.length !== 1) {
        touchDeckRef.current = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      const isInteractiveChild = Boolean(
        target?.closest('input, select, textarea, [data-no-swipe="true"]'),
      );
      const scrollEl = stageScrollRef.current;
      const canScrollUp = scrollEl ? scrollEl.scrollTop > 2 : false;
      const canScrollDown = scrollEl
        ? scrollEl.scrollTop + scrollEl.clientHeight < scrollEl.scrollHeight - 2
        : false;

      if (cardFrameRef.current) {
        cardFrameRef.current.style.transition = 'none';
      }

      touchDeckRef.current = {
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        startTime: Date.now(),
        axis: null,
        startedAtTop: !canScrollUp,
        startedAtBottom: !canScrollDown,
        hasDragged: false,
        ignored: isInteractiveChild,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const st = touchDeckRef.current;
      if (!st || st.ignored || e.touches.length !== 1) return;

      const dx = e.touches[0].clientX - st.startX;
      const dy = e.touches[0].clientY - st.startY;

      if (st.axis === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        st.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
      }

      if (st.axis === 'x') return;

      const canPullNext = dy < 0 && st.startedAtBottom && Boolean(nextChannelMeta);
      const canPullPrev = dy > 0 && st.startedAtTop && Boolean(prevChannelMeta);
      const atBoundaryWall =
        (dy < 0 && st.startedAtBottom && !nextChannelMeta) ||
        (dy > 0 && st.startedAtTop && !prevChannelMeta);

      if (canPullNext || canPullPrev) {
        if (e.cancelable) e.preventDefault();
        st.hasDragged = true;

        const damped = Math.max(-116, Math.min(116, dy * 0.48));
        const scale = 1 - Math.min(0.032, Math.abs(damped) / 3500);
        const opacity = 1 - Math.min(0.22, Math.abs(damped) / 500);
        const frame = cardFrameRef.current;
        if (frame) {
          frame.style.transition = 'none';
          frame.style.transform = `translate3d(0, ${damped}px, 0) scale(${scale})`;
          frame.style.opacity = String(opacity);
        }

        const nextHint =
          dy < 0
            ? Math.abs(dy) >= 48
              ? 'next-ready'
              : 'next'
            : Math.abs(dy) >= 48
              ? 'prev-ready'
              : 'prev';
        setDragEdgeHint((prev) => (prev === nextHint ? prev : nextHint));
      } else if (atBoundaryWall) {
        st.hasDragged = true;
        const gentleWall = Math.max(-22, Math.min(22, dy * 0.16));
        const frame = cardFrameRef.current;
        if (frame) {
          frame.style.transition = 'none';
          frame.style.transform = `translate3d(0, ${gentleWall}px, 0)`;
        }
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      const st = touchDeckRef.current;
      touchDeckRef.current = null;
      setDragEdgeHint(null);
      if (!st || st.ignored || !st.hasDragged) return;

      const touch = e.changedTouches[0];
      if (!touch) {
        resetDragTransform(true);
        return;
      }

      const dy = touch.clientY - st.startY;
      const elapsed = Date.now() - st.startTime;
      const passedThreshold =
        Math.abs(dy) >= 48 || (Math.abs(dy) >= 24 && elapsed < 220);

      if (passedThreshold && dy < 0 && st.startedAtBottom && nextChannelMeta) {
        resetDragTransform(false);
        stepChannelBy(1);
      } else if (
        passedThreshold &&
        dy > 0 &&
        st.startedAtTop &&
        prevChannelMeta
      ) {
        resetDragTransform(false);
        stepChannelBy(-1);
      } else {
        resetDragTransform(true);
      }
    };

    viewportEl.addEventListener('touchstart', onTouchStart, {passive: true});
    viewportEl.addEventListener('touchmove', onTouchMove, {passive: false});
    viewportEl.addEventListener('touchend', onTouchEndOrCancel, {passive: true});
    viewportEl.addEventListener('touchcancel', onTouchEndOrCancel, {
      passive: true,
    });

    return () => {
      viewportEl.removeEventListener('touchstart', onTouchStart);
      viewportEl.removeEventListener('touchmove', onTouchMove);
      viewportEl.removeEventListener('touchend', onTouchEndOrCancel);
      viewportEl.removeEventListener('touchcancel', onTouchEndOrCancel);
    };
  }, [isInteractionPaused, nextChannelMeta, prevChannelMeta, stepChannelBy]);

  // Desktop mouse wheel / trackpad card flipping
  const handleStageWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (isInteractionPaused) return;
      if (
        Math.abs(e.deltaY) < 12 ||
        Math.abs(e.deltaY) <= Math.abs(e.deltaX) * 1.15
      ) {
        return;
      }

      const scrollEl = stageScrollRef.current;
      const canScrollUp = scrollEl ? scrollEl.scrollTop > 2 : false;
      const canScrollDown = scrollEl
        ? scrollEl.scrollTop + scrollEl.clientHeight < scrollEl.scrollHeight - 2
        : false;

      if ((e.deltaY > 0 && canScrollDown) || (e.deltaY < 0 && canScrollUp)) {
        wheelAccumRef.current = 0;
        return;
      }

      wheelAccumRef.current += e.deltaY;
      if (wheelResetTimerRef.current) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
      }, 170);

      const now = Date.now();
      if (
        Math.abs(wheelAccumRef.current) >= 34 &&
        now - lastWheelSwitchRef.current > 460
      ) {
        const dir: -1 | 1 = wheelAccumRef.current > 0 ? 1 : -1;
        wheelAccumRef.current = 0;
        lastWheelSwitchRef.current = now;
        stepChannelBy(dir);
      }
    },
    [isInteractionPaused, stepChannelBy],
  );

  // Keyboard ArrowUp / ArrowDown / PageUp / PageDown card flipping
  useEffect(() => {
    if (isInteractionPaused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key !== 'ArrowDown' &&
        e.key !== 'ArrowUp' &&
        e.key !== 'PageDown' &&
        e.key !== 'PageUp'
      ) {
        return;
      }
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable)
      ) {
        return;
      }

      const scrollEl = stageScrollRef.current;
      const canScrollUp = scrollEl ? scrollEl.scrollTop > 2 : false;
      const canScrollDown = scrollEl
        ? scrollEl.scrollTop + scrollEl.clientHeight < scrollEl.scrollHeight - 2
        : false;

      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        if (!canScrollDown && nextChannelMeta) {
          e.preventDefault();
          stepChannelBy(1);
        }
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        if (!canScrollUp && prevChannelMeta) {
          e.preventDefault();
          stepChannelBy(-1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isInteractionPaused, nextChannelMeta, prevChannelMeta, stepChannelBy]);

  // Sync desktop header channel clicks through the exact same smooth card deck transition
  useEffect(() => {
    if (
      !channelJumpRequest ||
      channelJumpRequest.nonce === lastHandledJumpNonceRef.current
    ) {
      return;
    }
    lastHandledJumpNonceRef.current = channelJumpRequest.nonce;
    scrollToChannel(channelJumpRequest.channel);
  }, [channelJumpRequest, scrollToChannel]);

  // Keep the active tab cleanly centered inside the horizontal tab bar ONLY (never touching vertical scroll)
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

  // Keep selected topic chip comfortably scrolled into view inside the topic filter strip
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

  const renderResourceCard = (res: TeachingResource) => {
    const isEbook =
      res.resourceType === '電子書' ||
      /\.pdf(\b|$)/i.test(res.resourceUrl || '');
    return (
      <div
        key={res.id}
        className="w-[78vw] sm:w-[305px] lg:w-[325px] snap-start shrink-0 flex"
      >
        <article
          onClick={() => onOpenResourcesHub(res)}
          className="group w-full h-full cursor-pointer bg-white border border-stone-300/85 rounded-xl overflow-hidden flex flex-col justify-between shadow-[0_2px_10px_rgba(28,25,23,0.05)] transition-all duration-200 ease-out hover:-translate-y-1 hover:border-[var(--site-primary-border)] hover:shadow-[0_14px_28px_-6px_rgba(28,25,23,0.14)] active:scale-[0.99]"
        >
          <div>
            <div
              className={`h-1 w-full ${isEbook ? 'bg-[var(--site-primary)]' : 'bg-amber-700'}`}
            />
            <div className="p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100 text-xs">
                <span className="font-bold text-[var(--site-primary)] truncate">
                  {res.resourceType}
                </span>
                <span className="font-mono-tabular text-stone-500 whitespace-nowrap shrink-0">
                  {res.gradeBand}
                  {res.isPinned ? ' · 置頂精選' : ''}
                </span>
              </div>

              <h4 className="font-editorial text-[19px] font-bold text-stone-950 leading-[1.35] line-clamp-2 group-hover:text-[var(--site-primary)] transition-colors">
                {res.title}
              </h4>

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

          <div className="px-5 pb-5 pt-3 border-t border-stone-200/80 flex items-center justify-between gap-3 text-xs">
            <span className="text-stone-500 truncate">
              <span className="font-medium text-stone-700">{res.author}</span>
              <span aria-hidden="true" className="mx-1.5">
                ·
              </span>
              <span className="font-mono-tabular">{res.publishedAt}</span>
            </span>
            <span className="font-semibold text-[var(--site-primary)] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
              <span>{isEbook ? '閱讀電子書' : '開啟資源'}</span>
              <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </div>
        </article>
      </div>
    );
  };

  const renderInteractiveStageCard = (
    item: InteractiveModuleCardMeta<string>,
    isLocked: boolean,
    onOpen: () => void,
    systemLabel: string,
  ) => (
    <div
      key={`${systemLabel}-${item.id}`}
      className="w-[78vw] sm:w-[305px] lg:w-[325px] snap-start shrink-0 flex"
    >
      <article
        onClick={onOpen}
        className="group w-full h-full cursor-pointer bg-white border border-stone-300/85 rounded-xl overflow-hidden flex flex-col justify-between shadow-[0_2px_10px_rgba(28,25,23,0.05)] transition-all duration-200 ease-out hover:-translate-y-1 hover:border-[var(--site-primary-border)] hover:shadow-[0_14px_28px_-6px_rgba(28,25,23,0.14)] active:scale-[0.99]"
      >
        <div>
          <div className="h-1 w-full bg-[var(--site-primary)]" />
          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100 text-xs">
              <span className="font-mono-tabular font-bold text-[var(--site-primary)] truncate">
                {item.indexLabel}
              </span>
              <span className="text-stone-500 whitespace-nowrap shrink-0 inline-flex items-center gap-1">
                {isLocked && <Lock className="w-3 h-3 text-amber-700" />}
                <span>{isLocked ? '已鎖定' : systemLabel}</span>
              </span>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#F7F4EE] border border-stone-200 flex items-center justify-center shrink-0 mt-0.5">
                {renderInteractiveIcon(item.iconKey)}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-xs text-stone-500 truncate">
                  {item.kicker}
                </div>
                <h4 className="font-editorial text-[18px] font-bold text-stone-950 leading-[1.35] group-hover:text-[var(--site-primary)] transition-colors">
                  {item.title}
                </h4>
              </div>
            </div>

            <p className="text-sm text-stone-700 leading-[1.65] line-clamp-3">
              {item.summary}
            </p>
          </div>
        </div>

        <div className="px-5 pb-5 pt-3 border-t border-stone-200/80 flex items-center justify-between gap-3 text-xs">
          <span className="text-stone-500 truncate">{systemLabel}</span>
          <span className="font-semibold text-[var(--site-primary)] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
            {isLocked && <Lock className="w-3 h-3" />}
            <span>{isLocked ? '請登入觀看' : item.actionLabel}</span>
            <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>
        </div>
      </article>
    </div>
  );

  const renderAssessmentQuestionCard = (q: AssessmentQuestion, idx: number) => (
    <div
      key={q.id}
      className="w-[78vw] sm:w-[305px] lg:w-[325px] snap-start shrink-0 flex"
    >
      <article
        onClick={() => onOpenAssessmentBank(q.grade, q.id)}
        className="group w-full h-full cursor-pointer bg-white border border-stone-300/85 rounded-xl overflow-hidden flex flex-col justify-between shadow-[0_2px_10px_rgba(28,25,23,0.05)] transition-all duration-200 ease-out hover:-translate-y-1 hover:border-[var(--site-primary-border)] hover:shadow-[0_14px_28px_-6px_rgba(28,25,23,0.14)] active:scale-[0.99]"
      >
        <div>
          <div className="h-1 w-full bg-emerald-700" />
          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100 text-xs">
              <span className="font-bold text-emerald-800 truncate">
                {q.grade} · {q.domainTopic}
              </span>
              <span className="font-mono-tabular text-stone-500 whitespace-nowrap shrink-0">
                #{idx + 1} · {q.cognitiveLevel}
              </span>
            </div>
            <div className="text-xs font-medium text-stone-500">
              {q.unitTitle || '數學素養評量'} ·{' '}
              {q.questionType === 'single-choice' ? '單選題' : '建構反應題'}
            </div>
            <h4 className="font-editorial text-[17px] font-bold text-stone-950 leading-[1.45] line-clamp-4 group-hover:text-[var(--site-primary)] transition-colors">
              {q.stem}
            </h4>
          </div>
        </div>
        <div className="px-5 pb-5 pt-3 border-t border-stone-200/80 flex items-center justify-between text-xs">
          <span className="text-stone-500">難度：{q.difficulty}</span>
          <span className="font-semibold text-[var(--site-primary)] inline-flex items-center gap-1">
            <span>前往作答</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </article>
    </div>
  );

  return (
    <section
      id="portal-showcase"
      aria-label="分區知識頻道卡片舞台"
      className="flex-1 min-h-0 flex flex-col w-full max-w-7xl mx-auto px-4 sm:px-6 overflow-hidden"
    >
      {/* Sleek Single-Row Major Channel Bar — stays rock-solid under <header> */}
      <div
        ref={stickyBarRef}
        className="shrink-0 z-20 -mx-4 sm:mx-0 px-4 sm:px-0 py-1.5 bg-[#FBF9F5]/95 backdrop-blur-md border-b border-stone-200"
      >
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div
            ref={channelListRef}
            role="tablist"
            aria-label="網站主要大類項"
            className="relative flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth min-w-0 py-1 px-0.5"
          >
            {effectiveChannelTabs.map((tab) => {
              const isActive = safeActiveChannel === tab.id;
              const tabCount =
                tab.id === 'journal'
                  ? filteredPosts.length
                  : tab.id === 'classboard'
                    ? publishedClassBoardCount
                    : tab.id === 'resources'
                      ? visibleResources.length
                      : tab.id === 'assessment'
                        ? publishedAssessmentQuestions.length
                        : null;

              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    channelTabRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => scrollToChannel(tab.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      stepChannelBy(1);
                    } else if (e.key === 'ArrowLeft') {
                      e.preventDefault();
                      stepChannelBy(-1);
                    }
                  }}
                  className={`relative min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm rounded-lg transition-all duration-200 ease-out whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 active:scale-[0.97] ${
                    isActive
                      ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] font-bold shadow-sm ring-2 ring-[var(--site-primary-ring)]'
                      : 'text-stone-600 bg-white/60 border border-stone-200/75 hover:text-[var(--site-primary)] hover:border-[var(--site-primary-border)] hover:bg-white font-medium'
                  }`}
                >
                  {tab.id === 'journal' && !isPersonalSite && isDomainCommunityLocked && (
                    <Lock
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-amber-200' : 'text-amber-700'
                      }`}
                    />
                  )}
                  {tab.id === 'ximen' && isXimenLocked && (
                    <Lock
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-amber-200' : 'text-amber-700'
                      }`}
                    />
                  )}
                  {tab.id === 'class403' && isClass403Locked && (
                    <Lock
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-amber-200' : 'text-amber-700'
                      }`}
                    />
                  )}
                  <span>{tab.label}</span>
                  {tabCount !== null && (
                    <span
                      className={`font-mono-tabular text-[11px] ${
                        isActive
                          ? 'text-[var(--site-primary-contrast)]/85 font-semibold'
                          : 'text-stone-400'
                      }`}
                    >
                      {tabCount}
                    </span>
                  )}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-3 bottom-0.5 h-[2px] rounded-full bg-[var(--site-primary-contrast)]/80"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenQuickSwipeDeck(
                currentChannelDeck.scopeLabel,
                currentChannelDeck.groups,
                0,
                0,
              )
            }
            disabled={currentChannelDeck.groups.length === 0}
            title={`開啟「${currentChannelDeck.scopeLabel}」大卡片滑動瀏覽`}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-white border border-stone-200 rounded-lg hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] hover:border-[var(--site-primary)] disabled:opacity-40 transition-all whitespace-nowrap shrink-0"
          >
            <GalleryHorizontalEnd className="w-3.5 h-3.5 shrink-0" />
            <span>滑動快覽</span>
          </button>
        </div>
      </div>

      {/* Vertical Card-Deck Interactive Stage */}
      <div
        ref={stageViewportRef}
        onWheel={handleStageWheel}
        className="flex-1 min-h-0 flex flex-col justify-between pt-2 pb-2 sm:pt-3 sm:pb-3 relative overflow-hidden"
      >
        {/* Top Prev-Card Swipe Cue (appears cleanly when past Card 01 or dragging down) */}
        {prevChannelMeta && (
          <div className="shrink-0 pb-1.5 flex justify-center">
            <button
              type="button"
              onClick={() => stepChannelBy(-1)}
              className={`px-3 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                dragEdgeHint === 'prev-ready'
                  ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] font-semibold shadow-sm scale-[1.03]'
                  : dragEdgeHint === 'prev'
                    ? 'bg-[var(--site-primary-soft)] text-[var(--site-primary)] border border-[var(--site-primary-border)]'
                    : 'text-stone-500 hover:text-[var(--site-primary)] hover:bg-white/80'
              }`}
            >
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              <span>
                {dragEdgeHint === 'prev-ready'
                  ? `放開返回：${prevChannelMeta.label}`
                  : `上一張卡片：${prevChannelMeta.label}`}
              </span>
            </button>
          </div>
        )}

        {/* Active Foreground Card Viewport (allows internal scroll only if content exceeds height) */}
        <div
          ref={stageScrollRef}
          className="flex-1 min-h-0 overflow-y-auto no-scrollbar overscroll-contain px-0.5 py-0.5"
        >
          <div
            ref={cardFrameRef}
            className="will-change-transform"
          >
            <div
              key={safeActiveChannel}
              className={`space-y-3 ${getChannelSlideClass(safeActiveChannel)}`}
            >
              {activeDeckIdx === 0 && topHeroSlot}

              {/* 01: 全部精選 — Featured Spotlight Exhibition Showcase */}
              {safeActiveChannel === 'all' && featuredPosts.length > 0 && (
                <div id="sec-all">
                  <HorizontalCardTray
                    sectionIndex={1}
                    title="本期焦點精選"
                    subtitle="左右滑動或自動輪播"
                    variant="spotlight"
                    isActiveSection
                    autoAdvanceMs={4000}
                    onUserInteract={() => activateChannelFromInteract('all')}
                    itemCount={featuredPosts.length}
                    itemUnitLabel="篇焦點"
                    headerActions={
                      <button
                        type="button"
                        onClick={onOpenPresentationMode}
                        className="min-h-[34px] px-2.5 sm:px-3 py-1 text-xs font-semibold text-[var(--site-primary)] bg-white/90 border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] hover:border-[var(--site-primary)] shadow-2xs inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                      >
                        <Presentation className="w-3.5 h-3.5 shrink-0" />
                        <span>簡報模式</span>
                      </button>
                    }
                  >
                    {featuredPosts.map((post, idx) => (
                      <div
                        key={`spotlight-${post.slug}-${post.rowIndex ?? idx}`}
                        className="w-[82vw] sm:w-[340px] lg:w-[375px] snap-start shrink-0 flex"
                      >
                        <div className="w-full flex flex-col">
                          <ArticleCard
                            post={post}
                            onSelect={onSelectPost}
                            isLocked={checkPostLocked(post)}
                            lockAudienceLabel={
                              !isPersonalSite && isDomainCommunityLocked
                                ? '已鎖定 · 限西門教師觀看'
                                : undefined
                            }
                            spotlightMode
                          />
                        </div>
                      </div>
                    ))}
                  </HorizontalCardTray>
                </div>
              )}

        {/* 02: 領域社群 — Unified HorizontalCardTray matching 01/03/04/05/06 */}
        {safeActiveChannel === 'journal' && (() => {
          const isCommunityLocked = !isPersonalSite && isDomainCommunityLocked;
          if (isCommunityLocked) {
            return (
              <div id="sec-journal">
                <div className="rounded-2xl px-4 sm:px-6 py-5 sm:py-6 bg-white border-2 border-[var(--site-primary)] ring-4 ring-[var(--site-primary-ring)] shadow-[0_18px_40px_-12px_rgba(30,58,138,0.24)] space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                      <span className="font-mono-tabular text-sm font-bold px-2.5 py-0.5 rounded-md bg-[var(--site-primary)] text-[var(--site-primary-contrast)] shadow-2xs">
                        {String(getSectionIndexNumber('journal')).padStart(2, '0')}
                      </span>
                      <h3 className="font-editorial text-xl sm:text-2xl font-bold text-stone-950">
                        {channelLabelOverrides?.journal || '領域社群'}
                      </h3>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 px-2.5 py-0.5 rounded bg-amber-50 border border-amber-200">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>已鎖定 · 限西門教師 @hmes.tp.edu.tw</span>
                      </span>
                    </div>

                    {onOpenDomainCommunity && (
                      <button
                        type="button"
                        onClick={onOpenDomainCommunity}
                        className="min-h-[34px] px-3 py-1 text-xs font-semibold text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>開啟領域社群專區頁面</span>
                        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#F7F4EE] border border-stone-200 px-5 py-7 sm:py-8 text-center space-y-4">
                    <div className="w-12 h-12 rounded-xl bg-white border border-amber-200 flex items-center justify-center mx-auto text-amber-800 shadow-2xs">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div className="space-y-1.5 max-w-xl mx-auto">
                      <h4 className="font-editorial text-lg sm:text-xl font-bold text-stone-950">
                        西門國小「領域社群」僅限校內教師登入瀏覽
                      </h4>
                      <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                        本專區收錄數學社群共備議程、公開觀議課教案紀錄與會議資料，已鎖定保護。請使用西門國小教師 Google 帳號（<span className="font-mono-tabular font-semibold text-stone-800">@hmes.tp.edu.tw</span>）登入或切換帳號後解鎖觀看。
                      </p>
                      {currentUserEmail && (
                        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 inline-block">
                          目前登入帳號（<span className="font-mono-tabular font-semibold">{currentUserEmail}</span>）非 @hmes.tp.edu.tw 西門教師信箱，仍可使用個人申請網站與一般功能。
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
                              ? '切換為西門教師帳號（@hmes.tp.edu.tw）'
                              : '登入西門教師帳號（@hmes.tp.edu.tw）'}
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
                          <span>開啟領域社群獨立頁面</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          }

          const hasSearchOrYearFilter =
            searchQuery.trim() !== '' || selectedYear !== '全部年度';
          const hasAnyJournalFilter =
            hasSearchOrYearFilter || selectedCategory !== '全部分類';
          const showSearchRow = isJournalSearchOpen || hasSearchOrYearFilter;

          const journalSubtitle = [
            selectedYear !== '全部年度' ? selectedYear : null,
            selectedCategory !== '全部分類' ? selectedCategory : null,
          ]
            .filter(Boolean)
            .join(' · ');

          const journalTopicChipsStrip = (
            <div
              ref={categoryBarRef}
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1"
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
                    className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 active:scale-[0.98] ${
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
          );

          const journalSearchPanel = showSearchRow ? (
            <form
              onSubmit={(e) => e.preventDefault()}
              className="bg-white border border-stone-200 rounded-xl p-1.5 flex flex-col sm:flex-row sm:items-center gap-1.5 shadow-2xs min-w-0"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  placeholder={`搜尋 ${posts.length} 篇文章、教案或作者...`}
                  aria-label="搜尋領域社群文章"
                  className="w-full h-9 pl-8 pr-2.5 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 bg-[#FBF9F5] rounded-lg border border-stone-200 focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] focus:bg-white min-w-0"
                />
              </div>
              <select
                id="academic-year-select"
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
                <label className="px-2 h-9 inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 cursor-pointer whitespace-nowrap shrink-0">
                  <input
                    type="checkbox"
                    checked={includeDrafts}
                    onChange={(e) => onToggleIncludeDrafts(e.target.checked)}
                    className="rounded border-stone-300 text-[var(--site-primary)] focus:ring-[var(--site-primary)]"
                  />
                  <span>顯示草稿</span>
                </label>
              )}
            </form>
          ) : null;

          const journalHeaderActions = (
            <>
              {!isPersonalSite && onOpenDomainCommunity && (
                <button
                  type="button"
                  onClick={onOpenDomainCommunity}
                  className="min-h-[34px] px-2.5 sm:px-3 py-1 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>開啟獨立專區</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
              {hasAnyJournalFilter && (
                <button
                  type="button"
                  onClick={() => {
                    onResetFilters();
                    setIsJournalSearchOpen(false);
                  }}
                  className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-stone-600 bg-white border border-stone-300/80 rounded-lg hover:text-[var(--site-primary)] hover:border-[var(--site-primary-border)] transition-colors whitespace-nowrap shrink-0"
                >
                  重設
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsJournalSearchOpen((prev) => !prev)}
                aria-expanded={showSearchRow}
                aria-label="搜尋與篩選年度"
                title="搜尋與篩選年度"
                className={`min-h-[34px] min-w-[34px] px-2 sm:px-2.5 py-1 text-xs font-medium rounded-lg border inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                  showSearchRow || hasSearchOrYearFilter
                    ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] font-semibold'
                    : 'bg-white text-stone-700 border-stone-300/80 hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)]'
                }`}
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {selectedYear !== '全部年度' ? selectedYear : '搜尋'}
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeViewMode(viewMode === 'list' ? 'swipe' : 'list')
                }
                aria-label={viewMode === 'list' ? '返回卡片檢視' : '切換目錄清單'}
                className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg border inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'list'
                    ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)]'
                    : 'bg-white text-stone-700 border-stone-300/80 hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)]'
                }`}
              >
                <List className="w-3.5 h-3.5 shrink-0" />
                <span>{viewMode === 'list' ? '卡片' : '目錄'}</span>
              </button>
            </>
          );

          const journalFooterSlot = (
            <div className="space-y-2.5">
              {journalSearchPanel}
              {journalTopicChipsStrip}
            </div>
          );

          const handleOpenJournalQuickSwipe = (cardIdx: number) => {
            const clickedPost = filteredPosts[cardIdx];
            const startIdx =
              fullOverviewDeck.allChannelOffsets.journalStartIdx ?? 0;
            let matchedGroupIdx = startIdx;
            let matchedCardIdx = 0;

            if (clickedPost) {
              const targetId = `post-${clickedPost.slug}-${
                clickedPost.rowIndex ?? clickedPost.publishedAt
              }`;
              for (
                let gi = startIdx;
                gi < fullOverviewDeck.groups.length;
                gi++
              ) {
                const g = fullOverviewDeck.groups[gi];
                if (!g.id.startsWith('all-journal-')) continue;
                const ci = g.cards.findIndex((c) => c.id === targetId);
                if (ci !== -1) {
                  matchedGroupIdx = gi;
                  matchedCardIdx = ci;
                  break;
                }
              }
            }

            onOpenQuickSwipeDeck(
              fullOverviewDeck.scopeLabel,
              fullOverviewDeck.groups,
              matchedGroupIdx,
              matchedCardIdx,
            );
          };

          return (
            <div id="sec-journal">
              {filteredPosts.length > 0 && viewMode !== 'list' ? (
                <HorizontalCardTray
                  sectionIndex={getSectionIndexNumber('journal')}
                  title={channelLabelOverrides?.journal || (isPersonalSite ? '教學專欄' : '領域社群')}
                  subtitle={journalSubtitle}
                  isActiveSection
                  onUserInteract={() => activateChannelFromInteract('journal')}
                  itemCount={filteredPosts.length}
                  itemUnitLabel="篇文章"
                  onOpenQuickSwipe={handleOpenJournalQuickSwipe}
                  headerActions={journalHeaderActions}
                  footerSlot={journalFooterSlot}
                >
                  {filteredPosts.map((post, idx) => (
                    <div
                      key={`${post.slug}-${post.rowIndex ?? idx}`}
                      className="w-[78vw] sm:w-[305px] lg:w-[325px] snap-start shrink-0 flex"
                    >
                      <div className="w-full flex flex-col">
                        <ArticleCard
                          post={post}
                          onSelect={onSelectPost}
                          isLocked={checkPostLocked(post)}
                        />
                      </div>
                    </div>
                  ))}
                </HorizontalCardTray>
              ) : (
                <div
                  className={`rounded-2xl px-3.5 sm:px-5 py-5 space-y-4 transition-all duration-300 ${
                    activeChannel === 'journal'
                      ? 'bg-white border-2 border-[var(--site-primary)] ring-4 ring-[var(--site-primary-ring)] shadow-[0_18px_40px_-12px_rgba(30,58,138,0.24)] opacity-100'
                      : 'bg-[#F5F2EB]/65 border border-stone-200/80 opacity-65 hover:opacity-95'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0">
                      <span
                        className={`font-mono-tabular text-sm font-bold ${
                          activeChannel === 'journal'
                            ? 'px-2.5 py-0.5 rounded-md bg-[var(--site-primary)] text-[var(--site-primary-contrast)] shadow-2xs'
                            : 'text-[var(--site-primary)]'
                        }`}
                      >
                        {String(getSectionIndexNumber('journal')).padStart(2, '0')}
                      </span>
                      <h3 className="font-editorial text-xl sm:text-2xl font-bold text-stone-950">
                        {channelLabelOverrides?.journal || (isPersonalSite ? '教學專欄' : '領域社群')}
                      </h3>
                      {activeChannel === 'journal' && (
                        <span className="text-[11px] font-bold tracking-wide px-2 py-0.5 rounded bg-[var(--site-primary-soft)] text-[var(--site-primary)]">
                          目前顯示
                        </span>
                      )}
                      <span className="text-xs font-mono-tabular text-stone-500">
                        共 {filteredPosts.length} 篇文章 · {journalSubtitle}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                      {journalHeaderActions}
                    </div>
                  </div>

                  {filteredPosts.length === 0 ? (
                    posts.length === 0 ? (
                      <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-4">
                        <BookOpen className="w-8 h-8 text-[var(--site-primary)] mx-auto" />
                        <h4 className="font-editorial text-lg font-medium text-stone-900">
                          此資料庫目前尚未建立文章
                        </h4>
                        <p className="text-sm text-stone-600 max-w-md mx-auto">
                          您的專屬試算表結構已就緒，現在可以立即撰寫第一篇領域社群文章，或透過管理後台批次匯入既有文章。
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={onOpenEditor}
                            className="px-4 py-2 text-xs font-medium text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] transition-colors"
                          >
                            立即新增第一篇文章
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
                      <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-3">
                        <BookOpen className="w-7 h-7 text-stone-400 mx-auto" />
                        <p className="text-sm text-stone-600">
                          找不到符合條件的領域社群文章。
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
                  ) : (
                    <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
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
                                分類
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
                                        <span>已鎖定 · 限校內教師</span>
                                      </span>
                                    ) : post.embedUrl ? (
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
                                      <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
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

                  {journalFooterSlot}
                </div>
              )}
            </div>
          );
        })()}

        {/* 個人教師班網 — Personal Site ClassBoard (聯絡簿 / 最新消息 / 行事曆 / 檔案下載) */}
        {safeActiveChannel === 'classboard' && (
          <div id="sec-classboard">
            <HorizontalCardTray
              sectionIndex={getSectionIndexNumber('classboard')}
              title={channelLabelOverrides?.classboard || '班網'}
              subtitle="聯絡簿 · 最新消息 · 行事曆 · 檔案下載"
              isActiveSection
              onUserInteract={() => activateChannelFromInteract('classboard')}
              itemCount={CLASSBOARD_CARDS.length}
              itemUnitLabel="個班務模組"
              onOpenQuickSwipe={(cardIdx) =>
                onOpenQuickSwipeDeck(
                  fullOverviewDeck.scopeLabel,
                  fullOverviewDeck.groups,
                  fullOverviewDeck.allChannelOffsets.classboardIdx ?? 0,
                  cardIdx,
                )
              }
              headerActions={
                <button
                  type="button"
                  onClick={() => onOpenClassBoard?.('聯絡簿')}
                  className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>開啟班級網頁</span>
                </button>
              }
            >
              {CLASSBOARD_CARDS.map((card) => {
                const catItems = classBoardItems.filter(
                  (i) => i.isPublished && i.category === card.id,
                );
                const latest = catItems[0];
                return (
                  <div
                    key={`classboard-card-${card.id}`}
                    className="w-[78vw] sm:w-[305px] lg:w-[325px] snap-start shrink-0 flex"
                  >
                    <article
                      onClick={() => onOpenClassBoard?.(card.id)}
                      className="group w-full h-full cursor-pointer bg-white border border-stone-300/85 rounded-xl overflow-hidden flex flex-col justify-between shadow-[0_2px_10px_rgba(28,25,23,0.05)] transition-all duration-200 ease-out hover:-translate-y-1 hover:border-[var(--site-primary-border)] hover:shadow-[0_14px_28px_-6px_rgba(28,25,23,0.14)] active:scale-[0.99]"
                    >
                      <div>
                        <div className="h-1 w-full bg-[var(--site-primary)]" />
                        <div className="p-5 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100 text-xs">
                            <span className="font-mono-tabular font-bold text-[var(--site-primary)] truncate">
                              {card.indexLabel}
                            </span>
                            <span className="font-mono-tabular text-stone-500 whitespace-nowrap shrink-0">
                              {catItems.length} 則公開資料
                            </span>
                          </div>

                          <div className="flex items-start gap-3">
                            <div className="w-9 h-9 rounded-lg bg-[#F7F4EE] border border-stone-200 flex items-center justify-center shrink-0 mt-0.5">
                              {renderInteractiveIcon(card.iconKey)}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="text-xs text-stone-500 truncate">
                                {card.kicker}
                              </div>
                              <h4 className="font-editorial text-[18px] font-bold text-stone-950 leading-[1.35] group-hover:text-[var(--site-primary)] transition-colors">
                                {card.title}
                              </h4>
                            </div>
                          </div>

                          <p className="text-sm text-stone-700 leading-[1.65] line-clamp-3">
                            {latest
                              ? `最新：${latest.title}${latest.summary ? ` — ${latest.summary}` : ''}`
                              : card.summary}
                          </p>
                        </div>
                      </div>

                      <div className="px-5 pb-5 pt-3 border-t border-stone-200/80 flex items-center justify-between gap-3 text-xs">
                        <span className="text-stone-500 truncate">
                          {latest ? latest.date : '尚未發布內容'}
                        </span>
                        <span className="font-semibold text-[var(--site-primary)] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                          <span>{card.actionLabel}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                        </span>
                      </div>
                    </article>
                  </div>
                );
              })}
            </HorizontalCardTray>
          </div>
        )}

        {/* 03: 教學資源 — Teaching Resources & Ebooks */}
        {safeActiveChannel === 'resources' && (
        <div id="sec-resources">
          {visibleResources.length > 0 ? (
            <HorizontalCardTray
              sectionIndex={getSectionIndexNumber('resources')}
              title="教學資源與電子書"
              subtitle="教案、學習單與全本電子書"
              isActiveSection
              onUserInteract={() => activateChannelFromInteract('resources')}
              accentTextClass="text-amber-800"
              accentBarClass="bg-amber-700"
              itemCount={visibleResources.length}
              itemUnitLabel="項資源"
              onOpenQuickSwipe={(cardIdx) =>
                onOpenQuickSwipeDeck(
                  fullOverviewDeck.scopeLabel,
                  fullOverviewDeck.groups,
                  fullOverviewDeck.allChannelOffsets.resourcesIdx ?? 0,
                  cardIdx,
                )
              }
              headerActions={
                <button
                  type="button"
                  onClick={() => onOpenResourcesHub()}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>開啟資源庫與電子書索引</span>
                </button>
              }
              footerSlot={
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                  {RESOURCE_GRADE_OPTIONS.map((opt) => {
                    const active = resourceGradeFilter === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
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
              {visibleResources.map((res) => renderResourceCard(res))}
            </HorizontalCardTray>
          ) : (
            <div
              className={`rounded-2xl px-3.5 sm:px-5 py-5 space-y-4 transition-all duration-300 ${
                activeChannel === 'resources'
                  ? 'bg-white border-2 border-[var(--site-primary)] ring-4 ring-[var(--site-primary-ring)] shadow-[0_18px_40px_-12px_rgba(28,25,23,0.16)] opacity-100'
                  : 'bg-[#F5F2EB]/65 border border-stone-200/80 opacity-65 hover:opacity-95'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`font-mono-tabular text-sm font-bold ${
                    activeChannel === 'resources'
                      ? 'px-2.5 py-0.5 rounded-md bg-amber-700 text-white shadow-2xs'
                      : 'text-amber-800'
                  }`}
                >
                  03
                </span>
                <h3 className="font-editorial text-xl sm:text-2xl font-bold text-stone-950">
                  教學資源與電子書
                </h3>
                {activeChannel === 'resources' && (
                  <span className="text-[11px] font-bold tracking-wide px-2 py-0.5 rounded bg-[var(--site-primary-soft)] text-amber-800">
                    目前顯示
                  </span>
                )}
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-3">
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
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                {RESOURCE_GRADE_OPTIONS.map((opt) => {
                  const active = resourceGradeFilter === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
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
            </div>
          )}
        </div>
        )}

        {/* 04: 檢測題庫 — Elementary Math Assessment Bank */}
        {safeActiveChannel === 'assessment' && (
        <div
          id="sec-assessment"
          className="space-y-4"
        >
          {publishedAssessmentQuestions.length === 0 ? (
            <div
              className={`rounded-2xl px-3.5 sm:px-5 py-5 space-y-4 transition-all duration-300 ${
                activeChannel === 'assessment'
                  ? 'bg-white border-2 border-[var(--site-primary)] ring-4 ring-[var(--site-primary-ring)] shadow-[0_18px_40px_-12px_rgba(28,25,23,0.16)] opacity-100'
                  : 'bg-[#F5F2EB]/65 border border-stone-200/80 opacity-65 hover:opacity-95'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`font-mono-tabular text-sm font-bold ${
                    activeChannel === 'assessment'
                      ? 'px-2.5 py-0.5 rounded-md bg-emerald-700 text-white shadow-2xs'
                      : 'text-emerald-800'
                  }`}
                >
                  04
                </span>
                <h3 className="font-editorial text-xl sm:text-2xl font-bold text-stone-950">
                  學力檢測互動題庫
                </h3>
                {activeChannel === 'assessment' && (
                  <span className="text-[11px] font-bold tracking-wide px-2 py-0.5 rounded bg-[var(--site-primary-soft)] text-emerald-800">
                    目前顯示
                  </span>
                )}
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-3">
                <ClipboardCheck className="w-7 h-7 text-stone-400 mx-auto" />
                <p className="text-sm text-stone-600">
                  目前尚無已發佈的測驗題目。
                </p>
              </div>
            </div>
          ) : assessmentGradeFilter === '全部年級' ? (
            <HorizontalCardTray
              sectionIndex={4}
              title="學力檢測互動題庫"
              subtitle={`同步分頁：${assessmentTabName}`}
              isActiveSection
              onUserInteract={() => activateChannelFromInteract('assessment')}
              accentTextClass="text-emerald-800"
              accentBarClass="bg-emerald-700"
              itemCount={assessmentGradeGroups.length + 1}
              itemUnitLabel="組練習卡片"
              onOpenQuickSwipe={(cardIdx) =>
                onOpenQuickSwipeDeck(
                  fullOverviewDeck.scopeLabel,
                  fullOverviewDeck.groups,
                  fullOverviewDeck.allChannelOffsets.assessmentIdx ?? 0,
                  cardIdx,
                )
              }
              headerActions={
                <button
                  type="button"
                  onClick={() => onOpenAssessmentBank(null)}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>進入互動題庫開始練習</span>
                </button>
              }
              footerSlot={
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                  <button
                    type="button"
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
              }
            >
              <div className="w-[78vw] sm:w-[305px] lg:w-[325px] snap-start shrink-0 flex">
                <article
                  onClick={() => onOpenAssessmentBank(null)}
                  className="group w-full h-full cursor-pointer bg-white border border-stone-300/85 rounded-xl overflow-hidden flex flex-col justify-between shadow-[0_2px_10px_rgba(28,25,23,0.05)] transition-all duration-200 ease-out hover:-translate-y-1 hover:border-[var(--site-primary-border)] hover:shadow-[0_14px_28px_-6px_rgba(28,25,23,0.14)] active:scale-[0.99]"
                >
                  <div>
                    <div className="h-1 w-full bg-emerald-700" />
                    <div className="p-5 space-y-2.5">
                      <div className="flex items-center justify-between pb-2 border-b border-stone-100 text-xs">
                        <span className="font-bold text-emerald-800">
                          全題庫綜合練習
                        </span>
                        <span className="font-mono-tabular text-stone-500">
                          共 {publishedAssessmentQuestions.length} 題
                        </span>
                      </div>
                      <h4 className="font-editorial text-[19px] font-bold text-stone-950 leading-[1.35] group-hover:text-[var(--site-primary)] transition-colors">
                        國小學力檢測跨年級互動挑戰
                      </h4>
                      <p className="text-sm text-stone-700 leading-[1.65] line-clamp-3">
                        涵蓋單選題與建構反應題，作答後立即獲得迷思診斷解析與錯題複習。
                      </p>
                    </div>
                  </div>
                  <div className="px-5 pb-5 pt-3 border-t border-stone-200/80 flex items-center justify-between text-xs">
                    <span className="text-stone-500">概念理解 · 情境應用</span>
                    <span className="font-semibold text-[var(--site-primary)] inline-flex items-center gap-1">
                      <span>立即練習</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </article>
              </div>

              {assessmentGradeGroups.map(({grade, items}) => {
                const sampleUnits = Array.from(
                  new Set(items.map((i) => i.unitTitle).filter(Boolean)),
                ).slice(0, 3);
                return (
                  <div
                    key={`assess-grade-${grade}`}
                    className="w-[78vw] sm:w-[305px] lg:w-[325px] snap-start shrink-0 flex"
                  >
                    <article
                      onClick={() => onOpenAssessmentBank(grade)}
                      className="group w-full h-full cursor-pointer bg-white border border-stone-300/85 rounded-xl overflow-hidden flex flex-col justify-between shadow-[0_2px_10px_rgba(28,25,23,0.05)] transition-all duration-200 ease-out hover:-translate-y-1 hover:border-[var(--site-primary-border)] hover:shadow-[0_14px_28px_-6px_rgba(28,25,23,0.14)] active:scale-[0.99]"
                    >
                      <div>
                        <div className="h-1 w-full bg-[var(--site-primary)]" />
                        <div className="p-5 space-y-2.5">
                          <div className="flex items-center justify-between pb-2 border-b border-stone-100 text-xs">
                            <span className="font-bold text-[var(--site-primary)]">
                              {grade}專區
                            </span>
                            <span className="font-mono-tabular text-stone-500">
                              {items.length} 題精選
                            </span>
                          </div>
                          <h4 className="font-editorial text-[19px] font-bold text-stone-950 leading-[1.35] group-hover:text-[var(--site-primary)] transition-colors">
                            {grade}數學學力檢測題庫
                          </h4>
                          <p className="text-sm text-stone-700 leading-[1.65] line-clamp-3">
                            {sampleUnits.length > 0
                              ? `精選單元：${sampleUnits.join('、')}等概念理解與實作檢測題組。`
                              : items[0]?.stem || '點擊進入年級互動練習與即時解析。'}
                          </p>
                        </div>
                      </div>
                      <div className="px-5 pb-5 pt-3 border-t border-stone-200/80 flex items-center justify-between text-xs">
                        <span className="text-stone-500">即時回饋 · 錯題複習</span>
                        <span className="font-semibold text-[var(--site-primary)] inline-flex items-center gap-1">
                          <span>練習 {grade}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </article>
                  </div>
                );
              })}
            </HorizontalCardTray>
          ) : (
            <div className="space-y-6">
              {assessmentCognitiveGroups.map(({level, items}, idx) => (
                <HorizontalCardTray
                  key={`${assessmentGradeFilter}-${level}`}
                  sectionIndex={4}
                  title={`${assessmentGradeFilter} · ${level}`}
                  subtitle={`同步分頁：${assessmentTabName}`}
                  isActiveSection={activeChannel === 'assessment' && idx === 0}
                  onUserInteract={() => activateChannelFromInteract('assessment')}
                  accentTextClass="text-emerald-800"
                  accentBarClass="bg-emerald-700"
                  itemCount={items.length}
                  itemUnitLabel="題可練習"
                  onOpenQuickSwipe={(cardIdx) =>
                    onOpenQuickSwipeDeck(
                      `${assessmentGradeFilter}檢測題庫 · 滑動快覽`,
                      assessmentCognitiveGroups.map((g) => ({
                        id: `assess-cog-${assessmentGradeFilter}-${g.level}`,
                        topic: `${assessmentGradeFilter} · ${g.level}`,
                        accentBarClass: 'bg-emerald-700',
                        accentTextClass: 'text-emerald-800',
                        cards: g.items.map((q, qIdx) => ({
                          id: `assess-${q.id}`,
                          accentBarClass: 'bg-emerald-700',
                          accentTextClass: 'text-emerald-800',
                          categoryLabel: `${q.grade} · ${q.domainTopic}`,
                          metaPrimary: q.unitTitle || '數學素養評量',
                          metaSecondary: `${
                            q.questionType === 'single-choice'
                              ? '單選題'
                              : '建構反應題'
                          } · ${q.cognitiveLevel}`,
                          title: `第 ${qIdx + 1} 題｜${q.stem}`,
                          summary: q.hint
                            ? `解題提示：${q.hint}`
                            : '點擊「前往作答練習」進入互動試題作答與即時解析診斷。',
                          footerLeft: `難度：${q.difficulty} · ${q.author}`,
                          actionLabel: '前往作答練習',
                          coverImageUrl: q.imageUrl || undefined,
                          onAction: () => onOpenAssessmentBank(q.grade, q.id),
                        })),
                      })),
                      idx,
                      cardIdx,
                    )
                  }
                  headerActions={
                    idx === 0 ? (
                      <button
                        type="button"
                        onClick={() => onOpenAssessmentBank(assessmentGradeFilter)}
                        className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>練習 {assessmentGradeFilter}</span>
                      </button>
                    ) : undefined
                  }
                >
                  {items.map((q, qIdx) => renderAssessmentQuestionCard(q, qIdx))}
                </HorizontalCardTray>
              ))}

              {/* Inline Grade Filter Strip for filtered cognitive view */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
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
            </div>
          )}
        </div>
        )}

        {/* 05: 互動專題 — Ximen Scratch Interactive Topics */}
        {safeActiveChannel === 'ximen' && (
        <div id="sec-ximen">
          <HorizontalCardTray
            sectionIndex={5}
            title="百年西門 Scratch 舞台秀互動學習網"
            subtitle="401–404 年段實作資源"
            isActiveSection
            onUserInteract={() => activateChannelFromInteract('ximen')}
            accentTextClass="text-sky-800"
            accentBarClass="bg-sky-700"
            itemCount={XIMEN_CARDS.length}
            itemUnitLabel="個功能模組"
            onOpenQuickSwipe={(cardIdx) =>
              onOpenQuickSwipeDeck(
                fullOverviewDeck.scopeLabel,
                fullOverviewDeck.groups,
                fullOverviewDeck.allChannelOffsets.ximenIdx ?? 0,
                cardIdx,
              )
            }
            headerActions={
              <>
                <button
                  type="button"
                  onClick={() => onOpenXimenStage('map')}
                  className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                >
                  {isXimenLocked ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <MonitorPlay className="w-3.5 h-3.5" />
                  )}
                  <span>{isXimenLocked ? '已鎖定・請登入' : '開啟學習網'}</span>
                </button>
                {!isXimenLocked && (
                  <a
                    href="./ximen-scratch.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0"
                  >
                    <span>獨立分頁</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </>
            }
          >
            {XIMEN_CARDS.map((card) =>
              renderInteractiveStageCard(
                card,
                isXimenLocked,
                () => onOpenXimenStage(card.id),
                '百年西門 Scratch',
              ),
            )}
          </HorizontalCardTray>
        </div>
        )}

        {/* 06: 403 班網 — Class 403 Website */}
        {safeActiveChannel === 'class403' && (
        <div id="sec-class403">
          <HorizontalCardTray
            sectionIndex={6}
            title="403 班級網站與互動聯絡簿"
            subtitle="Pes Class 115 · 分機 5207"
            isActiveSection
            onUserInteract={() => activateChannelFromInteract('class403')}
            itemCount={CLASS403_CARDS.length}
            itemUnitLabel="項班務系統"
            onOpenQuickSwipe={(cardIdx) =>
              onOpenQuickSwipeDeck(
                fullOverviewDeck.scopeLabel,
                fullOverviewDeck.groups,
                fullOverviewDeck.allChannelOffsets.class403Idx ?? 0,
                cardIdx,
              )
            }
            headerActions={
              <>
                <button
                  type="button"
                  onClick={() => onOpenClass403Stage('agenda')}
                  className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                >
                  {isClass403Locked ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <GraduationCap className="w-3.5 h-3.5" />
                  )}
                  <span>{isClass403Locked ? '已鎖定・請登入' : '開啟 403 班網'}</span>
                </button>
                {!isClass403Locked && (
                  <a
                    href="./class-403.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0"
                  >
                    <span>獨立分頁</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </>
            }
          >
            {CLASS403_CARDS.map((card) =>
              renderInteractiveStageCard(
                card,
                isClass403Locked,
                () => onOpenClass403Stage(card.id),
                '403 班級網站',
              ),
            )}
          </HorizontalCardTray>
        </div>
        )}

              {/* Subtle Institutional Footer at bottom of final card (or scroll tail) */}
              {!nextChannelMeta && bottomFooterSlot}
            </div>
          </div>
        </div>

        {/* Physical Card-Stack Backing Layers + Bottom Card-Deck Switcher */}
        <div className="shrink-0 pt-1">
          {nextChannelMeta && (
            <div aria-hidden="true" className="pointer-events-none select-none mb-1.5">
              <div className="h-2 mx-3 sm:mx-6 rounded-b-xl border-x border-b border-stone-300/80 bg-[#F4EFE6]" />
              <div className="h-1.5 mx-6 sm:mx-12 rounded-b-xl border-x border-b border-stone-200/80 bg-[#EAE3D5]/75" />
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-0.5">
            {prevChannelMeta ? (
              <button
                type="button"
                onClick={() => stepChannelBy(-1)}
                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white border border-stone-300/80 rounded-xl hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0 active:scale-[0.97]"
              >
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">上一張：{prevChannelMeta.label}</span>
                <span className="sm:hidden">上一張</span>
              </button>
            ) : (
              <span className="text-[11px] font-medium text-stone-400 px-1 whitespace-nowrap">
                第 1 張
              </span>
            )}

            {/* Center Vertical-Card Progress Dots & Live Position */}
            <div className="flex items-center gap-2 min-w-0">
              <div
                className="flex items-center gap-1.5"
                role="tablist"
                aria-label="主頁卡片進度切換"
              >
                {sectionDescriptors.map((sec, idx) => {
                  const isAct = idx === activeDeckIdx;
                  return (
                    <button
                      key={`deck-dot-${sec.channel}`}
                      type="button"
                      onClick={() => scrollToChannel(sec.channel)}
                      aria-label={`跳至第 ${idx + 1} 張：${sec.label}`}
                      aria-selected={isAct}
                      title={`${String(idx + 1).padStart(2, '0')} · ${sec.label}`}
                      className="py-1.5 px-0.5 flex items-center focus-visible:outline-none"
                    >
                      <span
                        className={`block h-2 rounded-full transition-all duration-200 ${
                          isAct
                            ? 'w-7 bg-[var(--site-primary)]'
                            : 'w-2 bg-stone-300 hover:bg-stone-400'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] font-mono-tabular text-stone-500 whitespace-nowrap shrink-0">
                {String(activeDeckIdx + 1).padStart(2, '0')}/
                {String(sectionDescriptors.length).padStart(2, '0')}
              </span>
            </div>

            {nextChannelMeta ? (
              <button
                type="button"
                onClick={() => stepChannelBy(1)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-xl inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0 active:scale-[0.97] ${
                  dragEdgeHint === 'next-ready'
                    ? 'bg-[var(--site-primary-hover)] text-[var(--site-primary-contrast)] ring-2 ring-[var(--site-primary-ring)] scale-[1.03] shadow-sm'
                    : dragEdgeHint === 'next'
                      ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] shadow-xs'
                      : 'text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)]'
                }`}
              >
                <span>
                  {dragEdgeHint === 'next-ready'
                    ? `放開切換：${nextChannelMeta.label}`
                    : `下一張：${nextChannelMeta.label}`}
                </span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => scrollToChannel(sectionDescriptors[0]?.channel || 'journal')}
                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-xl hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0 active:scale-[0.97]"
              >
                <ArrowUp className="w-3.5 h-3.5 shrink-0" />
                <span>回到第 1 張</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
