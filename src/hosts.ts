// Tournament host cities (Peridot, 12/25-12/26). Each venue is rolled in two steps:
//   1. a region, each allowed region equally likely (1 in 6 when all six are open);
//   2. a city in that region, weighted by its tier on Peridot's alpha/beta/gamma list: Gamma− counts 1 and every step up
//      (plus and minus included) multiplies by 1.3, so Alpha++ counts 1.3^9 ≈ 10.6.
// Rules: no city hosts twice in a season; no region gets more than one Masters or Champions event in a season; Masters
// and Champions get a group stage venue and a playoffs venue in the same region (two different cities); a city that
// hosted last season counts half, two seasons ago three quarters.
// The pool is data/hosts/cities.txt and every rolled venue is kept in data/hosts/history.json.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Rng } from "./rng.js";

export const CITIES_FILE = "data/hosts/cities.txt";
export const HISTORY_FILE = "data/hosts/history.json";

export const TIERS = ["Gamma−", "Gamma", "Gamma+", "Beta−", "Beta", "Beta+", "Alpha−", "Alpha", "Alpha+", "Alpha++"] as const;
export type Tier = (typeof TIERS)[number];
export const TIER_STEP = 1.3;
export const tierWeight = (t: Tier): number => TIER_STEP ** TIERS.indexOf(t);

export const REGIONS = { NA: "North America", LATBR: "LATBR", AME: "AME", EU: "Europe", PAC: "Pacific", CN: "China" } as const;
export type Region = keyof typeof REGIONS;

/** How much a city counts after hosting n seasons ago (anything older counts in full). */
export const RECENT: Record<number, number> = { 1: 0.5, 2: 0.75 };

export const EVENTS = { lockin: "Lock-in", masters: "Masters", champions: "Champions", playoffs: "Playoffs" } as const;
export type EventKind = keyof typeof EVENTS;
/** Events limited to one per region per season, with a group stage venue and a playoffs venue. */
export const INTERNATIONAL: EventKind[] = ["masters", "champions"];

export interface City { name: string; country: string; flag: string; tier: Tier; region: Region }
export interface Venue { stage: "Venue" | "Group stage" | "Playoffs"; city: string; country: string; flag: string; region: Region }
export interface HostedEvent { id: string; season: number; kind: EventKind; name: string; region: Region; venues: Venue[]; rolledAt: string }
export interface HostHistory { events: HostedEvent[] }

export function parseCities(text: string): City[] {
  const out: City[] = []; let tier: Tier | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("## ")) {
      const t = line.slice(3).trim() as Tier;
      if (!TIERS.includes(t)) throw new Error(`Unknown tier "${t}" in ${CITIES_FILE}`);
      tier = t; continue;
    }
    if (!line || line.startsWith("#")) continue;
    const parts = line.split("|").map((x) => x.trim());
    if (parts.length !== 4 || !tier) throw new Error(`Bad line in ${CITIES_FILE}: ${line}`);
    const [region, country, flag, names] = parts as [string, string, string, string];
    if (!(region in REGIONS)) throw new Error(`Unknown region "${region}" in ${CITIES_FILE}`);
    for (const name of names.split(",").map((x) => x.trim()).filter(Boolean)) out.push({ name, country, flag, tier, region: region as Region });
  }
  const seen = new Set<string>();
  for (const c of out) { if (seen.has(c.name)) throw new Error(`${c.name} is listed twice in ${CITIES_FILE}`); seen.add(c.name); }
  return out;
}

export const loadCities = (file = CITIES_FILE): City[] => parseCities(readFileSync(file, "utf8"));
export function loadHistory(file = HISTORY_FILE): HostHistory {
  if (!existsSync(file)) return { events: [] };
  return { events: (JSON.parse(readFileSync(file, "utf8")) as Partial<HostHistory>).events ?? [] };
}
export function saveHistory(h: HostHistory, file = HISTORY_FILE): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(h, null, 1) + "\n");
  renameSync(`${file}.tmp`, file);
}

/** A city's weight for a draw in `season`, or 0 if it already hosts this season. */
export function cityWeight(c: City, season: number, history: HostHistory): number {
  let w = tierWeight(c.tier);
  for (const e of history.events) {
    if (!e.venues.some((v) => v.city === c.name)) continue;
    if (e.season === season) return 0;
    const ago = season - e.season;
    if (ago > 0 && RECENT[ago] !== undefined) w = Math.min(w, tierWeight(c.tier) * RECENT[ago]);
  }
  return w;
}

/** Regions an event of this kind may go to this season (each equally likely). */
export function openRegions(kind: EventKind, season: number, history: HostHistory, cities: City[]): Region[] {
  const venues = INTERNATIONAL.includes(kind) ? 2 : 1;
  const used = new Set(history.events.filter((e) => e.season === season && INTERNATIONAL.includes(e.kind)).map((e) => e.region));
  return (Object.keys(REGIONS) as Region[]).filter((r) => {
    if (INTERNATIONAL.includes(kind) && used.has(r)) return false;
    return cities.filter((c) => c.region === r && cityWeight(c, season, history) > 0).length >= venues;
  });
}

function pick<T>(rng: Rng, items: T[], weight: (x: T) => number): T {
  const total = items.reduce((s, x) => s + weight(x), 0);
  let r = rng() * total;
  for (const x of items) { r -= weight(x); if (r < 0) return x; }
  return items[items.length - 1]!;
}

/** Rolls the venue(s) for one event. Does not change `history`. */
export function rollEvent(rng: Rng, kind: EventKind, season: number, name: string, history: HostHistory, cities: City[], now = new Date()): HostedEvent {
  const regions = openRegions(kind, season, history, cities);
  if (!regions.length) throw new Error(`No region can host ${name} in season ${season}.`);
  const region = regions[Math.floor(rng() * regions.length)]!;
  const stages: Venue["stage"][] = INTERNATIONAL.includes(kind) ? ["Group stage", "Playoffs"] : ["Venue"];
  const taken = new Set<string>(); const venues: Venue[] = [];
  for (const stage of stages) {
    const pool = cities.filter((c) => c.region === region && !taken.has(c.name) && cityWeight(c, season, history) > 0);
    const c = pick(rng, pool, (x) => cityWeight(x, season, history));
    taken.add(c.name);
    venues.push({ stage, city: c.name, country: c.country, flag: c.flag, region });
  }
  const id = `host-s${season}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  return { id, season, kind, name, region, venues, rolledAt: now.toISOString() };
}

/** The Discord text for a rolled event. */
export function hostPost(e: HostedEvent): string {
  const lines = [`📍 **Season ${e.season} ${e.name}**: ${REGIONS[e.region]}`];
  for (const v of e.venues) lines.push(`${v.stage === "Venue" ? "Host city" : v.stage}: ${v.flag} ${v.city}, ${v.country}`);
  return lines.join("\n");
}

/** Each city's chance for the next venue of this kind (region 1 in N, then tier weight), for checking the odds. */
export function odds(kind: EventKind, season: number, history: HostHistory, cities: City[]): { city: City; inRegion: number; overall: number }[] {
  const regions = openRegions(kind, season, history, cities);
  const out: { city: City; inRegion: number; overall: number }[] = [];
  for (const r of regions) {
    const pool = cities.filter((c) => c.region === r && cityWeight(c, season, history) > 0);
    const total = pool.reduce((s, c) => s + cityWeight(c, season, history), 0);
    for (const c of pool) { const p = cityWeight(c, season, history) / total; out.push({ city: c, inRegion: p, overall: p / regions.length }); }
  }
  return out.sort((a, b) => b.overall - a.overall);
}
