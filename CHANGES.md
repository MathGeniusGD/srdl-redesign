# SRDL refactor notes

## One change you must make (already done in the index.html included here)
`app.js` is now a one-line entry that imports `./js/main.js`, so in `index.html` the script tag needs `type="module"`:

    <script type="module" src="app.js"></script>

Modules don't load from `file://` (open the site through GitHub Pages or a local server such as `npx serve`).
If `index.html` has any inline `onclick="..."` handlers that call functions from the old app.js, those would need
rewiring (the old code used addEventListener everywhere, so there probably aren't any).

## JavaScript
`app.js` (609 lines) is split into modules. Behaviour is unchanged:

| File | Contents |
| --- | --- |
| `js/config.js` | data source URL, cache key/TTL, CoreBoard progress cap |
| `js/state.js`, `js/dom.js` | shared state object, `$` helper |
| `js/format.js` | number/label helpers |
| `js/urls.js` | YouTube id, safe URL, record video link |
| `js/flags.js` | player flags, now two data tables instead of an if/ternary chain |
| `js/scoring.js` | all point/ranking/CoreBoard math (no DOM, no global state) |
| `js/data.js` | cache + fetching, split into small functions |
| `js/clipboard.js` | copy-to-clipboard |
| `js/views/*.js` | level list/popup, Stats Viewer, CoreBoard |
| `js/main.js` | page wiring and startup |

Other changes:
- `recordVideoUrl` uses `record.link` (the only field the SRDL data has) instead of guessing ten field names.
- The two empty `catch` blocks in the loader now `console.warn`.
- Scoring functions take `levels` as an argument instead of reading the global `state`.
- Decay constants in `rankPlayers` are named (`FULL_VALUE_RECORDS`, `DECAY_STEP`, `DECAY_PER_STEP`).
- Doc comments describe what each scoring rule does. Lines marked `TODO(why)` are for YOUR reasoning (why 0.71068712,
  why progress squared, why -1/3, why top 10...). Replace them with your own words.

## CSS
- 221 declarations that were overridden later by the same selector in the same context are removed (dead code).
- 5 repeated rules merged where nothing in between touches the same property family. Most weren't safe to merge,
  so the layered structure remains and the section comments now say what each section contains.
- Reformatted from dense one-liners to multi-line rules.
- Rule order is otherwise unchanged, so the cascade is unchanged. Not checked in a browser: please click through
  the list, a level popup, Stats Viewer, CoreBoard and the light theme.
- Checked against your index.html and the JS: 59 selectors for classes that nothing uses anymore (e.g. `.live-dot`, `.orbit`,
  `.cover-art`, `.sort-button`, `.core-profile-share`) and the `.verified-icon svg/path` rules were removed, along with
  the `@keyframes pulse` they were the only users of. `tier-*` and flag-icons classes are built dynamically and kept.
