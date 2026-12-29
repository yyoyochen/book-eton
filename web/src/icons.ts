import { parseIconShapes } from './icon-shapes.js';

// The favicon's rounded blocks and open cutouts share a 24-unit grid.
export const glyphs = {
  camera: '<path d="M4.5 6.5h3l1.1-1.9a2.1 2.1 0 0 1 1.8-1h3.2a2.1 2.1 0 0 1 1.8 1l1.1 1.9h3a2.5 2.5 0 0 1 2.5 2.5v9a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 18V9a2.5 2.5 0 0 1 2.5-2.5ZM12 9a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z"/>',
  library: '<g transform="translate(12 12) rotate(0) scale(1.1 1.0175) translate(-12 -12)"><g transform="translate(12 12) scale(.94 1.19) translate(-12 -12)"><path d="M2.5 5.6a1.2 1.2 0 0 1 1.2-1.2h3.1c1.8 0 3.3.5 4.3 1.4v14c-1.4-.9-2.9-1.3-4.4-1.3h-3a1.2 1.2 0 0 1-1.2-1.2Z" transform="translate(-0.2499999999999999 0) translate(11.1 0) scale(1.05 1) translate(-11.1 0)"/><path d="M21.5 5.6a1.2 1.2 0 0 0-1.2-1.2h-3.1c-1.8 0-3.3.5-4.3 1.4v14c1.4-.9 2.9-1.3 4.4-1.3h3a1.2 1.2 0 0 0 1.2-1.2Z" transform="translate(0.2499999999999999 0) translate(12.9 0) scale(1.05 1) translate(-12.9 0)"/></g></g>',
  tabs: '<g transform="translate(12 12) rotate(0) scale(0.95 1.10675) translate(-12 -12)"><path d="M7 3H17 A2 2 0 0 1 19 5V13.3 A3.172 3.172 0 0 1 17.85 15.743 L12.858 19.887 A1.33 1.33 0 0 1 11.142 19.887 L6.15 15.743 A3.172 3.172 0 0 1 5 13.3 V5A2 2 0 0 1 7 3Z"/></g>',
  settings: '<path d="M12 3.6a8.4 8.4 0 1 0 0 16.8 8.4 8.4 0 1 0 0-16.8ZM12 9.1a2.9 2.9 0 1 1 0 5.8 2.9 2.9 0 0 1 0-5.8Z"/>'
    + Array.from({ length: 6 }, (_, i) =>
      `<rect x="9.3" y="1.5" width="5.4" height="6" rx="2.35" transform="rotate(${60 * i} 12 12)"/>`).join(''),
  photo: '<g transform="translate(12 12) scale(.95) translate(-12 -12)"><path d="M2 6a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3Zm4.5 3A2 2 0 1 0 10.5 9a2 2 0 0 0-4 0Zm-.2 7.8a.8.8 0 0 0 .6 1.4h10.9a.8.8 0 0 0 .8-.8v-3.6L16 11a1 1 0 0 0-1.4 0l-4 4-1.3-1.2a1 1 0 0 0-1.4 0Z"/></g>',
  light: '<path d="M13 2.8a1 1 0 0 1 1.8.7l-.7 5.8H20a1 1 0 0 1 .8 1.6l-9.7 10.3a1 1 0 0 1-1.7-.8l.8-6.2H4a1 1 0 0 1-.7-1.7Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  back: '<path d="m14.8 4.6-6.7 6.3a1.5 1.5 0 0 0 0 2.2l6.7 6.3a1.6 1.6 0 0 0 2.2-2.3L11.6 12l5.4-5.1a1.6 1.6 0 0 0-2.2-2.3Z" stroke="currentColor" stroke-width=".8" stroke-linejoin="round"/>',
  list: '<path d="M3 5.5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 8 5.5v2A1.5 1.5 0 0 1 6.5 9h-2A1.5 1.5 0 0 1 3 7.5Zm0 11A1.5 1.5 0 0 1 4.5 15h2A1.5 1.5 0 0 1 8 16.5v2A1.5 1.5 0 0 1 6.5 20h-2A1.5 1.5 0 0 1 3 18.5ZM10 6.5h11M10 17.5h11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  tiles: '<path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h4A1.5 1.5 0 0 1 10 4.5v4A1.5 1.5 0 0 1 8.5 10h-4A1.5 1.5 0 0 1 3 8.5Zm11 0A1.5 1.5 0 0 1 15.5 3h4A1.5 1.5 0 0 1 21 4.5v4a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 14 8.5ZM3 15.5A1.5 1.5 0 0 1 4.5 14h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 8.5 21h-4A1.5 1.5 0 0 1 3 19.5Zm11 0a1.5 1.5 0 0 1 1.5-1.5h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5Z"/>',
  more: '<circle cx="5" cy="12" r="2.35"/><circle cx="12" cy="12" r="2.35"/><circle cx="19" cy="12" r="2.35"/>',
  close: '<path d="m6.6 6.6 10.8 10.8m0-10.8L6.6 17.4" fill="none" stroke="currentColor" stroke-width="2.9" stroke-linecap="round"/>',
  saved: '<path d="m4.8 12 4.8 4.7 9.5-9.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>',
  shutter: '<circle cx="12" cy="12" r="10.7" fill="none" stroke="currentColor" stroke-width="1.25"/><circle class="shutter-fill" cx="12" cy="12" r="9.45"/>',
};

export function iconMarkup(name: keyof typeof glyphs): string {
  return `<svg class="icon" data-app-icon="${name}" viewBox="0 0 24 24" width="24" height="24" fill="currentColor" fill-rule="evenodd" aria-hidden="true" focusable="false">${glyphs[name]}</svg>`;
}

export function icon(name: keyof typeof glyphs): SVGElement {
  const template = document.createElement('template');
  template.innerHTML = iconMarkup(name);
  const svg = template.content.firstChild as SVGElement;
  rendered.set(svg, glyphs[name]);
  applyIcon(svg, name);
  return svg;
}


const overrideCache = 'book-scan.applied-icons.v1';
const updateEvent = 'book-scan:icons-changed';
let overrides = new Map<string, string>();
let request = 0;
const rendered = new WeakMap<SVGElement, string>();

function loadIconSet(value: unknown) {
  const next = new Map<string, string>();
  if (value && typeof value === 'object') {
    for (const [name, markup] of Object.entries(value)) {
      if (!Object.hasOwn(glyphs, name) || typeof markup !== 'string') continue;
      try {
        parseIconShapes(markup);
        next.set(name, markup);
      } catch {
        // A malformed override leaves the shipped icon available.
      }
    }
  }
  return next;
}

function applyIcon(svg: SVGElement, name: keyof typeof glyphs) {
  const markup = overrides.get(name) ?? glyphs[name];
  if (rendered.get(svg) === markup) return;
  svg.replaceChildren(...parseIconShapes(markup));
  rendered.set(svg, markup);
}

export function refreshIconNodes(root: ParentNode) {
  for (const svg of root.querySelectorAll<SVGElement>('svg[data-app-icon]')) {
    const name = svg.dataset.appIcon;
    if (name && Object.hasOwn(glyphs, name)) applyIcon(svg, name as keyof typeof glyphs);
  }
}

export function watchAppIcons(root: ParentNode) {
  if (typeof window === 'undefined') return;
  const render = () => refreshIconNodes(root);
  window.addEventListener(updateEvent, render);
  render();
}

export function startIconSync() {
  if (__PUBLIC__) return;   // icons are edited on the owner's Mac only
  try {
    overrides = loadIconSet(JSON.parse(localStorage.getItem(overrideCache) || '{}'));
  } catch {
    // First run or unavailable storage.
  }
  window.dispatchEvent(new Event(updateEvent));

  async function refresh() {
    const attempt = ++request;
    try {
      const res = await fetch('/api/capture/icons', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!res.ok) return;
      const payload = await res.json();
      if (attempt !== request || !payload?.icons || typeof payload.icons !== 'object') return;
      const next = loadIconSet(payload.icons);
      if (next.size === overrides.size && [...next].every(([key, value]) => overrides.get(key) === value)) return;
      overrides = next;
      try { localStorage.setItem(overrideCache, JSON.stringify(Object.fromEntries(next))); } catch {}
      window.dispatchEvent(new Event(updateEvent));
    } catch {
      // Keep the most recently accepted icons while offline.
    }
  }

  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('book-scan.applied-icons') : null;
  channel?.addEventListener('message', () => { void refresh(); });
  window.addEventListener('focus', () => { void refresh(); });
  window.addEventListener('online', () => { void refresh(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  window.setInterval(() => { if (!document.hidden) void refresh(); }, 5000);
  void refresh();
}
