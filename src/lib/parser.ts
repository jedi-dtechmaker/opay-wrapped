import { MAX_BYTES, MAX_FILE_MIB, StatementError, type ProcessingProgress, type WrapResult } from './types';
import type { TextSpan } from './extraction';
import { startInactivityWatchdog } from './watchdog';
import './promise-compat';

/** PDF decoding runs in PDF.js's worker; normalization runs in a second worker. */
export async function parseStatement(file: File, onProgress: (percent: number, details?: ProcessingProgress) => void = () => {}, signal?: AbortSignal): Promise<WrapResult> {
  if (!file.size || file.size > MAX_BYTES) throw new StatementError('file_size', `Choose a non-empty PDF up to ${MAX_FILE_MIB} MiB.`);
  if (!file.name.toLowerCase().endsWith('.pdf')) throw new StatementError('file_type', 'Choose an OPay statement saved as a PDF.');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  const pdfPort = new Worker(new URL('../workers/pdf.worker.ts', import.meta.url), { type: 'module' });
  const pdfWorker = pdfjs.PDFWorker.create({ port: pdfPort });
  const normalizer = new Worker(new URL('../workers/extraction.worker.ts', import.meta.url), { type: 'module' });
  let task: ReturnType<typeof pdfjs.getDocument> | undefined;
  let sequence = 0;
  let rejectOperation: ((error: Error) => void) | undefined;
  let stopped = false;
  const pending = new Map<number, { resolve: (result: WrapResult | undefined) => void; reject: (error: Error) => void }>();
  normalizer.onmessage = (event) => {
    const waiting = pending.get(event.data.id);
    if (!waiting) return;
    pending.delete(event.data.id);
    if (event.data.error) waiting.reject(new StatementError(event.data.error.code, event.data.error.message));
    else waiting.resolve(event.data.result);
  };
  const stop = (error: Error) => {
    if (stopped) return;
    stopped = true;
    watchdog.clear();
    for (const waiting of pending.values()) waiting.reject(error);
    pending.clear();
    normalizer.terminate();
    pdfPort.terminate();
    rejectOperation?.(error);
    void task?.destroy().catch(() => {});
  };
  normalizer.onerror = () => stop(new StatementError('worker_failed', 'The local parser stopped. Try a smaller statement.'));
  const abort = () => stop(new DOMException('Cancelled', 'AbortError'));
  signal?.addEventListener('abort', abort, { once: true });
  const watchdog = startInactivityWatchdog(() => stop(new StatementError('timeout', 'Processing stalled for two minutes. Try again, or split this PDF locally.')));
  const send = (message: object) => new Promise<WrapResult | undefined>((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    normalizer.postMessage({ ...message, id });
  });
  const operation = async () => {
    onProgress(0, { phase: 'opening', pages_processed: 0, total_pages: null });
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (stopped) throw new DOMException('Cancelled', 'AbortError');
    watchdog.reset();
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new StatementError('invalid_pdf', 'This file does not have a PDF signature.');
    task = pdfjs.getDocument({
      data: bytes, worker: pdfWorker, enableXfa: false,
      useSystemFonts: true, disableFontFace: true, stopAtErrors: true,
      cMapUrl: `${location.origin}${import.meta.env.BASE_URL}pdf-assets/cmaps/`,
      standardFontDataUrl: `${location.origin}${import.meta.env.BASE_URL}pdf-assets/standard_fonts/`,
      wasmUrl: `${location.origin}${import.meta.env.BASE_URL}pdf-assets/wasm/`,
      verbosity: 0,
    });
    // Fail immediately instead of waiting on a password UI that does not exist in this MVP.
    task.onPassword = () => stop(new StatementError('encrypted_pdf', 'This PDF is password protected. Unlock a copy locally before importing it.'));
    const document = await task.promise;
    watchdog.reset();
    onProgress(0, { phase: 'reading', pages_processed: 0, total_pages: document.numPages });
    let lastProgressAt = 0;
    for (let number = 1; number <= document.numPages; number++) {
      if (stopped) throw new DOMException('Cancelled', 'AbortError');
      let page;
      try {
        page = await document.getPage(number);
        const content = await page.getTextContent();
        const spans: TextSpan[] = content.items.filter(item => 'str' in item).map(item => ({
          text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height,
        }));
        watchdog.reset();
        await send({ type: 'page', spans, page: number });
      } catch (error) {
        if (error instanceof StatementError || stopped) throw error;
        await send({ type: 'page_failed', page: number });
      } finally { page?.cleanup(); }
      watchdog.reset();
      // Keep long imports from rerendering the story previews on every fast page.
      if (number === 1 || number === document.numPages || performance.now() - lastProgressAt >= 100) {
        onProgress(Math.floor(number / document.numPages * 99), { phase: 'reading', pages_processed: number, total_pages: document.numPages });
        lastProgressAt = performance.now();
      }
    }
    onProgress(99, { phase: 'summarizing', pages_processed: document.numPages, total_pages: document.numPages });
    const result = (await send({ type: 'finish' }))!;
    onProgress(100, { phase: 'summarizing', pages_processed: document.numPages, total_pages: document.numPages });
    return result;
  };
  try {
    return await Promise.race([operation(), new Promise<never>((_, reject) => { rejectOperation = reject; })]);
  } catch (error) {
    if (error instanceof StatementError || (error instanceof DOMException && error.name === 'AbortError')) throw error;
    throw new StatementError('invalid_pdf', 'The PDF is damaged, password protected, or unsupported. Export a fresh selectable-text statement and try again.');
  } finally {
    watchdog.clear();
    signal?.removeEventListener('abort', abort);
    normalizer.terminate();
    void task?.destroy().catch(() => {});
    pdfWorker.destroy();
    pdfPort.terminate();
  }
}
