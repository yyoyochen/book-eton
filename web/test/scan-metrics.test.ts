import { describe, expect, it } from 'vitest';
import { scheduleScan } from '../src/scan-scheduler';
import { addDuration, summarizeScanMetrics, type ScanMetrics } from '../src/scan-metrics';

describe('scan timing summaries', () => {
  it('adds repeated stage durations without accepting invalid values', () => {
    const stages: ScanMetrics['stages'] = {};
    addDuration(stages, 'ocr', 10.2); addDuration(stages, 'ocr', 5.2); addDuration(stages, 'ocr', NaN);
    expect(stages.ocr).toBe(15);
  });
  it('reports nearest-rank percentiles and failed reads', () => {
    const make = (totalMs: number, outcome: ScanMetrics['outcome'] = 'ok'): ScanMetrics => ({ stages: {}, totalMs, outcome, reader: 'none', orientationAttempts: 0 });
    expect(summarizeScanMetrics([make(100), make(20), make(70, 'failed'), make(30)])).toEqual({ count: 4, failed: 1, medianMs: 30, p95Ms: 100 });
    expect(summarizeScanMetrics([]).medianMs).toBeNull();
  });
});

it('serializes reads and continues after a failure', async () => {
  const events: string[] = [];
  let release!: () => void;
  const first = scheduleScan(async () => { events.push('first start'); await new Promise<void>(resolve => { release = resolve; }); events.push('first end'); throw new Error('failed'); });
  const second = scheduleScan(async () => { events.push('second'); });
  await Promise.resolve(); await Promise.resolve();
  expect(events).toEqual(['first start']);
  release();
  await expect(first).rejects.toThrow('failed');
  await second;
  expect(events).toEqual(['first start', 'first end', 'second']);
});
