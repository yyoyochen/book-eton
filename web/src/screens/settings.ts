import { appStorage } from '../preview-mode';
import { previewScanSound } from '../scan-sound';
import { db } from '../db';
import { buildExport, deliver } from '../export';
import { t } from '../i18n';
import { navPill } from '../nav';
import { prefs, textSizes, updatePrefs, type Preferences } from '../preferences';
import { go } from '../state';
import { loadShelfBooks, onMac, sync } from '../sync';
import { h, toast } from '../ui';
import { clearScanMetrics, readScanMetrics, summarizeScanMetrics } from '../scan-metrics';
import { versionChip } from '../version';
import { restoreBackup } from '../backup';
import { eraseEverything } from '../erase';
import { confirmDialog } from '../dialog';

export function settingsScreen(root: HTMLElement, _from?: string) {
  const row = (label: string, control: HTMLElement) => h('div', { class: 'pref' }, label, control);
  const section = (label: string, ...items: (HTMLElement | false)[]) =>
    h('section', {}, h('h2', {}, label), ...items);
  const note = (s: string) => h('p', { class: 'small muted' }, s);
  function choices<T extends string>(label: string, current: T, options: [T, string][], change: (v: T) => void) {
    const group = h('div', { class: 'segs', role: 'group', 'aria-label': label });
    for (const [value, name] of options) {
      const button = h('button', { class: 'seg', 'aria-pressed': String(value === current), onclick: () => {
        for (const child of group.children) child.setAttribute('aria-pressed', String(child === button));
        change(value);
      } }, name);
      group.append(button);
    }
    return row(label, group);
  }
  function textSize() {
    const label = t('Text size');
    const minus = h('button', { class: 'seg', 'aria-label': t('Decrease text size'), onclick: () => step(-1) }, '−');
    const plus = h('button', { class: 'seg', 'aria-label': t('Increase text size'), onclick: () => step(1) }, '+');
    function step(delta: number) {
      const size = textSizes[textSizes.indexOf(prefs.size) + delta];
      if (size) updatePrefs({ size });
      paint();
    }
    function paint() {
      minus.disabled = prefs.size === textSizes[0];
      plus.disabled = prefs.size === textSizes.at(-1);
    }
    paint();
    return row(label, h('div', { class: 'segs size-stepper', role: 'group', 'aria-label': label }, minus, plus));
  }

  function toggle(label: string, key: 'sound' | 'autoSync') {
    const input = h('input', { type: 'checkbox', role: 'switch', checked: prefs[key], onchange: () => {
      updatePrefs({ [key]: input.checked });
      if (key === 'sound' && input.checked) void previewScanSound();
      if (key === 'autoSync' && input.checked) void send();
    } });
    return h('label', { class: 'pref' }, label, input);
  }

  const connection = h('span', { class: 'muted small', role: 'status' }, t('checking…'));
  const pending = note('');
  const last = h('span', { class: 'muted small' });
  const storage = h('span', { class: 'muted small' });
  const sendBtn = h('button', { class: 'link', onclick: send }, __PUBLIC__ ? '' : t('Sync now'));
  const exportBtn = h('button', { class: 'wide primary', onclick: async () => {
    exportBtn.disabled = true;
    exportBtn.textContent = t('Preparing ZIP…');
    try {
      const file = await buildExport();
      if (file) await deliver(file);
      else toast(t('Scan a book before exporting.'));
    } catch { toast(t('Couldn’t export. Check available space and try again.')); }
    finally { exportBtn.disabled = false; exportBtn.textContent = t('Export everything'); }
  } }, t('Export everything'));

  const loadBtn = __PUBLIC__ ? false : h('button', { class: 'wide', onclick: async () => {
    const button = loadBtn as HTMLButtonElement;
    button.disabled = true;
    button.textContent = t('Loading books…');
    try {
      const r = await loadShelfBooks();
      if (r.offline) toast(t('Couldn’t reach your Mac. Check the connection.'));
      else {
        toast((r.added === 1 ? t('1 book added') : r.added ? t('{n} books added', { n: r.added }) : t('You already have every book'))  + (r.noIsbn ? ' · ' + t('{n} skipped (no ISBN)', { n: r.noIsbn }) : ''), 5200);
        void refresh();
      }
    } catch { toast(t('Couldn’t load books. Try again.')); }
    finally { button.disabled = false; button.textContent = t('Load all books from my Mac'); }
  } }, t('Load all books from my Mac'));

  // ---- public build: the data lives only on this phone, so it can be backed up, put back and erased
  const picker = h('input', { type: 'file', accept: '.zip,application/zip', hidden: true, onchange: async () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    try {
      const added = await restoreBackup(file);
      toast(t('Restored: {b} books and {q} quotes added.', { b: added.books, q: added.quotes }), 5200);
      void refresh();
    } catch { toast(t('This file isn’t an Eton backup.')); }
  } });
  const erase = async () => {
    if (!await confirmDialog({ title: t('Erase everything?'), body: t('All books, quotes and photos on this phone will be deleted. A backup you saved stays where you put it.'), confirmLabel: t('Erase'), danger: true })) return;
    try { await eraseEverything(); location.hash = '#/'; location.reload(); }
    catch { toast(t('Couldn’t erase. Try again.')); }
  };

  async function send() {
    if (__PUBLIC__) return;
    sendBtn.disabled = true;
    sendBtn.textContent = t('Syncing…');
    try {
      const result = await sync();
      if (result.error || result.offline) toast(t('Couldn’t sync. Check your Mac connection.'));
      else toast(t('Sync complete'));
    } catch { toast(t('Sync failed. Try again.')); }
    finally { sendBtn.disabled = false; sendBtn.textContent = t('Sync now'); }
  }

  let check = 0;
  async function refresh() {
    const id = ++check;
    if (!__PUBLIC__) void onMac().then(online => {
      if (id !== check) return;
      connection.className = online ? 'small ok' : 'small muted';
      connection.textContent = online ? t('Connected') : t('Offline');
    });
    const stamp = appStorage.getItem('flagscan.lastSync');
    last.textContent = stamp ? new Date(stamp).toLocaleString('en', { dateStyle: 'short', timeStyle: 'short' }) : t('Never');
    const d = await db();
    const [books, passages, photos] = await Promise.all([d.getAll('books'), d.getAll('passages'), d.getAll('photos')]);
    if (id !== check) return;
    if (!__PUBLIC__) {
    const count = [...books, ...passages].filter(x => !x.exported).length;
    pending.textContent = count ? (count === 1 ? t('1 item waiting to sync') : t('{n} items waiting to sync', { n: count })) :
      t('Nothing waiting to sync');
    }
    const mb = photos.reduce((sum, p) => sum + p.blob.size, 0) / 1e6;
    storage.textContent = (mb > 0 && mb < 0.1 ? '< 0.1' : mb.toFixed(1)) + ' MB';
  }
  const diagnostics = h('div');
  function paintDiagnostics() {
    const records = readScanMetrics(), summary = summarizeScanMetrics(records);
    diagnostics.replaceChildren(note(summary.count ? t('{n} reads · {failed} failed · median {median} ms · 95th percentile {p95} ms', { n: summary.count, failed: summary.failed, median: summary.medianMs ?? 0, p95: summary.p95Ms ?? 0 }) : t('No scan timings yet.')),
      h('button', { onclick: () => { const data = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(data); const a = document.createElement('a'); a.href = url; a.download = 'scan-timings.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); } }, t('Download scan timings')),
      h('button', { onclick: () => { clearScanMetrics(); paintDiagnostics(); } }, t('Clear timings')));
  }
  paintDiagnostics();
  const info = (title: string, body: string) => h('details', {}, h('summary', {}, title), note(body));
  root.replaceChildren(h('div', { class: 'settings' },
    h('header', { class: 'bar' },
      h('strong', { class: 'bar-title' }, t('Settings')),
      navPill('settings')),
    h('main', {},
      section(t('General'),
        choices<Preferences['appearance']>(t('Appearance'), prefs.appearance,
          [['light', t('Light')], ['dark', t('Dark')]], appearance => updatePrefs({ appearance })),
        textSize(),
        h('blockquote', {}, t('A folded corner marks the page. A tab marks the line.')),
        toggle(t('Scan sound'), 'sound')),
      !__PUBLIC__ && section(t('Your Mac'),
        row(t('Connection'), connection), toggle(t('Automatic sync'), 'autoSync'),
        row(t('Last synced'), last),
        h('div', { class: 'pref' }, pending, sendBtn),
        loadBtn, note(t('Adds the books on your Mac shelf that this phone doesn’t have yet. Books only, no quotes.'))),
      section(t('On this phone'),
        row(t('Page photos'), storage),
        exportBtn, note(t('One ZIP with all books, quotes and page photos.')),
        ...(__PUBLIC__ ? [
          h('button', { class: 'wide', onclick: () => picker.click() }, t('Restore from a backup')), picker,
          note(t('Your data is only on this phone. Save a ZIP now and then: clearing the browser deletes everything here.')),
          h('button', { class: 'link danger', onclick: () => void erase() }, t('Erase everything')),
        ] : [])),
      section(t('About'),
        info(t('How to scan'), t('Scan the ISBN barcode, then photograph a page with your tabs on it. Check the selected lines and page number before saving. Find saved quotes in Quotes.')),
        ...(__PUBLIC__ ? [
          info(t('Add to your home screen'), t('iPhone: open the Share menu in Safari, then Add to Home Screen. Android: open the browser menu, then Install app.')),
          info(t('Privacy & data'), t('Quotes and page photos stay on this phone and are read on this phone. Looking up a book sends its ISBN, or the words you search, to Open Library, and cover pictures load from Open Library and the Internet Archive. No account, no ads, no tracking.')),
          h('p', {}, h('a', { href: './privacy.html' }, t('Privacy policy'))),
          h('p', {}, h('a', { href: './credits.html' }, t('Credits and licences'))),
        ] : [
          info(t('Privacy & data'), t('Quotes and page photos stay on this device. Sync sends copies to your Mac. Deleting a local copy leaves the Mac copy intact. Book lookups may send ISBNs to online catalogues.')),
          h('details', {}, h('summary', {}, t('Scan timings')), note(t('Stored on this device only. Timings contain no photos or passage text.')), diagnostics),
        ]),
        row(t('Version'), versionChip())))));
  window.scrollTo(0, 0);
  const events = ['flagscan-sync', 'online', 'offline', 'focus'];
  events.forEach(name => window.addEventListener(name, refresh));
  void refresh();
  return () => events.forEach(name => window.removeEventListener(name, refresh));
}
