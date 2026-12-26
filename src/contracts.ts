// Player contracts (Peridot 12/26), as the site shows them. The Command Center script (apps-script/Contracts.gs) signs,
// extends and ends them; this only reads the three columns at the end of Pack Players: Contract ("1 year", "1+1", "2+1"),
// Contract from (its first season) and Extension. Off, and nothing shows, while Settings "Contract season" is blank.
// A manager's Extend or Let go choice stays private until the season is closed; only "Extended" is public.
const TYPES: Record<string, { years: number; option: boolean }> = {
  "1 year": { years: 1, option: false }, "1+1": { years: 1, option: true }, "2+1": { years: 2, option: true },
};

/** k: the length; to: the last season it covers; opt: the season the team can still add; ext: 1 once extended. */
export interface PublicContract { k: string; to: number; opt?: number; ext?: 1 }

export const contractsOn = (settings: Record<string, string>) => Math.floor(Number(settings["contract season"])) > 0;

/** Each player on a team who has a contract. Free agents never have one. */
export function readContracts(packs: string[][], settings: Record<string, string>): Map<string, PublicContract> {
  const out = new Map<string, PublicContract>(), h = (packs[0] ?? []).map((x) => x.trim().toLowerCase());
  const cP = h.indexOf("player"), cT = h.indexOf("team"), cC = h.indexOf("contract"), cF = h.indexOf("contract from"), cE = h.indexOf("extension");
  if (!contractsOn(settings) || cP < 0 || cT < 0 || cC < 0 || cF < 0) return out;
  for (const r of packs.slice(1)) {
    const name = (r[cP] ?? "").trim(), team = (r[cT] ?? "").trim(), k = (r[cC] ?? "").trim(), t = TYPES[k], from = Math.floor(Number(r[cF]));
    if (!name || !team || /^free\s*agents?$/i.test(team) || !t || !(from > 0)) continue;
    const ext = cE >= 0 && (r[cE] ?? "").trim() === "Extended", to = from + t.years - 1 + (ext ? 1 : 0);
    out.set(name, { k, to, ...(ext ? { ext: 1 as const } : t.option ? { opt: to + 1 } : {}) });
  }
  return out;
}
