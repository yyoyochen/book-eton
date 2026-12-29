import { familiarity, loadMemory, pet, saveMemory, visit } from './eton-memory';
import { eton } from './eton';
import { params } from './eton-params';

import type { Book, Passage } from './db';

export function attachEton(root: HTMLElement, view: 'library'|'tabs', books: Book[], passages: Passage[]) {
  const host = root.querySelector<HTMLElement>('.eton-slot')!;
  host.removeAttribute('aria-hidden');
  let scrollingUntil = 0, returnTimer = 0, lookTimer = 0, lastY = 0;
  const busy = () => host.dataset.sortMotion === 'return' || Date.now() < scrollingUntil || !!document.querySelector('dialog[open], input:focus, .sort-stretch[data-open], .search-dock input:not(:placeholder-shown)');
  const memory = loadMemory();
  const arrive = () => {
    visit(memory, Date.now(), books.length, passages.length);
    saveMemory(memory);
  };
  memory.repeat = false;
  arrive();
  const friend = eton(host, () => familiarity(memory), () => document.documentElement.lang.startsWith('zh'), () => {
    arrive();
    pet(memory);
    saveMemory(memory);
  }, busy);
  const events = new AbortController();
  function fit() {
    const header = host.parentElement;
    if (!header) return;
    host.style.top = 'calc(env(safe-area-inset-top) + 42px)';
    host.style.width = '46%';
    host.style.setProperty('--eton-size', '84px');
    host.style.visibility = '';
    host.dataset.width = host.style.width;
  }
  const size = new ResizeObserver(fit);
  const changes = new MutationObserver(() => {
    if (!host.isConnected) {
      events.abort();
      changes.disconnect();
      sortObserver.disconnect();
      clearTimeout(returnTimer);
      clearTimeout(lookTimer);
      size.disconnect();
      friend.destroy();
    }
  });
  const sortObserver = new MutationObserver(() => {
    const sort = host.parentElement?.querySelector('.sort-stretch');
    if (!sort) return;
    clearTimeout(returnTimer);
    if (sort.hasAttribute('data-open')) {
      friend.show('Neutral', 0);
      host.dataset.sortMotion = 'open';
    } else if (host.dataset.sortMotion === 'open') {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        delete host.dataset.sortMotion;
      } else {
        host.dataset.sortMotion = 'return';
        returnTimer = window.setTimeout(() => { delete host.dataset.sortMotion; }, 2400);
      }
    }
  });
  queueMicrotask(() => {
    if (!host.isConnected) { friend.destroy(); return; }
    const header = host.parentElement!;
    const sort = header.querySelector('.sort-stretch');
    if (sort) sortObserver.observe(sort, { attributes:true, attributeFilter:['data-open'] });
    size.observe(header);
    const subtitle = header.querySelector('.sub');
    if (subtitle) size.observe(subtitle);
    changes.observe(header.closest('.library')!.parentElement!, { childList:true });
    window.addEventListener('tile-scale', e => friend.micro((e as CustomEvent<string>).detail === 'bigger' ? 'wide' : 'squint'), {signal:events.signal});
    window.addEventListener('scroll', () => {
      scrollingUntil = Date.now()+700;
      friend.activity();
      const y = scrollY;
      friend.look(true, y >= lastY ? 1 : -1);
      lastY = y;
      clearTimeout(lookTimer);
      lookTimer = window.setTimeout(() => friend.look(false), params.lookHoldMs);
    }, {signal:events.signal,passive:true});
    fit();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) arrive();
    }, {signal:events.signal});
    root.addEventListener('click', e => {
      const target = e.target as Element;
      const isbn = target.closest<HTMLElement>('.book-row')?.dataset.isbn;
      if (isbn) {
        memory.repeat = memory.previousBook === isbn;
        memory.previousBook = isbn;
        memory.visited[isbn] = Date.now();
        saveMemory(memory);
      }
    }, {signal:events.signal});
  });

}
