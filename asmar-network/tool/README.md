# asmar-network tool

Node 20 + `googleapis`. Runs in GitHub Actions; see `../OWNER-STEPS-AR.md` and `../AGENT-BRIEF.md`.

| Command | What it does | Writes to YouTube |
|---|---|---|
| `inventory [--channel=asmar,minbar,edu] [--include-non-public]` | Channel, playlists, videos → `inventory/<key>.json` | no (list calls only) |
| `plan` | `inventory/*.json` → `mapping.csv`, `inventory/SUMMARY-AR.md` | no |
| `apply --phase=<n> [--dry-run\|--apply]` | Phases 2+; blocked until the owner approves `mapping.csv`. Dry run is the default. | not yet implemented |
| `report` | One line per inventoried channel | no |
| `oauth-url --channel=<key>` / `oauth-exchange --channel=<key>` | Link a Brand Account channel; the refresh token is saved with `gh secret set` and never printed | no |

Environment: `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_ASMAR`, `YT_REFRESH_MINBAR`, `YT_REFRESH_EDU`.

Quota (checked 2026-12-06, developers.google.com/youtube/v3/determine_quota_cost): every `*.list` call costs 1 unit of the 10,000/day pool. A full inventory costs roughly 1 + playlists + Σ⌈items/50⌉ + ⌈videos/50⌉ units per channel. `videos.insert` now has its own bucket of 100 calls/day at 1 unit each, so the "~6 uploads a day" limit in the brief no longer applies; the brief's cap of two scheduled uploads per series per day still does.

Distribution rules live in `src/rules.js` (from `PLAN-AR.md` §2). Matching normalises Arabic diacritics and letter forms. Playlist names decide first; in titles, only strong keywords decide, and anything weak, conflicting or unmatched becomes `review`. The most-viewed video and the most-viewed program of each source channel are never marked `move` automatically.

Tests: `npm test` (fake YouTube client; fails if any non-list method is called).
