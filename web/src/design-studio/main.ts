import '../book-fonts';
import './studio.css';
import { color, download, fieldControl, get, isFieldValue, range, readDraft, saveDraft, type Field } from './fields';
import { initLogo } from './logo';
import { createPreview, type Screen } from './preview';
import { createFontEditor } from './typography';

declare const __APP_VERSION__: string;

const storageKey = 'book-scan.design-studio.theme.v1';
const sections: Record<string, { title: string; detail: string; groups: Record<string, Field[]>; screen?: Screen }> = {
  colors: {
    title: 'Colors',
    detail: 'Edit the palette used by the app screens. Flag colors are sampled from each captured page.',
    groups: {
      'Paper and ink': [color('--paper', 'Page'), color('--card', 'Card'), color('--ink', 'Ink'), color('--muted', 'Secondary ink'), color('--line', 'Rules'), color('--white', 'Input and inverse text'), color('--dark-surface', 'Photo and toast')],
      'Feedback': [color('--accent', 'Links'), color('--sel', 'Selection'), color('--ok', 'Success'), color('--saved-rule', 'Saved card'), color('--warn', 'Warning'), color('--update', 'Update available')],
      'Camera': [color('--viewfinder', 'Viewfinder'), color('--barcode-feedback', 'ISBN outline'), color('--camera-warning', 'Warning on camera'), color('--camera-update', 'Update on camera')],
    },
  },
  typography: {
    title: 'Typography',
    detail: 'Mix English and Traditional Chinese fonts for the interface, review and saved passages.',
    screen: 'review',
    groups: {
      'Size and line spacing': [
        range('--type-ui', 'Interface size', 12, 26, 1, 'px'), range('--type-caption', 'Caption size', 10, 22, 1, 'px'),
        range('--type-passage', 'Passage size', 12, 30, 1, 'px'), range('--type-quote', 'Saved passage size', 12, 30, 1, 'px'),
        range('--leading-passage', 'Passage line height', 1.1, 2.2, .05), range('--leading-quote', 'Saved text line height', 1.1, 2.2, .05),
      ],
    },
  },
  components: {
    title: 'Components',
    detail: 'Adjust the shapes of shared controls, cards and camera sheets. Use the preview to open a sheet or switch screens.',
    screen: 'review',
    groups: {
      'Shape and size': [
        range('--radius-control', 'Control corners', 0, 25, 1, 'px'), range('--radius-card', 'Review card corners', 0, 28, 1, 'px'),
        range('--radius-sheet', 'Camera sheet corners', 0, 32, 1, 'px'), range('--control-height', 'Button height', 40, 64, 1, 'px'),
      ],
    },
  },
  motion: {
    title: 'Motion',
    detail: 'Set the durations and replay each effect at app size.',
    screen: 'camera',
    groups: {
      'Camera feedback': [
        range('--motion-barcode', 'ISBN outline', 100, 2400, 50, 'ms', 'barcode'),
        range('--motion-focus', 'Focus ring', 0, 2000, 50, 'ms', 'focus'),
        range('--motion-shutter', 'Shutter ready', 0, 1200, 25, 'ms', 'shutter'),
      ],
      'Review feedback': [
        range('--motion-spinner', 'Loading rotation', 250, 3000, 50, 'ms', 'spinner'),
        range('--motion-toast', 'Toast transition', 0, 1200, 25, 'ms', 'toast'),
      ],
    },
  },
};
const fields = Object.values(sections).flatMap(({ groups }) => Object.values(groups).flat());
const host = get<HTMLIFrameElement>('app-preview');
const preview = createPreview(host, fields.map(({ key }) => key));
get('jump-preview').onclick = () => host.scrollIntoView({ block: 'center' });
const defaults: Record<string, string> = {};
const draft: Record<string, string> = {};
let themeReady = false;
const controls = get('controls');
const status = get('theme-status');
const themeSection = get('theme-workspace');
const iconSection = get('icons-workspace');
const logoSection = get('logo-workspace');
const iconFrame = get<HTMLIFrameElement>('icon-frame');
const exportButton = get<HTMLButtonElement>('export-css');
const resetButton = get<HTMLButtonElement>('reset-theme');
let current = 'colors';
const fontSpecimen = get('font-specimen');
const fontEditor = createFontEditor((declarations) => {
  preview.setFonts(declarations);
  for (const [key, stack] of Object.entries(declarations)) fontSpecimen.style.setProperty(key, stack);
}, updateActions);
get('build-version').textContent = `Build ${__APP_VERSION__}`;
void preview.ready.then((baseline) => {
  const stored = readDraft(storageKey);
  for (const field of fields) {
    const value = baseline.get(field.key)?.trim() ?? '';
    defaults[field.key] = /^#[a-f\d]{3}$/i.test(value) ? value.replace(/[a-f\d]/gi, (digit) => digit + digit) : value;
    const saved = stored[field.key];
    if (isFieldValue(field, saved) && saved !== defaults[field.key]) {
      draft[field.key] = saved;
      preview.setDraft(field.key, saved);
    }
  }
  themeReady = true;
  if (Object.keys(draft).length) status.textContent = 'Restored the theme draft from this browser.';
  if (!themeSection.hidden) renderControls();
});
let logoStarted = false;

function updateActions() {
  if (!themeReady || !sections[current]) return;
  exportButton.disabled = Object.keys(draft).length === 0 && !fontEditor.changed();
  resetButton.disabled = !Object.values(sections[current].groups).flat().some(({ key }) => key in draft)
    && !(current === 'typography' && fontEditor.canReset());
}
function renderControls() {
  const section = sections[current];
  controls.replaceChildren();
  const title = document.createElement('h2');
  title.textContent = section.title;
  const detail = document.createElement('p');
  detail.className = 'section-intro';
  detail.textContent = section.detail;
  controls.append(title, detail);
  if (!themeReady) {
    const loading = document.createElement('p');
    loading.textContent = 'Loading the app preview…';
    controls.append(loading);
    return;
  }
  if (current === 'typography') controls.append(fontEditor.controls);
  for (const [name, entries] of Object.entries(section.groups)) {
    const group = document.createElement('div');
    group.className = 'control-group';
    const heading = document.createElement('h3');
    heading.textContent = name;
    group.append(heading);
    for (const field of entries) {
      const { key, play } = field;
      const control = fieldControl(field, draft[key] ?? defaults[key], defaults[key], (value) => {
        if (value === defaults[key]) {
          delete draft[key];
          preview.setDraft(key, '');
        } else {
          draft[key] = value;
          preview.setDraft(key, value);
        }
        saveDraft(storageKey, draft, status);
        updateActions();
      });
      if (play) {
        const row = document.createElement('div');
        row.className = 'motion-control';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'quiet-button';
        button.textContent = 'Play';
        button.setAttribute('aria-label', 'Play ' + field.label);
        button.onclick = () => {
          preview.play(play);
          if (host.getBoundingClientRect().bottom < 160) host.scrollIntoView({ block: 'center' });
        };
        row.append(control, button);
        group.append(row);
      } else group.append(control);
    }
    controls.append(group);
  }
  updateActions();
}

resetButton.onclick = () => {
  if (current === 'typography') fontEditor.reset();
  for (const { key } of Object.values(sections[current].groups).flat()) {
    delete draft[key];
    preview.setDraft(key, '');
  }
  saveDraft(storageKey, draft, status);
  renderControls();
};

exportButton.onclick = () => {
  const declarations = Object.entries({ ...draft, ...fontEditor.declarations() }).map(([key, value]) => `  ${key}: ${value};`);
  download(new Blob([`:root {\n${declarations.join('\n')}\n}\n`], { type: 'text/css' }), 'book-scan-theme.css');
  status.textContent = 'Downloaded the CSS overrides for all edited sections.';
};

function openSection() {
  const hash = location.hash.slice(1);
  const isTheme = Object.hasOwn(sections, hash);
  current = isTheme || hash === 'icons' || hash === 'logo' ? hash : 'colors';
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.sections a')) {
    if (link.hash === '#' + current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  themeSection.hidden = current === 'icons' || current === 'logo';
  fontSpecimen.hidden = current !== 'typography';
  iconSection.hidden = current !== 'icons';
  logoSection.hidden = current !== 'logo';
  if (!themeSection.hidden) {
    renderControls();
    if (current === 'typography') void fontEditor.refresh();
    const screen = sections[current].screen;
    if (screen) preview.showScreen(screen);
    preview.start();
  } else if (!iconSection.hidden && !iconFrame.getAttribute('src')) {
    iconFrame.src = iconFrame.dataset.src!;
  } else if (!logoSection.hidden && !logoStarted) {
    logoStarted = true;
    void initLogo();
  }
}
window.addEventListener('hashchange', openSection);
openSection();
