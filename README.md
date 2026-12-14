# Server Reunion Demonlist redesign

A responsive front-end for the Server Reunion Demonlist. The page reads the current list and record files from the original public SRDL repository (`The-MathGenius-Demon-List/SRDL`) so the prototype can show the live level order, point curve, player records, and CoreBoard-style standings without copying or editing the original project.

## Included

- Midnight-navy and cobalt-blue interface inspired by the hero video, with pale tan accents.
- Transparent Mathcube PNG logo loaded from the repository-root `mathcube-logo.png`.
- Muted, looping home-hero video background from the repository-root `hero-loop.mp4`, with a dark contrast overlay and reduced-motion fallback.
- Full list with search, Main / Extended / Legacy filters, and ascending or descending rank order.
- Sort each list filter by rank, level name, or victor count, ascending or descending.
- YouTube verification thumbnails beside each level, where the SRDL verification link contains a YouTube video ID.
- Blurred level art in the level dialog header, loaded from `levelthumbs.prevter.me` by Geometry Dash level ID.
- Animated level detail dialog that closes with its corner button, the backdrop, or Escape.
- Embedded, privacy-enhanced YouTube verification player in the level dialog, plus the external watch button.
- Player leaderboard built from SRDL verifiers, completions, and progress records. Each profile lists every tracked record with SRDL placement, percent, and level points.
- Player score progress bar toward the 50,000-point ceiling and rank badge beside the profile name.
- Two-decimal formatting for displayed SRDL point totals and per-level rewards.
- Chronological source order for the level's records, with verifier/clear/progress badges and the original record-video arrow links.
- Stats Viewer groups completions before a separate progress section and summarizes Main, Extended, Legacy, and progress counts.
- CoreBoard keeps its original lower-is-better fractional-placement score and generalized mean for the ten strongest distinct levels. There is no qualify cutoff: any progress can contribute to fractional placement. CoreBoard Points are shown separately and rise proportionally from progress, reaching 90% of base points at 99%; clears earn full points.
- CoreBoard-only off-list progress can be added in `coreboard-extra-records.json`; those entries do not change the SRDL list, point totals, or Stats Viewer.
- Local browser cache for 20 minutes to avoid reloading every level file on every visit.

## Run locally

Open `index.html` in a browser while connected to the internet. The browser fetches JSON from the public GitHub repository at `raw.githubusercontent.com`; if the browser blocks that cross-origin request, serve this folder from a local web server or add a same-origin data mirror.

## Deploy

The existing Cloudflare Worker deployment can continue using `npx wrangler deploy`. The Worker serves this static front end; the browser loads SRDL source data from GitHub. The website remains publicly viewable at its Worker URL even if its source repository is private.

## Data and scoring notes

This is a presentation layer. The source SRDL JSON is authoritative. Player ranking totals use the existing SRDL level-value formula and achievement decay: full value for the first 20 achievements, then a smooth retention multiplier of `0.71068712` per 20 additional positions. CoreBoard ranking continues to use fractional placements averaged with the generalized mean of power −1/3. CoreBoard Points are separate from Core Score: for progress below 100%, the award is `base level points × 0.9 × progress / 99`; at 100%, the award is the full base level points.

### Add off-list CoreBoard records

Edit `coreboard-extra-records.json` and add records to its `records` array. Each entry needs a player name, level name, and two SRDL anchor levels: `harderAnchor` and `easierAnchor`. Use the exact SRDL level name or its data filename (the entry from `data/_list.json`, without `.json`). The page finds their current ranks whenever it refreshes SRDL data (which may be cached for up to 20 minutes), so when SRDL levels are inserted above them, the off-list level's estimated rank updates automatically. `anchorPosition` is optional and ranges from `0` (at the harder anchor's rank) to `1` (at the easier anchor's rank); it defaults to `0.5`, halfway between them. Choose anchors that bracket the off-list level's estimated difficulty. If a new SRDL level is inserted between the anchors, review the estimate and adjust the anchors if needed.

Use `percent` for a run from 0% to that point. For a continuous start-position run, use `startPercent` plus either `percent` (the endpoint, matching SRDL record files) or `endPercent`. A range is scored by its length (`end - start`), so 35–100% counts as 65% progress and displays as `35–100%`; a run ending at 100% from a nonzero start remains progress, not a clear. The site maps the calculated rank to an interpolated SRDL point value. `source`, `proof`, and `id` are optional; `id` lets you distinguish two off-list levels with the same name.

Example entry:

```json
{
  "user": "PlayerName",
  "level": "Off-list level",
  "startPercent": 35,
  "endPercent": 100,
  "harderAnchor": "Exact SRDL level name or data filename",
  "easierAnchor": "Exact SRDL level name or data filename",
  "anchorPosition": 0.5,
  "source": "Global Demonlist",
  "proof": "https://example.com/record-proof",
  "id": "off-list-level-id"
}
```

Separate multiple records with commas. Off-list placements are shown with `≈` to mark that they are equivalent estimates. After saving and deploying the JSON file beside `index.html`, reload the site; CoreBoard fetches this file without using the SRDL list cache.
