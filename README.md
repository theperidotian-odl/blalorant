# Blalorant

A simulated Valorant league with a public website, built the same way as IDAHO (`theperidotian-odl/idaho`): a private Google
Sheet (the Command Center) as the control panel, a GitHub Actions job that simulates and reveals matches on the real clock, a
static site on GitHub Pages, and Discord posts.

## How a match is decided

- Best of 3 (grand final best of 5). Veto: team 1 bans first; ban, ban, pick, pick, ban, ban, decider.
- Each team plays its best comp of the map's comps (Comps tab) with the best player-to-agent fit (highest total Current Stat).
- Each player's map strength = Current Stat on their agent x a roll between Valley and Peak, + RANDBETWEEN(-50,60)/100.
- Round win chance = strength1 / (strength1 + strength2), kept between 30% and 70%. First to 13; at 12-12, win by 2.
- No player stats (kills, ACS, MVP): the game decides rounds only.
- 30 seconds a round, 1 minute between maps (Settings tab).

## Match days

Wednesdays, plus the Saturnalia Showdown on 2026-12-22 and 2026-12-23 (US Eastern). The Ticker starts the Daily sim every 5
minutes on those days. Hourly exhibitions run until the first official match on the Schedule tab (or Settings "Exhibitions end").

## What's here

| Path | What it is |
|---|---|
| `src/engine/` | The match engine (`match.ts`) and the Command Center readers (`data.ts`). |
| `src/league.ts` | The Schedule tab, official matches, exhibitions, and freezing finished matches in `data/results/`. |
| `src/items.ts` | Items (Equipment tab), their bonuses and tags, and team traits (Team Traits tab). Off until Settings "Items and traits" is On. |
| `src/nationals.ts` | National teams (National Teams tab): each nation's players and the five who play. Off until Settings "National teams" is On. |
| `src/levels.ts` | Level-ups listed on the Level Ups tab, and their timed Discord post. |
| `src/saturnalia.ts` | The Saturnalia Showdown: seeding tables, the 32-team bracket, and its matches, made as their teams become known. |
| `src/build.ts` | Writes the site's data (teams, rosters, live data, results, schedule). |
| `src/job.ts` | Freezes finished official matches and queues them for Discord. |
| `src/discord.ts`, `src/announce.ts` | Discord posts (finished official matches only). |
| `site/` | The website: plain HTML, CSS and JavaScript, no build step. |

## Commands

`npm test`, `npm run typecheck`, `npm run play -- "Ghana" "England"` (test match), `npm run sheetcheck`,
`npm run build -- <folder>`, `npm run announce -- --dry-run`.

## Setup (by hand, once)

1. Secrets (Settings, Secrets and variables, Actions): `GOOGLE_SERVICE_ACCOUNT_JSON`, `COMMAND_CENTER_SHEET_ID`,
   `DISCORD_WEBHOOK_URL`. The Command Center is shared with the service account's email as an Editor.
2. Pages (Settings, Pages): Source = **GitHub Actions**.

## Rules for this repository

- Nothing goes to `main` without the commissioner's OK: pushing to `main` republishes the site.
- Never commit player attributes, the seed, or anything that lets someone work out results early. Never print the Discord webhook.
- Finished official matches are frozen in `data/results/` and never recomputed.
