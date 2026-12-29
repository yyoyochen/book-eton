// What got better or worse between two scorecard runs.
//   npm run scorecard:compare -- <old folder or report.json> <new>
// Exits 1 when anything got worse.
import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [oldPath, newPath] = process.argv.slice(2);
if (!oldPath || !newPath) { console.error('usage: compare.mjs <old> <new>'); process.exit(2); }
const load = (p) => {
  const path = resolve(p);
  return JSON.parse(readFileSync(statSync(path).isDirectory() ? join(path, 'report.json') : path, 'utf8'));
};
const a = load(oldPath), b = load(newPath);
const sum = (axe) => axe.reduce((n, v) => n + v.nodes, 0);
// every one of these is better when it is smaller
const METRICS = [
  ['controls under 44px', (s) => s.smallTargets.length],
  ['axe serious/critical rules', (s) => s.axe.length],
  ['axe serious/critical nodes', (s) => sum(s.axe)],
  ['font sizes', (s) => s.fontSizes.length],
  ['corner radii', (s) => s.radii.length],
  ['filled primary buttons', (s) => s.primary.length],
  ['horizontal overflow px', (s) => s.overflowPx],
  ['elements past the edge', (s) => s.pastEdge.length],
  ['bar share of height', (s) => s.barShare],
];
const found = { worse: [], better: [] };
const add = (good, where, what, from, to) => found[good ? 'better' : 'worse'].push(`${where.padEnd(24)} ${what}: ${from} -> ${to}`);
const lower = (where, what, from, to) => { if (from !== to) add(to < from, where, what, from, to); };

for (const key of [...new Set([...Object.keys(a.screens), ...Object.keys(b.screens)])].sort()) {
  const x = a.screens[key], y = b.screens[key];
  if (!x || !y) { add(!x, key, 'captured', !!x, !!y); continue; }
  for (const [what, get] of METRICS) lower(key, what, get(x), get(y));
  // a new kind of violation counts even when the totals do not move
  const before = new Set(x.axe.map((v) => v.id)), after = new Set(y.axe.map((v) => v.id));
  for (const id of after) if (!before.has(id)) add(false, key, `axe ${id}`, 'absent', 'present');
  for (const id of before) if (!after.has(id)) add(true, key, `axe ${id}`, 'present', 'absent');
}
for (const theme of Object.keys(b.eton)) {
  const x = a.eton[theme]?.identical, y = b.eton[theme].identical;
  if (x !== y) add(y, `eton/${theme}`, 'same place on all three', x, y);
  for (const [screen, rect] of Object.entries(b.eton[theme].rects)) {
    const was = a.eton[theme]?.rects[screen];
    if (JSON.stringify(was) !== JSON.stringify(rect)) console.log(`moved   eton ${screen}/${theme}: ${JSON.stringify(was)} -> ${JSON.stringify(rect)}`);
  }
}
lower('src', 'native confirm/alert', a.nativeDialogs.count, b.nativeDialogs.count);
lower('run', 'console errors', a.consoleErrors.length, b.consoleErrors.length);
lower('run', 'screens that failed', a.failures.length, b.failures.length);

for (const kind of ['worse', 'better']) for (const line of found[kind]) console.log(`${kind.padEnd(7)} ${line}`);
console.log(`${found.worse.length} worse, ${found.better.length} better`);
if (found.worse.length) process.exitCode = 1;
