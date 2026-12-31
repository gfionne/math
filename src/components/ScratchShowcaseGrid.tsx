import React, {useEffect, useMemo, useState} from 'react';
import {
  Columns2,
  Columns3,
  Flag,
  Maximize2,
  MonitorPlay,
  Plus,
  RotateCcw,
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

  const groupOptions = useMemo(() => {
    const counts = new Map<string, number>();
    projects.forEach((proj) => {
      const key = proj.groupTitle?.trim();
      if (!key) return;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([name, count]) => ({
      name,
      count,
    }));
  }, [projects]);

  useEffect(() => {
    if (
      selectedGroup !== '全部分組' &&
      !groupOptions.some((g) => g.name === selectedGroup)
    ) {
      setSelectedGroup('全部分組');
    }
  }, [groupOptions, selectedGroup]);

  const filteredProjects = useMemo(() => {
    if (selectedGroup === '全部分組') return projects;
    return projects.filter((p) => p.groupTitle?.trim() === selectedGroup);
  }, [projects, selectedGroup]);

  useEffect(() => {
    setPageIndex(0);
    setActiveTileOrder([]);
  }, [selectedGroup, projects.length]);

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
      {/* Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 bg-white border border-stone-200 rounded-xl">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
          <span className="font-mono-tabular text-xs font-bold text-[#1E3A8A] whitespace-nowrap">
            共 {filteredProjects.length} 件 Scratch 作品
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

      {/* Multi-Scratch Embed Grid: lightweight thumbnails with Green Flag trigger -> LRU live iframe */}
      <div className={gridClass}>
        {visibleProjects.map((proj, idx) => {
          const globalIndex =
            (showAllAtOnce ? 0 : clampedPageIndex * DEFAULT_PAGE_SIZE) + idx + 1;
          const tileKey = `${proj.topicId || 'wall'}-${proj.id}-${idx}`;
          const resetSeq = resetCounts[tileKey] || 0;
          const isLive = !zoomedProject && activeTileOrder.includes(tileKey);
          const stageFailure = thumbStage[tileKey] || 0;
          const thumbUrls = getScratchThumbnailCandidates(proj.projectId);
          const thumbSrc =
            stageFailure === 0 ? thumbUrls.primary : thumbUrls.fallback;
          const gradeText = formatGradeShort(proj.gradeBand);
          const metaParts = [
            `#${String(globalIndex).padStart(2, '0')}`,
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
