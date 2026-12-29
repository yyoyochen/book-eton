// The studio opens the regular app in a same-origin frame with isolated data.
export const studioPreview = !__PUBLIC__ && typeof window !== 'undefined' && !!window.parent && window.parent !== window &&
  new URLSearchParams(window.location.search).get('design-preview') === '1';

const previewSettings = new Map<string, string>();

export const appStorage = {
  getItem(key: string): string | null {
    return studioPreview ? previewSettings.get(key) ?? null : localStorage.getItem(key);
  },
  setItem(key: string, value: string) {
    if (studioPreview) previewSettings.set(key, value);
    else localStorage.setItem(key, value);
  },
  keys(): string[] { return studioPreview ? [...previewSettings.keys()] : Object.keys(localStorage); },
  removeItem(key: string) {
    if (studioPreview) previewSettings.delete(key);
    else localStorage.removeItem(key);
  },
};

export type Motion = 'toast' | 'focus' | 'barcode' | 'shutter' | 'spinner';

export const previewCommand = 'book-scan-preview-command';
export const previewReady = 'book-scan-preview-ready';
export type PreviewCommand = { route: string } | { motion: Motion };
