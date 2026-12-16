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
  LayoutTemplate,
  Loader2,
  Lock,
  LogOut,
  Mic,
  Palette,
  QrCode,
  RefreshCw,
  RotateCcw,
  Rss,
  Save,
  Sheet,
  ShieldCheck,
  Sparkles,
  Type,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BUNDLED_SITE_CONFIG,
  DEFAULT_SITE_PRIMARY_COLOR,
  DEFAULT_SITE_TEMPLATE,
  deriveSiteThemeTokens,
  getSiteTemplateDefinition,
  normalizeHexColor,
  normalizeSiteTemplate,
  saveSiteConfig,
  SITE_PRIMARY_COLOR_PRESETS,
  SITE_TEMPLATE_OPTIONS,
} from '../config/siteConfig';
import {isAssessmentTabName} from '../services/assessmentDb';
import {isClassBoardTabName} from '../services/classBoardDb';
import {isSignatureTabName} from '../services/signatureStorage';
import {DEFAULT_TEACHER_SITE_CHANNELS} from '../services/teacherSitesDb';
import {CATEGORY_OPTIONS} from '../data/seedPosts';
import {formatCategoryDisplay, parseCategories} from '../utils/postFormatting';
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
  SiteSettings,
  SiteTemplateId,
  SpreadsheetMeta,
  TeacherSiteConfig,
  TeacherSiteEnabledChannels,
  TeacherSiteRequest,
} from '../types/journal';
import {GoogleSignInButton} from './GoogleSignInButton';
import {InlineRichTextInput} from './InlineRichTextInput';
import {RichInlineText, stripRichInlineText} from '../utils/richInlineText';
import {
  TeacherSiteApplyPanel,
  TeacherSiteRequestSubmitInput,
} from './TeacherSiteApplyPanel';

export type DrawerTab =
  | 'sheets'
  | 'rss'
  | 'settings'
  | 'teacher-site'
  | 'architecture';

interface SheetsCmsDrawerProps {
  isOpen: boolean;
  initialTab?: DrawerTab;
  focusSection?: 'footer' | null;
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
  onConnectSheetApi: (spreadsheetIdOrUrl: string) => Promise<void> | void;
  onConnectPublicSheet: (
    spreadsheetIdOrUrl: string,
    tabName?: string,
  ) => Promise<void> | void;
  onSwitchSheetTab: (tabName: string) => void;
  onRefreshSync: () => void;
  onResetToSeed: () => void;
  // Import
  onImportJsonPosts: (posts: JournalPost[]) => void;
  onBatchImportPosts: (posts: JournalPost[]) => void;
  // Site Settings
  siteSettings: SiteSettings;
  onPreviewPrimaryColor?: (hex: string | null) => void;
  onPreviewSiteTemplate?: (templateId: SiteTemplateId | null) => void;
  onPreviewFooterTitleColor?: (hex: string | null) => void;
  onPreviewFooterDraft?: (
    draft: {
      footerTitle?: string;
      footerCopyright?: string;
      footerContactEmail?: string;
      footerExtraNote?: string;
    } | null,
  ) => void;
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
  onOpenAudioOrganizer?: () => void;
  onOpenSiteQr?: () => void;
  onOpenSchoolAccess?: () => void;
  disableEscapeClose?: boolean;
}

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
  focusSection = null,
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
  onImportJsonPosts,
  onBatchImportPosts,
  siteSettings,
  onPreviewPrimaryColor,
  onPreviewSiteTemplate,
  onPreviewFooterTitleColor,
  onPreviewFooterDraft,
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
  onOpenAudioOrganizer,
  onOpenSiteQr,
  onOpenSchoolAccess,
  disableEscapeClose = false,
}) => {
  const canUseAdminCmsTabs = Boolean(
    canManageCurrentSite || canEditCurrentSiteSheets,
  );
  const canShowTeacherSheetsTab = Boolean(mySite);
  const canShowSheetsTab = canUseAdminCmsTabs || canShowTeacherSheetsTab;
  const [activeTab, setActiveTab] = useState<DrawerTab>(initialTab);
  const [sheetInput, setSheetInput] = useState('');
  const [publicTabInput, setPublicTabInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [connectingMode, setConnectingMode] = useState<'api' | 'public' | null>(
    null,
  );
  const [sheetActionError, setSheetActionError] = useState<string | null>(null);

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
    siteTemplate: normalizeSiteTemplate(
      siteSettings.siteTemplate,
      DEFAULT_SITE_TEMPLATE,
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
  const [footerTitleColorHexInput, setFooterTitleColorHexInput] =
    useState<string>(() =>
      normalizeHexColor(siteSettings.footerTitleColor, ''),
    );
  const [pairTemplateColor, setPairTemplateColor] = useState(true);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsStatusMsg, setSettingsStatusMsg] = useState<string | null>(
    null,
  );
  const lastSyncedSettingsSigRef = React.useRef<string>('');
  const wasOpenRef = React.useRef<boolean>(false);

  const [channelsDraft, setChannelsDraft] = useState<TeacherSiteEnabledChannels>(
    () =>
      teacherSiteConfig?.enabledChannels ?? {...DEFAULT_TEACHER_SITE_CHANNELS},
  );

  useEffect(() => {
    if (teacherSiteConfig?.enabledChannels) {
      setChannelsDraft({...teacherSiteConfig.enabledChannels});
    }
  }, [teacherSiteConfig?.enabledChannels]);

  const serializedSiteSettings = React.useMemo(
    () =>
      JSON.stringify({
        ...siteSettings,
        sitePrimaryColor: normalizeHexColor(
          siteSettings.sitePrimaryColor,
          DEFAULT_SITE_PRIMARY_COLOR,
        ),
        siteTemplate: normalizeSiteTemplate(
          siteSettings.siteTemplate,
          DEFAULT_SITE_TEMPLATE,
        ),
        lockedCategories: siteSettings.lockedCategories ?? [],
        lockedNavOptions: siteSettings.lockedNavOptions ?? ['meeting-checkin'],
      }),
    [siteSettings],
  );

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!isOpen) return;
    if (!justOpened && serializedSiteSettings === lastSyncedSettingsSigRef.current) {
      return;
    }
    lastSyncedSettingsSigRef.current = serializedSiteSettings;
    const normalizedColor = normalizeHexColor(
      siteSettings.sitePrimaryColor,
      DEFAULT_SITE_PRIMARY_COLOR,
    );
    const normalizedTemplate = normalizeSiteTemplate(
      siteSettings.siteTemplate,
      DEFAULT_SITE_TEMPLATE,
    );
    setSettingsDraft({
      ...siteSettings,
      sitePrimaryColor: normalizedColor,
      siteTemplate: normalizedTemplate,
      lockedCategories: siteSettings.lockedCategories ?? [],
      lockedNavOptions: siteSettings.lockedNavOptions ?? ['meeting-checkin'],
    });
    setColorHexInput(normalizedColor);
    setFooterTitleColorHexInput(
      normalizeHexColor(siteSettings.footerTitleColor, ''),
    );
  }, [isOpen, serializedSiteSettings, siteSettings]);

  useEffect(() => {
    if (!isOpen) {
      onPreviewPrimaryColor?.(null);
      onPreviewSiteTemplate?.(null);
      onPreviewFooterTitleColor?.(null);
      onPreviewFooterDraft?.(null);
    }
  }, [
    isOpen,
    onPreviewPrimaryColor,
    onPreviewSiteTemplate,
    onPreviewFooterTitleColor,
    onPreviewFooterDraft,
  ]);

  const savedPrimaryColor = normalizeHexColor(
    siteSettings.sitePrimaryColor,
    DEFAULT_SITE_PRIMARY_COLOR,
  );
  const draftPrimaryColor = normalizeHexColor(
    settingsDraft.sitePrimaryColor,
    DEFAULT_SITE_PRIMARY_COLOR,
  );
  const savedSiteTemplate = normalizeSiteTemplate(
    siteSettings.siteTemplate,
    DEFAULT_SITE_TEMPLATE,
  );
  const draftSiteTemplate = normalizeSiteTemplate(
    settingsDraft.siteTemplate,
    DEFAULT_SITE_TEMPLATE,
  );
  const draftTemplateDef = React.useMemo(
    () => getSiteTemplateDefinition(draftSiteTemplate),
    [draftSiteTemplate],
  );
  const draftThemeTokens = React.useMemo(
    () => deriveSiteThemeTokens(draftPrimaryColor, draftTemplateDef.isDark),
    [draftPrimaryColor, draftTemplateDef.isDark],
  );
  const hasUnsavedColorChange = draftPrimaryColor !== savedPrimaryColor;
  const hasUnsavedTemplateChange = draftSiteTemplate !== savedSiteTemplate;

  const applyDraftPrimaryColor = React.useCallback(
    (nextHex: string, updateHexInput: boolean = true) => {
      const normalized = normalizeHexColor(nextHex, DEFAULT_SITE_PRIMARY_COLOR);
      setSettingsDraft((prev) => ({
        ...prev,
        sitePrimaryColor: normalized,
      }));
      if (updateHexInput) {
        setColorHexInput(normalized);
      }
      onPreviewPrimaryColor?.(normalized);
    },
    [onPreviewPrimaryColor],
  );

  const applyDraftFooterTitleColor = React.useCallback(
    (nextHex: string, updateHexInput: boolean = true) => {
      const normalized = normalizeHexColor(nextHex, '');
      setSettingsDraft((prev) => ({
        ...prev,
        footerTitleColor: normalized || undefined,
      }));
      if (updateHexInput) {
        setFooterTitleColorHexInput(normalized);
      }
      onPreviewFooterTitleColor?.(normalized);
    },
    [onPreviewFooterTitleColor],
  );

  const updateFooterDraft = React.useCallback(
    (patch: Partial<SiteSettings>) => {
      const next = {
        ...settingsDraft,
        ...patch,
      };
      setSettingsDraft(next);
      onPreviewFooterDraft?.({
        footerTitle: next.footerTitle,
        footerCopyright: next.footerCopyright,
        footerContactEmail: next.footerContactEmail,
        footerExtraNote: next.footerExtraNote,
      });
    },
    [settingsDraft, onPreviewFooterDraft],
  );

  const applyDraftSiteTemplate = React.useCallback(
    (nextTemplateId: SiteTemplateId) => {
      const normalized = normalizeSiteTemplate(
        nextTemplateId,
        DEFAULT_SITE_TEMPLATE,
      );
      const def = getSiteTemplateDefinition(normalized);
      setSettingsDraft((prev) => ({
        ...prev,
        siteTemplate: normalized,
        ...(pairTemplateColor
          ? {sitePrimaryColor: def.recommendedColor}
          : {}),
      }));
      onPreviewSiteTemplate?.(normalized);
      if (pairTemplateColor) {
        setColorHexInput(def.recommendedColor);
        onPreviewPrimaryColor?.(def.recommendedColor);
      }
    },
    [pairTemplateColor, onPreviewPrimaryColor, onPreviewSiteTemplate],
  );

  useEffect(() => {
    if (!isOpen) return;
    const showSheets = canUseAdminCmsTabs || Boolean(mySite);
    if (!canUseAdminCmsTabs && (!showSheets || initialTab !== 'sheets')) {
      setActiveTab(!isPersonalSite ? 'teacher-site' : 'sheets');
    } else if (!showSheets && initialTab === 'sheets') {
      setActiveTab(!isPersonalSite ? 'teacher-site' : 'sheets');
    } else {
      setActiveTab(initialTab);
    }
  }, [
    isOpen,
    initialTab,
    canUseAdminCmsTabs,
    isPersonalSite,
    mySite,
  ]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'settings' || focusSection !== 'footer') return;
    const timer = window.setTimeout(() => {
      document
        .getElementById('site-footer-settings-section')
        ?.scrollIntoView({behavior: 'smooth', block: 'start'});
    }, 90);
    return () => window.clearTimeout(timer);
  }, [isOpen, activeTab, focusSection]);

  useEffect(() => {
    if (!canUseAdminCmsTabs && !isPersonalSite) {
      setSheetInput('');
      return;
    }
    const activeId = sheetMeta?.spreadsheetId || publicSheetId;
    if (activeId && !sheetInput) {
      setSheetInput(activeId);
    }
  }, [sheetMeta, publicSheetId, canUseAdminCmsTabs, isPersonalSite]);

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

  const handleConnectApiClick = async () => {
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      setSheetActionError('請先輸入 Google Sheet 網址或試算表 ID，再進行連線。');
      document.getElementById('sheet-id-input')?.focus();
      return;
    }
    setSheetActionError(null);
    setConnectingMode('api');
    try {
      await onConnectSheetApi(id);
    } finally {
      setConnectingMode(null);
    }
  };

  const handleConnectPublicClick = async () => {
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      setSheetActionError('請先輸入 Google Sheet 網址或試算表 ID，再進行連線。');
      document.getElementById('sheet-id-input')?.focus();
      return;
    }
    setSheetActionError(null);
    setConnectingMode('public');
    try {
      await onConnectPublicSheet(id, publicTabInput.trim() || undefined);
    } finally {
      setConnectingMode(null);
    }
  };

  const handleSaveToSiteConfig = async () => {
    const targetId =
      activeSpreadsheetId || extractSpreadsheetId(sheetInput);
    if (!targetId) {
      setSheetActionError('請先輸入或連線一個 Google Sheet，再設為兩端預設試算表。');
      document.getElementById('sheet-id-input')?.focus();
      return;
    }
    setSheetActionError(null);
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
      if (res?.message) {
        setSettingsStatusMsg(res.message);
        if (res.success) {
          setTimeout(() => setSettingsStatusMsg(null), 6000);
        }
      }
    } catch (err: any) {
      setSettingsStatusMsg(err?.message || '儲存網站設定失敗，請稍後再試。');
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
          siteTemplate: draftSiteTemplate,
          autoDynamicTitle: settingsDraft.autoDynamicTitle,
          autoTitleFromSheet: settingsDraft.autoTitleFromSheet,
          ...(settingsDraft.footerTitle !== undefined
            ? {footerTitle: settingsDraft.footerTitle}
            : {}),
          ...(normalizeHexColor(settingsDraft.footerTitleColor, '')
            ? {
                footerTitleColor: normalizeHexColor(
                  settingsDraft.footerTitleColor,
                  '',
                ),
              }
            : {}),
          ...(settingsDraft.footerCopyright !== undefined
            ? {footerCopyright: settingsDraft.footerCopyright}
            : {}),
          ...(settingsDraft.footerContactEmail !== undefined
            ? {footerContactEmail: settingsDraft.footerContactEmail}
            : {}),
          ...(settingsDraft.footerExtraNote !== undefined
            ? {footerExtraNote: settingsDraft.footerExtraNote}
            : {}),
        },
        null,
        2,
      ) + '\n';
    downloadFile(jsonStr, 'site-config.json', 'application/json');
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
    if (!rssUrl.trim()) {
      setRssError('請先輸入 Blogger / RSS Feed 網址。');
      return;
    }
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
    if (!rssXmlFallback.trim()) {
      setRssError('請先貼上 RSS / Atom XML 原始碼內容。');
      return;
    }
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

          {canManageCurrentSite && onOpenAudioOrganizer && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAudioOrganizer();
              }}
              className="px-3 py-1.5 text-xs font-medium text-[var(--site-primary)] bg-[var(--site-primary-soft)] border border-[var(--site-primary-border)] hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Mic className="w-3.5 h-3.5 shrink-0" />
              <span>錄音整理</span>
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

          {!canUseAdminCmsTabs && canShowTeacherSheetsTab && (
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

          {activeTab === 'sheets' && canShowSheetsTab && (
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
                        className="w-full sm:w-auto max-w-full px-3.5 py-2 text-xs font-medium text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center justify-center gap-1.5 transition-colors text-center leading-snug"
                      >
                        <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                        <span>建立空白試算表（從零開始）</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onCreateNewSheet(true)}
                        className="w-full sm:w-auto max-w-full px-3.5 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center justify-center gap-1.5 transition-colors text-center leading-snug"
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

                {sheetActionError && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
                    {sheetActionError}
                  </div>
                )}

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
                      onChange={(e) => {
                        setSheetInput(e.target.value);
                        if (sheetActionError) setSheetActionError(null);
                      }}
                      placeholder="https://docs.google.com/spreadsheets/d/... 或試算表 ID"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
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
                        className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                      />
                    </div>
                    <div className="flex items-end gap-2">
                      {hasAccessToken && (
                        <button
                          type="button"
                          onClick={() => void handleConnectApiClick()}
                          disabled={connectingMode === 'api'}
                          className="flex-1 px-3.5 py-2 text-xs font-medium text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] disabled:opacity-80 transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5"
                        >
                          {connectingMode === 'api' && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          )}
                          <span>
                            {connectingMode === 'api' ? '連線中...' : 'API 讀寫連線'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleConnectPublicClick()}
                        disabled={connectingMode === 'public'}
                        className="flex-1 px-3.5 py-2 text-xs font-medium text-stone-800 bg-[#F7F4EE] border border-stone-300 rounded-lg hover:bg-stone-200/70 disabled:opacity-80 transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5"
                      >
                        {connectingMode === 'public' && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        )}
                        <span>
                          {connectingMode === 'public' ? '連線中...' : '公開唯讀連線'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Active Connection Status & Dynamic Tab Switcher (admin / site owner only) */}
                {canUseAdminCmsTabs && (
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
                                ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)]'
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
                        className="ml-auto inline-flex items-center gap-1 text-[var(--site-primary)] hover:underline"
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
                )}
              </section>

              {/* Section 03: Save as Site Default Config (Root admin only; hidden on personal sites) */}
              {!isPersonalSite && (
                <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                  <div>
                    <h3 className="font-editorial text-base font-semibold text-stone-900 flex items-center gap-2">
                      <FolderGit2 className="w-4 h-4 text-[var(--site-primary)]" />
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
                        disabled={isSavingConfig}
                        className="w-full sm:w-auto max-w-full px-4 py-2 text-xs font-medium text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] disabled:opacity-75 transition-colors inline-flex items-center justify-center gap-1.5 text-center leading-snug shadow-xs"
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
                    className="flex-1 min-w-0 px-3.5 py-2 text-sm font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                  <button
                    type="button"
                    onClick={handleFetchRss}
                    disabled={isFetchingRss}
                    className="w-full sm:w-auto max-w-full px-4 py-2 text-xs font-medium text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] disabled:opacity-75 inline-flex items-center justify-center gap-1.5 transition-colors text-center leading-snug shrink-0"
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
                    className="text-xs text-stone-500 hover:text-[var(--site-primary)] underline underline-offset-2"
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
                        className="w-full px-3.5 py-2 text-xs font-mono-tabular border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                      />
                      <button
                        type="button"
                        onClick={handleParseXmlFallback}
                        className="px-3.5 py-1.5 text-xs font-medium text-stone-800 bg-[#F7F4EE] border border-stone-300 rounded-lg hover:bg-stone-200/70"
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
                          className="rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)]"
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
                        className="text-xs font-medium text-[var(--site-primary)] hover:underline whitespace-nowrap shrink-0"
                      >
                        {selectedSlugs.size === rssResult.posts.length
                          ? '全部取消'
                          : '全選'}
                      </button>
                    </div>
                  </div>

                  {dataSourceMode !== 'sheets-api' && (
                    <div className="px-6 py-3 bg-[#F7F4EE] border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-stone-700">
                      <span>
                        若要直接批次寫入 Google Sheet，請先於「Google Sheets 連線」分頁登入並以 **API 讀寫連線** 連結您的試算表；若直接匯入則僅於目前頁面預覽。
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('sheets')}
                        className="font-medium text-[var(--site-primary)] underline underline-offset-2 whitespace-nowrap shrink-0 text-left"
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
                            className="mt-1 rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)]"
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
                      onClick={() => {
                        if (rssPostsToImport.length === 0) {
                          setRssError('請先勾選至少一篇要匯入的文章。');
                          return;
                        }
                        setRssError(null);
                        onBatchImportPosts(rssPostsToImport);
                      }}
                      className="w-full sm:w-auto max-w-full px-4 py-2 text-xs font-medium text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] transition-colors text-center leading-snug shrink-0"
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
                      className="max-w-full px-3 py-1.5 text-xs font-medium text-[var(--site-primary)] bg-[var(--site-primary-soft)] border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft-strong)] text-center leading-snug transition-colors"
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
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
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
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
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
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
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

                  {/* Customizable Footer Text & Contact Info */}
                  {(() => {
                    const defaultCopyrightText =
                      isPersonalSite && teacherSiteConfig
                        ? `${teacherSiteConfig.ownerName} 老師個人教學空間 · 資料儲存於教師專屬 Google Sheet`
                        : `© ${new Date().getFullYear()} pes 版權所有 · All Rights Reserved.`;
                    const defaultContactEmailText = isPersonalSite
                      ? ''
                      : 'pes@hmes.tp.edu.tw';

                    const autoFooterTitle = [
                      settingsDraft.siteTitle,
                      settingsDraft.siteSubtitle,
                    ]
                      .filter(Boolean)
                      .join(' | ');
                    const previewFooterTitle =
                      settingsDraft.footerTitle !== undefined
                        ? settingsDraft.footerTitle.trim()
                        : autoFooterTitle;
                    const copyrightValue =
                      settingsDraft.footerCopyright !== undefined
                        ? settingsDraft.footerCopyright
                        : defaultCopyrightText;
                    const emailValue =
                      settingsDraft.footerContactEmail !== undefined
                        ? settingsDraft.footerContactEmail
                        : defaultContactEmailText;
                    const extraValue = settingsDraft.footerExtraNote ?? '';

                    const previewFooterTitleColor = normalizeHexColor(
                      settingsDraft.footerTitleColor,
                      '',
                    );
                    const hasVisibleFooterTitle = Boolean(
                      stripRichInlineText(previewFooterTitle).trim(),
                    );
                    const hasVisibleCopyright = Boolean(
                      stripRichInlineText(copyrightValue).trim(),
                    );
                    const hasVisibleExtra = Boolean(
                      stripRichInlineText(extraValue).trim(),
                    );
                    const FOOTER_TITLE_COLOR_PRESETS: ReadonlyArray<{
                      name: string;
                      hex: string;
                    }> = [
                      {name: '學院深藍', hex: '#1E3A8A'},
                      {name: '森林墨綠', hex: '#14532D'},
                      {name: '青瓷深青', hex: '#115E59'},
                      {name: '赭石赤陶', hex: '#9A3412'},
                      {name: '暖金琥珀', hex: '#B45309'},
                      {name: '酒紅磚紅', hex: '#9F1239'},
                      {name: '炭墨深灰', hex: '#1C1917'},
                      {name: '柔白高亮', hex: '#F8FAFC'},
                    ];

                    return (
                      <div
                        id="site-footer-settings-section"
                        className="pt-3 border-t border-stone-100 space-y-3 scroll-mt-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                              <Edit3 className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                              <span>頁尾文字與聯絡資訊設定</span>
                            </div>
                            <p className="text-[11px] text-stone-500 mt-0.5">
                              反白選取任意文字後，可單獨設定「字色、底色、粗體、斜體、底線、刪除線」；支援即時預覽並同步至正式網站。
                            </p>
                          </div>
                        </div>

                        {/* Live Footer Preview */}
                        <div
                          style={{
                            backgroundColor: draftTemplateDef.surface,
                            borderColor: draftTemplateDef.border,
                            color: draftTemplateDef.inkMuted,
                          }}
                          className="p-3 border rounded-lg space-y-1 text-xs transition-colors"
                        >
                          <div className="text-[10px] font-mono-tabular uppercase tracking-wider opacity-75 mb-1">
                            頁尾文字即時預覽
                          </div>
                          {hasVisibleFooterTitle ? (
                            <div
                              style={{
                                color:
                                  previewFooterTitleColor ||
                                  draftTemplateDef.ink,
                              }}
                              className="font-editorial text-sm font-semibold break-words transition-colors"
                            >
                              <RichInlineText
                                value={previewFooterTitle}
                                multiline={false}
                              />
                            </div>
                          ) : (
                            <div className="text-[11px] italic opacity-65">
                              （頁尾主標題已隱藏）
                            </div>
                          )}
                          {(hasVisibleCopyright || emailValue.trim()) && (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              {hasVisibleCopyright && (
                                <span>
                                  <RichInlineText
                                    value={copyrightValue}
                                    multiline={false}
                                  />
                                </span>
                              )}
                              {hasVisibleCopyright && emailValue.trim() && (
                                <span aria-hidden="true" className="opacity-45">
                                  |
                                </span>
                              )}
                              {emailValue.trim() && (
                                <span>
                                  {emailValue.includes('@')
                                    ? `聯絡信箱：${emailValue.trim()}`
                                    : emailValue.trim()}
                                </span>
                              )}
                            </div>
                          )}
                          {hasVisibleExtra && (
                            <div className="text-xs leading-relaxed pt-0.5 break-words">
                              <RichInlineText
                                value={extraValue}
                                multiline={true}
                              />
                            </div>
                          )}
                        </div>

                        {/* Footer Title */}
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                            <label
                              htmlFor="footer-title-input"
                              className="text-xs font-medium text-stone-700"
                            >
                              頁尾標題列（留空欄位時自動同步「網站主標題 | 副標題」）
                            </label>
                            <div className="flex items-center gap-1.5">
                              {settingsDraft.footerTitle === undefined &&
                                autoFooterTitle && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateFooterDraft({
                                        footerTitle: autoFooterTitle,
                                      })
                                    }
                                    className="px-2 py-0.5 text-[11px] font-medium text-[var(--site-primary)] bg-[var(--site-primary-soft)] rounded hover:opacity-85"
                                  >
                                    帶入目前標題微調／上色
                                  </button>
                                )}
                              {settingsDraft.footerTitle !== '' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateFooterDraft({footerTitle: ''})
                                  }
                                  className="px-2 py-0.5 text-[11px] font-medium text-stone-600 bg-stone-100 rounded hover:bg-stone-200"
                                >
                                  清空隱藏
                                </button>
                              )}
                              {settingsDraft.footerTitle !== undefined && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateFooterDraft({footerTitle: undefined})
                                  }
                                  className="px-2 py-0.5 text-[11px] font-medium text-stone-600 bg-stone-100 rounded hover:bg-stone-200"
                                >
                                  恢復自動同步
                                </button>
                              )}
                            </div>
                          </div>
                          <InlineRichTextInput
                            id="footer-title-input"
                            ariaLabel="頁尾標題列"
                            multiline={false}
                            maxLength={4000}
                            value={settingsDraft.footerTitle ?? ''}
                            onChange={(nextHtml) =>
                              updateFooterDraft({footerTitle: nextHtml})
                            }
                            baseTextColor={
                              previewFooterTitleColor || draftTemplateDef.ink
                            }
                            surfaceBgColor={draftTemplateDef.surface}
                            placeholder={
                              settingsDraft.footerTitle === ''
                                ? '已設為隱藏（輸入文字即可重新顯示，或點上方恢復自動同步）'
                                : `自動同步：${autoFooterTitle || '網站主標題'}`
                            }
                          />
                        </div>

                        {/* Footer Title Text Color */}
                        <div className="p-3 bg-[#FBF9F5] border border-stone-200 rounded-lg space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-medium text-stone-800 flex items-center gap-1.5">
                              <Palette className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                              <span>頁尾標題整行預設顏色（單字樣式會優先覆蓋）</span>
                              <span className="text-[11px] font-mono-tabular text-stone-500">
                                {previewFooterTitleColor
                                  ? previewFooterTitleColor
                                  : '模板預設'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  applyDraftFooterTitleColor(draftPrimaryColor)
                                }
                                className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                                  previewFooterTitleColor === draftPrimaryColor
                                    ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)]'
                                    : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                                }`}
                              >
                                跟隨品牌主題色
                              </button>
                              {previewFooterTitleColor && (
                                <button
                                  type="button"
                                  onClick={() => applyDraftFooterTitleColor('')}
                                  className="px-2 py-0.5 text-[11px] font-medium text-stone-600 bg-stone-100 rounded hover:bg-stone-200"
                                >
                                  恢復模板預設
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {FOOTER_TITLE_COLOR_PRESETS.map((preset) => {
                              const isSelected =
                                previewFooterTitleColor === preset.hex;
                              return (
                                <button
                                  key={preset.hex}
                                  type="button"
                                  title={`${preset.name} (${preset.hex})`}
                                  onClick={() =>
                                    applyDraftFooterTitleColor(preset.hex)
                                  }
                                  className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] rounded-md border transition-colors ${
                                    isSelected
                                      ? 'border-stone-900 bg-white font-semibold text-stone-950 shadow-2xs'
                                      : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                                  }`}
                                >
                                  <span
                                    className="w-3 h-3 rounded-full border border-stone-300 shrink-0"
                                    style={{backgroundColor: preset.hex}}
                                  />
                                  <span>{preset.name}</span>
                                </button>
                              );
                            })}

                            <label className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] bg-white border border-stone-300 rounded-md cursor-pointer hover:border-stone-400">
                              <input
                                type="color"
                                aria-label="自訂頁尾標題顏色"
                                value={
                                  previewFooterTitleColor ||
                                  draftTemplateDef.ink
                                }
                                onChange={(e) =>
                                  applyDraftFooterTitleColor(e.target.value)
                                }
                                className="w-5 h-5 p-0 border-0 bg-transparent cursor-pointer"
                              />
                              <span className="text-stone-700 font-medium">
                                自訂色盤
                              </span>
                            </label>

                            <input
                              type="text"
                              aria-label="頁尾標題顏色色碼"
                              maxLength={7}
                              value={footerTitleColorHexInput}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setFooterTitleColorHexInput(raw);
                                if (raw.trim() === '') {
                                  applyDraftFooterTitleColor('', false);
                                } else {
                                  const valid = normalizeHexColor(raw, '');
                                  if (valid) {
                                    applyDraftFooterTitleColor(valid, false);
                                  }
                                }
                              }}
                              placeholder="#1E3A8A"
                              className="w-24 px-2 py-1 text-xs font-mono-tabular bg-white border border-stone-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                            />
                          </div>
                        </div>

                        {/* Footer Copyright / Notice */}
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                            <label
                              htmlFor="footer-copyright-input"
                              className="text-xs font-medium text-stone-700"
                            >
                              版權／頁尾說明文字
                            </label>
                            <div className="flex items-center gap-1.5">
                              {(hasVisibleCopyright || copyrightValue !== '') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateFooterDraft({footerCopyright: ''})
                                  }
                                  className="px-2 py-0.5 text-[11px] font-medium text-stone-600 bg-stone-100 rounded hover:bg-stone-200"
                                >
                                  清空隱藏
                                </button>
                              )}
                              {settingsDraft.footerCopyright !== undefined && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateFooterDraft({
                                      footerCopyright: undefined,
                                    })
                                  }
                                  className="px-2 py-0.5 text-[11px] font-medium text-stone-600 bg-stone-100 rounded hover:bg-stone-200"
                                >
                                  恢復預設
                                </button>
                              )}
                            </div>
                          </div>
                          <InlineRichTextInput
                            id="footer-copyright-input"
                            ariaLabel="版權或頁尾說明文字"
                            multiline={false}
                            maxLength={4000}
                            value={copyrightValue}
                            onChange={(nextHtml) =>
                              updateFooterDraft({footerCopyright: nextHtml})
                            }
                            baseTextColor={draftTemplateDef.inkMuted}
                            surfaceBgColor={draftTemplateDef.surface}
                            placeholder="留空即不顯示版權或說明列"
                          />
                        </div>

                        {/* Footer Contact Email / Text */}
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                            <label
                              htmlFor="footer-email-input"
                              className="text-xs font-medium text-stone-700"
                            >
                              聯絡信箱或聯絡資訊（輸入 Email 自動加上「聯絡信箱：」連結）
                            </label>
                            <div className="flex items-center gap-1.5">
                              {emailValue !== '' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateFooterDraft({footerContactEmail: ''})
                                  }
                                  className="px-2 py-0.5 text-[11px] font-medium text-stone-600 bg-stone-100 rounded hover:bg-stone-200"
                                >
                                  清空隱藏
                                </button>
                              )}
                              {settingsDraft.footerContactEmail !== undefined &&
                                defaultContactEmailText && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateFooterDraft({
                                        footerContactEmail: undefined,
                                      })
                                    }
                                    className="px-2 py-0.5 text-[11px] font-medium text-stone-600 bg-stone-100 rounded hover:bg-stone-200"
                                  >
                                    恢復預設
                                  </button>
                                )}
                            </div>
                          </div>
                          <input
                            id="footer-email-input"
                            type="text"
                            maxLength={160}
                            value={emailValue}
                            onChange={(e) =>
                              updateFooterDraft({
                                footerContactEmail: e.target.value,
                              })
                            }
                            placeholder="例如：pes@hmes.tp.edu.tw（留空即隱藏）"
                            className="w-full px-3.5 py-2 text-base sm:text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                          />
                        </div>

                        {/* Footer Extra Note */}
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                            <label
                              htmlFor="footer-extra-input"
                              className="text-xs font-medium text-stone-700"
                            >
                              頁尾補充文字（加字／自訂附註，可換行）
                            </label>
                            {hasVisibleExtra && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateFooterDraft({footerExtraNote: ''})
                                }
                                className="px-2 py-0.5 text-[11px] font-medium text-stone-600 bg-stone-100 rounded hover:bg-stone-200"
                              >
                                清空
                              </button>
                            )}
                          </div>
                          <InlineRichTextInput
                            id="footer-extra-input"
                            ariaLabel="頁尾補充文字"
                            multiline={true}
                            maxLength={6000}
                            value={extraValue}
                            onChange={(nextHtml) =>
                              updateFooterDraft({footerExtraNote: nextHtml})
                            }
                            baseTextColor={draftTemplateDef.inkMuted}
                            surfaceBgColor={draftTemplateDef.surface}
                            placeholder="選填：輸入想額外顯示在頁尾的補充文字、分機、研究室或歡迎詞..."
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-stone-500">
                            修改完成後點擊右側按鈕即可立即更新頁尾文字。
                          </span>
                          <button
                            type="button"
                            disabled={isSavingSettings}
                            onClick={() => void handleApplySiteSettings()}
                            className="px-3.5 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                          >
                            <Save className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {isSavingSettings ? '儲存同步中...' : '儲存頁尾與網站設定'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Whole-Website Visual Template Selector */}
                  <div className="pt-3 border-t border-stone-100 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                          <LayoutTemplate className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                          <span>網頁整體風格模板（siteTemplate）</span>
                        </div>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          一次切換全站背景色系、字型、首頁看板與卡片框線圓角，點選即可在背景即時預覽效果。
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#F7F4EE] border border-stone-200 rounded-md text-[11px] font-medium text-stone-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={pairTemplateColor}
                          onChange={(e) => setPairTemplateColor(e.target.checked)}
                          className="rounded border-stone-300 accent-[var(--site-primary)]"
                        />
                        <span>切換模板時自動搭配推薦主題色</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {SITE_TEMPLATE_OPTIONS.map((tpl) => {
                        const isSelected = draftSiteTemplate === tpl.id;
                        const accentColor = pairTemplateColor
                          ? tpl.recommendedColor
                          : draftPrimaryColor;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => applyDraftSiteTemplate(tpl.id)}
                            className={`text-left rounded-xl border p-3 transition-all touch-manipulation active:scale-[0.99] flex flex-col gap-2.5 ${
                              isSelected
                                ? 'bg-[var(--site-primary-soft)] border-[var(--site-primary)] ring-2 ring-[var(--site-primary-ring)] shadow-xs'
                                : 'bg-white border-stone-200 hover:border-stone-400'
                            }`}
                          >
                            {/* Miniature Live Website Wireframe Preview */}
                            <div
                              className="w-full h-24 p-2 flex flex-col justify-between overflow-hidden border transition-colors"
                              style={{
                                backgroundColor: tpl.bg,
                                borderColor: tpl.border,
                                borderRadius: tpl.panelRadius,
                              }}
                            >
                              {/* Mini Header Bar */}
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                                    style={{backgroundColor: accentColor}}
                                  />
                                  <span
                                    className="text-[10px] font-bold truncate"
                                    style={{
                                      color: tpl.ink,
                                      fontFamily: tpl.fontDisplay,
                                    }}
                                  >
                                    {settingsDraft.siteTitle || '我的數學期刊'}
                                  </span>
                                </div>
                                <span
                                  className="px-1.5 py-0.5 text-[8px] font-semibold shrink-0 rounded-xs"
                                  style={{
                                    backgroundColor: accentColor,
                                    color: '#FFFFFF',
                                  }}
                                >
                                  專欄
                                </span>
                              </div>

                              {/* Mini Hero + 2 Cards Row */}
                              <div className="grid grid-cols-3 gap-1.5 items-stretch">
                                <div
                                  className="col-span-1 p-1.5 border flex flex-col justify-center"
                                  style={{
                                    background: tpl.heroBg,
                                    borderColor: tpl.border,
                                    borderRadius: tpl.cardRadius,
                                  }}
                                >
                                  <div
                                    className="h-1 w-4/5 rounded-xs mb-1"
                                    style={{backgroundColor: tpl.ink}}
                                  />
                                  <div
                                    className="h-1 w-3/5 rounded-xs opacity-60"
                                    style={{backgroundColor: tpl.inkMuted}}
                                  />
                                </div>

                                {[0, 1].map((cardIdx) => (
                                  <div
                                    key={cardIdx}
                                    className="col-span-1 overflow-hidden border flex flex-col"
                                    style={{
                                      backgroundColor: tpl.surface,
                                      borderColor: tpl.cardBorder,
                                      borderRadius: tpl.cardRadius,
                                    }}
                                  >
                                    {tpl.cardAccentHeight !== '0px' && (
                                      <div
                                        style={{
                                          height: '3px',
                                          backgroundColor: accentColor,
                                        }}
                                      />
                                    )}
                                    <div className="p-1.5 space-y-1">
                                      <div
                                        className="h-1 w-3/4 rounded-xs"
                                        style={{backgroundColor: tpl.ink}}
                                      />
                                      <div
                                        className="h-1 w-1/2 rounded-xs opacity-60"
                                        style={{backgroundColor: tpl.inkMuted}}
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Template Metadata */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-bold text-stone-900">
                                    {tpl.name}
                                  </span>
                                  <span
                                    className="px-1.5 py-0.5 text-[10px] font-medium rounded border"
                                    style={{
                                      backgroundColor: tpl.surfaceAlt,
                                      borderColor: tpl.border,
                                      color: tpl.inkSecondary,
                                    }}
                                  >
                                    {tpl.badge}
                                  </span>
                                </div>
                                <p className="text-[11px] text-stone-600 leading-snug mt-1">
                                  {tpl.description}
                                </p>
                              </div>
                              <span
                                className={`w-5 h-5 rounded-full border shrink-0 flex items-center justify-center mt-0.5 ${
                                  isSelected
                                    ? 'bg-[var(--site-primary)] border-[var(--site-primary)] text-[var(--site-primary-contrast)]'
                                    : 'bg-white border-stone-300 text-transparent'
                                }`}
                              >
                                <Check className="w-3 h-3" />
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="px-3 py-2.5 bg-[#F7F4EE] border border-stone-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="text-[11px] text-stone-700 flex flex-wrap items-center gap-1.5">
                        <span>目前預覽模板：</span>
                        <span className="px-2 py-0.5 rounded bg-white border border-stone-200 font-semibold text-stone-900">
                          {draftTemplateDef.name}（{draftTemplateDef.badge}）
                        </span>
                        {hasUnsavedTemplateChange || hasUnsavedColorChange ? (
                          <span className="font-semibold text-amber-800">
                            · 即時預覽中（尚未儲存）
                          </span>
                        ) : (
                          <span className="font-medium text-emerald-800">
                            · 已與目前網站同步
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isSavingSettings}
                        onClick={() => void handleApplySiteSettings()}
                        style={{
                          backgroundColor: draftThemeTokens.primary,
                          color: draftThemeTokens.contrastText,
                        }}
                        className="w-full sm:w-auto px-3.5 py-2 text-xs font-semibold rounded-lg hover:opacity-90 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 transition-opacity touch-manipulation shrink-0 shadow-2xs"
                      >
                        <Save className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isSavingSettings
                            ? '套用模板中...'
                            : hasUnsavedTemplateChange || hasUnsavedColorChange
                              ? '套用並儲存此模板'
                              : '重新同步此模板'}
                        </span>
                      </button>
                    </div>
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
                          點選色票或調色盤即可即時預覽全站導覽欄、按鈕與連結色調，確認後點擊儲存立即同步上線。
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => applyDraftPrimaryColor(DEFAULT_SITE_PRIMARY_COLOR)}
                        className="px-2.5 py-1.5 text-[11px] font-medium text-stone-600 bg-[#F7F4EE] border border-stone-200 rounded-md hover:text-stone-900 hover:border-stone-300 inline-flex items-center gap-1 transition-colors touch-manipulation"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>重設預設 ({DEFAULT_SITE_PRIMARY_COLOR})</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {SITE_PRIMARY_COLOR_PRESETS.map((preset) => {
                        const isSelected = draftPrimaryColor === preset.hex;
                        const presetTokens = deriveSiteThemeTokens(preset.hex);
                        return (
                          <button
                            key={preset.hex}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => applyDraftPrimaryColor(preset.hex)}
                            className={`px-2.5 py-2 rounded-lg border text-left flex items-center gap-2 transition-all touch-manipulation active:scale-[0.98] ${
                              isSelected
                                ? 'bg-[var(--site-primary-soft)] border-[var(--site-primary)] ring-2 ring-[var(--site-primary-ring)] font-semibold text-stone-950 shadow-2xs'
                                : 'bg-white border-stone-200 hover:border-stone-400 text-stone-700'
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded-md border border-black/15 shrink-0 flex items-center justify-center"
                              style={{
                                backgroundColor: preset.hex,
                                color: presetTokens.contrastText,
                              }}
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
                      <div className="relative inline-flex items-center gap-2 px-3 py-2 bg-white border border-stone-300 rounded-lg hover:border-[var(--site-primary-border)] transition-colors touch-manipulation select-none">
                        <span
                          aria-hidden="true"
                          className="w-5 h-5 rounded border border-black/15 shrink-0"
                          style={{backgroundColor: draftPrimaryColor}}
                        />
                        <span className="text-xs font-medium text-stone-700">
                          自訂調色盤
                        </span>
                        <input
                          type="color"
                          aria-label="選擇品牌主題主色"
                          value={draftPrimaryColor}
                          onInput={(e) => {
                            const val = (e.target as HTMLInputElement).value;
                            applyDraftPrimaryColor(val);
                          }}
                          onChange={(e) => {
                            applyDraftPrimaryColor(e.target.value);
                          }}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                      </div>

                      <input
                        id="site-primary-color-hex"
                        type="text"
                        value={colorHexInput}
                        maxLength={7}
                        placeholder="#1E3A8A"
                        onChange={(e) => {
                          const raw = e.target.value.toUpperCase();
                          setColorHexInput(raw);
                          const candidate = raw.trim().startsWith('#')
                            ? raw.trim()
                            : `#${raw.trim()}`;
                          if (/^#[0-9A-F]{6}$/.test(candidate)) {
                            applyDraftPrimaryColor(candidate, false);
                          }
                        }}
                        onBlur={() => {
                          const candidate = colorHexInput.trim().startsWith('#')
                            ? colorHexInput.trim()
                            : `#${colorHexInput.trim()}`;
                          const normalized = normalizeHexColor(
                            candidate,
                            draftPrimaryColor,
                          );
                          applyDraftPrimaryColor(normalized);
                        }}
                        className="w-28 px-3 py-2 text-xs font-mono-tabular font-semibold text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                      />

                      <div className="flex-1 min-w-[200px] px-3 py-2 bg-[#F7F4EE] border border-stone-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <span
                            className="px-2 py-1 rounded-md font-semibold transition-colors"
                            style={{
                              backgroundColor: draftThemeTokens.primary,
                              color: draftThemeTokens.contrastText,
                            }}
                          >
                            導覽欄選中項目
                          </span>
                          <span
                            className="px-2 py-1 rounded-md font-medium border transition-colors"
                            style={{
                              backgroundColor: draftThemeTokens.soft,
                              color: draftThemeTokens.primary,
                              borderColor: draftThemeTokens.border,
                            }}
                          >
                            次要標籤
                          </span>
                        </div>
                        <span
                          className="px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors"
                          style={{
                            backgroundColor: draftThemeTokens.primary,
                            color: draftThemeTokens.contrastText,
                          }}
                        >
                          主要按鈕預覽
                        </span>
                      </div>
                    </div>

                    <div className="px-3 py-2.5 bg-[#F7F4EE] border border-stone-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="text-[11px] text-stone-700 flex flex-wrap items-center gap-1.5">
                        <span>目前預覽色碼：</span>
                        <code className="px-1.5 py-0.5 rounded bg-white border border-stone-200 font-mono-tabular font-semibold text-stone-900">
                          {draftPrimaryColor}
                        </code>
                        {hasUnsavedColorChange ? (
                          <span className="font-semibold text-amber-800">
                            · 即時預覽中（尚未儲存）
                          </span>
                        ) : (
                          <span className="font-medium text-emerald-800">
                            · 已與目前網站同步
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isSavingSettings}
                        onClick={() => void handleApplySiteSettings()}
                        style={{
                          backgroundColor: draftThemeTokens.primary,
                          color: draftThemeTokens.contrastText,
                        }}
                        className="w-full sm:w-auto px-3.5 py-2 text-xs font-semibold rounded-lg hover:opacity-90 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 transition-opacity touch-manipulation shrink-0 shadow-2xs"
                      >
                        <Save className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isSavingSettings
                            ? '儲存主色中...'
                            : hasUnsavedColorChange
                              ? '套用並儲存此主色'
                              : '重新同步此主色'}
                        </span>
                      </button>
                    </div>

                    {settingsStatusMsg && (
                      <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>{settingsStatusMsg}</span>
                      </div>
                    )}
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
                      className="mt-0.5 rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)] focus:ring-[var(--site-primary)]"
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
                      className="mt-0.5 rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)] focus:ring-[var(--site-primary)]"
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
                      <Lock className="w-3.5 h-3.5 text-[var(--site-primary)]" />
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
                            className="mt-0.5 rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)]"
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
                            className="mt-0.5 rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)]"
                          />
                          <span>
                            <strong className="text-stone-900 block">
                              班網（預設開啟）
                            </strong>
                            聯絡簿、最新消息、行事曆與檔案下載。
                          </span>
                        </label>

                        <label className="p-3 bg-[#F7F4EE] border border-[var(--site-primary-border)] rounded-lg flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={channelsDraft.meetings}
                            onChange={(e) =>
                              setChannelsDraft((prev) => ({
                                ...prev,
                                meetings: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)]"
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
                            className="mt-0.5 rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)]"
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
                            className="mt-0.5 rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)]"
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
                          <Lock className="w-3 h-3 text-[var(--site-primary)]" />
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

                          <label className="p-3 bg-white border border-stone-200 rounded-lg text-xs text-stone-700 flex items-start gap-2 cursor-pointer hover:border-[var(--site-primary-border)]">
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
                              className="mt-0.5 rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)] focus:ring-[var(--site-primary)]"
                            />
                            <span>
                              <strong className="text-stone-900 block">
                                鎖定「403 班級網站」入口
                              </strong>
                              須登入 Google 帳號方可進入 403 互動聯絡簿與班網。
                            </span>
                          </label>

                          <label className="p-3 bg-white border border-stone-200 rounded-lg text-xs text-stone-700 flex items-start gap-2 cursor-pointer hover:border-[var(--site-primary-border)]">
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
                              className="mt-0.5 rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)] focus:ring-[var(--site-primary)]"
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
                                ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)]'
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
                      className="w-full sm:w-auto max-w-full px-4 py-2.5 sm:py-2 text-xs font-medium text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] inline-flex items-center justify-center gap-1.5 transition-colors text-center leading-snug"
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
                  <Database className="w-4 h-4 text-[var(--site-primary)]" />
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
                        <td className="py-2.5 px-3 font-semibold text-[var(--site-primary)]">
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

                  <label className="px-4 py-2 text-xs font-medium text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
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
                  <FolderGit2 className="w-4 h-4 text-[var(--site-primary)]" />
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
                        className="text-[var(--site-primary)] hover:underline"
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
                  <FileText className="w-4 h-4 text-[var(--site-primary)]" />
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
                  defaultOpenForm={false}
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
