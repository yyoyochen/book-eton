/** Local timing diagnostics contain durations and outcomes only, never page content. */
export type ScanStage = 'flags' | 'prepare' | 'ocr' | 'orientationRetry' | 'pageNumber' | 'macEncode' | 'macRequest' | 'browserOcr';
export interface ScanMetrics { stages: Partial<Record<ScanStage, number>>; outcome: 'ok' | 'failed'; totalMs: number; reader: 'mac' | 'browser' | 'mixed' | 'none'; orientationAttempts: number; captureMs?: number }
export type RecordStage = (stage: ScanStage, duration: number) => void;
const KEY = 'flagscan.scanMetrics';
export function addDuration(stages: ScanMetrics['stages'], stage: ScanStage, duration: number) {
  if (Number.isFinite(duration) && duration >= 0) stages[stage] = Math.round((stages[stage] ?? 0) + duration);
}
export function readScanMetrics(): ScanMetrics[] {
  try { const records = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(records) ? records.slice(-50) : []; } catch { return []; }
}
export function saveScanMetrics(record: ScanMetrics) {
  try { localStorage.setItem(KEY, JSON.stringify([...readScanMetrics(), record].slice(-50))); } catch { /* diagnostics must never block scanning */ }
}
export function clearScanMetrics() { try { localStorage.removeItem(KEY); } catch { /* storage can be unavailable */ } }
export function summarizeScanMetrics(records: ScanMetrics[]) {
  const values = records.map(r => r.totalMs).filter(n => Number.isFinite(n)).sort((a,b) => a-b);
  const percentile = (p: number) => values.length ? values[Math.ceil(values.length * p) - 1] : null;
  return { count: records.length, failed: records.filter(r => r.outcome === 'failed').length, medianMs: percentile(.5), p95Ms: percentile(.95) };
}
