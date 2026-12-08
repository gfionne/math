import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ChevronDown,
  ChevronUp,
  ChevronsUp,
  ChevronsUpDown,
  Layers,
} from 'lucide-react';

interface VerticalSnapCardFeedProps<T> {
  items: T[];
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => React.ReactNode;
  getItemTitle?: (item: T) => string;
  itemUnitLabel?: string;
  resetKey?: string | number;
  className?: string;
  overscrollContain?: boolean;
  ariaLabel?: string;
}

export function VerticalSnapCardFeed<T>({
  items,
  getKey,
  renderItem,
  getItemTitle,
  itemUnitLabel = '張',
  resetKey,
  className = '',
  overscrollContain = true,
  ariaLabel = '垂直滑動卡片瀏覽',
}: VerticalSnapCardFeedProps<T>) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const rafScrollRef = useRef<number | null>(null);

  useEffect(() => {
    slideRefs.current = slideRefs.current.slice(0, items.length);
    setActiveIndex((prev) =>
      items.length === 0 ? 0 : Math.min(prev, items.length - 1),
    );
  }, [items.length]);

  useEffect(() => {
    setActiveIndex(0);
    if (scrollerRef.current) {
      scrollerRef.current.scrollTo({top: 0, behavior: 'auto'});
    }
  }, [resetKey]);

  const computeClosestIndex = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || items.length === 0) return;
    const scrollerTop = scroller.scrollTop;
    let closestIdx = 0;
    let smallestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < items.length; i += 1) {
      const el = slideRefs.current[i];
      if (!el) continue;
      const dist = Math.abs(el.offsetTop - scrollerTop);
      if (dist < smallestDist) {
        smallestDist = dist;
        closestIdx = i;
      }
    }
    setActiveIndex(closestIdx);
  }, [items.length]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || items.length <= 1) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const raw = entry.target.getAttribute('data-snap-idx');
            const parsed = raw ? Number.parseInt(raw, 10) : -1;
            if (!Number.isNaN(parsed) && parsed >= 0) {
              bestRatio = entry.intersectionRatio;
              bestIdx = parsed;
            }
          }
        }
        if (bestIdx >= 0 && bestRatio >= 0.48) {
          setActiveIndex(bestIdx);
        }
      },
      {
        root: scroller,
        threshold: [0.5, 0.72, 0.9],
      },
    );

    slideRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [items]);

  useEffect(() => {
    return () => {
      if (rafScrollRef.current !== null) {
        window.cancelAnimationFrame(rafScrollRef.current);
      }
    };
  }, []);

  const handleScroll = () => {
    if (rafScrollRef.current !== null) return;
    rafScrollRef.current = window.requestAnimationFrame(() => {
      rafScrollRef.current = null;
      computeClosestIndex();
    });
  };

  const scrollToIndex = useCallback(
    (targetIdx: number) => {
      const clamped = Math.max(0, Math.min(items.length - 1, targetIdx));
      const scroller = scrollerRef.current;
      const targetEl = slideRefs.current[clamped];
      if (!scroller || !targetEl) return;
      setActiveIndex(clamped);
      scroller.scrollTo({
        top: Math.max(0, targetEl.offsetTop - 4),
        behavior: 'smooth',
      });
    },
    [items.length],
  );

  const totalCount = items.length;
  const safeIdx = totalCount === 0 ? 0 : Math.min(activeIndex, totalCount - 1);

  const visibleRailIndices = useMemo(() => {
    if (totalCount <= 1) return [];
    if (totalCount <= 9) {
      return Array.from({length: totalCount}, (_, idx) => idx);
    }
    const maxWindow = 7;
    let start = Math.max(0, safeIdx - Math.floor(maxWindow / 2));
    if (start + maxWindow > totalCount) {
      start = totalCount - maxWindow;
    }
    return Array.from({length: maxWindow}, (_, offset) => start + offset);
  }, [totalCount, safeIdx]);

  if (items.length === 0) {
    return null;
  }

  const progressPct = ((safeIdx + 1) / totalCount) * 100;
  const nextItem = safeIdx < totalCount - 1 ? items[safeIdx + 1] : null;
  const nextTitle = nextItem && getItemTitle ? getItemTitle(nextItem) : '';

  return (
    <div
      className={`flex flex-col min-h-0 rounded-2xl bg-gradient-to-b from-[#172645] via-[#1C2F54] to-[#111C34] border border-[#0F1B33] shadow-[0_14px_34px_-14px_rgba(12,29,71,0.45)] p-2.5 sm:p-4 text-white ${className}`}
      role="region"
      aria-label={ariaLabel}
    >
      {/* Top Card-Deck Status Strip */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-1 pb-2.5 text-xs">
        <div className="inline-flex items-center gap-2 font-semibold text-white/95 min-w-0">
          <span className="w-6 h-6 rounded-md bg-white/15 border border-white/20 inline-flex items-center justify-center shrink-0">
            <Layers className="w-3.5 h-3.5 text-sky-200" />
          </span>
          <span>卡片滑動瀏覽</span>
          <span aria-hidden="true" className="text-white/35">
            ·
          </span>
          <span className="font-mono-tabular font-bold text-amber-200 whitespace-nowrap">
            {String(safeIdx + 1).padStart(2, '0')} /{' '}
            {String(totalCount).padStart(2, '0')} {itemUnitLabel}
          </span>
        </div>

        {totalCount > 1 && (
          <span className="text-[11px] font-medium text-sky-100/85 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
            <ChevronsUpDown className="w-3.5 h-3.5 text-sky-200 shrink-0" />
            <span className="hidden sm:inline">上下滑動或點按換卡</span>
            <span className="sm:hidden">上下滑動換卡</span>
          </span>
        )}
      </div>

      {/* High-Contrast Stage Viewport + Right Vertical Dot Rail */}
      <div className="relative flex-1 min-h-0 flex items-stretch gap-2 sm:gap-3">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className={`relative flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden snap-y snap-mandatory no-scrollbar scroll-smooth touch-pan-y [-webkit-overflow-scrolling:touch] ${
            overscrollContain ? 'overscroll-contain' : 'overscroll-y-auto'
          } py-0.5 space-y-3`}
        >
          {items.map((item, idx) => {
            const isActive = idx === safeIdx;
            const hasMoreBelow = idx < totalCount - 1;
            return (
              <div
                key={getKey(item, idx)}
                ref={(el) => {
                  slideRefs.current[idx] = el;
                }}
                data-snap-idx={idx}
                className={`snap-start snap-always shrink-0 w-full flex flex-col justify-start px-0.5 sm:px-1 ${
                  totalCount > 1
                    ? 'h-[calc(100%-3rem)] sm:h-[calc(100%-3.5rem)]'
                    : 'h-full'
                }`}
              >
                <div
                  className={`relative w-full max-w-[460px] mx-auto h-full flex flex-col transition-all duration-300 ease-out origin-top ${
                    hasMoreBelow ? 'pb-2.5' : ''
                  } ${
                    isActive
                      ? 'opacity-100 scale-100'
                      : 'opacity-80 scale-[0.955]'
                  }`}
                >
                  {/* Layered White Paper Deck Silhouettes Behind Active Card */}
                  {hasMoreBelow && (
                    <>
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-7 bottom-0 h-5 rounded-b-2xl bg-white/35 border border-white/30"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-3.5 bottom-1.5 h-5 rounded-b-2xl bg-white/75 border border-white/60 shadow-sm"
                      />
                    </>
                  )}

                  {/* Tactile White Card Surface Popping Over Deep Navy Stage */}
                  <div className="relative z-10 w-full h-full overflow-y-auto overflow-x-hidden no-scrollbar rounded-2xl bg-white text-stone-900 shadow-[0_22px_48px_-10px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.9)] [&>*]:min-h-full">
                    {renderItem(item, idx)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right-Edge Vertical Card Rail */}
        {totalCount > 1 && (
          <nav
            aria-label="卡片位置指示"
            className="shrink-0 flex flex-col items-center justify-center gap-1.5 py-2 px-0.5"
          >
            {visibleRailIndices.map((idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={`rail-${idx}`}
                  type="button"
                  onClick={() => scrollToIndex(idx)}
                  aria-label={`跳至第 ${idx + 1} ${itemUnitLabel}`}
                  title={`第 ${idx + 1} ${itemUnitLabel}`}
                  className="p-0.5 focus-visible:outline-none"
                >
                  <span
                    className={`block rounded-full transition-all duration-200 ${
                      active
                        ? 'w-2 h-7 bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.6)]'
                        : 'w-1.5 h-1.5 bg-white/35 hover:bg-white/70'
                    }`}
                  />
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Bottom Interactive Next-Card Peek Bar & Step Controls */}
      <div className="shrink-0 pt-2.5 space-y-2">
        {totalCount > 1 && (
          <div className="h-1 w-full bg-white/15 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-sky-300 to-amber-300 transition-[width] duration-200 ease-out"
              style={{width: `${progressPct}%`}}
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-xs">
          {totalCount > 1 ? (
            nextItem ? (
              <button
                type="button"
                onClick={() => scrollToIndex(safeIdx + 1)}
                className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-left flex items-center justify-between gap-2 transition-colors group"
              >
                <span className="truncate text-white/90 group-hover:text-white">
                  <span className="font-bold text-amber-200 mr-1.5">
                    下一張
                  </span>
                  {nextTitle || '向上滑動瀏覽下一張卡片'}
                </span>
                <ChevronDown className="w-4 h-4 text-amber-200 shrink-0 transition-transform group-hover:translate-y-0.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => scrollToIndex(0)}
                className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-left flex items-center justify-between gap-2 transition-colors group"
              >
                <span className="truncate text-white/95 font-medium">
                  已瀏覽至最後一張 · 點此回到第 1 {itemUnitLabel}
                </span>
                <ChevronsUp className="w-4 h-4 text-amber-200 shrink-0" />
              </button>
            )
          ) : (
            <span className="font-mono-tabular font-semibold text-white/80 px-1">
              共 01 {itemUnitLabel}
            </span>
          )}

          {totalCount > 1 && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => scrollToIndex(safeIdx - 1)}
                disabled={safeIdx === 0}
                aria-label="上一張卡片"
                title="上一張卡片"
                className="min-h-[38px] min-w-[38px] px-2 py-1 text-stone-900 bg-white hover:bg-sky-50 border border-white/80 rounded-xl disabled:opacity-35 disabled:pointer-events-none inline-flex items-center justify-center transition-colors shadow-sm"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollToIndex(safeIdx + 1)}
                disabled={safeIdx >= totalCount - 1}
                aria-label="下一張卡片"
                title="下一張卡片"
                className="min-h-[38px] min-w-[38px] px-2 py-1 text-stone-900 bg-white hover:bg-sky-50 border border-white/80 rounded-xl disabled:opacity-35 disabled:pointer-events-none inline-flex items-center justify-center transition-colors shadow-sm"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
