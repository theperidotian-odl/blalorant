# Manager access (Apps Script)

Managers sign in on the site's **My Team** page with a private code. This script, bound to the Command Center, checks
the code and returns only that team's private details. No names, emails or Google accounts are kept: the Managers tab
holds the team code, a salted hash of the manager's code, and the team's balance.

## Set up (once, about 10 minutes)

1. Open the Command Center, then **Extensions > Apps Script**.
2. Replace the contents of `Code.gs` with `Managers.gs` from this folder. Add a second script file (**+ > Script**) called
   `Packs` and paste `Packs.gs` into it, a third called `Items` for `Items.gs`, a fourth called `Nationals` for `Nationals.gs`, and a fifth called `Contracts` for `Contracts.gs`. In **Project Settings**, tick
   "Show appsscript.json", then replace that file with `appsscript.json` from this folder. Save.
3. Reload the Command Center. A **Managers** menu appears. Choose **Managers > Set up manager tabs** and allow access.
   This adds the Managers, Items and Pending tabs (it never changes the other tabs).
4. In Apps Script, **Deploy > New deployment > Web app**: execute as *Me*, access *Anyone*. Copy the web app URL
   (it starts with `https://script.google.com/macros/s/`).
5. In the Command Center's **Settings** tab, add a row: `Manager app URL` | the URL from step 4.
   The next site build switches the My Team page on.
6. **Managers > Turn on the hourly job** so approved requests get applied.

## Day to day

- **New code:** Managers > New code for a team… and type the team code (for example `GHA`). The code is shown once;
  send it to the manager privately. Making a new code replaces the old one.
- **Currency:** the Balance column on the Managers tab. Change it by hand whenever you like.
- **Shop:** the Items tab (Item, Price, Description).
- **Growth rates:** read from the ODL Valorant Project sheet's Player Stats tab (the Combined Growth Rate column in each
  agent's block), refreshed every 10 minutes. To read another sheet, add `Growth sheet ID` to Settings.
- **Requests:** managers' Buy and Use requests land on the Pending tab. Tick **Approve** or **Reject**. The hourly job
  (or Managers > Apply approved requests now) takes the price off the balance for a buy, and marks a use
  "Approved: carry out" for you to apply. If the Schedule tab has a match today (Eastern time), approved requests wait
  until the next day, so nothing changes during a match day.

## Discord pings for you

**Managers > Set the commissioner Discord webhook…** asks for a webhook URL for a private channel, and optionally your
Discord user ID so each post @mentions you. Both stay in the script's properties. You then get a post when a manager asks
to buy, use or sign (go approve it on Pending), when an approved buy goes through ("bought 2 × Energy Drink for 40,
balance now 10"), when an approved use needs carrying out, and when a signing goes through or fails. Pack openings
use their own webhook (Packs menu).

## What managers see

Their own players only: combined growth rates (ODL Player Stats), proficiency on off-meta agents (agents in no comp on the Comps tab;
the public Rosters page shows only meta agents), their balance, the shop, and their own requests.

## Packs

The **Packs** menu gives packs. There is no shop for packs yet: only the commissioner gives them.

- **Packs > Give a pack to every manager…** or **Give a pack to one team…** hands out packs. Both ask for a country:
  leave it blank for an ordinary pack, or type one (for example `Brazil`) for a single-country pack. Given packs wait on
  the **Unopened Packs** tab.
- The manager presses **Open** on My Team and the pack opens straight away: the players go on Pack Players and the pack
  is posted to the pack-opening channel. You get a ping on the commissioner channel and a record row on Pending.
  **Open a pack for one team right now…** rolls one yourself without a manager.
- A pack is five fresh rolls of the **PGPv2** tab (a copy of the ODL sheet's generator, so the ODL sheet is never touched).
  No rarities, items or skins.
- Pulled players go on the **Pack Players** tab with their Team, Level and XP (level 10; level 30 for single-country packs opened before 2027, Eastern time), Valley/Peak (private),
  Current Stat on each agent, growth rates (`GR <agent>`) and role growth. The site reads this tab with the Players tab.
- **Every pulled player starts as a Free Agent.** You put players on teams yourself, either way:
  - on the **Pack Players** tab, pick the team in that player's **Team** dropdown, or
  - **Packs > Assign a free agent to a team…** (type the player's name, then the team code).
  A team can have at most 5 players; a pick that would go over is undone with a message. Managers can also ask to sign a
  free agent from My Team (it lands on Pending for your approval). Managers can't release players for now.
- The team that pulled a player keeps scouting information (🪪) on them, wherever they end up.
- **Discord:** **Packs > Set the pack-opening webhook…** once (the URL stays in the script's properties). Each pack posts
  "📦 Team opened a pack!" with each player's name, nation and top three growth-rate agents (ties go to the agent in
  more comps, then alphabetical). The same text is saved on the **Pack Log** tab, so you can copy it by hand if a post
  fails or no webhook is set.

## Items, team traits and level-ups (12/24)

- **Items:** the **Equipment** tab lists every item a player can hold, with 1 to 3 tags. `Proficiency` and `Growth rate`
  take a list such as `Jett +2, Duelist +1, Recon Initiator -1, All +1` (agents, sub-roles, roles or All; they add up).
  Proficiency never goes above the player's level. The `Problems` column fills itself in within about 5 minutes when
  something can't be read. (The **Items** tab is still the shop.)
- **Equipping:** pick the item in **Equipped item** on Pack Players. One item per player.
- **Team traits:** the **Team Traits** tab lists the tags and the tiers each one has, such as `1, 2, 4` or `3, 5`: how many
  of a team's players must carry the tag. The same item on two players counts once. Traits don't affect matches yet.
- **Switch:** Settings `Items and traits`. Off: items change nothing and tags and traits don't show on the site.
- **Level-ups:** add a row to the **Level Ups** tab: when, who (`All`, `Free agents`, a team or a player, with commas for
  several), the level to reach, and optionally a Discord post for the match report channel and its time. The site's job
  carries it out at that time and fills in Status. Every player's numbers before and after are kept on the hidden
  **Level Up Log** tab.

## National teams (12/25)

- **Switch:** Settings `National teams`. Off: nothing about national teams shows, and a national team's matches on the
  Schedule tab are left out.
- **Managers:** on the **National Teams** tab, type the manager's name in **Manager**, spelled as on the Teams tab. Their
  usual code then shows a Club / National switch on My Team. Blank or `NPC`: nobody runs the nation.
- **Players:** everyone of that nationality, whatever their club, and free agents. Open country packs for short nations.
- **Scouting:** a nation's manager has scouting information (🪪) on the five they saved, never Valley or Peak. Other
  players of the nation only if the manager pulled them from a pack or signed them to their club.
- **Who plays:** the manager picks five on My Team once, saved in **Player 1** to **Player 5**. They are then set for the
  whole tournament: My Team won't change them up to the end of the day in Settings `National five set until` (2027-01-22).
  Only you can change them before then, by clearing or typing over those cells. After that day, managers pick again. Blank
  places go to the strongest five, for NPC nations and for a manager who never picked. That five is never shown before a match. A match uses the five as they are 6 minutes before it starts.
- **On Team Rosters:** only nations with a human manager. Type `Yes` in the **On Rosters** column to list another one.
- **Matches:** put the nation's name or code in Team 1 / Team 2 on the Schedule tab.
- **Status** fills itself in within about 5 minutes: how many players, how the five are picked, and any problem.

## Contracts (12/26)

Three lengths: `1 year`, `1+1` (1 year plus a 1-year extension) and `2+1` (2 years plus a 1-year extension). A year is one
season. Nothing about contracts shows until you start them.

- **Contracts > Set up contract tabs** adds the **Contract Types** tab: the price of each length and the first season it is
  offered in. A length with no price isn't offered. Season 1 offers only `1+1`.
- **Contracts > Start contracts…** turns them on from Season 1 and gives every player on a team a `1+1`. Run it again later to
  give one to any player who is missing theirs.
- **Signing:** the manager picks a length when asking to sign. The price comes off the balance when you approve. Players you
  assign yourself cost nothing; the Team dropdown on Pack Players gives the first length on offer.
- **Extensions:** in the last season before the extension, the manager chooses **Extend** or **Let go** on My Team, and can
  change it until you close the season. No choice means the player leaves. NPC teams always extend.
- **Contracts > Close the season…** shows who stays and who leaves, then applies it, posts it to the pack-opening channel and
  moves Settings `Contract season` on by one. It won't run on a match day. The **Contract Log** tab keeps what every player
  had before.

## Commissioner password (12/22)

Managers > Set the commissioner password… saves a salted hash of the password in the script's properties (never on a
sheet or in the site). Typing the password into the code box on My Team opens a view-only commissioner view: every
player's growth rates, proficiency on all agents, Valley and Peak, in the 🪪 reports on every page. Ten wrong tries in
15 minutes lock the commissioner login (not manager codes) for 15 minutes and ping the commissioner webhook. After
pasting a new script version, redeploy the web app (Deploy > Manage deployments > edit > New version).

## Site console: rebuild command

The site's console (computers only) can start the site's GitHub job right away with `rebuild`. Once: make a fine-grained
GitHub token (github.com > Settings > Developer settings > Fine-grained tokens) for the `blalorant` repo only, with
**Actions: Read and write**, then **Managers > Set the GitHub token for site rebuilds…** and paste it. It stays in the
script's properties. Sign in on the console with `login` and the commissioner password first.
