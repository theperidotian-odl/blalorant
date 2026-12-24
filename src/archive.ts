// The Archive page (Peridot 12/24): one file per finished event in data/archive, written once when the event is over: its
// results, seeding, placings, MVPs, most played maps and comps, and every team's roster at the start of the event. Nothing
// here changes with later rosters or ratings; only a renamed player shows under their current name, as on the other pages.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const ARCHIVE_DIR = "data/archive";
export interface ArchiveTeam { id: string; n: string; mgr: string; seed: number; /** Shared places are a range, e.g. [5, 8]. */ place: [number, number]; players: string[];
  /** The seeding matches: won and lost. */ series: [number, number]; maps: [number, number]; rounds: [number, number] }
export interface ArchiveComp { agents: string[]; used: number; won: number }
export interface ArchiveMatch { k: string; s: number; stage: string; bo: number; t1: string; t2: string; wins: [number, number]; maps: [string, number, number][]; mvp: string; r: number }
export interface ArchiveEvent { id: string; name: string; icon: string; format: string; prizes: [string, string][];
  /** The most played comp of the event (several when level), then each map's. */
  comps: ArchiveComp[]; teams: ArchiveTeam[]; maps: { map: string; n: number; comps: ArchiveComp[] }[]; matches: ArchiveMatch[] }

/** Every archived event, newest first. `names`: old player name -> current name. */
export function readArchive(names: Map<string, string> = new Map(), dir = ARCHIVE_DIR): ArchiveEvent[] {
  if (!existsSync(dir)) return [];
  const now = (n: string) => names.get(n) ?? n;
  return readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as ArchiveEvent)
    .map((e) => ({ ...e, teams: e.teams.map((t) => ({ ...t, players: t.players.map(now) })), matches: e.matches.map((m) => ({ ...m, mvp: now(m.mvp) })) }))
    .sort((a, b) => b.matches[0]!.s - a.matches[0]!.s);
}
