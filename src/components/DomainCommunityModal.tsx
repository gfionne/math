import React, {useEffect, useMemo, useRef, useState} from 'react';
import {User} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CalendarCheck,
  FileText,
  GalleryHorizontalEnd,
  LayoutGrid,
  List,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {JournalPost} from '../types/journal';
import {isHmesStudentEmail} from '../services/googleAuth';
import {
  formatCategoryDisplay,
  getCategoryAccent,
  TopicGroup,
} from '../utils/postFormatting';
import {ArticleCard} from './ArticleCard';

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
  checkPostLocked: (post: JournalPost) => boolean;
  onOpenQuickSwipeDeck: () => void;
  onOpenShareQr: (url: string, title: string) => void;
  onRefreshSync: () => void;
  isSyncing: boolean;
  canEdit: boolean;
  onOpenEditor: () => void;
  onOpenRssImport: () => void;
  disableEscapeClose?: boolean;
}

type CommunityViewMode = 'cards' | 'list';

export const DomainCommunityModal: React.FC<DomainCommunityModalProps> = ({
  isOpen,
  onClose,
  siteTitle,
  channelLabel = '領域社群',
  spreadsheetId,
  posts,
  filteredPosts,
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
  checkPostLocked,
  onOpenQuickSwipeDeck,
  onOpenShareQr,
  onRefreshSync,
  isSyncing,
  canEdit,
  onOpenEditor,
  onOpenRssImport,
  disableEscapeClose = false,
}) => {
  const [viewMode, setViewMode] = useState<CommunityViewMode>('cards');
  const categoryBarRef = useRef<HTMLDivElement | null>(null);
  const categoryTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disableEscapeClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, disableEscapeClose, onClose]);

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
    bar.scrollTo({left: Math.max(0, targetLeft), behavior: 'smooth'});
  }, [selectedCategory]);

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

  const shouldShowGroupedByTopic =
    viewMode === 'cards' &&
    selectedCategory === '全部分類' &&
    searchQuery.trim() === '' &&
    topicGroups.length > 1;

  return (
    <div
      className="fixed inset-0 z-[45] bg-[#FBF9F5] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={channelLabel}
    >
      {/* Top Bar: Clean 3-Zone Editorial Header */}
      <header className="bg-white border-b border-stone-200 shrink-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>返回</span>
            </button>
            <div className="min-w-0 flex items-baseline gap-2.5">
              <h1 className="font-editorial text-base sm:text-xl font-bold text-stone-950 truncate">
                {channelLabel}
              </h1>
              <span className="hidden md:inline-flex items-center gap-1 text-xs font-mono-tabular text-stone-500 whitespace-nowrap shrink-0">
                {isLocked ? (
                  <>
                    <Lock className="w-3 h-3 text-amber-700" />
                    <span className="text-amber-800 font-medium">
                      限西門教師 · @hmes.tp.edu.tw
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="text-emerald-800 font-medium">
                      已驗證西門教師 · 共 {filteredPosts.length} 篇文章
                    </span>
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isLocked && (
              <>
                <div
                  className="inline-flex p-0.5 rounded-lg bg-[#F7F4EE] border border-stone-200"
                  role="tablist"
                  aria-label="領域社群檢視模式"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'cards'}
                    onClick={() => setViewMode('cards')}
                    className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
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
                    role="tab"
                    aria-selected={viewMode === 'list'}
                    onClick={() => setViewMode('list')}
                    className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === 'list'
                        ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                        : 'text-stone-600 hover:text-stone-950'
                    }`}
                  >
                    <List className="w-3.5 h-3.5 shrink-0" />
                    <span>目錄</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onOpenQuickSwipeDeck}
                  disabled={filteredPosts.length === 0}
                  title="開啟滑動快覽"
                  className="hidden sm:inline-flex min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-white border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:bg-[var(--site-primary-soft)] disabled:opacity-40 items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <GalleryHorizontalEnd className="w-3.5 h-3.5 shrink-0" />
                  <span>滑動快覽</span>
                </button>

                {onOpenMeetingCheckin && (
                  <button
                    type="button"
                    onClick={onOpenMeetingCheckin}
                    className="hidden md:inline-flex min-h-[36px] px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>會議簽到</span>
                  </button>
                )}

                {canEdit && (
                  <button
                    type="button"
                    onClick={onOpenEditor}
                    className="hidden sm:inline-flex min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>新增文章</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onOpenShareQr(communityShareUrl, `${siteTitle} · ${channelLabel}`)
                  }
                  title="顯示領域社群專區 QR Code"
                  aria-label="顯示領域社群專區 QR Code"
                  className="min-h-[36px] min-w-[36px] p-2 text-stone-700 bg-white border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] inline-flex items-center justify-center transition-colors shrink-0"
                >
                  <QrCode className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onRefreshSync}
                  disabled={isSyncing}
                  title="從 Google Sheet 重新同步領域社群資料"
                  aria-label="重新同步領域社群"
                  className="min-h-[36px] min-w-[36px] p-2 text-stone-700 bg-white border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] inline-flex items-center justify-center transition-colors disabled:opacity-50 shrink-0"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
                  />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={`關閉${channelLabel}`}
              className="min-h-[36px] min-w-[36px] p-2 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area: Strictly Gated for Ximen Teachers when Locked */}
      {isLocked ? (
        <div className="flex-1 overflow-y-auto flex items-center justify-center p-4 sm:p-8">
          <section
            aria-label="領域社群西門教師驗證閘門"
            className="max-w-lg w-full bg-white border border-stone-200 rounded-2xl shadow-sm p-6 sm:p-8 space-y-5"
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
              西門國小教職員帳號登入開啟（已自動排除學生帳號 hmes1xxxxx / s1xxxxx）。
            </p>

            {user?.email && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                <div className="font-semibold">
                  {isHmesStudentEmail(user.email)
                    ? '偵測到西門學生帳號（無法開啟教師社群）'
                    : '目前帳號未具備西門教師專區存取權限'}
                </div>
                <div className="text-amber-900 break-all leading-relaxed">
                  {isHmesStudentEmail(user.email) ? (
                    <>
                      目前登入帳號為{' '}
                      <span className="font-mono-tabular font-semibold">
                        {user.email}
                      </span>
                      （西門國小學生帳號，系統已排除教師專區權限）。同學免登入即可直接瀏覽首頁教學資源與學力檢測題庫；教師請切換為教職員 Google 帳號開啟。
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
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6">
            {/* Search & Filter Control Panel */}
            <section className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => onSearchQueryChange(e.target.value)}
                    placeholder={`搜尋 ${posts.length} 篇領域社群文章、會議紀錄、教案或作者...`}
                    aria-label="搜尋領域社群文章"
                    className="w-full h-10 pl-9 pr-3 text-sm text-stone-900 placeholder:text-stone-400 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] focus:bg-white"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    aria-label="篩選領域社群學年度"
                    value={selectedYear}
                    onChange={(e) => onSelectYear(e.target.value)}
                    className="h-10 pl-3 pr-8 text-xs sm:text-sm font-medium text-stone-800 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer shrink-0"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr} ({yearCounts.get(yr) ?? 0})
                      </option>
                    ))}
                  </select>

                  {canShowDraftsToggle && (
                    <label className="px-2.5 h-10 inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 bg-[#FBF9F5] border border-stone-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                      <input
                        type="checkbox"
                        checked={includeDrafts}
                        onChange={(e) => onToggleIncludeDrafts(e.target.checked)}
                        className="rounded border-stone-300 text-[var(--site-primary)] focus:ring-[var(--site-primary)]"
                      />
                      <span>顯示草稿</span>
                    </label>
                  )}

                  {hasAnyFilter && (
                    <button
                      type="button"
                      onClick={onResetFilters}
                      className="h-10 px-3 text-xs font-semibold text-stone-700 bg-white border border-stone-300 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] transition-colors whitespace-nowrap shrink-0"
                    >
                      重設篩選
                    </button>
                  )}
                </div>
              </div>

              {/* Topic Filter Tabs */}
              <div
                ref={categoryBarRef}
                role="tablist"
                aria-label="領域社群主題分類"
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t border-stone-100"
              >
                {availableCategories.map((cat) => {
                  const isAll = cat === '全部分類';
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
                      className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                        active
                          ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] border-[var(--site-primary)] font-semibold'
                          : 'bg-white text-stone-700 border-stone-200 hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)]'
                      }`}
                    >
                      <span>{isAll ? '全部主題' : cat}</span>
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
            </section>

            {/* Articles View */}
            {filteredPosts.length === 0 ? (
              posts.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-4">
                  <BookOpen className="w-8 h-8 text-[var(--site-primary)] mx-auto" />
                  <h2 className="font-editorial text-lg font-bold text-stone-900">
                    尚未建立領域社群文章
                  </h2>
                  <p className="text-sm text-stone-600 max-w-md mx-auto">
                    目前試算表尚未寫入領域社群文章。管理教師可直接新增文章或從 RSS / Blogger 批次匯入。
                  </p>
                  {canEdit && (
                    <div className="flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={onOpenEditor}
                        className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] transition-colors"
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
                  )}
                </div>
              ) : (
                <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
                  <BookOpen className="w-8 h-8 text-stone-400 mx-auto" />
                  <p className="text-sm text-stone-600">
                    找不到符合目前學年度或關鍵字篩選的領域社群文章。
                  </p>
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] transition-colors"
                  >
                    重設篩選條件
                  </button>
                </div>
              )
            ) : viewMode === 'list' ? (
              <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F7F4EE] border-b border-stone-200 text-xs font-semibold text-stone-700">
                        <th className="py-3.5 px-5 whitespace-nowrap">學年度</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">發布日期</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">主題分類</th>
                        <th className="py-3.5 px-4">文章標題</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">雲端資源</th>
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
                                  <span>限西門教師</span>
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
                                <span>{locked ? '請登入觀看' : '閱讀全文'}</span>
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
            ) : shouldShowGroupedByTopic ? (
              <div className="space-y-8">
                {topicGroups.map((group, groupIdx) => {
                  const accent = getCategoryAccent(group.topic);
                  return (
                    <section key={group.topic} className="space-y-3.5">
                      <div className="flex items-center justify-between gap-3 pb-2 border-b border-stone-200">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`font-mono-tabular text-xs font-bold px-2 py-0.5 rounded bg-white border border-stone-200 ${accent.textClass}`}
                          >
                            {String(groupIdx + 1).padStart(2, '0')}
                          </span>
                          <h2 className="font-editorial text-lg sm:text-xl font-bold text-stone-950 truncate">
                            {group.topic}
                          </h2>
                        </div>
                        <span className="text-xs font-mono-tabular text-stone-500 whitespace-nowrap shrink-0">
                          {group.posts.length} 篇
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                        {group.posts.map((post, idx) => (
                          <ArticleCard
                            key={`${group.topic}-${post.slug}-${post.rowIndex ?? idx}`}
                            post={post}
                            onSelect={onSelectPost}
                            isLocked={checkPostLocked(post)}
                          />
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {filteredPosts.map((post, idx) => (
                  <ArticleCard
                    key={`${post.slug}-${post.rowIndex ?? idx}`}
                    post={post}
                    onSelect={onSelectPost}
                    isLocked={checkPostLocked(post)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
