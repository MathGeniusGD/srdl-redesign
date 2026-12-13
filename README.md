# Server Reunion Demonlist redesign

A responsive front-end for the Server Reunion Demonlist. The page reads the current list and record files from the original public SRDL repository (`The-MathGenius-Demon-List/SRDL`) so the prototype can show the live level order, point curve, player records, and CoreBoard-style standings without copying or editing the original project.

## Included

- Larger, higher-contrast navy and blue interface with pale tan accents.
- Full list with search, Main / Extended / Beyond filters, and ascending or descending rank order.
- Sort each list filter by rank, level name, or victor count, ascending or descending.
- YouTube verification thumbnails beside each level, where the SRDL verification link contains a YouTube video ID.
- Blurred level art in the level dialog header, loaded from `levelthumbs.prevter.me` by Geometry Dash level ID.
- Animated level detail dialog that closes with its corner button, the backdrop, or Escape.
- Embedded, privacy-enhanced YouTube verification player in the level dialog, plus the external watch button.
- Player leaderboard built from SRDL verifiers, completions, and progress records. Each profile lists every tracked record with SRDL placement, percent, and level points.
- Player score progress bar toward the 50,000-point ceiling and rank badge beside the profile name.
- Two-decimal formatting for displayed SRDL point totals and per-level rewards.
- Chronological source order for the level's records, with verifier/clear/progress badges and the original record-video arrow links.
- Stats Viewer groups completions before a separate progress section and summarizes Main, Extended, Beyond, and progress counts.
- SRDL-only CoreBoard adaptation. It maps clears to their list placement, maps qualifying progress with the CoreBoard formula, and averages each player's ten strongest distinct levels with a generalized mean of power −1/3. Classic CoreBoard's #300 placement limit is retained; open Top 10 slots count as #300.
- Local browser cache for 20 minutes to avoid reloading every level file on every visit.

## Run locally

Open `index.html` in a browser while connected to the internet. The browser fetches JSON from the public GitHub repository at `raw.githubusercontent.com`; if the browser blocks that cross-origin request, serve this folder from a local web server or add a same-origin data mirror.

## Deploy

The existing Cloudflare Worker deployment can continue using `npx wrangler deploy`. The Worker serves this static front end; the browser loads SRDL source data from GitHub. The website remains publicly viewable at its Worker URL even if its source repository is private.

## Data and scoring notes

This is a presentation layer. The source SRDL JSON is authoritative. Player ranking totals use the existing SRDL level-value formula and achievement decay: full value for the first 20 achievements, then a smooth retention multiplier of `0.71068712` per 20 additional positions. The CoreBoard adaptation uses only SRDL players and levels, with the original CoreBoard fractional-progress placement formula and a Top 10 generalized mean.
