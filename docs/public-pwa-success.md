# Public PWA: definition of success

Written 2026-12-29, before any fix. "Public build" is `npm run build:public` → `web/dist-public/`.
The owner's build (`npm run build` → `web/dist/`) keeps Mac sync and must keep working.

Run the checks: `cd web && npm run build:public && npm run check:public`

## Automated checks (all must pass)

| # | A stranger's experience | Check |
|---|---|---|
| S1 | Nothing about the owner's Mac ships | No `/api/`, "your Mac", "Sync now", "Bookshelf", "Tailscale", local address, home path or owner name in any built file |
| S2 | Only the app ships | No design tools, editors or preview pages in the build |
| S3 | It runs on a plain static host | Full walk with every screen: zero `/api/` requests; other requests only to this site, Open Library and the cover hosts |
| S4 | It is locked down | A content security policy is present; zero violations and zero console errors during the walk |
| S5 | The core job works with no server | A page photo goes in, a quote comes out and is saved |
| S6 | It works offline | After one online visit, a reload with the network off shows every screen |
| S7 | Data is not trapped or lost | Export → erase → import gives the same books, quotes, favourites and photos |
| S8 | A person can delete everything | "Erase everything" leaves no books, quotes, photos, queue or settings |
| S9 | A person can find out what happens to their data | Privacy and credits pages open in the app and name every outside service |
| S10 | Other people's work is credited | A notices file carries the licence of every shipped font and library |
| S11 | Accessible | axe: zero serious or critical findings on every screen, light and dark |
| S12 | Installable | Manifest has name, short name, start URL, scope, standalone display, 192, 512 and maskable icons; service worker takes control |
| S13 | Light first visit | Files downloaded by the service worker at install total 3 MB or less |
| S14 | The owner loses nothing | Existing tests pass; `npm run build` succeeds |
| S15 | A new visitor can try examples | Three public-domain books load from the empty Library, each quote names its chapter, they stay out of backups, and one tap removes them |

## Reported, not pass/fail (owner sets the bar)

- Text reading quality with the browser's reader against the Mac's reader, on the audited photos.

## Needs a phone (no machine here can verify)

Install on iPhone and Android, camera and barcode, torch, blur notice, crop, keyboard over the editor,
Android Back, share sheet for export, picking a backup file to import, offline after a day away.

## Not covered by "success"

Choosing a host and domain, clearing the name, and legal review of the privacy text.
These block a launch and are listed in `docs/public-pwa-audit.md`.
