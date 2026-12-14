# SDL Roulette implementation patch

This patch recreates the roulette run as a stateful game in the redesigned website.

## Apply

Copy these files into the root of the `srdl-redesign` repository, replacing the existing files:

- `index.html`
- `styles.css`
- `js/main.js`

Add the new module:

- `js/views/roulette.js`

The game saves an active run in the browser's local storage. The initial pool includes Main and Extended levels; Legacy is optional. Every draw excludes levels already used in that run. Players enter their best progress manually. If progress passes the current target, the next target advances to one above the achieved percentage. Reaching 100% completes the run.

The roulette layout uses more of the available page width. Current and historical level ranks use the website's tier colors, and history entries retain their level thumbnails.

No tests were run.

