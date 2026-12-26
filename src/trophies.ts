// Trophies (Peridot 12/26): one for each event a team won, worked out from the Archive (data/archive), so nothing is
// typed by hand. Only event wins count (no runner-up or semifinal). The players on the winning roster at the start of
// the event get the trophy too, and keep it if they move. National teams get them the same way once they win an event.
import type { ArchiveEvent } from "./archive.js";

export interface Trophy {
  /** Event id, name and icon, as on the Archive page. */ e: string; n: string; i: string;
  /** Start of the final match (ms). */ d: number;
  /** The team that won (for a player's trophy), the runner-up's name and the final's score in maps. */ t: string; vs: string; sc: string; fin: string;
}
export interface TrophyFile { teams: Record<string, Trophy[]>; players: Record<string, Trophy[]> }

export function trophies(events: ArchiveEvent[]): TrophyFile {
  const out: TrophyFile = { teams: {}, players: {} };
  for (const e of [...events].sort((a, b) => last(a) - last(b))) {
    const champ = e.teams.find((t) => t.place[0] === 1 && t.place[1] === 1);
    if (!champ) continue;
    const fin = e.matches.reduce((a, m) => (m.s > a.s ? m : a), e.matches[0]!);
    const theyWon = fin.t1 === champ.id ? fin.wins[0] : fin.wins[1], lost = fin.t1 === champ.id ? fin.wins[1] : fin.wins[0];
    const other = e.teams.find((t) => t.id === (fin.t1 === champ.id ? fin.t2 : fin.t1));
    const tr: Trophy = { e: e.id, n: e.name, i: e.icon, d: fin.s, t: champ.id, vs: other?.n ?? "", sc: `${theyWon}–${lost}`, fin: fin.stage };
    (out.teams[champ.id] ??= []).push(tr);
    for (const p of champ.players) (out.players[p] ??= []).push(tr);
  }
  return out;
}
const last = (e: ArchiveEvent) => Math.max(...e.matches.map((m) => m.s));
