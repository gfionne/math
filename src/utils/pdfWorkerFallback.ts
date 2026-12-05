import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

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
