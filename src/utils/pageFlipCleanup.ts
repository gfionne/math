interface PageFlipUIInternal {
  touchPoint?: unknown;
  onResize?: EventListenerOrEventListenerObject;
  onMouseMove?: EventListenerOrEventListenerObject;
  onTouchMove?: EventListenerOrEventListenerObject;
  onMouseUp?: EventListenerOrEventListenerObject;
  onTouchEnd?: EventListenerOrEventListenerObject;
  onMouseDown?: EventListenerOrEventListenerObject;
  onTouchStart?: EventListenerOrEventListenerObject;
  distElement?: HTMLElement | null;
  removeHandlers?: () => void;
}

interface PageFlipRenderInternal {
  animation?: unknown;
  boundsRect?: unknown;
  ctx?: unknown;
  render?: (...args: unknown[]) => void;
  drawFrame?: (...args: unknown[]) => void;
  startAnimation?: (...args: unknown[]) => void;
  finishAnimation?: (...args: unknown[]) => void;
  update?: (...args: unknown[]) => void;
}

interface PageFlipCollectionInternal {
  destroy?: () => void;
}

interface PageFlipTeardownTarget {
  isUserTouch?: boolean;
  isUserMove?: boolean;
  getUI?: () => PageFlipUIInternal | undefined;
  getRender?: () => PageFlipRenderInternal | undefined;
  getPageCollection?: () => PageFlipCollectionInternal | undefined;
  off?: (eventName: string) => void;
  destroy?: () => void;
}

const PAGE_FLIP_EVENTS = [
  'flip',
  'changeOrientation',
  'changeState',
  'init',
  'update',
] as const;

const NOOP = () => {};

/**
 * Deterministically tears down a `page-flip` / `react-pageflip` instance on unmount or remount.
 * `react-pageflip` never calls `destroy()` on unmount, which leaves global `window`
 * touchmove/touchend/mousemove/mouseup/resize listeners (including `t.preventDefault()` on
 * window touchmove) and an infinite `requestAnimationFrame` loop running after the modal closes.
 */
export function destroyPageFlipInstance(instance: unknown): void {
  if (!instance || typeof instance !== 'object') return;
  const pf = instance as PageFlipTeardownTarget;

  try {
    pf.isUserTouch = false;
    pf.isUserMove = false;
  } catch {
    // ignore
  }

  try {
    const ui = pf.getUI?.();
    if (ui) {
      // Disarm any pending 250ms onTouchStart timeout before removing handlers
      ui.touchPoint = null;
      try {
        ui.removeHandlers?.();
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined') {
        if (ui.onResize) window.removeEventListener('resize', ui.onResize);
        if (ui.onMouseMove) {
          window.removeEventListener('mousemove', ui.onMouseMove);
        }
        if (ui.onTouchMove) {
          window.removeEventListener('touchmove', ui.onTouchMove);
        }
        if (ui.onMouseUp) window.removeEventListener('mouseup', ui.onMouseUp);
        if (ui.onTouchEnd) window.removeEventListener('touchend', ui.onTouchEnd);
      }
      if (ui.distElement) {
        if (ui.onMouseDown) {
          ui.distElement.removeEventListener('mousedown', ui.onMouseDown);
        }
        if (ui.onTouchStart) {
          ui.distElement.removeEventListener('touchstart', ui.onTouchStart);
        }
      }
    }
  } catch {
    // ignore
  }

  try {
    const render = pf.getRender?.();
    if (render) {
      render.animation = null;
      render.boundsRect = null;
      render.ctx = null;
      render.render = NOOP;
      render.drawFrame = NOOP;
      render.startAnimation = NOOP;
      render.finishAnimation = NOOP;
      render.update = NOOP;
    }
  } catch {
    // ignore
  }

  try {
    for (const evt of PAGE_FLIP_EVENTS) {
      pf.off?.(evt);
    }
  } catch {
    // ignore
  }

  try {
    pf.getPageCollection?.()?.destroy?.();
  } catch {
    // ignore
  }

  try {
    pf.destroy?.();
  } catch {
    // ignore
  }
}
