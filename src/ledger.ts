// Commissioner only (Peridot 12/27): a hidden Command Center tab ("Ledger") with every player's R in every official
// match from the first Olympics match on, one row per player per match: the average over the maps they played, then R on
// each map. Exhibitions are left out. Written by the job, read only on the sheet; nothing here goes to the site,
// Discord or the repo's data files.
import type { Official } from "./league.js";
import type { LiveMatch } from "./live.js";
import { rRatings } from "./ratings.js";
import type { SheetsApi } from "./sheet/api.js";

export const LEDGER_TAB = "Ledger";
export const LEDGER_HEAD = ["Date (ET)", "Match", "Competition", "Stage", "Team", "Opponent", "Result", "Player", "Maps", "Agents", "Avg R", "Map 1", "Map 2", "Map 3", "Map 4", "Map 5"];
/** The log starts with the first match of this competition on the Schedule tab. */
const FROM = /olympic/i;

/** The matches the log covers: everything starting at or after the first Olympics match. */
export function ledgerMatches<T>(fin: [Official, T][]): [Official, T][] {
  const first = Math.min(...fin.filter(([o]) => FROM.test(o.comp)).map(([o]) => o.start));
  return Number.isFinite(first) ? fin.filter(([o]) => o.start >= first).sort((a, b) => a[0].start - b[0].start) : [];
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** One row per player who played in the match, in line-up order, team 1 first. */
export function ledgerRows(o: Official, m: LiveMatch): (string | number)[][] {
  const per = new Map<string, { team: 1 | 2; agents: string[]; maps: string[]; r: number[] }>();
  for (const x of m.m) {
    const [ra, rb] = rRatings(x);
    ([[x.l1, ra, 1], [x.l2, rb, 2]] as const).forEach(([l, rs, team]) => l.forEach(([p, a], i) => {
      const v = rs[i]; if (typeof v !== "number" || !Number.isFinite(v)) return;
      const e = per.get(`${team}|${p}`) ?? { team, agents: [], maps: [], r: [] };
      if (!e.agents.includes(a)) e.agents.push(a);
      e.maps.push(`${x.map} ${r2(v).toFixed(2)}`); e.r.push(v);
      per.set(`${team}|${p}`, e);
    }));
  }
  const side = (t: 1 | 2) => {
    const won = m.wins[t - 1], lost = m.wins[2 - t];
    return { team: t === 1 ? m.t1.n : m.t2.n, opp: t === 1 ? m.t2.n : m.t1.n, res: `${m.w === t ? "W" : "L"} ${won}–${lost}` };
  };
  return [...per].sort(([, a], [, b]) => a.team - b.team).map(([k, e]) => {
    const s = side(e.team), avg = e.r.reduce((a, b) => a + b, 0) / e.r.length;
    return [day(o.start), o.id, o.comp, o.stage, s.team, s.opp, s.res, k.slice(2), e.r.length, e.agents.join(", "), r2(avg), ...e.maps];
  });
}

/** Adds every covered finished match not on the Ledger tab yet. Returns how many matches were added. */
export async function recordLedger(sheet: SheetsApi, finished: [Official, LiveMatch][]): Promise<number> {
  const covered = ledgerMatches(finished);
  if (!covered.length) return 0;
  if (!(await sheet.tabs()).includes(LEDGER_TAB)) { await sheet.addTab(LEDGER_TAB, true, 20000, LEDGER_HEAD.length); await sheet.setValues(`'${LEDGER_TAB}'!A1`, [LEDGER_HEAD]); }
  const have = await sheet.getValues(`'${LEDGER_TAB}'!B1:B20000`), done = new Set(have.map((r) => r[0] ?? ""));
  const add = covered.filter(([o]) => !done.has(o.id));
  if (!add.length) return 0;
  await sheet.setValues(`'${LEDGER_TAB}'!A${Math.max(have.length, 1) + 1}`, add.flatMap(([o, m]) => ledgerRows(o, m)));
  return add.length;
}
