/// <reference lib="webworker" />
import { StatementAccumulator, type TextSpan } from '../lib/extraction';
import { StatementError } from '../lib/types';

const accumulator = new StatementAccumulator();
type Input = { id: number; type: 'page'; spans: TextSpan[]; page: number } |
  { id: number; type: 'page_failed'; page: number } | { id: number; type: 'finish' };
self.onmessage = (event: MessageEvent<Input>) => {
  const message = event.data;
  try {
    if (message.type === 'page') accumulator.addPage(message.spans, message.page);
    else if (message.type === 'page_failed') accumulator.warn(message.page, null, 'page_failed', 'This page could not be read; the summary is incomplete.');
    const result = message.type === 'finish' ? accumulator.finish() : undefined;
    self.postMessage({ id: message.id, result });
  } catch (error) {
    self.postMessage({ id: message.id, error: { code: error instanceof StatementError ? error.code : 'parser_failed', message: error instanceof StatementError ? error.message : 'The document could not be processed safely.' } });
  }
};
