import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ChevronDown, ChevronUp, ChevronsUp, Layers} from 'lucide-react';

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
        if (bestIdx >= 0 && bestRatio >= 0.5) {
          setActiveIndex(bestIdx);
        }
      },
      {
        root: scroller,
        threshold: [0.55, 0.75, 0.9],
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
      className={`flex flex-col min-h-0 rounded-2xl bg-[#EAE4D7] border border-stone-300/80 shadow-[inset_0_2px_10px_rgba(28,25,23,0.06)] p-2.5 sm:p-3.5 ${className}`}
      role="region"
      aria-label={ariaLabel}
    >
      {/* Top Card-Deck Status Strip */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-1 pb-2 text-xs">
        <div className="inline-flex items-center gap-1.5 font-semibold text-stone-700 min-w-0">
          <Layers className="w-3.5 h-3.5 text-[var(--site-primary)] shrink-0" />
          <span>卡片瀏覽</span>
          <span aria-hidden="true" className="text-stone-400">
            ·
          </span>
          <span className="font-mono-tabular font-bold text-[var(--site-primary)] whitespace-nowrap">
            第 {String(safeIdx + 1).padStart(2, '0')} /{' '}
            {String(totalCount).padStart(2, '0')} {itemUnitLabel}
          </span>
        </div>

        {totalCount > 1 && (
          <span className="text-[11px] font-medium text-stone-600 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
            <span className="hidden sm:inline">上下滑動或點按切換</span>
            <span className="sm:hidden">上下滑動切換</span>
          </span>
        )}
      </div>

      {/* Recessed Stage Viewport + Right Vertical Dot Rail */}
      <div className="relative flex-1 min-h-0 flex items-stretch gap-1.5 sm:gap-2.5">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className={`relative flex-1 min-w-0 min-h-0 overflow-y-auto snap-y snap-mandatory no-scrollbar scroll-smooth touch-pan-y [-webkit-overflow-scrolling:touch] ${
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
                className={`snap-start snap-always shrink-0 w-full flex flex-col justify-center px-0.5 sm:px-1 ${
                  totalCount > 1
                    ? 'h-[calc(100%-1.25rem)] sm:h-[calc(100%-1.5rem)]'
                    : 'h-full'
                }`}
              >
                <div
                  className={`relative w-full max-w-lg mx-auto max-h-full flex flex-col transition-all duration-300 ease-out ${
                    hasMoreBelow ? 'pb-2.5' : ''
                  } ${
                    isActive
                      ? 'opacity-100 scale-100'
                      : 'opacity-70 scale-[0.965]'
                  }`}
                >
                  {/* Layered Deck Silhouette Behind Card */}
                  {hasMoreBelow && (
                    <>
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-6 bottom-0 h-5 rounded-b-2xl bg-white/55 border border-stone-300/75 shadow-2xs"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-3 bottom-1.5 h-5 rounded-b-2xl bg-white/85 border border-stone-300/90 shadow-xs"
                      />
                    </>
                  )}

                  {/* Active Card Surface with Strong Elevation */}
                  <div className="relative z-10 w-full max-h-full overflow-y-auto no-scrollbar rounded-2xl shadow-[0_18px_38px_-12px_rgba(28,25,23,0.24),0_6px_16px_-6px_rgba(30,58,138,0.14)] ring-1 ring-stone-900/[0.08]">
                    {renderItem(item, idx)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right-Edge Vertical Card Rail (Desktop & Mobile) */}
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
                        ? 'w-2 h-6 bg-[var(--site-primary)] shadow-2xs'
                        : 'w-1.5 h-1.5 bg-stone-400/80 hover:bg-stone-600'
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
          <div className="h-1 w-full bg-stone-300/80 rounded-full overflow-hidden">
            <div
              className="h-full bg-[var(--site-primary)] transition-[width] duration-200 ease-out"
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
                className="flex-1 min-w-0 min-h-[36px] px-3 py-1.5 rounded-xl bg-white/95 hover:bg-white border border-stone-300/85 hover:border-[var(--site-primary-border)] text-left flex items-center justify-between gap-2 transition-colors shadow-2xs group"
              >
                <span className="truncate text-stone-700 group-hover:text-[var(--site-primary)]">
                  <span className="font-semibold text-[var(--site-primary)] mr-1">
                    下一張
                  </span>
                  {nextTitle || '滑動瀏覽下一張卡片'}
                </span>
                <ChevronDown className="w-4 h-4 text-[var(--site-primary)] shrink-0 transition-transform group-hover:translate-y-0.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => scrollToIndex(0)}
                className="flex-1 min-w-0 min-h-[36px] px-3 py-1.5 rounded-xl bg-white/95 hover:bg-white border border-stone-300/85 hover:border-[var(--site-primary-border)] text-left flex items-center justify-between gap-2 transition-colors shadow-2xs group"
              >
                <span className="truncate text-stone-700 group-hover:text-[var(--site-primary)] font-medium">
                  已瀏覽至最後一張 · 點此回到第 1 {itemUnitLabel}
                </span>
                <ChevronsUp className="w-4 h-4 text-[var(--site-primary)] shrink-0" />
              </button>
            )
          ) : (
            <span className="font-mono-tabular font-semibold text-stone-600 px-1">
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
                className="min-h-[36px] min-w-[36px] px-2 py-1 text-stone-800 bg-white border border-stone-300/90 rounded-xl hover:border-[var(--site-primary)] hover:text-[var(--site-primary)] disabled:opacity-35 disabled:pointer-events-none inline-flex items-center justify-center transition-colors shadow-2xs"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollToIndex(safeIdx + 1)}
                disabled={safeIdx >= totalCount - 1}
                aria-label="下一張卡片"
                title="下一張卡片"
                className="min-h-[36px] min-w-[36px] px-2 py-1 text-stone-800 bg-white border border-stone-300/90 rounded-xl hover:border-[var(--site-primary)] hover:text-[var(--site-primary)] disabled:opacity-35 disabled:pointer-events-none inline-flex items-center justify-center transition-colors shadow-2xs"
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
