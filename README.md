# Blalorant

A simulated Valorant league with a public website, built the same way as IDAHO (`theperidotian-odl/idaho`) and the
Blaseball ODL site: a private Google Sheet (the Command Center) as the control panel, a GitHub Actions job that simulates
and reveals matches on the real clock, a static site on GitHub Pages, and Discord posts.

**Status:** scaffold copied from IDAHO and renamed. The Valorant match engine (map veto, five-agent comps, 24-round maps),
the Command Center layout and the pages' Valorant content come next.

## Match days

Wednesdays only, plus the Saturnalia competition on 2026-12-22 and 2026-12-23. Times are US Eastern.

## Setup (by hand, once)

1. Secrets (Settings, Secrets and variables, Actions): `GOOGLE_SERVICE_ACCOUNT_JSON`, `COMMAND_CENTER_SHEET_ID`,
   `DISCORD_WEBHOOK_URL`. The Command Center sheet is shared with the service account's email as an Editor.
2. Pages (Settings, Pages): deploy from the `gh-pages` branch once the first run has made it.

## Rules for this repository

- Nothing goes to `main` without the commissioner's OK: pushing to `main` republishes the site.
- Never commit player attributes, the seed, or anything that lets someone work out results early. Never print the Discord webhook.
