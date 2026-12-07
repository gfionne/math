import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ChevronDown, ChevronUp} from 'lucide-react';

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

  if (items.length === 0) {
    return null;
  }

  const totalCount = items.length;
  const safeIdx = Math.min(activeIndex, totalCount - 1);
  const progressPct = ((safeIdx + 1) / totalCount) * 100;
  const nextItem = safeIdx < totalCount - 1 ? items[safeIdx + 1] : null;
  const nextTitle = nextItem && getItemTitle ? getItemTitle(nextItem) : '';

  return (
    <div
      className={`flex flex-col min-h-0 ${className}`}
      role="region"
      aria-label={ariaLabel}
    >
      {/* Vertical Single-Card Snap Viewport (LINE TODAY style) */}
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className={`relative flex-1 min-h-0 overflow-y-auto snap-y snap-mandatory no-scrollbar scroll-smooth touch-pan-y [-webkit-overflow-scrolling:touch] ${
          overscrollContain ? 'overscroll-contain' : 'overscroll-y-auto'
        } py-1 space-y-3`}
      >
        {items.map((item, idx) => (
          <div
            key={getKey(item, idx)}
            ref={(el) => {
              slideRefs.current[idx] = el;
            }}
            data-snap-idx={idx}
            className="snap-start snap-always shrink-0 w-full h-[calc(100%-0.75rem)] sm:h-[calc(100%-1rem)] flex flex-col justify-center px-0.5"
          >
            <div className="w-full max-w-lg mx-auto max-h-full overflow-y-auto no-scrollbar rounded-2xl">
              {renderItem(item, idx)}
            </div>
          </div>
        ))}
      </div>

      {/* Slim Bottom Progress & Step HUD */}
      <div className="shrink-0 pt-2 space-y-1.5">
        {totalCount > 1 && (
          <div className="h-0.5 w-full bg-stone-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[var(--site-primary)] transition-[width] duration-200 ease-out"
              style={{width: `${progressPct}%`}}
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="font-mono-tabular font-semibold text-stone-800 whitespace-nowrap shrink-0">
              {String(safeIdx + 1).padStart(2, '0')} /{' '}
              {String(totalCount).padStart(2, '0')} {itemUnitLabel}
            </span>

            {totalCount > 1 && (
              <>
                <span aria-hidden="true" className="text-stone-300 shrink-0">
                  ·
                </span>
                <span className="text-stone-500 truncate">
                  {nextTitle
                    ? `下一張：${nextTitle}`
                    : safeIdx < totalCount - 1
                      ? '上下滑動切換下一張卡片'
                      : '已瀏覽至最後一張'}
                </span>
              </>
            )}
          </div>

          {totalCount > 1 && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => scrollToIndex(safeIdx - 1)}
                disabled={safeIdx === 0}
                aria-label="上一張卡片"
                title="上一張卡片"
                className="min-h-[36px] min-w-[36px] px-2 py-1 text-stone-700 bg-white border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] disabled:opacity-35 disabled:pointer-events-none inline-flex items-center justify-center transition-colors"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollToIndex(safeIdx + 1)}
                disabled={safeIdx >= totalCount - 1}
                aria-label="下一張卡片"
                title="下一張卡片"
                className="min-h-[36px] min-w-[36px] px-2 py-1 text-stone-700 bg-white border border-stone-200 rounded-lg hover:border-[var(--site-primary-border)] hover:text-[var(--site-primary)] disabled:opacity-35 disabled:pointer-events-none inline-flex items-center justify-center transition-colors"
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
