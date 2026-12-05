import React, {useEffect, useState} from 'react';
import {User} from 'firebase/auth';
import {
  AlertTriangle,
  BookOpen,
  CalendarCheck,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Edit3,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderGit2,
  Globe,
  Loader2,
  Lock,
  LogOut,
  Palette,
  QrCode,
  RefreshCw,
  Image,
  RotateCcw,
  Rss,
  Save,
  Sheet,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BUNDLED_SITE_CONFIG,
  DEFAULT_SITE_PRIMARY_COLOR,
  deriveSiteThemeTokens,
  normalizeHexColor,
  saveSiteConfig,
  SITE_PRIMARY_COLOR_PRESETS,
} from '../config/siteConfig';
import {getAccessToken} from '../services/googleAuth';
import {isAssessmentTabName} from '../services/assessmentDb';
import {isClassBoardTabName} from '../services/classBoardDb';
import {
  DriveUploadResult,
  uploadImageToGoogleDrive,
} from '../services/driveUpload';
import {isEmbeddedReaderDocumentUrl} from '../utils/ebookToc';
import {isSignatureTabName} from '../services/signatureStorage';
import {DEFAULT_TEACHER_SITE_CHANNELS} from '../services/teacherSitesDb';
import {RichFormatEditor} from './RichFormatEditor';
import {
  ACADEMIC_YEAR_OPTIONS,
  CATEGORY_OPTIONS,
  XIMEN_SCRATCH_POST,
} from '../data/seedPosts';
import {
  extractGoogleDriveFileId,
  formatCategories,
  formatCategoryDisplay,
  getDriveThumbnailFallbackUrl,
  normalizeAcademicYear,
  normalizeDriveImageUrl,
  parseCategories,
} from '../utils/postFormatting';
import {
  fetchRssFeedPosts,
  parseRssOrAtomXml,
  RssImportResult,
} from '../services/rssImporter';
import {
  exportPostsAsCsv,
  exportPostsAsJson,
  extractSpreadsheetId,
} from '../services/sheetsDb';
import {
  DataSourceMode,
  JournalPost,
  PostStatus,
  SiteSettings,
  SpreadsheetMeta,
  TeacherSiteConfig,
  TeacherSiteEnabledChannels,
  TeacherSiteRequest,
} from '../types/journal';
import {GoogleSignInButton} from './GoogleSignInButton';
import {
  TeacherSiteApplyPanel,
  TeacherSiteRequestSubmitInput,
} from './TeacherSiteApplyPanel';

export type DrawerTab =
  | 'sheets'
  | 'editor'
  | 'rss'
  | 'settings'
  | 'teacher-site'
  | 'architecture';

interface SheetsCmsDrawerProps {
  isOpen: boolean;
  initialTab?: DrawerTab;
  editingPost?: JournalPost | null;
  onClose: () => void;
  // Auth
  user: User | null;
  hasAccessToken: boolean;
  isSigningIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  // Data Source
  dataSourceMode: DataSourceMode;
  sheetMeta: SpreadsheetMeta | null;
  publicSheetId: string;
  isSyncing: boolean;
  syncError: string | null;
  posts: JournalPost[];
  onCreateNewSheet: (withSeed?: boolean) => void;
  onConnectSheetApi: (spreadsheetIdOrUrl: string) => void;
  onConnectPublicSheet: (spreadsheetIdOrUrl: string, tabName?: string) => void;
  onSwitchSheetTab: (tabName: string) => void;
  onRefreshSync: () => void;
  onResetToSeed: () => void;
  // CRUD
  onSavePost: (post: JournalPost, isNew: boolean) => void;
  onDeletePost: (post: JournalPost) => void;
  onImportJsonPosts: (posts: JournalPost[]) => void;
  onBatchImportPosts: (posts: JournalPost[]) => void;
  // Site Settings
  siteSettings: SiteSettings;
  onSaveSiteSettings: (
    settings: SiteSettings,
  ) => Promise<{success: boolean; message: string}>;
  onSyncSettingsToSheet: (settings: SiteSettings) => void;
  onPublishDefaultSpreadsheet: (
    spreadsheetId: string,
    tabName: string,
  ) => Promise<{success: boolean; message: string}>;
  // Multi-tenant Personal Site mode & Teacher Site Application
  isPersonalSite?: boolean;
  activeSiteSlug?: string | null;
  teacherSiteConfig?: TeacherSiteConfig | null;
  onSaveTeacherSiteChannels?: (
    channels: TeacherSiteEnabledChannels,
  ) => Promise<void>;
  isSchoolAuthorized?: boolean;
  mySiteRequest?: TeacherSiteRequest | null;
  mySite?: TeacherSiteConfig | null;
  onSubmitSiteRequest?: (input: TeacherSiteRequestSubmitInput) => Promise<void>;
  onOpenMySite?: (siteSlug: string) => void;
  onSchoolSignIn?: () => void;
  isTeacherAdmin?: boolean;
  pendingSiteRequestsCount?: number;
  onOpenAdminSiteRequests?: () => void;
  // Unified Portal Actions inside Backend Drawer
  canManageCurrentSite?: boolean;
  canEditCurrentSiteSheets?: boolean;
  isMeetingsEnabled?: boolean;
  onOpenMeetingCheckin?: () => void;
  onOpenSiteQr?: () => void;
  onOpenSchoolAccess?: () => void;
  onUploadAttachmentFile?: (
    file: File,
    categoryFolder?: string,
  ) => Promise<DriveUploadResult>;
  onPreviewEbook?: (post: JournalPost) => void;
  disableEscapeClose?: boolean;
}

const EMPTY_FORM: JournalPost = {
  slug: '',
  title: '',
  summary: '',
  content: '',
  category: '領域會議',
  academicYear: '113 學年度',
  publishedAt: new Date().toISOString().slice(0, 10),
  author: 'PesMath 領域教師',
  isFeatured: false,
  status: 'Published',
  coverImageUrl: '',
  embedUrl: '',
  embedLabel: '',
};

const GITHUB_ACTIONS_YML = `name: Deploy PesMath Journal to GitHub Pages
on:
  push:
    branches: ["main", "master"]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "24"
      - run: npm install --legacy-peer-deps
      - run: npm run build
        env:
          VITE_DEFAULT_SHEET_ID: \${{ vars.VITE_DEFAULT_SHEET_ID }}
          VITE_DEFAULT_SHEET_TAB: \${{ vars.VITE_DEFAULT_SHEET_TAB }}
      - uses: actions/upload-pages-artifact@v3
        with:
          path: ./dist
  deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4`;

export const SheetsCmsDrawer: React.FC<SheetsCmsDrawerProps> = ({
  isOpen,
  initialTab = 'sheets',
  editingPost = null,
  onClose,
  user,
  hasAccessToken,
  isSigningIn,
  onSignIn,
  onSignOut,
  dataSourceMode,
  sheetMeta,
  publicSheetId,
  isSyncing,
  syncError,
  posts,
  onCreateNewSheet,
  onConnectSheetApi,
  onConnectPublicSheet,
  onSwitchSheetTab,
  onRefreshSync,
  onResetToSeed,
  onSavePost,
  onDeletePost,
  onImportJsonPosts,
  onBatchImportPosts,
  siteSettings,
  onSaveSiteSettings,
  onSyncSettingsToSheet,
  onPublishDefaultSpreadsheet,
  isPersonalSite = false,
  activeSiteSlug = null,
  teacherSiteConfig = null,
  onSaveTeacherSiteChannels,
  isSchoolAuthorized = false,
  mySiteRequest = null,
  mySite = null,
  onSubmitSiteRequest,
  onOpenMySite,
  onSchoolSignIn,
  isTeacherAdmin = false,
  pendingSiteRequestsCount = 0,
  onOpenAdminSiteRequests,
  canManageCurrentSite = false,
  canEditCurrentSiteSheets = true,
  isMeetingsEnabled = true,
  onOpenMeetingCheckin,
  onOpenSiteQr,
  onOpenSchoolAccess,
  onUploadAttachmentFile,
  onPreviewEbook,
  disableEscapeClose = false,
}) => {
  const canUseAdminCmsTabs = Boolean(
    canManageCurrentSite || canEditCurrentSiteSheets,
  );
  const [activeTab, setActiveTab] = useState<DrawerTab>(initialTab);
  const [sheetInput, setSheetInput] = useState('');
  const [publicTabInput, setPublicTabInput] = useState('');
  const [formState, setFormState] = useState<JournalPost>(EMPTY_FORM);
  const [isNewPost, setIsNewPost] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // RSS / Blogger import state
  const [rssUrl, setRssUrl] = useState('');
  const [rssXmlFallback, setRssXmlFallback] = useState('');
  const [showXmlFallback, setShowXmlFallback] = useState(false);
  const [isFetchingRss, setIsFetchingRss] = useState(false);
  const [rssError, setRssError] = useState<string | null>(null);
  const [rssResult, setRssResult] = useState<RssImportResult | null>(null);
  const [selectedSlugs, setSelectedSlugs] = useState<Set<string>>(new Set());
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  // site-config.json Git config state
  const [currentConfigId, setCurrentConfigId] = useState<string>(
    BUNDLED_SITE_CONFIG.spreadsheetId,
  );
  const [currentConfigTab, setCurrentConfigTab] = useState<string>(
    BUNDLED_SITE_CONFIG.tabName,
  );
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [saveStatusMsg, setSaveStatusMsg] = useState<string | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<SiteSettings>({
    ...siteSettings,
    sitePrimaryColor: normalizeHexColor(
      siteSettings.sitePrimaryColor,
      DEFAULT_SITE_PRIMARY_COLOR,
    ),
    lockedCategories: siteSettings.lockedCategories ?? [],
    lockedNavOptions: siteSettings.lockedNavOptions ?? ['meeting-checkin'],
  });
  const [colorHexInput, setColorHexInput] = useState<string>(() =>
    normalizeHexColor(
      siteSettings.sitePrimaryColor,
      DEFAULT_SITE_PRIMARY_COLOR,
    ),
  );
  const previewContainerRef = React.useRef<HTMLDivElement>(null);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsStatusMsg, setSettingsStatusMsg] = useState<string | null>(
    null,
  );

  const [channelsDraft, setChannelsDraft] = useState<TeacherSiteEnabledChannels>(
    () =>
      teacherSiteConfig?.enabledChannels ?? {...DEFAULT_TEACHER_SITE_CHANNELS},
  );

  useEffect(() => {
    if (teacherSiteConfig?.enabledChannels) {
      setChannelsDraft({...teacherSiteConfig.enabledChannels});
    }
  }, [teacherSiteConfig?.enabledChannels]);

  useEffect(() => {
    const normalizedColor = normalizeHexColor(
      siteSettings.sitePrimaryColor,
      DEFAULT_SITE_PRIMARY_COLOR,
    );
    setSettingsDraft({
      ...siteSettings,
      sitePrimaryColor: normalizedColor,
      lockedCategories: siteSettings.lockedCategories ?? [],
      lockedNavOptions: siteSettings.lockedNavOptions ?? ['meeting-checkin'],
    });
    setColorHexInput(normalizedColor);
  }, [siteSettings]);

  const draftPrimaryColor = normalizeHexColor(
    settingsDraft.sitePrimaryColor,
    DEFAULT_SITE_PRIMARY_COLOR,
  );

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const tokens = deriveSiteThemeTokens(draftPrimaryColor);
    el.style.setProperty('--preview-primary', tokens.primary);
    el.style.setProperty('--preview-primary-hover', tokens.hover);
    el.style.setProperty('--preview-primary-contrast', tokens.contrastText);
    el.style.setProperty('--preview-primary-soft', tokens.soft);
    el.style.setProperty('--preview-primary-border', tokens.border);
  }, [draftPrimaryColor]);

  // Cover image upload to Google Drive & URL normalization
  const coverFileInputRef = React.useRef<HTMLInputElement>(null);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [coverUploadMsg, setCoverUploadMsg] = useState<string | null>(null);
  const [coverImgFailed, setCoverImgFailed] = useState(false);
  const [triedThumbnailFallback, setTriedThumbnailFallback] = useState(false);
  const [autoConvertedDriveUrl, setAutoConvertedDriveUrl] = useState(false);

  // Attachment PDF / EPUB upload to Google Drive
  const attachmentFileInputRef = React.useRef<HTMLInputElement>(null);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [attachmentUploadMsg, setAttachmentUploadMsg] = useState<string | null>(
    null,
  );
  const [attachmentUploadError, setAttachmentUploadError] = useState<
    string | null
  >(null);
  const [isDraggingAttachment, setIsDraggingAttachment] = useState(false);

  const handleUploadAttachmentToDrive = async (file: File) => {
    if (!onUploadAttachmentFile) return;
    setIsUploadingAttachment(true);
    setAttachmentUploadError(null);
    setAttachmentUploadMsg(
      `正在上傳「${file.name}」（${(file.size / (1024 * 1024)).toFixed(1)} MB）至 Google Drive...`,
    );
    try {
      const folderLabel =
        parseCategories(formState.category)[0] || '領域社群';
      const res = await onUploadAttachmentFile(file, folderLabel);
      const cleanTitle = file.name.replace(/\.[^/.]+$/, '').trim();
      setFormState((prev) => ({
        ...prev,
        embedUrl: res.webViewLink,
        embedLabel: prev.embedLabel?.trim() ? prev.embedLabel : cleanTitle,
        title: prev.title.trim() ? prev.title : cleanTitle,
      }));
      setAttachmentUploadMsg(
        `已上傳「${res.name}」並自動連結，文章發布後即可直接以「閱讀電子書」擬真翻頁開啟！`,
      );
    } catch (err: any) {
      setAttachmentUploadError(
        err?.message || 'PDF / 電子書檔案上傳至 Google Drive 失敗。',
      );
      setAttachmentUploadMsg(null);
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleCoverUrlChange = (val: string) => {
    const trimmed = val.trim();
    const driveId = extractGoogleDriveFileId(trimmed);
    const normalized = normalizeDriveImageUrl(trimmed);

    setCoverImgFailed(false);
    setTriedThumbnailFallback(false);

    // If user pasted a drive link like drive.google.com/file/d/... or drive.google.com/open?id=
    if (
      driveId &&
      (trimmed.includes('drive.google.com/file/d/') ||
        trimmed.includes('drive.google.com/open?id=') ||
        trimmed.includes('drive.google.com/uc?'))
    ) {
      setAutoConvertedDriveUrl(true);
      setTimeout(() => setAutoConvertedDriveUrl(false), 5000);
      setFormState((prev) => ({...prev, coverImageUrl: normalized}));
    } else {
      setFormState((prev) => ({...prev, coverImageUrl: val}));
    }
  };

  const handleCoverUrlBlur = () => {
    if (formState.coverImageUrl) {
      const normalized = normalizeDriveImageUrl(formState.coverImageUrl);
      if (normalized !== formState.coverImageUrl) {
        setFormState((prev) => ({...prev, coverImageUrl: normalized}));
        setAutoConvertedDriveUrl(true);
        setTimeout(() => setAutoConvertedDriveUrl(false), 5000);
      }
    }
  };

  const handleUploadCoverToDrive = async (file: File) => {
    const token = getAccessToken();
    if (!token) {
      alert('請先於連線分頁登入 Google 帳號，才能上傳至 Google Drive。');
      return;
    }
    setIsUploadingCover(true);
    setCoverUploadMsg('正在上傳至 Google Drive 並設定公開檢視...');
    try {
      const res = await uploadImageToGoogleDrive(file, token);
      setFormState((prev) => ({...prev, coverImageUrl: res.directImageUrl}));
      setCoverImgFailed(false);
      setTriedThumbnailFallback(false);
      setCoverUploadMsg('封面圖已成功上傳並套用！');
      setTimeout(() => setCoverUploadMsg(null), 4000);
    } catch (err: any) {
      alert(err?.message || '封面圖上傳至 Google Drive 失敗。');
      setCoverUploadMsg(null);
    } finally {
      setIsUploadingCover(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      if (
        !canUseAdminCmsTabs &&
        initialTab !== 'sheets' &&
        initialTab !== 'teacher-site'
      ) {
        setActiveTab(!isPersonalSite ? 'teacher-site' : 'sheets');
      } else {
        setActiveTab(initialTab);
      }
    }
  }, [isOpen, initialTab, canUseAdminCmsTabs, isPersonalSite]);

  useEffect(() => {
    if (editingPost) {
      const normalizedCover = editingPost.coverImageUrl
        ? normalizeDriveImageUrl(editingPost.coverImageUrl)
        : '';
      setFormState({
        ...EMPTY_FORM,
        ...editingPost,
        coverImageUrl: normalizedCover,
      });
      setCoverImgFailed(false);
      setTriedThumbnailFallback(false);
      setAttachmentUploadMsg(null);
      setAttachmentUploadError(null);
      setIsNewPost(false);
      setActiveTab('editor');
    }
  }, [editingPost]);

  useEffect(() => {
    const activeId = sheetMeta?.spreadsheetId || publicSheetId;
    if (activeId && !sheetInput) {
      setSheetInput(activeId);
    }
  }, [sheetMeta, publicSheetId]);

  useEffect(() => {
    if (!isOpen || disableEscapeClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, disableEscapeClose, onClose]);

  const availableEditorCategories = React.useMemo(() => {
    const set = new Set<string>(CATEGORY_OPTIONS);
    posts.forEach((p) => {
      parseCategories(p.category).forEach((cat) => set.add(cat));
    });
    return Array.from(set);
  }, [posts]);

  const selectedEditorCategories = React.useMemo(
    () => parseCategories(formState.category),
    [formState.category],
  );

  if (!isOpen) return null;

  const activeSpreadsheetId = sheetMeta?.spreadsheetId || publicSheetId;

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard failures silently
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], {type: mime});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) {
          throw new Error('JSON 檔案必須是文章物件陣列。');
        }
        onImportJsonPosts(parsed as JournalPost[]);
      } catch (err: any) {
        setImportError(err?.message || '無法解析匯入的 JSON 檔案。');
      }
    };
    reader.readAsText(file);
  };

  const handleSaveToSiteConfig = async () => {
    const targetId =
      activeSpreadsheetId || extractSpreadsheetId(sheetInput);
    if (!targetId) return;
    const targetTab =
      sheetMeta?.activeTab || publicTabInput.trim() || currentConfigTab || 'Posts';

    setIsSavingConfig(true);
    setSaveStatusMsg(null);
    const result = await onPublishDefaultSpreadsheet(targetId, targetTab);
    setIsSavingConfig(false);
    if (result.success) {
      setCurrentConfigId(targetId);
      setCurrentConfigTab(targetTab);
      setSaveStatusMsg(result.message);
      setTimeout(() => setSaveStatusMsg(null), 6000);
    } else {
      setSaveStatusMsg(result.message);
    }
  };

  const handleApplySiteSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSavingSettings(true);
    setSettingsStatusMsg(null);
    try {
      if (isPersonalSite && onSaveTeacherSiteChannels) {
        await onSaveTeacherSiteChannels(channelsDraft);
      }
      const res = await onSaveSiteSettings(settingsDraft);
      if (res.success) {
        setSettingsStatusMsg(res.message);
        setTimeout(() => setSettingsStatusMsg(null), 6000);
      }
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleDownloadSiteConfig = () => {
    const targetId =
      activeSpreadsheetId || extractSpreadsheetId(sheetInput) || currentConfigId;
    const targetTab =
      sheetMeta?.activeTab || publicTabInput.trim() || currentConfigTab || 'Posts';
    const jsonStr =
      JSON.stringify(
        {
          spreadsheetId: targetId,
          tabName: targetTab,
          siteTitle: settingsDraft.siteTitle,
          siteSubtitle: settingsDraft.siteSubtitle,
          heroHeading: settingsDraft.heroHeading,
          heroDescription: settingsDraft.heroDescription,
          sitePrimaryColor: normalizeHexColor(
            settingsDraft.sitePrimaryColor,
            DEFAULT_SITE_PRIMARY_COLOR,
          ),
          autoDynamicTitle: settingsDraft.autoDynamicTitle,
          autoTitleFromSheet: settingsDraft.autoTitleFromSheet,
        },
        null,
        2,
      ) + '\n';
    downloadFile(jsonStr, 'site-config.json', 'application/json');
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    let safeSlug =
      formState.slug.trim() ||
      `post-${Date.now().toString(36)}`;
    if (isNewPost && existingSlugSet.has(safeSlug)) {
      let suffix = Date.now().toString(36).slice(-4);
      while (existingSlugSet.has(`${safeSlug}-${suffix}`)) {
        suffix = `${suffix}${Math.floor(Math.random() * 10)}`;
      }
      safeSlug = `${safeSlug}-${suffix}`;
    }
    onSavePost(
      {
        ...formState,
        slug: safeSlug,
        title: formState.title.trim(),
        status:
          formState.isFeatured && formState.status === 'Restricted'
            ? 'Published'
            : formState.status,
        academicYear:
          normalizeAcademicYear(formState.academicYear) ||
          formState.academicYear.trim(),
      },
      isNewPost,
    );
  };

  const shareableGitHubPagesUrl =
    isPersonalSite && activeSiteSlug
      ? `${window.location.origin}${window.location.pathname}?site=${encodeURIComponent(
          activeSiteSlug,
        )}`
      : activeSpreadsheetId
        ? `${window.location.origin}${window.location.pathname}?sheet=${encodeURIComponent(
            activeSpreadsheetId,
          )}`
        : '';

  const existingSlugSet = new Set(posts.map((p) => p.slug));
  const existingTitleSet = new Set(posts.map((p) => p.title.trim()));

  const isDuplicatePost = (p: JournalPost) =>
    existingSlugSet.has(p.slug) || existingTitleSet.has(p.title.trim());

  const applyRssResult = (res: RssImportResult) => {
    setRssResult(res);
    const initialSelected = new Set<string>();
    res.posts.forEach((p) => {
      if (!skipDuplicates || !isDuplicatePost(p)) {
        initialSelected.add(p.slug);
      }
    });
    setSelectedSlugs(initialSelected);
  };

  const handleFetchRss = async () => {
    setIsFetchingRss(true);
    setRssError(null);
    try {
      const res = await fetchRssFeedPosts(rssUrl);
      applyRssResult(res);
    } catch (err: any) {
      setRssError(err?.message || '讀取 RSS Feed 失敗。');
    } finally {
      setIsFetchingRss(false);
    }
  };

  const handleParseXmlFallback = () => {
    setRssError(null);
    try {
      const res = parseRssOrAtomXml(rssXmlFallback);
      applyRssResult(res);
    } catch (err: any) {
      setRssError(err?.message || '解析 XML 內容失敗。');
    }
  };

  const toggleSelectSlug = (slug: string) => {
    setSelectedSlugs((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  };

  const rssPostsToImport = rssResult
    ? rssResult.posts.filter(
        (p) =>
          selectedSlugs.has(p.slug) && (!skipDuplicates || !isDuplicatePost(p)),
      )
    : [];

  const toggleEditorCategory = (cat: string) => {
    const current = parseCategories(formState.category);
    const exists = current.includes(cat);
    const next = exists
      ? current.filter((c) => c !== cat)
      : [...current, cat];
    setFormState((prev) => ({
      ...prev,
      category: formatCategories(next),
    }));
  };

  return (
    <div
      className="fixed inset-0 z-40 overflow-hidden bg-stone-950/50 backdrop-blur-xs flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cms-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl min-w-0 bg-[#FBF9F5] border-l border-stone-200 h-full flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-4 sm:px-6 py-4 bg-white border-b border-stone-200 flex items-center justify-between gap-3 sm:gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="cms-drawer-title"
              className="font-editorial text-lg sm:text-xl font-semibold text-stone-950"
            >
              {canUseAdminCmsTabs ? '管理後台與工具中心' : '個人網站與功能後台'}
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              {canUseAdminCmsTabs
                ? '整合內容編修、Google Sheets 試算表、會議／QR 管理與網站審核'
                : '集中管理個人教學網站申請、會議簽到與分享 QR Code'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors"
            aria-label="關閉管理面板"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Consolidated Quick Actions Toolbar (replaces header clutter) */}
        <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-stone-200 flex flex-wrap items-center gap-2 shrink-0">
          {canManageCurrentSite && !hasAccessToken && (
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Sheet className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isSigningIn
                  ? '授權中...'
                  : isPersonalSite
                    ? '授權試算表讀寫'
                    : '授權後台試算表'}
              </span>
            </button>
          )}

          {isMeetingsEnabled && onOpenMeetingCheckin && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMeetingCheckin();
              }}
              className="px-3 py-1.5 text-xs font-medium text-[var(--site-primary)] bg-[var(--site-primary-soft)] border border-[var(--site-primary-border)] hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{canManageCurrentSite ? '會議／QR 管理' : '會議簽到紀錄'}</span>
            </button>
          )}

          {!isPersonalSite && isTeacherAdmin && onOpenAdminSiteRequests && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAdminSiteRequests();
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                pendingSiteRequestsCount > 0
                  ? 'text-amber-950 bg-amber-50 border-amber-300 hover:bg-amber-100'
                  : 'text-stone-700 bg-white border-stone-300 hover:bg-stone-50'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span>網站審核</span>
              {pendingSiteRequestsCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white font-mono-tabular text-[10px] font-bold">
                  {pendingSiteRequestsCount}
                </span>
              )}
            </button>
          )}

          {onOpenSiteQr && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSiteQr();
              }}
              className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 hover:text-[var(--site-primary)] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5 shrink-0" />
              <span>網頁 QR</span>
            </button>
          )}

          {!isPersonalSite && mySite && onOpenMySite && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMySite(mySite.siteSlug);
              }}
              className="px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>前往我的網站</span>
            </button>
          )}

          {onOpenSchoolAccess && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSchoolAccess();
              }}
              className="px-3 py-1.5 text-xs font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>帳號與權限</span>
            </button>
          )}
        </div>

        {/* Segmented Tab Bar */}
        <div className="px-4 sm:px-6 py-3 bg-[#F7F4EE] border-b border-stone-200 flex items-center gap-2 overflow-x-auto shrink-0">
          {canUseAdminCmsTabs && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('sheets')}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'sheets'
                    ? 'bg-white text-stone-950 border border-stone-200 shadow-xs'
                    : 'text-stone-600 hover:text-stone-950'
                }`}
              >
                <Sheet className="w-3.5 h-3.5" />
                <span>Google Sheets 連線</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('editor')}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'editor'
                    ? 'bg-white text-stone-950 border border-stone-200 shadow-xs'
                    : 'text-stone-600 hover:text-stone-950'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>文章管理 ({posts.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('rss')}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'rss'
                    ? 'bg-white text-stone-950 border border-stone-200 shadow-xs'
                    : 'text-stone-600 hover:text-stone-950'
                }`}
              >
                <Rss className="w-3.5 h-3.5" />
                <span>RSS / Blogger 匯入</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'settings'
                    ? 'bg-white text-stone-950 border border-stone-200 shadow-xs'
                    : 'text-stone-600 hover:text-stone-950'
                }`}
              >
                <Type className="w-3.5 h-3.5" />
                <span>網站標題設定</span>
              </button>
            </>
          )}

          {!isPersonalSite && (
            <button
              type="button"
              onClick={() => setActiveTab('teacher-site')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'teacher-site'
                  ? 'bg-white text-stone-950 border border-stone-200 shadow-xs'
                  : 'text-stone-600 hover:text-stone-950'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-[var(--site-primary)]" />
              <span>
                {mySite
                  ? '我的個人網站 · 已開通'
                  : mySiteRequest?.status === 'pending'
                    ? '我要申請網站 · 審核中'
                    : mySiteRequest?.status === 'rejected'
                      ? '重新申請個人網站'
                      : '我要申請網站'}
              </span>
            </button>
          )}

          {!canUseAdminCmsTabs && (
            <button
              type="button"
              onClick={() => setActiveTab('sheets')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'sheets'
                  ? 'bg-white text-stone-950 border border-stone-200 shadow-xs'
                  : 'text-stone-600 hover:text-stone-950'
              }`}
            >
              <Sheet className="w-3.5 h-3.5" />
              <span>Google Sheets 授權與建立</span>
            </button>
          )}

          {!isPersonalSite && canUseAdminCmsTabs && (
            <button
              type="button"
              onClick={() => setActiveTab('architecture')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'architecture'
                  ? 'bg-white text-stone-950 border border-stone-200 shadow-xs'
                  : 'text-stone-600 hover:text-stone-950'
              }`}
            >
              <FolderGit2 className="w-3.5 h-3.5" />
              <span>GitHub Pages 與資料庫方案</span>
            </button>
          )}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-6">

          {syncError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 leading-relaxed">
              <strong className="font-semibold block mb-1">連線或存取錯誤</strong>
              {syncError}
            </div>
          )}

          {activeTab === 'sheets' && (
            <div className="space-y-6">
              {/* Google Account Authentication Section */}
              <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-editorial text-base font-semibold text-stone-900">
                      01. Google 帳號授權（啟用即時新增與編輯）
                    </h3>
                    <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                      登入後可直接從瀏覽器建立專屬 Google Sheet、讀取私人試算表，並即時新增、修改或刪除期刊文章。
                    </p>
                  </div>
                  {user && hasAccessToken ? (
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-semibold text-stone-900">
                          {user.displayName || '已授權使用者'}
                        </div>
                        <div className="text-[11px] text-stone-500">
                          {user.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onSignOut}
                        className="px-3 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>登出</span>
                      </button>
                    </div>
                  ) : (
                    <div className="shrink-0">
                      <GoogleSignInButton
                        onClick={onSignIn}
                        disabled={isSigningIn}
                        label={isSigningIn ? '登入授權中...' : 'Sign in with Google'}
                      />
                    </div>
                  )}
                </div>

                {user && hasAccessToken && (
                  <div className="pt-4 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-stone-600">
                      沒有現成的試算表？可一鍵在您的 Google 雲端硬碟建立標準格式資料庫（可選空白從零開始，或預先寫入示範文章）。
                    </div>
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => onCreateNewSheet(false)}
                        disabled={isSyncing}
                        className="w-full sm:w-auto max-w-full px-3.5 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-400 inline-flex items-center justify-center gap-1.5 transition-colors text-center leading-snug"
                      >
                        <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                        <span>建立空白試算表（從零開始）</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onCreateNewSheet(true)}
                        disabled={isSyncing}
                        className="w-full sm:w-auto max-w-full px-3.5 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 transition-colors text-center leading-snug"
                      >
                        <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                        <span>建立含示範文章試算表</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Connect Existing Sheet (API or Public GViz) */}
              <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <div>
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    02. 連結現有 Google Sheet（支援 API 讀寫與公開唯讀）
                  </h3>
                  <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                    貼上試算表網址或 Spreadsheet ID。若設定為「知道連結的任何人均可檢視」，GitHub Pages 訪客無需登入即可即時載入最新文章。
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="sheet-id-input"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      Google Sheet 網址或 ID
                    </label>
                    <input
                      id="sheet-id-input"
                      type="text"
                      value={sheetInput}
                      onChange={(e) => setSheetInput(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/... 或試算表 ID"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="public-tab-input"
                        className="block text-xs font-medium text-stone-700 mb-1"
                      >
                        工作表分頁名稱（公開唯讀選填，留空讀第一分頁）
                      </label>
                      <input
                        id="public-tab-input"
                        type="text"
                        value={publicTabInput}
                        onChange={(e) => setPublicTabInput(e.target.value)}
                        placeholder="例如：Posts"
                        className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    </div>
                    <div className="flex items-end gap-2">
                      {hasAccessToken && (
                        <button
                          type="button"
                          onClick={() =>
                            onConnectSheetApi(extractSpreadsheetId(sheetInput))
                          }
                          disabled={!sheetInput.trim() || isSyncing}
                          className="flex-1 px-3.5 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-300 transition-colors whitespace-nowrap shrink-0"
                        >
                          API 讀寫連線
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onConnectPublicSheet(
                            extractSpreadsheetId(sheetInput),
                            publicTabInput.trim() || undefined,
                          )
                        }
                        disabled={!sheetInput.trim() || isSyncing}
                        className="flex-1 px-3.5 py-2 text-xs font-medium text-stone-800 bg-[#F7F4EE] border border-stone-300 rounded-lg hover:bg-stone-200/70 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        公開唯讀連線
                      </button>
                    </div>
                  </div>
                </div>

                {/* Active Connection Status & Dynamic Tab Switcher */}
                <div className="pt-4 border-t border-stone-100 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-stone-600">
                      目前資料來源：
                      <strong className="text-stone-950 ml-1">
                        {dataSourceMode === 'sheets-api'
                          ? `Google Sheets API (${sheetMeta?.title || activeSpreadsheetId})`
                          : dataSourceMode === 'sheets-public'
                          ? `公開 Google Sheet (${activeSpreadsheetId})`
                          : dataSourceMode === 'local-json'
                          ? '本機匯入 JSON 資料集'
                          : '內建 PesMath 示範資料庫'}
                      </strong>
                    </div>
                    <div className="flex items-center gap-2">
                      {(dataSourceMode === 'sheets-api' ||
                        dataSourceMode === 'sheets-public') && (
                        <button
                          type="button"
                          onClick={onRefreshSync}
                          disabled={isSyncing}
                          className="px-2.5 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-md hover:bg-stone-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              isSyncing ? 'animate-spin' : ''
                            }`}
                          />
                          <span>重新同步</span>
                        </button>
                      )}
                      {dataSourceMode !== 'seed' && (
                        <button
                          type="button"
                          onClick={onResetToSeed}
                          className="px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:text-stone-900 underline underline-offset-2 whitespace-nowrap shrink-0"
                        >
                          切回示範資料
                        </button>
                      )}
                    </div>
                  </div>

                  {sheetMeta && sheetMeta.tabs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-stone-500">文章分頁：</span>
                      {sheetMeta.tabs
                        .filter(
                          (tab) =>
                            tab.title.toLowerCase() !== 'settings' &&
                            tab.title.toLowerCase() !== 'resources' &&
                            !isClassBoardTabName(tab.title) &&
                            !isAssessmentTabName(tab.title) &&
                            !isSignatureTabName(tab.title),
                        )
                        .map((tab) => (
                          <button
                            key={tab.sheetId}
                            type="button"
                            onClick={() => onSwitchSheetTab(tab.title)}
                            className={`px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                              sheetMeta.activeTab === tab.title
                                ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                : 'bg-white text-stone-700 border-stone-200 hover:border-stone-300'
                            }`}
                          >
                            {tab.title}
                          </button>
                        ))}
                      {sheetMeta.tabs.some(
                        (t) =>
                          t.title.toLowerCase() === 'resources' ||
                          t.title.toLowerCase() === 'settings' ||
                          isClassBoardTabName(t.title) ||
                          isAssessmentTabName(t.title) ||
                          isSignatureTabName(t.title),
                      ) && (
                        <span className="text-[11px] text-stone-400">
                          （含自動同步分頁：
                          {sheetMeta.tabs
                            .filter(
                              (t) =>
                                t.title.toLowerCase() === 'resources' ||
                                t.title.toLowerCase() === 'settings' ||
                                isClassBoardTabName(t.title) ||
                                isAssessmentTabName(t.title) ||
                                isSignatureTabName(t.title),
                            )
                            .map((t) => t.title)
                            .join(' · ')}
                          ）
                        </span>
                      )}
                      <a
                        href={`https://docs.google.com/spreadsheets/d/${sheetMeta.spreadsheetId}/edit`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-auto inline-flex items-center gap-1 text-[#1E3A8A] hover:underline"
                      >
                        <span>開啟 Google Sheet</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}

                  {shareableGitHubPagesUrl && (
                    <div className="p-3 bg-[#F7F4EE] border border-stone-200 rounded-lg flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-stone-500">
                          {isPersonalSite
                            ? '個人網站分享網址（學生／家長開啟即自動載入您的試算表）'
                            : 'GitHub Pages 公開讀取網址參數（訪客開啟即自動載入此試算表）'}
                        </div>
                        <div className="text-xs font-mono-tabular text-stone-800 truncate mt-0.5">
                          {shareableGitHubPagesUrl}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(shareableGitHubPagesUrl, 'share')}
                        className="px-3 py-1.5 text-xs font-medium text-stone-800 bg-white border border-stone-300 rounded-md hover:bg-stone-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        {copiedId === 'share' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            <span>已複製</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>複製網址</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Section 03: Save as Site Default Config (Root admin only; hidden on personal sites) */}
              {!isPersonalSite && (
                <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                  <div>
                    <h3 className="font-editorial text-base font-semibold text-stone-900 flex items-center gap-2">
                      <FolderGit2 className="w-4 h-4 text-[#1E3A8A]" />
                      <span>03. 全站預設資料庫設定（Git 部署一氣呵成）</span>
                    </h3>
                    <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                      設定直接儲存在專案最外層的 <code className="font-mono-tabular bg-[#F7F4EE] px-1.5 py-0.5 rounded text-stone-900 font-semibold">site-config.json</code>，納入 Git 倉庫版本控制。在 AI Studio 一鍵更新後，直接 Push 部署至 GitHub Pages 即會自動載入此試算表，無需至 GitHub 手動設定 Variables！
                    </p>
                  </div>

                  <div className="p-4 bg-[#F7F4EE] border border-stone-200 rounded-lg space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="min-w-0">
                        <span className="text-stone-500 block mb-0.5">目前專案預設試算表 ID：</span>
                        <code className="font-mono-tabular font-semibold text-stone-900 bg-white px-2 py-1 rounded border border-stone-200 block truncate">
                          {currentConfigId || '尚未設定'}
                        </code>
                      </div>
                      <div className="min-w-0">
                        <span className="text-stone-500 block mb-0.5">預設工作表分頁：</span>
                        <code className="font-mono-tabular font-semibold text-stone-900 bg-white px-2 py-1 rounded border border-stone-200 block truncate">
                          {currentConfigTab || 'Posts'}
                        </code>
                      </div>
                    </div>

                    {saveStatusMsg && (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>{saveStatusMsg}</span>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleSaveToSiteConfig}
                        disabled={isSavingConfig || (!activeSpreadsheetId && !sheetInput.trim())}
                        className="w-full sm:w-auto max-w-full px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-300 transition-colors inline-flex items-center justify-center gap-1.5 text-center leading-snug shadow-xs"
                      >
                        <Save className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isSavingConfig
                            ? '正在同步兩端預設設定...'
                            : '設為兩端即時同步預設（雲端資料庫 + site-config.json）'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadSiteConfig}
                        className="w-full sm:w-auto max-w-full px-3 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center justify-center gap-1.5 text-center leading-snug"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>下載 site-config.json 備份</span>
                      </button>
                    </div>
                  </div>
                </section>
              )}
            </div>
          )}

          {activeTab === 'editor' && (
            <div className="space-y-6">
              {dataSourceMode !== 'sheets-api' && (
                <div className="p-4 bg-[#F7F4EE] border border-stone-200 rounded-xl text-xs text-stone-700 leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    目前尚未以 Google Sheets API 讀寫模式連線，文章編輯結果將僅更新於目前瀏覽器工作階段（可匯出 JSON 備份）。
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('sheets')}
                    className="px-3 py-1.5 text-xs font-medium text-[#1E3A8A] bg-white border border-[#1E3A8A]/30 rounded-lg hover:bg-[#1E3A8A]/5 whitespace-nowrap shrink-0"
                  >
                    前往連線 Google Sheets
                  </button>
                </div>
              )}

              {/* Article Form */}
              <form
                onSubmit={handleSubmitForm}
                className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4 min-w-0 max-w-full overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3 min-w-0">
                  <h3 className="font-editorial text-base font-semibold text-stone-900 min-w-0 break-words">
                    {isNewPost ? '發布新期刊文章' : `編輯文章：${formState.title}`}
                  </h3>
                  <div className="flex items-center gap-3">
                    {isNewPost && (
                      <button
                        type="button"
                        onClick={() => {
                          const baseSlug = XIMEN_SCRATCH_POST.slug;
                          const uniqueSlug = existingSlugSet.has(baseSlug)
                            ? `${baseSlug}-${Date.now().toString(36).slice(-4)}`
                            : baseSlug;
                          setFormState({
                            ...EMPTY_FORM,
                            ...XIMEN_SCRATCH_POST,
                            slug: uniqueSlug,
                          });
                        }}
                        className="max-w-full px-2.5 py-1 text-xs font-medium text-[#1E3A8A] bg-[#F7F4EE] border border-stone-200 rounded-md hover:border-[#1E3A8A]/40 transition-colors text-center leading-snug"
                      >
                        帶入「百年西門 Scratch」專題範本
                      </button>
                    )}
                    {!isNewPost && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormState(EMPTY_FORM);
                          setIsNewPost(true);
                        }}
                        className="text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
                      >
                        + 切換為新增文章
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                  <div className="sm:col-span-2 min-w-0">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      文章標題 *
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.title}
                      onChange={(e) =>
                        setFormState({...formState, title: e.target.value})
                      }
                      placeholder="例如：1130320 領域共備會議紀錄與教案分享"
                      className="w-full min-w-0 max-w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Slug 代碼（留空自動產生）
                    </label>
                    <input
                      type="text"
                      value={formState.slug}
                      onChange={(e) =>
                        setFormState({...formState, slug: e.target.value})
                      }
                      placeholder="1130320-meeting"
                      className="w-full min-w-0 max-w-full px-3.5 py-2 text-sm font-mono-tabular border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  <div className="min-w-0 max-w-full overflow-hidden">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      發布日期
                    </label>
                    <input
                      type="date"
                      value={formState.publishedAt}
                      onChange={(e) =>
                        setFormState({...formState, publishedAt: e.target.value})
                      }
                      className="w-full min-w-0 max-w-full block px-3.5 py-2 text-sm font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      學年度
                    </label>
                    <input
                      type="text"
                      list="academic-year-list"
                      value={formState.academicYear}
                      onChange={(e) =>
                        setFormState({...formState, academicYear: e.target.value})
                      }
                      className="w-full min-w-0 max-w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                    <datalist id="academic-year-list">
                      {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                        <option key={yr} value={yr} />
                      ))}
                    </datalist>
                  </div>

                  <div className="sm:col-span-2 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-medium text-stone-700">
                        期刊分類（可複選多個分類，或以逗號「,」分隔自訂）
                      </label>
                      {selectedEditorCategories.length > 0 && (
                        <span className="text-[11px] font-mono-tabular text-[#1E3A8A]">
                          已選 {selectedEditorCategories.length} 個分類
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {availableEditorCategories.map((cat) => {
                        const isSelected = selectedEditorCategories.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => toggleEditorCategory(cat)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                : 'bg-[#F7F4EE] text-stone-700 border-stone-200 hover:border-stone-300'
                            }`}
                          >
                            {isSelected ? `✓ ${cat}` : `+ ${cat}`}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={formState.category}
                      onChange={(e) =>
                        setFormState({...formState, category: e.target.value})
                      }
                      placeholder="例如：STEAM, 教學資源（多個分類請用逗號分隔）"
                      className="w-full min-w-0 max-w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      撰稿者 / 教師社群
                    </label>
                    <input
                      type="text"
                      value={formState.author}
                      onChange={(e) =>
                        setFormState({...formState, author: e.target.value})
                      }
                      className="w-full min-w-0 max-w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      發布狀態
                    </label>
                    <select
                      value={formState.status}
                      onChange={(e) =>
                        setFormState({
                          ...formState,
                          status: e.target.value as PostStatus,
                        })
                      }
                      className="w-full min-w-0 max-w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    >
                      <option value="Published">Published（公開發布）</option>
                      <option value="Restricted">
                        Restricted（限登入 Google 教師帳號觀看）
                      </option>
                      <option value="Draft">Draft（草稿預覽）</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2 min-w-0">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      文章摘要
                    </label>
                    <input
                      type="text"
                      value={formState.summary}
                      onChange={(e) =>
                        setFormState({...formState, summary: e.target.value})
                      }
                      placeholder="1–2 句簡短說明本篇教學內容或會議重點"
                      className="w-full min-w-0 max-w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  {/* Article Cover Image (Google Drive upload + URL) */}
                  <div className="sm:col-span-2 min-w-0 max-w-full p-4 bg-[#F7F4EE] border border-stone-200 rounded-xl space-y-3 overflow-hidden">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                          <Image className="w-4 h-4 text-blue-600" />
                          <span>文章封面圖片（支援上傳至 Google Drive）</span>
                        </span>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          可直接選取電腦照片自動上傳至您的 Google 雲端硬碟，或貼上外部圖片網址。
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="file"
                          ref={coverFileInputRef}
                          accept="image/*"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadCoverToDrive(f);
                          }}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={isUploadingCover}
                          onClick={() => coverFileInputRef.current?.click()}
                          className="px-3 py-1.5 text-xs font-medium text-stone-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap"
                        >
                          <Upload className="w-3.5 h-3.5 text-blue-600" />
                          <span>{isUploadingCover ? '上傳至 Drive 中...' : '上傳封面至 Drive'}</span>
                        </button>
                      </div>
                    </div>

                    {coverUploadMsg && (
                      <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
                        {coverUploadMsg}
                      </div>
                    )}

                    {autoConvertedDriveUrl && (
                      <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>已自動將 Google Drive 檔案連結轉換為直達圖片網址！</span>
                      </div>
                    )}

                    {(() => {
                      const coverDriveId = extractGoogleDriveFileId(formState.coverImageUrl);
                      const displayCoverUrl =
                        triedThumbnailFallback && coverDriveId
                          ? getDriveThumbnailFallbackUrl(coverDriveId)
                          : normalizeDriveImageUrl(formState.coverImageUrl);

                      return (
                        <div className="space-y-2">
                          <div className="flex items-center gap-3">
                            {formState.coverImageUrl ? (
                              <div className="w-16 h-12 rounded-lg border border-stone-300 overflow-hidden shrink-0 bg-stone-100 relative">
                                {!coverImgFailed ? (
                                  <img
                                    src={displayCoverUrl}
                                    alt="封面預覽"
                                    referrerPolicy="no-referrer"
                                    onError={() => {
                                      if (coverDriveId && !triedThumbnailFallback) {
                                        setTriedThumbnailFallback(true);
                                      } else {
                                        setCoverImgFailed(true);
                                      }
                                    }}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div
                                    className="w-full h-full bg-amber-50 border border-amber-300 flex flex-col items-center justify-center text-amber-700 p-0.5 text-center"
                                    title="圖片載入失敗，通常為 Google Drive 檔案尚未設為「知道連結的任何人均可查看」"
                                  >
                                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                    <span className="text-[9px] font-bold mt-0.5 leading-none">載入失敗</span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="w-16 h-12 rounded-lg border border-dashed border-stone-300 flex items-center justify-center shrink-0 text-stone-400 bg-white">
                                <Image className="w-5 h-5 text-stone-300" />
                              </div>
                            )}

                            <div className="flex-1 min-w-0 relative flex items-center">
                              <input
                                type="text"
                                value={formState.coverImageUrl || ''}
                                onChange={(e) => handleCoverUrlChange(e.target.value)}
                                onBlur={handleCoverUrlBlur}
                                placeholder="https://... 封面圖片網址（支援貼上 Google Drive 檔案分享連結）"
                                className={`w-full px-3 py-2 text-xs bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] pr-8 ${
                                  coverImgFailed ? 'border-amber-400 bg-amber-50/20' : 'border-stone-300'
                                }`}
                              />
                              {formState.coverImageUrl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormState((prev) => ({...prev, coverImageUrl: ''}));
                                    setCoverImgFailed(false);
                                    setTriedThumbnailFallback(false);
                                  }}
                                  className="absolute right-2 text-stone-400 hover:text-stone-700 p-1 rounded-md"
                                  title="清除封面圖網址"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Permission and Status Guidance */}
                          {coverImgFailed ? (
                            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1.5">
                              <div className="font-semibold flex items-center gap-1.5 text-amber-900">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                <span>封面圖片無法載入：請檢查 Google 雲端硬碟共用權限</span>
                              </div>
                              <p className="text-[11px] text-amber-800 leading-relaxed">
                                Google Drive 的檔案預設為限制存取，瀏覽器無法直接載入顯示。請點擊下方按鈕前往 Google Drive，將檔案權限設為<strong>「知道連結的任何人均可查看」</strong>。
                              </p>
                              <div className="pt-1 flex flex-wrap items-center gap-3">
                                {coverDriveId && (
                                  <a
                                    href={`https://drive.google.com/file/d/${coverDriveId}/view`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-2.5 py-1 text-xs font-semibold text-[#1E3A8A] bg-white border border-[#1E3A8A]/30 rounded-lg hover:bg-blue-50 inline-flex items-center gap-1 shadow-2xs"
                                  >
                                    <span>前往設定 Google Drive 公開權限</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCoverImgFailed(false);
                                    setTriedThumbnailFallback(false);
                                  }}
                                  className="text-xs text-stone-600 hover:text-stone-900 underline font-medium"
                                >
                                  重新載入測試
                                </button>
                              </div>
                            </div>
                          ) : coverDriveId ? (
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-stone-500 pt-0.5">
                              <span className="flex items-center gap-1 text-emerald-700">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                <span>已套用 Google Drive 圖片直達加速連結</span>
                              </span>
                              <a
                                href={`https://drive.google.com/file/d/${coverDriveId}/view`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[#1E3A8A] hover:underline inline-flex items-center gap-0.5 font-medium"
                              >
                                <span>開啟 Drive 檢查共用權限</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            </div>
                          ) : null}
                        </div>
                      );
                    })()}
                  </div>

                  {/* RichFormat Visual Article Editor */}
                  <div className="sm:col-span-2 min-w-0 max-w-full space-y-1.5 overflow-hidden">
                    <label className="block text-xs font-medium text-stone-700 flex items-center justify-between">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-stone-900">文章內文 (RichFormat 富文本視覺化編輯器)</span>
                        <span className="text-[11px] text-stone-500 font-normal">· 支援標題、清單、表格、Drive 圖檔上傳與物件內嵌</span>
                      </span>
                    </label>
                    <RichFormatEditor
                      value={formState.content}
                      onChange={(newContent) =>
                        setFormState((prev) => ({...prev, content: newContent}))
                      }
                      accessToken={getAccessToken()}
                      onSetCoverImage={(coverUrl) =>
                        setFormState((prev) => ({...prev, coverImageUrl: coverUrl}))
                      }
                    />
                  </div>

                  {onUploadAttachmentFile && (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingAttachment(true);
                      }}
                      onDragLeave={() => setIsDraggingAttachment(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingAttachment(false);
                        const f = e.dataTransfer.files?.[0];
                        if (f) void handleUploadAttachmentToDrive(f);
                      }}
                      className={`sm:col-span-2 min-w-0 max-w-full p-4 rounded-xl border-2 border-dashed transition-colors space-y-2.5 ${
                        isDraggingAttachment
                          ? 'bg-[#1E3A8A]/8 border-[#1E3A8A]'
                          : isEmbeddedReaderDocumentUrl(formState.embedUrl)
                            ? 'bg-emerald-50/50 border-emerald-300'
                            : 'bg-[#F7F4EE] border-stone-300'
                      }`}
                    >
                      <input
                        ref={attachmentFileInputRef}
                        type="file"
                        accept=".pdf,.epub,.md,.markdown,.html,.htm"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleUploadAttachmentToDrive(f);
                        }}
                        className="hidden"
                      />
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                            <BookOpen className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                            <span>
                              上傳 PDF / 電子書檔案至 Google Drive（支援 10MB+）
                            </span>
                          </span>
                          <p className="text-[11px] text-stone-600 mt-0.5 leading-relaxed">
                            選擇或拖曳 PDF / EPUB 檔案自動上傳並設為公開檢視，領域社群文章將支援「電子書擬真翻頁／捲動閱讀」。
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {onPreviewEbook &&
                            isEmbeddedReaderDocumentUrl(formState.embedUrl) && (
                              <button
                                type="button"
                                onClick={() => onPreviewEbook(formState)}
                                className="px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-white border border-[#1E3A8A]/35 rounded-lg hover:bg-[#1E3A8A]/5 inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap"
                              >
                                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                <span>閱讀電子書預覽</span>
                              </button>
                            )}
                          <button
                            type="button"
                            disabled={isUploadingAttachment}
                            onClick={() =>
                              attachmentFileInputRef.current?.click()
                            }
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:opacity-60 inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap"
                          >
                            {isUploadingAttachment ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            ) : (
                              <Upload className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>
                              {isUploadingAttachment
                                ? '上傳至 Drive 中...'
                                : isEmbeddedReaderDocumentUrl(
                                      formState.embedUrl,
                                    )
                                  ? '更換 PDF / 電子書'
                                  : '選擇或拖曳 PDF'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {attachmentUploadMsg && (
                        <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
                          {attachmentUploadMsg}
                        </div>
                      )}
                      {attachmentUploadError && (
                        <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900">
                          {attachmentUploadError}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-medium text-stone-700">
                        嵌入資源連結（Drive / PDF / Forms / 站內 HTML）
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((prev) => ({
                            ...prev,
                            embedUrl: './ximen-scratch.html',
                            embedLabel:
                              prev.embedLabel ||
                              '百年西門 Scratch 舞台秀互動學習網',
                          }))
                        }
                        className="text-[11px] font-medium text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
                      >
                        填入西門 Scratch 學習網
                      </button>
                    </div>
                    <input
                      type="text"
                      value={formState.embedUrl || ''}
                      onChange={(e) =>
                        setFormState({...formState, embedUrl: e.target.value})
                      }
                      placeholder="https://drive.google.com/... 或 .pdf 連結"
                      className="w-full min-w-0 max-w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      嵌入資源說明文字
                    </label>
                    <input
                      type="text"
                      value={formState.embedLabel || ''}
                      onChange={(e) =>
                        setFormState({...formState, embedLabel: e.target.value})
                      }
                      placeholder="例如：113 學年度期中會議紀錄 PDF"
                      className="w-full min-w-0 max-w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  <div className="sm:col-span-2 min-w-0 flex flex-wrap items-center justify-between gap-3 pt-2">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formState.isFeatured}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setFormState((prev) => ({
                            ...prev,
                            isFeatured: checked,
                            status:
                              checked && prev.status === 'Restricted'
                                ? 'Published'
                                : prev.status,
                          }));
                        }}
                        className="w-4 h-4 rounded border-stone-300 text-[#1E3A8A] focus:ring-[#1E3A8A]"
                      />
                      <span>
                        加入「全部精選」（勾選即開放公開免登入觀看，不用鎖住）
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={isSyncing}
                      className="w-full sm:w-auto max-w-full px-5 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-400 transition-colors text-center leading-snug"
                    >
                      {isNewPost
                        ? dataSourceMode === 'sheets-api'
                          ? '寫入 Google Sheet'
                          : '新增至工作階段'
                        : dataSourceMode === 'sheets-api'
                        ? '更新 Google Sheet 資料列'
                        : '儲存文章變更'}
                    </button>
                  </div>
                </div>
              </form>

              {/* Existing Posts Table */}
              <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between">
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    現有文章清單
                  </h3>
                  <span className="text-xs font-mono-tabular text-stone-500">
                    共 {posts.length} 篇
                  </span>
                </div>
                <div className="divide-y divide-stone-100">
                  {posts.map((p, idx) => (
                    <div
                      key={`${p.slug}-${p.rowIndex ?? idx}`}
                      className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FBF9F5] transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-stone-900 truncate">
                          {p.title}
                        </div>
                        <div className="text-xs text-stone-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono-tabular">{p.academicYear}</span>
                          <span>·</span>
                          <span>{formatCategoryDisplay(p.category)}</span>
                          <span>·</span>
                          <span className="font-mono-tabular">{p.publishedAt}</span>
                          {p.status === 'Restricted' && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5 text-[#1E3A8A] font-medium">
                                <Lock className="w-3 h-3" />
                                <span>已鎖定</span>
                              </span>
                            </>
                          )}
                          {p.rowIndex && (
                            <>
                              <span>·</span>
                              <span className="font-mono-tabular">
                                Row {p.rowIndex}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setFormState({...EMPTY_FORM, ...p});
                            setIsNewPost(false);
                          }}
                          className="p-2 text-stone-500 hover:text-[#1E3A8A] rounded-md hover:bg-stone-100 transition-colors"
                          aria-label={`編輯 ${p.title}`}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePost(p)}
                          className="p-2 text-stone-500 hover:text-red-700 rounded-md hover:bg-red-50 transition-colors"
                          aria-label={`刪除 ${p.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'rss' && (
            <div className="space-y-6">
              <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <div>
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    從 Google Blogger / RSS Feed 批次匯入文章
                  </h3>
                  <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                    輸入舊版 Blogger Feed 網址（例如 <code className="font-mono-tabular bg-[#F7F4EE] px-1.5 py-0.5 rounded">https://ximen-math.blogspot.com/feeds/posts/default?max-results=500</code>），系統會自動解析學年度標籤、分類、內文圖片與雲端附件連結，無跨來源限制，可直接在 GitHub Pages 執行。
                  </p>
                </div>

                {rssError && (
                  <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 leading-relaxed">
                    {rssError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="url"
                    value={rssUrl}
                    onChange={(e) => setRssUrl(e.target.value)}
                    placeholder="https://ximen-math.blogspot.com/feeds/posts/default?max-results=500"
                    className="flex-1 min-w-0 px-3.5 py-2 text-sm font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                  <button
                    type="button"
                    onClick={handleFetchRss}
                    disabled={isFetchingRss || !rssUrl.trim()}
                    className="w-full sm:w-auto max-w-full px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-400 inline-flex items-center justify-center gap-1.5 transition-colors text-center leading-snug shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        isFetchingRss ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {isFetchingRss ? '抓取中...' : '抓取 RSS / Blogger 文章'}
                    </span>
                  </button>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowXmlFallback((v) => !v)}
                    className="text-xs text-stone-500 hover:text-[#1E3A8A] underline underline-offset-2"
                  >
                    {showXmlFallback
                      ? '隱藏 XML 原始碼匯入區'
                      : '其他網站有 CORS 限制？改用貼上 RSS / Atom XML 原始碼'}
                  </button>

                  {showXmlFallback && (
                    <div className="mt-3 space-y-2.5">
                      <textarea
                        rows={5}
                        value={rssXmlFallback}
                        onChange={(e) => setRssXmlFallback(e.target.value)}
                        placeholder="在此貼上從瀏覽器複製的 <feed> 或 <rss> XML 完整內容..."
                        className="w-full px-3.5 py-2 text-xs font-mono-tabular border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                      <button
                        type="button"
                        onClick={handleParseXmlFallback}
                        disabled={!rssXmlFallback.trim()}
                        className="px-3.5 py-1.5 text-xs font-medium text-stone-800 bg-[#F7F4EE] border border-stone-300 rounded-lg hover:bg-stone-200/70 disabled:opacity-50"
                      >
                        解析 XML 內容
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {rssResult && (
                <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 bg-[#F7F4EE] border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-stone-900">
                        {rssResult.feedTitle}
                      </div>
                      <div className="text-xs text-stone-500 mt-0.5 font-mono-tabular">
                        共讀取 {rssResult.posts.length} 篇文章（來源總計 {rssResult.totalReported} 筆）· 已選取 {rssPostsToImport.length} 篇準備匯入
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-xs text-stone-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={skipDuplicates}
                          onChange={(e) => setSkipDuplicates(e.target.checked)}
                          className="rounded border-stone-300 text-[#1E3A8A]"
                        />
                        <span>略過已存在文章</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => {
                          if (selectedSlugs.size === rssResult.posts.length) {
                            setSelectedSlugs(new Set());
                          } else {
                            setSelectedSlugs(
                              new Set(rssResult.posts.map((p) => p.slug)),
                            );
                          }
                        }}
                        className="text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
                      >
                        {selectedSlugs.size === rssResult.posts.length
                          ? '全部取消'
                          : '全選'}
                      </button>
                    </div>
                  </div>

                  {dataSourceMode !== 'sheets-api' && (
                    <div className="px-6 py-3 bg-amber-50/70 border-b border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
                      <span>
                        若要直接批次寫入 Google Sheet，請先於「Google Sheets 連線」分頁登入並以 **API 讀寫連線** 連結您的試算表；若直接匯入則僅於目前頁面預覽。
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('sheets')}
                        className="font-medium underline underline-offset-2 whitespace-nowrap shrink-0 text-left"
                      >
                        前往 API 讀寫連線
                      </button>
                    </div>
                  )}

                  <div className="max-h-80 overflow-y-auto divide-y divide-stone-100">
                    {rssResult.posts.map((p, idx) => {
                      const dup = isDuplicatePost(p);
                      const checked =
                        selectedSlugs.has(p.slug) && !(skipDuplicates && dup);
                      return (
                        <label
                          key={`${p.slug}-${idx}`}
                          className={`px-6 py-3 flex items-start gap-3 cursor-pointer hover:bg-[#FBF9F5] transition-colors ${
                            skipDuplicates && dup ? 'opacity-50' : ''
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={skipDuplicates && dup}
                            onChange={() => toggleSelectSlug(p.slug)}
                            className="mt-1 rounded border-stone-300 text-[#1E3A8A]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium text-stone-900 truncate">
                              {p.title}
                            </div>
                            <div className="text-xs text-stone-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-mono-tabular">
                                {p.academicYear}
                              </span>
                              <span>·</span>
                              <span>{formatCategoryDisplay(p.category)}</span>
                              <span>·</span>
                              <span className="font-mono-tabular">
                                {p.publishedAt}
                              </span>
                              {dup && (
                                <>
                                  <span>·</span>
                                  <span className="text-amber-800 font-medium">
                                    已存在於目前資料中
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <div className="px-6 py-4 bg-[#F7F4EE] border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span className="text-xs text-stone-600 min-w-0">
                      {dataSourceMode === 'sheets-api'
                        ? `將批次新增至試算表「${sheetMeta?.title}」`
                        : '將匯入至目前頁面預覽（可再匯出 JSON/CSV）'}
                    </span>
                    <button
                      type="button"
                      disabled={rssPostsToImport.length === 0 || isSyncing}
                      onClick={() => onBatchImportPosts(rssPostsToImport)}
                      className="w-full sm:w-auto max-w-full px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-400 transition-colors text-center leading-snug shrink-0"
                    >
                      {dataSourceMode === 'sheets-api'
                        ? `批次寫入 Google Sheet (${rssPostsToImport.length} 篇)`
                        : `匯入選取文章 (${rssPostsToImport.length} 篇)`}
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-6">
              <form
                onSubmit={handleApplySiteSettings}
                className="bg-white border border-stone-200 rounded-xl p-6 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-4">
                  <div>
                    <h3 className="font-editorial text-base font-semibold text-stone-900">
                      網頁標題與自動命名設定
                    </h3>
                    <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                      可自訂瀏覽器分頁標題、頁首網站名稱與簡介，並開啟自動隨文章／試算表內容切換網頁標題。
                    </p>
                  </div>
                  {sheetMeta?.title && (
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          siteTitle: sheetMeta.title,
                        }))
                      }
                      className="max-w-full px-3 py-1.5 text-xs font-medium text-[#1E3A8A] bg-[#1E3A8A]/5 border border-[#1E3A8A]/20 rounded-lg hover:bg-[#1E3A8A]/10 text-center leading-snug"
                    >
                      套用試算表名稱：{sheetMeta.title}
                    </button>
                  )}
                </div>

                {/* Live Browser Tab Title Preview */}
                <div className="p-3.5 bg-[#F7F4EE] border border-stone-200 rounded-lg space-y-1">
                  <div className="text-[11px] font-medium text-stone-500">
                    瀏覽器分頁標題即時預覽（&lt;title&gt;）
                  </div>
                  <div className="text-xs font-mono-tabular font-semibold text-stone-900 truncate">
                    {settingsDraft.siteTitle || '我的數學期刊'}
                    {settingsDraft.siteSubtitle
                      ? ` | ${settingsDraft.siteSubtitle}`
                      : ''}
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="site-title-input"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      網站主標題（瀏覽器分頁 &amp; 導覽列 Logo）
                    </label>
                    <input
                      id="site-title-input"
                      type="text"
                      required
                      value={settingsDraft.siteTitle}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          siteTitle: e.target.value,
                        })
                      }
                      placeholder="例如：○○國小數學領域教學期刊"
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="site-subtitle-input"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      社群副標題 / 頁首小標
                    </label>
                    <input
                      id="site-subtitle-input"
                      type="text"
                      value={settingsDraft.siteSubtitle}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          siteSubtitle: e.target.value,
                        })
                      }
                      placeholder="例如：數學教學社群 · 期刊與知識專欄"
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="hero-heading-input"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      首頁主標語（Hero 大標題）
                    </label>
                    <input
                      id="hero-heading-input"
                      type="text"
                      value={settingsDraft.heroHeading}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          heroHeading: e.target.value,
                        })
                      }
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="hero-desc-input"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      首頁簡介與 SEO 網頁描述（Meta Description）
                    </label>
                    <textarea
                      id="hero-desc-input"
                      rows={3}
                      value={settingsDraft.heroDescription}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          heroDescription: e.target.value,
                        })
                      }
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                    />
                  </div>

                  {/* Site Primary Brand Color Picker & Presets */}
                  <div className="pt-3 border-t border-stone-100 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <label
                          htmlFor="site-primary-color-hex"
                          className="text-xs font-semibold text-stone-900 flex items-center gap-1.5"
                        >
                          <Palette className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                          <span>品牌主題主色（sitePrimaryColor）</span>
                        </label>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          調整全站導覽欄高亮色、主要按鈕底色與重點連結色調，支援預置色票與自訂 Hex 色碼。
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSettingsDraft((prev) => ({
                            ...prev,
                            sitePrimaryColor: DEFAULT_SITE_PRIMARY_COLOR,
                          }));
                          setColorHexInput(DEFAULT_SITE_PRIMARY_COLOR);
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium text-stone-600 bg-[#F7F4EE] border border-stone-200 rounded-md hover:text-stone-900 hover:border-stone-300 inline-flex items-center gap-1 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>重設預設 ({DEFAULT_SITE_PRIMARY_COLOR})</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {SITE_PRIMARY_COLOR_PRESETS.map((preset) => {
                        const isSelected = draftPrimaryColor === preset.hex;
                        return (
                          <button
                            key={preset.hex}
                            type="button"
                            onClick={() => {
                              setSettingsDraft((prev) => ({
                                ...prev,
                                sitePrimaryColor: preset.hex,
                              }));
                              setColorHexInput(preset.hex);
                            }}
                            className={`px-2.5 py-2 rounded-lg border text-left flex items-center gap-2 transition-all ${
                              isSelected
                                ? 'bg-[#F7F4EE] border-stone-900 ring-1 ring-stone-900/20 font-semibold text-stone-950'
                                : 'bg-white border-stone-200 hover:border-stone-400 text-stone-700'
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded-md border border-black/15 shrink-0 flex items-center justify-center text-white"
                              style={{backgroundColor: preset.hex}}
                            >
                              {isSelected && <Check className="w-3 h-3" />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs truncate">
                                {preset.name}
                              </span>
                              <span className="block text-[10px] font-mono-tabular text-stone-500">
                                {preset.hex}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex items-center gap-2 px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg cursor-pointer hover:border-stone-400">
                        <input
                          type="color"
                          aria-label="選擇品牌主題主色"
                          value={draftPrimaryColor}
                          onChange={(e) => {
                            const nextHex = normalizeHexColor(
                              e.target.value,
                              DEFAULT_SITE_PRIMARY_COLOR,
                            );
                            setSettingsDraft((prev) => ({
                              ...prev,
                              sitePrimaryColor: nextHex,
                            }));
                            setColorHexInput(nextHex);
                          }}
                          className="w-7 h-7 p-0 border-0 bg-transparent cursor-pointer rounded"
                        />
                        <span className="text-xs font-medium text-stone-700">
                          自訂調色盤
                        </span>
                      </label>

                      <input
                        id="site-primary-color-hex"
                        type="text"
                        value={colorHexInput}
                        maxLength={7}
                        placeholder="#1E3A8A"
                        onChange={(e) => {
                          const raw = e.target.value.toUpperCase();
                          setColorHexInput(raw);
                          if (/^#[0-9A-F]{6}$/.test(raw.trim())) {
                            setSettingsDraft((prev) => ({
                              ...prev,
                              sitePrimaryColor: raw.trim(),
                            }));
                          }
                        }}
                        onBlur={() => {
                          const normalized = normalizeHexColor(
                            colorHexInput,
                            draftPrimaryColor,
                          );
                          setColorHexInput(normalized);
                          setSettingsDraft((prev) => ({
                            ...prev,
                            sitePrimaryColor: normalized,
                          }));
                        }}
                        className="w-28 px-3 py-1.5 text-xs font-mono-tabular font-semibold text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                      />

                      <div
                        ref={previewContainerRef}
                        className="flex-1 min-w-[200px] px-3 py-2 bg-[#F7F4EE] border border-stone-200 rounded-lg flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <span className="px-2 py-1 rounded-md font-semibold bg-[var(--preview-primary)] text-[var(--preview-primary-contrast)]">
                            導覽欄選中項目
                          </span>
                          <span className="px-2 py-1 rounded-md font-medium bg-[var(--preview-primary-soft)] text-[var(--preview-primary)] border border-[var(--preview-primary-border)]">
                            次要標籤
                          </span>
                        </div>
                        <span className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--preview-primary)] text-[var(--preview-primary-contrast)]">
                          主要按鈕預覽
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Automatic Behavior Toggles */}
                <div className="pt-3 border-t border-stone-100 space-y-3">
                  <label className="flex items-start gap-2.5 text-xs text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsDraft.autoDynamicTitle}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          autoDynamicTitle: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-stone-300 text-[#1E3A8A] focus:ring-[#1E3A8A]"
                    />
                    <span>
                      <strong className="text-stone-900 block">
                        自動依瀏覽狀態切換網頁標題
                      </strong>
                      閱讀文章時自動顯示「文章標題 | 網站主標題」，篩選分類、學年度或搜尋關鍵字時也會自動更新瀏覽器分頁標題。
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsDraft.autoTitleFromSheet}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          autoTitleFromSheet: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-stone-300 text-[#1E3A8A] focus:ring-[#1E3A8A]"
                    />
                    <span>
                      <strong className="text-stone-900 block">
                        自動從連線的 Google Sheet 同步網站標題
                      </strong>
                      載入試算表時若偵測到 <code className="font-mono-tabular bg-[#F7F4EE] px-1 rounded">Settings</code> 分頁（或首次連線自訂試算表），將自動讀取並套用其中的網站標題與簡介。
                    </span>
                  </label>
                </div>

                {/* Teacher Google Account Access Control & Option Locking */}
                <div className="pt-4 border-t border-stone-200 space-y-4">
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#1E3A8A]" />
                      <span>鎖定選項與登入限定設定</span>
                    </h4>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      勾選項目後，未登入訪客將看到「已鎖定」提示，須使用任一已驗證的 Google 帳號或管理員身分登入才可開啟。
                    </p>
                  </div>

                  {/* Personal Site Channel Toggles (Only when managing a teacher personal site) */}
                  {isPersonalSite && (
                    <div className="pt-3 border-t border-stone-100 space-y-2.5">
                      <div className="text-xs font-semibold text-stone-900">
                        個人網站顯示頻道開關設定
                      </div>
                      <p className="text-[11px] text-stone-500">
                        個人網站不開放「百年西門互動網」與「403 班級網站」；「會議簽到與紀錄」預設隱藏，您可在此自行開啟使用。
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <label className="p-3 bg-white border border-stone-200 rounded-lg flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={channelsDraft.journal}
                            onChange={(e) =>
                              setChannelsDraft((prev) => ({
                                ...prev,
                                journal: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded border-stone-300 text-[#1E3A8A]"
                          />
                          <span>
                            <strong className="text-stone-900 block">
                              教學專欄（預設開啟）
                            </strong>
                            發布教學紀錄、學習文章與附件資源。
                          </span>
                        </label>

                        <label className="p-3 bg-white border border-stone-200 rounded-lg flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={channelsDraft.classBoard}
                            onChange={(e) =>
                              setChannelsDraft((prev) => ({
                                ...prev,
                                classBoard: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded border-stone-300 text-[#1E3A8A]"
                          />
                          <span>
                            <strong className="text-stone-900 block">
                              班網（預設開啟）
                            </strong>
                            聯絡簿、最新消息、行事曆與檔案下載。
                          </span>
                        </label>

                        <label className="p-3 bg-[#F7F4EE] border border-[#1E3A8A]/25 rounded-lg flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={channelsDraft.meetings}
                            onChange={(e) =>
                              setChannelsDraft((prev) => ({
                                ...prev,
                                meetings: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded border-stone-300 text-[#1E3A8A]"
                          />
                          <span>
                            <strong className="text-stone-900 block">
                              會議簽到與紀錄（預設隱藏・自行開啟）
                            </strong>
                            開啟後可建立教師會議或學校日家長簽到場次。
                          </span>
                        </label>

                        <label className="p-3 bg-white border border-stone-200 rounded-lg flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={channelsDraft.resources}
                            onChange={(e) =>
                              setChannelsDraft((prev) => ({
                                ...prev,
                                resources: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded border-stone-300 text-[#1E3A8A]"
                          />
                          <span>
                            <strong className="text-stone-900 block">
                              教學資源與電子書（選配）
                            </strong>
                            顯示自訂 Google Sheet 中的資源分頁。
                          </span>
                        </label>

                        <label className="p-3 bg-white border border-stone-200 rounded-lg flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={channelsDraft.assessment}
                            onChange={(e) =>
                              setChannelsDraft((prev) => ({
                                ...prev,
                                assessment: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded border-stone-300 text-[#1E3A8A]"
                          />
                          <span>
                            <strong className="text-stone-900 block">
                              學力檢測互動題庫（選配）
                            </strong>
                            顯示自訂 Google Sheet 中的測驗題庫。
                          </span>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Lock Navigation Options */}
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-stone-700">
                      功能與入口選項鎖定
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-3 bg-[#F7F4EE] border border-stone-200 rounded-lg text-xs text-stone-700">
                        <div className="font-semibold text-stone-900 flex items-center gap-1.5">
                          <Lock className="w-3 h-3 text-[#1E3A8A]" />
                          <span>會議簽到專區（預設鎖定）</span>
                        </div>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          系統固定要求 Google 帳號驗證登入，確保出席名冊真實與隱私。
                        </p>
                      </div>

                      {!isPersonalSite && (
                        <>
                          <div className="p-3 bg-[#F7F4EE] border border-stone-200 rounded-lg text-xs text-stone-700">
                            <div className="font-semibold text-stone-900 flex items-center gap-1.5">
                              <Lock className="w-3 h-3 text-amber-800" />
                              <span>「領域社群」專區（固定鎖定 · 西門教師限定）</span>
                            </div>
                            <p className="text-[11px] text-stone-500 mt-0.5">
                              主站「領域社群」區塊與獨立專區頁面均固定鎖定，僅限 @hmes.tp.edu.tw 西門國小教師登入檢視。
                            </p>
                          </div>

                          <label className="p-3 bg-white border border-stone-200 rounded-lg text-xs text-stone-700 flex items-start gap-2 cursor-pointer hover:border-[#1E3A8A]/40">
                            <input
                              type="checkbox"
                              checked={(settingsDraft.lockedNavOptions ?? []).includes(
                                'class-403',
                              )}
                              onChange={(e) => {
                                const curr = settingsDraft.lockedNavOptions ?? [];
                                const next = e.target.checked
                                  ? Array.from(new Set([...curr, 'class-403']))
                                  : curr.filter((x) => x !== 'class-403');
                                setSettingsDraft({
                                  ...settingsDraft,
                                  lockedNavOptions: next,
                                });
                              }}
                              className="mt-0.5 rounded border-stone-300 text-[#1E3A8A] focus:ring-[#1E3A8A]"
                            />
                            <span>
                              <strong className="text-stone-900 block">
                                鎖定「403 班級網站」入口
                              </strong>
                              須登入 Google 帳號方可進入 403 互動聯絡簿與班網。
                            </span>
                          </label>

                          <label className="p-3 bg-white border border-stone-200 rounded-lg text-xs text-stone-700 flex items-start gap-2 cursor-pointer hover:border-[#1E3A8A]/40">
                            <input
                              type="checkbox"
                              checked={(settingsDraft.lockedNavOptions ?? []).includes(
                                'ximen-stage',
                              )}
                              onChange={(e) => {
                                const curr = settingsDraft.lockedNavOptions ?? [];
                                const next = e.target.checked
                                  ? Array.from(new Set([...curr, 'ximen-stage']))
                                  : curr.filter((x) => x !== 'ximen-stage');
                                setSettingsDraft({
                                  ...settingsDraft,
                                  lockedNavOptions: next,
                                });
                              }}
                              className="mt-0.5 rounded border-stone-300 text-[#1E3A8A] focus:ring-[#1E3A8A]"
                            />
                            <span>
                              <strong className="text-stone-900 block">
                                鎖定「百年西門互動學習網」入口
                              </strong>
                              須登入 Google 帳號方可開啟互動學習舞台。
                            </span>
                          </label>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Lock Entire Categories */}
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-stone-700">
                      鎖定特定專欄分類文章（勾選後該分類全部文章皆需登入觀看）
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {availableEditorCategories.map((cat) => {
                        const isCatLocked = (
                          settingsDraft.lockedCategories ?? []
                        ).includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => {
                              const curr = settingsDraft.lockedCategories ?? [];
                              const next = isCatLocked
                                ? curr.filter((x) => x !== cat)
                                : [...curr, cat];
                              setSettingsDraft({
                                ...settingsDraft,
                                lockedCategories: next,
                              });
                            }}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                              isCatLocked
                                ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                : 'bg-[#F7F4EE] text-stone-700 border-stone-200 hover:border-stone-300'
                            }`}
                          >
                            {isCatLocked && <Lock className="w-3 h-3" />}
                            <span>{cat}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-stone-500">
                      提示：若只需鎖定「單篇文章」，請於「新增／編輯文章」分頁將該篇的發布狀態設為 Restricted（或在試算表 Status 欄填入 Restricted）即可。
                    </p>
                  </div>
                </div>

                {settingsStatusMsg && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>{settingsStatusMsg}</span>
                  </div>
                )}

                <div className="pt-2 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                  <button
                    type="submit"
                    disabled={isSavingSettings}
                    className="w-full sm:w-auto max-w-full px-4 py-2.5 sm:py-2 text-xs font-medium text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] disabled:bg-stone-400 inline-flex items-center justify-center gap-1.5 transition-colors text-center leading-snug"
                  >
                    <Save className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isSavingSettings
                        ? '正在即時同步...'
                        : isPersonalSite
                          ? '儲存我的個人網站設定'
                          : '儲存並即時同步兩端（AI Studio 與正式網站同時變動）'}
                    </span>
                  </button>

                  {dataSourceMode === 'sheets-api' && sheetMeta && (
                    <button
                      type="button"
                      onClick={() => onSyncSettingsToSheet(settingsDraft)}
                      disabled={isSyncing}
                      className="w-full sm:w-auto max-w-full px-4 py-2.5 sm:py-2 text-xs font-medium text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 transition-colors text-center leading-snug"
                    >
                      <Sheet className="w-3.5 h-3.5 shrink-0" />
                      <span>同時寫入 Google Sheet（Settings 分頁）</span>
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}

          {activeTab === 'architecture' && !isPersonalSite && (
            <div className="space-y-6">
              {/* Architectural Comparison Table */}
              <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#1E3A8A]" />
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    GitHub Pages 靜態網站的後端資料庫方案比較
                  </h3>
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">
                  GitHub Pages 僅提供靜態檔案託管（無 Node/Python 伺服器執行環境），但依然能透過前端 API 呼叫達成動態資料呈現與後台管理：
                </p>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-stone-200 bg-[#F7F4EE]">
                        <th className="py-2.5 px-3 font-semibold text-stone-900">
                          資料庫架構
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-stone-900">
                          讀寫能力
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-stone-900">
                          更新後需重新部署嗎？
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-stone-900">
                          適用場景
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 text-stone-700">
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-[#1E3A8A]">
                          Google Sheets（本系統已整合）
                        </td>
                        <td className="py-2.5 px-3">
                          公開訪客可即時讀取（GViz）；授權登入可線上寫入與刪除
                        </td>
                        <td className="py-2.5 px-3">不需要，試算表一改網頁即時更新</td>
                        <td className="py-2.5 px-3">
                          教師社群共筆、活動紀錄、無伺服器 CMS
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-stone-900">
                          SQLite 檔案型（sql.js WASM）
                        </td>
                        <td className="py-2.5 px-3">
                          瀏覽器端唯讀 SQL 查詢（透過 HTTP Range 分段讀取 .sqlite）
                        </td>
                        <td className="py-2.5 px-3">更新 .sqlite 檔案後需推回 GitHub</td>
                        <td className="py-2.5 px-3">
                          數萬筆以上題庫、複雜關聯檢索與全文搜尋
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-stone-900">
                          靜態 JSON / CSV 快照
                        </td>
                        <td className="py-2.5 px-3">超高速靜態載入（零外部 API 延遲）</td>
                        <td className="py-2.5 px-3">更新檔案後經 GitHub Actions 自動建置</td>
                        <td className="py-2.5 px-3">
                          封存歷史學年度期刊、離線高速瀏覽
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Export / Import Snapshot Tools */}
              <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <h3 className="font-editorial text-base font-semibold text-stone-900">
                  靜態資料庫匯出與本機匯入
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed">
                  您可隨時將目前試算表或期刊文章匯出為標準 JSON 或 CSV 檔，作為 GitHub Repository 的靜態備份或匯入至 Google Sheets。
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        exportPostsAsJson(posts),
                        'pesmath-journal-db.json',
                        'application/json',
                      )
                    }
                    className="px-4 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>匯出 JSON 資料庫</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        exportPostsAsCsv(posts),
                        'pesmath-journal-db.csv',
                        'text/csv;charset=utf-8;',
                      )
                    }
                    className="px-4 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>匯出 CSV 試算表</span>
                  </button>

                  <label className="px-4 py-2 text-xs font-medium text-[#1E3A8A] bg-white border border-[#1E3A8A]/30 rounded-lg hover:bg-[#1E3A8A]/5 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>匯入本機 JSON 預覽</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleJsonUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                {importError && (
                  <p className="text-xs text-red-700">{importError}</p>
                )}
              </section>

              {/* Site Config & GitHub Pages Deployment Strategy */}
              <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <FolderGit2 className="w-4 h-4 text-[#1E3A8A]" />
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    全站試算表綁定與部署機制（推薦：site-config.json 一氣呵成）
                  </h3>
                </div>

                <div className="space-y-3 text-xs text-stone-700 leading-relaxed">
                  <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-lg space-y-2">
                    <strong className="text-emerald-950 font-semibold block text-sm">
                      ✅ 方案 A（推薦）：直接透過 site-config.json 納入 Git 版控（免去 GitHub 手動設定）
                    </strong>
                    <p className="text-emerald-900">
                      設定檔位於專案最外層的 <code className="font-mono-tabular bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-semibold">site-config.json</code>。您只需在「Google Sheets 連線」分頁點擊<strong>「將目前連線試算表設為全站預設」</strong>，系統就會自動更新該檔案。接著在 AI Studio 按下 Commit & Push，部署至 GitHub Pages 時 Actions 會自動建置並發布，<strong>一氣呵成，完全不需開啟 GitHub 網站手動設定 Variables</strong>！
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-emerald-800">目前預設 ID：</span>
                      <code className="bg-white border border-emerald-200 px-2 py-0.5 rounded font-mono-tabular font-semibold text-emerald-950 break-all">
                        {currentConfigId || '尚未設定'}
                      </code>
                    </div>
                  </div>

                  <div className="p-4 bg-[#F7F4EE] border border-stone-200 rounded-lg space-y-2">
                    <strong className="text-stone-900 font-semibold block">
                      方案 B（進階備用）：GitHub Actions Repository Variables
                    </strong>
                    <p className="text-stone-600">
                      若未來希望在不推送任何 Git Commit 的情況下臨時切換試算表來源，才需至 GitHub 倉庫後台設定環境變數覆蓋：
                    </p>
                    <div>1. 前往 GitHub Repository → <strong>Settings → Secrets and variables → Actions → Variables</strong></div>
                    <div>2. 點擊 <strong>New repository variable</strong></div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span>• 變數名稱：</span>
                      <code className="bg-white border border-stone-300 px-2 py-0.5 rounded font-mono-tabular font-semibold break-all">VITE_DEFAULT_SHEET_ID</code>
                      <button
                        type="button"
                        onClick={() => copyText('VITE_DEFAULT_SHEET_ID', 'var_name')}
                        className="text-[#1E3A8A] hover:underline"
                      >
                        {copiedId === 'var_name' ? '已複製' : '複製名稱'}
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* GitHub Pages Deployment Workflow */}
              <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    GitHub Pages 自動部署工作流（.github/workflows/deploy.yml）
                  </h3>
                  <button
                    type="button"
                    onClick={() => copyText(GITHUB_ACTIONS_YML, 'gha')}
                    className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-md hover:bg-stone-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    {copiedId === 'gha' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span>已複製</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>複製 YAML</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 rounded-lg bg-stone-900 text-stone-100 text-xs font-mono-tabular overflow-x-auto leading-relaxed">
                  {GITHUB_ACTIONS_YML}
                </pre>
              </section>

              {/* Handover & Client Documentation Guide */}
              <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#1E3A8A]" />
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    專案交付與操作手冊文檔（已收錄於專案根目錄）
                  </h3>
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">
                  為方便客戶自主承接與維護，專案根目錄已整理好完整的客戶交付操作手冊與技術文檔：
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                  <div className="p-3.5 bg-[#F7F4EE] border border-stone-200 rounded-lg space-y-1">
                    <strong className="text-stone-900 block font-semibold">📄 CLIENT_HANDOVER_GUIDE.md</strong>
                    <p className="text-stone-600">客戶自主上線 6 大步驟檢查清單、GitHub 授權避坑說明與 Firebase 網域教學。</p>
                  </div>
                  <div className="p-3.5 bg-[#F7F4EE] border border-stone-200 rounded-lg space-y-1">
                    <strong className="text-stone-900 block font-semibold">📘 README.md</strong>
                    <p className="text-stone-600">全系統架構運作邏輯、GViz API 公開唯讀機制與 Sheets API CRUD 說明。</p>
                  </div>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'teacher-site' && !isPersonalSite && (
            <div className="space-y-6">
              {onSubmitSiteRequest ? (
                <TeacherSiteApplyPanel
                  user={user}
                  isSchoolAuthorized={isSchoolAuthorized}
                  mySiteRequest={mySiteRequest}
                  mySite={mySite}
                  onSubmitSiteRequest={onSubmitSiteRequest}
                  onOpenMySite={onOpenMySite}
                  onSchoolSignIn={onSchoolSignIn}
                  isSigningIn={isSigningIn}
                  defaultOpenForm={!mySite && mySiteRequest?.status !== 'pending'}
                  onAfterNavigate={onClose}
                />
              ) : (
                <div className="bg-white border border-stone-200 rounded-xl p-6 text-xs text-stone-600">
                  目前環境尚未啟用教師專屬網站申請服務。
                </div>
              )}

              {isTeacherAdmin && onOpenAdminSiteRequests && (
                <section className="bg-white border border-amber-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                      <UserCheck className="w-4 h-4 shrink-0" />
                      <span>管理員審核控制台（Firebase 網站申請清單）</span>
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      {pendingSiteRequestsCount > 0
                        ? `目前有 ${pendingSiteRequestsCount} 件教師個人網站申請正在等待審核，可直接前往核准開通或管理已建立網站。`
                        : '檢視所有已同步至 Firebase 的教師網站申請紀錄與已開通站點。'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdminSiteRequests();
                    }}
                    className="px-4 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      開啟審核管理
                      {pendingSiteRequestsCount > 0
                        ? `（${pendingSiteRequestsCount} 件待審）`
                        : ''}
                    </span>
                  </button>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
