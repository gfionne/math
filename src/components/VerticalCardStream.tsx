import React, {useCallback, useEffect, useRef, useState} from 'react';

interface VerticalCardStreamProps<T> {
  items: T[];
  getKey: (item: T, idx: number) => string;
  renderCard: (item: T, idx: number, isFocused: boolean) => React.ReactNode;
  desktopCols?: 3 | 4;
  ariaLabel?: string;
  /**
   * When false (default), index 0 shares the snap frame with its section header at the top
   * so the first upward swipe cleanly advances to card 1 instead of snagging on card 0.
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
  const [focusedIndex, setFocusedIndex] = useState(0);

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
    const containerRect = container.getBoundingClientRect();

    if (
      containerRect.bottom < viewportTop + viewportHeight * 0.08 ||
      containerRect.top > viewportTop + viewportHeight * 0.85
    ) {
      setFocusedIndex((prev) => (prev === -1 ? prev : -1));
      return;
    }

    if (
      scrollParent &&
      scrollParent.scrollTop <= 14 &&
      !snapFirstCard &&
      containerRect.top <= viewportTop + viewportHeight * 0.58
    ) {
      setFocusedIndex((prev) => (prev === 0 ? prev : 0));
      return;
    }

    const focalY = viewportTop + viewportHeight * 0.42;

    let bestIdx = -1;
    let bestVisible = 0;
    let bestDist = Infinity;

    const children = container.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i] as HTMLElement;
      const rect = child.getBoundingClientRect();
      const visibleH = Math.max(
        0,
        Math.min(rect.bottom, viewportBottom) - Math.max(rect.top, viewportTop),
      );
      const midY = rect.top + rect.height / 2;
      const dist = Math.abs(midY - focalY);
      if (
        visibleH > bestVisible + 8 ||
        (Math.abs(visibleH - bestVisible) <= 8 && dist < bestDist)
      ) {
        bestVisible = visibleH;
        bestDist = dist;
        bestIdx = i;
      }
    }

    const resolvedIdx = bestVisible > 24 ? bestIdx : -1;
    setFocusedIndex((prev) => (prev === resolvedIdx ? prev : resolvedIdx));
  }, [snapFirstCard]);

  useEffect(() => {
    setFocusedIndex(0);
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
        const isFocused = idx === focusedIndex;
        const shouldSnap = idx > 0 || snapFirstCard;
        return (
          <div
            key={getKey(item, idx)}
            className={`min-w-0 flex flex-col [&>*]:flex-1 max-md:min-h-[56dvh] md:min-h-0 max-md:origin-center max-md:will-change-transform max-md:[&_h3]:text-[20px] max-md:[&_h3]:leading-[1.35] max-md:[&_p]:text-[15px] max-md:[&_p]:leading-[1.6] max-md:[&_p]:line-clamp-3 md:[&_p]:line-clamp-3 ${
              shouldSnap ? 'snap-start snap-always scroll-mt-3 sm:scroll-mt-4' : ''
            } transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              items.length > 1 && !isFocused
                ? 'max-md:scale-[0.935] max-md:opacity-70'
                : 'max-md:scale-100 max-md:opacity-100'
            }`}
          >
            {renderCard(item, idx, isFocused)}
          </div>
        );
      })}
    </div>
  );
}
