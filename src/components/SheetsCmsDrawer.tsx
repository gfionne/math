import React, {useEffect, useState} from 'react';
import {User} from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Edit3,
  ExternalLink,
  FilePlus2,
  Globe,
  LayoutTemplate,
  Loader2,
  Lock,
  LogOut,
  Mic,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Sheet,
  ShieldCheck,
  Type,
  UserCheck,
  X,
  CalendarCheck,
} from 'lucide-react';
import {
  DEFAULT_SITE_PRIMARY_COLOR,
  DEFAULT_SITE_TEMPLATE,
  deriveSiteThemeTokens,
  getSiteTemplateDefinition,
  normalizeHexColor,
  normalizeSiteTemplate,
  SITE_PRIMARY_COLOR_PRESETS,
  SITE_TEMPLATE_OPTIONS,
} from '../config/siteConfig';
import {isAssessmentTabName} from '../services/assessmentDb';
import {isClassBoardTabName} from '../services/classBoardDb';
import {isSignatureTabName} from '../services/signatureStorage';
import {DEFAULT_TEACHER_SITE_CHANNELS} from '../services/teacherSitesDb';
import {CATEGORY_OPTIONS} from '../data/seedPosts';
import {parseCategories} from '../utils/postFormatting';
import {extractSpreadsheetId} from '../services/sheetsDb';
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
import {stripRichInlineText} from '../utils/richInlineText';
import {
  TeacherSiteApplyPanel,
  TeacherSiteRequestSubmitInput,
} from './TeacherSiteApplyPanel';

export type DrawerTab = 'sheets' | 'settings' | 'teacher-site';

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
  // Site Settings
  siteSettings: SiteSettings;
  onPreviewPrimaryColor?: (hex: string | null) => void;
  onPreviewSiteTemplate?: (templateId: SiteTemplateId | null) => void;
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
  onOpenSchoolAccess?: () => void;
  disableEscapeClose?: boolean;
}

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
  siteSettings,
  onPreviewPrimaryColor,
  onPreviewSiteTemplate,
  onPreviewFooterDraft,
  onSaveSiteSettings,
  onSyncSettingsToSheet,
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
  onOpenSchoolAccess,
  disableEscapeClose = false,
}) => {
  const canUseAdminCmsTabs = Boolean(
    canManageCurrentSite || canEditCurrentSiteSheets,
  );
  const canShowTeacherSheetsTab = Boolean(mySite);
  const canShowSheetsTab = canUseAdminCmsTabs || canShowTeacherSheetsTab;
  const [activeTab, setActiveTab] = useState<DrawerTab>(initialTab);
  const [footerOpen, setFooterOpen] = useState(
    () => !isPersonalSite || focusSection === 'footer',
  );
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [sheetInput, setSheetInput] = useState('');
  const [publicTabInput, setPublicTabInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [connectingMode, setConnectingMode] = useState<'api' | 'public' | null>(
    null,
  );
  const [sheetActionError, setSheetActionError] = useState<string | null>(null);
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
  }, [isOpen, serializedSiteSettings, siteSettings]);

  useEffect(() => {
    if (!isOpen) {
      onPreviewPrimaryColor?.(null);
      onPreviewSiteTemplate?.(null);
      onPreviewFooterDraft?.(null);
    }
  }, [
    isOpen,
    onPreviewPrimaryColor,
    onPreviewSiteTemplate,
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
    if (!isOpen) return;
    if (!isPersonalSite || focusSection === 'footer') {
      setFooterOpen(true);
    }
  }, [isOpen, isPersonalSite, focusSection]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'settings' || focusSection !== 'footer') return;
    setFooterOpen(true);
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

  const personalSiteShareUrl =
    isPersonalSite && activeSiteSlug
      ? `${window.location.origin}${window.location.pathname}?site=${encodeURIComponent(
          activeSiteSlug,
        )}`
      : '';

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
              {isPersonalSite
                ? '我的網站設定'
                : canUseAdminCmsTabs
                  ? '管理後台與工具中心'
                  : '個人網站與功能後台'}
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              {isPersonalSite
                ? '網站名稱外觀、顯示頻道與試算表連線'
                : canUseAdminCmsTabs
                  ? '試算表同步、網站外觀設定、會議／QR 管理與網站審核'
                  : '管理個人教學網站申請與會議簽到'}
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

        {/* Consolidated Quick Actions Toolbar */}
        {(() => {
          const showAuthSheetBtn = canManageCurrentSite && !hasAccessToken;
          const showMeetingsBtn = Boolean(
            isMeetingsEnabled && onOpenMeetingCheckin,
          );
          const showAudioBtn = Boolean(isTeacherAdmin && onOpenAudioOrganizer);
          const showAdminAuditBtn = Boolean(
            !isPersonalSite && isTeacherAdmin && onOpenAdminSiteRequests,
          );
          const showMySiteBtn = Boolean(
            !isPersonalSite && mySite && onOpenMySite,
          );
          const hasDesktopAction =
            showAuthSheetBtn ||
            showMeetingsBtn ||
            showAudioBtn ||
            showAdminAuditBtn ||
            showMySiteBtn;

          if (!hasDesktopAction && !onOpenSchoolAccess) return null;

          return (
            <div
              className={`px-4 sm:px-6 py-2.5 bg-white border-b border-stone-200 flex flex-wrap items-center gap-2 shrink-0 ${
                !hasDesktopAction ? 'md:hidden' : ''
              }`}
            >
              {showAuthSheetBtn && (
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

              {showMeetingsBtn && onOpenMeetingCheckin && (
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

              {showAudioBtn && onOpenAudioOrganizer && (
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

              {showAdminAuditBtn && onOpenAdminSiteRequests && (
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

              {showMySiteBtn && mySite && onOpenMySite && (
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
                  className="md:hidden px-3 py-1.5 text-xs font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>帳號與權限</span>
                </button>
              )}
            </div>
          );
        })()}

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
                onClick={() => setActiveTab('settings')}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'settings'
                    ? 'bg-white text-stone-950 border border-stone-200 shadow-xs'
                    : 'text-stone-600 hover:text-stone-950'
                }`}
              >
                <Type className="w-3.5 h-3.5" />
                <span>網站外觀與標題</span>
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
            <div className="space-y-4">
              {/* Google Account Auth */}
              <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-editorial text-base font-semibold text-stone-900">
                      {isPersonalSite ? 'Google 帳號授權' : '01. Google 帳號授權'}
                    </h3>
                    <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                      {isPersonalSite
                        ? '授權後即可新增或編修網站文章與內容。'
                        : '授權後即可即時新增、編修或刪除雲端試算表資料與附件。'}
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
              </section>

              {/* Active Sheet Status & Advanced Switch/Create */}
              <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-editorial text-base font-semibold text-stone-900">
                      {isPersonalSite
                        ? '雲端試算表來源'
                        : '02. 雲端試算表資料來源'}
                    </h3>
                    <p className="text-xs text-stone-600 mt-0.5">
                      目前連線：
                      <strong className="text-stone-950 ml-1">
                        {dataSourceMode === 'sheets-api'
                          ? `${sheetMeta?.title || activeSpreadsheetId}`
                          : dataSourceMode === 'sheets-public'
                            ? `公開試算表 (${activeSpreadsheetId})`
                            : '內建資料庫'}
                      </strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {(dataSourceMode === 'sheets-api' ||
                      dataSourceMode === 'sheets-public') && (
                      <button
                        type="button"
                        onClick={onRefreshSync}
                        disabled={isSyncing}
                        className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            isSyncing ? 'animate-spin' : ''
                          }`}
                        />
                        <span>重新同步</span>
                      </button>
                    )}
                    {activeSpreadsheetId && (
                      <a
                        href={`https://docs.google.com/spreadsheets/d/${activeSpreadsheetId}/edit`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 text-xs font-medium text-[var(--site-primary)] bg-[var(--site-primary-soft)] border border-[var(--site-primary-border)] rounded-lg hover:opacity-90 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <span>開啟試算表</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>

                {(() => {
                  const postTabs =
                    sheetMeta?.tabs.filter(
                      (tab) =>
                        tab.title.toLowerCase() !== 'settings' &&
                        tab.title.toLowerCase() !== 'resources' &&
                        !isClassBoardTabName(tab.title) &&
                        !isAssessmentTabName(tab.title) &&
                        !isSignatureTabName(tab.title),
                    ) ?? [];
                  const shouldShowTabSwitcher =
                    canUseAdminCmsTabs &&
                    (!isPersonalSite ? postTabs.length > 0 : postTabs.length > 1);
                  if (!shouldShowTabSwitcher || !sheetMeta) return null;
                  return (
                    <div className="flex flex-wrap items-center gap-2 text-xs pt-2 border-t border-stone-100">
                      <span className="text-stone-500">文章分頁：</span>
                      {postTabs.map((tab) => (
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
                    </div>
                  );
                })()}

                {personalSiteShareUrl && (
                  <div className="p-3 bg-[#F7F4EE] border border-stone-200 rounded-lg flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-stone-500">
                        個人網站分享網址（學生／家長開啟即自動載入）
                      </div>
                      <div className="text-xs font-mono-tabular text-stone-800 truncate mt-0.5">
                        {personalSiteShareUrl}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(personalSiteShareUrl, 'share')}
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

                {/* Collapsible Advanced: Switch or Create Sheet */}
                <details className="pt-2 border-t border-stone-100 group">
                  <summary className="text-xs font-medium text-stone-600 hover:text-stone-900 cursor-pointer select-none py-1">
                    更換或建立其他 Google Sheet（進階）
                  </summary>
                  <div className="mt-3 space-y-3 pt-2">
                    {sheetActionError && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
                        {sheetActionError}
                      </div>
                    )}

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
                          工作表分頁名稱（選填）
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

                    {user && hasAccessToken && (
                      <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-stone-600">
                          在您的 Google 雲端硬碟建立標準格式新試算表：
                        </span>
                        <button
                          type="button"
                          onClick={() => onCreateNewSheet(false)}
                          className="px-3 py-1.5 text-xs font-medium text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                          <span>建立空白試算表</span>
                        </button>
                      </div>
                    )}
                  </div>
                </details>
              </section>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-6">
              <form
                onSubmit={handleApplySiteSettings}
                className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-5"
              >
                <div className="border-b border-stone-100 pb-3">
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    {isPersonalSite ? '網站基本與外觀設定' : '網站基本資訊與外觀'}
                  </h3>
                  <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                    {isPersonalSite
                      ? '編輯網站名稱、顯示頻道與風格配色，儲存後立即生效。'
                      : '調整網站名稱、頁尾資訊、風格模板與瀏覽權限，儲存後立即同步。'}
                  </p>
                </div>

                <div className="space-y-4">
                  <div
                    className={
                      isPersonalSite
                        ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5'
                        : 'space-y-4'
                    }
                  >
                    <div>
                      <label
                        htmlFor="site-title-input"
                        className="block text-xs font-medium text-stone-700 mb-1"
                      >
                        {isPersonalSite
                          ? '網站名稱'
                          : '網站主標題（瀏覽器分頁 & 導覽列 Logo）'}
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
                        placeholder="例如：○○老師教學網"
                        className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="site-subtitle-input"
                        className="block text-xs font-medium text-stone-700 mb-1"
                      >
                        {isPersonalSite ? '網站副標題' : '社群副標題 / 頁首小標'}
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
                        placeholder="例如：教學筆記與班級聯絡簿"
                        className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="hero-heading-input"
                      className="block text-xs font-medium text-stone-700 mb-1"
                    >
                      {isPersonalSite ? '首頁主標語' : '首頁主標語（Hero 大標題）'}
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
                      {isPersonalSite
                        ? '首頁簡介'
                        : '首頁簡介與 SEO 網頁描述（Meta Description）'}
                    </label>
                    <textarea
                      id="hero-desc-input"
                      rows={isPersonalSite ? 2 : 3}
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

                  {/* Personal Site Channel Toggles: Crisp compact grid directly after basic info */}
                  {isPersonalSite && (
                    <div className="pt-3 border-t border-stone-100 space-y-2.5">
                      <div className="text-xs font-semibold text-stone-900">
                        顯示頻道開關
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <label className="px-3 py-2.5 bg-white border border-stone-200 rounded-lg flex items-start gap-2.5 cursor-pointer hover:border-stone-300 transition-colors">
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
                              教學專欄
                            </strong>
                            <span className="text-[11px] text-stone-500">
                              教學文章與學習紀錄
                            </span>
                          </span>
                        </label>

                        <label className="px-3 py-2.5 bg-white border border-stone-200 rounded-lg flex items-start gap-2.5 cursor-pointer hover:border-stone-300 transition-colors">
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
                              班級聯絡網
                            </strong>
                            <span className="text-[11px] text-stone-500">
                              聯絡簿、消息與行事曆
                            </span>
                          </span>
                        </label>

                        <label className="px-3 py-2.5 bg-white border border-stone-200 rounded-lg flex items-start gap-2.5 cursor-pointer hover:border-stone-300 transition-colors">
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
                              會議簽到與紀錄
                            </strong>
                            <span className="text-[11px] text-stone-500">
                              學校日與會議 QR 簽到
                            </span>
                          </span>
                        </label>

                        <label className="px-3 py-2.5 bg-white border border-stone-200 rounded-lg flex items-start gap-2.5 cursor-pointer hover:border-stone-300 transition-colors">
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
                              教學資源與電子書
                            </strong>
                            <span className="text-[11px] text-stone-500">
                              資源清單與教材連結
                            </span>
                          </span>
                        </label>

                        <label className="px-3 py-2.5 bg-white border border-stone-200 rounded-lg flex items-start gap-2.5 cursor-pointer hover:border-stone-300 transition-colors">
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
                              學力檢測互動題庫
                            </strong>
                            <span className="text-[11px] text-stone-500">
                              線上測驗與題庫練習
                            </span>
                          </span>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Customizable Footer Text & Contact Info (Collapsible on Personal Site) */}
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
                    const copyrightValue =
                      settingsDraft.footerCopyright !== undefined
                        ? settingsDraft.footerCopyright
                        : defaultCopyrightText;
                    const emailValue =
                      settingsDraft.footerContactEmail !== undefined
                        ? settingsDraft.footerContactEmail
                        : defaultContactEmailText;
                    const extraValue = settingsDraft.footerExtraNote ?? '';

                    const hasVisibleCopyright = Boolean(
                      stripRichInlineText(copyrightValue).trim(),
                    );
                    const hasVisibleExtra = Boolean(
                      stripRichInlineText(extraValue).trim(),
                    );

                    const footerFields = (
                      <div className="space-y-3">
                        {/* Footer Title */}
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                            <label
                              htmlFor="footer-title-input"
                              className="text-xs font-medium text-stone-700"
                            >
                              頁尾標題列（留空自動同步網站標題）
                            </label>
                            <div className="flex items-center gap-1.5">
                              {settingsDraft.footerTitle !== '' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateFooterDraft({footerTitle: ''})
                                  }
                                  className="px-2 py-0.5 text-[11px] font-medium text-stone-600 bg-stone-100 rounded hover:bg-stone-200"
                                >
                                  隱藏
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
                                  恢復同步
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
                            baseTextColor={draftTemplateDef.ink}
                            surfaceBgColor={draftTemplateDef.surface}
                            placeholder={
                              settingsDraft.footerTitle === ''
                                ? '已設為隱藏'
                                : `自動同步：${autoFooterTitle || '網站主標題'}`
                            }
                          />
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
                                  隱藏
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
                              聯絡信箱或聯絡資訊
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
                                  清空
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
                            placeholder="例如：teacher@hmes.tp.edu.tw（留空即隱藏）"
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
                              頁尾補充文字（選填）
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
                            placeholder="選填：分機、研究室或歡迎詞..."
                          />
                        </div>
                      </div>
                    );

                    if (isPersonalSite) {
                      return (
                        <div
                          id="site-footer-settings-section"
                          className="pt-3 border-t border-stone-100 scroll-mt-4"
                        >
                          <button
                            type="button"
                            aria-expanded={footerOpen}
                            onClick={() => setFooterOpen((v) => !v)}
                            className="w-full flex items-center justify-between gap-2 py-1 text-left group"
                          >
                            <span className="text-xs font-semibold text-stone-800 group-hover:text-stone-950 flex items-center gap-1.5">
                              <Edit3 className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                              <span>頁尾文字與聯絡資訊（選填）</span>
                            </span>
                            <ChevronDown
                              className={`w-4 h-4 text-stone-400 transition-transform ${
                                footerOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                          {footerOpen && (
                            <div className="pt-3 space-y-3">{footerFields}</div>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div
                        id="site-footer-settings-section"
                        className="pt-3 border-t border-stone-100 space-y-3 scroll-mt-4"
                      >
                        <div>
                          <div className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                            <Edit3 className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                            <span>頁尾文字與聯絡資訊設定</span>
                          </div>
                          <p className="text-[11px] text-stone-500 mt-0.5">
                            修改後會即時呈現在下方頁尾，選取文字可設定顏色或粗體。
                          </p>
                        </div>
                        {footerFields}
                      </div>
                    );
                  })()}

                  {/* Whole-Website Visual Template Selector */}
                  <div className="pt-3 border-t border-stone-100 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                          <LayoutTemplate className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                          <span>
                            {isPersonalSite
                              ? '網頁風格模板'
                              : '網頁整體風格模板（siteTemplate）'}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          {isPersonalSite
                            ? '點選即可即時預覽全站版型與色系。'
                            : '一次切換全站背景色系、字型、首頁看板與卡片框線圓角，點選即可在背景即時預覽效果。'}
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
                          <span>
                            {isPersonalSite
                              ? '主題品牌色'
                              : '品牌主題主色（sitePrimaryColor）'}
                          </span>
                        </label>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          {isPersonalSite
                            ? '挑選按鈕與導覽列主題色，點選即可預覽。'
                            : '點選色票或調色盤即可即時預覽全站導覽欄、按鈕與連結色調，確認後點擊儲存立即同步上線。'}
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

                      <div className="text-xs text-stone-600 font-mono-tabular">
                        目前色碼：<strong className="text-stone-900">{draftPrimaryColor}</strong>
                        {(hasUnsavedTemplateChange || hasUnsavedColorChange) && (
                          <span className="ml-1.5 font-sans text-amber-800 font-medium">
                            （預覽中，請於最下方儲存）
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Advanced Settings: Collapsible for Personal Site, Expanded for Master Admin */}
                {isPersonalSite ? (
                  <div className="pt-3 border-t border-stone-100">
                    <button
                      type="button"
                      aria-expanded={advancedOpen}
                      onClick={() => setAdvancedOpen((v) => !v)}
                      className="w-full flex items-center justify-between gap-2 py-1 text-left group"
                    >
                      <span className="text-xs font-semibold text-stone-800 group-hover:text-stone-950 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                        <span>進階權限與標題設定（選填）</span>
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-stone-400 transition-transform ${
                          advancedOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {advancedOpen && (
                      <div className="pt-3 space-y-4">
                        <div className="space-y-2">
                          <div className="text-xs font-medium text-stone-700">
                            限定登入觀看的專欄分類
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
                                    const curr =
                                      settingsDraft.lockedCategories ?? [];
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
                        </div>

                        <div className="pt-2 border-t border-stone-100 space-y-2.5">
                          <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={settingsDraft.autoDynamicTitle}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  autoDynamicTitle: e.target.checked,
                                })
                              }
                              className="rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)]"
                            />
                            <span>閱讀文章時自動切換瀏覽器分頁標題</span>
                          </label>

                          <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={settingsDraft.autoTitleFromSheet}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  autoTitleFromSheet: e.target.checked,
                                })
                              }
                              className="rounded border-stone-300 accent-[var(--site-primary)] text-[var(--site-primary)]"
                            />
                            <span>從連線的 Google 試算表自動同步網站標題</span>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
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
                                  const curr =
                                    settingsDraft.lockedCategories ?? [];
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
                  </>
                )}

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
                        ? '儲存中...'
                        : isPersonalSite
                          ? '儲存網站設定'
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
                      <span>
                        {isPersonalSite
                          ? '同步至試算表'
                          : '同時寫入 Google Sheet（Settings 分頁）'}
                      </span>
                    </button>
                  )}
                </div>
              </form>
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
