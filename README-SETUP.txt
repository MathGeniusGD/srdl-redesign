SDL Worker + static-assets foundation

This change keeps the existing site's files at the repository root and adds a Worker entry point for /api/* requests. All other paths continue to serve the existing site files.

Files to copy into the ROOT of MathGeniusGD/srdl-redesign:
- worker.js
- wrangler.jsonc
- .assetsignore

Then deploy this repo to the existing Worker named srdl-redesign. If the Cloudflare project is connected to GitHub Builds, commit the files to its configured branch and let that build deploy. If the Worker was deployed by direct upload, deploy from the repo root with:
  npx wrangler@latest login
  npx wrangler@latest deploy

Do not create a second Worker or change domain nameservers. After the Worker with this entry point is deployed, the Bindings tab should allow a D1 database binding named DB. The Worker provides:
- GET /api/health (reports whether DB is bound)
- GET /api/db-check (runs SELECT 1 after DB is bound)

This is only the Worker/D1 foundation. Discord OAuth and leaderboard submission endpoints are a subsequent step. The D1 database ID and Discord secrets should be added through Cloudflare configuration; never commit secrets to GitHub.

Database schema

The migrations/0001_create_roulette_leaderboard.sql file defines the starter schema for Discord accounts/player-link approval, runs, and per-level progress. To apply it manually: Cloudflare dashboard > D1 SQL database > srdl-roulette > Console; paste the contents of that SQL file and select Execute. It only creates tables/indexes and does not insert, update, or delete user records.

The Wrangler config now includes the existing D1 database ID and migrations directory. Future deployments will keep the D1 binding in source control.
