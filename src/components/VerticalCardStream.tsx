import React, {useCallback, useEffect, useRef, useState} from 'react';

interface VerticalCardStreamProps<T> {
  items: T[];
  getKey: (item: T, idx: number) => string;
  renderCard: (item: T, idx: number, isFocused: boolean) => React.ReactNode;
  desktopCols?: 3 | 4;
  ariaLabel?: string;
  /**
   * When false (default), index 0 (and its row) shares the snap frame with its section header at the top
   * so the first upward swipe cleanly advances to the next card/row instead of snagging on row 0.
   */
  snapFirstCard?: boolean;
}

function findVerticalScrollParent(el: HTMLElement | null): HTMLElement | null {
  let current = el?.parentElement ?? null;
  while (current) {
    const style = window.getComputedStyle(current);
    const overflowY = style.overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

function setsEqual(a: Set<number>, b: Set<number>): boolean {
  if (a.size !== b.size) return false;
  for (const val of a) {
    if (!b.has(val)) return false;
  }
  return true;
}

export function VerticalCardStream<T>({
  items,
  getKey,
  renderCard,
  desktopCols = 3,
  ariaLabel = '卡片垂直滑動瀏覽',
  snapFirstCard = false,
}: VerticalCardStreamProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [focusedIndices, setFocusedIndices] = useState<Set<number>>(
    () => new Set([0]),
  );
  const [rowStartIndices, setRowStartIndices] = useState<Set<number>>(
    () => new Set([0]),
  );
  const [isCardSlideViewport, setIsCardSlideViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 1023px), (pointer: coarse)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 1023px), (pointer: coarse)');
    const sync = () => setIsCardSlideViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const updateFocusedCard = useCallback(() => {
    const container = containerRef.current;
    if (!container || container.children.length === 0) return;

    const scrollParent = findVerticalScrollParent(container);
    const viewportTop = scrollParent
      ? scrollParent.getBoundingClientRect().top
      : 0;
    const viewportHeight = scrollParent
      ? scrollParent.clientHeight
      : window.innerHeight;
    const viewportBottom = viewportTop + viewportHeight;
    const scrollStyle = scrollParent
      ? window.getComputedStyle(scrollParent)
      : null;
    const parsePaddingPx = (value?: string) => {
      const n = value ? Number.parseFloat(value) : 0;
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    const safeTop = parsePaddingPx(scrollStyle?.scrollPaddingTop);
    const safeBottom = parsePaddingPx(scrollStyle?.scrollPaddingBottom);
    const safeViewportTop = viewportTop + safeTop;
    const safeViewportBottom = Math.max(
      safeViewportTop + 1,
      viewportBottom - safeBottom,
    );
    const containerRect = container.getBoundingClientRect();

    // Build visual rows from actual rendered DOM coordinates so 1-col phones and 2/3-col tablets both work cleanly.
    const children = container.children;
    interface VisualRow {
      startIdx: number;
      indices: number[];
      top: number;
      bottom: number;
      visibleH: number;
      midY: number;
    }
    const rows: VisualRow[] = [];
    const nextRowStarts = new Set<number>();

    for (let i = 0; i < children.length; i++) {
      const child = children[i] as HTMLElement;
      const rect = child.getBoundingClientRect();
      const visibleH = Math.max(
        0,
        Math.min(rect.bottom, safeViewportBottom) -
          Math.max(rect.top, safeViewportTop),
      );
      const lastRow = rows[rows.length - 1];
      if (!lastRow || Math.abs(rect.top - lastRow.top) > 14) {
        nextRowStarts.add(i);
        rows.push({
          startIdx: i,
          indices: [i],
          top: rect.top,
          bottom: rect.bottom,
          visibleH,
          midY: rect.top + rect.height / 2,
        });
      } else {
        lastRow.indices.push(i);
        lastRow.bottom = Math.max(lastRow.bottom, rect.bottom);
        lastRow.visibleH = Math.max(lastRow.visibleH, visibleH);
        lastRow.midY = (lastRow.top + lastRow.bottom) / 2;
      }
    }

    setRowStartIndices((prev) =>
      setsEqual(prev, nextRowStarts) ? prev : nextRowStarts,
    );

    if (
      containerRect.bottom < viewportTop + viewportHeight * 0.08 ||
      containerRect.top > viewportTop + viewportHeight * 0.85
    ) {
      setFocusedIndices((prev) => (prev.size === 0 ? prev : new Set()));
      return;
    }

    if (
      scrollParent &&
      scrollParent.scrollTop <= 14 &&
      !snapFirstCard &&
      containerRect.top <= viewportTop + viewportHeight * 0.58 &&
      rows.length > 0
    ) {
      const firstRowSet = new Set(rows[0].indices);
      setFocusedIndices((prev) =>
        setsEqual(prev, firstRowSet) ? prev : firstRowSet,
      );
      return;
    }

    const focalY =
      safeViewportTop + (safeViewportBottom - safeViewportTop) / 2;

    let bestRow: VisualRow | null = null;
    let bestVisible = 0;
    let bestDist = Infinity;

    for (const row of rows) {
      const dist = Math.abs(row.midY - focalY);
      if (
        row.visibleH > bestVisible + 8 ||
        (Math.abs(row.visibleH - bestVisible) <= 8 && dist < bestDist)
      ) {
        bestVisible = row.visibleH;
        bestDist = dist;
        bestRow = row;
      }
    }

    const nextFocused =
      bestRow && bestVisible > 24 ? new Set(bestRow.indices) : new Set<number>();
    setFocusedIndices((prev) =>
      setsEqual(prev, nextFocused) ? prev : nextFocused,
    );
  }, [snapFirstCard]);

  useEffect(() => {
    setFocusedIndices(new Set([0]));
    const container = containerRef.current;
    if (!container) return;

    const scrollParent = findVerticalScrollParent(container);
    const target: HTMLElement | Window = scrollParent || window;

    const onScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        updateFocusedCard();
      });
    };

    const initRaf = window.requestAnimationFrame(updateFocusedCard);
    target.addEventListener('scroll', onScroll, {passive: true});

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        onScroll();
      });
      resizeObserver.observe(container);
      if (scrollParent) resizeObserver.observe(scrollParent);
    }

    return () => {
      window.cancelAnimationFrame(initRaf);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      target.removeEventListener('scroll', onScroll);
      resizeObserver?.disconnect();
    };
  }, [items.length, updateFocusedCard]);

  if (items.length === 0) return null;

  const gridColsClass =
    desktopCols === 4
      ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4'
      : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={ariaLabel}
      className={`grid ${gridColsClass} gap-4 sm:gap-5 min-w-0`}
    >
      {items.map((item, idx) => {
        const isFocused = !isCardSlideViewport || focusedIndices.has(idx);
        const isRowStart = rowStartIndices.has(idx);
        const isFirstRow = idx === 0 || !isRowStart ? idx === 0 : false;
        const shouldSnap = isCardSlideViewport
          ? isRowStart && (snapFirstCard || idx > 0)
          : idx > 0 || snapFirstCard;
        const showFocusDepth = isCardSlideViewport && items.length > 1;
        return (
          <div
            key={getKey(item, idx)}
            data-first-row={isFirstRow ? 'true' : undefined}
            className={`min-w-0 flex flex-col [&>*]:flex-1 ${
              isCardSlideViewport
                ? 'max-md:min-h-[44dvh] md:min-h-[42dvh] origin-center max-md:[&_h3]:text-[19px] max-md:[&_h3]:leading-[1.35] max-md:[&_p]:text-[14px] max-md:[&_p]:leading-[1.5]'
                : 'min-h-0'
            } ${
              shouldSnap
                ? isCardSlideViewport
                  ? 'snap-center snap-always scroll-my-3 sm:scroll-my-4'
                  : 'snap-start snap-always scroll-mt-3 sm:scroll-mt-4'
                : ''
            } transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              showFocusDepth && !isFocused
                ? 'max-md:scale-[0.935] max-md:opacity-70 md:scale-[0.955] md:opacity-75'
                : 'scale-100 opacity-100'
            }`}
          >
            {renderCard(item, idx, isFocused)}
          </div>
        );
      })}
    </div>
  );
}
