import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  FileDown,
  FolderOpen,
  LayoutGrid,
  List,
  Megaphone,
  Paperclip,
  Pin,
  Plus,
  Search,
  Sheet,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {CLASS_BOARD_CATEGORIES, sortClassBoardItems} from '../services/classBoardDb';
import {ClassBoardCategory, ClassBoardItem, TeachingResource} from '../types/journal';
import {
  classBoardItemToEbookResource,
  isEmbeddedReaderDocumentUrl,
} from '../utils/ebookToc';
import {EbookViewerModal} from './EbookViewerModal';
import {VerticalSnapCardFeed} from './VerticalSnapCardFeed';

interface ClassBoardModalProps {
  isOpen: boolean;
  initialCategory?: ClassBoardCategory;
  onClose: () => void;
  siteTitle: string;
  ownerName?: string;
  items: ClassBoardItem[];
  canManage: boolean;
  hasAccessToken: boolean;
  spreadsheetId: string;
  classBoardTabName: string;
  hasClassBoardTab: boolean;
  isSyncing: boolean;
  onInitializeClassBoardTab: () => Promise<void>;
  onSaveItem: (item: ClassBoardItem, isNew: boolean) => Promise<void>;
  onDeleteItem: (item: ClassBoardItem) => Promise<void>;
  onUploadFileToDrive?: (
    file: File,
    folderName: string,
  ) => Promise<{webViewLink: string; downloadUrl: string; name: string}>;
  onConnectGoogleDrive?: () => void;
  onOpenShareQr?: (url: string, title: string) => void;
  disableEscapeClose?: boolean;
}

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'] as const;

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildEmptyItem(category: ClassBoardCategory): ClassBoardItem {
  const today = getTodayIso();
  return {
    id: `cb-${Date.now().toString(36)}`,
    category,
    title: '',
    date: today,
    endDate: '',
    summary: '',
    content: '',
    fileUrl: '',
    fileLabel: '',
    isPinned: false,
    isPublished: true,
    updatedAt: today,
  };
}

function getCategoryMeta(cat: ClassBoardCategory): {
  label: string;
  description: string;
  icon: React.ReactNode;
} {
  switch (cat) {
    case '聯絡簿':
      return {
        label: '聯絡簿',
        description: '每日功課、攜帶物品與親師叮嚀事項',
        icon: <BookOpen className="w-4 h-4 shrink-0" />,
      };
    case '最新消息':
      return {
        label: '最新消息',
        description: '班級重要公告、活動通知與即時訊息',
        icon: <Megaphone className="w-4 h-4 shrink-0" />,
      };
    case '行事曆':
      return {
        label: '行事曆',
        description: '月曆排程檢視與重要班級／校務時程',
        icon: <CalendarIcon className="w-4 h-4 shrink-0" />,
      };
    case '檔案下載':
      return {
        label: '檔案下載',
        description: '課表、通知單、學習單與班級文件下載',
        icon: <FileDown className="w-4 h-4 shrink-0" />,
      };
  }
}

export const ClassBoardModal: React.FC<ClassBoardModalProps> = ({
  isOpen,
  initialCategory = '聯絡簿',
  onClose,
  siteTitle,
  ownerName,
  items,
  canManage,
  hasAccessToken,
  spreadsheetId,
  classBoardTabName,
  hasClassBoardTab,
  isSyncing,
  onInitializeClassBoardTab,
  onSaveItem,
  onDeleteItem,
  onUploadFileToDrive,
  onConnectGoogleDrive,
  onOpenShareQr,
  disableEscapeClose = false,
}) => {
  const [activeCategory, setActiveCategory] =
    useState<ClassBoardCategory>(initialCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'directory'>('cards');
  const [calendarCursor, setCalendarCursor] = useState<{
    year: number;
    month: number;
  }>(() => {
    const now = new Date();
    return {year: now.getFullYear(), month: now.getMonth()};
  });
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(
    null,
  );
  const [viewingEbook, setViewingEbook] = useState<TeachingResource | null>(
    null,
  );
  const [showCalendarInCards, setShowCalendarInCards] = useState(false);

  // Management editor state
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isNewItem, setIsNewItem] = useState(true);
  const [draft, setDraft] = useState<ClassBoardItem>(() =>
    buildEmptyItem(initialCategory),
  );
  const [isSavingItem, setIsSavingItem] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveCategory(initialCategory);
    setSearchQuery('');
    setIsEditorOpen(false);
    setConfirmDeleteId(null);
    setErrorMessage(null);
    setStatusMessage(null);
    setSelectedCalendarDate(null);
    setViewingEbook(null);
    setShowCalendarInCards(false);
  }, [isOpen, initialCategory]);

  useEffect(() => {
    if (!isOpen || viewingEbook || disableEscapeClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, viewingEbook, disableEscapeClose, onClose]);

  const visibleItems = useMemo(() => {
    const filtered = canManage
      ? items
      : items.filter((item) => item.isPublished || item.isPinned);
    return sortClassBoardItems(filtered);
  }, [items, canManage]);

  const countsByCategory = useMemo(() => {
    const counts: Record<ClassBoardCategory, number> = {
      聯絡簿: 0,
      最新消息: 0,
      行事曆: 0,
      檔案下載: 0,
    };
    for (const item of visibleItems) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [visibleItems]);

  const categoryItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleItems.filter((item) => {
      if (item.category !== activeCategory) return false;
      if (!q) return true;
      const hay = [item.title, item.summary, item.content, item.date, item.fileLabel]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [visibleItems, activeCategory, searchQuery]);

  // Calendar grid computation for 行事曆 tab
  const calendarDays = useMemo(() => {
    const {year, month} = calendarCursor;
    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{iso: string | null; dayNum: number | null}> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({iso: null, dayNum: null});
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(
        d,
      ).padStart(2, '0')}`;
      cells.push({iso, dayNum: d});
    }
    while (cells.length % 7 !== 0) {
      cells.push({iso: null, dayNum: null});
    }
    return cells;
  }, [calendarCursor]);

  const eventsByDateMap = useMemo(() => {
    const map = new Map<string, ClassBoardItem[]>();
    const calItems = visibleItems.filter((i) => i.category === '行事曆');
    for (const ev of calItems) {
      const start = (ev.date || '').slice(0, 10);
      if (!start) continue;
      const list = map.get(start);
      if (list) list.push(ev);
      else map.set(start, [ev]);
    }
    return map;
  }, [visibleItems]);

  const displayedCalendarItems = useMemo(() => {
    const list = categoryItems;
    if (selectedCalendarDate) {
      return list.filter(
        (ev) =>
          ev.date.slice(0, 10) === selectedCalendarDate ||
          (ev.endDate &&
            ev.date.slice(0, 10) <= selectedCalendarDate &&
            ev.endDate.slice(0, 10) >= selectedCalendarDate),
      );
    }
    const prefix = `${calendarCursor.year}-${String(
      calendarCursor.month + 1,
    ).padStart(2, '0')}`;
    const inMonth = list.filter((ev) => ev.date.startsWith(prefix));
    return inMonth.length > 0 ? inMonth : list;
  }, [categoryItems, selectedCalendarDate, calendarCursor]);

  if (!isOpen) return null;

  const currentMeta = getCategoryMeta(activeCategory);
  const activeFeedItems =
    activeCategory === '行事曆' ? displayedCalendarItems : categoryItems;
  const useVerticalCardFeed =
    viewMode === 'cards' &&
    !(canManage && isEditorOpen) &&
    activeFeedItems.length > 0;

  const openCreateForm = () => {
    setDraft(buildEmptyItem(activeCategory));
    setIsNewItem(true);
    setIsEditorOpen(true);
    setErrorMessage(null);
    setStatusMessage(null);
  };

  const openEditForm = (item: ClassBoardItem) => {
    setDraft({...item});
    setIsNewItem(false);
    setIsEditorOpen(true);
    setErrorMessage(null);
    setStatusMessage(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const cleanTitle = draft.title.trim();
    if (!cleanTitle) {
      setErrorMessage('請輸入項目標題。');
      return;
    }

    setIsSavingItem(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const today = getTodayIso();
      await onSaveItem(
        {
          ...draft,
          title: cleanTitle,
          date: draft.date || today,
          endDate: draft.endDate?.trim() || '',
          summary: draft.summary.trim(),
          content: draft.content.trim(),
          fileUrl: draft.fileUrl?.trim() || '',
          fileLabel: draft.fileLabel?.trim() || '',
          isPublished: draft.isPublished || draft.isPinned,
          updatedAt: today,
        },
        isNewItem,
      );
      setIsEditorOpen(false);
      setActiveCategory(draft.category);
      setStatusMessage(
        isNewItem
          ? `已新增「${cleanTitle}」至${draft.category}！`
          : `已更新「${cleanTitle}」。`,
      );
    } catch (err: any) {
      setErrorMessage(err?.message || '儲存班網資料失敗，請稍後再試。');
    } finally {
      setIsSavingItem(false);
    }
  };

  const handleDelete = async (item: ClassBoardItem) => {
    if (!canManage) return;
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await onDeleteItem(item);
      setConfirmDeleteId(null);
      setStatusMessage(`已刪除「${item.title}」。`);
    } catch (err: any) {
      setErrorMessage(err?.message || '刪除項目失敗。');
    }
  };

  const handleDriveFileSelect = async (file: File) => {
    if (!onUploadFileToDrive) return;
    setIsUploadingFile(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const uploaded = await onUploadFileToDrive(file, 'ClassBoard');
      setDraft((prev) => ({
        ...prev,
        fileUrl: uploaded.webViewLink || uploaded.downloadUrl,
        fileLabel: prev.fileLabel?.trim() || uploaded.name || file.name,
      }));
      setStatusMessage(
        `檔案「${file.name}」已上傳至您的個人 Google Drive（對班級訪客開放連結檢視）！`,
      );
    } catch (err: any) {
      setErrorMessage(err?.message || '上傳檔案至 Google Drive 失敗。');
    } finally {
      setIsUploadingFile(false);
    }
  };

  const shiftMonth = (delta: -1 | 1) => {
    setSelectedCalendarDate(null);
    setCalendarCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return {year: d.getFullYear(), month: d.getMonth()};
    });
  };

  const todayIso = getTodayIso();

  return (
    <div
      className="fixed inset-0 z-[45] bg-[#FBF9F5] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="classboard-modal-title"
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
              <h1
                id="classboard-modal-title"
                className="font-editorial text-base sm:text-xl font-bold text-stone-950 truncate"
              >
                班級網頁
              </h1>
              <p className="text-xs text-stone-500 hidden sm:block truncate">
                {siteTitle}
                {ownerName ? ` · ${ownerName} 老師` : ''}｜聯絡簿・最新消息・行事曆・檔案下載
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {canManage && (
              <button
                type="button"
                onClick={openCreateForm}
                className="min-h-[36px] px-3 py-1 text-xs sm:text-sm font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-2xs"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>新增{activeCategory}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉班網視窗"
              className="min-h-[36px] min-w-[36px] p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Compact Filter Bar (Single-row on desktop, clean 2-row on mobile matching DomainCommunityModal) */}
      <div className="shrink-0 bg-white border-b border-stone-200 px-3.5 sm:px-6 py-2 z-20">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center gap-2">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`搜尋 ${countsByCategory[activeCategory]} 則${activeCategory}標題或內容...`}
                aria-label={`搜尋${activeCategory}`}
                className="w-full h-9 pl-8 pr-7 text-xs sm:text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="清除搜尋"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              className="md:hidden inline-flex bg-[#F7F4EE] border border-stone-200 rounded-lg p-0.5 shrink-0"
              role="group"
              aria-label="切換瀏覽檢視模式"
            >
              <button
                type="button"
                onClick={() => setViewMode('directory')}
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
                onClick={() => setViewMode('cards')}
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

          <div className="flex items-center gap-1.5 min-w-0">
            <select
              aria-label="選擇班網功能分類"
              value={activeCategory}
              onChange={(e) => {
                setActiveCategory(e.target.value as ClassBoardCategory);
                setIsEditorOpen(false);
                scrollAreaRef.current?.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className="flex-1 md:flex-initial md:w-44 min-w-0 h-9 px-2.5 text-xs font-medium text-stone-800 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer truncate"
            >
              {CLASS_BOARD_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat} ({countsByCategory[cat]})
                </option>
              ))}
            </select>

            {searchQuery.trim() !== '' && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="h-9 px-2 text-xs font-semibold text-[var(--site-primary)] hover:underline whitespace-nowrap shrink-0"
              >
                重設
              </button>
            )}

            <div
              className="hidden md:inline-flex bg-[#F7F4EE] border border-stone-200 rounded-lg p-0.5 shrink-0"
              role="group"
              aria-label="切換瀏覽檢視模式"
            >
              <button
                type="button"
                onClick={() => setViewMode('directory')}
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
                onClick={() => setViewMode('cards')}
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

      {/* Body: Vertical Snap Card Feed OR Scrollable Directory/Editor View */}
      {useVerticalCardFeed ? (
        <div className="flex-1 min-h-0 flex flex-col max-w-7xl w-full mx-auto px-3.5 sm:px-6 pt-2.5 sm:pt-4 pb-2.5 sm:pb-4 gap-2.5 overflow-hidden">
          {errorMessage && (
            <div
              role="alert"
              className="shrink-0 p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs sm:text-sm flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span className="break-words">{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-xs font-medium text-red-700 hover:underline shrink-0"
              >
                關閉
              </button>
            </div>
          )}

          {statusMessage && (
            <div className="shrink-0 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs sm:text-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{statusMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="text-xs font-medium text-emerald-800 hover:underline shrink-0"
              >
                關閉
              </button>
            </div>
          )}

          {canManage && (!spreadsheetId || !hasClassBoardTab || !hasAccessToken) && (
            <div className="shrink-0 p-3 rounded-xl bg-white border border-[var(--site-primary-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-stone-950 flex items-center gap-1.5 min-w-0">
                <Sheet className="w-4 h-4 text-[var(--site-primary)] shrink-0" />
                <span className="truncate">
                  {!spreadsheetId
                    ? '尚未建立您的個人 Google Sheet 資料庫'
                    : !hasAccessToken
                      ? '目前為唯讀狀態，重新連結 Google 帳號即可直接編輯並儲存'
                      : `試算表尚未建立「${classBoardTabName}」班網分頁`}
                </span>
              </div>
              {!hasAccessToken && onConnectGoogleDrive ? (
                <button
                  type="button"
                  onClick={onConnectGoogleDrive}
                  className="px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] whitespace-nowrap shrink-0"
                >
                  登入授權 Google Sheets
                </button>
              ) : spreadsheetId && hasAccessToken && !hasClassBoardTab ? (
                <button
                  type="button"
                  onClick={() => void onInitializeClassBoardTab()}
                  disabled={isSyncing}
                  className="px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isSyncing ? '建立分頁中...' : `建立 ${classBoardTabName} 分頁`}
                </button>
              ) : null}
            </div>
          )}

          {activeCategory === '行事曆' && (
            <div className="shrink-0 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-stone-200 rounded-xl px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarIcon className="w-3.5 h-3.5 text-[var(--site-primary)] shrink-0" />
                  <span className="font-semibold text-stone-900 truncate">
                    {calendarCursor.year} 年 {calendarCursor.month + 1} 月行事曆
                    {selectedCalendarDate ? ` · ${selectedCalendarDate}` : ''}
                  </span>
                  {selectedCalendarDate && (
                    <button
                      type="button"
                      onClick={() => setSelectedCalendarDate(null)}
                      className="text-[var(--site-primary)] font-semibold hover:underline shrink-0"
                    >
                      顯示本月全部
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowCalendarInCards((prev) => !prev)}
                  className="px-2.5 py-1 text-xs font-semibold text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:text-[var(--site-primary)] transition-colors whitespace-nowrap shrink-0"
                >
                  {showCalendarInCards ? '收合月曆篩選' : '展開月曆篩選'}
                </button>
              </div>

              {showCalendarInCards && (
                <div className="bg-white border border-stone-200 rounded-2xl p-3.5 space-y-2.5 max-h-[42vh] overflow-y-auto">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-editorial text-sm font-bold text-stone-950">
                      {calendarCursor.year} 年 {calendarCursor.month + 1} 月行事曆
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => shiftMonth(-1)}
                        aria-label="上個月"
                        className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-700"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const now = new Date();
                          setCalendarCursor({
                            year: now.getFullYear(),
                            month: now.getMonth(),
                          });
                          setSelectedCalendarDate(null);
                        }}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-700"
                      >
                        本月
                      </button>
                      <button
                        type="button"
                        onClick={() => shiftMonth(1)}
                        aria-label="下個月"
                        className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-700"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-stone-500 pb-1 border-b border-stone-100">
                    {WEEKDAY_LABELS.map((wd) => (
                      <div key={wd} className="py-1">
                        週{wd}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {calendarDays.map((cell, idx) => {
                      if (!cell.iso || !cell.dayNum) {
                        return (
                          <div
                            key={`card-cal-empty-${idx}`}
                            className="h-12 rounded-lg bg-stone-50/50"
                          />
                        );
                      }
                      const dayEvents = eventsByDateMap.get(cell.iso) || [];
                      const isToday = cell.iso === todayIso;
                      const isSelected = cell.iso === selectedCalendarDate;
                      return (
                        <button
                          key={`card-cal-${cell.iso}`}
                          type="button"
                          onClick={() => {
                            setSelectedCalendarDate((prev) =>
                              prev === cell.iso ? null : cell.iso,
                            );
                          }}
                          className={`h-12 p-1 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                            isSelected
                              ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)]'
                              : isToday
                                ? 'bg-[var(--site-primary-soft)] border-[var(--site-primary-border)] text-stone-950'
                                : 'bg-white border-stone-200/80 hover:border-stone-300 text-stone-800'
                          }`}
                        >
                          <span className="text-[11px] font-mono-tabular font-semibold">
                            {cell.dayNum}
                          </span>
                          {dayEvents.length > 0 && (
                            <span
                              className={`text-[10px] leading-tight truncate px-1 rounded ${
                                isSelected
                                  ? 'bg-white/20 text-white'
                                  : 'bg-[var(--site-primary-soft)] text-[var(--site-primary)] font-medium'
                              }`}
                            >
                              {dayEvents[0].title}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <VerticalSnapCardFeed
            items={activeFeedItems}
            getKey={(item) => `${item.id}-${item.rowIndex ?? item.date}`}
            getItemTitle={(item) => item.title}
            itemUnitLabel="筆"
            resetKey={`${activeCategory}-${searchQuery}-${selectedCalendarDate || ''}-${calendarCursor.year}-${calendarCursor.month}`}
            className="flex-1 min-h-0"
            ariaLabel={`${currentMeta.label}卡片滑動瀏覽`}
            renderItem={(item) => {
              const isConfirmingDel = confirmDeleteId === item.id;
              return (
                <article
                  className={`bg-white border rounded-2xl overflow-hidden flex flex-col justify-between shadow-[0_6px_20px_-6px_rgba(28,25,23,0.12)] ${
                    item.isPinned
                      ? 'border-[var(--site-primary-border)]'
                      : 'border-stone-300'
                  }`}
                >
                  <div className="h-1.5 w-full bg-[var(--site-primary)] shrink-0" />
                  <div className="p-5 space-y-2.5 flex flex-col justify-between flex-1">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <span className="font-mono-tabular font-semibold text-[var(--site-primary)]">
                            {item.date}
                            {item.endDate ? ` ~ ${item.endDate}` : ''}
                          </span>
                          {item.isPinned && (
                            <span className="inline-flex items-center gap-1 text-[#9A3412] font-semibold">
                              <Pin className="w-3 h-3" />
                              <span>置頂</span>
                            </span>
                          )}
                          {!item.isPublished && canManage && (
                            <span className="text-amber-800 font-semibold">
                              草稿
                            </span>
                          )}
                        </div>
                        <h3 className="font-editorial text-lg font-bold text-stone-950 break-words leading-snug">
                          {item.title}
                        </h3>
                      </div>

                      {canManage && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditForm(item)}
                            className="p-2 text-stone-500 hover:text-[var(--site-primary)] rounded-lg hover:bg-stone-100 transition-colors"
                            aria-label={`編輯 ${item.title}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {isConfirmingDel ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDelete(item)}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700"
                              >
                                確認刪除
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-xs text-stone-600 bg-stone-100 rounded-lg"
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="p-2 text-stone-500 hover:text-red-700 rounded-lg hover:bg-red-50 transition-colors"
                              aria-label={`刪除 ${item.title}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {item.summary && (
                      <p className="text-xs sm:text-sm font-medium text-stone-700">
                        {item.summary}
                      </p>
                    )}

                    {item.content && (
                      <div className="text-xs sm:text-sm text-stone-700 leading-relaxed whitespace-pre-line bg-[#FBF9F5] border border-stone-200/75 rounded-xl p-3.5 max-h-48 overflow-y-auto">
                        {item.content}
                      </div>
                    )}
                  </div>

                  {item.fileUrl && (
                    <div className="pt-2.5 mt-1 border-t border-stone-100 flex flex-wrap items-center gap-2">
                      {isEmbeddedReaderDocumentUrl(item.fileUrl) ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setViewingEbook(
                                classBoardItemToEbookResource(
                                  item,
                                  ownerName || siteTitle,
                                ),
                              )
                            }
                            className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors"
                          >
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            <span>閱讀電子書</span>
                          </button>
                          <a
                            href={item.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5 transition-colors"
                          >
                            {activeCategory === '檔案下載' ? (
                              <Download className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{item.fileLabel || '另開檔案'}</span>
                          </a>
                        </>
                      ) : (
                        <a
                          href={item.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-[var(--site-primary-soft)] border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] inline-flex items-center gap-1.5 transition-colors"
                        >
                          {activeCategory === '檔案下載' ? (
                            <Download className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Paperclip className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {item.fileLabel || '開啟 / 下載附件檔案'}
                          </span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}
                    </div>
                  )}
                  </div>
                </article>
              );
            }}
          />
        </div>
      ) : (
      <div
        key={`classboard-scroll-${viewMode}`}
        ref={scrollAreaRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch]"
      >
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 pt-3 sm:pt-5 pb-28 sm:pb-36 space-y-5">
          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs sm:text-sm flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span className="break-words">{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-xs font-medium text-red-700 hover:underline shrink-0"
              >
                關閉
              </button>
            </div>
          )}

          {statusMessage && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs sm:text-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{statusMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="text-xs font-medium text-emerald-800 hover:underline shrink-0"
              >
                關閉
              </button>
            </div>
          )}

          {/* Owner Setup / Google Sheet Tab Status Banner */}
          {canManage && (!spreadsheetId || !hasClassBoardTab || !hasAccessToken) && (
            <div className="p-4 rounded-xl bg-white border border-[var(--site-primary-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1 min-w-0">
                <div className="font-semibold text-stone-950 flex items-center gap-1.5">
                  <Sheet className="w-4 h-4 text-[var(--site-primary)] shrink-0" />
                  <span>
                    {!spreadsheetId
                      ? '尚未建立您的個人 Google Sheet 資料庫'
                      : !hasAccessToken
                        ? '目前為唯讀狀態，重新連結 Google 帳號即可直接編輯並儲存'
                        : `試算表尚未建立「${classBoardTabName}」班網分頁`}
                  </span>
                </div>
                <p className="text-stone-600 leading-relaxed">
                  {!spreadsheetId
                    ? '所有班網資料與上傳檔案皆存放於您自己的 Google 試算表與雲端硬碟，不占用系統管理者任何空間。'
                    : !hasAccessToken
                      ? '授權 Google Sheets 與 Drive 權限後，可即時新增聯絡簿、最新消息、行事曆與上傳班級檔案。'
                      : '點擊右側按鈕即可於您的試算表自動建立標準「ClassBoard」分頁並寫入初始項目。'}
                </p>
              </div>
              {!hasAccessToken && onConnectGoogleDrive ? (
                <button
                  type="button"
                  onClick={onConnectGoogleDrive}
                  className="px-3.5 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-xl hover:bg-[var(--site-primary-hover)] whitespace-nowrap shrink-0"
                >
                  登入授權 Google Sheets
                </button>
              ) : spreadsheetId && hasAccessToken && !hasClassBoardTab ? (
                <button
                  type="button"
                  onClick={() => void onInitializeClassBoardTab()}
                  disabled={isSyncing}
                  className="px-3.5 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-xl hover:bg-[var(--site-primary-hover)] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isSyncing ? '建立分頁中...' : `建立 ${classBoardTabName} 分頁`}
                </button>
              ) : null}
            </div>
          )}

          {/* Inline Create / Edit Form for Owner */}
          {canManage && isEditorOpen && (
            <form
              onSubmit={handleSave}
              className="bg-white border-2 border-[var(--site-primary-border)] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3">
                <h3 className="font-editorial text-base font-bold text-stone-950">
                  {isNewItem ? `新增班網項目` : `編輯：${draft.title}`}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="text-xs text-stone-500 hover:text-stone-900"
                >
                  取消編輯
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    班網分類
                  </label>
                  <select
                    value={draft.category}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        category: e.target.value as ClassBoardCategory,
                      }))
                    }
                    className="w-full h-10 px-3 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  >
                    {CLASS_BOARD_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    標題 *
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.title}
                    onChange={(e) =>
                      setDraft((prev) => ({...prev, title: e.target.value}))
                    }
                    placeholder={
                      draft.category === '聯絡簿'
                        ? '例如：本日聯絡事項與數學作業'
                        : draft.category === '行事曆'
                          ? '例如：期中評量 / 校外教學'
                          : draft.category === '檔案下載'
                            ? '例如：114 學年度第 1 學期班級課表 PDF'
                            : '例如：班親會時間通知'
                    }
                    className="w-full h-10 px-3.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    {draft.category === '行事曆' ? '活動日期 *' : '發布日期 *'}
                  </label>
                  <input
                    type="date"
                    required
                    value={draft.date}
                    onChange={(e) =>
                      setDraft((prev) => ({...prev, date: e.target.value}))
                    }
                    className="w-full h-10 px-3.5 text-sm font-mono-tabular bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    結束日期（行事曆多日活動選填）
                  </label>
                  <input
                    type="date"
                    value={draft.endDate || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({...prev, endDate: e.target.value}))
                    }
                    className="w-full h-10 px-3.5 text-sm font-mono-tabular bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    重點摘要（顯示於卡片預覽）
                  </label>
                  <input
                    type="text"
                    value={draft.summary}
                    onChange={(e) =>
                      setDraft((prev) => ({...prev, summary: e.target.value}))
                    }
                    placeholder="一句話摘要今日重點或檔案用途..."
                    className="w-full h-10 px-3.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    詳細內容（支援多行條列）
                  </label>
                  <textarea
                    rows={4}
                    value={draft.content}
                    onChange={(e) =>
                      setDraft((prev) => ({...prev, content: e.target.value}))
                    }
                    placeholder="輸入完整聯絡事項、活動說明或下載提醒..."
                    className="w-full p-3 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>

                <div className="sm:col-span-2 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-stone-700">
                      附件連結 / 下載網址（Google Drive 或外部檔案連結）
                    </label>
                    {hasAccessToken && onUploadFileToDrive && (
                      <>
                        <input
                          ref={fileInputRef}
                          type="file"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleDriveFileSelect(f);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          disabled={isUploadingFile}
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1 text-xs font-semibold text-[var(--site-primary)] bg-[var(--site-primary-soft)] border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {isUploadingFile
                              ? '上傳至個人 Google Drive 中...'
                              : '上傳檔案至我的 Google Drive'}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="url"
                      value={draft.fileUrl || ''}
                      onChange={(e) =>
                        setDraft((prev) => ({...prev, fileUrl: e.target.value}))
                      }
                      placeholder="https://drive.google.com/..."
                      className="sm:col-span-2 h-10 px-3.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                    />
                    <input
                      type="text"
                      value={draft.fileLabel || ''}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          fileLabel: e.target.value,
                        }))
                      }
                      placeholder="顯示按鈕名稱（如：課表 PDF）"
                      className="h-10 px-3.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
                <div className="flex flex-wrap items-center gap-4 text-xs text-stone-700">
                  <label className="inline-flex items-center gap-1.5 font-semibold text-stone-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.isPinned}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setDraft((prev) => ({
                          ...prev,
                          isPinned: checked,
                          isPublished: checked ? true : prev.isPublished,
                        }));
                      }}
                      className="w-4 h-4 rounded border-stone-300 text-[var(--site-primary)]"
                    />
                    <span>
                      加入「全部精選」並置頂（勾選即開放公開免登入觀看）
                    </span>
                  </label>
                  <label
                    className={`inline-flex items-center gap-1.5 ${
                      draft.isPinned
                        ? 'text-stone-500 cursor-not-allowed'
                        : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={draft.isPublished || draft.isPinned}
                      disabled={draft.isPinned}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          isPublished: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 rounded border-stone-300 text-[var(--site-primary)]"
                    />
                    <span>
                      {draft.isPinned
                        ? '已自動公開給學生與家長'
                        : '公開顯示給學生與家長'}
                    </span>
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditorOpen(false)}
                    className="px-3.5 py-2 text-xs font-medium text-stone-600 bg-white border border-stone-300 rounded-xl hover:bg-stone-50"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingItem || isSyncing}
                    className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-xl hover:bg-[var(--site-primary-hover)] disabled:opacity-50"
                  >
                    {isSavingItem
                      ? '儲存至 Google Sheet...'
                      : isNewItem
                        ? '發布並儲存'
                        : '儲存變更'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Active Category Section Header */}
          <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-stone-200">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-editorial text-base sm:text-lg font-bold text-stone-950 truncate">
                {currentMeta.label}
              </h2>
              <span className="hidden sm:inline text-xs text-stone-500 truncate">
                {currentMeta.description}
              </span>
            </div>
            <span className="text-xs font-mono-tabular font-semibold text-stone-500 shrink-0">
              {categoryItems.length} 筆
            </span>
          </div>

          {/* Interactive Calendar View when activeCategory === '行事曆' */}
          {activeCategory === '行事曆' && (
            <div className="bg-white border border-stone-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-editorial text-base font-bold text-stone-950">
                  {calendarCursor.year} 年 {calendarCursor.month + 1} 月行事曆
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    aria-label="上個月"
                    className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-700"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      setCalendarCursor({
                        year: now.getFullYear(),
                        month: now.getMonth(),
                      });
                      setSelectedCalendarDate(null);
                    }}
                    className="px-2.5 py-1 text-xs font-medium rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-700"
                  >
                    本月
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    aria-label="下個月"
                    className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-700"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-stone-500 pb-1 border-b border-stone-100">
                {WEEKDAY_LABELS.map((wd) => (
                  <div key={wd} className="py-1">
                    週{wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map((cell, idx) => {
                  if (!cell.iso || !cell.dayNum) {
                    return (
                      <div
                        key={`empty-${idx}`}
                        className="h-14 sm:h-16 rounded-lg bg-stone-50/50"
                      />
                    );
                  }
                  const dayEvents = eventsByDateMap.get(cell.iso) || [];
                  const isToday = cell.iso === todayIso;
                  const isSelected = cell.iso === selectedCalendarDate;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() =>
                        setSelectedCalendarDate((prev) =>
                          prev === cell.iso ? null : cell.iso,
                        )
                      }
                      className={`h-14 sm:h-16 p-1 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                        isSelected
                          ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)]'
                          : isToday
                            ? 'bg-[var(--site-primary-soft)] border-[var(--site-primary-border)] text-stone-950'
                            : 'bg-white border-stone-200/80 hover:border-stone-300 text-stone-800'
                      }`}
                    >
                      <span className="text-[11px] font-mono-tabular font-semibold">
                        {cell.dayNum}
                      </span>
                      {dayEvents.length > 0 && (
                        <div className="space-y-0.5 overflow-hidden">
                          <div
                            className={`text-[10px] leading-tight truncate px-1 py-0.5 rounded ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-[var(--site-primary-soft)] text-[var(--site-primary)] font-medium'
                            }`}
                          >
                            {dayEvents[0].title}
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedCalendarDate && (
                <div className="flex items-center justify-between text-xs pt-1 text-stone-600">
                  <span>目前篩選日期：{selectedCalendarDate}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedCalendarDate(null)}
                    className="text-[var(--site-primary)] font-semibold hover:underline"
                  >
                    顯示本月全部活動
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Items Feed */}
          {(activeCategory === '行事曆' ? displayedCalendarItems : categoryItems)
            .length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-2.5 max-w-lg mx-auto my-6">
              <FolderOpen className="w-8 h-8 text-stone-400 mx-auto" />
              <p className="text-sm font-medium text-stone-700">
                {searchQuery.trim()
                  ? `找不到符合「${searchQuery}」的${activeCategory}項目`
                  : `目前「${activeCategory}」尚無內容`}
              </p>
              {searchQuery.trim() ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)]"
                >
                  清除搜尋
                </button>
              ) : (
                canManage && (
                  <button
                    type="button"
                    onClick={openCreateForm}
                    className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>立即新增第一則{activeCategory}</span>
                  </button>
                )
              )}
            </div>
          ) : viewMode === 'directory' ? (
            <section className="bg-white rounded-2xl border border-stone-200 overflow-hidden divide-y divide-stone-100">
              {(activeCategory === '行事曆'
                ? displayedCalendarItems
                : categoryItems
              ).map((item) => {
                const isConfirmingDel = confirmDeleteId === item.id;
                return (
                  <div
                    key={`${item.id}-${item.rowIndex ?? item.date}`}
                    className="px-4 py-3.5 hover:bg-[#FBF9F5] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-xs font-mono-tabular font-semibold text-[var(--site-primary)] shrink-0">
                          {item.date}
                          {item.endDate ? ` ~ ${item.endDate}` : ''}
                        </span>
                        {item.isPinned && (
                          <span className="text-xs font-semibold text-[#9A3412] shrink-0">
                            置頂
                          </span>
                        )}
                        {!item.isPublished && canManage && (
                          <span className="text-xs font-semibold text-amber-800 shrink-0">
                            草稿
                          </span>
                        )}
                        <span className="font-editorial text-base sm:text-[17px] font-bold text-stone-950 leading-snug">
                          {item.title}
                        </span>
                      </div>
                      {(item.summary || item.content) && (
                        <p className="text-xs text-stone-600 line-clamp-1">
                          {item.summary || item.content}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {item.fileUrl &&
                        (isEmbeddedReaderDocumentUrl(item.fileUrl) ? (
                          <button
                            type="button"
                            onClick={() =>
                              setViewingEbook(
                                classBoardItemToEbookResource(
                                  item,
                                  ownerName || siteTitle,
                                ),
                              )
                            }
                            className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            <span>閱讀電子書</span>
                          </button>
                        ) : (
                          <a
                            href={item.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span>{item.fileLabel || '附件'}</span>
                          </a>
                        ))}

                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(item)}
                            className="min-h-[36px] min-w-[36px] p-1.5 text-stone-600 bg-white border border-stone-200 rounded-lg hover:text-[var(--site-primary)] inline-flex items-center justify-center"
                            aria-label={`編輯 ${item.title}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {isConfirmingDel ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDelete(item)}
                                className="min-h-[36px] px-2.5 py-1 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700"
                              >
                                確認刪除
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[36px] px-2 py-1 text-xs text-stone-600 bg-stone-100 rounded-lg"
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="min-h-[36px] min-w-[36px] p-1.5 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 inline-flex items-center justify-center"
                              aria-label={`刪除 ${item.title}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(activeCategory === '行事曆'
                ? displayedCalendarItems
                : categoryItems
              ).map((item) => {
                const isConfirmingDel = confirmDeleteId === item.id;
                return (
                  <article
                    key={`${item.id}-${item.rowIndex ?? item.date}`}
                    className={`bg-white border rounded-2xl p-5 space-y-2.5 transition-colors flex flex-col justify-between shadow-[0_2px_10px_rgba(28,25,23,0.04)] ${
                      item.isPinned
                        ? 'border-[var(--site-primary-border)]'
                        : 'border-stone-200/90'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            <span className="font-mono-tabular font-semibold text-[var(--site-primary)]">
                              {item.date}
                              {item.endDate ? ` ~ ${item.endDate}` : ''}
                            </span>
                            {item.isPinned && (
                              <span className="inline-flex items-center gap-1 text-[#9A3412] font-semibold">
                                <Pin className="w-3 h-3" />
                                <span>置頂</span>
                              </span>
                            )}
                            {!item.isPublished && canManage && (
                              <span className="text-amber-800 font-semibold">
                                草稿
                              </span>
                            )}
                          </div>
                          <h3 className="font-editorial text-lg font-bold text-stone-950 break-words leading-snug">
                            {item.title}
                          </h3>
                        </div>

                        {canManage && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditForm(item)}
                              className="p-2 text-stone-500 hover:text-[var(--site-primary)] rounded-lg hover:bg-stone-100 transition-colors"
                              aria-label={`編輯 ${item.title}`}
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {isConfirmingDel ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(item)}
                                  className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700"
                                >
                                  確認刪除
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-xs text-stone-600 bg-stone-100 rounded-lg"
                                >
                                  取消
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="p-2 text-stone-500 hover:text-red-700 rounded-lg hover:bg-red-50 transition-colors"
                                aria-label={`刪除 ${item.title}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {item.summary && (
                        <p className="text-xs sm:text-sm font-medium text-stone-700">
                          {item.summary}
                        </p>
                      )}

                      {item.content && (
                        <div className="text-xs sm:text-sm text-stone-700 leading-relaxed whitespace-pre-line bg-[#FBF9F5] border border-stone-200/75 rounded-xl p-3.5">
                          {item.content}
                        </div>
                      )}
                    </div>

                    {item.fileUrl && (
                      <div className="pt-2.5 mt-1 border-t border-stone-100 flex flex-wrap items-center gap-2">
                        {isEmbeddedReaderDocumentUrl(item.fileUrl) ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setViewingEbook(
                                  classBoardItemToEbookResource(
                                    item,
                                    ownerName || siteTitle,
                                  ),
                                )
                              }
                              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors"
                            >
                              <BookOpen className="w-3.5 h-3.5 shrink-0" />
                              <span>閱讀電子書</span>
                            </button>
                            <a
                              href={item.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5 transition-colors"
                            >
                              {activeCategory === '檔案下載' ? (
                                <Download className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{item.fileLabel || '另開檔案'}</span>
                            </a>
                          </>
                        ) : (
                          <a
                            href={item.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-[var(--site-primary-soft)] border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] inline-flex items-center gap-1.5 transition-colors"
                          >
                            {activeCategory === '檔案下載' ? (
                              <Download className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Paperclip className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>
                              {item.fileLabel || '開啟 / 下載附件檔案'}
                            </span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
      )}

      <EbookViewerModal
        resource={viewingEbook}
        onClose={() => setViewingEbook(null)}
        onOpenShareQr={onOpenShareQr}
        onRequestSchoolSignIn={onConnectGoogleDrive}
      />
    </div>
  );
};
