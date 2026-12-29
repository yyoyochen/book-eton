// Is the on-screen keyboard open? Focus alone can't tell: on Android, closing the keyboard with the back key
// leaves the field focused. So compare the page height with the tallest it has been (the page shrinks above
// the keyboard, see interactive-widget in index.html), and blur the field when the keyboard goes away.
const typing = () => (document.activeElement as HTMLElement | null)?.matches?.('input, textarea, [contenteditable]') ?? false;

export function watchKeyboard() {
  let tallest: number = innerHeight, open = false;
  const update = () => {
    // iPhone keeps the page its full height behind the keyboard; only the visual viewport shrinks there.
    const height = Math.min(innerHeight, visualViewport ? visualViewport.height * visualViewport.scale : innerHeight);
    if (!typing()) tallest = Math.max(tallest, height);
    const now = typing() && height < tallest - 120;
    if (open && !now && typing()) (document.activeElement as HTMLElement).blur();
    open = now;
    document.documentElement.classList.toggle('keyboard', open);
    document.documentElement.style.setProperty('--app-h', height + 'px');
    if (open && document.querySelector('.page-review')) scrollTo(0, 0);
  };
  addEventListener('resize', update);
  visualViewport?.addEventListener('resize', update);
  document.addEventListener('focusin', () => setTimeout(update, 300));
  document.addEventListener('focusout', () => setTimeout(update, 50));
  addEventListener('orientationchange', () => { tallest = 0; setTimeout(update, 300); });
}
