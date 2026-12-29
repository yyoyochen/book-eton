/** The report as a compact text table. */
export function table(report) {
  const head = ['screen', '<44px', 'axe rules/nodes', 'contrast', 'unsure', 'fonts', 'radii', 'primary', 'overflow', 'bars'];
  const rows = Object.entries(report.screens).map(([key, s]) => [
    key, `${s.smallTargets.length}/${s.controls}`,
    `${s.axe.length}/${s.axe.reduce((n, v) => n + v.nodes, 0)}`,
    String(s.axe.filter((v) => v.id === 'color-contrast').reduce((n, v) => n + v.nodes, 0)), String(s.contrastUnknown),
    String(s.fontSizes.length), String(s.radii.length), String(s.primary.length),
    s.pastEdge.length ? `${s.overflowPx}px +${s.pastEdge.length}` : `${s.overflowPx}px`,
    `${Math.round(s.barShare * 100)}%`,
  ]);
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r) => r.map((c, i) => (i ? c.padStart(width[i]) : c.padEnd(width[i]))).join('  ');
  const out = [line(head), ...rows.map(line), ''];
  for (const [theme, e] of Object.entries(report.eton))
    out.push(`Eton ${theme}: ${e.identical ? 'same on library, quotes, book' : 'MOVES'} ${Object.entries(e.rects).map(([s, r]) => `${s} ${r ? `${r.x},${r.y} ${r.width}x${r.height}` : 'not found'}`).join(' | ')}`);
  out.push(`native confirm/alert in src: ${report.nativeDialogs.count} (${report.nativeDialogs.files.map((f) => `${f.file} ${f.count}`).join(', ')})`);
  out.push(`console errors: ${report.consoleErrors.length}`);
  for (const e of report.consoleErrors.slice(0, 10)) out.push(`  ${e.where}: ${e.text.slice(0, 200)}`);
  for (const f of report.failures) out.push(`FAILED ${f.where}: ${f.error}`);
  for (const n of report.notes) out.push(`note: ${n}`);
  return out.join('\n');
}
