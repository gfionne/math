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

createRoot(document.getElementById('root')!).render(<App />);
