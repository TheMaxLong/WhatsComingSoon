# COMING SOON

Companion to What Are We Watching: upcoming movies (theaters + streaming) and series
premieres (new, returning, revivals) for the next 180 days.

- `fetch.mjs` builds `data/upcoming.json` from TVmaze and Wikipedia (no keys).
- The page is CH 04 of What Are We Watching (TheMaxLong/WhatAreWeWatchingv503,
  `src/soon.js`), which fetches `data/upcoming.json` from this site. `index.html`
  here only redirects there.
- `check.mjs` tests the parsers offline. Run it after touching `fetch.mjs`.
- `refresh.sh` re-runs the check + fetch and pushes the data. The Mac runs it daily at
  5:17 AM from a second clone at `~/.whatscomingsoon` (launchd can't read ~/Documents),
  via `~/Library/LaunchAgents/com.max.whatscomingsoon.plist`. Pull before editing here.
  (log: `~/Library/Logs/whatscomingsoon.log`). Off switch:
  `launchctl bootout gui/$(id -u)/com.max.whatscomingsoon`.

Not covered: old shows newly added to a streaming library (TVmaze tracks new
episodes, not catalog moves).

## sync/ — MY LIST sync (Vercel project `waww-sync`)

`sync/api/sync.js` is the one endpoint (POST /api/sync, `X-Sync-Code` header =
the `SYNC_CODE` env var). It merges a device's list with the stored copy in the
private Blob store `waww-mylist` and returns the result. `sync/check.mjs` tests
the merge rule offline. Deployed from these files through the Vercel API; the
live URL is https://waww-sync.vercel.app/api/sync.

