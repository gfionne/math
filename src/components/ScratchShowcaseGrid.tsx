import React, {useEffect, useMemo, useState} from 'react';
import {
  Columns2,
  Columns3,
  Filter,
  Flag,
  Maximize2,
  MonitorPlay,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {ScratchShowcaseProject} from '../data/seedInteractiveTopics';
import {formatResourceGradeBand} from '../data/seedResources';
import {ResourceGradeBand} from '../types/journal';

export interface ScratchShowcaseItem extends ScratchShowcaseProject {
  topicId?: string;
  groupTitle?: string;
  author?: string;
  gradeBand?: string;
}

interface ScratchShowcaseGridProps {
  projects: ScratchShowcaseItem[];
  compact?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  canCreateWall?: boolean;
  onRequestCreateWall?: () => void;
  onResetFilters?: () => void;
  hasActiveFilters?: boolean;
}

const DEFAULT_PAGE_SIZE = 24;
const MAX_ACTIVE_LIVE_MOBILE = 2;
const MAX_ACTIVE_LIVE_DESKTOP = 4;

function formatGradeShort(grade?: string): string {
  if (!grade) return '';
  return formatResourceGradeBand(grade as ResourceGradeBand);
}

function getScratchThumbnailCandidates(
  projectId: string,
): {primary: string; fallback: string} {
  return {
    primary: `https://uploads.scratch.mit.edu/get_image/project/${projectId}_480x360.png`,
    fallback: `https://cdn2.scratch.mit.edu/get_image/project/${projectId}_480x360.png`,
  };
}

function buildAutoStartEmbedUrl(embedUrl: string): string {
  if (!embedUrl) return '';
  const separator = embedUrl.includes('?') ? '&' : '?';
  if (embedUrl.includes('turbowarp.org')) {
    return embedUrl.includes('autoplay')
      ? embedUrl
      : `${embedUrl}${separator}autoplay`;
  }
  return embedUrl.includes('autostart=')
    ? embedUrl
    : `${embedUrl}${separator}autostart=true`;
}

function extractClassLabelFromTitle(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) return '';

  // Match 3-digit Taiwan school class prefixes like 401, 402, 403, 404 (avoiding years like 2026)
  const leadingCode = trimmed.match(
    /^(?:班級|Class)?\s*([1-6](?:0[1-9]|1\d|2\d))(?:\s*班)?(?=\D|$)/i,
  );
  if (leadingCode) {
    return `${leadingCode[1]}班`;
  }

  const explicitCodeClass = trimmed.match(/([1-6](?:0[1-9]|1\d|2\d))\s*班/);
  if (explicitCodeClass) {
    return `${explicitCodeClass[1]}班`;
  }

  const namedClass = trimmed.match(
    /([一二三四五六1-6]年[甲乙丙丁戊己庚辛壬癸一二三四五六七八九十\d]{1,2}班)/,
  );
  if (namedClass) {
    return namedClass[1];
  }

  return '';
}

interface IndexedScratchShowcaseItem extends ScratchShowcaseItem {
  originalIndex: number;
  classLabel: string;
}

export const ScratchShowcaseGrid: React.FC<ScratchShowcaseGridProps> = ({
  projects,
  compact = false,
  emptyTitle = '目前沒有可展示的 Scratch 作品',
  emptyDescription = '點選右上角「新增互動專題」並選擇「Scratch 多作品牆」，貼上多個學生作品網址，即可讓所有舞台排成一頁、等待按下綠旗直接播放。',
  canCreateWall = false,
  onRequestCreateWall,
  onResetFilters,
  hasActiveFilters = false,
}) => {
  const [desktopCols, setDesktopCols] = useState<2 | 3>(compact ? 2 : 2);
  const [selectedGroup, setSelectedGroup] = useState<string>('全部分組');
  const [selectedClass, setSelectedClass] = useState<string>('全部班級');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeTileOrder, setActiveTileOrder] = useState<string[]>([]);
  const [resetCounts, setResetCounts] = useState<Record<string, number>>({});
  const [thumbStage, setThumbStage] = useState<Record<string, 0 | 1 | 2>>({});
  const [zoomedProject, setZoomedProject] =
    useState<ScratchShowcaseItem | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [showAllAtOnce, setShowAllAtOnce] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const maxActiveLive = isMobileViewport
    ? MAX_ACTIVE_LIVE_MOBILE
    : MAX_ACTIVE_LIVE_DESKTOP;

  useEffect(() => {
    setActiveTileOrder((prev) =>
      prev.length > maxActiveLive ? prev.slice(-maxActiveLive) : prev,
    );
  }, [maxActiveLive]);

  const indexedProjects = useMemo<IndexedScratchShowcaseItem[]>(
    () =>
      projects.map((proj, idx) => ({
        ...proj,
        originalIndex: idx + 1,
        classLabel: extractClassLabelFromTitle(proj.title),
      })),
    [projects],
  );

  const groupOptions = useMemo(() => {
    const counts = new Map<string, number>();
    indexedProjects.forEach((proj) => {
      const key = proj.groupTitle?.trim();
      if (!key) return;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([name, count]) => ({
      name,
      count,
    }));
  }, [indexedProjects]);

  const classOptions = useMemo(() => {
    const counts = new Map<string, number>();
    indexedProjects.forEach((proj) => {
      if (selectedGroup !== '全部分組' && proj.groupTitle?.trim() !== selectedGroup) {
        return;
      }
      if (!proj.classLabel) return;
      counts.set(proj.classLabel, (counts.get(proj.classLabel) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'zh-Hant', {numeric: true}))
      .map(([name, count]) => ({name, count}));
  }, [indexedProjects, selectedGroup]);

  useEffect(() => {
    if (
      selectedGroup !== '全部分組' &&
      !groupOptions.some((g) => g.name === selectedGroup)
    ) {
      setSelectedGroup('全部分組');
    }
  }, [groupOptions, selectedGroup]);

  useEffect(() => {
    if (
      selectedClass !== '全部班級' &&
      !classOptions.some((c) => c.name === selectedClass)
    ) {
      setSelectedClass('全部班級');
    }
  }, [classOptions, selectedClass]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredProjects = useMemo(() => {
    return indexedProjects.filter((p) => {
      if (selectedGroup !== '全部分組' && p.groupTitle?.trim() !== selectedGroup) {
        return false;
      }
      if (selectedClass !== '全部班級' && p.classLabel !== selectedClass) {
        return false;
      }
      if (normalizedSearch) {
        const haystack = [
          p.title,
          p.author || '',
          p.groupTitle || '',
          p.classLabel,
          p.projectId,
          `#${String(p.originalIndex).padStart(2, '0')}`,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(normalizedSearch)) {
          return false;
        }
      }
      return true;
    });
  }, [indexedProjects, selectedGroup, selectedClass, normalizedSearch]);

  const isLocallyFiltered =
    selectedGroup !== '全部分組' ||
    selectedClass !== '全部班級' ||
    normalizedSearch.length > 0;

  const resetLocalFilters = () => {
    setSelectedGroup('全部分組');
    setSelectedClass('全部班級');
    setSearchQuery('');
  };

  useEffect(() => {
    setPageIndex(0);
    setActiveTileOrder([]);
  }, [selectedGroup, selectedClass, normalizedSearch, projects.length]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredProjects.length / DEFAULT_PAGE_SIZE),
  );
  const clampedPageIndex = Math.min(pageIndex, totalPages - 1);

  const visibleProjects = useMemo(() => {
    if (showAllAtOnce || filteredProjects.length <= DEFAULT_PAGE_SIZE) {
      return filteredProjects;
    }
    const start = clampedPageIndex * DEFAULT_PAGE_SIZE;
    return filteredProjects.slice(start, start + DEFAULT_PAGE_SIZE);
  }, [filteredProjects, showAllAtOnce, clampedPageIndex]);

  useEffect(() => {
    if (!zoomedProject) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setZoomedProject(null);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [zoomedProject]);

  const handleStartProject = (key: string) => {
    setActiveTileOrder((prev) => {
      const without = prev.filter((item) => item !== key);
      const next = [...without, key];
      return next.length > maxActiveLive ? next.slice(-maxActiveLive) : next;
    });
  };

  const handleResetProject = (key: string) => {
    setActiveTileOrder((prev) => prev.filter((item) => item !== key));
    setResetCounts((prev) => ({
      ...prev,
      [key]: (prev[key] || 0) + 1,
    }));
  };

  if (projects.length === 0) {
    return (
      <div className="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center space-y-3.5 max-w-lg mx-auto my-6">
        <MonitorPlay className="w-8 h-8 text-stone-400 mx-auto" />
        <div className="font-editorial text-lg font-bold text-stone-950">
          {emptyTitle}
        </div>
        <p className="text-sm text-stone-600 leading-relaxed max-w-md mx-auto">
          {emptyDescription}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {hasActiveFilters && onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-300 rounded-lg hover:bg-stone-200/70 transition-colors whitespace-nowrap shrink-0"
            >
              顯示全部作品
            </button>
          )}
          {canCreateWall && onRequestCreateWall && (
            <button
              type="button"
              onClick={onRequestCreateWall}
              className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>新增 Scratch 多作品牆</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const gridClass = compact
    ? 'grid grid-cols-1 sm:grid-cols-2 gap-4'
    : desktopCols === 3
      ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5'
      : 'grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6';

  return (
    <div className="space-y-4">
      {/* Control & Filter Strip */}
      <div className="bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
            <span className="font-mono-tabular text-xs font-bold text-[#1E3A8A] whitespace-nowrap">
              {isLocallyFiltered
                ? `篩選顯示 ${filteredProjects.length} / 共 ${projects.length} 件 Scratch 作品`
                : `共 ${projects.length} 件 Scratch 作品`}
            </span>
            <span aria-hidden="true" className="text-stone-300 hidden sm:inline">
              ·
            </span>
            <span className="text-xs text-stone-600">
              點擊任一舞台中央綠旗即啟動遊玩（為防止裝置閃退，最多同時運行{' '}
              {maxActiveLive} 個舞台）
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeTileOrder.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTileOrder([])}
                className="h-8 px-2.5 text-xs font-semibold text-stone-700 bg-[#FBF9F5] border border-stone-200 rounded-lg hover:border-[#1E3A8A]/45 hover:text-[#1E3A8A] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>全部重設</span>
              </button>
            )}

            {!compact && (
              <div
                className="hidden md:inline-flex bg-[#F7F4EE] border border-stone-200 rounded-lg p-0.5 shrink-0"
                role="group"
                aria-label="切換作品牆欄數"
              >
                <button
                  type="button"
                  onClick={() => setDesktopCols(2)}
                  className={`h-7 px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                    desktopCols === 2
                      ? 'bg-white text-[#1E3A8A] shadow-2xs'
                      : 'text-stone-600 hover:text-stone-950'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5 shrink-0" />
                  <span>2 欄大舞台</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopCols(3)}
                  className={`h-7 px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                    desktopCols === 3
                      ? 'bg-white text-[#1E3A8A] shadow-2xs'
                      : 'text-stone-600 hover:text-stone-950'
                  }`}
                >
                  <Columns3 className="w-3.5 h-3.5 shrink-0" />
                  <span>3 欄總覽</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {(projects.length > 1 ||
          groupOptions.length > 1 ||
          classOptions.length > 1) && (
          <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
              <Search
                className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋作品名稱、班級或學生..."
                aria-label="搜尋 Scratch 作品"
                className="w-full h-8 pl-8 pr-7 text-xs bg-[#FBF9F5] border border-stone-200 text-stone-900 placeholder:text-stone-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] focus:bg-white"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="清除搜尋關鍵字"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 text-stone-400 hover:text-stone-700 rounded inline-flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {groupOptions.length > 1 && (
              <select
                aria-label="篩選作品所屬專題"
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
                className="h-8 px-2.5 text-xs font-medium bg-[#FBF9F5] border border-stone-200 text-stone-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] max-w-[200px] truncate"
              >
                <option value="全部分組">
                  全部主題 ({projects.length})
                </option>
                {groupOptions.map((g) => (
                  <option key={g.name} value={g.name}>
                    {g.name} ({g.count})
                  </option>
                ))}
              </select>
            )}

            {classOptions.length > 1 &&
              (classOptions.length <= 7 ? (
                <div
                  className="flex flex-wrap items-center gap-1"
                  role="group"
                  aria-label="依班級篩選作品"
                >
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500 mr-0.5 whitespace-nowrap">
                    <Filter className="w-3 h-3 shrink-0" />
                    <span>班級</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedClass('全部班級')}
                    className={`h-7 px-2.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      selectedClass === '全部班級'
                        ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                        : 'bg-[#FBF9F5] text-stone-700 border-stone-200 hover:border-[#1E3A8A]/45'
                    }`}
                  >
                    全部
                  </button>
                  {classOptions.map((cls) => {
                    const active = selectedClass === cls.name;
                    return (
                      <button
                        key={cls.name}
                        type="button"
                        onClick={() =>
                          setSelectedClass(active ? '全部班級' : cls.name)
                        }
                        className={`h-7 px-2.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                            : 'bg-[#FBF9F5] text-stone-700 border-stone-200 hover:border-[#1E3A8A]/45'
                        }`}
                      >
                        {cls.name} ({cls.count})
                      </button>
                    );
                  })}
                </div>
              ) : (
                <select
                  aria-label="依班級篩選作品"
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="h-8 px-2.5 text-xs font-medium bg-[#FBF9F5] border border-stone-200 text-stone-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                >
                  <option value="全部班級">全部班級</option>
                  {classOptions.map((cls) => (
                    <option key={cls.name} value={cls.name}>
                      {cls.name} ({cls.count})
                    </option>
                  ))}
                </select>
              ))}

            {isLocallyFiltered && (
              <button
                type="button"
                onClick={resetLocalFilters}
                className="h-7 px-2.5 text-xs font-semibold text-[#1E3A8A] bg-[#EFF4FA] border border-[#1E3A8A]/25 rounded-lg hover:bg-[#1E3A8A] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                清除篩選
              </button>
            )}
          </div>
        )}
      </div>

      {/* Multi-Scratch Embed Grid or Filtered Empty State */}
      {filteredProjects.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-3">
          <Search className="w-7 h-7 text-stone-400 mx-auto" />
          <div className="font-editorial text-base font-bold text-stone-950">
            找不到符合篩選條件的 Scratch 作品
          </div>
          <p className="text-xs sm:text-sm text-stone-600">
            請調整搜尋關鍵字或班級篩選條件。
          </p>
          <button
            type="button"
            onClick={resetLocalFilters}
            className="min-h-[36px] px-4 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] transition-colors whitespace-nowrap"
          >
            清除篩選（顯示全部 {projects.length} 件）
          </button>
        </div>
      ) : (
        <div className={gridClass}>
          {visibleProjects.map((proj) => {
            const tileKey = `${proj.topicId || 'wall'}-${proj.id}-${proj.originalIndex}`;
            const resetSeq = resetCounts[tileKey] || 0;
            const isLive = !zoomedProject && activeTileOrder.includes(tileKey);
            const stageFailure = thumbStage[tileKey] || 0;
            const thumbUrls = getScratchThumbnailCandidates(proj.projectId);
            const thumbSrc =
              stageFailure === 0 ? thumbUrls.primary : thumbUrls.fallback;
            const gradeText = formatGradeShort(proj.gradeBand);
            const metaParts = [
              `#${String(proj.originalIndex).padStart(2, '0')}`,
              proj.groupTitle && groupOptions.length > 1
                ? proj.groupTitle
                : undefined,
              gradeText || undefined,
              proj.author || undefined,
            ].filter(Boolean);

            return (
              <article
                key={tileKey}
                className="rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-2xs hover:border-[#1E3A8A]/40 transition-colors flex flex-col"
              >
                <div className="px-3.5 py-2.5 bg-[#FBF9F5] border-b border-stone-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono-tabular text-[11px] font-medium text-stone-500 truncate">
                      {metaParts.join(' · ')}
                    </div>
                    <h3 className="font-editorial text-sm sm:text-[15px] font-bold text-stone-950 truncate mt-0.5">
                      {proj.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isLive && (
                      <button
                        type="button"
                        onClick={() => handleResetProject(tileKey)}
                        title="重設回綠旗待機畫面"
                        className="h-7 px-2 text-[11px] font-semibold text-stone-700 bg-white border border-stone-200 rounded-md hover:border-[#1E3A8A]/45 hover:text-[#1E3A8A] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3 h-3 shrink-0" />
                        <span>重設</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setZoomedProject(proj)}
                      title="放大檢視單一舞台"
                      className="h-7 px-2 text-[11px] font-semibold text-[#1E3A8A] bg-[#EFF4FA] border border-[#1E3A8A]/25 rounded-md hover:bg-[#1E3A8A] hover:text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Maximize2 className="w-3 h-3 shrink-0" />
                      <span>放大</span>
                    </button>
                  </div>
                </div>

                <div className="relative w-full aspect-[485/402] bg-[#F7F4EE] overflow-hidden">
                  {isLive ? (
                    <iframe
                      key={`${tileKey}-r${resetSeq}`}
                      src={buildAutoStartEmbedUrl(proj.embedUrl)}
                      title={proj.title}
                      allow="autoplay; fullscreen"
                      className="w-full h-full border-0 block bg-white"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleStartProject(tileKey)}
                      aria-label={`點擊綠旗播放：${proj.title}`}
                      className="group relative w-full h-full block text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1E3A8A]"
                    >
                      {stageFailure < 2 ? (
                        <img
                          src={thumbSrc}
                          alt={proj.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setThumbStage((prev) => ({
                              ...prev,
                              [tileKey]: Math.min(2, (prev[tileKey] ?? 0) + 1) as
                                | 0
                                | 1
                                | 2,
                            }))
                          }
                          className="w-full h-full object-cover bg-white transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      ) : (
                        <div className="w-full h-full bg-[#EFF4FA] flex items-center justify-center px-6 text-center">
                          <span className="font-editorial text-base font-bold text-[#1E3A8A] line-clamp-2">
                            {proj.title}
                          </span>
                        </div>
                      )}

                      <div className="absolute inset-0 bg-stone-950/12 group-hover:bg-stone-950/5 transition-colors flex flex-col items-center justify-center gap-2.5 p-4">
                        <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/95 border border-stone-200/90 shadow-lg flex items-center justify-center transition-transform duration-200 group-hover:scale-110 group-active:scale-95">
                          <Flag
                            className="w-8 h-8 sm:w-10 sm:h-10 text-[#16A34A] fill-[#16A34A]"
                            aria-hidden="true"
                          />
                        </span>
                        <span className="px-3 py-1 rounded-md bg-white/95 border border-stone-200/90 shadow-xs text-[11px] sm:text-xs font-semibold text-stone-900 whitespace-nowrap">
                          點擊綠旗播放
                        </span>
                      </div>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination Bar */}
      {filteredProjects.length > DEFAULT_PAGE_SIZE && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#FBF9F5] border border-stone-200 rounded-xl text-xs">
          <div className="text-stone-600">
            {showAllAtOnce
              ? `目前同頁顯示全部 ${filteredProjects.length} 件舞台`
              : `每頁顯示 ${DEFAULT_PAGE_SIZE} 件（第 ${clampedPageIndex + 1} / ${totalPages} 頁）`}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {!showAllAtOnce &&
              Array.from({length: totalPages}).map((_, idx) => {
                const start = idx * DEFAULT_PAGE_SIZE + 1;
                const end = Math.min(
                  (idx + 1) * DEFAULT_PAGE_SIZE,
                  filteredProjects.length,
                );
                const active = idx === clampedPageIndex;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setPageIndex(idx)}
                    className={`h-7 px-2.5 font-mono-tabular font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                        : 'bg-white text-stone-700 border-stone-200 hover:border-[#1E3A8A]/45'
                    }`}
                  >
                    {start}–{end}
                  </button>
                );
              })}
            <button
              type="button"
              onClick={() => setShowAllAtOnce((v) => !v)}
              className="h-7 px-2.5 font-semibold text-[#1E3A8A] bg-white border border-[#1E3A8A]/30 rounded-md hover:bg-[#EFF4FA] transition-colors whitespace-nowrap shrink-0"
            >
              {showAllAtOnce ? '改為分頁顯示' : '全部同頁展開'}
            </button>
          </div>
        </div>
      )}

      {/* Single-Project Lightbox Zoom */}
      {zoomedProject && (
        <div
          className="fixed inset-0 z-[70] bg-stone-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`放大檢視：${zoomedProject.title}`}
          onClick={() => setZoomedProject(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3 bg-[#FBF9F5] border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                {zoomedProject.groupTitle && (
                  <div className="text-[11px] font-medium text-stone-500 truncate">
                    {zoomedProject.groupTitle}
                    {zoomedProject.author ? ` · ${zoomedProject.author}` : ''}
                  </div>
                )}
                <h4 className="font-editorial text-base sm:text-lg font-bold text-stone-950 truncate">
                  {zoomedProject.title}
                </h4>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setZoomedProject(null)}
                  aria-label="關閉放大檢視"
                  className="h-8 w-8 text-stone-500 hover:text-stone-950 hover:bg-stone-100 rounded-lg inline-flex items-center justify-center shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 bg-[#F7F4EE] flex items-center justify-center">
              <div className="w-full max-w-3xl aspect-[485/402] bg-white rounded-xl overflow-hidden border border-stone-200 shadow-sm">
                <iframe
                  src={zoomedProject.embedUrl}
                  title={zoomedProject.title}
                  allow="autoplay; fullscreen"
                  className="w-full h-full border-0 block bg-white"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
