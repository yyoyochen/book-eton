# Public PWA audit, 2026-12-29

Public build: `cd web && npm run build:public` (output `web/dist-public/`, any static host).
Owner build: `npm run build`, unchanged. Checks: `npm run check:public`. Bar: `public-pwa-success.md`.

## Needs major rework before a real launch

1. **Text reading is much weaker without the Mac.** On the 8 audited photos (9 marked passages, English, one camera):

   | | Phone's own reader | Mac reader |
   |---|---|---|
   | Proposed passage exactly right | 1 of 9 | 7 of 9 |
   | Mean passage match (F1) | 0.78 | 0.88 |
   | Words read wrong | 9.3% | 0% |
   | Page numbers right | 9 of 10 | 10 of 10 |

   The marked truth may come from the Mac reader's output, which would flatter its 0%. The second whole-page read
   for page numbers and locating a quote on its photo when editing it are Mac only. Chinese is unmeasured.
   Options: a better on-device model, or a paid cloud reader (which means a server and page photos leaving the phone).
2. **Data lives in one browser.** No account, no second device. The browser can delete it; iOS does so for sites
   left unused and not installed (WebKit policy, not tested here). Backup is by hand. Real sync means accounts, a
   server, and a different privacy story.
3. **Book data has no production source.** Open Library says it is not meant as a backend for third-party services
   and allows 1 request a second unless the app identifies itself, which a browser cannot do fully. Google Books
   needs a key, its logo and a link on every result, and forbids charging. Apple's search is for promoting its store.
   The public build uses Open Library only. Coverage of Taiwanese books is unmeasured and likely weak.
   At scale: a small proxy with caching, and licensed data.

## Launch blockers that are decisions, not code

- **Host and domain.** Use its own domain. On a shared address (such as a `github.io` user site) storage and
  install scope are shared with the other apps there.
- **Name.** "Eton" is used by existing organisations and brands. No trademark or availability check has been run.
- **Privacy text** needs a contact address and a legal read.

## Found and fixed

| Area | Problem | Fix |
|---|---|---|
| Owner features | Mac sync, "Your Mac" settings, load shelf books, Mac reader, shelf artwork, Mac version check, icon and font sync polling every 5 s | Not in the public build |
| Shipped files | Design studio, editors and preview pages | Only the app, privacy and credits ship |
| Terms | Google Books and Apple search used without key or attribution | Off in the public build |
| Data | ZIP could be exported but never put back | Restore from backup (adds what is missing, never overwrites) |
| Data | No way to delete everything | Erase everything |
| Data | Browser free to evict storage | Asks for persistent storage |
| Privacy | No policy, no list of services | Privacy page; no referrer sent |
| Licences | Most shipped code and fonts had no notice | Credits page and full notices file |
| Security | No content security policy | Added |
| Service worker | Deleted every other cache on the same address | Deletes only its own |
| First visit | Chinese fonts downloaded at install | Fetched when first used |
| Offline | Broken image icons for covers | Lettered blank cover |
| Storage refused | Blank screen | A message |

## Still open (smaller)

- Offline: covers are blank; the text reader (about 7 MB for English) and Chinese fonts must have been used once online.
- Backup is built in memory, so a very large library may fail on an old phone. Photos waiting for review are not in it.
- The manifest locks portrait, which accessibility guidance advises against. Landscape is untested.
- Interface is English only.
- axe finds only part of accessibility problems; no screen reader test was done.
- No crash or error reporting, so failures on other people's phones are invisible.
- Camera design is used by the owner on one phone; other phones' lenses and browsers are untested.

## Needs a phone

Install on iPhone and Android; camera, lens choice and barcode; torch; blur notice; crop; keyboard over the editor;
Android Back; share sheet for export; choosing a backup file on iOS; a day offline.
