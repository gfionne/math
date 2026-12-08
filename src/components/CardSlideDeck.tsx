import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';

interface CardSlideDeckProps<T> {
  items: T[];
  getKey: (item: T, idx: number) => string;
  renderCard: (item: T, idx: number, isActive: boolean) => React.ReactNode;
  desktopCols?: 3 | 4;
  ariaLabel?: string;
}

export function CardSlideDeck<T>({
  items,
  getKey,
  renderCard,
  desktopCols = 3,
  ariaLabel = '卡片滑動瀏覽',
}: CardSlideDeckProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });
  const suppressClickRef = useRef(false);

  const [isDragging, setIsDragging] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [scrollMetrics, setScrollMetrics] = useState({
    canScroll: false,
    canPrev: false,
    canNext: false,
  });

  const syncMetrics = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;

    const maxLeft = Math.max(0, track.scrollWidth - track.clientWidth);
    const left = track.scrollLeft;
    const canScroll = maxLeft > 6;

    let closestIdx = 0;
    let closestDist = Infinity;
    const children = track.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i] as HTMLElement;
      const dist = Math.abs(child.offsetLeft - left);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }

    setActiveIndex((prev) => (prev === closestIdx ? prev : closestIdx));
    setScrollMetrics({
      canScroll,
      canPrev: canScroll && left > 6,
      canNext: canScroll && left < maxLeft - 6,
    });
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const rafId = window.requestAnimationFrame(syncMetrics);
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        syncMetrics();
      });
      resizeObserver.observe(track);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
    };
  }, [items.length, syncMetrics]);

  useEffect(() => {
    setActiveIndex(0);
    if (trackRef.current) {
      trackRef.current.scrollLeft = 0;
    }
    const rafId = window.requestAnimationFrame(syncMetrics);
    return () => window.cancelAnimationFrame(rafId);
  }, [items.length, syncMetrics]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleScroll = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      syncMetrics();
    });
  }, [syncMetrics]);

  const scrollToCard = useCallback((targetIdx: number) => {
    const track = trackRef.current;
    if (!track || track.children.length === 0) return;

    const clampedIdx = Math.max(
      0,
      Math.min(track.children.length - 1, targetIdx),
    );
    const child = track.children[clampedIdx] as HTMLElement | undefined;
    if (!child) return;

    const maxLeft = Math.max(0, track.scrollWidth - track.clientWidth);
    const targetLeft = Math.min(maxLeft, Math.max(0, child.offsetLeft));
    track.scrollTo({
      left: targetLeft,
      behavior: 'smooth',
    });
  }, []);

  const handleStep = useCallback(
    (direction: -1 | 1) => {
      const track = trackRef.current;
      if (!track || track.children.length === 0) return;

      const maxLeft = Math.max(0, track.scrollWidth - track.clientWidth);
      const currentLeft = track.scrollLeft;
      const children = Array.from(track.children) as HTMLElement[];

      if (direction === 1) {
        const nextChild = children.find(
          (child) => child.offsetLeft > currentLeft + 12,
        );
        const targetLeft = nextChild
          ? Math.min(maxLeft, nextChild.offsetLeft)
          : maxLeft;
        track.scrollTo({left: targetLeft, behavior: 'smooth'});
      } else {
        const prevChildren = children.filter(
          (child) => child.offsetLeft < currentLeft - 12,
        );
        const prevChild = prevChildren[prevChildren.length - 1];
        const targetLeft = prevChild ? Math.max(0, prevChild.offsetLeft) : 0;
        track.scrollTo({left: targetLeft, behavior: 'smooth'});
      }
    },
    [],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const track = trackRef.current;
      if (!track || track.scrollWidth <= track.clientWidth + 6) return;

      dragStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startScrollLeft: track.scrollLeft,
        moved: false,
      };
      suppressClickRef.current = false;
    },
    [],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      const track = trackRef.current;
      if (!track) return;

      const deltaX = e.clientX - drag.startX;
      if (!drag.moved && Math.abs(deltaX) > 6) {
        drag.moved = true;
        suppressClickRef.current = true;
        setIsDragging(true);
        try {
          track.setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture errors on synthetic events
        }
      }

      if (drag.moved) {
        track.scrollLeft = drag.startScrollLeft - deltaX;
      }
    },
    [],
  );

  const handlePointerEnd = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      const track = trackRef.current;
      drag.active = false;
      drag.pointerId = null;

      if (drag.moved) {
        setIsDragging(false);
        try {
          if (track?.hasPointerCapture(e.pointerId)) {
            track.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore pointer release errors
        }
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 60);
      }
    },
    [],
  );

  const handleClickCapture = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (suppressClickRef.current) {
        e.preventDefault();
        e.stopPropagation();
        suppressClickRef.current = false;
      }
    },
    [],
  );

  if (items.length === 0) return null;

  const isSingleItem = items.length === 1;
  const slideWidthClass = isSingleItem
    ? 'w-full md:w-[calc(50%-8px)] lg:w-[calc(33.333%-11px)]'
    : desktopCols === 4
      ? 'w-[86%] sm:w-[70%] md:w-[calc(50%-8px)] lg:w-[calc(25%-12px)]'
      : 'w-[86%] sm:w-[72%] md:w-[calc(50%-8px)] lg:w-[calc(33.333%-11px)]';

  return (
    <div className="space-y-2.5 min-w-0">
      <div
        ref={trackRef}
        role="region"
        aria-roledescription="carousel"
        aria-label={ariaLabel}
        onScroll={handleScroll}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onClickCapture={handleClickCapture}
        onDragStart={(e) => e.preventDefault()}
        className={`relative flex items-stretch gap-4 overflow-x-auto overflow-y-visible no-scrollbar touch-pan-x px-0.5 py-2 ${
          isDragging
            ? 'snap-none scroll-auto cursor-grabbing select-none'
            : 'snap-x snap-mandatory scroll-smooth md:cursor-grab'
        }`}
      >
        {items.map((item, idx) => {
          const isActive = idx === activeIndex;
          return (
            <div
              key={getKey(item, idx)}
              className={`${slideWidthClass} shrink-0 snap-start min-w-0 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                !isSingleItem && !isActive
                  ? 'max-md:scale-[0.975] max-md:opacity-85'
                  : 'scale-100 opacity-100'
              }`}
            >
              {renderCard(item, idx, isActive)}
            </div>
          );
        })}
      </div>

      {scrollMetrics.canScroll && (
        <div className="pt-2 border-t border-stone-200/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono-tabular text-xs font-semibold text-stone-700 whitespace-nowrap shrink-0">
              {String(activeIndex + 1).padStart(2, '0')} /{' '}
              {String(items.length).padStart(2, '0')}
            </span>

            <div
              className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-[180px] sm:max-w-[280px]"
              role="tablist"
              aria-label="卡片滑動位置指示"
            >
              {items.map((item, idx) => {
                const isCurrent = idx === activeIndex;
                return (
                  <button
                    key={`slide-dot-${getKey(item, idx)}`}
                    type="button"
                    role="tab"
                    aria-selected={isCurrent}
                    aria-label={`滑動至第 ${idx + 1} 張卡片`}
                    onClick={() => scrollToCard(idx)}
                    className="py-2 px-0.5 shrink-0 focus-visible:outline-none group"
                  >
                    <span
                      className={`block h-1.5 rounded-full transition-all duration-300 ${
                        isCurrent
                          ? 'w-6 bg-[var(--site-primary)]'
                          : 'w-1.5 bg-stone-300 group-hover:bg-stone-500'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              disabled={!scrollMetrics.canPrev}
              aria-label="向左滑動上一張卡片"
              className="min-h-[36px] min-w-[36px] p-1.5 text-stone-800 bg-white border-2 border-stone-300 rounded-lg hover:border-[var(--site-primary)] hover:text-[var(--site-primary)] disabled:opacity-35 disabled:pointer-events-none inline-flex items-center justify-center transition-colors shadow-2xs"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleStep(1)}
              disabled={!scrollMetrics.canNext}
              aria-label="向右滑動下一張卡片"
              className="min-h-[36px] min-w-[36px] p-1.5 text-stone-800 bg-white border-2 border-stone-300 rounded-lg hover:border-[var(--site-primary)] hover:text-[var(--site-primary)] disabled:opacity-35 disabled:pointer-events-none inline-flex items-center justify-center transition-colors shadow-2xs"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
