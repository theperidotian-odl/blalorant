// Player renames. Peridot renames pack players on the Pack Players tab, but finished matches keep the name the player
// had when the match was played. Each Pack Players row is identified by its pack and its place in that pack (the
// same key the Pack Log uses), so every name a row has had is kept in data/player-names.json, and the site shows old
// names in saved matches under the player's current name.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const NAMES_FILE = "data/player-names.json";
export type NameHistory = Record<string, string[]>;

/** [key, current name] for each Pack Players row that has a pack: key = "<pack>#<n-th row of that pack>". */
export function packRowKeys(packs: string[][]): [string, string][] {
  const head = (packs[0] ?? []).map((h) => h.trim().toLowerCase()), cP = head.indexOf("player"), cK = head.indexOf("pack");
  if (cP < 0 || cK < 0) return [];
  const seen = new Map<string, number>(), out: [string, string][] = [];
  for (const r of packs.slice(1)) {
    const n = (r[cP] ?? "").trim(), k = (r[cK] ?? "").trim(); if (!n || !k) continue;
    const i = seen.get(k) ?? 0; seen.set(k, i + 1); out.push([`${k}#${i}`, n]);
  }
  return out;
}

export function readNames(file = NAMES_FILE): NameHistory {
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as NameHistory) : {};
}

/** Adds each row's current name to its history; returns true if anything changed (the job then writes the file). */
export function trackNames(h: NameHistory, packs: string[][]): boolean {
  let changed = false;
  for (const [k, n] of packRowKeys(packs)) {
    const l = (h[k] ??= []);
    if (l[l.length - 1] !== n) { l.push(n); changed = true; }
  }
  return changed;
}
export function writeNames(h: NameHistory, file = NAMES_FILE): void { writeFileSync(file, JSON.stringify(h, null, 1) + "\n"); }

/** old name -> current name, for every earlier name of a row that no current player uses. */
export function renameMap(h: NameHistory, packs: string[][]): Map<string, string> {
  const cur = packRowKeys(packs), now = new Set(cur.map(([, n]) => n)), out = new Map<string, string>();
  for (const [k, n] of cur) for (const old of h[k] ?? []) if (old !== n && !now.has(old)) out.set(old, n);
  return out;
}
