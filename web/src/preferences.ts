import { appStorage, studioPreview } from './preview-mode';
export const textSizes = ['x-small', 'small', 'medium', 'large', 'x-large'] as const;

export type Preferences = {
  appearance: 'light' | 'dark';
  size: typeof textSizes[number];
  sound: boolean;
  autoSync: boolean;
  libraryView: 'list' | 'tiles';
  tileCols: 2 | 3 | 4 | 5 | 6;
  librarySort: 'activity' | 'quoted' | 'title' | 'color';
  quotesSort: 'activity' | 'title';
  holdHintSeen: boolean;
};

const key = 'flagscan.preferences';
export const prefs: Preferences = {
  appearance: 'light', size: 'medium', sound: true, autoSync: !studioPreview, libraryView: 'tiles', tileCols: 3, librarySort: 'activity', quotesSort: 'activity', holdHintSeen: false,
};
try {
  const saved = JSON.parse(appStorage.getItem(key) ?? '{}');
  if (saved.appearance === 'light' || saved.appearance === 'dark') prefs.appearance = saved.appearance;
  if (textSizes.includes(saved.size)) prefs.size = saved.size;
  if (typeof saved.sound === 'boolean') prefs.sound = saved.sound;
  if (typeof saved.autoSync === 'boolean') prefs.autoSync = saved.autoSync;
  if (saved.tileCols === 2 || saved.tileCols === 3 || saved.tileCols === 4 || saved.tileCols === 5 || saved.tileCols === 6) prefs.tileCols = saved.tileCols;
  if (saved.librarySort === 'activity' || saved.librarySort === 'quoted' || saved.librarySort === 'title' || saved.librarySort === 'color') prefs.librarySort = saved.librarySort;
  if (saved.quotesSort === 'activity' || saved.quotesSort === 'title') prefs.quotesSort = saved.quotesSort;
  if (typeof saved.holdHintSeen === 'boolean') prefs.holdHintSeen = saved.holdHintSeen;
  if (saved.appearance === 'system' || 'haptics' in saved) {
    if (saved.appearance === 'system' && matchMedia('(prefers-color-scheme: dark)').matches) prefs.appearance = 'dark';
    appStorage.setItem(key, JSON.stringify(prefs));
  }
}
catch { /* Fall back to defaults if stored JSON is damaged. */ }

export function updatePrefs(change: Partial<Preferences>) {
  Object.assign(prefs, change);
  appStorage.setItem(key, JSON.stringify(prefs));
  applyAppearance();
}

function applyAppearance() {
  const root = document.documentElement;
  root.dataset.theme = prefs.appearance;
  root.dataset.size = prefs.size;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--paper').trim());
}
applyAppearance();
