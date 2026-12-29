import { visualDuration } from './visual-style';

// Tiny DOM helpers: no framework.
type Child = Node | string | null | undefined | false;
type Attrs = Record<string, unknown> & { class?: string; style?: string };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k in el && k !== 'style' && k !== 'list') (el as any)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

let removeToast: (() => void) | null = null;

/** Take down the toast on screen, if any. */
export function dismissToast() { removeToast?.(); }

/** One toast at a time. It leaves with the screen it was shown on, unless its action is an Undo. */
export function toast(msg: string, ms?: number, action?: { label: string; run: () => void; undo?: boolean }) {
  dismissToast();
  const screen = location.hash;
  const el = h('div', { class: 'toast' + (action ? ' has-action' : ''), role: 'status' }, h('span', {}, msg));
  let timer = 0;
  const leave = () => { if (location.hash !== screen) remove(); };
  function remove() {
    clearTimeout(timer);
    window.removeEventListener('hashchange', leave);
    window.removeEventListener('popstate', leave);
    el.remove();
    if (removeToast === remove) removeToast = null;
  }
  removeToast = remove;
  if (action) el.append(h('button', { class: 'toast-action', onclick: () => { remove(); action.run(); } }, action.label));
  if (!action?.undo) {
    window.addEventListener('hashchange', leave);
    window.addEventListener('popstate', leave);
  }
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const fadeDuration = visualDuration(getComputedStyle(el), '--motion-toast', 250);
  timer = window.setTimeout(() => {
    el.classList.remove('show');
    timer = window.setTimeout(remove, fadeDuration + 50);
  }, ms ?? (action ? 6000 : 2600));
}

export function jpeg(img: { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }, q = 0.78): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d')!.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  return new Promise((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', q));
}

export const uid = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 16);

/** append(), skipping null/false. */
export const put = (el: Element, ...kids: (Node | string | null | false | undefined)[]) =>
  el.replaceChildren(...(kids.filter((k) => k !== null && k !== false && k !== undefined) as (Node | string)[]));

/** The pixels of a stored photo. */
export async function toImageData(blob: Blob): Promise<ImageData> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0); bmp.close();
  return g.getImageData(0, 0, c.width, c.height);
}
