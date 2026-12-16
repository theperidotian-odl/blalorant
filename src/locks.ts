// Locked matches (Peridot 12/16): a match is played once, a few minutes before it starts, and that copy is kept, so edits
// to the Command Center during a match (players, items, comps, teams) can never change a match people are watching. Edits
// only reach matches that start later.
//
// The repository is public, so each locked copy is encrypted (AES-256-GCM, key from the service account secret): nobody can
// read a result from it early. One file per official match (data/locked/<id>.dat) and per exhibition hour
// (data/locked/EXH-<hour>.dat). The IV comes from the content, so two runs that lock the same thing write the same bytes.
import { createCipheriv, createDecipheriv, createHash, createHmac } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LiveMatch } from "./live.js";

export const LOCK_DIR = "data/locked";
/** Lock this long before the start, so the build that first shows a match already uses the locked copy (the job runs
 * every 5 minutes, before each build). */
export const LOCK_AHEAD = 6 * 60_000;
const KEEP_EXH = 48 * 3600_000;

function key(secret: string): Buffer { return createHash("sha256").update(`${secret}|locked-matches`).digest(); }
const safe = (k: string) => k.replace(/[^A-Za-z0-9_-]/g, "_");

export function seal(secret: string, data: unknown): string {
  const k = key(secret), plain = Buffer.from(JSON.stringify(data));
  const iv = createHmac("sha256", k).update(plain).digest().subarray(0, 12);
  const c = createCipheriv("aes-256-gcm", k, iv), body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64") + "\n";
}
export function unseal<T>(secret: string, text: string): T {
  const b = Buffer.from(text.trim(), "base64"), d = createDecipheriv("aes-256-gcm", key(secret), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as T;
}

export interface Locks { official: Map<string, LiveMatch>; hours: Map<string, LiveMatch[]> }

/** Every locked match that can be read with this secret (a file that can't is ignored). */
export function readLocks(secret: string, dir = LOCK_DIR): Locks {
  const out: Locks = { official: new Map(), hours: new Map() };
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".dat"))) {
    try {
      const v = unseal<{ hour?: string; ms?: LiveMatch[]; m?: LiveMatch }>(secret, readFileSync(join(dir, f), "utf8"));
      if (v.hour && v.ms) out.hours.set(v.hour, v.ms);
      else if (v.m) out.official.set(v.m.k, v.m);
    } catch { /* another secret, or a damaged file: play the match instead */ }
  }
  return out;
}

export function lockOfficial(secret: string, m: LiveMatch, dir = LOCK_DIR): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${safe(m.k)}.dat`), seal(secret, { m }));
}
export function lockHour(secret: string, hour: string, ms: LiveMatch[], dir = LOCK_DIR): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `EXH-${safe(hour)}.dat`), seal(secret, { hour, ms }));
}

/** Drop locks no longer needed: official matches that are frozen in data/results, and exhibition hours over 2 days old. */
export function pruneLocks(locks: Locks, frozen: Set<string>, now: number, dir = LOCK_DIR): number {
  let n = 0;
  for (const k of locks.official.keys()) if (frozen.has(k)) { rmSync(join(dir, `${safe(k)}.dat`), { force: true }); locks.official.delete(k); n++; }
  for (const h of locks.hours.keys()) if (Date.parse(`${h}:00:00Z`) < now - KEEP_EXH) { rmSync(join(dir, `EXH-${safe(h)}.dat`), { force: true }); locks.hours.delete(h); n++; }
  return n;
}

let cache: { secret: string; locks: Locks } | null = null;
/** The locks for this secret, read once per run (the job adds to the same maps as it locks). */
export function locksFor(secret: string): Locks {
  if (!cache || cache.secret !== secret) cache = { secret, locks: readLocks(secret) };
  return cache.locks;
}
