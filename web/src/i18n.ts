// English only. t('Saved {n}', { n: 3 }) fills {n}; the key is the English text.
// The Traditional Chinese strings were removed on 2026-12-16 (still in git history: commit 2cf38cb).

export function t(key: string, vars: Record<string, string | number> = {}): string {
  let s = key;
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
