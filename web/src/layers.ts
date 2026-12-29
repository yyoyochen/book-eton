// Back closes what is open on top (a sheet, a menu, the whole-page view) before it leaves the screen.
// Each open layer owns one history entry. Import this before anything that listens for popstate.
import { studioPreview } from './preview-mode';

interface Layer { close: () => void; pushed: boolean }
const stack: Layer[] = [];
let settling = 0;
const waiting: (() => void)[] = [];

function settled() {
  clearTimeout(settling); settling = 0;
  while (waiting.length && !settling) waiting.shift()!();
}
/** Run once no history step of ours is still under way: a push during one would be undone by it. */
export function whenSettled(run: () => void) { if (settling) waiting.push(run); else run(); }

function stepBack(n: number) {
  settling = window.setTimeout(settled, 500);   // in case the browser never reports it
  history.go(-n);
}

window.addEventListener('popstate', (e) => {
  if (settling) { e.stopImmediatePropagation(); settled(); return; }
  const top = stack.pop();
  if (top) { e.stopImmediatePropagation(); top.close(); }
}, true);

// A reload closes every layer; step off the history entries they left.
const leftOver = (history.state as { layer?: number } | null)?.layer ?? 0;
if (leftOver && !studioPreview) stepBack(leftOver);

/** Returns what to call when the layer is closed some other way than Back. Safe to call twice. */
export function openLayer(close: () => void): () => void {
  if (studioPreview) return () => {};
  const layer: Layer = { close, pushed: false };
  stack.push(layer);
  whenSettled(() => {
    if (!stack.includes(layer)) return;
    history.pushState({ ...history.state, layer: ((history.state as { layer?: number } | null)?.layer ?? 0) + 1 }, '', location.hash);
    layer.pushed = true;
  });
  return () => {
    const at = stack.indexOf(layer);
    if (at < 0) return;
    stack.splice(at, 1);
    if (layer.pushed) whenSettled(() => stepBack(1));
  };
}

/** Show a dialog that Back closes. */
export function showLayer(dialog: HTMLDialogElement) {
  dialog.showModal();
  const release = openLayer(() => dialog.close());
  dialog.addEventListener('close', release, { once: true });
}

/** Before changing screens: drop every open layer's history entry, then go on. */
export function leaveLayers(run: () => void) {
  const pushed = stack.filter((layer) => layer.pushed).length;
  stack.length = 0;
  whenSettled(() => { if (pushed) { stepBack(pushed); waiting.unshift(run); } else run(); });
}
