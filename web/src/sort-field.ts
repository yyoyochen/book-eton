// Library and Quotes share a sort row under the count. The pill shows the current sort.
// Tap it: the pill stretches to the right into all the choices. Pick one and it shrinks back to that word.
// Every sort has one fixed direction, so there is nothing to flip.
import { h } from './ui';
import { t } from './i18n';
import { openLayer } from './layers';

export interface SortOption<K extends string> { key: K; label: string }

export function sortStretch<K extends string>(o: {
  options: readonly SortOption<K>[];
  value: () => K;
  pick: (key: K) => void;
}): HTMLElement {
  let open = false;
  let release = () => {};
  const label = t('Sort by');
  const words = o.options.map((x) => h('button', {
    class: 'sw', type: 'button', 'data-key': x.key,
    onclick: () => (open ? choose(x.key) : toggle(true, true)),
  }, t(x.label)));
  const strip = h('div', { class: 'sort-strip', 'aria-label': label }, words);
  const root = h('div', { class: 'sort-stretch' }, strip);

  function paint() {
    if (open) strip.setAttribute('role', 'menu');
    else strip.removeAttribute('role');
    for (const w of words) {
      const on = w.dataset.key === o.value();
      w.toggleAttribute('data-selected', on);
      w.inert = !open && !on;
      w.tabIndex = on ? 0 : -1;
      if (open) {
        w.setAttribute('role', 'menuitemradio');
        w.setAttribute('aria-checked', String(on));
        w.removeAttribute('aria-haspopup');
        w.removeAttribute('aria-expanded');
        w.removeAttribute('aria-label');
      } else {
        w.removeAttribute('role');
        w.removeAttribute('aria-checked');
        w.setAttribute('aria-haspopup', 'menu');
        w.setAttribute('aria-expanded', 'false');
        w.setAttribute('aria-label', `${label}: ${w.textContent}`);
      }
    }
    root.toggleAttribute('data-open', open);
  }
  function toggle(next: boolean, refocus = false) {
    if (open === next) return;
    open = next;
    paint();
    if (open) {
      document.addEventListener('pointerdown', outside, true);
      release = openLayer(() => toggle(false));       // Back closes it
    } else {
      document.removeEventListener('pointerdown', outside, true);
      release();
    }
    if (refocus) words.find((w) => w.dataset.key === o.value())?.focus({ preventScroll: true });
  }
  const outside = (e: Event) => { if (!root.contains(e.target as Node)) toggle(false); };
  root.addEventListener('keydown', (e) => {
    if (!open || e.defaultPrevented) return;
    const at = words.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      return toggle(false, true);
    }
    if (e.key === 'Tab') return toggle(false, true);
    const to = e.key === 'ArrowRight' ? (at + 1) % words.length : e.key === 'ArrowLeft' ? (at - 1 + words.length) % words.length
      : e.key === 'Home' ? 0 : e.key === 'End' ? words.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    words[to].focus();
  });
  root.addEventListener('focusout', (e) => {
    if (e.relatedTarget && !root.contains(e.relatedTarget as Node)) toggle(false);
  });
  function choose(k: K) {
    if (k !== o.value()) o.pick(k);
    toggle(false, true);
  }
  paint();
  return h('div', { class: 'sort-row' }, h('span', {}, label), root);
}
