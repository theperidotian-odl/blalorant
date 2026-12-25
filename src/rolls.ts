// Commissioner only (Peridot 12/22): what each player rolled on each map of a finished official match: the Valley-Peak
// roll, the RANDBETWEEN(-50,60)/100 nudge, and the strength they made. Saved matches keep only the strength (public), so
// the job replays each finished match from the secret seed, checks that the replay gives exactly the saved strengths,
// and writes the rolls to a hidden tab on the private Command Center ("Rolls"). The commissioner login (Apps Script)
// reads that tab. Nothing here is ever written to the repo or the site.
import { playMatch } from "./engine/match.js";
import type { League } from "./engine/types.js";
import type { Official } from "./league.js";
import type { LiveMatch } from "./live.js";
import { makeRng } from "./rng.js";
import type { SheetsApi } from "./sheet/api.js";

export const ROLLS_TAB = "Rolls";
export const ROLLS_HEAD = ["Match", "Map no.", "Map", "Team", "Player", "Agent", "Roll", "Nudge", "Strength"];

/** Rows for one finished match, or a single "not recorded" row when the replay doesn't match the saved strengths (the
 *  rosters or stats on the sheet changed since it was played), so nothing is ever estimated. */
export function rollRows(o: Official, saved: LiveMatch, league: League, secret: string): (string | number)[][] {
  // A national team's five can change after the match has locked: replay it with the five who played.
  if (league.nations && saved.nat) league = { ...league, nations: league.nations.map((n) => {
    const l = n.team.id === saved.t1.id ? saved.m[0]?.l1 : n.team.id === saved.t2.id ? saved.m[0]?.l2 : undefined;
    return l ? { ...n, five: l.map(([p]) => p) } : n;
  }) };
  let m;
  try { m = playMatch(o.t1.name, o.t2.name, league, makeRng(`${secret}|match|${o.id}`), o.bo); } catch { return [[o.id, "", "", "", "Not recorded: the match can't be replayed from the sheet any more"]]; }
  const r1 = (v: number) => Math.round(v * 10) / 10, same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => r1(v) === b[i]);
  const ok = m.maps.length === saved.m.length && m.maps.every((x, i) => x.map === saved.m[i]!.map && same(x.str1, saved.m[i]!.p1) && same(x.str2, saved.m[i]!.p2));
  if (!ok) return [[o.id, "", "", "", "Not recorded: the sheet changed since this match was played, so its rolls can't be recovered"]];
  const rows: (string | number)[][] = [];
  m.maps.forEach((x) => {
    ([[x.plan1, x.det1, x.str1, o.t1.id], [x.plan2, x.det2, x.str2, o.t2.id]] as const).forEach(([plan, det, str, team]) =>
      plan.picks.forEach((pk, i) => rows.push([o.id, x.n, x.map, team, pk.player, pk.agent, round(det![i]!.roll, 3), round(det![i]!.nudge, 2), round(str[i]!, 2)])));
  });
  return rows;
}
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

/** Adds the rolls of every finished match not on the Rolls tab yet. Returns how many matches were added. */
export async function recordRolls(sheet: SheetsApi, finished: [Official, LiveMatch][], league: League, secret: string): Promise<number> {
  if (!finished.length) return 0;
  if (!(await sheet.tabs()).includes(ROLLS_TAB)) { await sheet.addTab(ROLLS_TAB, true); await sheet.setValues(`'${ROLLS_TAB}'!A1`, [ROLLS_HEAD]); }
  const have = await sheet.getValues(`'${ROLLS_TAB}'!A1:A20000`), done = new Set(have.map((r) => r[0] ?? ""));
  const add = finished.filter(([o]) => !done.has(o.id));
  if (!add.length) return 0;
  const rows = add.flatMap(([o, m]) => rollRows(o, m, league, secret));
  await sheet.setValues(`'${ROLLS_TAB}'!A${Math.max(have.length, 1) + 1}`, rows);
  return add.length;
}
