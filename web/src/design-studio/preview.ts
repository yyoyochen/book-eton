import { previewCommand, previewReady, type Motion, type PreviewCommand } from '../preview-mode';

const routes = {
  review: '#/page',
  camera: '#/',
  library: '#/library',
  tabs: '#/quotes',
  settings: '#/settings',
} as const;
export type Screen = keyof typeof routes;

export function createPreview(frame: HTMLIFrameElement, properties: string[]) {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-screen]'));
  const styles: Record<string, string> = {};
  let activeWindow: Window | null = null;
  let selectedScreen: Screen = 'review';

  function showActive(hash: string) {
    const screen = hash.startsWith(routes.library) ? 'library'
      : hash.startsWith(routes.settings) ? 'settings'
      : hash === routes.tabs || hash === '#/tabs' ? 'tabs' : hash === routes.review ? 'review' : 'camera';
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.screen === screen));
    return screen;
  }

  function send(command: PreviewCommand) {
    activeWindow?.dispatchEvent(new CustomEvent(previewCommand, { detail: command }));
  }

  const ready = new Promise<Map<string, string>>((resolve) => {
    window.addEventListener('message', (event) => {
      if (event.origin !== location.origin || event.source !== frame.contentWindow || event.data !== previewReady) return;
      activeWindow = frame.contentWindow;
      const root = frame.contentDocument!.documentElement;
      // Snapshot stylesheet defaults before applying drafts, including on a fresh iframe.
      const computed = activeWindow!.getComputedStyle(root);
      const baseline = new Map(properties.map((property) => [property, computed.getPropertyValue(property)]));
      if (Object.keys(styles).length) {
        for (const [key, value] of Object.entries(styles)) root.style.setProperty(key, value);
      }
      activeWindow!.addEventListener('hashchange', () => { selectedScreen = showActive(activeWindow!.location.hash); });
      showActive(activeWindow!.location.hash);
      if (activeWindow!.location.hash !== routes[selectedScreen]) send({ route: routes[selectedScreen] });
      resolve(baseline);
    });
  });

  function setStyle(key: string, value: string) {
    if (value) styles[key] = value;
    else delete styles[key];
    const declaration = frame.contentDocument?.documentElement.style;
    if (!activeWindow || !declaration) return;
    if (value) declaration.setProperty(key, value);
    else declaration.removeProperty(key);
  }

  function showScreen(screen: Screen) {
    selectedScreen = screen;
    showActive(routes[screen]);
    send({ route: routes[screen] });
  }

  for (const button of buttons) button.onclick = () => showScreen(button.dataset.screen as Screen);

  function start() {
    if (!frame.hasAttribute('src')) frame.src = './?design-preview=1' + routes[selectedScreen];
  }

  return {
    ready, start, showScreen,
    setDraft: setStyle,
    setFonts(declarations: Record<string, string>) {
      for (const [key, value] of Object.entries(declarations)) setStyle(key, value);
    },
    play(motion: Motion) {
      selectedScreen = motion === 'toast' || motion === 'spinner' ? 'review' : 'camera';
      showActive(routes[selectedScreen]);
      send({ motion });
    },
  };
}
