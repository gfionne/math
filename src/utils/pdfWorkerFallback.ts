import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

export const PDFJS_WORKER_CACHE_KEY = 'legacy-6.5.438-p3';

let polyfillsInstalled = false;
let preferInThreadWorker = false;

/**
 * Installs missing modern Web APIs required by pdfjs-dist@6.x on older iOS Safari /
 * embedded WebViews (`Response.prototype.bytes` and `AbortSignal.any`) idempotently.
 */
export function ensurePdfJsPolyfills(): void {
  if (polyfillsInstalled) return;
  polyfillsInstalled = true;

  try {
    const g = globalThis as typeof globalThis & {
      Response?: typeof Response;
      AbortSignal?: typeof AbortSignal & {
        any?: (signals: Iterable<AbortSignal>) => AbortSignal;
      };
    };

    if (
      typeof g.Response !== 'undefined' &&
      typeof g.Response.prototype.bytes !== 'function'
    ) {
      Object.defineProperty(g.Response.prototype, 'bytes', {
        configurable: true,
        writable: true,
        value: async function bytes(this: Response): Promise<Uint8Array> {
          const buf = await this.arrayBuffer();
          return new Uint8Array(buf);
        },
      });
    }

    if (
      typeof g.AbortSignal !== 'undefined' &&
      typeof g.AbortSignal.any !== 'function'
    ) {
      g.AbortSignal.any = function abortSignalAny(
        signals: Iterable<AbortSignal>,
      ): AbortSignal {
        const controller = new AbortController();
        const signalList = Array.from(signals || []);
        for (const sig of signalList) {
          if (!sig) continue;
          if (sig.aborted) {
            controller.abort(sig.reason);
            return controller.signal;
          }
          sig.addEventListener(
            'abort',
            () => {
              if (!controller.signal.aborted) {
                controller.abort(sig.reason);
              }
            },
            {once: true},
          );
        }
        return controller.signal;
      };
    }
  } catch {
    // Ignore read-only global edge cases cleanly
  }
}

export function getPdfjsWorkerUrl(): string {
  if (typeof window === 'undefined') {
    return `./pdfjs/pdf.worker.min.mjs?v=${PDFJS_WORKER_CACHE_KEY}`;
  }
  const base =
    typeof document !== 'undefined' && document.baseURI
      ? document.baseURI
      : window.location.href;
  return new URL(
    `pdfjs/pdf.worker.min.mjs?v=${PDFJS_WORKER_CACHE_KEY}`,
    base,
  ).toString();
}

export function getPdfjsAssetBaseUrl(
  folder: 'cmaps' | 'standard_fonts' | 'wasm' | 'iccs',
): string {
  if (typeof window === 'undefined') return `./pdfjs/${folder}/`;
  const base =
    typeof document !== 'undefined' && document.baseURI
      ? document.baseURI
      : window.location.href;
  return new URL(`pdfjs/${folder}/`, base).toString();
}

ensurePdfJsPolyfills();
if (pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = getPdfjsWorkerUrl();
}

export interface InThreadPdfWorkerHandle {
  worker: pdfjsLib.PDFWorker;
  destroy: () => void;
}

/**
 * Creates a dedicated in-thread PDF.js worker wired via an explicit MessageChannel.
 * Unlike relying on PDFWorker._setupFakeWorkerGlobal (which permanently caches any
 * initial Web Worker failure via util_shadow), passing `{ worker }` explicitly to
 * `pdfjsLib.getDocument` bypasses `#setupFakeWorker` completely and recovers cleanly
 * on strict iOS Safari / embedded WebViews where Web Workers fail.
 */
export async function createInThreadPdfWorker(): Promise<InThreadPdfWorkerHandle> {
  ensurePdfJsPolyfills();
  const workerMod = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  const channel = new MessageChannel();
  const worker = new pdfjsLib.PDFWorker({
    port: channel.port1,
  } as unknown as ConstructorParameters<typeof pdfjsLib.PDFWorker>[0]);
  workerMod.WorkerMessageHandler.initializeFromPort(channel.port2);
  channel.port1.start();
  channel.port2.start();
  return {
    worker,
    destroy: () => {
      try {
        worker.destroy();
      } catch {
        // ignore
      }
      try {
        channel.port1.close();
      } catch {
        // ignore
      }
      try {
        channel.port2.close();
      } catch {
        // ignore
      }
    },
  };
}

export interface LoadPdfWithFallbackOptions {
  buildSourceParams: () => Record<string, unknown>;
  isCancelled?: () => boolean;
  onProgress?: (progress: {loaded: number; total: number}) => void;
  onTaskChange?: (task: pdfjsLib.PDFDocumentLoadingTask | null) => void;
  onFallbackWorkerChange?: (handle: InThreadPdfWorkerHandle | null) => void;
}

function isFatalDocumentError(err: unknown): boolean {
  const errName = (err as {name?: string})?.name || '';
  return (
    errName === 'PasswordException' || errName === 'InvalidPDFException'
  );
}

/**
 * Loads a PDF document with multi-stage resilience for iOS Safari & embedded WebViews:
 * 1) Configured module Web Worker (CJK CMap + standard fonts, WASM disabled to avoid fetchSync/import failures)
 * 2) Explicit MessageChannel in-thread worker (CJK CMap + standard fonts)
 * 3) Explicit MessageChannel in-thread worker with minimal external asset dependencies
 */
export async function loadPdfDocumentWithFallback({
  buildSourceParams,
  isCancelled,
  onProgress,
  onTaskChange,
  onFallbackWorkerChange,
}: LoadPdfWithFallbackOptions): Promise<{
  doc: pdfjsLib.PDFDocumentProxy | null;
  fallbackWorker: InThreadPdfWorkerHandle | null;
}> {
  ensurePdfJsPolyfills();
  if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = getPdfjsWorkerUrl();
  }

  const cMapUrl = getPdfjsAssetBaseUrl('cmaps');
  const standardFontDataUrl = getPdfjsAssetBaseUrl('standard_fonts');
  const wasmUrl = getPdfjsAssetBaseUrl('wasm');

  const runAttempt = async (
    params: Record<string, unknown>,
  ): Promise<pdfjsLib.PDFDocumentProxy | null> => {
    const task = pdfjsLib.getDocument(
      params as Parameters<typeof pdfjsLib.getDocument>[0],
    );
    if (onProgress) {
      task.onProgress = onProgress;
    }
    onTaskChange?.(task);
    try {
      const doc = await task.promise;
      if (isCancelled?.()) {
        void doc.cleanup().catch(() => {});
        return null;
      }
      return doc;
    } catch (err) {
      onTaskChange?.(null);
      void task.destroy().catch(() => {});
      throw err;
    }
  };

  if (!preferInThreadWorker) {
    try {
      const doc = await runAttempt({
        ...buildSourceParams(),
        cMapUrl,
        cMapPacked: true,
        standardFontDataUrl,
        wasmUrl,
        disableWorkerRendering: true,
      });
      return {doc, fallbackWorker: null};
    } catch (workerErr) {
      if (isCancelled?.()) return {doc: null, fallbackWorker: null};
      if (isFatalDocumentError(workerErr)) {
        throw workerErr;
      }
      preferInThreadWorker = true;
    }
  }

  let fallbackWorker: InThreadPdfWorkerHandle | null =
    await createInThreadPdfWorker();
  onFallbackWorkerChange?.(fallbackWorker);

  if (isCancelled?.()) {
    fallbackWorker.destroy();
    onFallbackWorkerChange?.(null);
    return {doc: null, fallbackWorker: null};
  }

  try {
    const doc = await runAttempt({
      ...buildSourceParams(),
      cMapUrl,
      cMapPacked: true,
      standardFontDataUrl,
      wasmUrl,
      worker: fallbackWorker.worker,
      useWorkerFetch: false,
      disableWorkerRendering: true,
    });
    if (!doc) {
      fallbackWorker.destroy();
      onFallbackWorkerChange?.(null);
      return {doc: null, fallbackWorker: null};
    }
    return {doc, fallbackWorker};
  } catch (inThreadErr) {
    if (isCancelled?.()) {
      fallbackWorker.destroy();
      onFallbackWorkerChange?.(null);
      return {doc: null, fallbackWorker: null};
    }
    if (isFatalDocumentError(inThreadErr)) {
      fallbackWorker.destroy();
      onFallbackWorkerChange?.(null);
      throw inThreadErr;
    }

    // Final attempt without external CMap/font asset fetches in case proxy/CORS blocks /pdfjs/*
    fallbackWorker.destroy();
    fallbackWorker = await createInThreadPdfWorker();
    onFallbackWorkerChange?.(fallbackWorker);
    if (isCancelled?.()) {
      fallbackWorker.destroy();
      onFallbackWorkerChange?.(null);
      return {doc: null, fallbackWorker: null};
    }

    try {
      const bareDoc = await runAttempt({
        ...buildSourceParams(),
        worker: fallbackWorker.worker,
        useWorkerFetch: false,
        disableWorkerRendering: true,
        useWasm: false,
      });
      if (!bareDoc) {
        fallbackWorker.destroy();
        onFallbackWorkerChange?.(null);
        return {doc: null, fallbackWorker: null};
      }
      return {doc: bareDoc, fallbackWorker};
    } catch (bareErr) {
      fallbackWorker.destroy();
      onFallbackWorkerChange?.(null);
      throw bareErr;
    }
  }
}
