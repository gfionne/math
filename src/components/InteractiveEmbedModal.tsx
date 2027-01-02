import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {User} from 'firebase/auth';
import {
  ArrowLeft,
  Code2,
  Download,
  ExternalLink,
  GraduationCap,
  MonitorPlay,
  Plus,
  QrCode,
  X,
} from 'lucide-react';
import {
  isScratchOrTurboWarpUrl,
  prepareInteractiveHtmlSrcDoc,
} from '../data/seedInteractiveTopics';
import {isClass403AdminEmail} from '../services/googleAuth';
import {
  createXimenCustomTab,
  deleteXimenCustomTab,
  reorderXimenCustomTabs,
  subscribeXimenCustomTabs,
  updateXimenCustomTab,
  UpsertXimenCustomTabInput,
  XimenCustomTab,
} from '../services/ximenCustomTabsDb';
import {XimenCustomTabEditorModal} from './XimenCustomTabView';
import {XimenGalleryPanel} from './XimenGalleryPanel';
import {
  ScratchShowcaseGrid,
  ScratchShowcaseItem,
} from './ScratchShowcaseGrid';

export type XimenBuiltInTab =
  | 'map'
  | 'gallery'
  | 'blocks'
  | 'naming'
  | 'supplement';
export type XimenScratchTab = XimenBuiltInTab | (string & {});
export type Class403Tab =
  | 'agenda'
  | 'news'
  | 'resources'
  | 'contact'
  | 'comments';
export type InteractiveStageTab = XimenScratchTab | Class403Tab;

const XIMEN_TABS: Array<{id: XimenBuiltInTab; label: string}> = [
  {id: 'map', label: '互動商圈地圖'},
  {id: 'gallery', label: '專案圖庫中心'},
  {id: 'blocks', label: 'Scratch 積木教學'},
  {id: 'naming', label: '命名規範與檢核'},
  {id: 'supplement', label: '補充教材'},
];

const CLASS403_TABS: Array<{id: Class403Tab; label: string}> = [
  {id: 'agenda', label: '互動聯絡簿'},
  {id: 'news', label: '公告與行事曆'},
  {id: 'resources', label: '學習資源庫'},
  {id: 'contact', label: '聯絡與課表'},
  {id: 'comments', label: '班級留言板'},
];

const isXimenBuiltInTab = (tab: string): tab is XimenBuiltInTab =>
  tab === 'map' ||
  tab === 'gallery' ||
  tab === 'blocks' ||
  tab === 'naming' ||
  tab === 'supplement';

const isXimenTab = (tab: string): tab is XimenScratchTab =>
  isXimenBuiltInTab(tab) || tab.startsWith('ximen_tab_');

const isClass403Tab = (tab: string): tab is Class403Tab =>
  tab === 'agenda' ||
  tab === 'news' ||
  tab === 'resources' ||
  tab === 'contact' ||
  tab === 'comments';

interface InteractiveEmbedModalProps {
  isOpen: boolean;
  url: string;
  htmlCode?: string;
  scratchProjects?: ScratchShowcaseItem[];
  shareUrl?: string;
  title: string;
  initialTab?: InteractiveStageTab;
  onClose: () => void;
  user: User | null;
  isTeacher: boolean;
  hasAccessToken: boolean;
  isSigningIn: boolean;
  authError: string | null;
  onClearAuthError: () => void;
  onTeacherSignIn: () => void;
  onStudentSignIn: () => void;
  onSignOut: () => void;
  hiddenOfficialAssetIds: string[];
  onUpdateHiddenOfficialAssets: (
    nextIds: string[],
  ) => Promise<{synced: boolean; errorMessage?: string}>;
  onOpenShareQr?: (url: string, title: string) => void;
  disableEscapeClose?: boolean;
}

function buildTabbedUrl(
  rawUrl: string,
  tab: string,
  mapBg?: {url: string; name: string} | null,
): string {
  try {
    const base =
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    const resolved = new URL(rawUrl, base);
    resolved.searchParams.set('tab', tab);
    if (tab === 'map' && mapBg?.url) {
      resolved.searchParams.set('mapBg', mapBg.url);
      resolved.searchParams.set('mapName', mapBg.name);
    } else {
      resolved.searchParams.delete('mapBg');
      resolved.searchParams.delete('mapName');
    }
    if (
      typeof window !== 'undefined' &&
      resolved.origin === window.location.origin
    ) {
      return `${resolved.pathname}${resolved.search}${resolved.hash}`;
    }
    return resolved.toString();
  } catch {
    return rawUrl;
  }
}

export const InteractiveEmbedModal: React.FC<InteractiveEmbedModalProps> = ({
  isOpen,
  url,
  htmlCode,
  scratchProjects,
  shareUrl,
  title,
  initialTab = 'map',
  onClose,
  user,
  isTeacher,
  hasAccessToken,
  isSigningIn,
  authError,
  onClearAuthError,
  onTeacherSignIn,
  onStudentSignIn,
  onSignOut,
  hiddenOfficialAssetIds,
  onUpdateHiddenOfficialAssets,
  onOpenShareQr,
  disableEscapeClose = false,
}) => {
  const hasScratchWall = Boolean(
    scratchProjects && scratchProjects.length > 1,
  );
  const hasHtmlCode = !hasScratchWall && Boolean(htmlCode && htmlCode.trim());
  const isSingleScratchStage =
    !hasScratchWall && !hasHtmlCode && isScratchOrTurboWarpUrl(url);
  const isXimenSite = useMemo(
    () => !hasScratchWall && !hasHtmlCode && url.includes('ximen-scratch.html'),
    [hasScratchWall, hasHtmlCode, url],
  );
  const isClass403Site = useMemo(
    () => !hasScratchWall && !hasHtmlCode && url.includes('class-403.html'),
    [hasScratchWall, hasHtmlCode, url],
  );
  const preparedSrcDoc = useMemo(
    () => (hasHtmlCode ? prepareInteractiveHtmlSrcDoc(htmlCode || '') : ''),
    [hasHtmlCode, htmlCode],
  );
  const [htmlDownloadUrl, setHtmlDownloadUrl] = useState<string>('');

  useEffect(() => {
    if (!isOpen || !hasHtmlCode || !htmlCode) {
      setHtmlDownloadUrl('');
      return;
    }
    const blob = new Blob([htmlCode], {type: 'text/html;charset=utf-8'});
    const objectUrl = URL.createObjectURL(blob);
    setHtmlDownloadUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [isOpen, hasHtmlCode, htmlCode]);

  const [activeTab, setActiveTab] = useState<XimenScratchTab>(
    isXimenTab(initialTab) ? initialTab : 'map',
  );
  const [ximenIframeSeedTab, setXimenIframeSeedTab] =
    useState<XimenScratchTab>('map');
  const [activeClassTab, setActiveClassTab] = useState<Class403Tab>(
    isClass403Tab(initialTab) ? initialTab : 'agenda',
  );
  const [classIframeSeedTab, setClassIframeSeedTab] =
    useState<Class403Tab>('agenda');
  const [customMapBg, setCustomMapBg] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const [customTabs, setCustomTabs] = useState<XimenCustomTab[]>([]);
  const [isTabEditorOpen, setIsTabEditorOpen] = useState(false);
  const [editingCustomTab, setEditingCustomTab] =
    useState<XimenCustomTab | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!isOpen || !isXimenSite) return;
    const unsubscribe = subscribeXimenCustomTabs(
      (tabs) => setCustomTabs(tabs),
      (err) => {
        console.warn('Custom tabs subscription notice:', err.message);
      },
    );
    return unsubscribe;
  }, [isOpen, isXimenSite]);

  useEffect(() => {
    if (!isOpen) {
      setIsTabEditorOpen(false);
      setEditingCustomTab(null);
      return;
    }
    if (isXimenSite) {
      const nextXimenTab = isXimenTab(initialTab) ? initialTab : 'map';
      setActiveTab(nextXimenTab);
      setXimenIframeSeedTab(nextXimenTab === 'gallery' ? 'map' : nextXimenTab);
    } else if (isClass403Site) {
      const nextClassTab = isClass403Tab(initialTab) ? initialTab : 'agenda';
      setActiveClassTab(nextClassTab);
      setClassIframeSeedTab(nextClassTab);
    }
  }, [isOpen, initialTab, url, isXimenSite, isClass403Site]);

  useEffect(() => {
    if (!isOpen || disableEscapeClose || isTabEditorOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, disableEscapeClose, isTabEditorOpen, onClose]);

  const syncXimenIframeState = useCallback(() => {
    if (!isOpen || !isXimenSite) return;
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        {
          type: 'XIMEN_SYNC_STATE',
          tabs: customTabs,
          isTeacher,
          activeTab,
        },
        window.location.origin,
      );
    } catch {
      // ignore transient postMessage errors
    }
  }, [isOpen, isXimenSite, customTabs, isTeacher, activeTab]);

  useEffect(() => {
    syncXimenIframeState();
  }, [syncXimenIframeState]);

  const syncParentAuthToClass403 = useCallback(async () => {
    if (!isOpen || !isClass403Site) return;
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    if (user && user.emailVerified && isClass403AdminEmail(user.email)) {
      try {
        const idToken = await user.getIdToken();
        win.postMessage(
          {
            type: 'CLASS403_PARENT_AUTH',
            signedIn: true,
            email: user.email,
            idToken,
          },
          window.location.origin,
        );
      } catch {
        // ignore transient token fetch failure
      }
    } else {
      try {
        win.postMessage(
          {
            type: 'CLASS403_PARENT_AUTH',
            signedIn: false,
            email: null,
            idToken: null,
          },
          window.location.origin,
        );
      } catch {
        // ignore
      }
    }
  }, [isOpen, isClass403Site, user]);

  useEffect(() => {
    void syncParentAuthToClass403();
  }, [syncParentAuthToClass403]);

  const handleSaveCustomTab = async (
    input: UpsertXimenCustomTabInput,
    editingId: string | null,
  ) => {
    if (editingId) {
      await updateXimenCustomTab(editingId, input);
    } else {
      const created = await createXimenCustomTab(input, customTabs.length);
      setActiveTab(created.id);
    }
  };

  const handleDeleteCustomTab = useCallback(
    async (tab: XimenCustomTab) => {
      await deleteXimenCustomTab(tab.id);
      if (activeTab === tab.id) {
        setActiveTab('map');
      }
    },
    [activeTab],
  );

  const handleMoveCustomTab = useCallback(
    async (tab: XimenCustomTab, direction: 'prev' | 'next') => {
      const idx = customTabs.findIndex((t) => t.id === tab.id);
      if (idx < 0) return;
      const targetIdx = direction === 'prev' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= customTabs.length) return;
      const reordered = [...customTabs];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(targetIdx, 0, moved);
      await reorderXimenCustomTabs(reordered);
    },
    [customTabs],
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: string;
        tab?: string;
        tabId?: string | null;
        direction?: 'prev' | 'next';
      } | null;
      if (!data?.type) return;

      if (data.type === 'XIMEN_REQUEST_SYNC_STATE') {
        syncXimenIframeState();
      } else if (data.type === 'XIMEN_OPEN_TAB' && data.tab === 'gallery') {
        setActiveTab('gallery');
      } else if (
        data.type === 'XIMEN_TAB_CHANGED' &&
        typeof data.tab === 'string' &&
        isXimenTab(data.tab)
      ) {
        setActiveTab(data.tab);
      } else if (data.type === 'XIMEN_OPEN_CUSTOM_TAB_EDITOR') {
        if (!isTeacher) return;
        const target = data.tabId
          ? customTabs.find((t) => t.id === data.tabId) ?? null
          : null;
        setEditingCustomTab(target);
        setIsTabEditorOpen(true);
      } else if (data.type === 'XIMEN_MOVE_CUSTOM_TAB') {
        if (!isTeacher || typeof data.tabId !== 'string') return;
        const target = customTabs.find((t) => t.id === data.tabId);
        if (target && (data.direction === 'prev' || data.direction === 'next')) {
          void handleMoveCustomTab(target, data.direction);
        }
      } else if (data.type === 'XIMEN_DELETE_CUSTOM_TAB') {
        if (!isTeacher || typeof data.tabId !== 'string') return;
        const target = customTabs.find((t) => t.id === data.tabId);
        if (target) {
          void handleDeleteCustomTab(target);
        }
      } else if (
        data.type === 'CLASS403_TAB_CHANGED' &&
        typeof data.tab === 'string' &&
        isClass403Tab(data.tab)
      ) {
        setActiveClassTab(data.tab);
      } else if (data.type === 'CLASS403_REQUEST_PARENT_AUTH') {
        void syncParentAuthToClass403();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [
    isOpen,
    isTeacher,
    customTabs,
    syncXimenIframeState,
    syncParentAuthToClass403,
    handleMoveCustomTab,
    handleDeleteCustomTab,
  ]);

  const handleSelectXimenTab = (tab: XimenScratchTab) => {
    setActiveTab(tab);
    if (tab !== 'gallery') {
      try {
        iframeRef.current?.contentWindow?.postMessage(
          {type: 'XIMEN_SWITCH_TAB', tab},
          window.location.origin,
        );
      } catch {
        setXimenIframeSeedTab(tab);
      }
    }
  };

  const handleSelectClassTab = (tab: Class403Tab) => {
    setActiveClassTab(tab);
    try {
      iframeRef.current?.contentWindow?.postMessage(
        {type: 'CLASS403_SWITCH_TAB', tab},
        window.location.origin,
      );
    } catch {
      setClassIframeSeedTab(tab);
    }
  };

  const hasCustomSupplementTab = useMemo(
    () =>
      customTabs.some((t) => t.label.trim().includes('補充教材')),
    [customTabs],
  );
  const visibleBuiltInXimenTabs = useMemo(
    () =>
      hasCustomSupplementTab
        ? XIMEN_TABS.filter((t) => t.id !== 'supplement')
        : XIMEN_TABS,
    [hasCustomSupplementTab],
  );

  const activeCustomTabIndex = useMemo(
    () =>
      isXimenSite
        ? customTabs.findIndex((t) => t.id === activeTab)
        : -1,
    [isXimenSite, customTabs, activeTab],
  );
  const activeCustomTab =
    activeCustomTabIndex >= 0 ? customTabs[activeCustomTabIndex] : null;

  const iframeSrc = useMemo(() => {
    if (isXimenSite) {
      return buildTabbedUrl(url, ximenIframeSeedTab, customMapBg);
    }
    if (isClass403Site) {
      return buildTabbedUrl(url, classIframeSeedTab);
    }
    return url;
  }, [
    url,
    isXimenSite,
    isClass403Site,
    ximenIframeSeedTab,
    customMapBg,
    classIframeSeedTab,
  ]);

  const standaloneHref = useMemo(() => {
    if (isXimenSite) {
      if (activeTab === 'gallery') {
        return './?ximen=gallery';
      }
      return buildTabbedUrl(
        url,
        activeTab,
        activeTab === 'map' ? customMapBg : null,
      );
    }
    if (isClass403Site) {
      return buildTabbedUrl(url, activeClassTab);
    }
    return url;
  }, [isXimenSite, isClass403Site, activeTab, activeClassTab, url, customMapBg]);

  if (!isOpen || (!url && !hasHtmlCode && !hasScratchWall)) return null;

  const safeDownloadFilename = `${
    title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'interactive-topic'
  }.html`;

  return (
    <div
      className="fixed inset-0 z-[55] bg-[#FBF9F5] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="interactive-embed-title"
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

            <div className="min-w-0 flex items-center gap-2">
              {hasHtmlCode ? (
                <Code2 className="w-4 h-4 text-[var(--site-primary)] shrink-0 hidden sm:block" />
              ) : isClass403Site ? (
                <GraduationCap className="w-4 h-4 text-[var(--site-primary)] shrink-0 hidden sm:block" />
              ) : (
                <MonitorPlay className="w-4 h-4 text-[var(--site-primary)] shrink-0 hidden sm:block" />
              )}
              <div className="min-w-0">
                <h1
                  id="interactive-embed-title"
                  className="font-editorial text-base sm:text-xl font-bold text-stone-950 truncate"
                >
                  {title}
                </h1>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenShareQr &&
              (!isXimenSite || activeTab !== 'gallery') &&
              ((!hasHtmlCode && !hasScratchWall && !isSingleScratchStage) ||
                Boolean(shareUrl)) && (
                <button
                  type="button"
                  onClick={() => {
                    const targetHref =
                      hasHtmlCode || hasScratchWall || isSingleScratchStage
                        ? shareUrl || window.location.href
                        : standaloneHref;
                    const absoluteUrl = new URL(
                      targetHref,
                      window.location.href,
                    ).toString();
                    const tabLabel = isClass403Site
                      ? CLASS403_TABS.find((t) => t.id === activeClassTab)?.label
                      : activeCustomTab
                        ? activeCustomTab.label
                        : isXimenSite
                          ? XIMEN_TABS.find((t) => t.id === activeTab)?.label
                          : undefined;
                    const shareTitle = tabLabel ? `${title} · ${tabLabel}` : title;
                    onOpenShareQr(absoluteUrl, shareTitle);
                  }}
                  title="產生此頁面的 QR Code"
                  className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <QrCode className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline">網頁 QR</span>
                </button>
              )}
            {hasScratchWall || isSingleScratchStage ? null : hasHtmlCode ? (
              htmlDownloadUrl && (
                <a
                  href={htmlDownloadUrl}
                  download={safeDownloadFilename}
                  className="min-h-[36px] px-3 py-1 text-xs sm:text-sm font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>下載 HTML</span>
                  <Download className="w-3.5 h-3.5 shrink-0" />
                </a>
              )
            ) : (
              (!isXimenSite || activeTab !== 'gallery') && (
                <a
                  href={standaloneHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3 py-1 text-xs sm:text-sm font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>獨立分頁開啟</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              )
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉視窗"
              className="min-h-[36px] min-w-[36px] p-1.5 text-stone-500 hover:text-stone-950 hover:bg-stone-100 rounded-lg inline-flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Pinned Tab Strip Underneath Header */}
      {(isXimenSite || isClass403Site) && (
        <div className="shrink-0 bg-white border-b border-stone-200 px-3.5 sm:px-6 py-2 z-20">
          <div className="max-w-7xl mx-auto">
            {isXimenSite && (
              <div className="flex items-center gap-2">
                <nav
                  aria-label="互動學習網分頁切換"
                  className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
                >
                  {visibleBuiltInXimenTabs.map((tab) => {
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleSelectXimenTab(tab.id)}
                        className={`h-8 px-3 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] font-bold shadow-2xs'
                            : 'bg-[#F7F4EE]/70 text-stone-700 border-stone-200/80 hover:text-[var(--site-primary)] hover:bg-white font-medium'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}

                  {customTabs.map((cTab) => {
                    const isActive = activeTab === cTab.id;
                    return (
                      <button
                        key={cTab.id}
                        type="button"
                        onClick={() => handleSelectXimenTab(cTab.id)}
                        className={`h-8 px-3 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] font-bold shadow-2xs'
                            : 'bg-[#F7F4EE]/70 text-stone-700 border-stone-200/80 hover:text-[var(--site-primary)] hover:bg-white font-medium'
                        }`}
                      >
                        {cTab.label}
                      </button>
                    );
                  })}
                </nav>

                {isTeacher && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomTab(null);
                      setIsTabEditorOpen(true);
                    }}
                    title="新增並編輯自訂頁籤"
                    className="h-8 px-2.5 sm:px-3 text-xs font-semibold text-[var(--site-primary)] bg-[#F7F4EE] border border-[var(--site-primary-border)] hover:bg-[var(--site-primary)] hover:text-white rounded-lg inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>新增頁籤</span>
                  </button>
                )}
              </div>
            )}

            {isClass403Site && (
              <nav
                aria-label="403班級網站分頁切換"
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
              >
                {CLASS403_TABS.map((tab) => {
                  const isActive = activeClassTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectClassTab(tab.id)}
                      className={`h-8 px-3 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] font-bold shadow-2xs'
                          : 'bg-[#F7F4EE]/70 text-stone-700 border-stone-200/80 hover:text-[var(--site-primary)] hover:bg-white font-medium'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>
        </div>
      )}

      {/* Embedded Interactive Site Viewport or Role-Gated React Gallery Center */}
      <div className="flex-1 min-h-0 bg-white relative">
        {isXimenSite && (
          <div
            className={
              activeTab === 'gallery' ? 'h-full w-full block' : 'hidden'
            }
          >
            <XimenGalleryPanel
              user={user}
              isTeacher={isTeacher}
              hasAccessToken={hasAccessToken}
              isSigningIn={isSigningIn}
              authError={authError}
              onClearAuthError={onClearAuthError}
              onTeacherSignIn={onTeacherSignIn}
              onStudentSignIn={onStudentSignIn}
              onSignOut={onSignOut}
              hiddenOfficialAssetIds={hiddenOfficialAssetIds}
              onUpdateHiddenOfficialAssets={onUpdateHiddenOfficialAssets}
              onApplyMapBackground={(imageUrl, displayName) => {
                setCustomMapBg({url: imageUrl, name: displayName});
                setActiveTab('map');
                setTimeout(() => {
                  try {
                    const win = iframeRef.current?.contentWindow;
                    if (win) {
                      win.postMessage(
                        {type: 'XIMEN_SWITCH_TAB', tab: 'map'},
                        window.location.origin,
                      );
                      win.postMessage(
                        {
                          type: 'XIMEN_SET_MAP_BG',
                          url: imageUrl,
                          name: displayName,
                        },
                        window.location.origin,
                      );
                    }
                  } catch {
                    // Fallback handled via query params on iframe src update
                  }
                }, 150);
              }}
            />
          </div>
        )}
        {hasScratchWall && scratchProjects ? (
          <div className="h-full w-full overflow-y-auto overscroll-contain snap-y max-lg:snap-mandatory [@media(pointer:coarse)]:snap-mandatory lg:[@media(pointer:fine)]:snap-proximity scroll-pt-3 scroll-pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:scroll-pb-24 bg-[#FBF9F5] p-3 sm:p-6">
            <div className="max-w-7xl mx-auto pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pb-16">
              <ScratchShowcaseGrid projects={scratchProjects} />
            </div>
          </div>
        ) : hasHtmlCode ? (
          <iframe
            ref={iframeRef}
            key={`srcdoc-${title}-${preparedSrcDoc.length}`}
            srcDoc={preparedSrcDoc}
            sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads"
            title={title}
            className="w-full h-full border-0 bg-white"
          />
        ) : (
          <iframe
            ref={iframeRef}
            key={iframeSrc}
            src={iframeSrc}
            title={title}
            allow="autoplay; fullscreen"
            onLoad={() => {
              if (isXimenSite) {
                syncXimenIframeState();
              } else if (isClass403Site) {
                void syncParentAuthToClass403();
              }
            }}
            className={
              isXimenSite && activeTab === 'gallery'
                ? 'hidden'
                : 'w-full h-full border-0 bg-white'
            }
          />
        )}
      </div>

      {isXimenSite && (
        <XimenCustomTabEditorModal
          isOpen={isTabEditorOpen}
          editingTab={editingCustomTab}
          isTeacher={isTeacher}
          isSigningIn={isSigningIn}
          onTeacherSignIn={onTeacherSignIn}
          onClose={() => {
            setIsTabEditorOpen(false);
            setEditingCustomTab(null);
          }}
          onSave={handleSaveCustomTab}
        />
      )}
    </div>
  );
};

