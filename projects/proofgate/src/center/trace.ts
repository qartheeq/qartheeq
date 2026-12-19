import { randomUUID } from 'node:crypto';
import type { Span } from './types.ts';

export function startTrace() {
  const id = randomUUID();
  const spans: Span[] = [];
  const start = performance.now();
  let last = start;
  function record(name: string, detail: string, state: Span['state'] = 'ok') {
    const end = performance.now();
    spans.push({
      name,
      detail,
      state,
      elapsed: Math.round((last - start) * 100) / 100,
      duration: Math.round((end - last) * 100) / 100,
    });
    last = end;
  }
  return { id, spans, record };
}
