import options from './typography-options.json';

export type FontField = keyof typeof options.fields;
export const fontFields = options.fields as Record<FontField, {
  options: keyof typeof options.choices;
  default: string;
  label: string;
}>;
export const fontFieldNames = Object.keys(fontFields) as FontField[];
export type Typography = Record<FontField, string>;

type Choice = { label: string; font: string };
const choices: Record<keyof typeof options.choices, Record<string, Choice>> = options.choices;
export const defaultTypography = readTypography({});
export const typographyURL = '/api/capture/typography';
const cacheKey = 'book-scan.applied-typography.v1';

export function fontChoices(field: FontField) {
  return choices[fontFields[field].options];
}

export function readFontChoices(value: unknown): Partial<Typography> {
  const selected: Partial<Typography> = {};
  if (!value || typeof value !== 'object') return selected;
  const values = value as Record<string, unknown>;
  for (const field of fontFieldNames) {
    const id = values[field];
    if (typeof id === 'string' && Object.hasOwn(fontChoices(field), id)) selected[field] = id;
  }
  return selected;
}

function readTypography(value: unknown): Typography {
  const saved = readFontChoices(value);
  return Object.fromEntries(fontFieldNames.map((field) => [field, saved[field] ?? fontFields[field].default])) as Typography;
}

export function fontDeclarations(value: Typography): Record<string, string> {
  function pair(latin: 'uiLatin' | 'passageLatin' | 'quoteLatin', chinese: 'uiChinese' | 'passageChinese' | 'quoteChinese') {
    const english = options.choices.latin[value[latin] as keyof typeof options.choices.latin];
    const han = fontChoices(chinese)[value[chinese]];
    return [english.font, han.font, english.generic].join(', ');
  }
  return {
    '--font-ui': pair('uiLatin', 'uiChinese'),
    '--font-passage': pair('passageLatin', 'passageChinese'),
    '--font-quote': pair('quoteLatin', 'quoteChinese'),
    '--font-code': fontChoices('numbers')[value.numbers].font,
  };
}

export function applyTypography(target: HTMLElement, value: Typography) {
  for (const [name, stack] of Object.entries(fontDeclarations(value))) target.style.setProperty(name, stack);
}

function cachedValue() {
  try { return localStorage.getItem(cacheKey); } catch { return null; }
}

export function cachedTypography(): Typography {
  try { return readTypography(JSON.parse(cachedValue() ?? '{}')); } catch { return defaultTypography; }
}

export async function requestTypography(value?: Typography): Promise<Typography> {
  const previousCache = cachedValue();
  const response = await fetch(typographyURL, {
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
    ...(value && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ typography: value }) }),
  });
  if (!response.ok) throw new Error('Typography request failed');
  const { typography } = await response.json();
  if (!typography || typeof typography !== 'object' || Array.isArray(typography)) throw new Error('Invalid typography response');
  // An editor in another tab may have published while this read was in flight.
  if (!value && cachedValue() !== previousCache) return cachedTypography();
  const next = readTypography(typography);
  const serialized = JSON.stringify(next);
  try {
    if (localStorage.getItem(cacheKey) !== serialized) localStorage.setItem(cacheKey, serialized);
  } catch { /* The live session still uses the server response. */ }
  return next;
}

export function startTypographySync(target: HTMLElement) {
  if (__PUBLIC__) { applyTypography(target, defaultTypography); return; }
  applyTypography(target, cachedTypography());
  let pending = false;
  async function refresh() {
    if (pending) return;
    pending = true;
    try { applyTypography(target, await requestTypography()); } catch {
      // The last accepted fonts remain available offline.
    } finally { pending = false; }
  }
  window.addEventListener('storage', (event) => {
    if (event.key === cacheKey) applyTypography(target, cachedTypography());
  });
  window.addEventListener('focus', refresh);
  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  window.setInterval(() => { if (!document.hidden) void refresh(); }, 5000);
  void refresh();
}
