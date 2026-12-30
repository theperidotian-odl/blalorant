// data/metas.json: [name, start ms] of every meta after Meta #01, written by the meta shuffle (src/shuffle.ts).
import { existsSync, readFileSync } from "node:fs";

export const METAS_FILE = "data/metas.json";

export function readMetas(file = METAS_FILE): [string, number][] {
  if (!existsSync(file)) return [];
  try { return JSON.parse(readFileSync(file, "utf8")) as [string, number][]; } catch { return []; }
}
