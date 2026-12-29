// Which build is this, and is it the latest the Mac has? Shown small on the
// camera and library screens so an out-of-date or offline copy is obvious.
import { h } from './ui';
import { t } from './i18n';

declare const __APP_VERSION__: string;
export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

export type Freshness = 'latest' | 'update' | 'offline' | 'dev';

/** Compare this build with the one the shelf server is serving right now. */
export async function checkFreshness(): Promise<Freshness> {
  if (__PUBLIC__ || APP_VERSION === 'dev') return 'dev';
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch('/api/capture/ping', { cache: 'no-store', signal: ctl.signal });
    clearTimeout(timer);
    const j = await r.json();
    if (!j?.app) return 'offline';           // an older server that doesn't report it
    return j.app === APP_VERSION ? 'latest' : 'update';
  } catch {
    return 'offline';
  }
}

/** A small line: "v0.2.0 · 1214-1352 · latest". Tap it when an update is waiting. */
export function versionChip(): HTMLElement {
  const label = (extra: string) => `v${APP_VERSION}${extra ? ' · ' + extra : ''}`;
  const el = h('button', { class: 'version', onclick: () => location.reload() }, label(__PUBLIC__ ? '' : t('checking…')));
  void checkFreshness().then((f) => {
    el.textContent = label({
      latest: t('latest'), update: t('update ready: tap to reload'), offline: t('offline'), dev: '',
    }[f]);
    el.dataset.state = f;
  });
  return el;
}
