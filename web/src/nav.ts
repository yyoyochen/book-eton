import { h } from './ui';
import { icon } from './icons';
import { t } from './i18n';
import { go } from './state';
import { visualDuration } from './visual-style';

export type NavKey = 'camera' | 'library' | 'tabs' | 'settings';

const items: [NavKey, string, string][] = [
  ['camera', 'Camera', '#/'],
  ['library', 'Library', '#/library'],
  ['tabs', 'Quotes', '#/quotes'],
  ['settings', 'Settings', '#/settings'],
];

/** Each screen builds its own pill, so remember where the highlight was to animate from it. */
let lastActive: NavKey | null = null;

/** Fixed bar along the bottom with the four destinations (icons; the labels are in the DOM for screen readers). The active one is
 *  inverted by a sliding capsule that carries its own light copy of the icons, clipped to its shape, so they never change colour. */
export function navPill(active: NavKey, options: { allowActiveNavigation?: boolean; navigate?: (hash: string) => void } = {}) {
  const to = items.findIndex(([key]) => key === active);
  const from = lastActive ? items.findIndex(([key]) => key === lastActive) : to;
  lastActive = active;
  const buttons = items.map(([key, label, hash]) => h('button', {
    class: 'tab nav-' + key + (key === active ? ' active' : ''),
    'aria-current': key === active ? 'page' : null,
    onclick: () => { if (key !== active || options.allowActiveNavigation) (options.navigate ?? go)(hash); },
  }, icon(key), h('span', { class: 'tab-label' }, t(label))));
  const inverted = h('span', { class: 'nav-blob-icons' },
    items.map(([key, label]) => h('span', { class: 'tab nav-' + key }, icon(key), h('span', { class: 'tab-label' }, t(label)))));
  // Starts at the old spot; moves to `to` when the slurp starts, so there is no flash at the target.
  const blob = h('span', { class: 'nav-blob', 'aria-hidden': 'true', style: `--nav-i: ${from}` }, inverted);
  const pill = h('nav', { class: 'nav-pill', 'aria-label': t('Navigation') }, buttons, blob);
  if (from !== to) whenAttached(pill, () => slurp(pill, blob, inverted, from, to));
  return pill;
}

function whenAttached(el: Element, run: () => void, tries = 30) {
  requestAnimationFrame(() => {
    if (el.isConnected || tries <= 0) run();
    else whenAttached(el, run, tries - 1);
  });
}

/** CSS-style cubic-bezier(x1, y1, x2, y2) as a function of progress 0..1. */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const at = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
  return (p: number) => {
    let lo = 0, hi = 1, u = p;
    for (let k = 0; k < 24; k++) { u = (lo + hi) / 2; if (at(x1, x2, u) < p) lo = u; else hi = u; }
    return at(y1, y2, u);
  };
}
const easeInOut = bezier(0.42, 0, 0.58, 1);
const easeOut = bezier(0, 0, 0.58, 1);

/** Piecewise curve through [time, value, easing into next] points. */
function curve(points: [number, number, (p: number) => number][]) {
  return (time: number) => {
    let i = 0;
    while (i < points.length - 2 && time > points[i + 1][0]) i++;
    const [t0, v0, ease] = points[i], [t1, v1] = points[i + 1];
    return v0 + (v1 - v0) * ease(Math.min(1, Math.max(0, (time - t0) / (t1 - t0))));
  };
}

/** Blob stretches toward the tapped icon, overshoots, then wobbles to rest. Tuning lives in styles.css (--nav-slurp-*). */
function slurp(pill: HTMLElement, blob: HTMLElement, inverted: HTMLElement, from: number, to: number) {
  blob.style.setProperty('--nav-i', String(to));
  const style = getComputedStyle(pill);
  if (!pill.isConnected || !blob.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ms = visualDuration(style, '--nav-slurp-ms', 460);
  const num = (name: string, fallback: number) => {
    const v = parseFloat(style.getPropertyValue(name));
    return Number.isFinite(v) ? v : fallback;
  };
  const stretch = num('--nav-slurp-stretch', 0.35);
  const squash = num('--nav-slurp-squash', 0.12);
  const over = num('--nav-slurp-overshoot', 6);
  const step = (pill.querySelector('.tab') as HTMLElement).offsetWidth + num('--nav-gap', 0);
  const d = (from - to) * step;
  const s = Math.sign(-d);
  const sx = 1 + stretch * Math.min(Math.abs(to - from), 2);
  // Travel is one eased slide (no stop halfway), so jumps across several icons stay smooth.
  const x = curve([[0, d, bezier(0.45, 0, 0.2, 1)], [0.6, s * over, easeInOut], [0.8, -s * over * 0.4, easeInOut],
    [0.92, s * over * 0.12, easeOut], [1, 0, easeOut]]);
  const w = curve([[0, 1, easeInOut], [0.3, sx, easeInOut], [0.6, 1 - squash, easeInOut],
    [0.8, 1 + squash * 0.35, easeInOut], [0.92, 1 - squash * 0.1, easeOut], [1, 1, easeOut]]);
  const hgt = curve([[0, 1, easeInOut], [0.3, 1 - squash, easeInOut], [0.6, 1 + squash * 0.7, easeInOut],
    [0.8, 1 - squash * 0.3, easeInOut], [0.92, 1 + squash * 0.08, easeOut], [1, 1, easeOut]]);
  // Sampled densely so blob and its inverted icons can be exact opposites of each other.
  const frames = 32;
  const outer: Keyframe[] = [], inner: Keyframe[] = [];
  for (let f = 0; f <= frames; f++) {
    const time = f / frames, px = x(time), a = w(time), b = hgt(time);
    outer.push({ offset: time, transform: `translateX(${px.toFixed(2)}px) scale(${a.toFixed(4)}, ${b.toFixed(4)})` });
    inner.push({ offset: time, transform: `scale(${(1 / a).toFixed(4)}, ${(1 / b).toFixed(4)}) translateX(${(-px).toFixed(2)}px)` });
  }
  blob.animate(outer, { duration: ms });
  inverted.animate(inner, { duration: ms });
}
