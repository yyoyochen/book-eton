// Duration tokens use milliseconds in the stylesheet and editor export.
export function visualDuration(style: CSSStyleDeclaration, name: string, fallback: number) {
  const value = style.getPropertyValue(name).trim();
  return /^\d+(?:\.\d+)?ms$/.test(value) ? Number.parseFloat(value) : fallback;
}
