import {
  cachedTypography, defaultTypography, fontChoices, fontDeclarations, fontFieldNames,
  fontFields, readFontChoices, requestTypography, type FontField, type Typography,
} from '../typography';
import { fieldControl, select, readDraft } from './fields';

const draftKey = 'book-scan.design-studio.fonts.v1';

function initialDraft(): Partial<Typography> {
  try {
    if (localStorage.getItem(draftKey) !== null) return readFontChoices(readDraft(draftKey));
  } catch { return {}; }
  const previous = readDraft('book-scan.design-studio.theme.v1');
  const legacy: Partial<Typography> = {};
  const fields: [FontField, string][] = [
    ['uiLatin', '--font-ui'], ['passageLatin', '--font-passage'],
    ['quoteLatin', '--font-quote'], ['numbers', '--font-code'],
  ];
  for (const [field, key] of fields) {
    const old = previous[key];
    if (typeof old !== 'string') continue;
    const id = Object.entries(fontChoices(field)).find(([, item]) => old.startsWith(item.font.split(',')[0]))?.[0];
    if (id) legacy[field] = id;
  }
  return legacy;
}

export function createFontEditor(apply: (declarations: Record<string, string>) => void, onChange: () => void) {
  const controls = document.createElement('fieldset');
  controls.className = 'control-group font-controls';
  const legend = document.createElement('legend');
  legend.textContent = 'Typefaces';
  const status = document.createElement('p');
  status.className = 'section-intro font-status';
  status.setAttribute('role', 'status');
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'primary-button';
  save.textContent = 'Save fonts to app';
  let applied = cachedTypography();
  let draft = initialDraft();
  let connected = false;
  let saving = false;
  let loading = false;
  const selection = () => ({ ...applied, ...draft });
  const changed = () => fontFieldNames.some((field) => selection()[field] !== defaultTypography[field]);
  const savePending = () => fontFieldNames.some((field) => selection()[field] !== applied[field]);

  function persist() {
    try { localStorage.setItem(draftKey, JSON.stringify(draft)); } catch { /* The draft remains in memory. */ }
  }

  function update() {
    apply(fontDeclarations(selection()));
    save.disabled = !connected || !savePending() || saving;
  }

  function render() {
    const current = selection();
    const rows = fontFieldNames.map((field) => {
      const config = fontFields[field];
      const choices = fontChoices(field);
      const labels = Object.fromEntries(Object.entries(choices)
        .filter(([id]) => id !== config.default).map(([id, item]) => [item.label, id]));
      return fieldControl(select('font-' + field, config.label, labels), current[field], config.default, (id) => {
        if (id === applied[field]) delete draft[field];
        else draft[field] = id;
        persist();
        update();
        onChange();
      }, choices[config.default].label);
    });
    controls.replaceChildren(legend, ...rows, save, status);
    controls.disabled = saving;
    update();
  }

  async function refresh() {
    if (loading || saving) return;
    loading = true;
    status.textContent = 'Loading app fonts…';
    try {
      applied = await requestTypography();
      connected = true;
      status.textContent = 'Saved fonts apply to book-scan on devices connected to this Bookshelf.';
    } catch {
      connected = false;
      status.textContent = 'Open the editor from Bookshelf to save fonts to the app.';
    } finally {
      loading = false;
      render();
      onChange();
    }
  }

  save.onclick = async () => {
    const next = selection();
    saving = true;
    controls.disabled = true;
    status.textContent = 'Saving fonts…';
    try {
      applied = await requestTypography(next);
      draft = {};
      persist();
      status.textContent = 'Fonts saved to book-scan.';
    } catch {
      status.textContent = 'The fonts could not be saved. Your choices are still in the preview.';
    } finally {
      saving = false;
      render();
      onChange();
    }
  };
  render();
  return {
    controls, refresh, changed,
    canReset: () => !saving && changed(),
    reset() {
      if (saving) return;
      draft = Object.fromEntries(fontFieldNames
        .filter((field) => applied[field] !== defaultTypography[field])
        .map((field) => [field, defaultTypography[field]]));
      persist();
      render();
    },
    declarations: () => changed() ? fontDeclarations(selection()) : {},
  };
}
