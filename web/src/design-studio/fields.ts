import type { Motion } from '../preview-mode';

export type Field = { key: string; label: string; play?: Motion } & (
  { kind: 'color' } |
  { kind: 'range'; min: number; max: number; step: number; unit: string } |
  { kind: 'select'; choices: Record<string, string> }
);

export function color(key: string, label: string): Field {
  return { key, label, kind: 'color' };
}

export function range(key: string, label: string, min: number, max: number, step: number, unit = '', play?: Motion): Field {
  return { key, label, kind: 'range', min, max, step, unit, play };
}

export function select(key: string, label: string, choices: Record<string, string>): Field {
  return { key, label, kind: 'select', choices };
}

export function isFieldValue(field: Field, value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (field.kind === 'color') return /^#[a-f\d]{6}$/i.test(value);
  if (field.kind === 'select') return value.length > 0 && (Object.values(field.choices).includes(value));
  const number = Number.parseFloat(value);
  return number >= field.min && number <= field.max && value === number + field.unit;
}

export function fieldControl(field: Field, value: string, baseline: string, change: (value: string) => void, baselineLabel = 'Build default') {
  const row = document.createElement('div');
  row.className = 'control';
  const label = document.createElement('label');
  label.textContent = field.label;
  const box = document.createElement('div');
  box.className = 'control-value';
  const input = field.kind === 'select' ? document.createElement('select') : document.createElement('input');
  input.id = 'field-' + field.key.replace(/^--/, '');
  label.htmlFor = input.id;
  row.append(label, box);
  box.append(input);
  if (field.kind === 'select' && input instanceof HTMLSelectElement) {
    input.add(new Option(baselineLabel, baseline));
    for (const [name, choice] of Object.entries(field.choices)) input.add(new Option(name, choice));
    input.value = value;
    input.addEventListener('change', () => change(input.value));
  } else if (input instanceof HTMLInputElement && field.kind !== 'select') {
    input.type = field.kind;
    const output = document.createElement('output');
    output.setAttribute('for', input.id);
    box.append(output);
    if (field.kind === 'range') {
      input.min = String(field.min);
      input.max = String(field.max);
      input.step = String(field.step);
    }
    input.value = field.kind === 'range' ? String(parseFloat(value)) : value;
    output.value = value;
    input.addEventListener('input', () => {
      output.value = input.value + (field.kind === 'range' ? field.unit : '');
      change(output.value);
    });
  }
  return row;
}

export function readDraft(key: string): Record<string, unknown> {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

export function saveDraft(key: string, data: Record<string, string>, status: HTMLElement) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    status.textContent = 'Draft saved in this browser.';
  } catch {
    status.textContent = 'Browser storage is unavailable. Download your draft to keep a copy.';
  }
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function get<E extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as E;
}
