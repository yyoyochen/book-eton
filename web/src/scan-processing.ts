import { processPage, type PageResult } from './pipeline';
import { browserDigits, hybridOcr, macOcr, readerUsed, resetReaderUsed } from './ocr';
import { addDuration, saveScanMetrics, type ScanMetrics } from './scan-metrics';
import { scheduleScan } from './scan-scheduler';
import type { Pixels } from './vision/flags';
import type { Capture } from './state';
import { reviewDrafts } from './review-session';

const scans = new Map<string, Promise<PageResult>>();

/** Reuse an in-flight or completed read while this app session remains open. */
export function readScan(id: string, photo: Pixels, lang: string, capture?: Capture): Promise<PageResult> {
  const existing = scans.get(id);
  if (existing) return existing;
  const task = scheduleScan(async () => {
    const started = performance.now();
    const metrics: ScanMetrics = { stages: {}, outcome: 'failed', totalMs: 0, reader: 'none', orientationAttempts: 0, captureMs: capture?.captureMs };
    const record = (stage: Parameters<typeof addDuration>[1], ms: number) => addDuration(metrics.stages, stage, ms);
    resetReaderUsed();
    try {
      const result = await processPage(photo, hybridOcr(lang, undefined, record), undefined, browserDigits(), { wholeRead: macOcr(lang), recordStage: record, onOrientation: () => metrics.orientationAttempts++, manualOrientation: capture?.manualOrientation });
      metrics.outcome = 'ok';
      return result;
    } finally {
      metrics.totalMs = Math.round(performance.now() - started);
      metrics.reader = readerUsed.mac && readerUsed.browser ? 'mixed' : readerUsed.mac ? 'mac' : readerUsed.browser ? 'browser' : 'none';
      saveScanMetrics(metrics);
    }
  });
  scans.set(id, task);
  void task.catch(() => { if (scans.get(id) === task) scans.delete(id); });
  return task;
}

/** The read of this photo if one is under way or finished; does not start one. */
export function peekScan(id: string) { return scans.get(id); }

export function forgetScan(id: string) { scans.delete(id); reviewDrafts.delete(id); }
