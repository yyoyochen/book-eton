// Work under way on the current set of photos.
import type { PageNo } from './pagenum';
import type { Line } from './passage';
import { appStorage } from './preview-mode';

/** Quotes saved since the last finish screen. Kept for the tab, so a reload there still shows them. */
const KEY = 'flagscan.reviewed';
const saved = new Set<string>((() => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as string[]; } catch { return []; } })());
const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify([...saved])); } catch { /* private mode */ } };
export const reviewSaved = {
  ids: () => [...saved],
  add(id: string) { saved.add(id); keep(); },
  drop(id: string) { saved.delete(id); keep(); },
  clear() { saved.clear(); keep(); },
};

interface SavedCard { savedId: string | null; page: PageNo | null }
/**
 * What the owner has done to each waiting photo's quotes, so leaving and coming back loses nothing.
 * `lines` is the page as it was read: the quotes are positions in it.
 */
export interface ReviewDraft<C extends SavedCard = SavedCard> {
  cards: C[];
  photoId: string | null;      // the stored page photo, once a quote has been saved
  photoPage: PageNo | null;    // for quotes added by hand
  pages: (PageNo | null)[];    // per side of the spread, with the owner's corrections
  at: number;                  // which quote was open
  lines: Line[];
}
const PREFIX = 'flagscan.draft.';
const drafts = new Map<string, ReviewDraft>();
export const reviewDrafts = {
  get<C extends SavedCard>(id: string): ReviewDraft<C> | undefined {
    const open = drafts.get(id);
    if (open) return open as ReviewDraft<C>;
    try {
      const stored = JSON.parse(appStorage.getItem(PREFIX + id) ?? 'null') as ReviewDraft<C> | null;
      if (!stored?.lines) return undefined;            // an older kind: start this photo again
      drafts.set(id, stored);
      return stored;
    } catch { return undefined; }
  },
  keep(id: string, draft: ReviewDraft) {
    drafts.set(id, draft);
    try { appStorage.setItem(PREFIX + id, JSON.stringify(draft)); } catch { /* full: memory still has it */ }
  },
  delete(id: string) { drafts.delete(id); appStorage.removeItem(PREFIX + id); },
};

/** A quote's id changed (its page was corrected): keep Review and the finish screen pointing at it. */
export function savedIdChanged(from: string, to: string, page: PageNo | null) {
  if (saved.delete(from)) reviewSaved.add(to);
  const stored = appStorage.keys().filter((key) => key.startsWith(PREFIX)).map((key) => key.slice(PREFIX.length));
  for (const id of new Set([...drafts.keys(), ...stored])) {
    const draft = reviewDrafts.get(id), card = draft?.cards.find((c) => c.savedId === from);
    if (draft && card) { card.savedId = to; card.page = page; reviewDrafts.keep(id, draft); }
  }
}
