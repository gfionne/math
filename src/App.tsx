/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {User} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellRing,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileDown,
  Globe,
  Lock,
  Maximize2,
  Megaphone,
  Move,
  PenTool,
  Pin,
  QrCode,
  Sheet,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  UserCheck,
  X,
} from 'lucide-react';
import type {AudioOrganizedPayload} from './components/AudioOrganizerModal';
import {ConfirmActionModal} from './components/ConfirmActionModal';
import type {
  Class403Tab,
  InteractiveStageTab,
  XimenScratchTab,
} from './components/InteractiveEmbedModal';
import type {ScratchShowcaseItem} from './components/ScratchShowcaseGrid';
import {
  PORTAL_MAJOR_CHANNELS,
  PortalChannelShowcase,
  PortalMajorChannel,
} from './components/PortalChannelShowcase';
import type {DrawerTab} from './components/SheetsCmsDrawer';

const AdminSiteRequestsModal = lazy(() =>
  import('./components/AdminSiteRequestsModal').then((m) => ({
    default: m.AdminSiteRequestsModal,
  })),
);
const ArticleDeckModal = lazy(() =>
  import('./components/ArticleDeckModal').then((m) => ({
    default: m.ArticleDeckModal,
  })),
);
const ArticleReaderModal = lazy(() =>
  import('./components/ArticleReaderModal').then((m) => ({
    default: m.ArticleReaderModal,
  })),
);
const AudioOrganizerModal = lazy(() =>
  import('./components/AudioOrganizerModal').then((m) => ({
    default: m.AudioOrganizerModal,
  })),
);
const ClassBoardModal = lazy(() =>
  import('./components/ClassBoardModal').then((m) => ({
    default: m.ClassBoardModal,
  })),
);
const InteractiveEmbedModal = lazy(() =>
  import('./components/InteractiveEmbedModal').then((m) => ({
    default: m.InteractiveEmbedModal,
  })),
);
const MeetingCheckinModal = lazy(() =>
  import('./components/MeetingCheckinModal').then((m) => ({
    default: m.MeetingCheckinModal,
  })),
);
const MeetingMinutesModal = lazy(() =>
  import('./components/MeetingMinutesModal').then((m) => ({
    default: m.MeetingMinutesModal,
  })),
);
const PresentationModeModal = lazy(() =>
  import('./components/PresentationModeModal').then((m) => ({
    default: m.PresentationModeModal,
  })),
);
const PostEditorModal = lazy(() =>
  import('./components/PostEditorModal').then((m) => ({
    default: m.PostEditorModal,
  })),
);
const SchoolAccessModal = lazy(() =>
  import('./components/SchoolAccessModal').then((m) => ({
    default: m.SchoolAccessModal,
  })),
);
const SheetsCmsDrawer = lazy(() =>
  import('./components/SheetsCmsDrawer').then((m) => ({
    default: m.SheetsCmsDrawer,
  })),
);
const StandaloneParentCheckinPage = lazy(() =>
  import('./components/StandaloneParentCheckinPage').then((m) => ({
    default: m.StandaloneParentCheckinPage,
  })),
);
const StandaloneTeacherProxyPage = lazy(() =>
  import('./components/StandaloneTeacherProxyPage').then((m) => ({
    default: m.StandaloneTeacherProxyPage,
  })),
);
const TeachingResourcesHubModal = lazy(() =>
  import('./components/TeachingResourcesHubModal').then((m) => ({
    default: m.TeachingResourcesHubModal,
  })),
);
const InteractiveTopicsHubModal = lazy(() =>
  import('./components/InteractiveTopicsHubModal').then((m) => ({
    default: m.InteractiveTopicsHubModal,
  })),
);
const AssessmentBankModal = lazy(() =>
  import('./components/AssessmentBankModal').then((m) => ({
    default: m.AssessmentBankModal,
  })),
);
const DomainCommunityModal = lazy(() =>
  import('./components/DomainCommunityModal').then((m) => ({
    default: m.DomainCommunityModal,
  })),
);
const EbookViewerModal = lazy(() =>
  import('./components/EbookViewerModal').then((m) => ({
    default: m.EbookViewerModal,
  })),
);
const AiGuideCompanionModal = lazy(() =>
  import('./components/AiGuideCompanionModal').then((m) => ({
    default: m.AiGuideCompanionModal,
  })),
);
import {
  buildGuideCatalog,
  GuideTargetRef,
} from './utils/aiGuideCatalog';
import {buildResourceDeckPost} from './utils/publicDecks';
import {
  enrichTeachingResourceMetadata,
  journalPostToEbookResource,
} from './utils/ebookToc';
import {updateDynamicFavicon} from './utils/dynamicFavicon';
import {AiRobotAvatarIcon} from './components/AiRobotAvatarIcon';
import {PesMathBrandMark} from './components/PesMathBrandMark';
import {RichInlineText, stripRichInlineText} from './utils/richInlineText';
import {
  groupPostsByTopic,
  isPostLocked,
  normalizeAcademicYear,
  parseCategories,
} from './utils/postFormatting';
import {
  DEFAULT_PUBLIC_SHEET_ID,
  DEFAULT_PUBLIC_SHEET_TAB,
  DEFAULT_SITE_PRIMARY_COLOR,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_SITE_TEMPLATE,
  deriveSiteThemeTokens,
  getSiteTemplateDefinition,
  INITIAL_SITE_SETTINGS,
  normalizeHexColor,
  normalizeSiteTemplate,
  saveSiteConfig,
} from './config/siteConfig';
import firebaseConfig from '../firebase-applet-config.json';
import {ACADEMIC_YEAR_OPTIONS, SEED_POSTS} from './data/seedPosts';
import {
  buildStarterClassBoardItems,
  buildStarterTeacherPosts,
} from './data/seedClassBoard';
import {
  formatResourceGradeBand,
  SEED_TEACHING_RESOURCES,
} from './data/seedResources';
import {
  extractScratchProjectsFromTopic,
  isScratchOrTurboWarpUrl,
  normalizeInteractiveTopicEmbedUrl,
  SEED_INTERACTIVE_TOPICS,
} from './data/seedInteractiveTopics';
import {SEED_ASSESSMENT_QUESTIONS} from './data/seedAssessments';
import {
  auth,
  checkIsTeacherAdmin,
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  isHmesStudentEmail,
  isOwnerAdminEmail,
  isSchoolMemberAuthorized,
  isXimenTeacherAuthorized,
  logout,
  schoolGoogleSignIn,
  studentGoogleSignIn,
  ximenTeacherGoogleSignIn,
} from './services/googleAuth';
import {
  DriveUploadResult,
  resolveTeachingResourcesDriveFolder,
  uploadTeachingResourceFileToDrive,
} from './services/driveUpload';
import {
  saveSharedSiteConfig,
  subscribeSharedSiteConfig,
} from './services/firestoreSync';
import {
  buildDirectCheckinUrl,
  compareMeetingsByUrgency,
  getMeetingAnnouncementWindowState,
  getMeetingCheckinCountdown,
  getMeetingCheckinWindowState,
  getMeetingNotificationUrgency,
  isUserAssignedToMeetingRoster,
  MeetingAnnouncement,
  MeetingCheckin,
  MeetingSession,
  MeetingTenantScope,
  subscribeMeetingAnnouncements,
  subscribeMeetingRosters,
  subscribeMeetings,
  subscribeMyCheckins,
  subscribeParentMeetings,
  syncMeetingAnnouncementFromSession,
} from './services/meetingCheckinDb';
import {navigateToStandaloneParentCheckin} from './utils/parentCheckinHelpers';
import {
  appendClassBoardItemToSheet,
  CLASS_BOARD_HEADERS,
  classBoardItemToRow,
  DEFAULT_CLASS_BOARD_TAB_NAME,
  deleteClassBoardItemFromSheet,
  ensureClassBoardTabExists,
  fetchClassBoardFromPublicGviz,
  fetchClassBoardFromSheetsApi,
  findClassBoardTab,
  readLocalClassBoardCache,
  updateClassBoardItemInSheet,
  writeLocalClassBoardCache,
} from './services/classBoardDb';
import {
  appendResourceToSheet,
  batchAppendResourcesToSheet,
  deleteResourceFromSheet,
  ensureResourcesTabExists,
  fetchResourcesFromPublicGviz,
  fetchResourcesFromSheetsApi,
  findResourcesTab,
  readLocalResourcesCache,
  updateResourceInSheet,
  writeLocalResourcesCache,
} from './services/resourcesDb';
import {
  appendInteractiveTopicToSheet,
  batchAppendInteractiveTopicsToSheet,
  deleteInteractiveTopicFromSheet,
  ensureInteractiveTopicsTabExists,
  fetchInteractiveTopicsFromPublicGviz,
  fetchInteractiveTopicsFromSheetsApi,
  findInteractiveTopicsTab,
  readLocalInteractiveTopicsCache,
  updateInteractiveTopicInSheet,
  writeLocalInteractiveTopicsCache,
} from './services/interactiveTopicsDb';
import {
  appendAssessmentQuestionToSheet,
  batchAppendAssessmentQuestionsToSheet,
  DEFAULT_ASSESSMENT_TAB_NAME,
  deleteAssessmentQuestionFromSheet,
  ensureAssessmentTabExists,
  fetchAssessmentFromPublicGviz,
  fetchAssessmentFromSheetsApi,
  findAssessmentTab,
  readLocalAssessmentsCache,
  readSelectedAssessmentTabPreference,
  updateAssessmentQuestionInSheet,
  writeLocalAssessmentsCache,
  writeSelectedAssessmentTabPreference,
} from './services/assessmentDb';
import {
  appendPostToSheet,
  createAndSeedJournalSheet,
  createAndSeedTeacherSiteSheet,
  deletePostFromSheet,
  fetchPostsFromPublicGviz,
  fetchPostsFromSheetsApi,
  fetchSiteSettingsFromPublicGviz,
  fetchSiteSettingsFromSheetsApi,
  fetchSpreadsheetMeta,
  saveSiteSettingsToSheet,
  updatePostInSheet,
} from './services/sheetsDb';
import {
  buildTeacherSiteUrl,
  DEFAULT_TEACHER_SITE_CHANNELS,
  markTeacherNotificationRead,
  saveTeacherSiteConfig,
  submitTeacherSiteRequest,
  subscribeAllSiteRequestsForAdmin,
  subscribeMyTeacherNotifications,
  subscribeMyTeacherSite,
  subscribeMyTeacherSiteRequest,
  subscribeTeacherSiteBySlug,
} from './services/teacherSitesDb';
import {
  deleteArticleDeckFromCloud,
  saveArticleDeckToCloud,
  setArticleDeckPublicToCloud,
  subscribeArticleDecks,
} from './services/articleDecksDb';
import type {
  AudienceStyle,
  GeneratedArticleDeck,
  SlideCountMode,
} from './utils/slideDeckExport';
import {
  AssessmentQuestion,
  ClassBoardCategory,
  ClassBoardItem,
  ConfirmActionState,
  DataSourceMode,
  InteractiveTopic,
  JournalPost,
  ResourceGradeBand,
  SavedArticleDeck,
  SignatureStorageConfig,
  SiteSettings,
  SiteTemplateId,
  SpotlightEntry,
  SpreadsheetMeta,
  TeacherSiteConfig,
  TeacherSiteEnabledChannels,
  TeacherSiteNotification,
  TeacherSiteRequest,
  TeachingResource,
} from './types/journal';

const SEED_LITERACY_QUESTIONS = SEED_ASSESSMENT_QUESTIONS.filter((sq) =>
  Boolean(sq.isLiteracy),
);
const SEED_LITERACY_ID_SET = new Set(SEED_LITERACY_QUESTIONS.map((sq) => sq.id));

function mergeBuiltInLiteracyQuestions(
  items: AssessmentQuestion[],
  dismissedIds?: Set<string>,
): AssessmentQuestion[] {
  if (items.length === 0) return items;
  const hasAnySeedLiteracy = items.some((item) =>
    SEED_LITERACY_ID_SET.has(item.id),
  );
  if (hasAnySeedLiteracy) {
    return items.map((item) =>
      SEED_LITERACY_ID_SET.has(item.id) && item.isLiteracy === undefined
        ? {...item, isLiteracy: true}
        : item,
    );
  }
  const extraLiteracy = dismissedIds
    ? SEED_LITERACY_QUESTIONS.filter((sq) => !dismissedIds.has(sq.id))
    : SEED_LITERACY_QUESTIONS;
  return extraLiteracy.length > 0 ? [...items, ...extraLiteracy] : items;
}

const BUILT_IN_MERGED_RESOURCE_IDS = new Set([
  'res-competency-assessment-examples-ebook',
  'res-math-picture-book-2020-ebook',
  'res-foundational-math-2019-ebook',
  'res-take10-math-2018-ebook',
  'res-1151019-pes-open-class',
  'res-steam-teaching-methods-2026',
  'res-aigc-to-xr-steam-2026',
  'res-steam-science-programming-2026',
  'res-google-ai-tools-luo-2026',
  'res-ntue-lecture-1131128',
]);
const BUILT_IN_MERGED_RESOURCES = SEED_TEACHING_RESOURCES.filter((res) =>
  BUILT_IN_MERGED_RESOURCE_IDS.has(res.id),
);

function mergeBuiltInTeachingResources(
  items: TeachingResource[],
  dismissedIds?: Set<string>,
): TeachingResource[] {
  if (items.length === 0) return items;
  const enrichedItems = items.map(enrichTeachingResourceMetadata);
  const existingIds = new Set(enrichedItems.map((item) => item.id));
  const existingNormalizedTitles = new Set(
    enrichedItems.map((item) => item.title.replace(/\s+/g, '').toLowerCase()),
  );
  const extraBuiltIn = BUILT_IN_MERGED_RESOURCES.filter((seedItem) => {
    if (dismissedIds?.has(seedItem.id)) return false;
    if (existingIds.has(seedItem.id)) return false;
    const normalizedTitle = seedItem.title.replace(/\s+/g, '').toLowerCase();
    if (existingNormalizedTitles.has(normalizedTitle)) return false;
    return true;
  });
  return extraBuiltIn.length > 0
    ? [...enrichedItems, ...extraBuiltIn]
    : enrichedItems;
}

const SchoolEmblemIcon: React.FC<{className?: string}> = ({
  className = 'w-3.5 h-3.5',
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M10 2.2v3.1M10 2.4l3.2 1-3.2 1"
      stroke="#D97706"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M3.5 9.2 10 5.4l6.5 3.8"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M5 9.2v7.3h10V9.2M2.5 16.5h15"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="10" cy="10.2" r="1.25" fill="currentColor" />
    <path
      d="M8.6 16.5v-2.8a1.4 1.4 0 0 1 2.8 0v2.8"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </svg>
);

const PUBLIC_SHEET_STORAGE_KEY = 'pesmath_public_sheet_id';
const HIDDEN_OFFICIAL_ASSETS_STORAGE_KEY =
  'pesmath_ximen_hidden_official_assets_v1';

function readLocalHiddenOfficialAssetIds(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_OFFICIAL_ASSETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((id): id is string => typeof id === 'string');
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function MainKnowledgeBaseApp() {
  // Multi-Tenant Personal Site Route State (?site=<siteSlug>)
  const [activeSiteSlug, setActiveSiteSlug] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('site');
    return raw ? raw.trim().toLowerCase() || null : null;
  });
  const [activeTeacherSite, setActiveTeacherSite] =
    useState<TeacherSiteConfig | null>(null);
  const [isLoadingTeacherSite, setIsLoadingTeacherSite] = useState(() =>
    Boolean(
      typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('site'),
    ),
  );
  const [siteNotFound, setSiteNotFound] = useState(false);
  const [mySiteRequest, setMySiteRequest] = useState<TeacherSiteRequest | null>(
    null,
  );
  const [mySite, setMySite] = useState<TeacherSiteConfig | null>(null);
  const [mySiteNotifications, setMySiteNotifications] = useState<
    TeacherSiteNotification[]
  >([]);
  const [copiedNotifSiteUrlId, setCopiedNotifSiteUrlId] = useState<
    string | null
  >(null);
  const [pendingSiteRequestsCount, setPendingSiteRequestsCount] = useState(0);
  const [isAdminSiteRequestsOpen, setIsAdminSiteRequestsOpen] = useState(false);

  // ClassBoard State (for Personal Teacher Sites)
  const [classBoardItems, setClassBoardItems] = useState<ClassBoardItem[]>([]);
  const [classBoardTabName, setClassBoardTabName] = useState<string>(
    DEFAULT_CLASS_BOARD_TAB_NAME,
  );
  const [hasClassBoardTab, setHasClassBoardTab] = useState(false);
  const [isClassBoardOpen, setIsClassBoardOpen] = useState(false);
  const [classBoardInitialTab, setClassBoardInitialTab] =
    useState<ClassBoardCategory>('聯絡簿');

  // Data & Source State
  const [posts, setPosts] = useState<JournalPost[]>(SEED_POSTS);
  const [dataSourceMode, setDataSourceMode] = useState<DataSourceMode>('seed');
  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMeta | null>(null);
  const [publicSheetId, setPublicSheetId] = useState<string>('');
  const [publicTabName, setPublicTabName] = useState<string | undefined>(
    undefined,
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(() => {
    try {
      localStorage.removeItem('pesmath_site_settings');
    } catch {
      // Ignore storage error
    }
    return INITIAL_SITE_SETTINGS;
  });
  const [previewPrimaryColor, setPreviewPrimaryColor] = useState<string | null>(
    null,
  );
  const [previewSiteTemplate, setPreviewSiteTemplate] =
    useState<SiteTemplateId | null>(null);
  const [previewFooterDraft, setPreviewFooterDraft] = useState<{
    footerTitle?: string;
    footerCopyright?: string;
    footerContactEmail?: string;
    footerExtraNote?: string;
  } | null>(null);
  const activeSiteTemplateId = normalizeSiteTemplate(
    previewSiteTemplate || siteSettings.siteTemplate,
    DEFAULT_SITE_TEMPLATE,
  );
  const activeTemplateDef = useMemo(
    () => getSiteTemplateDefinition(activeSiteTemplateId),
    [activeSiteTemplateId],
  );
  const activeThemeTokens = useMemo(
    () =>
      deriveSiteThemeTokens(
        previewPrimaryColor || siteSettings.sitePrimaryColor,
        activeTemplateDef.isDark,
      ),
    [
      previewPrimaryColor,
      siteSettings.sitePrimaryColor,
      activeTemplateDef.isDark,
    ],
  );
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.siteTemplate = activeTemplateDef.id;
    root.style.setProperty('--site-primary', activeThemeTokens.primary);
    root.style.setProperty('--site-primary-text', activeThemeTokens.primaryText);
    root.style.setProperty('--site-primary-hover', activeThemeTokens.hover);
    root.style.setProperty('--site-primary-deep', activeThemeTokens.deep);
    root.style.setProperty(
      '--site-primary-contrast',
      activeThemeTokens.contrastText,
    );
    root.style.setProperty('--site-primary-soft', activeThemeTokens.soft);
    root.style.setProperty(
      '--site-primary-soft-strong',
      activeThemeTokens.softStrong,
    );
    root.style.setProperty('--site-primary-tint', activeThemeTokens.softTintBg);
    root.style.setProperty('--site-primary-border', activeThemeTokens.border);
    root.style.setProperty('--site-primary-ring', activeThemeTokens.ring);

    root.style.setProperty('--site-bg', activeTemplateDef.bg);
    root.style.setProperty(
      '--site-bg-translucent',
      activeTemplateDef.bgTranslucent,
    );
    root.style.setProperty('--site-surface', activeTemplateDef.surface);
    root.style.setProperty('--site-surface-alt', activeTemplateDef.surfaceAlt);
    root.style.setProperty(
      '--site-surface-hover',
      activeTemplateDef.surfaceHover,
    );
    root.style.setProperty('--site-hero-bg', activeTemplateDef.heroBg);
    root.style.setProperty('--site-border', activeTemplateDef.border);
    root.style.setProperty('--site-card-border', activeTemplateDef.cardBorder);
    root.style.setProperty('--site-divider', activeTemplateDef.divider);
    root.style.setProperty('--site-ink', activeTemplateDef.ink);
    root.style.setProperty(
      '--site-ink-secondary',
      activeTemplateDef.inkSecondary,
    );
    root.style.setProperty('--site-ink-muted', activeTemplateDef.inkMuted);
    root.style.setProperty(
      '--site-font-display',
      activeTemplateDef.fontDisplay,
    );
    root.style.setProperty('--site-font-body', activeTemplateDef.fontBody);
    root.style.setProperty(
      '--site-card-radius',
      activeTemplateDef.cardRadius,
    );
    root.style.setProperty(
      '--site-panel-radius',
      activeTemplateDef.panelRadius,
    );
    root.style.setProperty(
      '--site-card-accent-h',
      activeTemplateDef.cardAccentHeight,
    );
    root.style.setProperty(
      '--site-card-shadow',
      activeTemplateDef.cardShadow,
    );

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute(
        'content',
        activeTemplateDef.isDark ? activeTemplateDef.bg : activeThemeTokens.primary,
      );
    }
  }, [activeThemeTokens, activeTemplateDef]);
  const lastCloudSheetKeyRef = useRef<string>('');
  const lastPersonalSheetKeyRef = useRef<string>('');
  const hasCloudSiteConfigRef = useRef<boolean>(false);
  const isPersonalSiteRef = useRef<boolean>(false);
  const lastFocusRefreshRef = useRef<number>(0);

  // Auth State (Access token kept strictly in memory via googleAuth.ts)
  const [user, setUser] = useState<User | null>(null);
  const [isTeacherAdmin, setIsTeacherAdmin] = useState(false);
  const [hasAccessToken, setHasAccessToken] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [galleryAuthError, setGalleryAuthError] = useState<string | null>(null);
  const [hiddenOfficialAssetIds, setHiddenOfficialAssetIds] = useState<string[]>(
    () => readLocalHiddenOfficialAssetIds(),
  );

  // Filter & View State
  const [activePortalChannel, setActivePortalChannel] =
    useState<PortalMajorChannel>('all');
  const [channelJumpRequest, setChannelJumpRequest] = useState<{
    channel: PortalMajorChannel;
    nonce: number;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedYear, setSelectedYear] = useState<string>('全部年度');
  const [selectedCategory, setSelectedCategory] = useState<string>('全部分類');
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('cards');
  const [includeDrafts, setIncludeDrafts] = useState(false);

  const [resourceGradeFilter, setResourceGradeFilter] = useState<
    '全部年段' | ResourceGradeBand
  >('全部年段');
  const [assessmentGradeFilter, setAssessmentGradeFilter] =
    useState<string>('全部年級');

  // Modals & Drawers
  const [activePost, setActivePost] = useState<JournalPost | null>(null);
  const [interactiveStage, setInteractiveStage] = useState<{
    isOpen: boolean;
    url: string;
    htmlCode?: string;
    scratchProjects?: ScratchShowcaseItem[];
    shareUrl?: string;
    title: string;
    initialTab: InteractiveStageTab;
  }>({
    isOpen: false,
    url: './ximen-scratch.html',
    title: '百年西門 Scratch 舞台秀互動學習網',
    initialTab: 'map',
  });
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerInitialTab, setDrawerInitialTab] = useState<DrawerTab>('sheets');
  const [drawerFocusSection, setDrawerFocusSection] = useState<'footer' | null>(null);
  const [postEditorState, setPostEditorState] = useState<{
    isOpen: boolean;
    initialPost: JournalPost | null;
    isNew: boolean;
  }>({
    isOpen: false,
    initialPost: null,
    isNew: true,
  });
  const [audioOrganizerState, setAudioOrganizerState] = useState<{
    isOpen: boolean;
    target: 'post' | 'resource';
  }>({
    isOpen: false,
    target: 'post',
  });
  const [externalAudioDraft, setExternalAudioDraft] = useState<{
    nonce: number;
    title: string;
    category: string;
    summary: string;
    contentMarkdown: string;
  } | null>(null);
  const [externalAudioResourceDraft, setExternalAudioResourceDraft] = useState<{
    nonce: number;
    title: string;
    summary: string;
    contentMarkdown: string;
    topicTags: string;
    resourceType?: '自製教案 / 學習單' | '數位互動工具' | '電子書' | '研習心得筆記' | '公開好站精選';
  } | null>(null);
  const [isSavingPost, setIsSavingPost] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmActionState | null>(
    null,
  );
  const [schoolAccessPrompt, setSchoolAccessPrompt] = useState<{
    isOpen: boolean;
    reasonTitle?: string;
    reasonDescription?: string;
    focusSiteApplication?: boolean;
    requireXimenDomain?: boolean;
  }>({isOpen: false});
  const [meetingCheckinState, setMeetingCheckinState] = useState<{
    isOpen: boolean;
    linkedPostSlug?: string;
    audienceMode?: 'parent' | 'teacher';
    meetingId?: string;
  }>({isOpen: false});
  const [liveTeacherSessions, setLiveTeacherSessions] = useState<
    MeetingSession[]
  >([]);
  const [liveParentSessions, setLiveParentSessions] = useState<
    MeetingSession[]
  >([]);
  const [publicMeetingAnnouncements, setPublicMeetingAnnouncements] = useState<
    MeetingAnnouncement[]
  >([]);
  const [hasLoadedPublicAnnouncements, setHasLoadedPublicAnnouncements] =
    useState(false);
  const syncedAnnouncementIdsRef = useRef<Set<string>>(new Set());
  const [meetingRostersById, setMeetingRostersById] = useState<
    Record<string, string[]>
  >({});
  const [hasLoadedMeetingRosters, setHasLoadedMeetingRosters] = useState(false);
  const [myTeacherCheckins, setMyTeacherCheckins] = useState<MeetingCheckin[]>(
    [],
  );
  const [meetingQrDataUrls, setMeetingQrDataUrls] = useState<
    Record<string, string>
  >({});
  const [viewingEnlargedQrMeeting, setViewingEnlargedQrMeeting] =
    useState<MeetingSession | null>(null);
  const [copiedTeacherLinkMeetingId, setCopiedTeacherLinkMeetingId] = useState<
    string | null
  >(null);
  const [checkinClockMs, setCheckinClockMs] = useState<number>(() =>
    Date.now(),
  );
  const [siteQrMode, setSiteQrMode] = useState<'closed' | 'modal' | 'pinned'>(
    'closed',
  );
  const [pinnedQrPos, setPinnedQrPos] = useState<{x: number; y: number} | null>(
    null,
  );
  const [isDraggingPinnedQr, setIsDraggingPinnedQr] = useState(false);
  const pinnedQrAsideRef = useRef<HTMLElement | null>(null);
  const pinnedQrDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    width: number;
    height: number;
    moved: boolean;
  } | null>(null);
  const suppressPinnedQrClickRef = useRef(false);
  const [siteQrTargetMode, setSiteQrTargetMode] = useState<'home' | 'current'>(
    'home',
  );
  const [siteQrDataUrl, setSiteQrDataUrl] = useState<string>('');
  const [copiedSiteUrl, setCopiedSiteUrl] = useState(false);
  const [customQrTarget, setCustomQrTarget] = useState<{
    url: string;
    title: string;
  } | null>(null);
  const [savedDecksBySlug, setSavedDecksBySlug] = useState<
    Record<string, SavedArticleDeck>
  >({});
  const [deckModalState, setDeckModalState] = useState<{
    post: JournalPost;
    mode: 'workbench' | 'static-presentation';
  } | null>(null);
  const handleCloseDeckModal = useCallback(() => {
    setDeckModalState(null);
  }, []);
  const [minutesModalPost, setMinutesModalPost] = useState<JournalPost | null>(
    null,
  );
  const [resources, setResources] = useState<TeachingResource[]>(() => {
    const cached = readLocalResourcesCache(DEFAULT_PUBLIC_SHEET_ID);
    return cached && cached.length > 0
      ? mergeBuiltInTeachingResources(cached)
      : SEED_TEACHING_RESOURCES;
  });
  const [hasRemoteResourcesTab, setHasRemoteResourcesTab] = useState(false);
  const [isResourcesHubOpen, setIsResourcesHubOpen] = useState(false);
  const [pendingOpenResource, setPendingOpenResource] =
    useState<TeachingResource | null>(null);
  const [pendingEditResource, setPendingEditResource] =
    useState<TeachingResource | null>(null);
  const [interactiveTopics, setInteractiveTopics] = useState<
    InteractiveTopic[]
  >(
    () =>
      readLocalInteractiveTopicsCache(DEFAULT_PUBLIC_SHEET_ID) ||
      SEED_INTERACTIVE_TOPICS,
  );
  const [hasRemoteInteractiveTopicsTab, setHasRemoteInteractiveTopicsTab] =
    useState(false);
  const [isInteractiveTopicsHubOpen, setIsInteractiveTopicsHubOpen] =
    useState(false);
  const [pendingOpenInteractiveTopic, setPendingOpenInteractiveTopic] =
    useState<InteractiveTopic | null>(null);
  const [pendingEditInteractiveTopic, setPendingEditInteractiveTopic] =
    useState<InteractiveTopic | null>(null);
  const [assessmentTabName, setAssessmentTabName] = useState<string>(() =>
    readSelectedAssessmentTabPreference(DEFAULT_PUBLIC_SHEET_ID),
  );
  const [assessmentQuestions, setAssessmentQuestions] = useState<
    AssessmentQuestion[]
  >(() => {
    const preferredTab = readSelectedAssessmentTabPreference(
      DEFAULT_PUBLIC_SHEET_ID,
    );
    const cached = readLocalAssessmentsCache(
      DEFAULT_PUBLIC_SHEET_ID,
      preferredTab,
    );
    return cached && cached.length > 0
      ? mergeBuiltInLiteracyQuestions(cached)
      : SEED_ASSESSMENT_QUESTIONS;
  });
  const [hasRemoteAssessmentTab, setHasRemoteAssessmentTab] = useState(false);
  const [isAssessmentBankOpen, setIsAssessmentBankOpen] = useState(false);
  const [pendingAssessmentGrade, setPendingAssessmentGrade] = useState<
    string | null
  >(null);
  const [pendingAssessmentQuestionId, setPendingAssessmentQuestionId] =
    useState<string | null>(null);
  const [isPresentationModeOpen, setIsPresentationModeOpen] = useState(false);
  const [isDomainCommunityOpen, setIsDomainCommunityOpen] = useState(false);
  const [isAiGuideOpen, setIsAiGuideOpen] = useState(false);
  const [viewingPostEbook, setViewingPostEbook] = useState<JournalPost | null>(
    null,
  );
  const handledQueryStageRef = useRef(false);
  const pendingQueryTopicIdRef = useRef<string | null>(null);
  const dismissedSeedAssessmentIdsRef = useRef<Set<string>>(new Set());
  const dismissedSeedResourceIdsRef = useRef<Set<string>>(new Set());

  const isPersonalSite = Boolean(activeSiteSlug);
  isPersonalSiteRef.current = isPersonalSite;
  const isCurrentUserSiteOwner = Boolean(
    isPersonalSite &&
      user?.uid &&
      activeTeacherSite &&
      user.uid === activeTeacherSite.ownerUid,
  );
  const canManageCurrentSite = isPersonalSite
    ? isCurrentUserSiteOwner
    : isTeacherAdmin;
  const canEditCurrentSiteSheets = Boolean(
    canManageCurrentSite && hasAccessToken,
  );
  const isMeetingsEnabled =
    !isPersonalSite ||
    activeTeacherSite?.enabledChannels.meetings === true ||
    Boolean(meetingCheckinState.meetingId);

  const activeMeetingScope = useMemo<MeetingTenantScope | undefined>(() => {
    if (!activeSiteSlug) return undefined;
    return {
      siteSlug: activeSiteSlug,
      siteOwnerUid: activeTeacherSite?.ownerUid ?? null,
    };
  }, [activeSiteSlug, activeTeacherSite?.ownerUid]);

  const personalVisibleChannels = useMemo<PortalMajorChannel[] | undefined>(() => {
    if (!isPersonalSite) return undefined;
    const ch =
      activeTeacherSite?.enabledChannels ?? DEFAULT_TEACHER_SITE_CHANNELS;
    const list: PortalMajorChannel[] = ['all'];
    if (ch.journal !== false) list.push('journal');
    if (ch.classBoard !== false) list.push('classboard');
    if (ch.resources === true && hasRemoteResourcesTab) list.push('resources');
    if (ch.assessment === true && hasRemoteAssessmentTab) list.push('assessment');
    // 個人網站絕不開放百年西門互動網 ('ximen') 與 403 班級網站 ('class403')
    return list;
  }, [
    isPersonalSite,
    activeTeacherSite?.enabledChannels,
    hasRemoteResourcesTab,
    hasRemoteAssessmentTab,
  ]);

  const personalChannelLabelOverrides = useMemo<
    Partial<Record<PortalMajorChannel, string>> | undefined
  >(() => {
    if (!isPersonalSite) return undefined;
    return {
      journal: '教學專欄',
      classboard: '班網',
    };
  }, [isPersonalSite]);

  const navigateToSite = useCallback((slug: string | null) => {
    if (typeof window === 'undefined') return;
    const nextUrl = new URL(window.location.href);
    nextUrl.hash = '';
    nextUrl.searchParams.delete('ximen');
    nextUrl.searchParams.delete('class403');
    nextUrl.searchParams.delete('tab');
    nextUrl.searchParams.delete('meeting');
    nextUrl.searchParams.delete('checkin');
    nextUrl.searchParams.delete('preview');
    nextUrl.searchParams.delete('sheet');
    const cleanSlug = slug ? slug.trim().toLowerCase() : null;
    if (cleanSlug) {
      nextUrl.searchParams.set('site', cleanSlug);
    } else {
      nextUrl.searchParams.delete('site');
    }
    window.history.pushState({}, '', nextUrl.toString());

    setActivePost(null);
    setDeckModalState(null);
    setSavedDecksBySlug({});
    setIsDrawerOpen(false);
    setIsClassBoardOpen(false);
    setIsResourcesHubOpen(false);
    setIsInteractiveTopicsHubOpen(false);
    setIsAssessmentBankOpen(false);
    setIsDomainCommunityOpen(false);
    setIsAiGuideOpen(false);
    setInteractiveStage((prev) => ({...prev, isOpen: false}));
    setMeetingCheckinState({isOpen: false});
    setSiteQrMode('closed');
    setCustomQrTarget(null);
    setSyncError(null);
    setSearchQuery('');
    setSelectedYear('全部年度');
    setSelectedCategory('全部分類');
    setActivePortalChannel('all');
    setSheetMeta(null);
    setPublicSheetId('');
    setPublicTabName(undefined);
    lastCloudSheetKeyRef.current = '';
    lastPersonalSheetKeyRef.current = '';

    if (cleanSlug) {
      setIsLoadingTeacherSite(true);
      setSiteNotFound(false);
      setActiveTeacherSite(null);
    } else {
      setIsLoadingTeacherSite(false);
      setSiteNotFound(false);
      setActiveTeacherSite(null);
      setSiteSettings(INITIAL_SITE_SETTINGS);
      setPosts(SEED_POSTS);
      setClassBoardItems([]);
      setHasClassBoardTab(false);
      setDataSourceMode('seed');
    }
    setActiveSiteSlug(cleanSlug);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const raw = new URLSearchParams(window.location.search).get('site');
      const nextSlug = raw ? raw.trim().toLowerCase() || null : null;
      lastCloudSheetKeyRef.current = '';
      lastPersonalSheetKeyRef.current = '';
      if (nextSlug) {
        hasCloudSiteConfigRef.current = false;
        setIsLoadingTeacherSite(true);
        setSiteNotFound(false);
        setActiveTeacherSite(null);
      } else {
        setIsLoadingTeacherSite(false);
        setSiteNotFound(false);
        setActiveTeacherSite(null);
        setSiteSettings(INITIAL_SITE_SETTINGS);
        setPosts(SEED_POSTS);
        setClassBoardItems([]);
      }
      setActiveSiteSlug(nextSlug);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Subscribe to target personal teacher site when ?site=<slug> is active
  useEffect(() => {
    if (!activeSiteSlug) {
      setActiveTeacherSite(null);
      setSiteNotFound(false);
      setIsLoadingTeacherSite(false);
      return;
    }
    setIsLoadingTeacherSite(true);
    setSiteNotFound(false);
    const unsub = subscribeTeacherSiteBySlug(
      activeSiteSlug,
      (site, notFound) => {
        setActiveTeacherSite(site);
        setSiteNotFound(notFound);
        setIsLoadingTeacherSite(false);
      },
      (err) => {
        console.warn('Teacher site lookup notice:', err.message);
        setIsLoadingTeacherSite(false);
      },
    );
    return () => unsub();
  }, [activeSiteSlug]);

  // Sync siteSettings whenever activeTeacherSite updates in personal site mode
  useEffect(() => {
    if (!isPersonalSite || !activeTeacherSite) return;
    setSiteSettings({
      siteTitle: activeTeacherSite.siteTitle,
      siteSubtitle: activeTeacherSite.siteSubtitle,
      heroHeading: activeTeacherSite.heroHeading || activeTeacherSite.siteTitle,
      heroDescription: activeTeacherSite.heroDescription,
      sitePrimaryColor: normalizeHexColor(
        activeTeacherSite.sitePrimaryColor,
        DEFAULT_SITE_PRIMARY_COLOR,
      ),
      siteTemplate: normalizeSiteTemplate(
        activeTeacherSite.siteTemplate,
        DEFAULT_SITE_TEMPLATE,
      ),
      autoDynamicTitle: activeTeacherSite.autoDynamicTitle,
      autoTitleFromSheet: activeTeacherSite.autoTitleFromSheet,
      lockedCategories: activeTeacherSite.lockedCategories ?? [],
      ...(activeTeacherSite.customCategories !== undefined
        ? {customCategories: activeTeacherSite.customCategories}
        : {}),
      ...(activeTeacherSite.customTopicTags !== undefined
        ? {customTopicTags: activeTeacherSite.customTopicTags}
        : {}),
      ...(activeTeacherSite.customInteractiveTags !== undefined
        ? {customInteractiveTags: activeTeacherSite.customInteractiveTags}
        : {}),
      lockedNavOptions: [],
      signatureStorageTarget: activeTeacherSite.signatureStorageTarget,
      signatureSheetId: activeTeacherSite.signatureSheetId,
      signatureSheetTabName: activeTeacherSite.signatureSheetTabName,
      signatureDriveFolderName: activeTeacherSite.signatureDriveFolderName,
      footerTitle: activeTeacherSite.footerTitle,
      footerTitleColor: activeTeacherSite.footerTitleColor,
      footerCopyright: activeTeacherSite.footerCopyright,
      footerContactEmail: activeTeacherSite.footerContactEmail,
      footerExtraNote: activeTeacherSite.footerExtraNote,
    });
    setClassBoardTabName(
      activeTeacherSite.classBoardTabName || DEFAULT_CLASS_BOARD_TAB_NAME,
    );
  }, [isPersonalSite, activeTeacherSite]);

  const isSchoolAuthorized = useMemo(
    () => isSchoolMemberAuthorized(user, isTeacherAdmin),
    [user, isTeacherAdmin],
  );
  const isXimenAuthorized = useMemo(
    () => isXimenTeacherAuthorized(user, isTeacherAdmin),
    [user, isTeacherAdmin],
  );
  const isDomainCommunityLocked = !isPersonalSite && !isXimenAuthorized;
  const canEditJournalPosts = Boolean(canManageCurrentSite);
  const effectiveIncludeDrafts = Boolean(canEditJournalPosts && includeDrafts);

  // Subscribe to current teacher's own site request, approved site, and status notifications
  useEffect(() => {
    if (!isSchoolAuthorized || !user?.uid) {
      setMySiteRequest(null);
      setMySite(null);
      setMySiteNotifications([]);
      return;
    }
    const unsubReq = subscribeMyTeacherSiteRequest(user.uid, setMySiteRequest);
    const unsubSite = subscribeMyTeacherSite(user.uid, setMySite);
    const unsubNotifs = subscribeMyTeacherNotifications(
      user.uid,
      setMySiteNotifications,
    );
    return () => {
      unsubReq();
      unsubSite();
      unsubNotifs();
    };
  }, [isSchoolAuthorized, user?.uid]);

  const unreadSiteNotifications = useMemo(
    () => mySiteNotifications.filter((n) => !n.isRead),
    [mySiteNotifications],
  );

  // Root Admin: subscribe to pending teacher site requests count
  useEffect(() => {
    if (!isTeacherAdmin) {
      setPendingSiteRequestsCount(0);
      return;
    }
    const unsub = subscribeAllSiteRequestsForAdmin((list) => {
      setPendingSiteRequestsCount(
        list.filter((item) => item.status === 'pending').length,
      );
    });
    return () => unsub();
  }, [isTeacherAdmin]);
  const lockedCategories = siteSettings.lockedCategories ?? [];
  const lockedNavOptions = siteSettings.lockedNavOptions ?? [
    'meeting-checkin',
    'domain-community',
  ];
  const isXimenLocked =
    !isSchoolAuthorized && lockedNavOptions.includes('ximen-stage');
  const isClass403Locked =
    !isSchoolAuthorized && lockedNavOptions.includes('class-403');

  const checkPostLocked = useCallback(
    (post: JournalPost) => {
      if (post.isFeatured && post.status !== 'Draft') return false;
      return (
        (!isPersonalSite && !isXimenAuthorized) ||
        isPostLocked(post, lockedCategories, isSchoolAuthorized)
      );
    },
    [isPersonalSite, isXimenAuthorized, lockedCategories, isSchoolAuthorized],
  );

  const handleOpenPostEbook = useCallback(
    (post: JournalPost) => {
      if (checkPostLocked(post)) {
        setActivePost(post);
        return;
      }
      setViewingPostEbook(post);
    },
    [checkPostLocked],
  );

  const handleOpenArticleStaticPresentation = useCallback(
    (targetPost: JournalPost) => {
      const savedDeck = savedDecksBySlug[targetPost.slug];
      if (savedDeck?.isPublic) {
        setDeckModalState({post: targetPost, mode: 'static-presentation'});
        return;
      }
      if (!isTeacherAdmin && !canManageCurrentSite) return;
      if (checkPostLocked(targetPost)) {
        setActivePost(targetPost);
        return;
      }
      setDeckModalState({post: targetPost, mode: 'static-presentation'});
    },
    [savedDecksBySlug, isTeacherAdmin, canManageCurrentSite, checkPostLocked],
  );

  const computeDeckIsPublic = useCallback(
    (targetPost: JournalPost): boolean => {
      if (targetPost.slug.startsWith('resource-')) {
        return targetPost.status === 'Published';
      }
      if (targetPost.isFeatured && targetPost.status !== 'Draft') {
        return true;
      }
      if (!isPersonalSite) {
        return false;
      }
      return (
        targetPost.status === 'Published' &&
        !isPostLocked(targetPost, lockedCategories, false)
      );
    },
    [isPersonalSite, lockedCategories],
  );

  const handleSaveDeckToArticle = useCallback(
    async (
      targetPost: JournalPost,
      deck: GeneratedArticleDeck,
      audienceStyle: AudienceStyle,
      slideCountMode: SlideCountMode,
      explicitIsPublic?: boolean,
    ) => {
      const existingDeck = savedDecksBySlug[targetPost.slug];
      const resolvedIsPublic =
        explicitIsPublic !== undefined
          ? explicitIsPublic
          : existingDeck !== undefined
            ? existingDeck.isPublic
            : computeDeckIsPublic(targetPost);
      const saved = await saveArticleDeckToCloud({
        post: targetPost,
        deck,
        audienceStyle,
        slideCountMode,
        isPublic: resolvedIsPublic,
        scope: activeMeetingScope,
      });
      setSavedDecksBySlug((prev) => ({
        ...prev,
        [saved.postSlug]: saved,
      }));
    },
    [activeMeetingScope, computeDeckIsPublic, savedDecksBySlug],
  );

  const handleToggleDeckPublic = useCallback(
    async (targetPost: JournalPost, nextIsPublic: boolean) => {
      const updated = await setArticleDeckPublicToCloud({
        postSlug: targetPost.slug,
        isPublic: nextIsPublic,
        scope: activeMeetingScope,
      });
      if (updated) {
        setSavedDecksBySlug((prev) => ({
          ...prev,
          [updated.postSlug]: updated,
        }));
      } else {
        setSavedDecksBySlug((prev) => {
          const existing = prev[targetPost.slug];
          if (!existing) return prev;
          return {
            ...prev,
            [targetPost.slug]: {...existing, isPublic: nextIsPublic},
          };
        });
      }
      return updated ?? undefined;
    },
    [activeMeetingScope],
  );

  const handleRemoveDeckFromArticle = useCallback(
    async (targetPost: JournalPost) => {
      await deleteArticleDeckFromCloud({
        postSlug: targetPost.slug,
        scope: activeMeetingScope,
      });
      setSavedDecksBySlug((prev) => {
        if (!(targetPost.slug in prev)) return prev;
        const next = {...prev};
        delete next[targetPost.slug];
        return next;
      });
    },
    [activeMeetingScope],
  );

  const openSchoolAccessModal = useCallback(
    (
      reasonTitle?: string,
      reasonDescription?: string,
      focusSiteApplication = false,
      requireXimenDomain = false,
    ) => {
      setGalleryAuthError(null);
      setSchoolAccessPrompt({
        isOpen: true,
        reasonTitle,
        reasonDescription,
        focusSiteApplication,
        requireXimenDomain,
      });
    },
    [],
  );

  const handleOpenDomainCommunity = useCallback(() => {
    if (isPersonalSite) return;
    setIsDomainCommunityOpen(true);
    if (window.location.hash !== '#community') {
      history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}#community`,
      );
    }
  }, [isPersonalSite]);

  const handleOpenClassBoard = useCallback((tab: ClassBoardCategory = '聯絡簿') => {
    setClassBoardInitialTab(tab);
    setIsClassBoardOpen(true);
  }, []);

  const checkInteractiveTopicLocked = useCallback(
    (topic: InteractiveTopic): boolean => {
      if (topic.isFeatured) return false;
      if (topic.builtInKind === 'ximen-scratch' && isXimenLocked) return true;
      if (!topic.isPublic && !isSchoolAuthorized) return true;
      return false;
    },
    [isXimenLocked, isSchoolAuthorized],
  );

  const openXimenStage = useCallback(
    (tab: XimenScratchTab = 'map') => {
      if (isPersonalSite) return;
      const ximenTopic = interactiveTopics.find(
        (t) =>
          t.builtInKind === 'ximen-scratch' ||
          t.topicUrl.includes('ximen-scratch.html'),
      );
      const locked = ximenTopic
        ? checkInteractiveTopicLocked(ximenTopic)
        : isXimenLocked;
      if (locked) {
        openSchoolAccessModal(
          '百年西門互動學習網已鎖定',
          '此選項已設定為登入後使用，請先登入您的教師 Google 帳號。',
        );
        return;
      }
      setInteractiveStage({
        isOpen: true,
        url: './ximen-scratch.html',
        title:
          ximenTopic?.title || '百年西門 Scratch 舞台秀互動學習網',
        initialTab: tab,
      });
    },
    [
      isPersonalSite,
      interactiveTopics,
      checkInteractiveTopicLocked,
      isXimenLocked,
      openSchoolAccessModal,
    ],
  );

  const handleOpenInteractiveTopic = useCallback(
    (topic: InteractiveTopic, ximenTab: XimenScratchTab = 'map') => {
      if (isPersonalSite) return;
      if (checkInteractiveTopicLocked(topic)) {
        openSchoolAccessModal(
          '互動專題已鎖定',
          `「${topic.title}」已設定為登入後使用，請先登入您的教師 Google 帳號。`,
        );
        return;
      }
      if (
        topic.builtInKind === 'ximen-scratch' ||
        topic.topicUrl.includes('ximen-scratch.html')
      ) {
        openXimenStage(ximenTab);
        return;
      }
      const multiScratchProjects = extractScratchProjectsFromTopic(topic);
      if (multiScratchProjects.length > 1) {
        const activeSheet = sheetMeta?.spreadsheetId || publicSheetId;
        const sheetQuery = activeSheet
          ? `?sheet=${encodeURIComponent(activeSheet)}&tab=interactive&topic=${encodeURIComponent(topic.id)}`
          : `?tab=interactive&topic=${encodeURIComponent(topic.id)}`;
        setInteractiveStage({
          isOpen: true,
          url: '',
          htmlCode: undefined,
          scratchProjects: multiScratchProjects,
          shareUrl:
            typeof window !== 'undefined'
              ? `${window.location.origin}${window.location.pathname}${sheetQuery}`
              : '',
          title: topic.title,
          initialTab: 'map',
        });
        return;
      }
      if (topic.htmlCode?.trim()) {
        const activeSheet = sheetMeta?.spreadsheetId || publicSheetId;
        const sheetQuery = activeSheet
          ? `?sheet=${encodeURIComponent(activeSheet)}&tab=interactive&topic=${encodeURIComponent(topic.id)}`
          : `?tab=interactive&topic=${encodeURIComponent(topic.id)}`;
        setInteractiveStage({
          isOpen: true,
          url: '',
          htmlCode: topic.htmlCode,
          scratchProjects: undefined,
          shareUrl:
            typeof window !== 'undefined'
              ? `${window.location.origin}${window.location.pathname}${sheetQuery}`
              : '',
          title: topic.title,
          initialTab: 'map',
        });
        return;
      }
      const resolvedUrl =
        normalizeInteractiveTopicEmbedUrl(topic.topicUrl) ||
        multiScratchProjects[0]?.embedUrl ||
        '';
      if (resolvedUrl) {
        const isScratchSingle = isScratchOrTurboWarpUrl(resolvedUrl);
        const activeSheet = sheetMeta?.spreadsheetId || publicSheetId;
        const sheetQuery = activeSheet
          ? `?sheet=${encodeURIComponent(activeSheet)}&tab=interactive&topic=${encodeURIComponent(topic.id)}`
          : `?tab=interactive&topic=${encodeURIComponent(topic.id)}`;
        setInteractiveStage({
          isOpen: true,
          url: resolvedUrl,
          htmlCode: undefined,
          scratchProjects: undefined,
          shareUrl:
            isScratchSingle && typeof window !== 'undefined'
              ? `${window.location.origin}${window.location.pathname}${sheetQuery}`
              : undefined,
          title: topic.title,
          initialTab: 'map',
        });
        return;
      }
      setPendingOpenInteractiveTopic(topic);
      setIsInteractiveTopicsHubOpen(true);
    },
    [
      isPersonalSite,
      checkInteractiveTopicLocked,
      openSchoolAccessModal,
      openXimenStage,
      sheetMeta?.spreadsheetId,
      publicSheetId,
    ],
  );

  const handleOpenInteractiveTopicsHub = useCallback(
    (initialTopic?: InteractiveTopic) => {
      if (isPersonalSite) return;
      setPendingOpenInteractiveTopic(initialTopic ?? null);
      setIsInteractiveTopicsHubOpen(true);
    },
    [isPersonalSite],
  );

  const openClass403Stage = useCallback(
    (tab: Class403Tab = 'agenda') => {
      if (isPersonalSite) return;
      if (isClass403Locked) {
        openSchoolAccessModal(
          '403 班級網站已鎖定',
          '此選項已設定為登入後使用，請先登入您的教師 Google 帳號。',
        );
        return;
      }
      setInteractiveStage({
        isOpen: true,
        url: './class-403.html',
        title: '四年 3 班 (403) 班級網站｜Pes Class 115',
        initialTab: tab,
      });
    },
    [isPersonalSite, isClass403Locked, openSchoolAccessModal],
  );

  // Initialize Firebase Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setHasAccessToken(Boolean(token));
      },
      (maybeUser) => {
        setUser(maybeUser);
        setHasAccessToken(false);
      },
    );
    return () => unsubscribe();
  }, []);

  // Verify whether the signed-in Firebase user is an authorized teacher/admin
  useEffect(() => {
    let active = true;
    if (!user) {
      setIsTeacherAdmin(false);
      return;
    }
    if (user.emailVerified && isOwnerAdminEmail(user.email)) {
      setIsTeacherAdmin(true);
      return;
    }
    void checkIsTeacherAdmin(user).then((result) => {
      if (active) setIsTeacherAdmin(result);
    });
    return () => {
      active = false;
    };
  }, [user]);

  // Subscribe to scoped teacher meetings & assigned rosters ONLY when authenticated
  useEffect(() => {
    if (
      !isSchoolAuthorized ||
      !user ||
      (isPersonalSite && !isMeetingsEnabled) ||
      (isPersonalSite && !activeTeacherSite)
    ) {
      setLiveTeacherSessions([]);
      setMeetingRostersById({});
      setHasLoadedMeetingRosters(false);
      return;
    }

    setHasLoadedMeetingRosters(false);

    const unsubTeachers = subscribeMeetings(
      (sessions) => {
        setLiveTeacherSessions(sessions);
      },
      (err) => {
        console.warn('Teacher sessions subscription notice:', err);
      },
      activeMeetingScope,
    );

    const unsubRosters = subscribeMeetingRosters(
      (map) => {
        setMeetingRostersById(map);
        setHasLoadedMeetingRosters(true);
      },
      () => {
        setHasLoadedMeetingRosters(true);
      },
      activeMeetingScope,
    );

    return () => {
      unsubTeachers();
      unsubRosters();
    };
  }, [
    isSchoolAuthorized,
    user,
    isPersonalSite,
    isMeetingsEnabled,
    activeTeacherSite,
    activeMeetingScope,
  ]);

  // Subscribe to PII-free public homepage meeting announcements (works regardless of login state)
  useEffect(() => {
    syncedAnnouncementIdsRef.current.clear();
    if (
      (isPersonalSite && !isMeetingsEnabled) ||
      (isPersonalSite && !activeTeacherSite)
    ) {
      setPublicMeetingAnnouncements([]);
      setHasLoadedPublicAnnouncements(false);
      return;
    }

    setHasLoadedPublicAnnouncements(false);
    const unsubAnnouncements = subscribeMeetingAnnouncements(
      (announcements) => {
        setPublicMeetingAnnouncements(announcements);
        setHasLoadedPublicAnnouncements(true);
      },
      () => {
        setHasLoadedPublicAnnouncements(true);
      },
      activeMeetingScope,
    );

    return () => unsubAnnouncements();
  }, [
    isPersonalSite,
    isMeetingsEnabled,
    activeTeacherSite,
    activeMeetingScope,
  ]);

  // Subscribe to public School Day parent sessions so visitors/admins can jump to the standalone check-in page when open
  useEffect(() => {
    if (
      (isPersonalSite && !isMeetingsEnabled) ||
      (isPersonalSite && !activeTeacherSite)
    ) {
      setLiveParentSessions([]);
      return;
    }

    const unsubParents = subscribeParentMeetings(
      (sessions) => {
        setLiveParentSessions(sessions);
      },
      () => {
        setLiveParentSessions([]);
      },
      activeMeetingScope,
    );

    return () => unsubParents();
  }, [
    isPersonalSite,
    isMeetingsEnabled,
    activeTeacherSite,
    activeMeetingScope,
  ]);

  const openParentSessions = useMemo(
    () =>
      liveParentSessions.filter(
        (m) => getMeetingCheckinWindowState(m, checkinClockMs).status === 'open',
      ),
    [liveParentSessions, checkinClockMs],
  );

  // One-time backfill for existing open teacher meetings created prior to meetingAnnouncements
  useEffect(() => {
    if (
      !canManageCurrentSite ||
      !auth.currentUser ||
      !hasLoadedPublicAnnouncements ||
      liveTeacherSessions.length === 0
    ) {
      return;
    }

    const existingIds = new Set(
      publicMeetingAnnouncements.map((item) => item.meetingId),
    );
    const missingSessions = liveTeacherSessions.filter(
      (session) =>
        session.isOpen &&
        session.audience !== 'parent' &&
        !existingIds.has(session.id) &&
        !syncedAnnouncementIdsRef.current.has(session.id),
    );
    if (missingSessions.length === 0) return;

    missingSessions.forEach((session) => {
      syncedAnnouncementIdsRef.current.add(session.id);
      void syncMeetingAnnouncementFromSession(
        session,
        activeMeetingScope,
      ).catch(() => {
        syncedAnnouncementIdsRef.current.delete(session.id);
      });
    });
  }, [
    canManageCurrentSite,
    hasLoadedPublicAnnouncements,
    liveTeacherSessions,
    publicMeetingAnnouncements,
    activeMeetingScope,
  ]);

  // Subscribe to personal check-ins only when user is logged in and meetings are active
  useEffect(() => {
    if (!isSchoolAuthorized || !user?.uid || (isPersonalSite && !isMeetingsEnabled)) {
      setMyTeacherCheckins([]);
      return;
    }
    const unsubMyCheckins = subscribeMyCheckins(
      user.uid,
      setMyTeacherCheckins,
      undefined,
      activeMeetingScope,
    );
    return () => unsubMyCheckins();
  }, [isSchoolAuthorized, user?.uid, isPersonalSite, isMeetingsEnabled, activeMeetingScope]);

  // Subscribe to saved static article slide decks:
  // Admins/site owners read all decks; public visitors only query where isPublic == true
  useEffect(() => {
    if (
      isPersonalSite &&
      (!activeTeacherSite || activeTeacherSite.status !== 'active')
    ) {
      setSavedDecksBySlug({});
      return;
    }
    const unsubDecks = subscribeArticleDecks(
      {
        siteSlug: activeSiteSlug,
        canReadRestricted: Boolean(isTeacherAdmin || canManageCurrentSite),
      },
      (map) => {
        setSavedDecksBySlug(map);
      },
      (err) => {
        console.warn('Article decks subscription notice:', err.message);
      },
    );
    return () => unsubDecks();
  }, [
    isTeacherAdmin,
    canManageCurrentSite,
    activeSiteSlug,
    isPersonalSite,
    activeTeacherSite,
  ]);

  const isStudentUser = Boolean(user && isHmesStudentEmail(user.email));

  // Admins see all meetings; non-admin logged-in teachers ONLY see meetings whose roster includes them
  const eligibleTeacherSessions = useMemo(() => {
    if (!isMeetingsEnabled) return [];
    if (canManageCurrentSite) return liveTeacherSessions;
    if (!isSchoolAuthorized || !user || !hasLoadedMeetingRosters) return [];
    return liveTeacherSessions.filter((m) =>
      isUserAssignedToMeetingRoster(meetingRostersById[m.id] || [], user),
    );
  }, [
    isMeetingsEnabled,
    canManageCurrentSite,
    liveTeacherSessions,
    isSchoolAuthorized,
    user,
    hasLoadedMeetingRosters,
    meetingRostersById,
  ]);

  const canShowTeacherMeetingEntry = useMemo(
    () =>
      isMeetingsEnabled &&
      (canManageCurrentSite ||
        (isSchoolAuthorized &&
          hasLoadedMeetingRosters &&
          eligibleTeacherSessions.length > 0)),
    [
      isMeetingsEnabled,
      canManageCurrentSite,
      isSchoolAuthorized,
      hasLoadedMeetingRosters,
      eligibleTeacherSessions.length,
    ],
  );

  // Detect whether any eligible teacher meeting or homepage announcement has a countdown timer
  const hasTimedTeacherSession = useMemo(
    () =>
      eligibleTeacherSessions.some((m) => {
        if (!m.isOpen) return false;
        return m.checkinEndAtMs !== null || m.checkinStartAtMs !== null;
      }) ||
      publicMeetingAnnouncements.some(
        (a) =>
          a.isOpen &&
          (a.checkinEndAtMs !== null || a.checkinStartAtMs !== null),
      ),
    [eligibleTeacherSessions, publicMeetingAnnouncements],
  );

  const isFullscreenOverlayOpen = Boolean(
    deckModalState ||
      minutesModalPost ||
      isPresentationModeOpen ||
      viewingPostEbook ||
      interactiveStage.isOpen,
  );

  useEffect(() => {
    if (isFullscreenOverlayOpen) return;
    setCheckinClockMs(Date.now());
    const intervalMs = hasTimedTeacherSession ? 1000 : 30000;
    const timer = window.setInterval(() => {
      setCheckinClockMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [hasTimedTeacherSession, isFullscreenOverlayOpen]);

  const upcomingAnnouncedEligibleSessions = useMemo(() => {
    const items = eligibleTeacherSessions.filter(
      (m) =>
        getMeetingAnnouncementWindowState(m, checkinClockMs).phase ===
        'upcoming',
    );
    return [...items].sort((a, b) =>
      compareMeetingsByUrgency(a, b, { nowMs: checkinClockMs }),
    );
  }, [eligibleTeacherSessions, checkinClockMs]);

  const activeHomepageAnnouncements = useMemo(() => {
    if (!isMeetingsEnabled || isStudentUser) return [];
    const items = publicMeetingAnnouncements.filter(
      (item) =>
        getMeetingAnnouncementWindowState(item, checkinClockMs).isAnnounced,
    );
    return [...items].sort((a, b) =>
      compareMeetingsByUrgency(a, b, { nowMs: checkinClockMs }),
    );
  }, [
    isMeetingsEnabled,
    isStudentUser,
    publicMeetingAnnouncements,
    checkinClockMs,
  ]);

  const activeOpenTeacherSessions = useMemo(
    () =>
      eligibleTeacherSessions.filter(
        (m) => getMeetingCheckinWindowState(m, checkinClockMs).status === 'open',
      ),
    [eligibleTeacherSessions, checkinClockMs],
  );

  const checkedTeacherMeetingIds = useMemo(
    () => new Set(myTeacherCheckins.map((item) => item.meetingId)),
    [myTeacherCheckins],
  );

  const uncheckedOpenTeacherSessions = useMemo(
    () =>
      activeOpenTeacherSessions
        .filter((m) => !checkedTeacherMeetingIds.has(m.id))
        .sort((a, b) =>
          compareMeetingsByUrgency(a, b, { nowMs: checkinClockMs }),
        ),
    [activeOpenTeacherSessions, checkedTeacherMeetingIds, checkinClockMs],
  );

  const checkedOpenTeacherSessions = useMemo(
    () =>
      activeOpenTeacherSessions
        .filter((m) => checkedTeacherMeetingIds.has(m.id))
        .sort((a, b) =>
          compareMeetingsByUrgency(a, b, {
            isACheckedIn: true,
            isBCheckedIn: true,
            nowMs: checkinClockMs,
          }),
        ),
    [activeOpenTeacherSessions, checkedTeacherMeetingIds, checkinClockMs],
  );

  const topHomepageBellUrgency = useMemo(() => {
    if (!isMeetingsEnabled || isStudentUser) return null;
    if (isSchoolAuthorized && activeOpenTeacherSessions.length > 0) {
      if (uncheckedOpenTeacherSessions.length > 0) {
        return getMeetingNotificationUrgency(uncheckedOpenTeacherSessions[0], {
          isCheckedIn: false,
          nowMs: checkinClockMs,
        });
      }
      return getMeetingNotificationUrgency(activeOpenTeacherSessions[0], {
        isCheckedIn: true,
        nowMs: checkinClockMs,
      });
    }
    if (
      canShowTeacherMeetingEntry &&
      isSchoolAuthorized &&
      upcomingAnnouncedEligibleSessions.length > 0
    ) {
      return getMeetingNotificationUrgency(
        upcomingAnnouncedEligibleSessions[0],
        { isCheckedIn: false, nowMs: checkinClockMs },
      );
    }
    if (
      !(
        isSchoolAuthorized &&
        !canManageCurrentSite &&
        !hasLoadedMeetingRosters
      ) &&
      activeHomepageAnnouncements.length > 0
    ) {
      return getMeetingNotificationUrgency(activeHomepageAnnouncements[0], {
        isCheckedIn: false,
        nowMs: checkinClockMs,
      });
    }
    return null;
  }, [
    isMeetingsEnabled,
    isStudentUser,
    isSchoolAuthorized,
    activeOpenTeacherSessions,
    uncheckedOpenTeacherSessions,
    canShowTeacherMeetingEntry,
    upcomingAnnouncedEligibleSessions,
    canManageCurrentSite,
    hasLoadedMeetingRosters,
    activeHomepageAnnouncements,
    checkinClockMs,
  ]);

  const lastMeetingQrColorRef = useRef<string>(activeThemeTokens.primary);

  // Automatically generate QR codes for eligible active teacher meetings (scoped by activeSiteSlug)
  useEffect(() => {
    const targetSessions = [...activeOpenTeacherSessions];
    if (targetSessions.length === 0) return;

    const colorChanged =
      lastMeetingQrColorRef.current !== activeThemeTokens.primary;
    if (colorChanged) {
      lastMeetingQrColorRef.current = activeThemeTokens.primary;
    }

    let cancelled = false;
    void import('qrcode')
      .then(({default: QRCode}) =>
        Promise.all(
          targetSessions.map(async (session) => {
            const cacheKey = `${activeSiteSlug || 'root'}:${session.id}`;
            if (!colorChanged && meetingQrDataUrls[cacheKey]) return null;
            const directUrl = buildDirectCheckinUrl(
              'teacher',
              session.id,
              activeSiteSlug,
            );
            const dataUrl = await QRCode.toDataURL(directUrl, {
              margin: 1,
              width: 220,
              errorCorrectionLevel: 'M',
              color: {dark: activeThemeTokens.primary, light: '#FFFFFF'},
            });
            return [cacheKey, dataUrl] as const;
          }),
        ),
      )
      .then((entries) => {
        if (cancelled) return;
        const valid = entries.filter(
          (entry): entry is readonly [string, string] => Boolean(entry),
        );
        if (valid.length === 0) return;
        setMeetingQrDataUrls((prev) => {
          const next = {...prev};
          for (const [k, v] of valid) {
            next[k] = v;
          }
          return next;
        });
      })
      .catch((err) => {
        console.error('Failed to generate teacher meeting QR code:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeOpenTeacherSessions,
    meetingQrDataUrls,
    activeThemeTokens.primary,
    activeSiteSlug,
  ]);

  const handleCopyTeacherLink = useCallback(
    (meetingId: string) => {
      const url = buildDirectCheckinUrl('teacher', meetingId, activeSiteSlug);
      void navigator.clipboard.writeText(url).then(() => {
        setCopiedTeacherLinkMeetingId(meetingId);
        setTimeout(() => {
          setCopiedTeacherLinkMeetingId(null);
        }, 2500);
      });
    },
    [activeSiteSlug],
  );

  const siteShareUrls = useMemo(() => {
    if (typeof window === 'undefined') {
      return {homeUrl: '', currentUrl: '', hasDistinctCurrent: false};
    }
    const baseHomeUrl = `${window.location.origin}${window.location.pathname}`;
    const homeUrl = activeSiteSlug
      ? `${baseHomeUrl}?site=${encodeURIComponent(activeSiteSlug)}`
      : baseHomeUrl;
    const activeSheetId = sheetMeta?.spreadsheetId || publicSheetId;
    const siteQueryPrefix = activeSiteSlug
      ? `?site=${encodeURIComponent(activeSiteSlug)}&`
      : '?';
    const resourcesUrl = `${baseHomeUrl}${siteQueryPrefix}${
      activeSheetId
        ? `sheet=${encodeURIComponent(activeSheetId)}&tab=resources`
        : 'tab=resources'
    }`;
    const assessmentUrl = `${baseHomeUrl}${siteQueryPrefix}${
      activeSheetId
        ? `sheet=${encodeURIComponent(activeSheetId)}&tab=assessment`
        : 'tab=assessment'
    }`;
    const communityUrl = `${baseHomeUrl}${siteQueryPrefix}${
      activeSheetId
        ? `sheet=${encodeURIComponent(activeSheetId)}&tab=community`
        : 'tab=community'
    }`;
    const interactiveUrl = `${baseHomeUrl}${siteQueryPrefix}${
      activeSheetId
        ? `sheet=${encodeURIComponent(activeSheetId)}&tab=interactive`
        : 'tab=interactive'
    }`;
    const currentUrl = customQrTarget?.url
      ? customQrTarget.url
      : activePost
        ? `${window.location.origin}${window.location.pathname}${window.location.search}#post=${encodeURIComponent(activePost.slug)}`
        : interactiveStage.isOpen && interactiveStage.shareUrl
          ? interactiveStage.shareUrl
          : interactiveStage.isOpen && interactiveStage.url
            ? new URL(interactiveStage.url, window.location.href).toString()
          : isAssessmentBankOpen
            ? assessmentUrl
            : isResourcesHubOpen
              ? resourcesUrl
              : isInteractiveTopicsHubOpen
                ? interactiveUrl
                : isDomainCommunityOpen
                  ? communityUrl
                  : window.location.href;
    const hasDistinctCurrent =
      Boolean(customQrTarget?.url) ||
      Boolean(activePost) ||
      interactiveStage.isOpen ||
      isAssessmentBankOpen ||
      isResourcesHubOpen ||
      isInteractiveTopicsHubOpen ||
      isDomainCommunityOpen ||
      (currentUrl !== homeUrl && currentUrl !== `${homeUrl}#top`);
    return {homeUrl, currentUrl, hasDistinctCurrent};
  }, [
    activeSiteSlug,
    activePost,
    interactiveStage.isOpen,
    interactiveStage.url,
    interactiveStage.shareUrl,
    isAssessmentBankOpen,
    isResourcesHubOpen,
    isInteractiveTopicsHubOpen,
    isDomainCommunityOpen,
    sheetMeta?.spreadsheetId,
    publicSheetId,
    siteQrMode,
    customQrTarget,
  ]);

  const activeSiteShareUrl =
    siteQrTargetMode === 'current' && siteShareUrls.hasDistinctCurrent
      ? siteShareUrls.currentUrl
      : siteShareUrls.homeUrl;

  useEffect(() => {
    if (siteQrMode !== 'modal') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSiteQrMode('closed');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [siteQrMode]);

  useEffect(() => {
    if (siteQrMode !== 'pinned') {
      pinnedQrDragRef.current = null;
      setIsDraggingPinnedQr(false);
      return;
    }

    const VIEWPORT_MARGIN = 8;
    const clampPosition = (
      rawX: number,
      rawY: number,
      width: number,
      height: number,
    ) => {
      const maxX = Math.max(
        VIEWPORT_MARGIN,
        window.innerWidth - width - VIEWPORT_MARGIN,
      );
      const maxY = Math.max(
        VIEWPORT_MARGIN,
        window.innerHeight - height - VIEWPORT_MARGIN,
      );
      return {
        x: Math.round(Math.min(maxX, Math.max(VIEWPORT_MARGIN, rawX))),
        y: Math.round(Math.min(maxY, Math.max(VIEWPORT_MARGIN, rawY))),
      };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const drag = pinnedQrDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) > 4) {
        drag.moved = true;
        suppressPinnedQrClickRef.current = true;
        setIsDraggingPinnedQr(true);
      }
      if (!drag.moved) return;
      setPinnedQrPos(
        clampPosition(
          drag.originX + dx,
          drag.originY + dy,
          drag.width,
          drag.height,
        ),
      );
    };

    const handlePointerEnd = (e: PointerEvent) => {
      const drag = pinnedQrDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      const wasMoved = drag.moved;
      pinnedQrDragRef.current = null;
      setIsDraggingPinnedQr(false);
      if (wasMoved) {
        window.setTimeout(() => {
          suppressPinnedQrClickRef.current = false;
        }, 120);
      }
    };

    const handleResize = () => {
      const el = pinnedQrAsideRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setPinnedQrPos((prev) =>
        prev ? clampPosition(prev.x, prev.y, rect.width, rect.height) : prev,
      );
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
      window.removeEventListener('resize', handleResize);
    };
  }, [siteQrMode]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) return;

    const baseViewportContent = (
      meta.getAttribute('content') || 'width=device-width, initial-scale=1.0'
    )
      .replace(/,\s*maximum-scale\s*=\s*[^,]+/gi, '')
      .trim();

    let tapCandidate: {x: number; y: number; time: number} | null = null;
    let lastTap: {x: number; y: number; time: number} | null = null;
    let resetTimerId: number | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        tapCandidate = null;
        return;
      }
      const t = e.touches[0];
      tapCandidate = {x: t.clientX, y: t.clientY, time: Date.now()};
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length !== 0 || e.changedTouches.length !== 1 || !tapCandidate) {
        tapCandidate = null;
        return;
      }
      const t = e.changedTouches[0];
      const now = Date.now();
      const moved = Math.hypot(t.clientX - tapCandidate.x, t.clientY - tapCandidate.y);
      const duration = now - tapCandidate.time;
      tapCandidate = null;

      if (duration > 280 || moved > 14) {
        lastTap = null;
        return;
      }

      if ((window.visualViewport?.scale ?? 1) <= 1.06) {
        lastTap = null;
        return;
      }

      const target = e.target instanceof Element ? e.target : null;
      if (
        target?.closest(
          'button, a, input, select, textarea, label, [role="button"], [contenteditable="true"], [data-custom-zoom-stage]',
        )
      ) {
        lastTap = null;
        return;
      }

      if (
        lastTap &&
        now - lastTap.time < 340 &&
        Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 40
      ) {
        lastTap = null;
        meta.setAttribute(
          'content',
          `${baseViewportContent}, maximum-scale=1.0`,
        );
        if (resetTimerId !== null) window.clearTimeout(resetTimerId);
        resetTimerId = window.setTimeout(() => {
          meta.setAttribute('content', baseViewportContent);
          resetTimerId = null;
        }, 320);
        return;
      }

      lastTap = {x: t.clientX, y: t.clientY, time: now};
    };

    document.addEventListener('touchstart', onTouchStart, {passive: true});
    document.addEventListener('touchend', onTouchEnd, {passive: true});
    return () => {
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchend', onTouchEnd);
      if (resetTimerId !== null) window.clearTimeout(resetTimerId);
      meta.setAttribute('content', baseViewportContent);
    };
  }, []);

  useEffect(() => {
    if (siteQrMode === 'closed' || !activeSiteShareUrl) return;
    let cancelled = false;
    void import('qrcode')
      .then(({default: QRCode}) =>
        QRCode.toDataURL(activeSiteShareUrl, {
          margin: 2,
          width: 360,
          errorCorrectionLevel: 'M',
          color: {dark: activeThemeTokens.primary, light: '#FFFFFF'},
        }),
      )
      .then((dataUrl) => {
        if (!cancelled) {
          setSiteQrDataUrl(dataUrl);
        }
      })
      .catch((err) => {
        console.error('Failed to generate site QR code:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [siteQrMode, activeSiteShareUrl, activeThemeTokens.primary]);

  const handleCopySiteUrl = useCallback(() => {
    if (!activeSiteShareUrl) return;
    void navigator.clipboard.writeText(activeSiteShareUrl).then(() => {
      setCopiedSiteUrl(true);
      setTimeout(() => {
        setCopiedSiteUrl(false);
      }, 2200);
    });
  }, [activeSiteShareUrl]);

  const handleDownloadSiteQr = useCallback(() => {
    if (!siteQrDataUrl) return;
    const link = document.createElement('a');
    link.href = siteQrDataUrl;
    link.download =
      siteQrTargetMode === 'current' && activePost
        ? `${activePost.slug}-qrcode.png`
        : 'pesmath-qrcode.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [siteQrDataUrl, siteQrTargetMode, activePost]);

  const applyRemoteSettingsIfEnabled = useCallback(
    (remote: Partial<SiteSettings> | null, fallbackSpreadsheetTitle?: string) => {
      // On the root site, Firestore siteConfig/main is the authoritative live source;
      // never let an older Google Sheet Settings tab overwrite saved cloud branding.
      if (!isPersonalSiteRef.current && hasCloudSiteConfigRef.current) {
        return;
      }
      setSiteSettings((prev) => {
        if (!prev.autoTitleFromSheet) return prev;
        if (remote) {
          const remoteHeading = (remote.heroHeading ?? '').trim();
          const isLegacyHeading =
            remoteHeading.toLowerCase() === 'math knowledge';
          const remoteDesc = (remote.heroDescription ?? '').trim();
          const isLegacyDesc =
            remoteDesc.startsWith('彙整pes數學教育上的106-115學年度領域會議紀錄') ||
            remoteDesc.startsWith('彙整歷學年度領域會議紀錄');
          return {
            ...prev,
            ...remote,
            ...(isLegacyHeading
              ? {heroHeading: INITIAL_SITE_SETTINGS.heroHeading}
              : {}),
            ...(isLegacyDesc
              ? {heroDescription: INITIAL_SITE_SETTINGS.heroDescription}
              : {}),
          };
        }
        if (
          fallbackSpreadsheetTitle &&
          fallbackSpreadsheetTitle !== 'PesMath 數學教學社群資料庫' &&
          prev.siteTitle === DEFAULT_SITE_SETTINGS.siteTitle
        ) {
          return {...prev, siteTitle: fallbackSpreadsheetTitle};
        }
        return prev;
      });
    },
    [],
  );

  const applyLoadedResources = useCallback(
    (
      spreadsheetId: string,
      resData: {hasTab: boolean; resources: TeachingResource[]},
    ) => {
      if (resData.hasTab) {
        const mergedRemote = mergeBuiltInTeachingResources(
          resData.resources,
          dismissedSeedResourceIdsRef.current,
        );
        setHasRemoteResourcesTab(true);
        setResources(mergedRemote);
        writeLocalResourcesCache(spreadsheetId, mergedRemote);
      } else {
        setHasRemoteResourcesTab(false);
        const cached = readLocalResourcesCache(spreadsheetId);
        setResources(
          cached && cached.length > 0
            ? mergeBuiltInTeachingResources(
                cached,
                dismissedSeedResourceIdsRef.current,
              )
            : SEED_TEACHING_RESOURCES,
        );
      }
    },
    [],
  );

  const applyLoadedInteractiveTopics = useCallback(
    (
      spreadsheetId: string,
      topicsData: {hasTab: boolean; topics: InteractiveTopic[]},
    ) => {
      if (topicsData.hasTab) {
        setHasRemoteInteractiveTopicsTab(true);
        setInteractiveTopics(topicsData.topics);
        writeLocalInteractiveTopicsCache(spreadsheetId, topicsData.topics);
      } else {
        setHasRemoteInteractiveTopicsTab(false);
        const cached = readLocalInteractiveTopicsCache(spreadsheetId);
        setInteractiveTopics(
          cached && cached.length > 0 ? cached : SEED_INTERACTIVE_TOPICS,
        );
      }
    },
    [],
  );

  const applyLoadedAssessments = useCallback(
    (
      spreadsheetId: string,
      assessData: {
        hasTab: boolean;
        tabName: string;
        questions: AssessmentQuestion[];
      },
    ) => {
      if (assessData.hasTab) {
        const mergedRemote = mergeBuiltInLiteracyQuestions(
          assessData.questions,
          dismissedSeedAssessmentIdsRef.current,
        );
        setHasRemoteAssessmentTab(true);
        setAssessmentTabName(assessData.tabName);
        setAssessmentQuestions(mergedRemote);
        writeLocalAssessmentsCache(
          spreadsheetId,
          assessData.tabName,
          mergedRemote,
        );
      } else {
        setHasRemoteAssessmentTab(false);
        const preferredTab = readSelectedAssessmentTabPreference(spreadsheetId);
        setAssessmentTabName(preferredTab);
        const cached = readLocalAssessmentsCache(spreadsheetId, preferredTab);
        if (cached && cached.length > 0) {
          const seedById = new Map(
            SEED_ASSESSMENT_QUESTIONS.map((sq) => [sq.id, sq]),
          );
          const merged = cached.map((item) => {
            const matchedSeed = seedById.get(item.id);
            return matchedSeed?.isLiteracy && item.isLiteracy === undefined
              ? {...item, isLiteracy: true}
              : item;
          });
          const existingIds = new Set(merged.map((item) => item.id));
          const missingSeed = SEED_ASSESSMENT_QUESTIONS.filter(
            (sq) =>
              !existingIds.has(sq.id) &&
              !dismissedSeedAssessmentIdsRef.current.has(sq.id),
          );
          setAssessmentQuestions(
            missingSeed.length > 0 ? [...merged, ...missingSeed] : merged,
          );
        } else {
          setAssessmentQuestions(SEED_ASSESSMENT_QUESTIONS);
        }
      }
    },
    [],
  );

  const resolveActiveTargetSheetId = useCallback((): string => {
    if (isPersonalSite) {
      return (
        sheetMeta?.spreadsheetId ||
        activeTeacherSite?.spreadsheetId ||
        publicSheetId ||
        ''
      );
    }
    return sheetMeta?.spreadsheetId || publicSheetId || DEFAULT_PUBLIC_SHEET_ID;
  }, [
    isPersonalSite,
    sheetMeta?.spreadsheetId,
    activeTeacherSite?.spreadsheetId,
    publicSheetId,
  ]);

  // Load public Google Sheet from URL query parameter (?sheet=ID) or saved config
  const loadPublicSheet = useCallback(
    async (
      spreadsheetId: string,
      tabName?: string,
      options?: {
        persistRootStorage?: boolean;
        classBoardTab?: string;
        fallbackPosts?: JournalPost[];
        fallbackClassBoard?: ClassBoardItem[];
        silentBackground?: boolean;
      },
    ) => {
      if (!spreadsheetId) return;
      const trackForegroundSync = !options?.silentBackground;
      if (trackForegroundSync) {
        setIsSyncing(true);
      }
      setSyncError(null);
      try {
        const preferredAssessTab =
          readSelectedAssessmentTabPreference(spreadsheetId);
        const cbTab = options?.classBoardTab || DEFAULT_CLASS_BOARD_TAB_NAME;
        const [
          fetched,
          remoteSettings,
          resData,
          assessData,
          cbItems,
          topicsData,
        ] = await Promise.all([
          fetchPostsFromPublicGviz(spreadsheetId, tabName),
          fetchSiteSettingsFromPublicGviz(spreadsheetId),
          fetchResourcesFromPublicGviz(spreadsheetId),
          fetchAssessmentFromPublicGviz(spreadsheetId, preferredAssessTab),
          fetchClassBoardFromPublicGviz(spreadsheetId, cbTab),
          fetchInteractiveTopicsFromPublicGviz(spreadsheetId),
        ]);
        setPosts(fetched);
        setPublicSheetId(spreadsheetId);
        setPublicTabName(tabName);
        setSheetMeta(null);
        setDataSourceMode('sheets-public');
        if (options?.persistRootStorage !== false) {
          localStorage.setItem(PUBLIC_SHEET_STORAGE_KEY, spreadsheetId);
        }
        applyRemoteSettingsIfEnabled(remoteSettings);
        applyLoadedResources(spreadsheetId, resData);
        applyLoadedAssessments(spreadsheetId, assessData);
        applyLoadedInteractiveTopics(spreadsheetId, topicsData);
        if (cbItems.length > 0) {
          setClassBoardItems(cbItems);
          setHasClassBoardTab(true);
          writeLocalClassBoardCache(spreadsheetId, cbItems);
        } else if (options?.fallbackClassBoard) {
          const cachedCb = readLocalClassBoardCache(spreadsheetId);
          setClassBoardItems(
            cachedCb && cachedCb.length > 0
              ? cachedCb
              : options.fallbackClassBoard,
          );
          setHasClassBoardTab(false);
        }
      } catch (err: any) {
        if (options?.fallbackPosts) {
          setPosts(options.fallbackPosts);
        }
        if (options?.fallbackClassBoard) {
          const cachedCb = readLocalClassBoardCache(spreadsheetId);
          setClassBoardItems(
            cachedCb && cachedCb.length > 0
              ? cachedCb
              : options.fallbackClassBoard,
          );
        }
        setSyncError(err?.message || '讀取公開試算表失敗。');
      } finally {
        if (trackForegroundSync) {
          setIsSyncing(false);
        }
      }
    },
    [
      applyRemoteSettingsIfEnabled,
      applyLoadedResources,
      applyLoadedAssessments,
      applyLoadedInteractiveTopics,
    ],
  );

  // Query parameter handlers + Root PesMath initial sheet loading
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!handledQueryStageRef.current) {
      handledQueryStageRef.current = true;
      const ximenParam = params.get('ximen');
      const class403Param = params.get('class403');
      const checkinParam = params.get('checkin');
      const meetingParam = params.get('meeting');
      const tabParam = params.get('tab');
      const topicParam = params.get('topic');
      if (!activeSiteSlug && topicParam) {
        pendingQueryTopicIdRef.current = topicParam;
      }
      if (
        !activeSiteSlug &&
        ximenParam &&
        (ximenParam === 'map' ||
          ximenParam === 'gallery' ||
          ximenParam === 'blocks' ||
          ximenParam === 'naming' ||
          ximenParam === 'supplement' ||
          ximenParam.startsWith('ximen_tab_'))
      ) {
        openXimenStage(ximenParam);
      } else if (
        !activeSiteSlug &&
        (class403Param === 'agenda' ||
          class403Param === 'news' ||
          class403Param === 'resources' ||
          class403Param === 'contact' ||
          class403Param === 'comments')
      ) {
        openClass403Stage(class403Param);
      } else if (
        checkinParam === 'teacher' ||
        (meetingParam &&
          checkinParam !== 'parent' &&
          checkinParam !== 'teacher-proxy')
      ) {
        setMeetingCheckinState({
          isOpen: true,
          audienceMode: 'teacher',
          meetingId: meetingParam || undefined,
        });
      } else if (
        tabParam === 'resources' ||
        window.location.hash === '#resources'
      ) {
        setIsResourcesHubOpen(true);
      } else if (
        !activeSiteSlug &&
        (tabParam === 'interactive' || window.location.hash === '#interactive')
      ) {
        setIsInteractiveTopicsHubOpen(true);
      } else if (
        tabParam === 'assessment' ||
        window.location.hash === '#assessment'
      ) {
        setIsAssessmentBankOpen(true);
      } else if (
        !activeSiteSlug &&
        (tabParam === 'community' || window.location.hash === '#community')
      ) {
        setIsDomainCommunityOpen(true);
      }
    }

    if (activeSiteSlug) return;

    const sheetParam = params.get('sheet');
    if (sheetParam) {
      void loadPublicSheet(sheetParam, undefined, {silentBackground: true});
    } else if (DEFAULT_PUBLIC_SHEET_ID) {
      void loadPublicSheet(DEFAULT_PUBLIC_SHEET_ID, DEFAULT_PUBLIC_SHEET_TAB, {
        silentBackground: true,
      });
    } else {
      const savedSheetId = localStorage.getItem(PUBLIC_SHEET_STORAGE_KEY);
      if (
        savedSheetId &&
        savedSheetId !== '1TYrCzrvZgxwd9nxygksgpUOSJVRb1L3aXCxtDIo4_4E'
      ) {
        void loadPublicSheet(savedSheetId, undefined, {silentBackground: true});
      } else if (savedSheetId === '1TYrCzrvZgxwd9nxygksgpUOSJVRb1L3aXCxtDIo4_4E') {
        localStorage.removeItem(PUBLIC_SHEET_STORAGE_KEY);
      }
    }
  }, [activeSiteSlug, loadPublicSheet, openXimenStage, openClass403Stage]);

  useEffect(() => {
    if (activeSiteSlug) return;
    const targetTopicId = pendingQueryTopicIdRef.current;
    if (!targetTopicId) return;
    const matched = interactiveTopics.find((t) => t.id === targetTopicId);
    if (!matched) return;
    pendingQueryTopicIdRef.current = null;
    handleOpenInteractiveTopic(matched);
  }, [activeSiteSlug, interactiveTopics, handleOpenInteractiveTopic]);

  // Isolated Loader for Personal Teacher Site (?site=<slug>)
  useEffect(() => {
    if (!isPersonalSite || !activeTeacherSite) return;
    const starterPosts = buildStarterTeacherPosts(
      activeTeacherSite.siteTitle,
      activeTeacherSite.ownerName || '教師',
    );
    const starterCb = buildStarterClassBoardItems(
      activeTeacherSite.siteTitle,
      activeTeacherSite.ownerName || '教師',
    );

    const targetId = (activeTeacherSite.spreadsheetId || '').trim();
    const targetTab = (activeTeacherSite.tabName || 'Posts').trim() || 'Posts';
    const cbTab =
      (activeTeacherSite.classBoardTabName || DEFAULT_CLASS_BOARD_TAB_NAME).trim() ||
      DEFAULT_CLASS_BOARD_TAB_NAME;

    if (!targetId) {
      lastPersonalSheetKeyRef.current = `${activeTeacherSite.siteSlug}|seed`;
      setSheetMeta(null);
      setPublicSheetId('');
      setPublicTabName(undefined);
      setDataSourceMode('seed');
      setPosts(starterPosts);
      setClassBoardItems(starterCb);
      setHasClassBoardTab(false);
      return;
    }

    const token = isCurrentUserSiteOwner ? getAccessToken() : null;
    const loadKey = `${activeTeacherSite.siteSlug}|${targetId}|${targetTab}|${cbTab}|${
      token ? 'api' : 'gviz'
    }`;
    if (lastPersonalSheetKeyRef.current === loadKey) return;
    lastPersonalSheetKeyRef.current = loadKey;

    if (token) {
      void (async () => {
        setSyncError(null);
        try {
          const meta = await fetchSpreadsheetMeta(targetId, token);
          const resolvedTab =
            meta.tabs.find(
              (t) => t.title.toLowerCase() === targetTab.toLowerCase(),
            )?.title || meta.activeTab;
          const preferredAssessTab = readSelectedAssessmentTabPreference(
            meta.spreadsheetId,
          );
          const foundCbTab = findClassBoardTab(meta.tabs, cbTab);
          const [fetched, resData, assessData, cbItems] = await Promise.all([
            fetchPostsFromSheetsApi(meta.spreadsheetId, resolvedTab, token),
            fetchResourcesFromSheetsApi(meta.spreadsheetId, meta.tabs, token),
            fetchAssessmentFromSheetsApi(
              meta.spreadsheetId,
              meta.tabs,
              token,
              preferredAssessTab,
            ),
            foundCbTab
              ? fetchClassBoardFromSheetsApi(
                  meta.spreadsheetId,
                  foundCbTab.title,
                  token,
                )
              : Promise.resolve<ClassBoardItem[]>([]),
          ]);
          setSheetMeta({...meta, activeTab: resolvedTab});
          setPosts(fetched);
          setPublicSheetId(meta.spreadsheetId);
          setPublicTabName(resolvedTab);
          setDataSourceMode('sheets-api');
          applyLoadedResources(meta.spreadsheetId, resData);
          applyLoadedAssessments(meta.spreadsheetId, assessData);
          if (foundCbTab) {
            setHasClassBoardTab(true);
            setClassBoardTabName(foundCbTab.title);
            setClassBoardItems(cbItems);
            writeLocalClassBoardCache(meta.spreadsheetId, cbItems);
          } else {
            setHasClassBoardTab(false);
            const cachedCb = readLocalClassBoardCache(meta.spreadsheetId);
            setClassBoardItems(
              cachedCb && cachedCb.length > 0 ? cachedCb : starterCb,
            );
          }
        } catch (err: any) {
          if (isSheetsAuthExpired(err)) {
            clearAccessToken();
            setHasAccessToken(false);
          }
          await loadPublicSheet(targetId, targetTab, {
            persistRootStorage: false,
            classBoardTab: cbTab,
            fallbackPosts: starterPosts,
            fallbackClassBoard: starterCb,
            silentBackground: true,
          });
        }
      })();
    } else {
      void loadPublicSheet(targetId, targetTab, {
        persistRootStorage: false,
        classBoardTab: cbTab,
        fallbackPosts: starterPosts,
        fallbackClassBoard: starterCb,
        silentBackground: true,
      });
    }
  }, [
    isPersonalSite,
    activeTeacherSite,
    isCurrentUserSiteOwner,
    hasAccessToken,
    loadPublicSheet,
    applyLoadedResources,
    applyLoadedAssessments,
  ]);

  // Real-time Firestore listener for ROOT site only (strictly disabled on ?site=<slug>)
  useEffect(() => {
    if (activeSiteSlug) return;

    const params = new URLSearchParams(window.location.search);
    const sheetParam = params.get('sheet');

    const unsubscribe = subscribeSharedSiteConfig(
      (cloudCfg) => {
        if (!cloudCfg) {
          hasCloudSiteConfigRef.current = false;
          return;
        }
        hasCloudSiteConfigRef.current = true;

        const cloudHeading = (cloudCfg.heroHeading ?? '').trim();
        const cloudDesc = (cloudCfg.heroDescription ?? '').trim();
        const isLegacyCloudHeading =
          !cloudHeading || cloudHeading.toLowerCase() === 'math knowledge';
        const isLegacyCloudDesc =
          !cloudDesc ||
          cloudDesc.startsWith('彙整pes數學教育上的106-115學年度領域會議紀錄') ||
          cloudDesc.startsWith('彙整歷學年度領域會議紀錄');

        setSiteSettings({
          siteTitle: cloudCfg.siteTitle,
          siteSubtitle: cloudCfg.siteSubtitle,
          heroHeading: isLegacyCloudHeading
            ? INITIAL_SITE_SETTINGS.heroHeading
            : cloudCfg.heroHeading,
          heroDescription: isLegacyCloudDesc
            ? INITIAL_SITE_SETTINGS.heroDescription
            : cloudCfg.heroDescription,
          sitePrimaryColor: cloudCfg.sitePrimaryColor
            ? normalizeHexColor(
                cloudCfg.sitePrimaryColor,
                INITIAL_SITE_SETTINGS.sitePrimaryColor ||
                  DEFAULT_SITE_PRIMARY_COLOR,
              )
            : INITIAL_SITE_SETTINGS.sitePrimaryColor ||
              DEFAULT_SITE_PRIMARY_COLOR,
          siteTemplate: cloudCfg.siteTemplate
            ? normalizeSiteTemplate(
                cloudCfg.siteTemplate,
                INITIAL_SITE_SETTINGS.siteTemplate || DEFAULT_SITE_TEMPLATE,
              )
            : INITIAL_SITE_SETTINGS.siteTemplate || DEFAULT_SITE_TEMPLATE,
          autoDynamicTitle: cloudCfg.autoDynamicTitle,
          autoTitleFromSheet: cloudCfg.autoTitleFromSheet,
          lockedCategories: cloudCfg.lockedCategories ?? [],
          ...(cloudCfg.customCategories !== undefined
            ? {customCategories: cloudCfg.customCategories}
            : {}),
          ...(cloudCfg.customTopicTags !== undefined
            ? {customTopicTags: cloudCfg.customTopicTags}
            : {}),
          ...(cloudCfg.customInteractiveTags !== undefined
            ? {customInteractiveTags: cloudCfg.customInteractiveTags}
            : {}),
          lockedNavOptions: cloudCfg.lockedNavOptions
            ? Array.from(
                new Set([...cloudCfg.lockedNavOptions, 'domain-community']),
              )
            : ['meeting-checkin', 'domain-community'],
          signatureStorageTarget: cloudCfg.signatureStorageTarget,
          signatureSheetId: cloudCfg.signatureSheetId,
          signatureSheetTabName: cloudCfg.signatureSheetTabName,
          signatureDriveFolderName: cloudCfg.signatureDriveFolderName,
          footerTitle: cloudCfg.footerTitle,
          footerTitleColor: cloudCfg.footerTitleColor,
          footerCopyright: cloudCfg.footerCopyright,
          footerContactEmail: cloudCfg.footerContactEmail,
          footerExtraNote: cloudCfg.footerExtraNote,
        });

        if (cloudCfg.hiddenOfficialAssetIds !== undefined) {
          setHiddenOfficialAssetIds(cloudCfg.hiddenOfficialAssetIds);
          try {
            localStorage.setItem(
              HIDDEN_OFFICIAL_ASSETS_STORAGE_KEY,
              JSON.stringify(cloudCfg.hiddenOfficialAssetIds),
            );
          } catch {
            // ignore storage errors
          }
        }

        if (!sheetParam && cloudCfg.spreadsheetId) {
          const nextKey = `${cloudCfg.spreadsheetId}|${cloudCfg.tabName}`;
          if (lastCloudSheetKeyRef.current !== nextKey) {
            lastCloudSheetKeyRef.current = nextKey;
            const token = getAccessToken();
            if (token) {
              void (async () => {
                try {
                  const meta = await fetchSpreadsheetMeta(
                    cloudCfg.spreadsheetId,
                    token,
                  );
                  const targetTab = cloudCfg.tabName || meta.activeTab;
                  const preferredAssessTab = readSelectedAssessmentTabPreference(
                    meta.spreadsheetId,
                  );
                  const [fetched, resData, assessData, topicsData] =
                    await Promise.all([
                      fetchPostsFromSheetsApi(
                        meta.spreadsheetId,
                        targetTab,
                        token,
                      ),
                      fetchResourcesFromSheetsApi(
                        meta.spreadsheetId,
                        meta.tabs,
                        token,
                      ),
                      fetchAssessmentFromSheetsApi(
                        meta.spreadsheetId,
                        meta.tabs,
                        token,
                        preferredAssessTab,
                      ),
                      fetchInteractiveTopicsFromSheetsApi(
                        meta.spreadsheetId,
                        meta.tabs,
                        token,
                      ),
                    ]);
                  setSheetMeta({...meta, activeTab: targetTab});
                  setPosts(fetched);
                  setPublicSheetId(meta.spreadsheetId);
                  setDataSourceMode('sheets-api');
                  localStorage.setItem(
                    PUBLIC_SHEET_STORAGE_KEY,
                    meta.spreadsheetId,
                  );
                  applyLoadedResources(meta.spreadsheetId, resData);
                  applyLoadedAssessments(meta.spreadsheetId, assessData);
                  applyLoadedInteractiveTopics(meta.spreadsheetId, topicsData);
                } catch {
                  await loadPublicSheet(
                    cloudCfg.spreadsheetId,
                    cloudCfg.tabName,
                  );
                }
              })();
            } else {
              void loadPublicSheet(cloudCfg.spreadsheetId, cloudCfg.tabName);
            }
          }
        }
      },
      (err) => {
        console.warn('Shared Firestore config listener notice:', err.message);
      },
    );

    return () => unsubscribe();
  }, [
    activeSiteSlug,
    loadPublicSheet,
    applyLoadedResources,
    applyLoadedAssessments,
    applyLoadedInteractiveTopics,
  ]);

  useEffect(() => {
    updateDynamicFavicon(posts.length, dataSourceMode);
  }, [posts.length, dataSourceMode]);

  // Automatically update browser <title> and meta tags based on active post, filters, and site settings
  useEffect(() => {
    const baseTitle = siteSettings.siteTitle.trim() || DEFAULT_SITE_SETTINGS.siteTitle;
    const baseSubtitle = siteSettings.siteSubtitle.trim();

    let nextTitle = baseTitle;
    let nextDesc = siteSettings.heroDescription.trim() || DEFAULT_SITE_SETTINGS.heroDescription;

    if (siteSettings.autoDynamicTitle) {
      if (activePost) {
        nextTitle = `${activePost.title} | ${baseTitle}`;
        if (activePost.summary && !checkPostLocked(activePost)) {
          nextDesc = activePost.summary;
        }
      } else if (searchQuery.trim()) {
        nextTitle = `搜尋「${searchQuery.trim()}」 | ${baseTitle}`;
      } else if (selectedYear !== '全部年度' || selectedCategory !== '全部分類') {
        const parts = [
          selectedYear !== '全部年度' ? selectedYear : '',
          selectedCategory !== '全部分類' ? selectedCategory : '',
        ].filter(Boolean);
        nextTitle = `${parts.join(' · ')} | ${baseTitle}`;
      } else if (baseSubtitle) {
        nextTitle = `${baseTitle} | ${baseSubtitle}`;
      }
    } else if (baseSubtitle) {
      nextTitle = `${baseTitle} | ${baseSubtitle}`;
    }

    document.title = nextTitle;

    const upsertMeta = (
      attr: 'name' | 'property',
      key: string,
      content: string,
    ) => {
      let el = document.querySelector(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };
    const canonicalUrl = `${window.location.origin}${window.location.pathname}${
      isPersonalSite && activeSiteSlug
        ? `?site=${encodeURIComponent(activeSiteSlug)}`
        : ''
    }${activePost ? `#post=${encodeURIComponent(activePost.slug)}` : ''}`;

    upsertMeta('property', 'og:title', nextTitle);
    upsertMeta('name', 'description', nextDesc);
    upsertMeta('property', 'og:description', nextDesc);
    upsertMeta('name', 'twitter:title', nextTitle);
    upsertMeta('name', 'twitter:description', nextDesc);
    upsertMeta('property', 'og:url', canonicalUrl);

    let canonicalLink = document.querySelector('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);
  }, [
    siteSettings,
    activePost,
    selectedCategory,
    selectedYear,
    searchQuery,
    isPersonalSite,
    activeSiteSlug,
  ]);

  // Deep-link hash support (#post=slug)
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#post=')) {
      const slug = decodeURIComponent(hash.slice('#post='.length));
      const found = posts.find((p) => p.slug === slug);
      if (found) setActivePost(found);
    }
  }, [posts]);

  // Derived filter options
  const availableYears = useMemo(() => {
    const set = new Set<string>();
    posts.forEach((p) => {
      if (!effectiveIncludeDrafts && p.status === 'Draft') return;
      const norm = normalizeAcademicYear(p.academicYear);
      if (norm) set.add(norm);
    });
    const sorted = Array.from(set).sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
      const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
      return nb - na || b.localeCompare(a);
    });
    return ['全部年度', ...sorted];
  }, [posts, effectiveIncludeDrafts]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    posts.forEach((p) => {
      if (!effectiveIncludeDrafts && p.status === 'Draft') return;
      parseCategories(p.category).forEach((cat) => set.add(cat));
    });
    return ['全部分類', ...Array.from(set)];
  }, [posts, effectiveIncludeDrafts]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts
      .filter((p) => {
        if (!effectiveIncludeDrafts && p.status === 'Draft') return false;
        if (
          selectedYear !== '全部年度' &&
          normalizeAcademicYear(p.academicYear) !== selectedYear
        ) {
          return false;
        }
        if (
          selectedCategory !== '全部分類' &&
          !parseCategories(p.category).includes(selectedCategory)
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
  }, [
    posts,
    effectiveIncludeDrafts,
    selectedYear,
    selectedCategory,
    searchQuery,
    checkPostLocked,
  ]);

  const featuredSpotlightPosts = useMemo(() => {
    const published = posts.filter((p) => p.status !== 'Draft');
    const flagged = published.filter((p) => p.isFeatured);
    const pool = flagged.length > 0 ? flagged : published.length > 0 ? published : posts;
    return pool.slice(0, 4);
  }, [posts]);

  const topicGroups = useMemo(
    () => groupPostsByTopic(filteredPosts, selectedCategory),
    [filteredPosts, selectedCategory],
  );

  const visibleResources = useMemo(() => {
    return resources
      .filter((r) => canManageCurrentSite || r.isPublic || r.isPinned)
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
  }, [resources, canManageCurrentSite, resourceGradeFilter]);

  const publishedAssessmentQuestions = useMemo(
    () =>
      assessmentQuestions.filter(
        (item) => item.isPublished || item.isFeatured,
      ),
    [assessmentQuestions],
  );

  const featuredSpotlightItems = useMemo<SpotlightEntry[]>(() => {
    const showJournal = personalVisibleChannels
      ? personalVisibleChannels.includes('journal')
      : true;
    const showResources = personalVisibleChannels
      ? personalVisibleChannels.includes('resources')
      : true;
    const showAssessment = personalVisibleChannels
      ? personalVisibleChannels.includes('assessment')
      : true;
    const showClassBoard = personalVisibleChannels
      ? personalVisibleChannels.includes('classboard')
      : false;
    const showInteractive =
      !isPersonalSite &&
      (personalVisibleChannels
        ? personalVisibleChannels.includes('ximen')
        : true);

    const entries: SpotlightEntry[] = [];

    if (showJournal) {
      posts
        .filter((p) => p.status !== 'Draft' && p.isFeatured)
        .forEach((p) => {
          entries.push({
            kind: 'post',
            id: `post:${p.slug}`,
            post: p,
          });
        });
    }

    if (showResources) {
      resources
        .filter((r) => r.isPinned)
        .forEach((r) => {
          entries.push({
            kind: 'resource',
            id: `resource:${r.id}`,
            resource: r,
          });
        });
    }

    if (showAssessment) {
      assessmentQuestions
        .filter((q) => q.isFeatured)
        .forEach((q) => {
          entries.push({
            kind: 'assessment',
            id: `assessment:${q.id}`,
            question: q,
          });
        });
    }

    if (showInteractive) {
      interactiveTopics
        .filter((t) => t.isFeatured)
        .forEach((t) => {
          entries.push({
            kind: 'interactive',
            id: `interactive:${t.id}`,
            topic: t,
          });
        });
    }

    if (showClassBoard) {
      classBoardItems
        .filter((cb) => cb.isPinned)
        .forEach((cb) => {
          entries.push({
            kind: 'classboard',
            id: `classboard:${cb.id}`,
            item: cb,
          });
        });
    }

    const parseDateTimestamp = (raw?: string): number => {
      if (!raw) return 0;
      const text = raw.trim();
      if (!text) return 0;

      // Full date: YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD or ROC YYY/MM/DD
      const fullMatch = text.match(/(\d{3,4})[-/.](\d{1,2})[-/.](\d{1,2})/);
      if (fullMatch) {
        const yRaw = Number(fullMatch[1]);
        const year = yRaw < 1911 ? yRaw + 1911 : yRaw;
        const month = Number(fullMatch[2]);
        const day = Number(fullMatch[3]);
        const ts = Date.UTC(year, Math.max(0, month - 1), Math.max(1, day));
        return Number.isFinite(ts) ? ts : 0;
      }

      // Academic year or standalone year: e.g. "114", "114學年度", "114上", "114下", "2026"
      const yearMatch = text.match(/(\d{3,4})/);
      if (yearMatch) {
        const yRaw = Number(yearMatch[1]);
        if (yRaw < 1911) {
          const baseYear = yRaw + 1911;
          const isSecondTerm = text.includes('下') || text.includes('春季');
          return isSecondTerm
            ? Date.UTC(baseYear + 1, 1, 1)
            : Date.UTC(baseYear, 8, 1);
        }
        return Date.UTC(yRaw, 0, 1);
      }

      const fallback = Date.parse(text);
      return Number.isFinite(fallback) ? fallback : 0;
    };

    const getSpotlightSortTime = (entry: SpotlightEntry): number => {
      switch (entry.kind) {
        case 'post':
          return parseDateTimestamp(entry.post.publishedAt);
        case 'resource':
          return parseDateTimestamp(entry.resource.publishedAt);
        case 'interactive':
          return parseDateTimestamp(entry.topic.publishedAt);
        case 'classboard':
          return parseDateTimestamp(entry.item.date || entry.item.updatedAt);
        case 'assessment':
          return parseDateTimestamp(entry.question.academicYear);
      }
    };

    if (entries.length > 0) {
      return entries
        .map((entry, idx) => ({
          entry,
          idx,
          sortTime: getSpotlightSortTime(entry),
        }))
        .sort((a, b) => b.sortTime - a.sortTime || a.idx - b.idx)
        .map((item) => item.entry);
    }

    if (showJournal) {
      const published = posts.filter((p) => p.status !== 'Draft');
      const pool = published.length > 0 ? published : posts;
      return pool.slice(0, 4).map((p) => ({
        kind: 'post' as const,
        id: `post:${p.slug}`,
        post: p,
      }));
    }

    if (showClassBoard && classBoardItems.length > 0) {
      return classBoardItems.slice(0, 4).map((cb) => ({
        kind: 'classboard' as const,
        id: `classboard:${cb.id}`,
        item: cb,
      }));
    }

    return [];
  }, [
    isPersonalSite,
    personalVisibleChannels,
    posts,
    resources,
    assessmentQuestions,
    interactiveTopics,
    classBoardItems,
  ]);

  const handleOpenResourcesHub = useCallback(
    (initialResource?: TeachingResource) => {
      setPendingEditResource(null);
      setPendingOpenResource(initialResource ?? null);
      setIsResourcesHubOpen(true);
    },
    [],
  );

  const handleEditResourceFromShowcase = useCallback(
    (resource: TeachingResource) => {
      setPendingOpenResource(null);
      setPendingEditResource(resource);
      setIsResourcesHubOpen(true);
    },
    [],
  );

  const handleEditInteractiveTopicFromShowcase = useCallback(
    (topic: InteractiveTopic) => {
      setPendingOpenInteractiveTopic(null);
      setPendingEditInteractiveTopic(topic);
      setIsInteractiveTopicsHubOpen(true);
    },
    [],
  );

  const handleOpenAssessmentBank = useCallback(
    (initialGrade?: string | null, initialQuestionId?: string | null) => {
      setPendingAssessmentGrade(initialGrade ?? null);
      setPendingAssessmentQuestionId(initialQuestionId ?? null);
      setIsAssessmentBankOpen(true);
    },
    [],
  );

  const aiGuideCatalog = useMemo(
    () =>
      buildGuideCatalog({
        posts,
        resources,
        assessmentQuestions,
        interactiveTopics,
        classBoardItems,
        savedDecksBySlug,
        canManageCurrentSite,
        isTeacherAdmin,
        isPersonalSite,
        showResourcesChannel:
          !isPersonalSite || personalVisibleChannels?.includes('resources') === true,
        showAssessmentChannel:
          !isPersonalSite || personalVisibleChannels?.includes('assessment') === true,
        showClassBoardChannel:
          isPersonalSite && personalVisibleChannels?.includes('classboard') !== false,
        checkPostLocked,
        checkInteractiveTopicLocked,
      }),
    [
      posts,
      resources,
      assessmentQuestions,
      interactiveTopics,
      classBoardItems,
      savedDecksBySlug,
      canManageCurrentSite,
      isTeacherAdmin,
      isPersonalSite,
      personalVisibleChannels,
      checkPostLocked,
      checkInteractiveTopicLocked,
    ],
  );

  const handleNavigateFromAiGuide = useCallback(
    (target: GuideTargetRef, secondaryAction?: 'deck' | 'ebook') => {
      setIsAiGuideOpen(false);
      if (target.kind === 'post') {
        if (secondaryAction === 'deck') {
          handleOpenArticleStaticPresentation(target.post);
        } else if (secondaryAction === 'ebook') {
          handleOpenPostEbook(target.post);
        } else {
          setActivePost(target.post);
        }
        return;
      }
      if (target.kind === 'resource') {
        if (secondaryAction === 'deck') {
          handleOpenArticleStaticPresentation(
            buildResourceDeckPost(target.resource),
          );
        } else {
          handleOpenResourcesHub(target.resource);
        }
        return;
      }
      if (target.kind === 'assessment') {
        handleOpenAssessmentBank(target.grade, target.questionId);
        return;
      }
      if (target.kind === 'interactive') {
        handleOpenInteractiveTopic(target.topic);
        return;
      }
      if (target.kind === 'deck') {
        handleOpenArticleStaticPresentation(target.targetPost);
        return;
      }
      if (target.kind === 'classboard') {
        handleOpenClassBoard(target.item.category);
      }
    },
    [
      handleOpenArticleStaticPresentation,
      handleOpenPostEbook,
      handleOpenResourcesHub,
      handleOpenAssessmentBank,
      handleOpenInteractiveTopic,
      handleOpenClassBoard,
    ],
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let total = 0;
    for (const p of posts) {
      if (!effectiveIncludeDrafts && p.status === 'Draft') continue;
      if (
        selectedYear !== '全部年度' &&
        normalizeAcademicYear(p.academicYear) !== selectedYear
      ) {
        continue;
      }
      total++;
      parseCategories(p.category).forEach((cat) => {
        counts.set(cat, (counts.get(cat) ?? 0) + 1);
      });
    }
    counts.set('全部分類', total);
    return counts;
  }, [posts, effectiveIncludeDrafts, selectedYear]);

  const yearCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let total = 0;
    for (const p of posts) {
      if (!effectiveIncludeDrafts && p.status === 'Draft') continue;
      total++;
      const norm = normalizeAcademicYear(p.academicYear);
      if (norm) {
        counts.set(norm, (counts.get(norm) ?? 0) + 1);
      }
    }
    counts.set('全部年度', total);
    return counts;
  }, [posts, effectiveIncludeDrafts]);

  // Auth handlers
  const handleSignIn = async (): Promise<{
    user: User;
    accessToken: string;
  } | null> => {
    setIsSigningIn(true);
    setSyncError(null);
    setGalleryAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setHasAccessToken(true);
        const teacherVerified = await checkIsTeacherAdmin(result.user);
        setIsTeacherAdmin(teacherVerified);
        const targetId = isPersonalSite
          ? activeTeacherSite?.spreadsheetId || publicSheetId || ''
          : publicSheetId || DEFAULT_PUBLIC_SHEET_ID;
        if (
          targetId &&
          dataSourceMode !== 'sheets-api' &&
          (!isPersonalSite || result.user.uid === activeTeacherSite?.ownerUid)
        ) {
          try {
            const meta = await fetchSpreadsheetMeta(targetId, result.accessToken);
            const preferredAssessTab = readSelectedAssessmentTabPreference(
              meta.spreadsheetId,
            );
            const foundCbTab = findClassBoardTab(
              meta.tabs,
              activeTeacherSite?.classBoardTabName || classBoardTabName,
            );
            const [
              fetched,
              remoteSettings,
              resData,
              assessData,
              cbItems,
              topicsData,
            ] = await Promise.all([
              fetchPostsFromSheetsApi(
                meta.spreadsheetId,
                activeTeacherSite?.tabName || meta.activeTab,
                result.accessToken,
              ),
              fetchSiteSettingsFromSheetsApi(
                meta.spreadsheetId,
                meta.tabs,
                result.accessToken,
              ),
              fetchResourcesFromSheetsApi(
                meta.spreadsheetId,
                meta.tabs,
                result.accessToken,
              ),
              fetchAssessmentFromSheetsApi(
                meta.spreadsheetId,
                meta.tabs,
                result.accessToken,
                preferredAssessTab,
              ),
              foundCbTab
                ? fetchClassBoardFromSheetsApi(
                    meta.spreadsheetId,
                    foundCbTab.title,
                    result.accessToken,
                  )
                : Promise.resolve<ClassBoardItem[]>([]),
              fetchInteractiveTopicsFromSheetsApi(
                meta.spreadsheetId,
                meta.tabs,
                result.accessToken,
              ),
            ]);
            setSheetMeta({
              ...meta,
              activeTab: activeTeacherSite?.tabName || meta.activeTab,
            });
            setPosts(fetched);
            setPublicSheetId(meta.spreadsheetId);
            setDataSourceMode('sheets-api');
            applyRemoteSettingsIfEnabled(remoteSettings, meta.title);
            applyLoadedResources(meta.spreadsheetId, resData);
            applyLoadedAssessments(meta.spreadsheetId, assessData);
            applyLoadedInteractiveTopics(meta.spreadsheetId, topicsData);
            if (foundCbTab) {
              setHasClassBoardTab(true);
              setClassBoardTabName(foundCbTab.title);
              setClassBoardItems(cbItems);
              writeLocalClassBoardCache(meta.spreadsheetId, cbItems);
            }
          } catch {
            // Keep existing view if signed-in account lacks permission on the public sheet
          }
        }
        return result;
      }
      return null;
    } catch (err: any) {
      const rawMsg = err?.message || '';
      const code = err?.code || '';
      const formatted =
        code === 'auth/network-request-failed'
          ? 'Google 登入連線逾時或驗證視窗遭到阻擋（auth/network-request-failed）。請確認網路連線正常，或改用 Safari / Chrome 獨立視窗開啟後再試。'
          : code === 'auth/popup-blocked'
            ? '瀏覽器阻擋了 Google 登入彈出視窗，請允許彈出視窗後重試。'
            : rawMsg.includes('access_denied') ||
                code === 'auth/popup-closed-by-user' ||
                code === 'auth/cancelled-popup-request'
              ? `Google 登入未完成（${code || 'access_denied'}）。若看到「應用程式目前處於測試階段 / 錯誤 403：access_denied」，請至 Google Cloud Console（專案 ${firebaseConfig.projectId}）的 OAuth 同意畫面 → 目標對象（Audience）→ 測試人員（Test users）加入您的 Gmail 帳號後重試。`
              : rawMsg || 'Google 登入授權失敗，請再試一次。';
      setSyncError(formatted);
      setGalleryAuthError(formatted);
      return null;
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSchoolSignIn = async () => {
    setIsSigningIn(true);
    setGalleryAuthError(null);
    try {
      const authedMember = await schoolGoogleSignIn();
      setUser(authedMember);
      setHasAccessToken(Boolean(getAccessToken()));
      const teacherVerified = await checkIsTeacherAdmin(authedMember);
      setIsTeacherAdmin(teacherVerified);
      setSchoolAccessPrompt((prev) =>
        prev.isOpen ? {...prev, isOpen: false} : prev,
      );
    } catch (err: any) {
      const rawMsg = err?.message || '';
      const code = err?.code || '';
      if (code === 'auth/network-request-failed') {
        setGalleryAuthError(
          'Google 帳號登入連線逾時或跨站驗證遭瀏覽器阻擋（auth/network-request-failed）。請確認網路連線正常，或改用 Safari / Chrome 獨立分頁開啟後重試。',
        );
      } else if (code === 'auth/popup-blocked') {
        setGalleryAuthError(
          '瀏覽器阻擋了 Google 登入彈出視窗，請允許彈出視窗後再試一次。',
        );
      } else if (
        rawMsg.includes('access_denied') ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setGalleryAuthError(
          `Google 帳號登入未完成（${code || 'access_denied'}）。若出現 403 access_denied，請管理老師至 Google Cloud Console 確認 OAuth 同意畫面已設為「外部（External）」並已發布，或稍後再試一次。`,
        );
      } else {
        setGalleryAuthError(
          rawMsg || 'Google 帳號登入失敗，請稍後再試一次。',
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleXimenSignIn = async () => {
    setIsSigningIn(true);
    setGalleryAuthError(null);
    try {
      const authedXimen = await ximenTeacherGoogleSignIn();
      setUser(authedXimen);
      setHasAccessToken(Boolean(getAccessToken()));
      const teacherVerified = await checkIsTeacherAdmin(authedXimen);
      setIsTeacherAdmin(teacherVerified);
      setSchoolAccessPrompt((prev) =>
        prev.isOpen ? {...prev, isOpen: false} : prev,
      );
    } catch (err: any) {
      const rawMsg = err?.message || '';
      const code = err?.code || '';
      if (code === 'auth/network-request-failed') {
        setGalleryAuthError(
          'Google 帳號登入連線逾時或跨站驗證遭瀏覽器阻擋（auth/network-request-failed）。請確認網路連線正常，或改用 Safari / Chrome 獨立分頁開啟後重試。',
        );
      } else if (code === 'auth/popup-blocked') {
        setGalleryAuthError(
          '瀏覽器阻擋了 Google 登入彈出視窗，請允許彈出視窗後再試一次。',
        );
      } else if (
        rawMsg.includes('access_denied') ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setGalleryAuthError(
          `西門教師帳號登入未完成（${code || 'access_denied'}）。請確認選取的是 @hmes.tp.edu.tw 西門國小教師帳號後再試。`,
        );
      } else {
        setGalleryAuthError(
          rawMsg || '西門教師帳號登入失敗，請稍後再試一次。',
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleStudentSignIn = async () => {
    setIsSigningIn(true);
    setGalleryAuthError(null);
    try {
      const authedStudent = await studentGoogleSignIn();
      setUser(authedStudent);
      setHasAccessToken(false);
      const teacherVerified = await checkIsTeacherAdmin(authedStudent);
      setIsTeacherAdmin(teacherVerified);
    } catch (err: any) {
      const rawMsg = err?.message || '';
      const code = err?.code || '';
      if (code === 'auth/network-request-failed') {
        setGalleryAuthError(
          'Google 帳號登入連線逾時或跨站驗證遭瀏覽器阻擋（auth/network-request-failed）。請確認網路連線正常，或改用 Safari / Chrome 獨立分頁開啟後重試。',
        );
      } else if (code === 'auth/popup-blocked') {
        setGalleryAuthError(
          '瀏覽器阻擋了 Google 登入彈出視窗，請允許彈出視窗後再試一次。',
        );
      } else {
        setGalleryAuthError(
          rawMsg || 'Google 帳號登入失敗，請稍後再試一次。',
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setIsTeacherAdmin(false);
    setHasAccessToken(false);
    setGalleryAuthError(null);
    setDeckModalState(null);
    setMinutesModalPost(null);
    if (dataSourceMode === 'sheets-api') {
      setDataSourceMode(publicSheetId ? 'sheets-public' : 'seed');
    }
  };

  // Sheets API Connection Handlers
  const handleConnectSheetApi = async (spreadsheetId: string) => {
    const token = getAccessToken();
    if (!token) {
      setSyncError('請先點擊「Sign in with Google」完成授權後再連線。');
      return;
    }
    setIsSyncing(true);
    setSyncError(null);
    try {
      const meta = await fetchSpreadsheetMeta(spreadsheetId, token);
      const preferredAssessTab = readSelectedAssessmentTabPreference(
        meta.spreadsheetId,
      );
      const foundCbTab = findClassBoardTab(meta.tabs, classBoardTabName);
      const [
        fetched,
        remoteSettings,
        resData,
        assessData,
        cbItems,
        topicsData,
      ] = await Promise.all([
        fetchPostsFromSheetsApi(meta.spreadsheetId, meta.activeTab, token),
        fetchSiteSettingsFromSheetsApi(meta.spreadsheetId, meta.tabs, token),
        fetchResourcesFromSheetsApi(meta.spreadsheetId, meta.tabs, token),
        fetchAssessmentFromSheetsApi(
          meta.spreadsheetId,
          meta.tabs,
          token,
          preferredAssessTab,
        ),
        foundCbTab
          ? fetchClassBoardFromSheetsApi(
              meta.spreadsheetId,
              foundCbTab.title,
              token,
            )
          : Promise.resolve<ClassBoardItem[]>([]),
        fetchInteractiveTopicsFromSheetsApi(
          meta.spreadsheetId,
          meta.tabs,
          token,
        ),
      ]);
      setSheetMeta(meta);
      setPosts(fetched);
      setPublicSheetId(meta.spreadsheetId);
      setDataSourceMode('sheets-api');
      if (!isPersonalSite) {
        localStorage.setItem(PUBLIC_SHEET_STORAGE_KEY, meta.spreadsheetId);
      } else if (isCurrentUserSiteOwner && activeTeacherSite) {
        await saveTeacherSiteConfig(activeTeacherSite.siteSlug, {
          ...activeTeacherSite,
          spreadsheetId: meta.spreadsheetId,
          tabName: meta.activeTab,
          classBoardTabName: foundCbTab?.title || activeTeacherSite.classBoardTabName,
        });
        lastPersonalSheetKeyRef.current = `${activeTeacherSite.siteSlug}|${meta.spreadsheetId}|${meta.activeTab}|${
          foundCbTab?.title || activeTeacherSite.classBoardTabName
        }|api`;
      }
      applyRemoteSettingsIfEnabled(remoteSettings, meta.title);
      applyLoadedResources(meta.spreadsheetId, resData);
      applyLoadedAssessments(meta.spreadsheetId, assessData);
      applyLoadedInteractiveTopics(meta.spreadsheetId, topicsData);
      if (foundCbTab) {
        setHasClassBoardTab(true);
        setClassBoardTabName(foundCbTab.title);
        setClassBoardItems(cbItems);
        writeLocalClassBoardCache(meta.spreadsheetId, cbItems);
      } else {
        setHasClassBoardTab(false);
      }
    } catch (err: any) {
      setSyncError(err?.message || '連線 Google Sheet API 失敗。');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSwitchSheetTab = async (tabName: string) => {
    const token = getAccessToken();
    if (!token || !sheetMeta) return;
    setIsSyncing(true);
    setSyncError(null);
    try {
      const fetched = await fetchPostsFromSheetsApi(
        sheetMeta.spreadsheetId,
        tabName,
        token,
      );
      setSheetMeta({...sheetMeta, activeTab: tabName});
      setPosts(fetched);
      if (isPersonalSite && isCurrentUserSiteOwner && activeTeacherSite) {
        await saveTeacherSiteConfig(activeTeacherSite.siteSlug, {
          ...activeTeacherSite,
          spreadsheetId: sheetMeta.spreadsheetId,
          tabName,
        });
      }
    } catch (err: any) {
      setSyncError(err?.message || '切換工作表分頁失敗。');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRefreshSync = async (silentBackground: boolean = false) => {
    if (dataSourceMode === 'sheets-api' && sheetMeta) {
      const token = getAccessToken();
      if (!token) {
        if (!silentBackground) {
          setSyncError('授權工作階段已過期，請重新登入 Google。');
        }
        return;
      }
      if (!silentBackground) {
        setIsSyncing(true);
      }
      setSyncError(null);
      try {
        const foundCbTab = findClassBoardTab(sheetMeta.tabs, classBoardTabName);
        const [
          fetched,
          remoteSettings,
          resData,
          assessData,
          cbItems,
          topicsData,
        ] = await Promise.all([
          fetchPostsFromSheetsApi(
            sheetMeta.spreadsheetId,
            sheetMeta.activeTab,
            token,
          ),
          fetchSiteSettingsFromSheetsApi(
            sheetMeta.spreadsheetId,
            sheetMeta.tabs,
            token,
          ),
          fetchResourcesFromSheetsApi(
            sheetMeta.spreadsheetId,
            sheetMeta.tabs,
            token,
          ),
          fetchAssessmentFromSheetsApi(
            sheetMeta.spreadsheetId,
            sheetMeta.tabs,
            token,
            assessmentTabName,
          ),
          foundCbTab
            ? fetchClassBoardFromSheetsApi(
                sheetMeta.spreadsheetId,
                foundCbTab.title,
                token,
              )
            : Promise.resolve<ClassBoardItem[]>([]),
          fetchInteractiveTopicsFromSheetsApi(
            sheetMeta.spreadsheetId,
            sheetMeta.tabs,
            token,
          ),
        ]);
        setPosts(fetched);
        applyRemoteSettingsIfEnabled(remoteSettings, sheetMeta.title);
        applyLoadedResources(sheetMeta.spreadsheetId, resData);
        applyLoadedAssessments(sheetMeta.spreadsheetId, assessData);
        applyLoadedInteractiveTopics(sheetMeta.spreadsheetId, topicsData);
        if (foundCbTab) {
          setHasClassBoardTab(true);
          setClassBoardItems(cbItems);
          writeLocalClassBoardCache(sheetMeta.spreadsheetId, cbItems);
        }
      } catch (err: any) {
        const msg = err?.message || '';
        if (
          msg.includes('401') ||
          msg.toLowerCase().includes('invalid authentication credentials') ||
          msg.toLowerCase().includes('unauthenticated') ||
          msg.toLowerCase().includes('invalid credentials')
        ) {
          clearAccessToken();
          setHasAccessToken(false);
          setSyncError('Google Sheets 授權工作階段已過期，請重新授權登入後再試。');
        } else if (!silentBackground) {
          setSyncError(msg || '重新同步 Google Sheet 失敗。');
        }
      } finally {
        if (!silentBackground) {
          setIsSyncing(false);
        }
      }
    } else if (dataSourceMode === 'sheets-public' && publicSheetId) {
      await loadPublicSheet(publicSheetId, publicTabName, {
        persistRootStorage: !isPersonalSite,
        classBoardTab: isPersonalSite ? classBoardTabName : undefined,
        silentBackground,
      });
    }
  };

  // Auto-refresh Google Sheet posts when switching back to this browser tab
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < 10000) return;
      lastFocusRefreshRef.current = now;
      if (
        dataSourceMode === 'sheets-api' ||
        dataSourceMode === 'sheets-public'
      ) {
        void handleRefreshSync(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange);
  });

  const handleCreatePersonalSiteSheet = async (withSeed: boolean = true) => {
    if (!activeTeacherSite || !isCurrentUserSiteOwner) return;
    let token = getAccessToken();
    if (!token) {
      const authRes = await handleSignIn();
      token = authRes?.accessToken || getAccessToken();
    }
    if (!token) {
      setSyncError(
        '請先完成 Google 帳號授權（需包含 Google Sheets 與 Drive 權限），才能自動建立您的專屬資料庫。',
      );
      return;
    }

    setIsSyncing(true);
    setSyncError(null);
    try {
      const ownerLabel =
        activeTeacherSite.ownerName || user?.displayName || '教師';
      const starterPosts = withSeed
        ? buildStarterTeacherPosts(activeTeacherSite.siteTitle, ownerLabel)
        : [];
      const starterCb = withSeed
        ? buildStarterClassBoardItems(activeTeacherSite.siteTitle, ownerLabel)
        : [];
      const {meta, posts: createdPosts, publicShareGranted} =
        await createAndSeedTeacherSiteSheet(token, {
          siteTitle: activeTeacherSite.siteTitle,
          siteSubtitle: activeTeacherSite.siteSubtitle,
          heroHeading:
            activeTeacherSite.heroHeading || activeTeacherSite.siteTitle,
          heroDescription: activeTeacherSite.heroDescription,
          sitePrimaryColor: normalizeHexColor(
            activeTeacherSite.sitePrimaryColor,
            DEFAULT_SITE_PRIMARY_COLOR,
          ),
          siteTemplate: normalizeSiteTemplate(
            activeTeacherSite.siteTemplate,
            DEFAULT_SITE_TEMPLATE,
          ),
          seedPosts: starterPosts,
          seedClassBoardRows: starterCb.map((item) => classBoardItemToRow(item)),
          classBoardHeaders: CLASS_BOARD_HEADERS,
        });

      await saveTeacherSiteConfig(activeTeacherSite.siteSlug, {
        ...activeTeacherSite,
        spreadsheetId: meta.spreadsheetId,
        tabName: 'Posts',
        classBoardTabName: DEFAULT_CLASS_BOARD_TAB_NAME,
      });

      setSheetMeta(meta);
      setPosts(createdPosts);
      setClassBoardItems(starterCb);
      setClassBoardTabName(DEFAULT_CLASS_BOARD_TAB_NAME);
      setHasClassBoardTab(true);
      setPublicSheetId(meta.spreadsheetId);
      setPublicTabName('Posts');
      setDataSourceMode('sheets-api');
      writeLocalClassBoardCache(meta.spreadsheetId, starterCb);
      lastPersonalSheetKeyRef.current = `${activeTeacherSite.siteSlug}|${meta.spreadsheetId}|Posts|${DEFAULT_CLASS_BOARD_TAB_NAME}|api`;

      if (!publicShareGranted) {
        setSyncError(
          '已建立您的專屬 Google Sheet 並完成綁定！但自動設定「知道連結者可檢視」未完成，請手動將該試算表分享設為「知道連結的任何人均可檢視」，學生與家長即可免登入瀏覽。',
        );
      }
    } catch (err: any) {
      if (isSheetsAuthExpired(err)) {
        clearAccessToken();
        setHasAccessToken(false);
        setSyncError('Google Sheets 授權已過期，請重新登入授權後再試。');
      } else {
        setSyncError(err?.message || '建立專屬 Google Sheet 失敗。');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCreateNewSheet = (withSeed: boolean = true) => {
    const token = getAccessToken();
    if (!token) {
      setSyncError('請先登入 Google 帳號以建立新的試算表資料庫。');
      return;
    }

    if (isPersonalSite && activeTeacherSite) {
      if (!isCurrentUserSiteOwner) {
        setSyncError('僅此網站擁有者可以建立並綁定個人專屬 Google Sheet。');
        return;
      }
      setConfirmState({
        isOpen: true,
        title: withSeed
          ? '建立個人專屬 Google Sheet 資料庫（含教學專欄＋班網範本）'
          : '建立全新空白個人 Google Sheet 資料庫',
        description:
          '系統將在您自己的 Google 雲端硬碟建立專屬試算表（完全不佔用系統管理者空間），自動建立 Posts、ClassBoard 與 Settings 分頁並完成綁定。',
        details: [
          `網站空間：${activeTeacherSite.siteTitle}`,
          '工作表分頁：Posts（教學專欄）、ClassBoard（班網 4 大功能）、Settings',
        ],
        confirmLabel: withSeed ? '確認建立並自動綁定' : '確認建立空白試算表',
        isDestructive: false,
        onConfirm: () => handleCreatePersonalSiteSheet(withSeed),
      });
      return;
    }

    const initialPosts = withSeed ? SEED_POSTS : [];
    setConfirmState({
      isOpen: true,
      title: withSeed
        ? '建立並初始化 Google Sheet 資料庫（含示範文章）'
        : '建立全新空白 Google Sheet 資料庫（從零開始）',
      description: withSeed
        ? '系統將在您的 Google 雲端硬碟建立名為「PesMath 數學教學社群資料庫」的新試算表，並寫入示範文章作為初始結構。'
        : '系統將在您的 Google 雲端硬碟建立只含標準欄位標題（Slug, Title, Summary, Content...）的空白試算表，方便您直接撰寫或匯入自己的全部內容。',
      details: [
        '工作表分頁名稱：Posts',
        withSeed
          ? `寫入初始文章數量：${SEED_POSTS.length} 筆`
          : '寫入初始文章數量：0 筆（空白資料庫）',
      ],
      confirmLabel: withSeed ? '確認建立並寫入示範資料' : '確認建立空白試算表',
      isDestructive: false,
      onConfirm: async () => {
        setIsSyncing(true);
        setSyncError(null);
        try {
          const {meta, posts: createdPosts} = await createAndSeedJournalSheet(
            token,
            initialPosts,
          );
          setSheetMeta(meta);
          setPosts(createdPosts);
          setPublicSheetId(meta.spreadsheetId);
          setDataSourceMode('sheets-api');
          localStorage.setItem(PUBLIC_SHEET_STORAGE_KEY, meta.spreadsheetId);
        } catch (err: any) {
          setSyncError(err?.message || '建立試算表失敗。');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleSavePost = async (post: JournalPost, isNew: boolean) => {
    if (!canManageCurrentSite) {
      throw new Error('僅限管理者可新增或編輯領域社群文章。');
    }
    const targetId = resolveActiveTargetSheetId();
    let token = getAccessToken();

    if (targetId) {
      if (!token) {
        const authResult = await handleSignIn();
        token = authResult?.accessToken || getAccessToken();
        if (!token) {
          throw new Error(
            '尚未完成 Google Sheets 寫入授權，文章編輯內容已保留，請完成 Google 授權後再點擊儲存發布。',
          );
        }
      }

      setIsSavingPost(true);
      setIsSyncing(true);
      setSyncError(null);
      try {
        const activeMeta =
          sheetMeta && sheetMeta.spreadsheetId === targetId
            ? sheetMeta
            : await fetchSpreadsheetMeta(targetId, token);
        const targetTab =
          (dataSourceMode === 'sheets-api' ? sheetMeta?.activeTab : '') ||
          publicTabName ||
          activeMeta.activeTab ||
          activeMeta.tabs[0]?.title ||
          DEFAULT_PUBLIC_SHEET_TAB ||
          'Posts';

        let targetRowIndex = post.rowIndex;
        if (!isNew && !targetRowIndex) {
          const remotePosts = await fetchPostsFromSheetsApi(
            activeMeta.spreadsheetId,
            targetTab,
            token,
          );
          targetRowIndex = remotePosts.find(
            (item) => item.slug === post.slug,
          )?.rowIndex;
        }

        if (isNew || !targetRowIndex) {
          await appendPostToSheet(
            activeMeta.spreadsheetId,
            targetTab,
            post,
            token,
          );
        } else {
          await updatePostInSheet(
            activeMeta.spreadsheetId,
            targetTab,
            targetRowIndex,
            post,
            token,
          );
        }

        const refreshed = await fetchPostsFromSheetsApi(
          activeMeta.spreadsheetId,
          targetTab,
          token,
        );
        setSheetMeta({
          ...activeMeta,
          activeTab: targetTab,
        });
        setDataSourceMode('sheets-api');
        setPosts(refreshed);

        if (activePost && activePost.slug === post.slug) {
          const updated = refreshed.find((item) => item.slug === post.slug);
          setActivePost(updated || post);
        }

        setPostEditorState({
          isOpen: false,
          initialPost: null,
          isNew: true,
        });
        return;
      } catch (err: any) {
        if (isSheetsAuthExpired(err)) {
          clearAccessToken();
          setHasAccessToken(false);
          throw new Error(
            'Google Sheets 登入授權已過期，請重新授權 Google 帳號後再點擊儲存（編輯內容已保留）。',
          );
        }
        const message = err?.message || '寫入 Google Sheet 失敗。';
        setSyncError(message);
        throw new Error(message);
      } finally {
        setIsSavingPost(false);
        setIsSyncing(false);
      }
    }

    // Session-only update when browsing local seed or JSON snapshot
    setPosts((prev) => {
      if (isNew) {
        return [post, ...prev];
      }
      return prev.map((item) => (item.slug === post.slug ? post : item));
    });
    if (activePost && activePost.slug === post.slug) {
      setActivePost(post);
    }
    setPostEditorState({
      isOpen: false,
      initialPost: null,
      isNew: true,
    });
  };

  const handleQuickPublishCommunityPost = async (post: JournalPost) => {
    if (!canManageCurrentSite) {
      throw new Error('僅限管理者可新增或上傳領域社群文章。');
    }
    const targetId = resolveActiveTargetSheetId();
    let token = getAccessToken();

    if (targetId) {
      if (!token) {
        const authResult = await handleSignIn();
        token = authResult?.accessToken || getAccessToken();
        if (!token) {
          throw new Error(
            '尚未完成 Google Sheets 寫入授權，本次資料尚未儲存至雲端試算表（表單內容已保留，請完成 Google 授權後再點擊「一鍵上傳並發布」）。',
          );
        }
      }

      setIsSyncing(true);
      setSyncError(null);
      try {
        const activeMeta =
          sheetMeta && sheetMeta.spreadsheetId === targetId
            ? sheetMeta
            : await fetchSpreadsheetMeta(targetId, token);
        const targetTab =
          publicTabName ||
          activeMeta.activeTab ||
          activeMeta.tabs[0]?.title ||
          DEFAULT_PUBLIC_SHEET_TAB ||
          'Posts';
        await appendPostToSheet(
          activeMeta.spreadsheetId,
          targetTab,
          post,
          token,
        );
        const refreshed = await fetchPostsFromSheetsApi(
          activeMeta.spreadsheetId,
          targetTab,
          token,
        );
        setSheetMeta({
          ...activeMeta,
          activeTab: targetTab,
        });
        setDataSourceMode('sheets-api');
        setPosts(refreshed);
        return;
      } catch (err: any) {
        if (isSheetsAuthExpired(err)) {
          clearAccessToken();
          setHasAccessToken(false);
          throw new Error(
            'Google Sheets 登入授權已過期，請重新授權 Google 帳號後再點擊發布（表單內容已保留）。',
          );
        }
        throw err;
      } finally {
        setIsSyncing(false);
      }
    }

    setPosts((prev) => [post, ...prev]);
  };

  const handleDeletePost = (post: JournalPost) => {
    if (!canManageCurrentSite) {
      setSyncError('僅限管理者可刪除領域社群文章。');
      return;
    }
    const targetId = resolveActiveTargetSheetId();
    const isSheetBacked = Boolean(targetId);

    setConfirmState({
      isOpen: true,
      title: isSheetBacked
        ? '確認從 Google Sheet 永久刪除此文章？'
        : '確認從目前清單移除此文章？',
      description: isSheetBacked
        ? `此操作將會從雲端試算表直接刪除這篇文章資料，刪除後無法自動復原。`
        : '此操作將從目前的展示清單中移除該篇文章（不會影響外部檔案）。',
      details: [
        `文章標題：${post.title}`,
        `索引代碼：${post.slug}`,
      ],
      confirmLabel: '確認刪除',
      isDestructive: true,
      onConfirm: async () => {
        if (targetId) {
          let token = getAccessToken();
          if (!token) {
            const authResult = await handleSignIn();
            token = authResult?.accessToken || getAccessToken();
            if (!token) {
              setSyncError('尚未完成 Google Sheets 寫入授權，無法刪除試算表文章。');
              return;
            }
          }
          setIsSyncing(true);
          setSyncError(null);
          try {
            const activeMeta =
              sheetMeta && sheetMeta.spreadsheetId === targetId
                ? sheetMeta
                : await fetchSpreadsheetMeta(targetId, token);
            const targetTab =
              (dataSourceMode === 'sheets-api' ? sheetMeta?.activeTab : '') ||
              publicTabName ||
              activeMeta.activeTab ||
              activeMeta.tabs[0]?.title ||
              DEFAULT_PUBLIC_SHEET_TAB ||
              'Posts';
            const activeTabObj = activeMeta.tabs.find(
              (t) => t.title === targetTab,
            );
            let targetRowIndex = post.rowIndex;
            if (!targetRowIndex) {
              const remotePosts = await fetchPostsFromSheetsApi(
                activeMeta.spreadsheetId,
                targetTab,
                token,
              );
              targetRowIndex = remotePosts.find(
                (item) => item.slug === post.slug,
              )?.rowIndex;
            }
            if (activeTabObj && targetRowIndex) {
              await deletePostFromSheet(
                activeMeta.spreadsheetId,
                activeTabObj.sheetId,
                targetRowIndex,
                token,
              );
              const refreshed = await fetchPostsFromSheetsApi(
                activeMeta.spreadsheetId,
                targetTab,
                token,
              );
              setSheetMeta({
                ...activeMeta,
                activeTab: targetTab,
              });
              setDataSourceMode('sheets-api');
              setPosts(refreshed);
            } else {
              setPosts((prev) =>
                prev.filter((item) => item.slug !== post.slug),
              );
            }
            if (activePost?.slug === post.slug) {
              setActivePost(null);
            }
            if (postEditorState.initialPost?.slug === post.slug) {
              setPostEditorState({
                isOpen: false,
                initialPost: null,
                isNew: true,
              });
            }
          } catch (err: any) {
            if (isSheetsAuthExpired(err)) {
              clearAccessToken();
              setHasAccessToken(false);
              setSyncError('Google Sheets 登入授權已過期，請重新登入後再試。');
            } else {
              setSyncError(err?.message || '刪除 Google Sheet 資料列失敗。');
            }
          } finally {
            setIsSyncing(false);
          }
        } else {
          setPosts((prev) => prev.filter((item) => item.slug !== post.slug));
          if (activePost?.slug === post.slug) {
            setActivePost(null);
          }
          if (postEditorState.initialPost?.slug === post.slug) {
            setPostEditorState({
              isOpen: false,
              initialPost: null,
              isNew: true,
            });
          }
        }
      },
    });
  };

  const handleSaveSiteSettings = async (
    nextSettings: SiteSettings,
  ): Promise<{success: boolean; message: string}> => {
    const mergedSettings: SiteSettings = {
      ...nextSettings,
      sitePrimaryColor: normalizeHexColor(
        nextSettings.sitePrimaryColor,
        DEFAULT_SITE_PRIMARY_COLOR,
      ),
      siteTemplate: normalizeSiteTemplate(
        nextSettings.siteTemplate,
        DEFAULT_SITE_TEMPLATE,
      ),
      signatureStorageTarget:
        nextSettings.signatureStorageTarget ??
        siteSettings.signatureStorageTarget,
      signatureSheetId:
        nextSettings.signatureSheetId ?? siteSettings.signatureSheetId,
      signatureSheetTabName:
        nextSettings.signatureSheetTabName ??
        siteSettings.signatureSheetTabName,
      signatureDriveFolderName:
        nextSettings.signatureDriveFolderName ??
        siteSettings.signatureDriveFolderName,
    };
    setSiteSettings(mergedSettings);
    setPreviewPrimaryColor(null);
    setPreviewSiteTemplate(null);
    setPreviewFooterDraft(null);
    const activeId = sheetMeta?.spreadsheetId || publicSheetId || '';
    const activeTab = sheetMeta?.activeTab || publicTabName || 'Posts';

    if (isPersonalSite && activeTeacherSite) {
      if (!isCurrentUserSiteOwner) {
        return {
          success: false,
          message: '僅本個人網站的申請教師本人可儲存網站設定。',
        };
      }
      try {
        await saveTeacherSiteConfig(activeTeacherSite.siteSlug, {
          ...activeTeacherSite,
          spreadsheetId: activeId || activeTeacherSite.spreadsheetId,
          tabName: activeTab || activeTeacherSite.tabName,
          siteTitle: mergedSettings.siteTitle,
          siteSubtitle: mergedSettings.siteSubtitle,
          heroHeading: mergedSettings.heroHeading,
          heroDescription: mergedSettings.heroDescription,
          sitePrimaryColor: mergedSettings.sitePrimaryColor,
          siteTemplate: mergedSettings.siteTemplate,
          autoDynamicTitle: mergedSettings.autoDynamicTitle,
          autoTitleFromSheet: mergedSettings.autoTitleFromSheet,
          lockedCategories: mergedSettings.lockedCategories ?? [],
          ...(mergedSettings.customCategories !== undefined
            ? {customCategories: mergedSettings.customCategories}
            : {}),
          ...(mergedSettings.customTopicTags !== undefined
            ? {customTopicTags: mergedSettings.customTopicTags}
            : {}),
          ...(mergedSettings.customInteractiveTags !== undefined
            ? {customInteractiveTags: mergedSettings.customInteractiveTags}
            : {}),
          signatureStorageTarget: mergedSettings.signatureStorageTarget,
          signatureSheetId: mergedSettings.signatureSheetId,
          signatureSheetTabName: mergedSettings.signatureSheetTabName,
          signatureDriveFolderName: mergedSettings.signatureDriveFolderName,
          footerTitle: mergedSettings.footerTitle,
          footerTitleColor: mergedSettings.footerTitleColor,
          footerCopyright: mergedSettings.footerCopyright,
          footerContactEmail: mergedSettings.footerContactEmail,
          footerExtraNote: mergedSettings.footerExtraNote,
        });
        return {
          success: true,
          message: '已即時儲存您的個人教學網站外觀與設定！',
        };
      } catch (err: any) {
        return {
          success: false,
          message: err?.message || '儲存個人網站設定失敗。',
        };
      }
    }

    let cloudSynced = false;
    let cloudErrorMsg = '';
    if (auth.currentUser) {
      try {
        await saveSharedSiteConfig({
          spreadsheetId: activeId,
          tabName: activeTab,
          ...mergedSettings,
          hiddenOfficialAssetIds,
        });
        hasCloudSiteConfigRef.current = true;
        cloudSynced = true;
      } catch (err: any) {
        cloudErrorMsg = err?.message || '雲端即時同步失敗';
      }
    }

    // Keep an existing Google Sheet Settings tab aligned automatically when writable
    // so the sheet never drifts behind Firestore siteConfig/main.
    if (dataSourceMode === 'sheets-api' && sheetMeta) {
      const token = getAccessToken();
      const hasSettingsTab = sheetMeta.tabs.some(
        (t) => t.title.toLowerCase() === 'settings',
      );
      if (token && hasSettingsTab) {
        try {
          await saveSiteSettingsToSheet(
            sheetMeta.spreadsheetId,
            mergedSettings,
            sheetMeta.tabs,
            token,
          );
        } catch (sheetErr) {
          console.warn('背景同步 Google Sheet Settings 分頁略過：', sheetErr);
        }
      }
    }

    const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
    const localRes = await saveSiteConfig(
      {
        spreadsheetId: activeId || undefined,
        tabName: activeTab,
        ...mergedSettings,
      },
      {idToken},
    );

    if (cloudSynced) {
      return {
        success: true,
        message: localRes.persistedToRepo
          ? '已即時同步至雲端資料庫（AI Studio 與 GitHub Pages 會同時變動！），並已寫入 site-config.json。'
          : '已即時同步至雲端資料庫！AI Studio 與 GitHub Pages 正式網站會立刻同時變動，無需重新布版。',
      };
    }

    if (cloudErrorMsg) {
      return {
        success: true,
        message: `已更新目前畫面，但雲端同步遇到權限提示（${cloudErrorMsg}）。請確認您是使用核准的管理員 Gmail 登入。`,
      };
    }

    return localRes;
  };

  const handleSaveSignatureStorageConfig = async (
    cfg: SignatureStorageConfig,
  ): Promise<{success: boolean; message: string}> => {
    const nextSettings: SiteSettings = {
      ...siteSettings,
      signatureStorageTarget: cfg.target,
      signatureSheetId: (cfg.sheetId || '').trim(),
      signatureSheetTabName: (cfg.sheetTabName || '').trim() || 'MeetingSignatures',
      signatureDriveFolderName:
        (cfg.driveFolderName || '').trim() || 'MeetingSignatures',
    };
    setSiteSettings(nextSettings);

    const activeId = sheetMeta?.spreadsheetId || publicSheetId || '';
    const activeTab = sheetMeta?.activeTab || publicTabName || 'Posts';

    if (isPersonalSite && activeTeacherSite) {
      if (!isCurrentUserSiteOwner) {
        return {
          success: false,
          message: '僅本個人網站的申請教師本人可變更簽名儲存位置設定。',
        };
      }
      try {
        await saveTeacherSiteConfig(activeTeacherSite.siteSlug, {
          ...activeTeacherSite,
          signatureStorageTarget: nextSettings.signatureStorageTarget,
          signatureSheetId: nextSettings.signatureSheetId,
          signatureSheetTabName: nextSettings.signatureSheetTabName,
          signatureDriveFolderName: nextSettings.signatureDriveFolderName,
        });
        return {
          success: true,
          message:
            cfg.target === 'sheet'
              ? `已儲存簽名儲存設定：Google Sheet 分頁「${nextSettings.signatureSheetTabName}」`
              : `已儲存簽名儲存設定：個人 Google 雲端硬碟「PesMath_Journal_Assets/${nextSettings.signatureDriveFolderName}」`,
        };
      } catch (err: any) {
        return {
          success: false,
          message: err?.message || '儲存個人網站簽名儲存設定失敗。',
        };
      }
    }

    if (!auth.currentUser) {
      return {
        success: false,
        message: '請先登入授權管理員帳號後再儲存設定。',
      };
    }

    try {
      await saveSharedSiteConfig({
        spreadsheetId: activeId,
        tabName: activeTab,
        ...nextSettings,
        hiddenOfficialAssetIds,
      });
      return {
        success: true,
        message:
          cfg.target === 'sheet'
            ? `已將全站簽名儲存位置設為 Google Sheet 分頁「${nextSettings.signatureSheetTabName}」！`
            : `已將全站簽名儲存位置設為個人 Google 雲端硬碟「PesMath_Journal_Assets/${nextSettings.signatureDriveFolderName}」！`,
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || '同步簽名儲存位置至雲端設定失敗。',
      };
    }
  };

  const handleSyncSettingsToSheet = (nextSettings: SiteSettings) => {
    if (dataSourceMode !== 'sheets-api' || !sheetMeta) {
      setSyncError('請先於「Google Sheets 連線」分頁連線可寫入的試算表。');
      return;
    }
    const token = getAccessToken();
    if (!token) {
      setSyncError('授權工作階段已過期，請重新登入 Google。');
      return;
    }

    setConfirmState({
      isOpen: true,
      title: isPersonalSite
        ? '確認將個人網站設定寫入您的 Google Sheet？'
        : '確認將網頁標題設定同步寫入 Google Sheet 並即時發布？',
      description: isPersonalSite
        ? `系統將在您試算表「${sheetMeta.title}」的「Settings」分頁更新個人網站標題與主色，並同步至個人網站設定。`
        : `系統將在試算表「${sheetMeta.title}」的「Settings」分頁更新網站標題，並同步至雲端即時設定，讓 AI Studio 與 GitHub Pages 同時變動。`,
      details: [
        `網站標題：${nextSettings.siteTitle}`,
        `社群副標題：${nextSettings.siteSubtitle}`,
        `首頁主標語：${nextSettings.heroHeading}`,
        `品牌主題主色：${normalizeHexColor(nextSettings.sitePrimaryColor, DEFAULT_SITE_PRIMARY_COLOR)}`,
        `網頁整體模板：${getSiteTemplateDefinition(nextSettings.siteTemplate).name}`,
      ],
      confirmLabel: '確認寫入並同步',
      isDestructive: false,
      onConfirm: async () => {
        setIsSyncing(true);
        setSyncError(null);
        try {
          const updatedTabs = await saveSiteSettingsToSheet(
            sheetMeta.spreadsheetId,
            nextSettings,
            sheetMeta.tabs,
            token,
          );
          setSheetMeta({...sheetMeta, tabs: updatedTabs});
          setSiteSettings((prev) => ({
            ...nextSettings,
            signatureStorageTarget: prev.signatureStorageTarget,
            signatureSheetId: prev.signatureSheetId,
            signatureSheetTabName: prev.signatureSheetTabName,
            signatureDriveFolderName: prev.signatureDriveFolderName,
          }));
          if (isPersonalSite && activeTeacherSite && isCurrentUserSiteOwner) {
            await saveTeacherSiteConfig(activeTeacherSite.siteSlug, {
              ...activeTeacherSite,
              spreadsheetId: sheetMeta.spreadsheetId,
              tabName: sheetMeta.activeTab,
              siteTitle: nextSettings.siteTitle,
              siteSubtitle: nextSettings.siteSubtitle,
              heroHeading: nextSettings.heroHeading,
              heroDescription: nextSettings.heroDescription,
              sitePrimaryColor: nextSettings.sitePrimaryColor,
              siteTemplate: normalizeSiteTemplate(
                nextSettings.siteTemplate,
                DEFAULT_SITE_TEMPLATE,
              ),
              autoDynamicTitle: nextSettings.autoDynamicTitle,
              autoTitleFromSheet: nextSettings.autoTitleFromSheet,
              lockedCategories: nextSettings.lockedCategories ?? [],
              ...(nextSettings.customCategories !== undefined
                ? {customCategories: nextSettings.customCategories}
                : {}),
              ...(nextSettings.customTopicTags !== undefined
                ? {customTopicTags: nextSettings.customTopicTags}
                : {}),
              ...(nextSettings.customInteractiveTags !== undefined
                ? {customInteractiveTags: nextSettings.customInteractiveTags}
                : {}),
              footerTitle: nextSettings.footerTitle,
              footerTitleColor: nextSettings.footerTitleColor,
              footerCopyright: nextSettings.footerCopyright,
              footerContactEmail: nextSettings.footerContactEmail,
              footerExtraNote: nextSettings.footerExtraNote,
            });
          } else if (!isPersonalSite) {
            void saveSiteConfig({
              spreadsheetId: sheetMeta.spreadsheetId,
              tabName: sheetMeta.activeTab,
              ...nextSettings,
            });
            if (auth.currentUser) {
              try {
                await saveSharedSiteConfig({
                  spreadsheetId: sheetMeta.spreadsheetId,
                  tabName: sheetMeta.activeTab,
                  ...siteSettings,
                  ...nextSettings,
                  hiddenOfficialAssetIds,
                });
              } catch (cloudErr: any) {
                console.warn('Firestore 雲端設定同步略過：', cloudErr);
              }
            }
          }
        } catch (err: any) {
          setSyncError(err?.message || '寫入 Settings 分頁失敗。');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleSaveTeacherSiteChannels = async (
    nextChannels: TeacherSiteEnabledChannels,
  ) => {
    if (!isPersonalSite || !activeTeacherSite || !isCurrentUserSiteOwner) {
      throw new Error('僅此網站擁有者可以調整個人網站頻道設定。');
    }
    await saveTeacherSiteConfig(activeTeacherSite.siteSlug, {
      ...activeTeacherSite,
      enabledChannels: nextChannels,
    });
    if (
      (activePortalChannel === 'classboard' && !nextChannels.classBoard) ||
      (activePortalChannel === 'resources' && !nextChannels.resources) ||
      (activePortalChannel === 'assessment' && !nextChannels.assessment) ||
      (activePortalChannel === 'journal' && !nextChannels.journal)
    ) {
      setActivePortalChannel('all');
    }
  };

  const isSheetsAuthExpired = (err: unknown): boolean => {
    const msg = (
      err instanceof Error ? err.message : String(err ?? '')
    ).toLowerCase();
    return (
      msg.includes('401') ||
      msg.includes('unauthenticated') ||
      msg.includes('invalid authentication credentials') ||
      msg.includes('invalid credentials')
    );
  };

  const handleInitializeClassBoardTab = async () => {
    const targetId = resolveActiveTargetSheetId();
    if (!targetId) {
      await handleCreatePersonalSiteSheet(true);
      return;
    }
    let token = getAccessToken();
    if (!token) {
      const authRes = await handleSignIn();
      token = authRes?.accessToken || getAccessToken();
    }
    if (!token) {
      throw new Error('請先完成 Google 帳號授權，才能在試算表建立 ClassBoard 班網分頁。');
    }
    setIsSyncing(true);
    setSyncError(null);
    try {
      const activeMeta =
        sheetMeta && sheetMeta.spreadsheetId === targetId
          ? sheetMeta
          : await fetchSpreadsheetMeta(targetId, token);
      const seedItems =
        classBoardItems.length > 0
          ? classBoardItems
          : buildStarterClassBoardItems(
              siteSettings.siteTitle,
              activeTeacherSite?.ownerName || user?.displayName || '教師',
            );
      const ensured = await ensureClassBoardTabExists(
        activeMeta.spreadsheetId,
        activeMeta.tabs,
        token,
        seedItems,
        classBoardTabName,
      );
      const refreshed = await fetchClassBoardFromSheetsApi(
        activeMeta.spreadsheetId,
        ensured.tabName,
        token,
      );
      setSheetMeta({
        ...activeMeta,
        activeTab: publicTabName || activeMeta.activeTab,
        tabs: ensured.tabs,
      });
      setHasClassBoardTab(true);
      setClassBoardTabName(ensured.tabName);
      setClassBoardItems(refreshed);
      writeLocalClassBoardCache(activeMeta.spreadsheetId, refreshed);
      if (isPersonalSite && activeTeacherSite && isCurrentUserSiteOwner) {
        await saveTeacherSiteConfig(activeTeacherSite.siteSlug, {
          ...activeTeacherSite,
          classBoardTabName: ensured.tabName,
        });
      }
    } catch (err: any) {
      if (isSheetsAuthExpired(err)) {
        clearAccessToken();
        setHasAccessToken(false);
        throw new Error('Google 授權已過期，請重新登入授權後再試。');
      }
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveClassBoardItem = async (
    item: ClassBoardItem,
    isNew: boolean,
  ) => {
    if (!canManageCurrentSite) {
      throw new Error('僅此網站擁有者可以新增或編輯班網內容。');
    }
    const targetId = resolveActiveTargetSheetId();
    if (!targetId) {
      setClassBoardItems((prev) =>
        isNew
          ? [item, ...prev]
          : prev.map((existing) => (existing.id === item.id ? item : existing)),
      );
      return;
    }

    let token = getAccessToken();
    if (!token) {
      const authRes = await handleSignIn();
      token = authRes?.accessToken || getAccessToken();
      if (!token) {
        throw new Error('尚未完成 Google Sheets 寫入授權，請完成授權後再儲存。');
      }
    }

    setIsSyncing(true);
    setSyncError(null);
    try {
      const activeMeta =
        sheetMeta && sheetMeta.spreadsheetId === targetId
          ? sheetMeta
          : await fetchSpreadsheetMeta(targetId, token);
      const ensured = await ensureClassBoardTabExists(
        activeMeta.spreadsheetId,
        activeMeta.tabs,
        token,
        classBoardItems,
        classBoardTabName,
      );
      const existingItems = await fetchClassBoardFromSheetsApi(
        activeMeta.spreadsheetId,
        ensured.tabName,
        token,
      );
      const matchedRow =
        !isNew && item.rowIndex
          ? item.rowIndex
          : existingItems.find((existing) => existing.id === item.id)?.rowIndex;

      if (isNew || !matchedRow) {
        await appendClassBoardItemToSheet(
          activeMeta.spreadsheetId,
          ensured.tabName,
          item,
          token,
        );
      } else {
        await updateClassBoardItemInSheet(
          activeMeta.spreadsheetId,
          ensured.tabName,
          matchedRow,
          item,
          token,
        );
      }

      const refreshed = await fetchClassBoardFromSheetsApi(
        activeMeta.spreadsheetId,
        ensured.tabName,
        token,
      );
      setSheetMeta({
        ...activeMeta,
        activeTab: publicTabName || activeMeta.activeTab,
        tabs: ensured.tabs,
      });
      setDataSourceMode('sheets-api');
      setHasClassBoardTab(true);
      setClassBoardTabName(ensured.tabName);
      setClassBoardItems(refreshed);
      writeLocalClassBoardCache(activeMeta.spreadsheetId, refreshed);
    } catch (err: any) {
      if (isSheetsAuthExpired(err)) {
        clearAccessToken();
        setHasAccessToken(false);
        throw new Error('Google Sheets 授權已過期，請重新登入授權後再儲存。');
      }
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDeleteClassBoardItem = async (item: ClassBoardItem) => {
    if (!canManageCurrentSite) {
      throw new Error('僅此網站擁有者可以刪除班網項目。');
    }
    const targetId = resolveActiveTargetSheetId();
    if (!targetId) {
      setClassBoardItems((prev) => prev.filter((x) => x.id !== item.id));
      return;
    }

    let token = getAccessToken();
    if (!token) {
      const authRes = await handleSignIn();
      token = authRes?.accessToken || getAccessToken();
      if (!token) {
        throw new Error('尚未完成 Google Sheets 寫入授權，請完成授權後再刪除。');
      }
    }

    setIsSyncing(true);
    setSyncError(null);
    try {
      const activeMeta =
        sheetMeta && sheetMeta.spreadsheetId === targetId
          ? sheetMeta
          : await fetchSpreadsheetMeta(targetId, token);
      const cbTab = findClassBoardTab(activeMeta.tabs, classBoardTabName);
      if (!cbTab) {
        throw new Error('在試算表中找不到「ClassBoard」班網分頁。');
      }
      const existingItems = await fetchClassBoardFromSheetsApi(
        activeMeta.spreadsheetId,
        cbTab.title,
        token,
      );
      const targetRow =
        item.rowIndex ||
        existingItems.find((existing) => existing.id === item.id)?.rowIndex;
      if (!targetRow) {
        throw new Error('在 Google Sheet 中找不到此筆班網項目。');
      }
      await deleteClassBoardItemFromSheet(
        activeMeta.spreadsheetId,
        cbTab.sheetId,
        targetRow,
        token,
      );
      const refreshed = await fetchClassBoardFromSheetsApi(
        activeMeta.spreadsheetId,
        cbTab.title,
        token,
      );
      setSheetMeta({
        ...activeMeta,
        activeTab: publicTabName || activeMeta.activeTab,
      });
      setClassBoardItems(refreshed);
      writeLocalClassBoardCache(activeMeta.spreadsheetId, refreshed);
    } catch (err: any) {
      if (isSheetsAuthExpired(err)) {
        clearAccessToken();
        setHasAccessToken(false);
        throw new Error('Google Sheets 授權已過期，請重新登入授權後再刪除。');
      }
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncSeedResourcesToSheet = async () => {
    const targetId = resolveActiveTargetSheetId();
    if (!targetId) {
      setSyncError('尚未連結目標 Google 試算表。');
      return;
    }
    let token = getAccessToken();
    if (!token) {
      const authResult = await handleSignIn();
      token = authResult?.accessToken || getAccessToken();
    }
    if (!token) {
      setSyncError('請先登入並授權 Google Sheets 寫入權限後，再同步資源分頁。');
      return;
    }
    setIsSyncing(true);
    setSyncError(null);
    try {
      const activeMeta =
        sheetMeta && sheetMeta.spreadsheetId === targetId
          ? sheetMeta
          : await fetchSpreadsheetMeta(targetId, token);
      const ensured = await ensureResourcesTabExists(
        activeMeta.spreadsheetId,
        activeMeta.tabs,
        token,
      );
      const existingRemote = await fetchResourcesFromSheetsApi(
        activeMeta.spreadsheetId,
        ensured.tabs,
        token,
      );
      if (existingRemote.resources.length === 0 && resources.length > 0) {
        await batchAppendResourcesToSheet(
          activeMeta.spreadsheetId,
          ensured.tabName,
          resources,
          token,
          existingRemote.headerRow,
        );
      }
      const refreshed = await fetchResourcesFromSheetsApi(
        activeMeta.spreadsheetId,
        ensured.tabs,
        token,
      );
      setSheetMeta({
        ...activeMeta,
        activeTab: publicTabName || activeMeta.activeTab,
        tabs: ensured.tabs,
      });
      const mergedRefreshed = mergeBuiltInTeachingResources(
        refreshed.resources,
        dismissedSeedResourceIdsRef.current,
      );
      setDataSourceMode('sheets-api');
      setHasRemoteResourcesTab(true);
      setResources(mergedRefreshed);
      writeLocalResourcesCache(activeMeta.spreadsheetId, mergedRefreshed);
    } catch (err: any) {
      if (isSheetsAuthExpired(err)) {
        clearAccessToken();
        setHasAccessToken(false);
        setSyncError(
          'Google Sheets 登入授權已過期，請重新點擊「授權 Google Sheets 寫入權限」後再試一次。',
        );
      } else {
        setSyncError(err?.message || '建立並寫入 Resources 分頁失敗。');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveResource = async (
    resource: TeachingResource,
    isNew: boolean,
  ) => {
    const targetId = resolveActiveTargetSheetId();
    let token = getAccessToken();

    if (targetId) {
      if (!token) {
        const authResult = await handleSignIn();
        token = authResult?.accessToken || getAccessToken();
        if (!token) {
          throw new Error(
            '尚未完成 Google Sheets 寫入授權，本次資源尚未儲存至雲端試算表（為避免重新整理後遺失，請完成 Google 授權後再點擊「確認發布資源」，表單內容已保留）。',
          );
        }
      }

      setIsSyncing(true);
      setSyncError(null);
      try {
        const activeMeta =
          sheetMeta && sheetMeta.spreadsheetId === targetId
            ? sheetMeta
            : await fetchSpreadsheetMeta(targetId, token);
        const ensured = await ensureResourcesTabExists(
          activeMeta.spreadsheetId,
          activeMeta.tabs,
          token,
        );
        const existingRemote = await fetchResourcesFromSheetsApi(
          activeMeta.spreadsheetId,
          ensured.tabs,
          token,
        );

        // If tab was newly created just now, keep any other existing local items synced too
        if (ensured.createdNow) {
          const existingLocal = resources.filter((r) => r.id !== resource.id);
          if (existingLocal.length > 0) {
            await batchAppendResourcesToSheet(
              activeMeta.spreadsheetId,
              ensured.tabName,
              existingLocal,
              token,
              existingRemote.headerRow,
            );
          }
          await appendResourceToSheet(
            activeMeta.spreadsheetId,
            ensured.tabName,
            resource,
            token,
            existingRemote.headerRow,
          );
        } else {
          const matchedRow =
            !isNew && resource.rowIndex
              ? resource.rowIndex
              : existingRemote.resources.find((r) => r.id === resource.id)
                  ?.rowIndex;

          if (isNew || !matchedRow) {
            await appendResourceToSheet(
              activeMeta.spreadsheetId,
              ensured.tabName,
              resource,
              token,
              existingRemote.headerRow,
            );
          } else {
            await updateResourceInSheet(
              activeMeta.spreadsheetId,
              ensured.tabName,
              matchedRow,
              resource,
              token,
              existingRemote.headerRow,
            );
          }
        }

        const refreshed = await fetchResourcesFromSheetsApi(
          activeMeta.spreadsheetId,
          ensured.tabs,
          token,
        );
        setSheetMeta({
          ...activeMeta,
          activeTab: publicTabName || activeMeta.activeTab,
          tabs: ensured.tabs,
        });
        const mergedRefreshed = mergeBuiltInTeachingResources(
          refreshed.resources,
          dismissedSeedResourceIdsRef.current,
        );
        setDataSourceMode('sheets-api');
        setHasRemoteResourcesTab(true);
        setResources(mergedRefreshed);
        writeLocalResourcesCache(activeMeta.spreadsheetId, mergedRefreshed);
        return;
      } catch (err: any) {
        if (isSheetsAuthExpired(err)) {
          clearAccessToken();
          setHasAccessToken(false);
          throw new Error(
            'Google Sheets 登入授權已過期，請重新授權 Google 帳號後再點擊「確認發布資源」（表單內容已保留）。',
          );
        }
        throw err;
      } finally {
        setIsSyncing(false);
      }
    }

    // Fallback: only used when no Google Sheet is configured at all
    setResources((prev) => {
      const next = isNew
        ? [resource, ...prev]
        : prev.map((item) => (item.id === resource.id ? resource : item));
      writeLocalResourcesCache(targetId, next);
      return next;
    });
  };

  const handleDeleteResource = (resource: TeachingResource) => {
    const targetId = resolveActiveTargetSheetId();
    const isRemoteSheetTarget = Boolean(
      targetId && (hasRemoteResourcesTab || sheetMeta),
    );

    setConfirmState({
      isOpen: true,
      title: isRemoteSheetTarget
        ? '確認從 Google Sheet 刪除此教學資源？'
        : '確認從教學資源清單移除此項目？',
      description: isRemoteSheetTarget
        ? `即將自 Google 試算表「${sheetMeta?.title || 'Resources'}」分頁永久刪除這筆教學資源（若重新整理後尚未取得寫入授權，確認時將先跳出 Google 授權視窗）。`
        : '此操作將從目前的本機資源列表中移除該項目。',
      details: [
        `資源標題：${resource.title}`,
        `年段與類型：${formatResourceGradeBand(resource.gradeBand)} · ${resource.resourceType}`,
      ],
      confirmLabel: '確認刪除',
      isDestructive: true,
      onConfirm: async () => {
        if (isRemoteSheetTarget && targetId) {
          let token = getAccessToken();
          if (!token) {
            const authResult = await handleSignIn();
            token = authResult?.accessToken || getAccessToken();
          }
          if (!token) {
            setSyncError(
              '尚未完成 Google Sheets 寫入授權，已取消刪除以確保與雲端試算表一致。',
            );
            return;
          }

          setIsSyncing(true);
          setSyncError(null);
          try {
            const activeMeta =
              sheetMeta && sheetMeta.spreadsheetId === targetId
                ? sheetMeta
                : await fetchSpreadsheetMeta(targetId, token);
            const resTab = findResourcesTab(activeMeta.tabs);
            if (!resTab) {
              throw new Error('找不到「Resources」教學資源分頁。');
            }
            const existingRemote = await fetchResourcesFromSheetsApi(
              activeMeta.spreadsheetId,
              activeMeta.tabs,
              token,
            );
            const targetRowIndex =
              resource.rowIndex ||
              existingRemote.resources.find((r) => r.id === resource.id)
                ?.rowIndex;
            if (!targetRowIndex) {
              if (BUILT_IN_MERGED_RESOURCE_IDS.has(resource.id)) {
                dismissedSeedResourceIdsRef.current.add(resource.id);
                setResources((prev) => {
                  const next = prev.filter((item) => item.id !== resource.id);
                  writeLocalResourcesCache(activeMeta.spreadsheetId, next);
                  return next;
                });
                return;
              }
              throw new Error(
                '在 Google Sheet 中找不到此資源列，請按「重新同步」後再試。',
              );
            }
            await deleteResourceFromSheet(
              activeMeta.spreadsheetId,
              resTab.sheetId,
              targetRowIndex,
              token,
            );
            const refreshed = await fetchResourcesFromSheetsApi(
              activeMeta.spreadsheetId,
              activeMeta.tabs,
              token,
            );
            const mergedRefreshed = mergeBuiltInTeachingResources(
              refreshed.resources,
              dismissedSeedResourceIdsRef.current,
            );
            setSheetMeta({
              ...activeMeta,
              activeTab: publicTabName || activeMeta.activeTab,
            });
            setDataSourceMode('sheets-api');
            setResources(mergedRefreshed);
            writeLocalResourcesCache(
              activeMeta.spreadsheetId,
              mergedRefreshed,
            );
          } catch (err: any) {
            if (isSheetsAuthExpired(err)) {
              clearAccessToken();
              setHasAccessToken(false);
              setSyncError(
                'Google Sheets 登入授權已過期，請重新授權後再試一次。',
              );
            } else {
              setSyncError(err?.message || '刪除 Google Sheet 教學資源失敗。');
            }
          } finally {
            setIsSyncing(false);
          }
        } else {
          if (BUILT_IN_MERGED_RESOURCE_IDS.has(resource.id)) {
            dismissedSeedResourceIdsRef.current.add(resource.id);
          }
          setResources((prev) => {
            const next = prev.filter((item) => item.id !== resource.id);
            writeLocalResourcesCache(targetId, next);
            return next;
          });
        }
      },
    });
  };

  const handleSyncSeedInteractiveTopicsToSheet = async () => {
    const targetId = resolveActiveTargetSheetId();
    if (!targetId) {
      setSyncError('尚未連結目標 Google 試算表。');
      return;
    }
    let token = getAccessToken();
    if (!token) {
      const authResult = await handleSignIn();
      token = authResult?.accessToken || getAccessToken();
    }
    if (!token) {
      setSyncError('請先登入並授權 Google Sheets 寫入權限後，再同步互動專題分頁。');
      return;
    }
    setIsSyncing(true);
    setSyncError(null);
    try {
      const activeMeta =
        sheetMeta && sheetMeta.spreadsheetId === targetId
          ? sheetMeta
          : await fetchSpreadsheetMeta(targetId, token);
      const ensured = await ensureInteractiveTopicsTabExists(
        activeMeta.spreadsheetId,
        activeMeta.tabs,
        token,
      );
      const existingRemote = await fetchInteractiveTopicsFromSheetsApi(
        activeMeta.spreadsheetId,
        ensured.tabs,
        token,
      );
      if (existingRemote.topics.length === 0 && interactiveTopics.length > 0) {
        await batchAppendInteractiveTopicsToSheet(
          activeMeta.spreadsheetId,
          ensured.tabName,
          interactiveTopics,
          token,
          existingRemote.headerRow,
        );
      }
      const refreshed = await fetchInteractiveTopicsFromSheetsApi(
        activeMeta.spreadsheetId,
        ensured.tabs,
        token,
      );
      setSheetMeta({
        ...activeMeta,
        activeTab: publicTabName || activeMeta.activeTab,
        tabs: ensured.tabs,
      });
      setDataSourceMode('sheets-api');
      setHasRemoteInteractiveTopicsTab(true);
      setInteractiveTopics(refreshed.topics);
      writeLocalInteractiveTopicsCache(activeMeta.spreadsheetId, refreshed.topics);
    } catch (err: any) {
      if (isSheetsAuthExpired(err)) {
        clearAccessToken();
        setHasAccessToken(false);
        setSyncError(
          'Google Sheets 登入授權已過期，請重新授權寫入權限後再試一次。',
        );
      } else {
        setSyncError(err?.message || '建立並寫入 InteractiveTopics 分頁失敗。');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveInteractiveTopic = async (
    topic: InteractiveTopic,
    isNew: boolean,
  ) => {
    const targetId = resolveActiveTargetSheetId();
    let token = getAccessToken();

    if (targetId) {
      if (!token) {
        const authResult = await handleSignIn();
        token = authResult?.accessToken || getAccessToken();
        if (!token) {
          throw new Error(
            '尚未完成 Google Sheets 寫入授權，本次互動專題尚未儲存至雲端試算表（表單內容已保留，請完成 Google 授權後再儲存）。',
          );
        }
      }

      setIsSyncing(true);
      setSyncError(null);
      try {
        const activeMeta =
          sheetMeta && sheetMeta.spreadsheetId === targetId
            ? sheetMeta
            : await fetchSpreadsheetMeta(targetId, token);
        const ensured = await ensureInteractiveTopicsTabExists(
          activeMeta.spreadsheetId,
          activeMeta.tabs,
          token,
        );
        const existingRemote = await fetchInteractiveTopicsFromSheetsApi(
          activeMeta.spreadsheetId,
          ensured.tabs,
          token,
        );

        if (ensured.createdNow) {
          const existingLocal = interactiveTopics.filter(
            (t) => t.id !== topic.id,
          );
          if (existingLocal.length > 0) {
            await batchAppendInteractiveTopicsToSheet(
              activeMeta.spreadsheetId,
              ensured.tabName,
              existingLocal,
              token,
              existingRemote.headerRow,
            );
          }
          await appendInteractiveTopicToSheet(
            activeMeta.spreadsheetId,
            ensured.tabName,
            topic,
            token,
            existingRemote.headerRow,
          );
        } else {
          const matchedRow =
            !isNew && topic.rowIndex
              ? topic.rowIndex
              : existingRemote.topics.find((t) => t.id === topic.id)?.rowIndex;

          if (isNew || !matchedRow) {
            await appendInteractiveTopicToSheet(
              activeMeta.spreadsheetId,
              ensured.tabName,
              topic,
              token,
              existingRemote.headerRow,
            );
          } else {
            await updateInteractiveTopicInSheet(
              activeMeta.spreadsheetId,
              ensured.tabName,
              matchedRow,
              topic,
              token,
              existingRemote.headerRow,
            );
          }
        }

        const refreshed = await fetchInteractiveTopicsFromSheetsApi(
          activeMeta.spreadsheetId,
          ensured.tabs,
          token,
        );
        setSheetMeta({
          ...activeMeta,
          activeTab: publicTabName || activeMeta.activeTab,
          tabs: ensured.tabs,
        });
        setDataSourceMode('sheets-api');
        setHasRemoteInteractiveTopicsTab(true);
        setInteractiveTopics(refreshed.topics);
        writeLocalInteractiveTopicsCache(
          activeMeta.spreadsheetId,
          refreshed.topics,
        );
        return;
      } catch (err: any) {
        if (isSheetsAuthExpired(err)) {
          clearAccessToken();
          setHasAccessToken(false);
          throw new Error(
            'Google Sheets 登入授權已過期，請重新授權 Google 帳號後再點擊儲存（表單內容已保留）。',
          );
        }
        throw err;
      } finally {
        setIsSyncing(false);
      }
    }

    setInteractiveTopics((prev) => {
      const next = isNew
        ? [topic, ...prev]
        : prev.map((item) => (item.id === topic.id ? topic : item));
      writeLocalInteractiveTopicsCache(targetId, next);
      return next;
    });
  };

  const handleDeleteInteractiveTopic = (topic: InteractiveTopic) => {
    const targetId = resolveActiveTargetSheetId();
    const isRemoteSheetTarget = Boolean(
      targetId && (hasRemoteInteractiveTopicsTab || sheetMeta),
    );

    setConfirmState({
      isOpen: true,
      title: isRemoteSheetTarget
        ? '確認從 Google Sheet 刪除此互動專題？'
        : '確認從互動專題清單移除此項目？',
      description: isRemoteSheetTarget
        ? `即將自 Google 試算表「${sheetMeta?.title || 'InteractiveTopics'}」分頁永久刪除這筆互動專題。`
        : '此操作將從目前的本機互動專題列表中移除該項目。',
      details: [
        `專題名稱：${topic.title}`,
        `分類與年段：${topic.category} · ${formatResourceGradeBand(topic.gradeBand)}`,
      ],
      confirmLabel: '確認刪除',
      isDestructive: true,
      onConfirm: async () => {
        if (isRemoteSheetTarget && targetId) {
          let token = getAccessToken();
          if (!token) {
            const authResult = await handleSignIn();
            token = authResult?.accessToken || getAccessToken();
          }
          if (!token) {
            setSyncError(
              '尚未完成 Google Sheets 寫入授權，已取消刪除以確保與雲端試算表一致。',
            );
            return;
          }

          setIsSyncing(true);
          setSyncError(null);
          try {
            const activeMeta =
              sheetMeta && sheetMeta.spreadsheetId === targetId
                ? sheetMeta
                : await fetchSpreadsheetMeta(targetId, token);
            const topicTab = findInteractiveTopicsTab(activeMeta.tabs);
            if (!topicTab) {
              throw new Error('找不到「InteractiveTopics」互動專題分頁。');
            }
            const existingRemote = await fetchInteractiveTopicsFromSheetsApi(
              activeMeta.spreadsheetId,
              activeMeta.tabs,
              token,
            );
            const targetRowIndex =
              topic.rowIndex ||
              existingRemote.topics.find((t) => t.id === topic.id)?.rowIndex;
            if (!targetRowIndex) {
              throw new Error(
                '在 Google Sheet 中找不到此專題資料列，請按「重新同步」後再試。',
              );
            }
            await deleteInteractiveTopicFromSheet(
              activeMeta.spreadsheetId,
              topicTab.sheetId,
              targetRowIndex,
              token,
            );
            const refreshed = await fetchInteractiveTopicsFromSheetsApi(
              activeMeta.spreadsheetId,
              activeMeta.tabs,
              token,
            );
            setSheetMeta({
              ...activeMeta,
              activeTab: publicTabName || activeMeta.activeTab,
            });
            setDataSourceMode('sheets-api');
            setInteractiveTopics(refreshed.topics);
            writeLocalInteractiveTopicsCache(
              activeMeta.spreadsheetId,
              refreshed.topics,
            );
          } catch (err: any) {
            if (isSheetsAuthExpired(err)) {
              clearAccessToken();
              setHasAccessToken(false);
              setSyncError(
                'Google Sheets 登入授權已過期，請重新授權後再試一次。',
              );
            } else {
              setSyncError(err?.message || '刪除 Google Sheet 互動專題失敗。');
            }
          } finally {
            setIsSyncing(false);
          }
        } else {
          setInteractiveTopics((prev) => {
            const next = prev.filter((item) => item.id !== topic.id);
            writeLocalInteractiveTopicsCache(targetId, next);
            return next;
          });
        }
      },
    });
  };

  const handleUploadResourceFile = async (
    file: File,
    categoryFolder?: string,
  ): Promise<DriveUploadResult> => {
    let token = getAccessToken();
    if (!token) {
      const authResult = await handleSignIn();
      token = authResult?.accessToken || getAccessToken();
      if (!token) {
        throw new Error(
          '請先完成 Google 帳號授權，才能上傳檔案至 Google 雲端硬碟。',
        );
      }
    }
    try {
      return await uploadTeachingResourceFileToDrive(
        file,
        token,
        categoryFolder,
      );
    } catch (err: any) {
      if (isSheetsAuthExpired(err)) {
        clearAccessToken();
        setHasAccessToken(false);
        throw new Error('Google 授權已過期，請重新授權後再上傳檔案。');
      }
      throw err;
    }
  };

  const handleSyncResourcesToMyDriveAndSheet = async (
    targetResources: TeachingResource[],
  ): Promise<{
    syncedCount: number;
    folderName: string;
    folderWebViewLink: string;
    updatedResources: TeachingResource[];
    warning?: string;
  }> => {
    const isLocalAssetUrl = (raw?: string): boolean => {
      if (!raw) return false;
      const trimmed = raw.trim();
      return (
        /^\.?\/(?:src\/)?assets\//i.test(trimmed) &&
        !/\.html(?:[?#].*)?$/i.test(trimmed)
      );
    };

    const sanitizeFileStem = (raw: string): string => {
      const cleaned = raw
        .replace(/[<>:"/\\|?*\s]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 60);
      return cleaned || 'teaching_resource';
    };

    const fetchLocalAssetFile = async (
      assetUrl: string,
      titleStem: string,
      fallbackExt: string,
      fallbackMime: string,
    ): Promise<File> => {
      const resolvedUrl = new URL(assetUrl, window.location.href).toString();
      const res = await fetch(resolvedUrl);
      if (!res.ok) {
        throw new Error(`無法讀取站內檔案 (${assetUrl})，請稍後再試。`);
      }
      const blob = await res.blob();
      const extMatch = assetUrl.match(/\.([a-z0-9]+)(?:[?#].*)?$/i);
      const ext = extMatch?.[1]?.toLowerCase() || fallbackExt;
      const mimeType =
        blob.type && blob.type !== 'application/octet-stream'
          ? blob.type
          : fallbackMime;
      return new File([blob], `${titleStem}.${ext}`, {type: mimeType});
    };

    let token = getAccessToken();
    if (!token) {
      const authResult = await handleSignIn();
      token = authResult?.accessToken || getAccessToken();
      if (!token) {
        throw new Error(
          '請先完成 Google 帳號授權，才能將檔案存進您的 Google Drive「教學資源」資料夾與試算表。',
        );
      }
    }

    setIsSyncing(true);
    setSyncError(null);
    try {
      const resolvedFolder = await resolveTeachingResourcesDriveFolder(token);
      const targetId = resolveActiveTargetSheetId();

      let activeMeta: SpreadsheetMeta | null = null;
      let resourcesTabName = 'Resources';
      let existingRemoteResources: TeachingResource[] = [];
      let headerRow: unknown[] | undefined;

      if (targetId) {
        activeMeta =
          sheetMeta && sheetMeta.spreadsheetId === targetId
            ? sheetMeta
            : await fetchSpreadsheetMeta(targetId, token);
        const ensured = await ensureResourcesTabExists(
          activeMeta.spreadsheetId,
          activeMeta.tabs,
          token,
        );
        activeMeta = {
          ...activeMeta,
          tabs: ensured.tabs,
        };
        resourcesTabName = ensured.tabName;
        const remoteRes = await fetchResourcesFromSheetsApi(
          activeMeta.spreadsheetId,
          ensured.tabs,
          token,
        );
        existingRemoteResources = remoteRes.resources;
        headerRow = remoteRes.headerRow;
      }

      const updatedResources: TeachingResource[] = [];
      for (const item of targetResources) {
        const stem = sanitizeFileStem(item.title);
        let nextResourceUrl = item.resourceUrl || '';
        let nextCoverUrl = item.coverImageUrl || '';

        if (isLocalAssetUrl(nextResourceUrl)) {
          const pdfFile = await fetchLocalAssetFile(
            nextResourceUrl,
            stem,
            'pdf',
            'application/pdf',
          );
          const uploadedDoc = await uploadTeachingResourceFileToDrive(
            pdfFile,
            token,
          );
          nextResourceUrl = uploadedDoc.webViewLink;
        }

        if (isLocalAssetUrl(nextCoverUrl)) {
          const coverFile = await fetchLocalAssetFile(
            nextCoverUrl,
            `${stem}_封面`,
            'png',
            'image/png',
          );
          const uploadedCover = await uploadTeachingResourceFileToDrive(
            coverFile,
            token,
          );
          nextCoverUrl = uploadedCover.directImageUrl;
        }

        const updatedItem: TeachingResource = {
          ...item,
          resourceUrl: nextResourceUrl,
          coverImageUrl: nextCoverUrl,
        };

        if (activeMeta) {
          const normTitle = updatedItem.title.replace(/\s+/g, '').toLowerCase();
          const matchedRow =
            updatedItem.rowIndex ||
            existingRemoteResources.find(
              (r) =>
                r.id === updatedItem.id ||
                r.title.replace(/\s+/g, '').toLowerCase() === normTitle,
            )?.rowIndex;
          if (matchedRow) {
            await updateResourceInSheet(
              activeMeta.spreadsheetId,
              resourcesTabName,
              matchedRow,
              updatedItem,
              token,
              headerRow,
            );
          } else {
            await appendResourceToSheet(
              activeMeta.spreadsheetId,
              resourcesTabName,
              updatedItem,
              token,
              headerRow,
            );
          }
        }
        updatedResources.push(updatedItem);
      }

      if (activeMeta) {
        const refreshed = await fetchResourcesFromSheetsApi(
          activeMeta.spreadsheetId,
          activeMeta.tabs,
          token,
        );
        const mergedRefreshed = mergeBuiltInTeachingResources(
          refreshed.resources,
          dismissedSeedResourceIdsRef.current,
        );
        setSheetMeta({
          ...activeMeta,
          activeTab: publicTabName || activeMeta.activeTab,
        });
        setDataSourceMode('sheets-api');
        setHasRemoteResourcesTab(true);
        setResources(mergedRefreshed);
        writeLocalResourcesCache(activeMeta.spreadsheetId, mergedRefreshed);
      } else {
        const updatedMap = new Map(updatedResources.map((u) => [u.id, u]));
        setResources((prev) => {
          const next = prev.map((r) => updatedMap.get(r.id) || r);
          writeLocalResourcesCache(targetId, next);
          return next;
        });
      }

      return {
        syncedCount: updatedResources.length,
        folderName: resolvedFolder.folderName,
        folderWebViewLink: resolvedFolder.webViewLink,
        updatedResources,
        warning: resolvedFolder.permissionWarning,
      };
    } catch (err: any) {
      if (isSheetsAuthExpired(err)) {
        clearAccessToken();
        setHasAccessToken(false);
        throw new Error('Google 授權已過期，請重新授權後再試一次。');
      }
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSelectAssessmentTab = async (tabName: string) => {
    const cleanTab = tabName.trim() || DEFAULT_ASSESSMENT_TAB_NAME;
    const targetId = resolveActiveTargetSheetId();
    writeSelectedAssessmentTabPreference(targetId, cleanTab);
    setAssessmentTabName(cleanTab);
    if (!targetId) return;

    setIsSyncing(true);
    setSyncError(null);
    try {
      const token = getAccessToken();
      if (token) {
        const activeMeta =
          sheetMeta && sheetMeta.spreadsheetId === targetId
            ? sheetMeta
            : await fetchSpreadsheetMeta(targetId, token);
        const assessData = await fetchAssessmentFromSheetsApi(
          activeMeta.spreadsheetId,
          activeMeta.tabs,
          token,
          cleanTab,
        );
        setSheetMeta({
          ...activeMeta,
          activeTab: publicTabName || activeMeta.activeTab,
        });
        applyLoadedAssessments(activeMeta.spreadsheetId, assessData);
      } else {
        const assessData = await fetchAssessmentFromPublicGviz(
          targetId,
          cleanTab,
        );
        applyLoadedAssessments(targetId, assessData);
      }
    } catch (err: any) {
      setSyncError(err?.message || `讀取「${cleanTab}」題庫分頁失敗。`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncSeedAssessmentsToSheet = (tabName: string) => {
    const cleanTab = tabName.trim() || DEFAULT_ASSESSMENT_TAB_NAME;
    const targetId = resolveActiveTargetSheetId();
    if (!targetId) {
      setSyncError('尚未連結目標 Google 試算表。');
      return;
    }
    const existingRemoteIds = new Set(
      assessmentQuestions
        .filter((q) => !hasRemoteAssessmentTab || q.rowIndex !== undefined)
        .map((q) => q.id),
    );
    const missingLocalCount = hasRemoteAssessmentTab
      ? SEED_ASSESSMENT_QUESTIONS.filter((q) => !existingRemoteIds.has(q.id))
          .length
      : SEED_ASSESSMENT_QUESTIONS.length;

    setConfirmState({
      isOpen: true,
      title:
        hasRemoteAssessmentTab && assessmentQuestions.length > 0
          ? `確認補齊「${cleanTab}」分頁的內建題庫？`
          : `確認在 Google Sheet 建立「${cleanTab}」題庫分頁？`,
      description:
        hasRemoteAssessmentTab && assessmentQuestions.length > 0
          ? `系統將比對「${cleanTab}」分頁既有試題編號，僅補寫入尚未存在的 ${missingLocalCount} 題一至六年級學力檢測試題（不重複、不覆蓋既有試題）。`
          : `系統將在目標 Google 試算表中確認或新建「${cleanTab}」分頁並寫入標準欄位表頭；若該分頁目前為空，將寫入 ${SEED_ASSESSMENT_QUESTIONS.length} 題一至六年級學力檢測試題。`,
      details: [
        `試算表 ID：${targetId}`,
        `目標分頁名稱：${cleanTab}`,
        `預計補入題數：${missingLocalCount} 題（單選題＋建構反應題）`,
      ],
      confirmLabel: '確認同步題庫',
      isDestructive: false,
      onConfirm: async () => {
        let token = getAccessToken();
        if (!token) {
          const authResult = await handleSignIn();
          token = authResult?.accessToken || getAccessToken();
        }
        if (!token) {
          setSyncError('請先完成 Google Sheets 寫入授權，再同步題庫分頁。');
          return;
        }
        setIsSyncing(true);
        setSyncError(null);
        try {
          const activeMeta =
            sheetMeta && sheetMeta.spreadsheetId === targetId
              ? sheetMeta
              : await fetchSpreadsheetMeta(targetId, token);
          const ensured = await ensureAssessmentTabExists(
            activeMeta.spreadsheetId,
            activeMeta.tabs,
            cleanTab,
            token,
          );
          const existingRemote = await fetchAssessmentFromSheetsApi(
            activeMeta.spreadsheetId,
            ensured.tabs,
            token,
            ensured.tabName,
          );
          const remoteIds = new Set(existingRemote.questions.map((q) => q.id));
          const questionsToAppend =
            existingRemote.questions.length === 0
              ? SEED_ASSESSMENT_QUESTIONS
              : SEED_ASSESSMENT_QUESTIONS.filter((q) => !remoteIds.has(q.id));
          if (questionsToAppend.length > 0) {
            await batchAppendAssessmentQuestionsToSheet(
              activeMeta.spreadsheetId,
              ensured.tabName,
              questionsToAppend,
              token,
              existingRemote.headerRow,
            );
          }
          const refreshed = await fetchAssessmentFromSheetsApi(
            activeMeta.spreadsheetId,
            ensured.tabs,
            token,
            ensured.tabName,
          );
          writeSelectedAssessmentTabPreference(
            activeMeta.spreadsheetId,
            ensured.tabName,
          );
          setSheetMeta({
            ...activeMeta,
            activeTab: publicTabName || activeMeta.activeTab,
            tabs: ensured.tabs,
          });
          setDataSourceMode('sheets-api');
          applyLoadedAssessments(activeMeta.spreadsheetId, refreshed);
        } catch (err: any) {
          if (isSheetsAuthExpired(err)) {
            clearAccessToken();
            setHasAccessToken(false);
            setSyncError('Google Sheets 授權已過期，請重新登入後再試。');
          } else {
            setSyncError(err?.message || `寫入「${cleanTab}」題庫分頁失敗。`);
          }
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleSaveAssessmentQuestion = async (
    question: AssessmentQuestion,
    isNew: boolean,
    tabName: string,
    onSaved?: () => void,
  ) => {
    const cleanTab = tabName.trim() || DEFAULT_ASSESSMENT_TAB_NAME;
    const targetId = resolveActiveTargetSheetId();

    if (!targetId) {
      setAssessmentQuestions((prev) => {
        const next = isNew
          ? [question, ...prev]
          : prev.map((q) => (q.id === question.id ? question : q));
        writeLocalAssessmentsCache(targetId, cleanTab, next);
        return next;
      });
      onSaved?.();
      return;
    }

    let token = getAccessToken();
    if (!token) {
      const authResult = await handleSignIn();
      token = authResult?.accessToken || getAccessToken();
      if (!token) {
        throw new Error(
          '尚未完成 Google Sheets 寫入授權，請先完成授權後再儲存至試算表分頁。',
        );
      }
    }

    setConfirmState({
      isOpen: true,
      title: isNew
        ? `確認新增試題至 Google Sheet「${cleanTab}」分頁？`
        : `確認更新 Google Sheet「${cleanTab}」分頁試題？`,
      description: isNew
        ? `即將在試算表「${sheetMeta?.title || targetId}」的「${cleanTab}」分頁新增一筆試題資料列（若該分頁尚未存在，將自動建立表頭）。`
        : `即將覆寫「${cleanTab}」分頁第 ${question.rowIndex || '目標'} 列的現有試題內容。`,
      details: [
        `年級與單元：${question.grade} · ${question.unitTitle}`,
        `認知層次／題型：${question.cognitiveLevel} · ${
          question.questionType === 'single-choice' ? '單選題' : '建構反應題'
        }`,
        `公開狀態：${question.isPublished ? '立即公開給學生練習' : '草稿'}`,
      ],
      confirmLabel: isNew ? '確認寫入題庫' : '確認覆寫更新',
      isDestructive: false,
      onConfirm: async () => {
        const activeToken = getAccessToken();
        if (!activeToken) {
          setSyncError('Google Sheets 授權已過期，請重新登入後再試。');
          return;
        }
        setIsSyncing(true);
        setSyncError(null);
        try {
          const activeMeta =
            sheetMeta && sheetMeta.spreadsheetId === targetId
              ? sheetMeta
              : await fetchSpreadsheetMeta(targetId, activeToken);
          const ensured = await ensureAssessmentTabExists(
            activeMeta.spreadsheetId,
            activeMeta.tabs,
            cleanTab,
            activeToken,
          );
          const existingRemote = await fetchAssessmentFromSheetsApi(
            activeMeta.spreadsheetId,
            ensured.tabs,
            activeToken,
            ensured.tabName,
          );

          if (ensured.createdNow) {
            const existingLocal = assessmentQuestions.filter(
              (item) => item.id !== question.id,
            );
            if (existingLocal.length > 0) {
              await batchAppendAssessmentQuestionsToSheet(
                activeMeta.spreadsheetId,
                ensured.tabName,
                existingLocal,
                activeToken,
                existingRemote.headerRow,
              );
            }
            await appendAssessmentQuestionToSheet(
              activeMeta.spreadsheetId,
              ensured.tabName,
              question,
              activeToken,
              existingRemote.headerRow,
            );
          } else {
            const matchedRow =
              !isNew && question.rowIndex
                ? question.rowIndex
                : existingRemote.questions.find((item) => item.id === question.id)
                    ?.rowIndex;
            if (isNew || !matchedRow) {
              await appendAssessmentQuestionToSheet(
                activeMeta.spreadsheetId,
                ensured.tabName,
                question,
                activeToken,
                existingRemote.headerRow,
              );
            } else {
              await updateAssessmentQuestionInSheet(
                activeMeta.spreadsheetId,
                ensured.tabName,
                matchedRow,
                question,
                activeToken,
                existingRemote.headerRow,
              );
            }
          }

          const refreshed = await fetchAssessmentFromSheetsApi(
            activeMeta.spreadsheetId,
            ensured.tabs,
            activeToken,
            ensured.tabName,
          );
          writeSelectedAssessmentTabPreference(
            activeMeta.spreadsheetId,
            ensured.tabName,
          );
          setSheetMeta({
            ...activeMeta,
            activeTab: publicTabName || activeMeta.activeTab,
            tabs: ensured.tabs,
          });
          setDataSourceMode('sheets-api');
          applyLoadedAssessments(activeMeta.spreadsheetId, refreshed);
          onSaved?.();
        } catch (err: any) {
          if (isSheetsAuthExpired(err)) {
            clearAccessToken();
            setHasAccessToken(false);
            setSyncError('Google Sheets 授權已過期，請重新登入後再儲存。');
          } else {
            setSyncError(err?.message || '儲存試題至 Google Sheet 失敗。');
          }
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleDeleteAssessmentQuestion = (
    question: AssessmentQuestion,
    tabName: string,
  ) => {
    const cleanTab = tabName.trim() || DEFAULT_ASSESSMENT_TAB_NAME;
    const targetId = resolveActiveTargetSheetId();
    const isRemoteTarget = Boolean(
      targetId && (hasRemoteAssessmentTab || sheetMeta),
    );

    setConfirmState({
      isOpen: true,
      title: isRemoteTarget
        ? `確認從 Google Sheet「${cleanTab}」刪除此試題？`
        : '確認從目前題庫移除此試題？',
      description: isRemoteTarget
        ? `即將自 Google 試算表「${cleanTab}」分頁永久刪除這筆題目資料列，刪除後無法復原。`
        : '此操作將從本機題庫清單中移除該試題。',
      details: [
        `年級與單元：${question.grade} · ${question.unitTitle}`,
        `題幹摘要：${question.stem.slice(0, 60)}${question.stem.length > 60 ? '…' : ''}`,
      ],
      confirmLabel: '確認刪除試題',
      isDestructive: true,
      onConfirm: async () => {
        if (isRemoteTarget && targetId) {
          let token = getAccessToken();
          if (!token) {
            const authResult = await handleSignIn();
            token = authResult?.accessToken || getAccessToken();
          }
          if (!token) {
            setSyncError('尚未完成 Google Sheets 寫入授權，已取消刪除。');
            return;
          }
          setIsSyncing(true);
          setSyncError(null);
          try {
            const activeMeta =
              sheetMeta && sheetMeta.spreadsheetId === targetId
                ? sheetMeta
                : await fetchSpreadsheetMeta(targetId, token);
            const targetTabObj = findAssessmentTab(activeMeta.tabs, cleanTab);
            if (!targetTabObj) {
              throw new Error(`找不到「${cleanTab}」題庫分頁。`);
            }
            const existingRemote = await fetchAssessmentFromSheetsApi(
              activeMeta.spreadsheetId,
              activeMeta.tabs,
              token,
              targetTabObj.title,
            );
            const targetRowIndex =
              question.rowIndex ||
              existingRemote.questions.find((item) => item.id === question.id)
                ?.rowIndex;
            if (!targetRowIndex) {
              dismissedSeedAssessmentIdsRef.current.add(question.id);
              setAssessmentQuestions((prev) => {
                const next = prev.filter((item) => item.id !== question.id);
                writeLocalAssessmentsCache(targetId, targetTabObj.title, next);
                return next;
              });
              return;
            }
            await deleteAssessmentQuestionFromSheet(
              activeMeta.spreadsheetId,
              targetTabObj.sheetId,
              targetRowIndex,
              token,
            );
            const refreshed = await fetchAssessmentFromSheetsApi(
              activeMeta.spreadsheetId,
              activeMeta.tabs,
              token,
              targetTabObj.title,
            );
            setSheetMeta({
              ...activeMeta,
              activeTab: publicTabName || activeMeta.activeTab,
            });
            setDataSourceMode('sheets-api');
            applyLoadedAssessments(activeMeta.spreadsheetId, refreshed);
          } catch (err: any) {
            if (isSheetsAuthExpired(err)) {
              clearAccessToken();
              setHasAccessToken(false);
              setSyncError('Google Sheets 授權已過期，請重新登入後再試。');
            } else {
              setSyncError(err?.message || '刪除 Google Sheet 試題失敗。');
            }
          } finally {
            setIsSyncing(false);
          }
        } else {
          setAssessmentQuestions((prev) => {
            const next = prev.filter((item) => item.id !== question.id);
            writeLocalAssessmentsCache(targetId, cleanTab, next);
            return next;
          });
        }
      },
    });
  };

  const openNewPostEditor = () => {
    if (!canManageCurrentSite) {
      setSyncError('僅限管理者可新增領域社群文章。');
      return;
    }
    setPostEditorState({
      isOpen: true,
      initialPost: null,
      isNew: true,
    });
  };

  const openEditPostEditor = (targetPost: JournalPost) => {
    if (!canManageCurrentSite) {
      setSyncError('僅限管理者可編輯領域社群文章。');
      return;
    }
    setPostEditorState({
      isOpen: true,
      initialPost: targetPost,
      isNew: false,
    });
  };

  const openAudioOrganizer = (target: 'post' | 'resource' = 'post') => {
    if (!isTeacherAdmin) {
      setSyncError('僅限網站管理者可使用錄音整理功能。');
      return;
    }
    setAudioOrganizerState({isOpen: true, target});
  };

  const handleApplyAudioOrganized = (payload: AudioOrganizedPayload) => {
    setAudioOrganizerState((prev) => ({...prev, isOpen: false}));
    if (postEditorState.isOpen) {
      setExternalAudioDraft({
        nonce: Date.now(),
        title: payload.title,
        category: payload.category,
        summary: payload.summary,
        contentMarkdown: payload.contentMarkdown,
      });
      return;
    }
    setPostEditorState({
      isOpen: true,
      isNew: true,
      initialPost: {
        slug: '',
        title: payload.title,
        summary: payload.summary,
        content: payload.contentMarkdown,
        category: payload.category || '領域會議',
        academicYear: ACADEMIC_YEAR_OPTIONS[0] || '114 學年度',
        publishedAt: new Date().toISOString().slice(0, 10),
        author:
          activeTeacherSite?.ownerName || user?.displayName || '黃佩詩 老師',
        isFeatured: false,
        status: 'Published',
        coverImageUrl: '',
        embedUrl: '',
        embedLabel: '',
      },
    });
  };

  const handleApplyAudioToResource = (payload: AudioOrganizedPayload) => {
    setAudioOrganizerState((prev) => ({...prev, isOpen: false}));
    setIsResourcesHubOpen(true);
    setExternalAudioResourceDraft({
      nonce: Date.now(),
      title: payload.title,
      summary: payload.summary,
      contentMarkdown: payload.contentMarkdown,
      topicTags: payload.category,
      resourceType:
        payload.scenario === 'classroom' ? '自製教案 / 學習單' : '研習心得筆記',
    });
  };

  const openDrawer = (
    tab: DrawerTab,
    focusSection: 'footer' | null = null,
  ) => {
    if (isPersonalSite && !isCurrentUserSiteOwner) {
      setSyncError('僅此個人網站的申請教師本人可開啟後台管理。');
      return;
    }
    if (!user) {
      handleSignIn();
      return;
    }
    if (!canManageCurrentSite && !hasAccessToken && !isSchoolAuthorized) {
      handleSignIn();
      return;
    }
    setDrawerInitialTab(tab);
    setDrawerFocusSection(focusSection);
    setIsDrawerOpen(true);
  };

  const selectPortalChannel = (channel: PortalMajorChannel) => {
    setActivePortalChannel(channel);
    if (channel === 'journal') {
      setSelectedCategory('全部分類');
    }
    setChannelJumpRequest((prev) => ({
      channel,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
  };

  return (
    <div className="h-[100dvh] flex flex-col bg-[var(--site-bg)] text-[var(--site-ink)] overflow-hidden transition-colors duration-200">
      {/* Responsive Navigation Bar (prevents title crushing or right-edge clipping on mobile) */}
      <header
        style={{backgroundColor: 'var(--site-bg-translucent)'}}
        className="shrink-0 sticky top-0 z-30 backdrop-blur-sm border-b border-[var(--site-border)] transition-colors duration-200"
      >
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6">
          <div className="min-h-[3.25rem] sm:min-h-[3.5rem] lg:min-h-[3.75rem] py-1.5 lg:py-0 flex items-center justify-between gap-2 sm:gap-4 lg:gap-6 min-w-0">
            {/* Zone 1: Back-to-root button (on personal sites) + Brand Wordmark */}
            <div className="flex items-center gap-2 min-w-0">
              {isPersonalSite && (
                <button
                  type="button"
                  onClick={() => navigateToSite(null)}
                  title="返回"
                  className="px-2 py-1 text-[11px] font-medium text-[var(--site-ink-secondary)] bg-[var(--site-surface)] border border-[var(--site-border)] rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary-text)] inline-flex items-center gap-1 shrink-0 transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-3 h-3 shrink-0" />
                  <span>返回</span>
                </button>
              )}
              <a
                href="#top"
                onClick={(e) => {
                  e.preventDefault();
                  setSelectedYear('全部年度');
                  setSelectedCategory('全部分類');
                  setViewMode('cards');
                  const fallbackChannel: PortalMajorChannel =
                    featuredSpotlightItems.length > 0 ||
                    Object.values(savedDecksBySlug).some((d) => d.isPublic)
                      ? 'all'
                      : personalVisibleChannels?.includes('journal') !== false
                        ? 'journal'
                        : 'classboard';
                  selectPortalChannel(fallbackChannel);
                }}
                className="inline-flex items-center gap-2 sm:gap-2.5 min-w-0 group"
              >
                <PesMathBrandMark className="w-7 h-7 sm:w-8 sm:h-8 transition-transform duration-200 group-hover:scale-105" />
                <span className="font-editorial text-base sm:text-xl font-bold tracking-tight text-[var(--site-ink)] truncate min-w-0">
                  {siteSettings.siteTitle}
                </span>
              </a>
            </div>

            {/* Zone 2: Desktop Single-line Major Channel Nav Links (hidden on <lg where mobile tab strip takes over) */}
            <nav
              aria-label="主頻道切換"
              className="hidden lg:flex items-center gap-1 xl:gap-2 text-xs xl:text-sm font-medium text-[var(--site-ink-muted)] shrink-0"
            >
              {PORTAL_MAJOR_CHANNELS.filter((ch) => {
                if (personalVisibleChannels) {
                  if (!personalVisibleChannels.includes(ch.id)) return false;
                } else if (ch.id === 'classboard') {
                  return false;
                }
                if (
                  ch.id === 'all' &&
                  featuredSpotlightItems.length === 0 &&
                  !Object.values(savedDecksBySlug).some((d) => d.isPublic)
                ) {
                  return false;
                }
                return true;
              }).map((ch) => {
                const isActive = activePortalChannel === ch.id;
                const locked =
                  !isPersonalSite &&
                  ((ch.id === 'journal' && isDomainCommunityLocked) ||
                    (ch.id === 'class403' && isClass403Locked));
                const displayLabel =
                  personalChannelLabelOverrides?.[ch.id] || ch.label;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => selectPortalChannel(ch.id)}
                    className={`relative px-2.5 py-2 inline-flex items-center gap-1 active:scale-[0.98] transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'text-[var(--site-primary-text)] font-semibold'
                        : 'text-[var(--site-ink-muted)] hover:text-[var(--site-ink)]'
                    }`}
                  >
                    {locked && (
                      <Lock
                        className={`w-3 h-3 shrink-0 ${
                          isActive
                            ? 'text-[var(--site-primary-text)]'
                            : 'text-amber-600'
                        }`}
                      />
                    )}
                    <span>{displayLabel}</span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-[var(--site-primary-text)]"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Consolidated Account Status + Primary Backend Drawer CTA + Sign Out */}
            <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
              {isMeetingsEnabled &&
                !isStudentUser &&
                (canShowTeacherMeetingEntry ||
                  activeHomepageAnnouncements.length > 0) && (() => {
                  const bellTier = topHomepageBellUrgency?.tier ?? 'done';
                  const bellTitle =
                    isSchoolAuthorized && uncheckedOpenTeacherSessions.length > 0
                      ? `${topHomepageBellUrgency?.kickerLabel || '尚未簽到'}（${uncheckedOpenTeacherSessions.length} 場）：${uncheckedOpenTeacherSessions[0]?.title || ''}`
                      : activeHomepageAnnouncements.length > 0 &&
                          !canShowTeacherMeetingEntry
                        ? `${topHomepageBellUrgency?.kickerLabel || '會議時間公告'}：${activeHomepageAnnouncements[0]?.title || ''}`
                        : topHomepageBellUrgency
                          ? `${topHomepageBellUrgency.kickerLabel}：查看教師會議簽到`
                          : '教師會議簽到';
                  const bellButtonStyle =
                    bellTier === 'critical'
                      ? 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100 hover:border-red-400'
                      : bellTier === 'warning'
                        ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100 hover:border-amber-400'
                        : bellTier === 'normal'
                          ? 'bg-[var(--site-surface)] text-[var(--site-primary-text)] border-[var(--site-primary-border)] hover:border-[var(--site-primary)] hover:bg-[var(--site-primary-soft)]'
                          : bellTier === 'upcoming-soon'
                            ? 'bg-amber-50/70 text-amber-800 border-amber-200 hover:bg-amber-100/70'
                            : 'bg-[var(--site-surface)] text-[var(--site-ink-secondary)] border-[var(--site-border)] hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary-text)] hover:bg-[var(--site-surface-alt)]';

                  return (
                    <button
                      type="button"
                      onClick={() =>
                        setMeetingCheckinState({
                          isOpen: true,
                          audienceMode: 'teacher',
                          meetingId:
                            uncheckedOpenTeacherSessions[0]?.id ??
                            activeOpenTeacherSessions[0]?.id ??
                            upcomingAnnouncedEligibleSessions[0]?.id ??
                            activeHomepageAnnouncements[0]?.meetingId,
                        })
                      }
                      aria-label={bellTitle}
                      title={bellTitle}
                      className={`relative inline-flex px-2 py-1.5 text-xs font-medium rounded-lg border items-center justify-center transition-all whitespace-nowrap shrink-0 ${bellButtonStyle}`}
                    >
                      <Bell className="w-3.5 h-3.5 shrink-0" />
                      {bellTier === 'critical' && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1 -right-1 flex h-2.5 w-2.5"
                        >
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-600 ring-2 ring-[var(--site-surface)]" />
                        </span>
                      )}
                      {bellTier === 'warning' && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-[var(--site-surface)]"
                        />
                      )}
                      {bellTier === 'normal' && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[var(--site-primary)] ring-2 ring-[var(--site-surface)]"
                        />
                      )}
                      {bellTier === 'upcoming-soon' && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-[var(--site-surface)]"
                        />
                      )}
                    </button>
                  );
                })()}

              {!(isSchoolAuthorized || (user && hasAccessToken)) &&
                !(user && isHmesStudentEmail(user.email)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomQrTarget(null);
                      setSiteQrMode((prev) =>
                        prev === 'modal' ? 'closed' : 'modal',
                      );
                    }}
                    title="顯示本網頁 QR Code，方便現場簡報時聽眾掃碼進入"
                    aria-label="顯示本網頁 QR Code"
                    className={`inline-flex px-2 md:px-2.5 py-1.5 text-xs font-medium rounded-lg border items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                      siteQrMode !== 'closed'
                        ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] shadow-xs'
                        : 'bg-[var(--site-surface)] text-[var(--site-ink-secondary)] border-[var(--site-border)] hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary-text)] hover:bg-[var(--site-surface-alt)]'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden md:inline">網頁 QR</span>
                  </button>
                )}

              {(isSchoolAuthorized || (user && hasAccessToken)) && (
                <button
                  type="button"
                  onClick={() => openSchoolAccessModal()}
                  title={
                    canManageCurrentSite
                      ? isPersonalSite
                        ? `目前授權等級：網站擁有者（${user?.email || '已驗證'}）`
                        : `目前授權等級：西門管理教師（${user?.email || '已驗證'}）`
                      : isXimenAuthorized
                        ? `目前授權等級：西門教師（${user?.email || '已驗證'}，可開啟「領域社群」）`
                        : isSchoolAuthorized
                          ? `目前授權等級：一般帳號（${user?.email || '已驗證'}，「領域社群」需使用 @hmes.tp.edu.tw 西門教師帳號）`
                          : `目前授權等級：一般授權編輯（${user?.email || ''}）`
                  }
                  aria-label={
                    canManageCurrentSite
                      ? isPersonalSite
                        ? '目前登入身分：網站擁有者'
                        : '目前登入身分：管理教師'
                      : isXimenAuthorized
                        ? '目前登入身分：西門教師'
                        : isSchoolAuthorized
                          ? '目前登入身分：一般帳號'
                          : '目前登入身分：授權編輯'
                  }
                  className={`inline-flex px-2 sm:px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold rounded-lg border items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    canManageCurrentSite
                      ? 'text-[var(--site-primary-text)] bg-[var(--site-primary-soft)] border-[var(--site-primary-border)] hover:opacity-90'
                      : activeTemplateDef.isDark
                        ? 'text-[var(--site-ink-secondary)] bg-[var(--site-surface)] border-[var(--site-border)] hover:bg-[var(--site-surface-alt)]'
                        : isXimenAuthorized
                          ? 'text-emerald-900 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                          : isSchoolAuthorized
                            ? 'text-sky-900 bg-sky-50 border-sky-200 hover:bg-sky-100'
                            : 'text-amber-900 bg-amber-50 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  {isXimenAuthorized ? (
                    <SchoolEmblemIcon className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ShieldCheck
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activeTemplateDef.isDark
                          ? 'text-[var(--site-primary-text)]'
                          : isSchoolAuthorized
                            ? 'text-sky-700'
                            : 'text-amber-700'
                      }`}
                    />
                  )}
                  <span>
                    {canManageCurrentSite
                      ? isPersonalSite
                        ? '網站擁有者'
                        : '管理教師'
                      : isXimenAuthorized
                        ? '西門教師'
                        : isSchoolAuthorized
                          ? '一般帳號'
                          : '授權編輯'}
                  </span>
                </button>
              )}

              {canEditCurrentSiteSheets ||
              canManageCurrentSite ||
              (!isPersonalSite && isSchoolAuthorized) ? (
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      openDrawer(
                        canManageCurrentSite || canEditCurrentSiteSheets
                          ? 'sheets'
                          : 'teacher-site',
                      )
                    }
                    title={
                      canManageCurrentSite || canEditCurrentSiteSheets
                        ? '開啟管理後台（網站設定、會議／QR 管理、網站審核與試算表授權）'
                        : mySite
                          ? '開啟功能後台（個人網站管理、會議簽到、網頁 QR 與試算表授權）'
                          : '開啟功能後台（個人網站申請、會議簽到與網頁 QR）'
                    }
                    className="px-2.5 sm:px-3.5 py-1.5 text-xs font-medium text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] hover:shadow-xs active:scale-[0.97] inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                  >
                    <span className="sm:hidden">
                      {canManageCurrentSite || canEditCurrentSiteSheets
                        ? '後台'
                        : '功能'}
                    </span>
                    <span className="hidden sm:inline">
                      {canManageCurrentSite || canEditCurrentSiteSheets
                        ? '管理後台'
                        : '功能後台'}
                    </span>
                    {!isPersonalSite &&
                      isTeacherAdmin &&
                      pendingSiteRequestsCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-amber-300 text-stone-950 font-mono-tabular text-[10px] font-bold leading-tight">
                          {pendingSiteRequestsCount}
                        </span>
                      )}
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="px-2 sm:px-2.5 py-1.5 text-xs font-medium text-[var(--site-ink-secondary)] rounded-lg hover:bg-[var(--site-surface-alt)] hover:text-[var(--site-ink)] active:scale-[0.97] transition-all whitespace-nowrap shrink-0"
                  >
                    登出
                  </button>
                </div>
              ) : isSchoolAuthorized || (user && hasAccessToken) ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-2 py-1.5 text-xs font-medium text-[var(--site-ink-secondary)] rounded-lg hover:bg-[var(--site-surface-alt)] hover:text-[var(--site-ink)] transition-all whitespace-nowrap shrink-0"
                >
                  登出
                </button>
              ) : user && isHmesStudentEmail(user.email) ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  title={`目前登入學生帳號：${user.email || ''}（僅供百年西門圖庫下載，點擊登出）`}
                  className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 border ${
                    activeTemplateDef.isDark
                      ? 'text-amber-200 bg-amber-950/60 border-amber-500/40 hover:bg-amber-900/60'
                      : 'text-amber-900 bg-amber-50 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <span>登出學生帳號</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openSchoolAccessModal()}
                  disabled={isSigningIn}
                  title="Google 帳號／管理者登入"
                  className="px-2.5 sm:px-3.5 py-1.5 text-xs font-medium text-[var(--site-ink-secondary)] bg-[var(--site-surface)] border border-[var(--site-border)] rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary-text)] hover:bg-[var(--site-surface-alt)] hover:shadow-xs active:scale-[0.97] inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                >
                  <Lock className="w-3.5 h-3.5 text-[var(--site-primary-text)]" />
                  <span className="hidden sm:inline">
                    {isSigningIn ? '登入中...' : '帳號／管理者登入'}
                  </span>
                  <span className="sm:hidden">
                    {isSigningIn ? '登入中' : '登入'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {syncError && !isDrawerOpen && (
        <div
          role="alert"
          className={`shrink-0 border-b px-6 py-3 ${
            activeTemplateDef.isDark
              ? 'bg-red-950/60 border-red-800/80 text-red-100'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs leading-relaxed">
            <div className="space-y-1">
              <div className="font-semibold">登入或試算表連線提示</div>
              <div>{syncError}</div>
              {syncError.includes('Google Cloud Console') && (
                <div>
                  <a
                    href={`https://console.cloud.google.com/auth/audience?project=${encodeURIComponent(firebaseConfig.projectId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[var(--site-primary-text)] underline underline-offset-2"
                  >
                    <span>前往 Google Cloud Console 新增測試人員（Test users）</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              className={`px-3 py-1.5 text-xs font-medium border rounded-md self-start sm:self-center shrink-0 transition-colors ${
                activeTemplateDef.isDark
                  ? 'text-red-100 bg-red-900/50 border-red-700 hover:bg-red-900/80'
                  : 'text-red-800 bg-white border-red-200 hover:bg-red-100/60'
              }`}
            >
              關閉提示
            </button>
          </div>
        </div>
      )}

      <main id="top" className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {isPersonalSite && isLoadingTeacherSite ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="bg-[var(--site-surface)] border border-[var(--site-border)] rounded-2xl px-6 py-5 text-center space-y-2 shadow-xs">
              <Sparkles className="w-6 h-6 text-[var(--site-primary-text)] mx-auto animate-pulse" />
              <p className="text-sm font-semibold text-[var(--site-ink)]">
                載入教師個人教學空間中...
              </p>
              <p className="text-xs text-[var(--site-ink-muted)]">
                正在同步專屬網站設定與教師 Google Sheet 資料庫
              </p>
            </div>
          </div>
        ) : isPersonalSite &&
          (siteNotFound ||
            !activeTeacherSite ||
            (activeTeacherSite.status === 'suspended' &&
              !isCurrentUserSiteOwner &&
              !isTeacherAdmin)) ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-[var(--site-surface)] border border-[var(--site-border)] rounded-2xl p-6 text-center space-y-4 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-[var(--site-surface-alt)] text-[var(--site-ink-secondary)] flex items-center justify-center mx-auto">
                <Globe className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h1 className="font-editorial text-xl font-bold text-[var(--site-ink)]">
                  {activeTeacherSite?.status === 'suspended'
                    ? '此教師個人網站目前暫停公開'
                    : '找不到此教師個人網站'}
                </h1>
                <p className="text-xs sm:text-sm text-[var(--site-ink-secondary)] leading-relaxed">
                  {activeTeacherSite?.status === 'suspended'
                    ? '此教師空間目前處於管理員暫停公開狀態，僅網站申請教師本人或系統管理員可檢視。'
                    : `代碼「${activeSiteSlug}」尚未開通或已被移除，請確認網址代碼是否正確。`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateToSite(null)}
                className="px-4 py-2.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] rounded-xl inline-flex items-center gap-1.5 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>返回</span>
              </button>
            </div>
          </div>
        ) : (
        <PortalChannelShowcase
          activeChannel={activePortalChannel}
          onSelectChannel={setActivePortalChannel}
          channelJumpRequest={channelJumpRequest}
          visibleChannels={personalVisibleChannels}
          channelLabelOverrides={personalChannelLabelOverrides}
          isPersonalSite={isPersonalSite}
          isDomainCommunityLocked={isDomainCommunityLocked}
          currentUserEmail={user?.email ?? null}
          classBoardItems={classBoardItems}
          onOpenClassBoard={handleOpenClassBoard}
          onOpenDomainCommunity={handleOpenDomainCommunity}
          onRequestXimenSignIn={() =>
            openSchoolAccessModal(
              '登入西門教師帳號解鎖「領域社群」',
              '「領域社群」專區僅限西門國小教師（@hmes.tp.edu.tw）開啟瀏覽，請使用校內教師帳號登入。',
              false,
              true,
            )
          }
          topHeroSlot={
            <>
              {isPersonalSite && activeTeacherSite?.status === 'suspended' && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                    activeTemplateDef.isDark
                      ? 'bg-amber-950/60 border-amber-500/40 text-amber-100'
                      : 'bg-amber-50 border-amber-300 text-amber-950'
                  }`}
                >
                  <span className="font-medium">
                    此個人教學網站目前為「暫停公開」狀態，僅網站擁有者與系統管理員可見預覽。
                  </span>
                </div>
              )}

              {!isPersonalSite &&
                isSchoolAuthorized &&
                unreadSiteNotifications.length > 0 &&
                (() => {
                  const latestNotif = unreadSiteNotifications[0];
                  const isApproved = latestNotif.newStatus === 'approved';
                  const targetUrl = buildTeacherSiteUrl(
                    mySite?.siteSlug || latestNotif.requestedSlug,
                  );

                  return (
                    <section aria-label="教師個人網站申請結果通知">
                      <div
                        role="status"
                        className={`bg-[var(--site-surface)] border-2 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                          isApproved ? 'border-emerald-500' : 'border-rose-500'
                        }`}
                      >
                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                          <div
                            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                              isApproved
                                ? 'bg-emerald-600 text-white'
                                : 'bg-rose-600 text-white'
                            }`}
                          >
                            {isApproved ? (
                              <CheckCircle2 className="w-5 h-5" />
                            ) : (
                              <AlertTriangle className="w-5 h-5" />
                            )}
                          </div>
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span
                                className={`px-2 py-0.5 rounded-md font-semibold whitespace-nowrap ${
                                  isApproved
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-rose-600 text-white'
                                }`}
                              >
                                {isApproved
                                  ? '網站申請已核准'
                                  : '網站申請審核通知'}
                              </span>
                              <span className="font-mono-tabular text-[var(--site-ink-secondary)]">
                                ?site={latestNotif.requestedSlug}
                              </span>
                              <span className="font-mono-tabular text-[var(--site-ink-muted)]">
                                ·{' '}
                                {new Date(
                                  latestNotif.createdAtMs,
                                ).toLocaleString('zh-TW', {
                                  month: '2-digit',
                                  day: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  hour12: false,
                                })}
                              </span>
                            </div>
                            <h2 className="font-editorial text-base sm:text-lg font-bold text-[var(--site-ink)] break-words">
                              {isApproved
                                ? `恭喜！您的專屬教師網站「${latestNotif.siteTitle}」已開通`
                                : `您的教師網站申請「${latestNotif.siteTitle}」需調整後重新送出`}
                            </h2>
                            {latestNotif.reviewNote && (
                              <p className="text-xs text-[var(--site-ink-secondary)] leading-relaxed">
                                <strong className="text-[var(--site-ink)]">
                                  審核說明：
                                </strong>
                                {latestNotif.reviewNote}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {isApproved ? (
                            <>
                              {mySite && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void markTeacherNotificationRead(
                                      latestNotif.id,
                                    );
                                    navigateToSite(
                                      mySite.siteSlug ||
                                        latestNotif.requestedSlug,
                                    );
                                  }}
                                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                                >
                                  <Globe className="w-3.5 h-3.5 shrink-0" />
                                  <span>立即前往我的網站</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(
                                      targetUrl,
                                    );
                                    setCopiedNotifSiteUrlId(latestNotif.id);
                                    setTimeout(
                                      () => setCopiedNotifSiteUrlId(null),
                                      2000,
                                    );
                                  } catch {
                                    // ignore clipboard errors
                                  }
                                }}
                                className={`px-3 py-2 text-xs font-medium border rounded-xl inline-flex items-center gap-1.5 transition-colors ${
                                  activeTemplateDef.isDark
                                    ? 'text-emerald-200 bg-emerald-950/60 hover:bg-emerald-900/60 border-emerald-500/40'
                                    : 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                                }`}
                              >
                                {copiedNotifSiteUrlId === latestNotif.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 shrink-0" />
                                    <span>已複製網址</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5 shrink-0" />
                                    <span>複製網站網址</span>
                                  </>
                                )}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                void markTeacherNotificationRead(
                                  latestNotif.id,
                                );
                                openSchoolAccessModal(
                                  '修改並重新申請教師專屬個人網站',
                                  '請依管理員審核意見調整資料並重新送出，系統將再次同步至 Firebase 網站申請清單。',
                                  true,
                                );
                              }}
                              className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                            >
                              <Sparkles className="w-3.5 h-3.5 shrink-0" />
                              <span>修改資料並重新申請</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              void markTeacherNotificationRead(latestNotif.id)
                            }
                            className="px-3 py-2 text-xs font-medium text-[var(--site-ink-secondary)] bg-[var(--site-surface-alt)] hover:bg-[var(--site-surface-hover)] border border-[var(--site-border)] rounded-xl transition-colors"
                          >
                            標記已讀
                          </button>
                        </div>
                      </div>
                    </section>
                  );
                })()}

              {isPersonalSite &&
                isCurrentUserSiteOwner &&
                activeTeacherSite &&
                !activeTeacherSite.spreadsheetId && (
                  <section
                    aria-label="初始化個人專屬 Google Sheet"
                    className="rounded-2xl border-2 border-[var(--site-primary-border)] bg-[var(--site-primary-soft)]/50 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--site-primary-text)]">
                        <Sheet className="w-4 h-4 shrink-0" />
                        <span>恭喜開通專屬教師網站！最後一步：建立您的個人 Google Sheet</span>
                      </div>
                      <p className="text-xs text-[var(--site-ink-secondary)] leading-relaxed">
                        系統會在<strong className="text-[var(--site-ink)]">您自己的 Google 雲端硬碟</strong>建立專屬試算表（含教學專欄 Posts、班網 ClassBoard、Settings 分頁與示範內容），完全不佔用主站管理者空間。
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCreatePersonalSiteSheet(true)}
                      disabled={isSyncing}
                      className="px-4 py-2.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] rounded-xl inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors disabled:opacity-60 shadow-xs"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isSyncing
                          ? '正在建立試算表...'
                          : '一鍵建立我的專屬 Google Sheet 資料庫'}
                      </span>
                    </button>
                  </section>
                )}

              {/* Compact Teacher Meeting Check-In & Public Schedule Announcement Card */}
              {isMeetingsEnabled &&
                !isStudentUser &&
                ((canShowTeacherMeetingEntry &&
                  isSchoolAuthorized &&
                  (activeOpenTeacherSessions.length > 0 ||
                    upcomingAnnouncedEligibleSessions.length > 0)) ||
                  (!(isSchoolAuthorized && !canManageCurrentSite && !hasLoadedMeetingRosters) &&
                    activeHomepageAnnouncements.length > 0)) && (
                <section aria-label="教師社群會議公告與簽名通知">
                  <div className="w-full">
                    {canShowTeacherMeetingEntry &&
                    isSchoolAuthorized &&
                    activeOpenTeacherSessions.length > 0 ? (
                      uncheckedOpenTeacherSessions.length > 0
                        ? (() => {
                      const targetMeeting = uncheckedOpenTeacherSessions[0];
                      const urgency = getMeetingNotificationUrgency(
                        targetMeeting,
                        { isCheckedIn: false, nowMs: checkinClockMs },
                      );
                      const countdown = urgency.countdown;
                      const isCritical = urgency.tier === 'critical';
                      const isWarning = urgency.tier === 'warning';

                      const isDark = activeTemplateDef.isDark;
                      const cardClass = isCritical
                        ? isDark
                          ? 'bg-red-950/65 border-2 border-red-500/80 shadow-sm'
                          : 'bg-red-50/90 border-2 border-red-600 shadow-sm'
                        : isWarning
                          ? isDark
                            ? 'bg-amber-950/60 border-2 border-amber-500/75 shadow-xs'
                            : 'bg-amber-50/80 border-2 border-amber-500 shadow-xs'
                          : 'bg-[var(--site-surface)] border-2 border-[var(--site-primary-border)] shadow-xs';

                      const kickerClass = isCritical
                        ? isDark
                          ? 'text-red-300'
                          : 'text-red-800'
                        : isWarning
                          ? isDark
                            ? 'text-amber-300'
                            : 'text-amber-900'
                          : 'text-[var(--site-primary-text)]';

                      const countdownClass = isCritical
                        ? isDark
                          ? 'text-red-200 font-bold'
                          : 'text-red-700 font-bold'
                        : isWarning
                          ? isDark
                            ? 'text-amber-200 font-bold'
                            : 'text-amber-900 font-bold'
                          : 'text-[var(--site-primary-text)] font-semibold';

                      const ctaClass = isCritical
                        ? 'bg-red-600 text-white hover:bg-red-700'
                        : isWarning
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] hover:bg-[var(--site-primary-hover)]';

                      return (
                        <div
                          className={`${cardClass} rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4`}
                        >
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div
                              className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold ${kickerClass}`}
                            >
                              {isCritical ? (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              ) : isWarning ? (
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <BellRing className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{urgency.kickerLabel} · 尚未簽到</span>
                              {uncheckedOpenTeacherSessions.length > 1 && (
                                <span className="font-normal text-[var(--site-ink-secondary)]">
                                  · 共 {uncheckedOpenTeacherSessions.length} 場
                                </span>
                              )}
                            </div>

                            <h2 className="font-editorial text-lg sm:text-xl font-bold text-[var(--site-ink)] break-words leading-snug">
                              {targetMeeting.title}
                            </h2>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--site-ink-secondary)]">
                              <span className="font-mono-tabular font-medium text-[var(--site-ink)]">
                                {targetMeeting.meetingDate}
                              </span>
                              {targetMeeting.location && (
                                <>
                                  <span aria-hidden="true" className="text-[var(--site-border)]">
                                    ·
                                  </span>
                                  <span>{targetMeeting.location}</span>
                                </>
                              )}
                              {countdown && (
                                <>
                                  <span aria-hidden="true" className="text-[var(--site-border)]">
                                    ·
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 font-mono-tabular ${countdownClass}`}
                                  >
                                    <Clock className="w-3.5 h-3.5 shrink-0" />
                                    <span>{countdown.formattedText}</span>
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Inline Phone Scan QR Code Box + Primary CTA */}
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                            <div className="bg-[var(--site-surface-alt)] border border-[var(--site-border)] rounded-xl p-2.5 flex items-center gap-3">
                              <div className="w-16 h-16 sm:w-18 sm:h-18 bg-white border border-stone-200 rounded-lg p-1 flex items-center justify-center shrink-0">
                                {meetingQrDataUrls[
                                  `${activeSiteSlug || 'root'}:${targetMeeting.id}`
                                ] ? (
                                  <img
                                    src={
                                      meetingQrDataUrls[
                                        `${activeSiteSlug || 'root'}:${targetMeeting.id}`
                                      ]
                                    }
                                    alt={`${targetMeeting.title} 手機簽到 QR Code`}
                                    className="w-full h-full object-contain"
                                  />
                                ) : (
                                  <span className="text-[10px] text-stone-400">
                                    QR 產生中
                                  </span>
                                )}
                              </div>
                              <div className="space-y-1 text-left min-w-[104px]">
                                <div className="text-xs font-semibold text-[var(--site-primary-text)] flex items-center gap-1">
                                  <QrCode className="w-3.5 h-3.5 shrink-0" />
                                  <span>手機掃碼簽名</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setViewingEnlargedQrMeeting(targetMeeting)
                                    }
                                    className="text-[11px] font-semibold text-[var(--site-primary-text)] hover:underline"
                                  >
                                    放大
                                  </button>
                                  <span className="text-[var(--site-border)]">·</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyTeacherLink(targetMeeting.id)
                                    }
                                    className="text-[11px] font-medium text-[var(--site-ink-secondary)] hover:text-[var(--site-ink)]"
                                  >
                                    {copiedTeacherLinkMeetingId ===
                                    targetMeeting.id
                                      ? '已複製！'
                                      : '複製網址'}
                                  </button>
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setMeetingCheckinState({
                                  isOpen: true,
                                  audienceMode: 'teacher',
                                  meetingId: targetMeeting.id,
                                })
                              }
                              className={`min-h-[44px] px-5 py-2.5 text-sm font-semibold rounded-xl active:scale-[0.98] inline-flex items-center justify-center gap-2 transition-all shadow-xs whitespace-nowrap shrink-0 ${ctaClass}`}
                            >
                              <PenTool className="w-4 h-4 shrink-0" />
                              <span>
                                {isCritical
                                  ? '立即手寫簽名（即將截止）'
                                  : '立即手寫簽名簽到'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })()
                        : (() => {
                      const signedMeeting = checkedOpenTeacherSessions[0];
                      const countdown = getMeetingCheckinCountdown(
                        signedMeeting,
                        checkinClockMs,
                      );
                      const isCritical = countdown?.urgencyLevel === 'critical';
                      const isWarning = countdown?.urgencyLevel === 'warning';
                      const isDark = activeTemplateDef.isDark;

                      return (
                        <div
                          className={`rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border ${
                            isDark
                              ? 'bg-emerald-950/55 border-emerald-500/40'
                              : 'bg-emerald-50/75 border-emerald-200'
                          }`}
                        >
                          <div className="space-y-0.5 min-w-0 flex-1">
                            <div
                              className={`flex flex-wrap items-center gap-x-2 text-xs font-semibold ${
                                isDark ? 'text-emerald-200' : 'text-emerald-900'
                              }`}
                            >
                              <CheckCircle2
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isDark ? 'text-emerald-400' : 'text-emerald-700'
                                }`}
                              />
                              <span>
                                已完成簽到
                                {checkedOpenTeacherSessions.length > 1
                                  ? ` · 共 ${checkedOpenTeacherSessions.length} 場`
                                  : ''}
                              </span>
                              {countdown && (
                                <span
                                  className={`font-mono-tabular ${
                                    isCritical
                                      ? isDark
                                        ? 'text-red-300 font-bold'
                                        : 'text-red-700 font-bold'
                                      : isWarning
                                        ? isDark
                                          ? 'text-amber-300 font-semibold'
                                          : 'text-amber-800 font-semibold'
                                        : isDark
                                          ? 'text-emerald-300 font-medium'
                                          : 'text-emerald-800 font-medium'
                                  }`}
                                >
                                  · {countdown.formattedText}
                                </span>
                              )}
                            </div>
                            <div className="font-editorial text-base font-bold text-[var(--site-ink)] truncate">
                              {signedMeeting.title}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setViewingEnlargedQrMeeting(signedMeeting)
                              }
                              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-text)] bg-[var(--site-surface)] border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                            >
                              <QrCode className="w-3.5 h-3.5 shrink-0" />
                              <span>簽到 QR 碼</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setMeetingCheckinState({
                                  isOpen: true,
                                  audienceMode: 'teacher',
                                  meetingId: signedMeeting.id,
                                })
                              }
                              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold border rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                                isDark
                                  ? 'text-emerald-100 bg-emerald-900/60 border-emerald-500/45 hover:bg-emerald-800/70'
                                  : 'text-emerald-950 bg-white border-emerald-300 hover:bg-emerald-100/70'
                              }`}
                            >
                              <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>檢視 / 修改</span>
                            </button>
                          </div>
                        </div>
                      );
                    })()
                    ) : canShowTeacherMeetingEntry &&
                      isSchoolAuthorized &&
                      upcomingAnnouncedEligibleSessions.length > 0 ? (() => {
                      const upcomingMeeting =
                        upcomingAnnouncedEligibleSessions[0];
                      const urgency = getMeetingNotificationUrgency(
                        upcomingMeeting,
                        { isCheckedIn: false, nowMs: checkinClockMs },
                      );
                      const isSoon = urgency.tier === 'upcoming-soon';
                      const isDark = activeTemplateDef.isDark;

                      return (
                        <div
                          className={`rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            isSoon
                              ? isDark
                                ? 'bg-amber-950/50 border border-amber-500/45 shadow-2xs'
                                : 'bg-amber-50/45 border border-amber-300 shadow-2xs'
                              : 'bg-[var(--site-surface-alt)] border border-[var(--site-border)]'
                          }`}
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div
                              className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold ${
                                isSoon
                                  ? isDark
                                    ? 'text-amber-300'
                                    : 'text-amber-900'
                                  : 'text-[var(--site-ink-secondary)]'
                              }`}
                            >
                              {isSoon ? (
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{urgency.kickerLabel} · 已在名單</span>
                              {upcomingMeeting.checkinStartAtMs !== null && (
                                <span
                                  className={`font-mono-tabular ${
                                    isSoon
                                      ? isDark
                                        ? 'font-semibold text-amber-200'
                                        : 'font-semibold text-amber-800'
                                      : 'font-normal text-[var(--site-ink-muted)]'
                                  }`}
                                >
                                  ·{' '}
                                  {isSoon && urgency.startsInText
                                    ? urgency.startsInText
                                    : `${new Date(
                                        upcomingMeeting.checkinStartAtMs,
                                      ).toLocaleString('zh-TW', {
                                        month: '2-digit',
                                        day: '2-digit',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                        hour12: false,
                                      })} 開放簽名`}
                                </span>
                              )}
                            </div>
                            <h2 className="font-editorial text-base sm:text-lg font-bold text-[var(--site-ink)] break-words leading-snug">
                              {upcomingMeeting.title}
                            </h2>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--site-ink-secondary)]">
                              <span className="font-mono-tabular">
                                {upcomingMeeting.meetingDate}
                              </span>
                              {upcomingMeeting.location && (
                                <>
                                  <span aria-hidden="true" className="text-[var(--site-border)]">
                                    ·
                                  </span>
                                  <span>{upcomingMeeting.location}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setMeetingCheckinState({
                                isOpen: true,
                                audienceMode: 'teacher',
                                meetingId: upcomingMeeting.id,
                              })
                            }
                            className={`min-h-[40px] w-full sm:w-auto px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                              isSoon
                                ? 'bg-amber-600 text-white hover:bg-amber-700'
                                : 'bg-[var(--site-surface)] border border-[var(--site-border)] text-[var(--site-ink)] hover:bg-[var(--site-surface-hover)]'
                            }`}
                          >
                            <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>查看開會通知</span>
                          </button>
                        </div>
                      );
                    })() : (() => {
                      const targetAnnouncement = activeHomepageAnnouncements[0];
                      const urgency = getMeetingNotificationUrgency(
                        targetAnnouncement,
                        { isCheckedIn: false, nowMs: checkinClockMs },
                      );
                      const isCritical = urgency.tier === 'critical';
                      const isWarning = urgency.tier === 'warning';
                      const isNormalOpen = urgency.tier === 'normal';
                      const isUpcomingSoon = urgency.tier === 'upcoming-soon';
                      const isDark = activeTemplateDef.isDark;

                      const cardClass = isCritical
                        ? isDark
                          ? 'bg-red-950/65 border-2 border-red-500/80 shadow-sm'
                          : 'bg-red-50/90 border-2 border-red-600 shadow-sm'
                        : isWarning
                          ? isDark
                            ? 'bg-amber-950/60 border-2 border-amber-500/75 shadow-xs'
                            : 'bg-amber-50/80 border-2 border-amber-500 shadow-xs'
                          : isNormalOpen
                            ? 'bg-[var(--site-surface)] border-2 border-[var(--site-primary-border)] shadow-2xs'
                            : isUpcomingSoon
                              ? isDark
                                ? 'bg-amber-950/45 border border-amber-500/45 shadow-2xs'
                                : 'bg-amber-50/45 border border-amber-300 shadow-2xs'
                              : 'bg-[var(--site-surface-alt)] border border-[var(--site-border)]';

                      const kickerClass = isCritical
                        ? isDark
                          ? 'text-red-300'
                          : 'text-red-800'
                        : isWarning || isUpcomingSoon
                          ? isDark
                            ? 'text-amber-300'
                            : 'text-amber-900'
                          : isNormalOpen
                            ? 'text-[var(--site-primary-text)]'
                            : 'text-[var(--site-ink-secondary)]';

                      const ctaClass = isCritical
                        ? 'bg-red-600 text-white hover:bg-red-700'
                        : isWarning || isUpcomingSoon
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : isNormalOpen
                            ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] hover:bg-[var(--site-primary-hover)]'
                            : 'bg-[var(--site-surface)] border border-[var(--site-border)] text-[var(--site-ink)] hover:bg-[var(--site-surface-hover)]';

                      return (
                        <div
                          className={`${cardClass} rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div
                              className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold ${kickerClass}`}
                            >
                              {isCritical ? (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              ) : isWarning || isUpcomingSoon ? (
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                              ) : isNormalOpen ? (
                                <BellRing className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Megaphone className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>
                                {isCritical || isWarning || isNormalOpen
                                  ? urgency.kickerLabel
                                  : isUpcomingSoon
                                    ? `會議時間公告 · ${urgency.kickerLabel}`
                                    : urgency.kickerLabel}
                              </span>
                              <span aria-hidden="true" className="text-[var(--site-border)]">
                                ·
                              </span>
                              <span
                                className={`font-mono-tabular ${
                                  isCritical
                                    ? isDark
                                      ? 'font-bold text-red-200'
                                      : 'font-bold text-red-700'
                                    : isWarning
                                      ? isDark
                                        ? 'font-semibold text-amber-200'
                                        : 'font-semibold text-amber-900'
                                      : isUpcomingSoon
                                        ? isDark
                                          ? 'font-semibold text-amber-200'
                                          : 'font-semibold text-amber-800'
                                        : isNormalOpen
                                          ? 'font-medium text-[var(--site-primary-text)]'
                                          : 'font-normal text-[var(--site-ink-muted)]'
                                }`}
                              >
                                {urgency.countdown
                                  ? urgency.countdown.formattedText
                                  : isNormalOpen
                                    ? '目前無截止期限'
                                    : isUpcomingSoon && urgency.startsInText
                                      ? urgency.startsInText
                                      : targetAnnouncement.checkinStartAtMs !== null
                                        ? `${new Date(
                                            targetAnnouncement.checkinStartAtMs,
                                          ).toLocaleString('zh-TW', {
                                            month: '2-digit',
                                            day: '2-digit',
                                            hour: '2-digit',
                                            minute: '2-digit',
                                            hour12: false,
                                          })} 開放簽名`
                                        : '即將開會'}
                              </span>
                              {activeHomepageAnnouncements.length > 1 && (
                                <span className="font-normal text-[var(--site-ink-muted)]">
                                  · 共 {activeHomepageAnnouncements.length} 場
                                </span>
                              )}
                            </div>
                            <h2 className="font-editorial text-base sm:text-lg font-bold text-[var(--site-ink)] break-words leading-snug">
                              {targetAnnouncement.title}
                            </h2>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--site-ink-secondary)]">
                              <span className="font-mono-tabular">
                                {targetAnnouncement.meetingDate}
                              </span>
                              {targetAnnouncement.location && (
                                <>
                                  <span aria-hidden="true" className="text-[var(--site-border)]">
                                    ·
                                  </span>
                                  <span>{targetAnnouncement.location}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setMeetingCheckinState({
                                isOpen: true,
                                audienceMode: 'teacher',
                                meetingId: targetAnnouncement.meetingId,
                              })
                            }
                            className={`min-h-[40px] w-full sm:w-auto px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${ctaClass}`}
                          >
                            {isCritical ? (
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Bell className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>
                              {isCritical ? '立即確認簽到' : '查看開會通知'}
                            </span>
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                </section>
              )}

              {/* Compact Editorial Masthead */}
              <section
                style={{
                  background: 'var(--site-hero-bg)',
                  borderRadius: 'var(--site-panel-radius)',
                  boxShadow:
                    activeTemplateDef.id === 'classic-museum'
                      ? 'inset 0 0 0 1px var(--site-border)'
                      : undefined,
                }}
                className={`border border-[var(--site-border)] px-4 sm:px-6 py-4 sm:py-5 transition-all duration-200 ${
                  activeTemplateDef.id === 'editorial' ||
                  activeTemplateDef.id === 'classic-museum'
                    ? 'border-t-[3px] border-t-[var(--site-primary)]'
                    : ''
                }`}
              >
                <div className="min-w-0 flex flex-col justify-center gap-1.5">
                  {isPersonalSite && activeTeacherSite && (
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--site-primary-text)]">
                      <Globe className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        教師專屬空間 · {activeTeacherSite.ownerName} 老師
                      </span>
                    </div>
                  )}
                  {siteSettings.siteSubtitle.trim() && (
                    <p className="text-[11px] sm:text-xs font-mono-tabular tracking-widest uppercase text-[var(--site-ink-muted)] break-words">
                      {siteSettings.siteSubtitle}
                    </p>
                  )}
                  <h1 className="font-editorial text-xl sm:text-3xl lg:text-[34px] font-semibold text-[var(--site-ink)] leading-[1.2] text-balance break-words">
                    {siteSettings.heroHeading}
                  </h1>
                  {siteSettings.heroDescription.trim() && (
                    <p className="text-xs sm:text-sm text-[var(--site-ink-secondary)] leading-relaxed max-w-3xl break-words">
                      {siteSettings.heroDescription}
                    </p>
                  )}

                  {isPersonalSite &&
                    activeTeacherSite?.enabledChannels.classBoard !== false && (
                      <div className="pt-2 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenClassBoard('聯絡簿')}
                          className="px-2.5 py-1.5 text-xs font-medium text-[var(--site-ink)] bg-[var(--site-surface-alt)] hover:bg-[var(--site-primary-soft)] hover:text-[var(--site-primary-text)] border border-[var(--site-border)] hover:border-[var(--site-primary-border)] rounded-lg inline-flex items-center gap-1.5 transition-colors"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-[var(--site-primary-text)]" />
                          <span>聯絡簿</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenClassBoard('最新消息')}
                          className="px-2.5 py-1.5 text-xs font-medium text-[var(--site-ink)] bg-[var(--site-surface-alt)] hover:bg-[var(--site-primary-soft)] hover:text-[var(--site-primary-text)] border border-[var(--site-border)] hover:border-[var(--site-primary-border)] rounded-lg inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Megaphone className="w-3.5 h-3.5 text-amber-500" />
                          <span>最新消息</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenClassBoard('行事曆')}
                          className="px-2.5 py-1.5 text-xs font-medium text-[var(--site-ink)] bg-[var(--site-surface-alt)] hover:bg-[var(--site-primary-soft)] hover:text-[var(--site-primary-text)] border border-[var(--site-border)] hover:border-[var(--site-primary-border)] rounded-lg inline-flex items-center gap-1.5 transition-colors"
                        >
                          <CalendarDays className="w-3.5 h-3.5 text-emerald-500" />
                          <span>行事曆</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenClassBoard('檔案下載')}
                          className="px-2.5 py-1.5 text-xs font-medium text-[var(--site-ink)] bg-[var(--site-surface-alt)] hover:bg-[var(--site-primary-soft)] hover:text-[var(--site-primary-text)] border border-[var(--site-border)] hover:border-[var(--site-primary-border)] rounded-lg inline-flex items-center gap-1.5 transition-colors"
                        >
                          <FileDown className="w-3.5 h-3.5 text-[var(--site-primary-text)]" />
                          <span>檔案下載</span>
                        </button>
                        {activeTeacherSite?.enabledChannels.meetings ===
                          true &&
                          canShowTeacherMeetingEntry && (
                          <button
                            type="button"
                            onClick={() =>
                              setMeetingCheckinState({
                                isOpen: true,
                                audienceMode: 'teacher',
                              })
                            }
                            className="px-2.5 py-1.5 text-xs font-medium text-[var(--site-primary-text)] bg-[var(--site-primary-soft)] hover:bg-[var(--site-primary-soft-strong)] border border-[var(--site-primary-border)] rounded-lg inline-flex items-center gap-1.5 transition-colors"
                          >
                            <CalendarCheck className="w-3.5 h-3.5" />
                            <span>會議簽到與紀錄</span>
                          </button>
                        )}
                      </div>
                    )}
                </div>
              </section>
            </>
          }
          bottomFooterSlot={(() => {
            const autoFooterTitle = [
              siteSettings.siteTitle,
              siteSettings.siteSubtitle,
            ]
              .filter(Boolean)
              .join(' | ');
            const footerTitleSrc = previewFooterDraft
              ? previewFooterDraft.footerTitle
              : siteSettings.footerTitle;
            const resolvedFooterTitle =
              footerTitleSrc !== undefined
                ? stripRichInlineText(footerTitleSrc).trim()
                  ? footerTitleSrc.trim()
                  : ''
                : autoFooterTitle;
            const defaultFooterCopyright =
              isPersonalSite && activeTeacherSite
                ? `${activeTeacherSite.ownerName} 老師個人教學空間 · 資料儲存於教師專屬 Google Sheet`
                : `© ${new Date().getFullYear()} pes 版權所有 · All Rights Reserved.`;
            const footerCopyrightSrc = previewFooterDraft
              ? previewFooterDraft.footerCopyright
              : siteSettings.footerCopyright;
            const resolvedFooterCopyright =
              footerCopyrightSrc !== undefined
                ? stripRichInlineText(footerCopyrightSrc).trim()
                  ? footerCopyrightSrc.trim()
                  : ''
                : defaultFooterCopyright;
            const footerEmailSrc = previewFooterDraft
              ? previewFooterDraft.footerContactEmail
              : siteSettings.footerContactEmail;
            const resolvedFooterEmail =
              footerEmailSrc !== undefined
                ? footerEmailSrc.trim()
                : isPersonalSite
                  ? ''
                  : 'pes@hmes.tp.edu.tw';
            const footerExtraSrc = previewFooterDraft
              ? previewFooterDraft.footerExtraNote
              : siteSettings.footerExtraNote;
            const resolvedFooterExtra = stripRichInlineText(
              footerExtraSrc ?? '',
            ).trim()
              ? (footerExtraSrc ?? '').trim()
              : '';
            const resolvedFooterTitleColor = normalizeHexColor(
              siteSettings.footerTitleColor,
              '',
            );

            return (
            <footer
              style={{borderRadius: 'var(--site-panel-radius)'}}
              className="border border-[var(--site-border)] bg-[var(--site-surface)] px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[var(--site-ink-muted)] transition-colors duration-200"
            >
              <div className="space-y-1 min-w-0">
                {resolvedFooterTitle && (
                  <div
                    style={
                      resolvedFooterTitleColor
                        ? {color: resolvedFooterTitleColor}
                        : undefined
                    }
                    className={`font-editorial text-sm font-semibold break-words transition-colors ${
                      resolvedFooterTitleColor ? '' : 'text-[var(--site-ink)]'
                    }`}
                  >
                    <RichInlineText
                      value={resolvedFooterTitle}
                      multiline={false}
                    />
                  </div>
                )}
                {(resolvedFooterCopyright ||
                  resolvedFooterEmail ||
                  (isPersonalSite && activeTeacherSite)) && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {resolvedFooterCopyright && (
                      <span>
                        <RichInlineText
                          value={resolvedFooterCopyright}
                          multiline={false}
                        />
                      </span>
                    )}
                    {resolvedFooterCopyright &&
                      (resolvedFooterEmail ||
                        (isPersonalSite && activeTeacherSite)) && (
                        <span
                          className="text-[var(--site-border)]"
                          aria-hidden="true"
                        >
                          |
                        </span>
                      )}
                    {resolvedFooterEmail && (
                      <span>
                        {resolvedFooterEmail.includes('@') ? (
                          <>
                            聯絡信箱：
                            <a
                              href={`mailto:${resolvedFooterEmail}`}
                              className="text-[var(--site-ink-secondary)] hover:text-[var(--site-primary-text)] underline decoration-[var(--site-border)] hover:decoration-[var(--site-primary-text)] underline-offset-2 transition-colors"
                            >
                              {resolvedFooterEmail}
                            </a>
                          </>
                        ) : (
                          resolvedFooterEmail
                        )}
                      </span>
                    )}
                    {isPersonalSite && activeTeacherSite && (
                      <>
                        {resolvedFooterEmail && (
                          <span
                            className="text-[var(--site-border)]"
                            aria-hidden="true"
                          >
                            |
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => navigateToSite(null)}
                          className="text-[var(--site-ink-secondary)] hover:text-[var(--site-primary-text)] underline underline-offset-2 transition-colors"
                        >
                          返回
                        </button>
                      </>
                    )}
                  </div>
                )}
                {resolvedFooterExtra && (
                  <div className="text-xs text-[var(--site-ink-muted)] leading-relaxed pt-0.5 break-words">
                    <RichInlineText
                      value={resolvedFooterExtra}
                      multiline={true}
                    />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4">
                {!isPersonalSite && isSchoolAuthorized && !mySite && (
                  <button
                    type="button"
                    onClick={() =>
                      openSchoolAccessModal(
                        mySiteRequest?.status === 'pending'
                          ? '教師個人網站申請審核中'
                          : '申請教師專屬個人網站',
                        '送出申請後將同步至 Firebase 網站申請清單供管理員審核。',
                        true,
                      )
                    }
                    className="inline-flex items-center gap-1.5 text-[var(--site-primary-text)] hover:underline font-medium"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {mySiteRequest?.status === 'pending'
                        ? '查看專屬網站申請進度'
                        : mySiteRequest?.status === 'rejected'
                          ? '重新申請專屬網站'
                          : '我要申請專屬網站'}
                    </span>
                  </button>
                )}
                {openParentSessions.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      navigateToStandaloneParentCheckin({
                        meetingId: openParentSessions[0]?.id,
                        siteSlug: activeSiteSlug,
                        fromAppPreview: true,
                      })
                    }
                    className="inline-flex items-center gap-1.5 text-[var(--site-primary-text)] hover:underline font-medium"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>學校日家長簽到</span>
                  </button>
                )}
                {canShowTeacherMeetingEntry &&
                  (canManageCurrentSite ? (
                    <button
                      type="button"
                      onClick={() =>
                        setMeetingCheckinState({isOpen: true, audienceMode: 'teacher'})
                      }
                      className="inline-flex items-center gap-1.5 text-[var(--site-primary-text)] hover:underline font-medium"
                    >
                      <CalendarCheck className="w-3.5 h-3.5" />
                      <span>管理會議與 QR Code</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setMeetingCheckinState({isOpen: true, audienceMode: 'teacher'})
                      }
                      className="inline-flex items-center gap-1.5 text-[var(--site-ink-secondary)] hover:text-[var(--site-primary-text)] font-medium"
                    >
                      <CalendarCheck className="w-3.5 h-3.5" />
                      <span>我的會議簽到紀錄</span>
                    </button>
                  ))}
                <button
                  type="button"
                  onClick={() => {
                    setCustomQrTarget(null);
                    setSiteQrMode('modal');
                  }}
                  className="inline-flex items-center gap-1.5 text-[var(--site-ink-secondary)] hover:text-[var(--site-primary-text)] font-medium transition-colors"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>網頁 QR</span>
                </button>
                {canManageCurrentSite && (
                  <button
                    type="button"
                    onClick={() => openDrawer('settings', 'footer')}
                    className="inline-flex items-center gap-1.5 text-[var(--site-primary-text)] hover:underline font-medium transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>編輯頁尾文字</span>
                  </button>
                )}
                {canEditCurrentSiteSheets || canManageCurrentSite ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openDrawer('sheets')}
                      className="inline-flex items-center gap-1.5 text-[var(--site-ink-secondary)] hover:text-[var(--site-primary-text)] font-medium"
                    >
                      <Sheet className="w-3.5 h-3.5" />
                      <span>管理後台與連線設定</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="text-[var(--site-ink-muted)] hover:text-[var(--site-ink)]"
                    >
                      登出
                    </button>
                  </>
                ) : isSchoolAuthorized || (user && hasAccessToken) ? (
                  <>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="text-[var(--site-ink-muted)] hover:text-[var(--site-ink)]"
                    >
                      登出（{user?.email}）
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => openSchoolAccessModal()}
                    disabled={isSigningIn}
                    className="inline-flex items-center gap-1.5 text-[var(--site-ink-secondary)] hover:text-[var(--site-primary-text)] font-medium transition-colors"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{isSigningIn ? '登入中...' : '社群教師登入'}</span>
                  </button>
                )}
              </div>
            </footer>
            );
          })()}
            isDarkTemplate={activeTemplateDef.isDark}
            posts={posts}
            filteredPosts={filteredPosts}
            featuredPosts={featuredSpotlightPosts}
            spotlightItems={featuredSpotlightItems}
            topicGroups={topicGroups}
            availableCategories={availableCategories}
            categoryCounts={categoryCounts}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            selectedYear={selectedYear}
            onSelectYear={setSelectedYear}
            availableYears={availableYears}
            yearCounts={yearCounts}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            onResetFilters={() => {
              setSearchQuery('');
              setSelectedYear('全部年度');
              setSelectedCategory('全部分類');
            }}
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            onSelectPost={(p) => setActivePost(p)}
            onOpenPostEbook={handleOpenPostEbook}
            savedDecksBySlug={savedDecksBySlug}
            onOpenArticleStaticPresentation={handleOpenArticleStaticPresentation}
            onEditPost={
              canEditJournalPosts ? (p) => openEditPostEditor(p) : undefined
            }
            checkPostLocked={checkPostLocked}
            onOpenPresentationMode={
              isTeacherAdmin ? () => setIsPresentationModeOpen(true) : undefined
            }
            includeDrafts={effectiveIncludeDrafts}
            onToggleIncludeDrafts={setIncludeDrafts}
            canShowDraftsToggle={canEditJournalPosts}
            canEditJournal={canEditJournalPosts}
            onOpenEditor={canEditJournalPosts ? openNewPostEditor : () => {}}
            resources={resources}
            resourceGradeFilter={resourceGradeFilter}
            onChangeResourceGradeFilter={setResourceGradeFilter}
            isTeacherAdmin={canManageCurrentSite}
            onOpenResourcesHub={handleOpenResourcesHub}
            onEditResource={
              canManageCurrentSite ? handleEditResourceFromShowcase : undefined
            }
            onOpenDeckForResource={
              isTeacherAdmin
                ? (res) =>
                    setDeckModalState({
                      post: {
                        slug: `resource-${res.id}`,
                        title: res.title,
                        summary: res.summary,
                        content: res.content || res.summary || res.title,
                        category: res.resourceType,
                        academicYear: res.gradeBand,
                        publishedAt: res.publishedAt,
                        author: res.author,
                        isFeatured: Boolean(res.isPinned),
                        status: res.isPublic ? 'Published' : 'Draft',
                        coverImageUrl: res.coverImageUrl,
                        embedUrl: res.resourceUrl,
                      },
                      mode: 'workbench',
                    })
                : undefined
            }
            assessmentQuestions={assessmentQuestions}
            assessmentGradeFilter={assessmentGradeFilter}
            onChangeAssessmentGradeFilter={setAssessmentGradeFilter}
            assessmentTabName={assessmentTabName}
            onOpenAssessmentBank={handleOpenAssessmentBank}
            interactiveTopics={interactiveTopics}
            onOpenInteractiveTopicsHub={handleOpenInteractiveTopicsHub}
            onOpenInteractiveTopic={handleOpenInteractiveTopic}
            onEditInteractiveTopic={
              canManageCurrentSite
                ? handleEditInteractiveTopicFromShowcase
                : undefined
            }
            checkInteractiveTopicLocked={checkInteractiveTopicLocked}
            isXimenLocked={isXimenLocked}
            isClass403Locked={isClass403Locked}
            onOpenXimenStage={(tab) => openXimenStage(tab)}
            onOpenClass403Stage={(tab) => openClass403Stage(tab)}
          />
        )}
      </main>

      <Suspense fallback={null}>
        {/* Article Full-Text Reader Modal */}
        {activePost && (
          <ArticleReaderModal
            post={activePost}
            allPosts={filteredPosts}
            canEdit={canEditJournalPosts}
            isLocked={checkPostLocked(activePost)}
            requireXimenLock={isDomainCommunityLocked}
            isSchoolAuthorized={isSchoolAuthorized}
            savedDeck={savedDecksBySlug[activePost.slug] ?? null}
            onRequestSchoolSignIn={() =>
              openSchoolAccessModal(
                isDomainCommunityLocked
                  ? '登入西門教師帳號解鎖「領域社群」'
                  : '登入 Google 教師帳號解鎖文章',
                isDomainCommunityLocked
                  ? `「${activePost.title}」屬於西門國小「領域社群」專區，請使用 @hmes.tp.edu.tw 西門教師 Google 帳號登入解鎖。`
                  : `即將解鎖限定文章：「${activePost.title}」`,
                false,
                isDomainCommunityLocked,
              )
            }
            onOpenMeetingCheckin={
              canShowTeacherMeetingEntry
                ? (linkedSlug) => {
                    setActivePost(null);
                    setMeetingCheckinState({
                      isOpen: true,
                      linkedPostSlug: linkedSlug,
                      audienceMode: 'teacher',
                    });
                  }
                : undefined
            }
            onClose={() => {
              setActivePost(null);
              if (window.location.hash.startsWith('#post=')) {
                history.replaceState(null, '', window.location.pathname + window.location.search);
              }
            }}
            onSelectPost={(p) => setActivePost(p)}
            onOpenPostEbook={handleOpenPostEbook}
            onEditPost={(p) => openEditPostEditor(p)}
            onDeletePost={canEditJournalPosts ? handleDeletePost : undefined}
            onOpenFullEmbed={(url, title, tab = 'map') => {
              setActivePost(null);
              setInteractiveStage({
                isOpen: true,
                url,
                title,
                initialTab: tab,
              });
            }}
            onOpenShareQr={() => {
              setCustomQrTarget(null);
              setSiteQrTargetMode('current');
              setSiteQrMode('modal');
            }}
            onGenerateDeck={
              isTeacherAdmin
                ? (targetPost) =>
                    setDeckModalState({post: targetPost, mode: 'workbench'})
                : undefined
            }
            onOpenStaticPresentation={handleOpenArticleStaticPresentation}
            onToggleDeckPublic={
              isTeacherAdmin || canManageCurrentSite
                ? handleToggleDeckPublic
                : undefined
            }
            onExportMeetingMinutes={
              canManageCurrentSite ? (targetPost) => setMinutesModalPost(targetPost) : undefined
            }
            disableEscapeClose={
              Boolean(viewingPostEbook) ||
              (canEditJournalPosts && postEditorState.isOpen) ||
              Boolean(confirmState?.isOpen) ||
              siteQrMode === 'modal' ||
              Boolean(deckModalState) ||
              Boolean(canManageCurrentSite && minutesModalPost)
            }
          />
        )}

        {/* In-Place Rich Visual Article Editor Studio Modal */}
        {canEditJournalPosts && postEditorState.isOpen && (
          <PostEditorModal
            isOpen={true}
            initialPost={postEditorState.initialPost}
            isNew={postEditorState.isNew}
            posts={posts}
            defaultAuthorName={
              activeTeacherSite?.ownerName || user?.displayName || '黃佩詩 老師'
            }
            channelLabel={personalChannelLabelOverrides?.journal || '領域社群'}
            isPersonalSite={isPersonalSite}
            siteSlug={activeSiteSlug ?? undefined}
            spreadsheetId={resolveActiveTargetSheetId()}
            hasAccessToken={hasAccessToken}
            isSaving={isSavingPost}
            onClose={() =>
              setPostEditorState({
                isOpen: false,
                initialPost: null,
                isNew: true,
              })
            }
            onSavePost={handleSavePost}
            onDeletePost={handleDeletePost}
            onUploadAttachmentFile={handleUploadResourceFile}
            onPreviewEbook={handleOpenPostEbook}
            onOpenAudioOrganizer={
              isTeacherAdmin ? () => openAudioOrganizer('post') : undefined
            }
            externalAudioDraft={externalAudioDraft}
            customCategories={siteSettings.customCategories}
            onSaveCustomCategories={(nextCategories) =>
              handleSaveSiteSettings({
                ...siteSettings,
                customCategories: nextCategories,
              })
            }
            disableEscapeClose={
              Boolean(viewingPostEbook) ||
              Boolean(confirmState?.isOpen) ||
              (isTeacherAdmin && audioOrganizerState.isOpen)
            }
          />
        )}

        {isTeacherAdmin && audioOrganizerState.isOpen && (
          <AudioOrganizerModal
            isOpen={true}
            onClose={() =>
              setAudioOrganizerState((prev) => ({...prev, isOpen: false}))
            }
            activeSiteSlug={activeSiteSlug}
            targetKind={audioOrganizerState.target}
            initialScenario={
              audioOrganizerState.target === 'resource' ? 'workshop' : 'meeting'
            }
            applyButtonLabel={
              audioOrganizerState.target === 'resource'
                ? '匯入教學資源'
                : postEditorState.isOpen
                  ? '匯入目前文章'
                  : '匯入文章編輯器'
            }
            onApplyToPost={handleApplyAudioOrganized}
            onApplyToResource={
              isTeacherAdmin ? handleApplyAudioToResource : undefined
            }
            disableEscapeClose={Boolean(confirmState?.isOpen)}
          />
        )}

        {deckModalState &&
          (isTeacherAdmin ||
            canManageCurrentSite ||
            (deckModalState.mode === 'static-presentation' &&
              Boolean(savedDecksBySlug[deckModalState.post.slug]?.isPublic))) && (
            <ArticleDeckModal
              post={deckModalState.post}
              siteTitle={siteSettings.siteTitle}
              savedDeck={savedDecksBySlug[deckModalState.post.slug] ?? null}
              initialMode={deckModalState.mode}
              canManageDeck={Boolean(isTeacherAdmin || canManageCurrentSite)}
              onSaveDeckToArticle={handleSaveDeckToArticle}
              onRemoveDeckFromArticle={handleRemoveDeckFromArticle}
              onToggleDeckPublic={handleToggleDeckPublic}
              onClose={handleCloseDeckModal}
            />
          )}

        {canManageCurrentSite && minutesModalPost && (
          <MeetingMinutesModal
            post={minutesModalPost}
            canUseAi={isTeacherAdmin}
            onClose={() => setMinutesModalPost(null)}
          />
        )}

        {/* Full-Viewport Interactive HTML Stage Modal (Root PesMath Only) */}
        {!isPersonalSite && interactiveStage.isOpen && (
          <InteractiveEmbedModal
            isOpen={true}
            url={interactiveStage.url}
            htmlCode={interactiveStage.htmlCode}
            scratchProjects={interactiveStage.scratchProjects}
            shareUrl={interactiveStage.shareUrl}
            title={interactiveStage.title}
            initialTab={interactiveStage.initialTab}
            onClose={() => {
              setCustomQrTarget(null);
              setInteractiveStage((prev) => ({...prev, isOpen: false}));
            }}
            onOpenShareQr={(url, label) => {
              setCustomQrTarget({url, title: label});
              setSiteQrTargetMode('current');
              setSiteQrMode('modal');
            }}
            disableEscapeClose={siteQrMode === 'modal'}
            user={user}
            isTeacher={isTeacherAdmin}
            hasAccessToken={hasAccessToken}
            isSigningIn={isSigningIn}
            authError={galleryAuthError}
            onClearAuthError={() => setGalleryAuthError(null)}
            onTeacherSignIn={handleSignIn}
            onStudentSignIn={handleStudentSignIn}
            onSignOut={handleSignOut}
            hiddenOfficialAssetIds={hiddenOfficialAssetIds}
            onUpdateHiddenOfficialAssets={async (nextIds) => {
              setHiddenOfficialAssetIds(nextIds);
              try {
                localStorage.setItem(
                  HIDDEN_OFFICIAL_ASSETS_STORAGE_KEY,
                  JSON.stringify(nextIds),
                );
              } catch {
                // ignore storage error
              }
              if (auth.currentUser && isTeacherAdmin) {
                try {
                  const activeId = sheetMeta?.spreadsheetId || publicSheetId || '';
                  const activeTab = sheetMeta?.activeTab || publicTabName || 'Posts';
                  await saveSharedSiteConfig({
                    spreadsheetId: activeId,
                    tabName: activeTab,
                    ...siteSettings,
                    hiddenOfficialAssetIds: nextIds,
                  });
                  return {synced: true};
                } catch (err) {
                  return {
                    synced: false,
                    errorMessage:
                      err instanceof Error ? err.message : '雲端同步失敗',
                  };
                }
              }
              return {synced: false};
            }}
          />
        )}

        {/* Google Sheets CMS & Architecture Drawer */}
        {isDrawerOpen && (
          <SheetsCmsDrawer
            isOpen={true}
            initialTab={drawerInitialTab}
            focusSection={drawerFocusSection}
            onClose={() => {
              setPreviewPrimaryColor(null);
              setPreviewSiteTemplate(null);
              setPreviewFooterDraft(null);
              setDrawerFocusSection(null);
              setIsDrawerOpen(false);
            }}
            user={user}
            hasAccessToken={hasAccessToken}
            isSigningIn={isSigningIn}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            dataSourceMode={dataSourceMode}
            sheetMeta={sheetMeta}
            publicSheetId={publicSheetId}
            isSyncing={isSyncing}
            syncError={syncError}
            posts={posts}
            onCreateNewSheet={handleCreateNewSheet}
            onConnectSheetApi={handleConnectSheetApi}
            onConnectPublicSheet={(id, tab) =>
              loadPublicSheet(id, tab, {
                persistRootStorage: !isPersonalSite,
                classBoardTab: isPersonalSite ? classBoardTabName : undefined,
              })
            }
            onSwitchSheetTab={handleSwitchSheetTab}
            onRefreshSync={() => void handleRefreshSync(false)}
            siteSettings={siteSettings}
            onPreviewPrimaryColor={setPreviewPrimaryColor}
            onPreviewSiteTemplate={setPreviewSiteTemplate}
            onPreviewFooterDraft={setPreviewFooterDraft}
            onSaveSiteSettings={handleSaveSiteSettings}
            onSyncSettingsToSheet={handleSyncSettingsToSheet}
            isPersonalSite={isPersonalSite}
            activeSiteSlug={activeSiteSlug}
            teacherSiteConfig={activeTeacherSite}
            onSaveTeacherSiteChannels={handleSaveTeacherSiteChannels}
            isSchoolAuthorized={isSchoolAuthorized}
            mySiteRequest={mySiteRequest}
            mySite={mySite}
            onSubmitSiteRequest={submitTeacherSiteRequest}
            onOpenMySite={navigateToSite}
            onSchoolSignIn={handleSchoolSignIn}
            isTeacherAdmin={isTeacherAdmin}
            pendingSiteRequestsCount={pendingSiteRequestsCount}
            onOpenAdminSiteRequests={() => setIsAdminSiteRequestsOpen(true)}
            canManageCurrentSite={canManageCurrentSite}
            canEditCurrentSiteSheets={canEditCurrentSiteSheets}
            isMeetingsEnabled={canShowTeacherMeetingEntry}
            onOpenMeetingCheckin={
              canShowTeacherMeetingEntry
                ? () => setMeetingCheckinState({isOpen: true, audienceMode: 'teacher'})
                : undefined
            }
            onOpenAudioOrganizer={
              isTeacherAdmin ? () => openAudioOrganizer('post') : undefined
            }
            onOpenSchoolAccess={() => openSchoolAccessModal()}
            disableEscapeClose={
              Boolean(viewingPostEbook) ||
              postEditorState.isOpen ||
              (isTeacherAdmin && audioOrganizerState.isOpen) ||
              siteQrMode === 'modal' ||
              Boolean(confirmState?.isOpen)
            }
          />
        )}

        {/* @hmes.tp.edu.tw Community Teacher & Admin Access Modal */}
        {schoolAccessPrompt.isOpen && (
          <SchoolAccessModal
            isOpen={true}
            reasonTitle={schoolAccessPrompt.reasonTitle}
            reasonDescription={schoolAccessPrompt.reasonDescription}
            user={user}
            isSchoolAuthorized={isSchoolAuthorized}
            isXimenAuthorized={isXimenAuthorized}
            requireXimenDomain={Boolean(schoolAccessPrompt.requireXimenDomain)}
            isTeacherAdmin={isTeacherAdmin}
            hasAccessToken={hasAccessToken}
            isSigningIn={isSigningIn}
            authError={galleryAuthError}
            onClearAuthError={() => setGalleryAuthError(null)}
            onSchoolSignIn={handleSchoolSignIn}
            onXimenSignIn={handleXimenSignIn}
            onAdminSignIn={async () => {
              const res = await handleSignIn();
              if (res) {
                setSchoolAccessPrompt((prev) => ({...prev, isOpen: false}));
              }
            }}
            onSignOut={handleSignOut}
            onClose={() => setSchoolAccessPrompt({isOpen: false})}
            mySiteRequest={mySiteRequest}
            mySite={mySite}
            onSubmitSiteRequest={submitTeacherSiteRequest}
            onOpenMySite={(slug) => {
              setSchoolAccessPrompt({isOpen: false});
              navigateToSite(slug);
            }}
            pendingSiteRequestsCount={pendingSiteRequestsCount}
            onOpenAdminSiteRequests={() => {
              setSchoolAccessPrompt({isOpen: false});
              setIsAdminSiteRequestsOpen(true);
            }}
            focusSiteApplication={schoolAccessPrompt.focusSiteApplication}
          />
        )}

        {/* Community Meeting Check-In Hub Modal */}
        {meetingCheckinState.isOpen && (
          <MeetingCheckinModal
            isOpen={true}
            initialLinkedPostSlug={meetingCheckinState.linkedPostSlug}
            initialAudienceMode={meetingCheckinState.audienceMode}
            initialMeetingId={meetingCheckinState.meetingId}
            onClose={() => setMeetingCheckinState({isOpen: false})}
            user={user}
            isTeacherAdmin={canManageCurrentSite}
            isSchoolAuthorized={isSchoolAuthorized}
            isSigningIn={isSigningIn}
            authError={galleryAuthError}
            onClearAuthError={() => setGalleryAuthError(null)}
            onSchoolSignIn={handleSchoolSignIn}
            onAdminSignIn={handleSignIn}
            onSignOut={handleSignOut}
            posts={posts}
            meetingScope={activeMeetingScope}
            siteTitle={siteSettings.siteTitle}
            siteSettings={siteSettings}
            defaultSpreadsheetId={resolveActiveTargetSheetId()}
            hasAccessToken={hasAccessToken}
            onSaveSignatureStorageConfig={handleSaveSignatureStorageConfig}
            onOpenLinkedPost={(slug) => {
              const found = posts.find((p) => p.slug === slug);
              if (found) {
                setMeetingCheckinState({isOpen: false});
                setActivePost(found);
              }
            }}
          />
        )}

        {/* Personal Teacher Site Built-in ClassBoard Modal (聯絡簿 / 最新消息 / 行事曆 / 檔案下載) */}
        {isClassBoardOpen && (
          <ClassBoardModal
            isOpen={true}
            initialCategory={classBoardInitialTab}
            onClose={() => setIsClassBoardOpen(false)}
            siteTitle={siteSettings.siteTitle}
            ownerName={activeTeacherSite?.ownerName || user?.displayName || '教師'}
            items={classBoardItems}
            canManage={canManageCurrentSite}
            hasAccessToken={hasAccessToken}
            spreadsheetId={resolveActiveTargetSheetId()}
            classBoardTabName={classBoardTabName}
            hasClassBoardTab={hasClassBoardTab}
            isSyncing={isSyncing}
            onInitializeClassBoardTab={handleInitializeClassBoardTab}
            onSaveItem={handleSaveClassBoardItem}
            onDeleteItem={handleDeleteClassBoardItem}
            onUploadFileToDrive={(file, folder) =>
              handleUploadResourceFile(file, folder)
            }
            onConnectGoogleDrive={handleSignIn}
            onOpenShareQr={(url, title) => {
              setCustomQrTarget({url, title});
              setSiteQrTargetMode('current');
              setSiteQrMode('modal');
            }}
            disableEscapeClose={
              siteQrMode === 'modal' || Boolean(confirmState?.isOpen)
            }
          />
        )}

        {/* Root Admin Approval Console for Teacher Personal Sites */}
        {isAdminSiteRequestsOpen && (
          <AdminSiteRequestsModal
            isOpen={true}
            onClose={() => setIsAdminSiteRequestsOpen(false)}
            onOpenSite={(slug) => {
              setIsAdminSiteRequestsOpen(false);
              navigateToSite(slug);
            }}
            user={user}
            isSchoolAuthorized={isSchoolAuthorized}
            isSigningIn={isSigningIn}
            mySiteRequest={mySiteRequest}
            mySite={mySite}
            onSubmitSiteRequest={submitTeacherSiteRequest}
            onSchoolSignIn={handleSchoolSignIn}
          />
        )}

        {/* Standalone Elementary Teaching Resources Platform Modal */}
        {isResourcesHubOpen && (
          <TeachingResourcesHubModal
            isOpen={true}
            onClose={() => {
              setCustomQrTarget(null);
              setPendingOpenResource(null);
              setPendingEditResource(null);
              setIsResourcesHubOpen(false);
              if (window.location.hash === '#resources') {
                history.replaceState(
                  null,
                  '',
                  window.location.pathname + window.location.search,
                );
              }
            }}
            resources={resources}
            posts={posts}
            checkPostLocked={checkPostLocked}
            hasRemoteResourcesTab={hasRemoteResourcesTab}
            spreadsheetId={resolveActiveTargetSheetId()}
            isSyncing={isSyncing}
            syncError={syncError}
            isTeacherAdmin={canManageCurrentSite}
            hasAccessToken={hasAccessToken}
            defaultAuthorName={
              activeTeacherSite?.ownerName || user?.displayName || '黃佩詩 老師'
            }
            onRefreshSync={handleRefreshSync}
            onRequestSheetsAuth={handleSignIn}
            onSyncSeedToSheet={handleSyncSeedResourcesToSheet}
            onSaveResource={handleSaveResource}
            onDeleteResource={handleDeleteResource}
            onUploadResourceFile={handleUploadResourceFile}
            onSyncResourcesToMyDrive={handleSyncResourcesToMyDriveAndSheet}
            onOpenPost={(targetPost) => setActivePost(targetPost)}
            onOpenEmbedStage={(url, title) => {
              if (url.includes('ximen-scratch.html')) {
                openXimenStage('map');
              } else if (url.includes('class-403.html')) {
                openClass403Stage('agenda');
              } else {
                setInteractiveStage({
                  isOpen: true,
                  url,
                  title,
                  initialTab: 'map',
                });
              }
            }}
            onOpenShareQr={(url, title) => {
              setCustomQrTarget({url, title});
              setSiteQrTargetMode('current');
              setSiteQrMode('modal');
            }}
            initialOpenResource={pendingOpenResource}
            onConsumeInitialResource={() => setPendingOpenResource(null)}
            initialEditResource={pendingEditResource}
            onConsumeInitialEditResource={() => setPendingEditResource(null)}
            onOpenAudioOrganizer={
              isTeacherAdmin
                ? () => openAudioOrganizer('resource')
                : undefined
            }
            onOpenDeckForResource={
              isTeacherAdmin
                ? (res) =>
                    setDeckModalState({
                      post: {
                        slug: `resource-${res.id}`,
                        title: res.title,
                        summary: res.summary,
                        content: res.content || res.summary || res.title,
                        category: res.resourceType,
                        academicYear: res.gradeBand,
                        publishedAt: res.publishedAt,
                        author: res.author,
                        isFeatured: Boolean(res.isPinned),
                        status: res.isPublic ? 'Published' : 'Draft',
                        coverImageUrl: res.coverImageUrl,
                        embedUrl: res.resourceUrl,
                      },
                      mode: 'workbench',
                    })
                : undefined
            }
            savedDecksBySlug={savedDecksBySlug}
            onOpenArticleStaticPresentation={handleOpenArticleStaticPresentation}
            customTopicTags={siteSettings.customTopicTags}
            onSaveCustomTopicTags={(nextTags) =>
              handleSaveSiteSettings({
                ...siteSettings,
                customTopicTags: nextTags,
              })
            }
            externalAudioDraft={externalAudioResourceDraft}
            disableEscapeClose={
              siteQrMode === 'modal' ||
              Boolean(activePost) ||
              interactiveStage.isOpen ||
              Boolean(confirmState?.isOpen) ||
              Boolean(deckModalState) ||
              (isTeacherAdmin && audioOrganizerState.isOpen)
            }
          />
        )}

        {/* Standalone Extensible Interactive Topics Hub Modal */}
        {!isPersonalSite && isInteractiveTopicsHubOpen && (
          <InteractiveTopicsHubModal
            isOpen={true}
            onClose={() => {
              setCustomQrTarget(null);
              setPendingOpenInteractiveTopic(null);
              setPendingEditInteractiveTopic(null);
              setIsInteractiveTopicsHubOpen(false);
              if (window.location.hash === '#interactive') {
                history.replaceState(
                  null,
                  '',
                  window.location.pathname + window.location.search,
                );
              }
            }}
            topics={interactiveTopics}
            checkTopicLocked={checkInteractiveTopicLocked}
            hasRemoteTopicsTab={hasRemoteInteractiveTopicsTab}
            spreadsheetId={resolveActiveTargetSheetId()}
            isSyncing={isSyncing}
            syncError={syncError}
            isTeacherAdmin={canManageCurrentSite}
            hasAccessToken={hasAccessToken}
            defaultAuthorName={
              activeTeacherSite?.ownerName || user?.displayName || '黃佩詩 老師'
            }
            onRefreshSync={handleRefreshSync}
            onRequestSheetsAuth={handleSignIn}
            onSyncSeedToSheet={handleSyncSeedInteractiveTopicsToSheet}
            onSaveTopic={handleSaveInteractiveTopic}
            onDeleteTopic={handleDeleteInteractiveTopic}
            onUploadTopicFile={handleUploadResourceFile}
            onOpenTopicStage={(topic, ximenTab) =>
              handleOpenInteractiveTopic(topic, ximenTab)
            }
            onOpenShareQr={(url, title) => {
              setCustomQrTarget({url, title});
              setSiteQrTargetMode('current');
              setSiteQrMode('modal');
            }}
            initialOpenTopic={pendingOpenInteractiveTopic}
            onConsumeInitialTopic={() => setPendingOpenInteractiveTopic(null)}
            initialEditTopic={pendingEditInteractiveTopic}
            onConsumeInitialEditTopic={() => setPendingEditInteractiveTopic(null)}
            customInteractiveTags={siteSettings.customInteractiveTags}
            onSaveCustomInteractiveTags={(nextTags) =>
              handleSaveSiteSettings({
                ...siteSettings,
                customInteractiveTags: nextTags,
              })
            }
            disableEscapeClose={
              siteQrMode === 'modal' ||
              interactiveStage.isOpen ||
              Boolean(confirmState?.isOpen)
            }
          />
        )}

        {/* Interactive Elementary Math Assessment Question Bank Modal */}
        {isAssessmentBankOpen && (
          <AssessmentBankModal
            isOpen={true}
            onClose={() => {
              setCustomQrTarget(null);
              setPendingAssessmentGrade(null);
              setPendingAssessmentQuestionId(null);
              setIsAssessmentBankOpen(false);
              if (window.location.hash === '#assessment') {
                history.replaceState(
                  null,
                  '',
                  window.location.pathname + window.location.search,
                );
              }
            }}
            questions={assessmentQuestions}
            activeTabName={assessmentTabName}
            availableTabs={sheetMeta?.tabs ?? []}
            hasRemoteAssessmentTab={hasRemoteAssessmentTab}
            spreadsheetId={resolveActiveTargetSheetId()}
            spreadsheetTitle={sheetMeta?.title}
            isSyncing={isSyncing}
            syncError={syncError}
            isTeacherAdmin={canManageCurrentSite}
            hasAccessToken={hasAccessToken}
            defaultAuthorName={
              activeTeacherSite?.ownerName || user?.displayName || '黃佩詩 老師'
            }
            onRefreshSync={handleRefreshSync}
            onSelectAssessmentTab={handleSelectAssessmentTab}
            onRequestSheetsAuth={handleSignIn}
            onSyncSeedToSheet={handleSyncSeedAssessmentsToSheet}
            onSaveQuestion={handleSaveAssessmentQuestion}
            onDeleteQuestion={handleDeleteAssessmentQuestion}
            onUploadDiagramFile={handleUploadResourceFile}
            onOpenShareQr={(url, title) => {
              setCustomQrTarget({url, title});
              setSiteQrTargetMode('current');
              setSiteQrMode('modal');
            }}
            initialGradeFilter={pendingAssessmentGrade}
            initialQuestionId={pendingAssessmentQuestionId}
            onConsumeInitialGrade={() => {
              setPendingAssessmentGrade(null);
              setPendingAssessmentQuestionId(null);
            }}
            disableEscapeClose={
              siteQrMode === 'modal' || Boolean(confirmState?.isOpen)
            }
          />
        )}

        {/* Standalone Domain Community Block Page (Locked to @hmes.tp.edu.tw Ximen Teachers) */}
        {!isPersonalSite && isDomainCommunityOpen && (
          <DomainCommunityModal
            isOpen={true}
            onClose={() => {
              setCustomQrTarget(null);
              setIsDomainCommunityOpen(false);
              if (window.location.hash === '#community') {
                history.replaceState(
                  null,
                  '',
                  window.location.pathname + window.location.search,
                );
              }
            }}
            siteTitle={siteSettings.siteTitle}
            channelLabel={personalChannelLabelOverrides?.journal || '領域社群'}
            spreadsheetId={resolveActiveTargetSheetId()}
            posts={posts}
            filteredPosts={filteredPosts}
            topicGroups={topicGroups}
            availableCategories={availableCategories}
            customCategories={siteSettings.customCategories}
            categoryCounts={categoryCounts}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            selectedYear={selectedYear}
            onSelectYear={setSelectedYear}
            availableYears={availableYears}
            yearCounts={yearCounts}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            onResetFilters={() => {
              setSearchQuery('');
              setSelectedYear('全部年度');
              setSelectedCategory('全部分類');
            }}
            includeDrafts={effectiveIncludeDrafts}
            onToggleIncludeDrafts={setIncludeDrafts}
            canShowDraftsToggle={canEditJournalPosts}
            isLocked={isDomainCommunityLocked}
            user={user}
            isSigningIn={isSigningIn}
            authError={galleryAuthError}
            onClearAuthError={() => setGalleryAuthError(null)}
            onRequestXimenSignIn={() => {
              void handleXimenSignIn();
            }}
            onOpenMeetingCheckin={
              canShowTeacherMeetingEntry
                ? () =>
                    setMeetingCheckinState({
                      isOpen: true,
                      audienceMode: 'teacher',
                    })
                : undefined
            }
            onSelectPost={(targetPost) => setActivePost(targetPost)}
            onOpenPostEbook={handleOpenPostEbook}
            savedDecksBySlug={savedDecksBySlug}
            onOpenArticleStaticPresentation={handleOpenArticleStaticPresentation}
            checkPostLocked={checkPostLocked}
            onOpenShareQr={(url, title) => {
              setCustomQrTarget({url, title});
              setSiteQrTargetMode('current');
              setSiteQrMode('modal');
            }}
            canEdit={canEditJournalPosts}
            hasAccessToken={hasAccessToken}
            defaultAuthorName={
              activeTeacherSite?.ownerName || user?.displayName || '黃佩詩 老師'
            }
            onUploadAttachmentFile={
              canEditJournalPosts ? handleUploadResourceFile : undefined
            }
            onQuickPublishPost={
              canEditJournalPosts ? handleQuickPublishCommunityPost : undefined
            }
            onOpenEditor={canEditJournalPosts ? openNewPostEditor : () => {}}
            disableEscapeClose={
              Boolean(viewingPostEbook) ||
              postEditorState.isOpen ||
              (canEditJournalPosts && audioOrganizerState.isOpen) ||
              siteQrMode === 'modal' ||
              Boolean(activePost) ||
              Boolean(deckModalState) ||
              meetingCheckinState.isOpen ||
              isDrawerOpen ||
              Boolean(confirmState?.isOpen)
            }
          />
        )}

        {/* Standalone Ebook / PDF Flipbook Reader for Journal & Domain Community Posts */}
        {viewingPostEbook && (
          <EbookViewerModal
            resource={journalPostToEbookResource(viewingPostEbook)}
            onClose={() => {
              setCustomQrTarget(null);
              setViewingPostEbook(null);
            }}
            onOpenShareQr={(url, title) => {
              setCustomQrTarget({url, title});
              setSiteQrTargetMode('current');
              setSiteQrMode('modal');
            }}
            hubShareUrl={
              typeof window !== 'undefined'
                ? `${window.location.origin}${window.location.pathname}${window.location.search}#post=${encodeURIComponent(viewingPostEbook.slug)}`
                : ''
            }
            onRequestSchoolSignIn={handleSignIn}
          />
        )}

        {isTeacherAdmin && isPresentationModeOpen && (
          <PresentationModeModal
            isOpen={true}
            posts={
              featuredSpotlightPosts.length > 0
                ? featuredSpotlightPosts
                : filteredPosts
            }
            spotlightItems={
              featuredSpotlightItems.length > 0
                ? featuredSpotlightItems
                : undefined
            }
            siteTitle={siteSettings.siteTitle}
            checkPostLocked={checkPostLocked}
            savedDecksBySlug={savedDecksBySlug}
            onOpenArticleDeck={(targetPost) => {
              setIsPresentationModeOpen(false);
              handleOpenArticleStaticPresentation(targetPost);
            }}
            onClose={() => setIsPresentationModeOpen(false)}
            onSelectPost={(targetPost) => {
              setIsPresentationModeOpen(false);
              setActivePost(targetPost);
            }}
            onSelectResource={(targetRes) => {
              setIsPresentationModeOpen(false);
              handleOpenResourcesHub(targetRes);
            }}
            onSelectAssessment={(targetQuestion) => {
              setIsPresentationModeOpen(false);
              handleOpenAssessmentBank(targetQuestion.grade, targetQuestion.id);
            }}
            onSelectClassBoard={(targetItem) => {
              setIsPresentationModeOpen(false);
              handleOpenClassBoard(targetItem.category);
            }}
            onSelectInteractiveTopic={(targetTopic) => {
              setIsPresentationModeOpen(false);
              handleOpenInteractiveTopic(targetTopic);
            }}
          />
        )}

        {isAiGuideOpen && (
          <AiGuideCompanionModal
            isOpen={true}
            onClose={() => setIsAiGuideOpen(false)}
            siteTitle={siteSettings.siteTitle}
            entries={aiGuideCatalog.entries}
            onNavigateTarget={handleNavigateFromAiGuide}
          />
        )}
      </Suspense>

      {/* Mandatory Explicit Confirmation Dialog for Mutating / Destructive Operations */}
      <ConfirmActionModal
        state={confirmState}
        onClose={() => setConfirmState(null)}
      />

      {/* Teacher Meeting Quick Scan / Enlarge QR Code Modal */}
      {viewingEnlargedQrMeeting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-enlarge-title"
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[var(--site-surface)] rounded-2xl shadow-xl border border-[var(--site-border)] max-w-sm w-full p-6 space-y-4 text-center animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--site-divider)]">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--site-primary-text)]">
                <QrCode className="w-4 h-4 shrink-0" />
                <span id="qr-enlarge-title">手機掃碼簽到 QR Code</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingEnlargedQrMeeting(null)}
                className="p-1 rounded-lg text-[var(--site-ink-muted)] hover:text-[var(--site-ink)] hover:bg-[var(--site-surface-hover)] transition-colors"
                aria-label="關閉"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <h3 className="font-editorial text-base sm:text-lg font-bold text-[var(--site-ink)] leading-snug">
                {viewingEnlargedQrMeeting.title}
              </h3>
              <p className="text-xs text-[var(--site-ink-muted)] font-mono-tabular">
                {viewingEnlargedQrMeeting.meetingDate}
                {viewingEnlargedQrMeeting.location
                  ? ` · ${viewingEnlargedQrMeeting.location}`
                  : ''}
              </p>
            </div>

            <div className="w-56 h-56 mx-auto bg-white border border-stone-200 rounded-2xl p-3 shadow-xs flex items-center justify-center">
              {meetingQrDataUrls[
                `${activeSiteSlug || 'root'}:${viewingEnlargedQrMeeting.id}`
              ] ? (
                <img
                  src={
                    meetingQrDataUrls[
                      `${activeSiteSlug || 'root'}:${viewingEnlargedQrMeeting.id}`
                    ]
                  }
                  alt={`${viewingEnlargedQrMeeting.title} 簽到 QR Code`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-xs text-stone-400">QR 碼產生中...</span>
              )}
            </div>

            <p className="text-xs text-[var(--site-ink-secondary)] leading-relaxed bg-[var(--site-surface-alt)] border border-[var(--site-border)] rounded-xl p-3 text-left">
              {getMeetingCheckinWindowState(
                viewingEnlargedQrMeeting,
                checkinClockMs,
              ).status === 'not-started'
                ? '此會議目前為預告狀態，尚未正式開放簽名。您可先用手機掃碼預先登入 Google 帳號，待開放時間即可直接親筆簽名。'
                : '以手機相機或 LINE 掃描此碼，登入 Google 帳號後即可立即手寫親筆簽名，完成會議簽到。'}
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  handleCopyTeacherLink(viewingEnlargedQrMeeting.id)
                }
                className="flex-1 py-2 px-3 text-xs font-semibold text-[var(--site-primary-text)] bg-[var(--site-primary-soft)] hover:bg-[var(--site-primary-soft-strong)] border border-[var(--site-primary-border)] rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                {copiedTeacherLinkMeetingId ===
                viewingEnlargedQrMeeting.id ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>已複製直達連結</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>複製簽到連結</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setViewingEnlargedQrMeeting(null)}
                className="py-2 px-4 text-xs font-medium text-[var(--site-ink-secondary)] bg-[var(--site-surface-alt)] border border-[var(--site-border)] rounded-xl hover:bg-[var(--site-surface-hover)] hover:text-[var(--site-ink)] transition-colors"
              >
                關閉
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Presenter / Audience Site QR Code Projection Modal */}
      {siteQrMode === 'modal' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="site-qr-modal-title"
          onClick={() => setSiteQrMode('closed')}
          className="fixed inset-0 z-[70] bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--site-surface)] rounded-2xl shadow-2xl border border-[var(--site-border)] max-w-md w-full p-5 sm:p-6 space-y-4 text-center"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-[var(--site-divider)]">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--site-primary-text)]">
                <QrCode className="w-4 h-4 shrink-0" />
                <span id="site-qr-modal-title">
                  {siteQrTargetMode === 'current' && activePost
                    ? '現場簡報 · 掃碼直達本文章'
                    : siteQrTargetMode === 'current' && (customQrTarget || interactiveStage.isOpen)
                      ? '現場簡報 · 掃碼直達目前頁面'
                      : '現場簡報 · 掃碼進入本網頁'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSiteQrMode('closed')}
                className="p-1 rounded-lg text-[var(--site-ink-muted)] hover:text-[var(--site-ink)] hover:bg-[var(--site-surface-hover)] transition-colors"
                aria-label="關閉 QR Code 視窗"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <h3 className="font-editorial text-lg font-bold text-[var(--site-ink)] leading-snug line-clamp-2">
                {siteQrTargetMode === 'current' && activePost
                  ? activePost.title
                  : siteQrTargetMode === 'current' && (customQrTarget?.title || interactiveStage.isOpen)
                    ? customQrTarget?.title || interactiveStage.title
                    : siteSettings.siteTitle}
              </h3>
              <p className="text-xs text-[var(--site-ink-muted)]">
                {siteQrTargetMode === 'current' && activePost
                  ? '請聽眾開啟手機相機或 LINE 掃描條碼，即可直接開啟本篇文章'
                  : siteQrTargetMode === 'current' && (customQrTarget || interactiveStage.isOpen)
                    ? '請聽眾開啟手機相機或 LINE 掃描條碼，即可直接進入此頁面'
                    : '請聽眾開啟手機相機或 LINE 掃描條碼，即可立即瀏覽本網站'}
              </p>
            </div>

            {siteShareUrls.hasDistinctCurrent && (
              <div className="inline-flex p-1 rounded-xl bg-[var(--site-surface-alt)] border border-[var(--site-border)] text-xs">
                <button
                  type="button"
                  onClick={() => setSiteQrTargetMode('home')}
                  className={`px-3 py-1 rounded-lg font-medium transition-colors ${
                    siteQrTargetMode === 'home'
                      ? 'bg-[var(--site-surface)] text-[var(--site-primary-text)] shadow-2xs'
                      : 'text-[var(--site-ink-secondary)] hover:text-[var(--site-ink)]'
                  }`}
                >
                  網站首頁
                </button>
                <button
                  type="button"
                  onClick={() => setSiteQrTargetMode('current')}
                  className={`px-3 py-1 rounded-lg font-medium transition-colors ${
                    siteQrTargetMode === 'current'
                      ? 'bg-[var(--site-surface)] text-[var(--site-primary-text)] shadow-2xs'
                      : 'text-[var(--site-ink-secondary)] hover:text-[var(--site-ink)]'
                  }`}
                >
                  {activePost ? '目前文章直達' : '目前頁面直達'}
                </button>
              </div>
            )}

            <div className="w-60 h-60 sm:w-64 sm:h-64 mx-auto bg-white border border-stone-200 rounded-2xl p-3 shadow-xs flex items-center justify-center">
              {siteQrDataUrl ? (
                <img
                  src={siteQrDataUrl}
                  alt={`${siteSettings.siteTitle} 網頁 QR Code`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-xs text-stone-400">QR 碼產生中...</span>
              )}
            </div>

            <div className="px-3 py-2 bg-[var(--site-surface-alt)] border border-[var(--site-border)] rounded-xl text-[11px] font-mono-tabular text-[var(--site-ink-secondary)] break-all select-all">
              {activeSiteShareUrl}
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => setSiteQrMode('pinned')}
                className="w-full py-2.5 px-4 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors shadow-xs"
              >
                <Pin className="w-3.5 h-3.5 shrink-0" />
                <span>釘選於畫面（可任意拖曳移動位置）</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySiteUrl}
                  className="flex-1 py-2 px-3 text-xs font-semibold text-[var(--site-primary-text)] bg-[var(--site-primary-soft)] hover:bg-[var(--site-primary-soft-strong)] border border-[var(--site-primary-border)] rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  {copiedSiteUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>已複製網址</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>複製網址</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSiteQr}
                  disabled={!siteQrDataUrl}
                  className="flex-1 py-2 px-3 text-xs font-semibold text-[var(--site-ink-secondary)] bg-[var(--site-surface-alt)] hover:bg-[var(--site-surface-hover)] hover:text-[var(--site-ink)] border border-[var(--site-border)] rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>下載 QR 圖檔</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pinned Floating QR Card (freely draggable anywhere within the viewport) */}
      {siteQrMode === 'pinned' && (
        <aside
          ref={pinnedQrAsideRef}
          aria-label="固定顯示網頁 QR Code，可按住拖曳移動位置"
          title="按住卡片可自由拖曳至畫面任意位置"
          onPointerDown={(e) => {
            if (
              e.button !== 0 &&
              e.pointerType === 'mouse'
            ) {
              return;
            }
            if ((e.target as HTMLElement).closest('[data-qr-action="true"]')) {
              return;
            }
            const el = pinnedQrAsideRef.current;
            if (!el) return;
            const rect = el.getBoundingClientRect();
            pinnedQrDragRef.current = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              originX: rect.left,
              originY: rect.top,
              width: rect.width,
              height: rect.height,
              moved: false,
            };
          }}
          style={
            pinnedQrPos
              ? {
                  left: `${pinnedQrPos.x}px`,
                  top: `${pinnedQrPos.y}px`,
                  right: 'auto',
                  bottom: 'auto',
                }
              : undefined
          }
          className={`fixed ${
            pinnedQrPos
              ? ''
              : interactiveStage.isOpen &&
                  interactiveStage.url.includes('class-403.html')
                ? 'bottom-4 left-4'
                : 'bottom-4 right-4'
          } z-[65] w-44 sm:w-48 bg-[var(--site-surface)] backdrop-blur-md border rounded-2xl p-3 space-y-2 print:hidden touch-none select-none transition-shadow ${
            isDraggingPinnedQr
              ? 'border-[var(--site-primary)] shadow-[0_18px_40px_rgba(15,23,42,0.28)] cursor-grabbing ring-2 ring-[var(--site-primary-border)]'
              : 'border-[var(--site-primary-border)] shadow-2xl cursor-grab'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-[var(--site-primary-text)] inline-flex items-center gap-1 truncate">
              <Move className="w-3 h-3 shrink-0 opacity-75" />
              <span className="truncate">
                {siteQrTargetMode === 'current' && activePost
                  ? '掃碼直達本文章'
                  : siteQrTargetMode === 'current' && (customQrTarget || interactiveStage.isOpen)
                    ? '掃碼進入此頁面'
                    : '掃碼進入本網頁'}
              </span>
            </span>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                data-qr-action="true"
                onClick={() => setSiteQrMode('modal')}
                className="p-1 rounded-md text-[var(--site-ink-muted)] hover:text-[var(--site-primary-text)] hover:bg-[var(--site-surface-hover)] transition-colors"
                title="放大 QR Code"
                aria-label="放大 QR Code"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                data-qr-action="true"
                onClick={() => setSiteQrMode('closed')}
                className="p-1 rounded-md text-[var(--site-ink-muted)] hover:text-[var(--site-ink)] hover:bg-[var(--site-surface-hover)] transition-colors"
                title="關閉浮動 QR Code"
                aria-label="關閉浮動 QR Code"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (suppressPinnedQrClickRef.current) return;
              setSiteQrMode('modal');
            }}
            className="w-36 h-36 sm:w-40 sm:h-40 mx-auto bg-white border border-stone-200 rounded-xl p-1.5 flex items-center justify-center hover:border-[var(--site-primary-border)] transition-colors cursor-grab active:cursor-grabbing"
            title="拖曳可移動位置 · 點擊放大顯示"
          >
            {siteQrDataUrl ? (
              <img
                src={siteQrDataUrl}
                alt="掃碼進入本網頁 QR Code"
                draggable={false}
                className="w-full h-full object-contain pointer-events-none"
              />
            ) : (
              <span className="text-[11px] text-stone-400">產生中...</span>
            )}
          </button>

          <p className="text-[10px] text-[var(--site-ink-muted)] text-center truncate px-1">
            {siteQrTargetMode === 'current' && activePost
              ? activePost.title
              : siteQrTargetMode === 'current' && (customQrTarget?.title || interactiveStage.isOpen)
                ? customQrTarget?.title || interactiveStage.title
                : siteSettings.siteTitle}
          </p>
        </aside>
      )}

      {/* Floating Bottom-Right AI Robot Companion Dock */}
      {!isAiGuideOpen &&
        siteQrMode !== 'pinned' &&
        !isDrawerOpen &&
        !isPresentationModeOpen &&
        !deckModalState &&
        !interactiveStage.isOpen &&
        !viewingPostEbook && (
          <button
            type="button"
            onClick={() => setIsAiGuideOpen(true)}
            title="開啟 AI 教學導覽夥伴：幫您快速尋找年級、單元、評量與 STEAM 教學內容"
            aria-label="開啟 AI 教學導覽夥伴"
            className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 sm:bottom-6 sm:right-6 z-[35] print:hidden h-11 sm:h-12 pl-3 pr-3.5 sm:pl-3.5 sm:pr-4 rounded-2xl bg-[var(--site-surface)] text-[var(--site-primary-text)] border-2 border-[var(--site-primary-border)] hover:border-[var(--site-primary)] hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] shadow-[0_10px_28px_-6px_rgba(15,23,42,0.22)] inline-flex items-center gap-2 transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97] whitespace-nowrap"
          >
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[var(--site-primary-soft)] text-[var(--site-primary-text)] inline-flex items-center justify-center shrink-0">
              <AiRobotAvatarIcon className="w-5 h-5" />
            </span>
            <span className="text-xs sm:text-sm font-bold tracking-tight">
              AI 夥伴
            </span>
          </button>
        )}

    </div>
  );
}

const TenantStandaloneParentCheckinRoute: React.FC<{
  siteSlug: string;
  initialMeetingId?: string;
  onBackToApp?: () => void;
}> = ({siteSlug, initialMeetingId, onBackToApp}) => {
  const [site, setSite] = useState<TeacherSiteConfig | null>(null);

  useEffect(() => {
    const unsub = subscribeTeacherSiteBySlug(siteSlug, (found) => {
      setSite(found);
    });
    return () => unsub();
  }, [siteSlug]);

  const scope = useMemo<MeetingTenantScope>(
    () => ({
      siteSlug,
      siteOwnerUid: site?.ownerUid ?? null,
    }),
    [siteSlug, site?.ownerUid],
  );

  return (
    <StandaloneParentCheckinPage
      initialMeetingId={initialMeetingId}
      meetingScope={scope}
      siteTitle={site?.siteTitle}
      onBackToApp={onBackToApp}
    />
  );
};

function readAppRouteState() {
  if (typeof window === 'undefined') {
    return {
      isStandaloneParent: false,
      isStandaloneTeacherProxy: false,
      meetingId: undefined as string | undefined,
      siteSlug: undefined as string | undefined,
      isPreviewFromApp: false,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const checkinParam = params.get('checkin');
  const meetingParam = params.get('meeting') || undefined;
  const siteParam = params.get('site')?.trim().toLowerCase() || undefined;
  const previewParam = params.get('preview') === '1';
  return {
    isStandaloneParent: checkinParam === 'parent',
    isStandaloneTeacherProxy: checkinParam === 'teacher-proxy',
    meetingId: meetingParam,
    siteSlug: siteParam,
    isPreviewFromApp: previewParam,
  };
}

export default function App() {
  const [routeState, setRouteState] = useState(() => readAppRouteState());

  useEffect(() => {
    const syncRoute = () => setRouteState(readAppRouteState());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('pesmath:routechange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('pesmath:routechange', syncRoute);
    };
  }, []);

  const handleBackFromStandalone = useCallback(() => {
    if (typeof window === 'undefined') return;
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('checkin');
    nextUrl.searchParams.delete('meeting');
    nextUrl.searchParams.delete('preview');
    window.history.pushState({}, '', nextUrl.toString());
    window.dispatchEvent(new Event('pesmath:routechange'));
  }, []);

  if (routeState.isStandaloneParent) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#FBF9F5] flex items-center justify-center p-6 text-sm text-stone-500">
            正在載入家長簽到專頁...
          </div>
        }
      >
        {routeState.siteSlug ? (
          <TenantStandaloneParentCheckinRoute
            siteSlug={routeState.siteSlug}
            initialMeetingId={routeState.meetingId}
            onBackToApp={
              routeState.isPreviewFromApp ? handleBackFromStandalone : undefined
            }
          />
        ) : (
          <StandaloneParentCheckinPage
            initialMeetingId={routeState.meetingId}
            onBackToApp={
              routeState.isPreviewFromApp ? handleBackFromStandalone : undefined
            }
          />
        )}
      </Suspense>
    );
  }

  if (routeState.isStandaloneTeacherProxy) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#FBF9F5] flex items-center justify-center p-6 text-sm text-stone-500">
            正在載入教師現場代簽專頁...
          </div>
        }
      >
        <StandaloneTeacherProxyPage
          initialMeetingId={routeState.meetingId}
          siteSlug={routeState.siteSlug}
          onBackToApp={
            routeState.isPreviewFromApp ? handleBackFromStandalone : undefined
          }
        />
      </Suspense>
    );
  }

  return <MainKnowledgeBaseApp />;
}
