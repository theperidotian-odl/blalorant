// Plays one test match between two teams from the Command Center and prints it map by map.
// Run: npm run play -- "Ghana" "England" [test seed] [best of]. Needs GOOGLE_SERVICE_ACCOUNT_JSON and COMMAND_CENTER_SHEET_ID.
// The seed is a throwaway test seed, never the league's private one. Stats and strengths are not printed (the logs are public).
import { GoogleSheetsApi, parseServiceAccountKey, sheetIdFrom } from "./sheet/api.js";
import { loadLeague } from "./engine/data.js";
import { playMatch } from "./engine/match.js";
import { makeRng } from "./rng.js";

async function main(): Promise<void> {
  const [t1, t2, seed = `test|${Date.now()}`, bo = "3"] = process.argv.slice(2);
  if (!t1 || !t2) throw new Error('Name two teams: npm run play -- "Ghana" "England"');
  const league = await loadLeague(new GoogleSheetsApi(sheetIdFrom(process.env.COMMAND_CENTER_SHEET_ID ?? ""), parseServiceAccountKey(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "")));
  const m = playMatch(t1, t2, league, makeRng(seed), Number(bo));
  console.log(`${t1} vs ${t2} (test seed "${seed}", best of ${bo})`);
  console.log(`Veto: ${m.veto.map((v) => `${v.team ? (v.team === 1 ? t1 : t2) + " " + v.action : "decider"} ${v.map}`).join(", ")}`);
  for (const x of m.maps) {
    console.log(`Map ${x.n}: ${x.map}: ${x.winner === 1 ? t1 : t2} ${Math.max(...x.score)}-${Math.min(...x.score)}`);
    console.log(`   ${t1} (${x.plan1.comp}): ${x.plan1.picks.map((p) => `${p.player} ${p.agent}`).join(", ")}`);
    console.log(`   ${t2} (${x.plan2.comp}): ${x.plan2.picks.map((p) => `${p.player} ${p.agent}`).join(", ")}`);
  }
  console.log(`Result: ${m.winner === 1 ? t1 : t2} wins ${Math.max(...m.wins)}-${Math.min(...m.wins)}`);
}

main().catch((e: unknown) => { console.error(`::error::${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
