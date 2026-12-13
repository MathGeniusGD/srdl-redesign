# Server Reunion Demonlist — redesign prototype

A standalone front-end concept for a refreshed Server Reunion Demonlist. It borrows the clear list browsing and player exploration patterns of larger Geometry Dash demonlists while keeping SDL's own branding and community focus.

## Current prototype

- Responsive dark/light interface
- Search and list section filters
- Interactive level detail panel with sample record rows
- Selectable player rankings and profile panel
- CoreBoard preview with its six-record generalized-mean score and progress conversion formula
- Roulette picker

The level and player arrays in `app.js` are **prototype data**, not a replacement for the current SDL dataset or authoritative scores. The next integration step is to copy the current JSON data and scoring logic into this separate project, then verify the new interface against it.

## Run locally

Open `index.html` in a browser. Google Fonts are loaded from Google Fonts; the rest of the prototype is local static HTML, CSS, and JavaScript.

## Planned integration

1. Bring over `data/_list.json`, per-level JSON files, `_aredl_ranks.json`, and `_editors.json` from SRDL.
2. Connect the list view and detail panel to those files.
3. Reuse the existing scoring modules for level points and player totals.
4. Compare the new display against the current live leaderboard before publishing.
