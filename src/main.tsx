import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof Response !== 'undefined' && !('bytes' in Response.prototype)) {
  Object.defineProperty(Response.prototype, 'bytes', {
    configurable: true,
    writable: true,
    value: async function bytes(this: Response) {
      return new Uint8Array(await this.arrayBuffer());
    },
  });
}

if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.any !== 'function') {
  (AbortSignal as unknown as {any: (signals: AbortSignal[]) => AbortSignal}).any = (
    signals: AbortSignal[],
  ) => {
    const controller = new AbortController();
    for (const sig of signals || []) {
      if (!sig) continue;
      if (sig.aborted) {
        controller.abort((sig as {reason?: unknown}).reason);
        return controller.signal;
      }
      sig.addEventListener(
        'abort',
        () => controller.abort((sig as {reason?: unknown}).reason),
        {once: true},
      );
    }
    return controller.signal;
  };
}

function initMobileTouchFeedback() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const INTERACTIVE_SELECTOR =
    'button:not(:disabled), [role="button"]:not([aria-disabled="true"]), a[href], summary';
  const MIN_PRESS_MS = 95;
  const MOVE_CANCEL_PX = 10;

  let activeEl: HTMLElement | null = null;
  let pressedAt = 0;
  let startX = 0;
  let startY = 0;
  let releaseTimer: number | null = null;
  let didCancelForScroll = false;

  const clearTimer = () => {
    if (releaseTimer !== null) {
      window.clearTimeout(releaseTimer);
      releaseTimer = null;
    }
  };

  const clearPressedNow = () => {
    clearTimer();
    if (activeEl) {
      activeEl.removeAttribute('data-touch-pressed');
      activeEl = null;
    }
  };

  const scheduleRelease = () => {
    if (!activeEl) return;
    if (didCancelForScroll) {
      clearPressedNow();
      return;
    }
    const elapsed = performance.now() - pressedAt;
    const remaining = Math.max(0, MIN_PRESS_MS - elapsed);
    clearTimer();
    if (remaining === 0) {
      clearPressedNow();
    } else {
      const target = activeEl;
      releaseTimer = window.setTimeout(() => {
        target.removeAttribute('data-touch-pressed');
        if (activeEl === target) activeEl = null;
        releaseTimer = null;
      }, remaining);
    }
  };

  // Passive touchstart unlocks instant :active states in iOS Safari and drives data-touch-pressed
  document.addEventListener(
    'touchstart',
    (e) => {
      const target = e.target as Element | null;
      const el = target?.closest?.(INTERACTIVE_SELECTOR) as HTMLElement | null;
      if (!el) return;
      clearPressedNow();
      didCancelForScroll = false;
      activeEl = el;
      pressedAt = performance.now();
      const touch = e.touches[0];
      if (touch) {
        startX = touch.clientX;
        startY = touch.clientY;
      }
      el.setAttribute('data-touch-pressed', 'true');
    },
    {passive: true, capture: true},
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (!activeEl) return;
      const touch = e.touches[0];
      if (!touch) return;
      if (
        Math.abs(touch.clientX - startX) > MOVE_CANCEL_PX ||
        Math.abs(touch.clientY - startY) > MOVE_CANCEL_PX
      ) {
        didCancelForScroll = true;
        clearPressedNow();
      }
    },
    {passive: true, capture: true},
  );

  document.addEventListener(
    'touchend',
    () => {
      if (activeEl && !didCancelForScroll && typeof navigator !== 'undefined') {
        try {
          if (typeof navigator.vibrate === 'function') {
            navigator.vibrate(8);
          }
        } catch {
          // Ignore unsupported environments
        }
      }
      scheduleRelease();
    },
    {passive: true, capture: true},
  );

  document.addEventListener('touchcancel', clearPressedNow, {
    passive: true,
    capture: true,
  });

  window.addEventListener('blur', clearPressedNow, {passive: true});
}

initMobileTouchFeedback();

createRoot(document.getElementById('root')!).render(<App />);
