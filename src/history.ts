// Match history (Peridot 12/19): every finished exhibition is kept forever in data/history-exh/<UTC day>.json (public
// copy: proficiency stripped), added by the match job as each one finishes. Official matches are already kept in
// data/results. The build writes site/data/history.json (one short line per match, official and exhibition) for the
// Schedule page's "Match history" view, and the day files to site/data/exh/ for the Recap pop-ups.
// Exhibitions from before the Saturnalia Main Event leave the site once seeding is over (saturnalia.ts hidesExhibition).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hideStats, type LiveMatch } from "./live.js";

export const HISTORY_DIR = "data/history-exh";
/** Exhibitions kept from the hour exhibitions came back on (12/17 8 AM ET); earlier locked hours were never really shown. */
export const HISTORY_FROM = Date.UTC(2026, 11, 17, 13);

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function readDay(dir: string, d: string): LiveMatch[] {
  const f = join(dir, `${d}.json`);
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as { matches: LiveMatch[] }).matches : [];
}

/** Adds every finished exhibition not yet kept. Returns how many were added. */
export function keepExhibitions(matches: LiveMatch[], now: number, dir = HISTORY_DIR): number {
  const done = matches.filter((m) => m.label === "Exhibition" && m.e <= now && m.s >= HISTORY_FROM);
  const byDay = new Map<string, LiveMatch[]>();
  for (const m of done) byDay.set(dayOf(m.s), [...(byDay.get(dayOf(m.s)) ?? []), m]);
  let added = 0;
  for (const [d, ms] of byDay) {
    const have = readDay(dir, d), keys = new Set(have.map((m) => m.k));
    const fresh = ms.filter((m) => !keys.has(m.k));
    if (!fresh.length) continue;
    mkdirSync(dir, { recursive: true });
    const all = [...have, ...fresh.map(hideStats)].sort((a, b) => a.s - b.s || a.k.localeCompare(b.k));
    writeFileSync(join(dir, `${d}.json`), JSON.stringify({ matches: all }) + "\n");
    added += fresh.length;
  }
  return added;
}

export function keptExhibitions(dir = HISTORY_DIR): LiveMatch[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().flatMap((f) => readDay(dir, f.slice(0, 10)));
}

/** One short entry per finished match: key, start, label, team ids, series score, winner, maps [map, score1, score2]. */
export function historyFile(official: LiveMatch[], exh: LiveMatch[]) {
  const line = (m: LiveMatch) => ({
    k: m.k, s: m.s, x: m.label === "Exhibition" ? 1 : 0, comp: m.comp || "", stage: m.stage || "",
    t1: m.t1.id, t2: m.t2.id, wins: m.wins, w: m.w, m: m.m.map((x) => [x.map, x.sc[0], x.sc[1]]),
  });
  return { matches: [...official, ...exh].sort((a, b) => b.s - a.s).map(line) };
}

/** Writes the exhibitions Match history shows into the site, one file per UTC day (data/exh/<day>.json), for Recaps. */
export function publishKept(out: string, shown: LiveMatch[]): void {
  const byDay = new Map<string, LiveMatch[]>();
  for (const m of shown) byDay.set(dayOf(m.s), [...(byDay.get(dayOf(m.s)) ?? []), m]);
  mkdirSync(join(out, "data/exh"), { recursive: true });
  for (const [d, matches] of byDay) writeFileSync(join(out, "data/exh", `${d}.json`), JSON.stringify({ matches }) + "\n");
}
