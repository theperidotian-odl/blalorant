# Manager access (Apps Script)

Managers sign in on the site's **My Team** page with a private code. This script, bound to the Command Center, checks
the code and returns only that team's private details. No names, emails or Google accounts are kept: the Managers tab
holds the team code, a salted hash of the manager's code, and the team's balance.

## Set up (once, about 10 minutes)

1. Open the Command Center, then **Extensions > Apps Script**.
2. Replace the contents of `Code.gs` with `Managers.gs` from this folder. In **Project Settings**, tick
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

## What managers see

Their own players only: combined growth rates (ODL Player Stats), proficiency on off-meta agents (agents in no comp on the Comps tab;
the public Rosters page shows only meta agents), their balance, the shop, and their own requests.
