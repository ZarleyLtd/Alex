// Checks double-elimination draws for early rematches on the losers side. Some can't be
// avoided (mostly in the losers final, LF: the winners-final loser may already have beaten
// the losers-side winner).
// For each field size it makes many draws (random places and byes), plays each one out with
// random winners, and counts losers-side matches (L*, LF) between two players who have
// already met. The grand final is left out: a rematch there is the point of it.
//
//   node scripts/check-double-elim.mjs [--trials 300] [--min 3] [--max 64]
//
// Needs Node 22.18 or later (it imports the engine's TypeScript directly).

import { generateDoubleElim } from "../supabase/functions/alex-api/engine.ts";

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : def;
};
const TRIALS = arg("trials", 300);
const MIN = arg("min", 3);
const MAX = arg("max", 64);

function playOut(fixtures) {
  const result = {}; // code -> { winner, loser }
  const met = new Set();
  const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const who = (side) => {
    if (side.playerId) return side.playerId;
    if (!side.slot || side.slot === "bye") return null;
    const r = result[side.slot.slice(3)];
    if (!r) return null;
    return side.slot.startsWith("wo:") ? r.winner : r.loser;
  };
  let rematches = 0;
  for (const f of [...fixtures].sort((x, y) => x.sortOrder - y.sortOrder)) {
    if (f.roundLabel === "GF-R") continue;
    const a = who(f.a);
    const b = who(f.b);
    if (!a || !b) {
      if (f.b.slot !== "bye") throw new Error(`${f.roundLabel} has an empty side`);
      continue;
    }
    if (/^(L\d+-|LF$)/.test(f.roundLabel) && !/^L(64|32|16)-/.test(f.roundLabel) && met.has(key(a, b))) rematches++;   // losers side only: L16-n etc. are the winners side
    met.add(key(a, b));
    const aWins = Math.random() < 0.5;
    result[f.roundLabel] = { winner: aWins ? a : b, loser: aWins ? b : a };
  }
  return rematches;
}

let worst = 0;
console.log("players  draws with a rematch  rematches per draw");
for (let n = MIN; n <= MAX; n++) {
  let withAny = 0;
  let total = 0;
  for (let t = 0; t < TRIALS; t++) {
    const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, seed: null }));
    const r = playOut(generateDoubleElim(players));
    if (r) withAny++;
    total += r;
  }
  const share = withAny / TRIALS;
  worst = Math.max(worst, share);
  console.log(`${String(n).padStart(7)}  ${(share * 100).toFixed(1).padStart(19)}%  ${(total / TRIALS).toFixed(2).padStart(18)}`);
}
console.log(`worst share of draws with a losers-side rematch: ${(worst * 100).toFixed(1)}%`);
