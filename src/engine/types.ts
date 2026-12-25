// The data the match engine needs, as read from the Command Center.
import type { ItemBook } from "../items.js";
import type { Nation } from "../nationals.js";

/** Every agent, in the order the Players tab lists them. A player without a column (or a blank cell) has 0 on that agent. */
export const AGENTS = [
  "Jett", "Raze", "Waylay", "Neon", "Hush", "Reyna", "Phoenix", "Iso", "Yoru", "Sova", "Fade", "Breach", "Kayo", "Tejo",
  "Skye", "Gekko", "Brimstone", "Astra", "Mikz", "Omen", "Clove", "Harbor", "Viper", "Cypher", "Killjoy", "Deadlock", "Sage",
  "Vyse", "Chamber", "Veto",
] as const;

/** Players tab. `stats`: the Current Stat on each agent (already capped at the player's level). */
export interface Player {
  name: string; team: string; nation: string; level: number;
  /** The player's form range: each map the player plays, their stats are multiplied by a roll between these two. */
  valley: number; peak: number;
  stats: Record<string, number>;
  /** The equipped item's name (Pack Players tab). Its bonus is already in `stats` while items are on. */
  item?: string;
}

/** Comps tab: one of a map's comps (five agents). */
export interface Comp { map: string; name: string; agents: string[] }

export interface League {
  players: Player[];
  comps: Comp[];
  /** The map pool, in the Comps tab's order. */
  maps: string[];
  /** Items and team traits; missing while they are switched off. */
  book?: ItemBook;
  /** National teams; missing while they are switched off. */
  nations?: Nation[];
}

/** Clock settings (Settings tab). */
export interface Clock { roundSec: number; breakSec: number; vetoSec: number }
export const DEFAULT_CLOCK: Clock = { roundSec: 30, breakSec: 60, vetoSec: 60 };
