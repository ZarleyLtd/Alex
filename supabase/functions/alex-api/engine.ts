// Fixture generation: league round-robin, knockout and double-eliminator.
// Pure functions (no database). Ported from ierne-snooker, with one change:
// bracket placeholders are "slots" on the fixture side ('wo:QF1', 'lo:W2-1',
// 'bye'), not fake player rows.
//
// Round codes
//   Knockout:  L32-n, L16-n, QF1-4, SF1-2, F
//   Double-eliminator: winners side as a knockout (L64-n, L32-n, L16-n, QF1-4, SF1-2), then WF;
//     losers side L{r}-{m}, LF; GF, GF-R (feedback-2026-12-19 item 6; earlier draws used W{r}-{m})
//   Custom playoff (any bracket comp): CP-n with an optional round name
//   League: week numbers '1', '2', ...
// Byes: shuffle, pad to the next power of two, and put byes on the highest
// seed slots via standard bracket seed order, so byes split top and bottom and
// nobody gets byes in consecutive rounds. A bye fixture (player vs 'bye') is
// left unscored; the player is advanced straight into the next round.
// Double-eliminator losers side: droppers are crossed over to another part of the
// draw and pairings are chosen to keep winners-side opponents apart (DrawHistory);
// scripts/check-double-elim.mjs counts the rematches that are left.

export type Side = { playerId: string | null; slot: string | null };

export type GeneratedFixture = {
  groupId: string | null;
  stage: "group" | "knockout";
  roundLabel: string;
  roundName: string | null;
  a: Side;
  b: Side;
  sortOrder: number;
};

export const KO_GROUP = "ko";
export const BYE_SLOT = "bye";

export const real = (playerId: string): Side => ({ playerId, slot: null });
export const feed = (slot: string): Side => ({ playerId: null, slot });
const BYE: Side = { playerId: null, slot: BYE_SLOT };

export const winnerOf = (code: string) => `wo:${code}`;
export const loserOf = (code: string) => `lo:${code}`;

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return Math.max(2, p);
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

/** Single-elimination seed order for a power-of-two bracket. 8 → [1,8,4,5,2,7,3,6]. */
export function bracketSeedOrder(n: number): number[] {
  if (n < 2 || (n & (n - 1)) !== 0) throw new Error("bracketSeedOrder needs a power of 2");
  let seeds = [1, 2];
  while (seeds.length < n) {
    const sum = seeds.length * 2 + 1;
    const next: number[] = [];
    for (const s of seeds) next.push(s, sum - s);
    seeds = next;
  }
  return seeds;
}

/**
 * Bracket slots: seeded players first (by seed), the rest shuffled after them,
 * padded to a power of two with byes on the highest seed numbers.
 */
export function placeWithBalancedByes(players: { id: string; seed: number | null }[]): (string | null)[] {
  const seeded = players.filter((p) => p.seed != null).sort((a, b) => a.seed! - b.seed!).map((p) => p.id);
  const rest = shuffle(players.filter((p) => p.seed == null).map((p) => p.id));
  const ordered = [...seeded, ...rest];
  const n = nextPow2(Math.max(2, ordered.length));
  return bracketSeedOrder(n).map((seed) => (seed <= ordered.length ? ordered[seed - 1]! : null));
}

function koStagePlan(n: number): { matchCount: number; code: (m: number) => string }[] {
  const plan: { matchCount: number; code: (m: number) => string }[] = [];
  if (n >= 32) plan.push({ matchCount: 16, code: (m) => `L32-${m}` });
  if (n >= 16) plan.push({ matchCount: 8, code: (m) => `L16-${m}` });
  if (n >= 8) plan.push({ matchCount: 4, code: (m) => `QF${m}` });
  if (n >= 4) plan.push({ matchCount: 2, code: (m) => `SF${m}` });
  plan.push({ matchCount: 1, code: () => "F" });
  while (plan.length > 1 && plan[0]!.matchCount > n / 2) plan.shift();
  return plan;
}

function ko(code: string, a: Side, b: Side, sortOrder: number): GeneratedFixture {
  return { groupId: KO_GROUP, stage: "knockout", roundLabel: code, roundName: null, a, b, sortOrder };
}

export function generateKnockout(players: { id: string; seed: number | null }[]): GeneratedFixture[] {
  if (players.length < 2) throw new Error("Need at least 2 players to make a knockout draw");
  if (players.length > 64) throw new Error("A knockout draw can have at most 64 players");
  const slots = placeWithBalancedByes(players);
  const plan = koStagePlan(slots.length);
  if (slots.length > 32) {
    // 33–64 players: a preliminary round of 32 matches feeding the L32 round.
    plan.unshift({ matchCount: 32, code: (m) => `L64-${m}` });
  }
  const out: GeneratedFixture[] = [];
  let sortOrder = 1;
  let current: (Side | null)[] = slots.map((id) => (id ? real(id) : null));
  for (const stage of plan) {
    const next: (Side | null)[] = [];
    for (let m = 0; m < stage.matchCount; m++) {
      const a = current[m * 2] ?? null;
      const b = current[m * 2 + 1] ?? null;
      const code = stage.code(m + 1);
      if (a && b) {
        out.push(ko(code, a, b, sortOrder++));
        next.push(feed(winnerOf(code)));
      } else if (a || b) {
        const through = (a || b)!;
        out.push(ko(code, through, BYE, sortOrder++));
        next.push(through);
      } else {
        next.push(null);
      }
    }
    current = next;
  }
  return out;
}

/**
 * Keeps earlier opponents apart on the losers side of a double elimination. Two players on the
 * losers side can only have met on the winners side, and only if one of them dropped from a
 * winners match inside the part of the draw the other later dropped from. Each losers-side entry
 * is tracked as the winners matches its player could have dropped from, with their chances.
 * cost(a, b) is then the chance (with even odds in every match) that a and b would be a rematch.
 */
class DrawHistory {
  private wb = new Map<string, { r: number; m: number }>();
  private drops = new Map<string, Map<string, number>>();
  private memo = new Map<string, number>();

  addWinnersMatch(code: string, r: number, m: number) {
    this.wb.set(code, { r, m });
  }

  /** Winners matches the side's player could have dropped from, with their chances. */
  private of(side: Side): Map<string, number> {
    const slot = side.slot || "";
    const code = slot.slice(3);
    if (slot.startsWith("lo:") && this.wb.has(code)) return new Map([[code, 1]]);
    if (slot.startsWith("wo:")) return this.drops.get(code) || new Map();
    return new Map();
  }

  record(code: string, a: Side, b: Side) {
    const merged = new Map<string, number>();
    for (const [d, w] of this.of(a)) merged.set(d, (merged.get(d) || 0) + w / 2);
    for (const [d, w] of this.of(b)) merged.set(d, (merged.get(d) || 0) + w / 2);
    this.drops.set(code, merged);
  }

  /** Chance that the players who dropped from winners matches d and e have met already. */
  private risk(d: string, e: string): number {
    let x = this.wb.get(d)!;
    let y = this.wb.get(e)!;
    if (x.r === y.r) return 0;
    if (x.r > y.r) [x, y] = [y, x];
    // e's loser beat d's loser only if d lies inside e's part of the draw, and then only if
    // d's winner won every round after d and lost at e: one chance in two per round.
    const steps = y.r - x.r;
    if (Math.ceil(x.m / 2 ** steps) !== y.m) return 0;
    return 0.5 ** steps;
  }

  cost(a: Side, b: Side): number {
    const key = `${a.slot}|${b.slot}`;
    const known = this.memo.get(key);
    if (known !== undefined) return known;
    let c = 0;
    for (const [d, wd] of this.of(a)) for (const [e, we] of this.of(b)) c += wd * we * this.risk(d, e);
    this.memo.set(key, c);
    return c;
  }
}

/**
 * Improve an order by swapping two entries while `score` (lower is better) drops.
 * `movable` limits the swaps to the first entries (an odd one out at the end keeps its place).
 */
function improveOrder<T>(start: T[], score: (order: T[]) => number, movable = start.length): T[] {
  let best = start.slice();
  let bestScore = score(best);
  let better = bestScore > 1e-9;
  while (better) {
    better = false;
    for (let i = 0; i < movable && bestScore > 1e-9; i++) {
      for (let j = i + 1; j < movable; j++) {
        const trial = best.slice();
        [trial[i], trial[j]] = [trial[j]!, trial[i]!];
        const s = score(trial);
        if (s < bestScore - 1e-9) {
          best = trial;
          bestScore = s;
          better = true;
        }
      }
    }
  }
  return best;
}

export function generateDoubleElim(players: { id: string; seed: number | null }[]): GeneratedFixture[] {
  if (players.length < 2) throw new Error("Need at least 2 players to make a double-elimination draw");
  if (players.length > 64) throw new Error("A double-elimination draw can have at most 64 players");
  const slots = placeWithBalancedByes(players);
  const roundsWb = Math.log2(slots.length);
  const out: GeneratedFixture[] = [];
  let sortOrder = 1;
  const history = new DrawHistory();

  // Winners bracket, named like a knockout by its number of matches: L16-*, QF*, SF*, ... WF
  type WbMatch = { code: string; played: boolean };
  const wbByRound: WbMatch[][] = [];
  let current: (Side | null)[] = slots.map((id) => (id ? real(id) : null));
  for (let r = 1; r <= roundsWb; r++) {
    const isFinal = r === roundsWb;
    const roundMatches: WbMatch[] = [];
    const next: (Side | null)[] = [];
    for (let m = 0; m < current.length / 2; m++) {
      const a = current[m * 2] ?? null;
      const b = current[m * 2 + 1] ?? null;
      const code = isFinal ? "WF" : winnersCode(current.length / 2, m + 1);
      if (a && b) {
        out.push(ko(code, a, b, sortOrder++));
        history.addWinnersMatch(code, r, m + 1);
        roundMatches.push({ code, played: true });
        next.push(feed(winnerOf(code)));
      } else if (a || b) {
        const through = (a || b)!;
        out.push(ko(code, through, BYE, sortOrder++));
        roundMatches.push({ code, played: false }); // a bye drops nobody to the losers bracket
        next.push(through);
      } else {
        roundMatches.push({ code, played: false });
        next.push(null);
      }
    }
    wbByRound.push(roundMatches);
    current = next;
  }

  // Two players: the grand final is winner vs loser of WF.
  if (roundsWb === 1) {
    out.push(ko("GF", feed(winnerOf("WF")), feed(loserOf("WF")), sortOrder++));
    out.push(ko("GF-R", feed(winnerOf("GF")), feed(loserOf("GF")), sortOrder++));
    return out;
  }

  // Losers side: every entrant is still a slot ("winner of" / "loser of"), so a player
  // without an opponent goes straight through with no bye fixture (a bye fixture
  // would place the same slot twice). Codes are numbered over real matches only.
  const pending: GeneratedFixture[] = [];
  // Rematch cost of pairing a list in twos: (0,1), (2,3), ...; an odd one out goes through.
  const pairsCost = (list: Side[]) => {
    let c = 0;
    for (let i = 0; i + 1 < list.length; i += 2) c += history.cost(list[i]!, list[i + 1]!);
    return c;
  };
  const addMatch = (code: string, a: Side, b: Side) => {
    pending.push(ko(code, a, b, 0));
    history.record(code, a, b);
  };

  /** Pair entrants in twos, reordered only where that avoids a possible rematch. */
  const pairRound = (entrants: (Side | null)[], codeFor: (m: number) => string, first = 1) => {
    const winners: (Side | null)[] = [];
    const given = entrants.filter(Boolean) as Side[];
    const list = improveOrder(given, pairsCost, given.length - (given.length % 2));
    let m = first;
    for (let i = 0; i < list.length; i += 2) {
      const a = list[i]!;
      const b = list[i + 1];
      if (b) {
        const code = codeFor(m++);
        addMatch(code, a, b);
        winners.push(feed(winnerOf(code)));
      } else {
        winners.push(a);
      }
    }
    return winners;
  };

  /**
   * Absorb round: each WB dropper meets an LB survivor; spare droppers or survivors pair up.
   * Droppers are crossed over to a different part of the draw from the survivors they meet
   * (reversed or half-turned order, whichever risks fewer rematches), then single swaps are
   * tried while they lower the chance of a rematch.
   */
  const absorbRound = (lbWinners: (Side | null)[], droppers: (Side | null)[], codeFor: (m: number) => string) => {
    const lbs = lbWinners.filter(Boolean) as Side[];
    const given = droppers.filter(Boolean) as Side[];
    if (!given.length) return lbs.slice() as (Side | null)[];
    if (!lbs.length) return pairRound(given, codeFor);
    const pairs = Math.min(lbs.length, given.length);
    // The longer list is reordered: that chooses both the pairings and who is spare.
    const dropsLonger = given.length >= lbs.length;
    const fixed = dropsLonger ? lbs : given;
    const total = (order: Side[]) => {
      let c = 0;
      for (let i = 0; i < pairs; i++) c += history.cost(fixed[i]!, order[i]!);
      return c + pairsCost(order.slice(pairs));
    };
    const longer = dropsLonger ? given : lbs;
    const half = Math.floor(longer.length / 2);
    const reversed = longer.slice().reverse();
    const starts = [reversed, [...reversed.slice(half), ...reversed.slice(0, half)], [...longer.slice(half), ...longer.slice(0, half)], longer];
    let order = starts[0]!;
    for (const st of starts) if (total(st) < total(order) - 1e-9) order = st;
    order = improveOrder(order, total);
    const winners: (Side | null)[] = [];
    for (let i = 0; i < pairs; i++) {
      const code = codeFor(i + 1);
      addMatch(code, dropsLonger ? fixed[i]! : order[i]!, dropsLonger ? order[i]! : fixed[i]!);
      winners.push(feed(winnerOf(code)));
    }
    for (const w of pairRound(order.slice(pairs), codeFor, pairs + 1)) winners.push(w);
    return winners;
  };

  let lbRound = 1;
  const flush = () => {
    if (pending.length) lbRound++;
    for (const f of pending) {
      f.sortOrder = sortOrder++;
      out.push(f);
    }
    pending.length = 0;
  };

  // L1 pairs only the losers of played W1 matches.
  let lbCurrent: (Side | null)[] = (wbByRound[0] || []).filter((m) => m.played).map((m) => feed(loserOf(m.code)));
  if (lbCurrent.length >= 2) {
    lbCurrent = pairRound(lbCurrent, (m) => `L${lbRound}-${m}`);
    flush();
  }

  for (let wr = 1; wr < roundsWb; wr++) {
    const droppers = (wbByRound[wr] || []).filter((m) => m.played).map((m) => feed(loserOf(m.code)));
    if (wr === roundsWb - 1) {
      // Losers final: last LB survivor vs the WF loser.
      const lbWinner = lbCurrent.find(Boolean) || null;
      const wfLoser = droppers[0] || null;
      if (lbWinner && wfLoser) {
        out.push(ko("LF", lbWinner, wfLoser, sortOrder++));
      }
      break;
    }
    lbCurrent = absorbRound(lbCurrent, droppers, (m) => `L${lbRound}-${m}`);
    flush();
    // Consolidate while LB survivors outnumber the next WB drop.
    const alive = lbCurrent.filter(Boolean).length;
    const nextDrop = (wbByRound[wr + 1] || []).filter((m) => m.played).length;
    if (alive > 1 && alive > nextDrop && wr < roundsWb - 1) {
      lbCurrent = pairRound(lbCurrent, (m) => `L${lbRound}-${m}`);
      flush();
    }
  }

  out.push(ko("GF", feed(winnerOf("WF")), feed(winnerOf("LF")), sortOrder++));
  out.push(ko("GF-R", feed(winnerOf("GF")), feed(loserOf("GF")), sortOrder++));
  return out;
}

/**
 * Circle-method round-robin for one group. Week numbers are the round labels.
 * With `double`, a second half repeats every pairing with sides swapped.
 * In an odd group one player sits out each week; no bye fixture is made for them
 * (the Fixtures page can list who sits out).
 */
export function generateRoundRobin(
  groupId: string,
  playerIds: string[],
  sortOrderStart: number,
  double = false,
): GeneratedFixture[] {
  const players = shuffle(playerIds.filter(Boolean).slice());
  if (players.length < 2) return [];
  const BYE_MARK = "__bye__";
  if (players.length % 2 === 1) players.push(BYE_MARK);
  const n = players.length;
  const rounds = n - 1;
  const out: GeneratedFixture[] = [];
  let sortOrder = sortOrderStart;
  const legs = double ? 2 : 1;
  for (let leg = 0; leg < legs; leg++) {
    const arr = players.slice();
    for (let round = 0; round < rounds; round++) {
      const week = String(leg * rounds + round + 1);
      for (let i = 0; i < n / 2; i++) {
        let x = arr[i]!;
        let y = arr[n - 1 - i]!;
        // Alternate home/away for the fixed player, and swap on the second leg.
        if ((i === 0 && round % 2 === 1) !== (leg === 1)) [x, y] = [y, x];
        // The player drawn against the bye mark sits this week out: no fixture is made.
        if (x === BYE_MARK || y === BYE_MARK) continue;
        out.push({ groupId, stage: "group", roundLabel: week, roundName: null, a: real(x), b: real(y), sortOrder: sortOrder++ });
      }
      const fixed = arr[0]!;
      const rest = arr.slice(1);
      rest.unshift(rest.pop()!);
      arr.splice(0, arr.length, fixed, ...rest);
    }
  }
  return out;
}

/* ---------- display ---------- */

const ROUND_LABELS: Record<string, string> = {
  F: "Final",
  WF: "Winners Final",
  LF: "Losers Final",
  GF: "Grand Final",
  "GF-R": "Grand Final Rematch",
};

/** A double elimination's winners-side match code, by how many matches its round has (feedback-2026-12-19 item 6). */
export function winnersCode(matches: number, m: number): string {
  if (matches === 2) return `SF${m}`;
  if (matches === 4) return `QF${m}`;
  if (matches === 8 || matches === 16 || matches === 32) return `L${matches * 2}-${m}`;
  return `W${Math.log2(matches)}-${m}`;   // not reached: a draw has at most 64 places
}

/** Friendly name for a bracket round code (used for placeholder names). */
export function roundCodeLabel(code: string): string {
  const c = code.trim();
  if (ROUND_LABELS[c]) return ROUND_LABELS[c]!;
  let m = c.match(/^QF(\d+)$/i);
  if (m) return `Quarter-final ${m[1]}`;
  m = c.match(/^SF(\d+)$/i);
  if (m) return `Semi-final ${m[1]}`;
  m = c.match(/^L(64|32|16)-(\d+)$/i);
  if (m) return `Last ${m[1]} match ${m[2]}`;
  m = c.match(/^W(\d+)-(\d+)$/i);
  if (m) return `Round ${m[1]} match ${m[2]}`;
  m = c.match(/^L(\d+)-(\d+)$/i);
  if (m) return `Losers round ${m[1]} match ${m[2]}`;
  m = c.match(/^CP-(\d+)$/i);
  if (m) return `Playoff ${m[1]}`;
  return c;
}

/** Text for a side that has no player yet: "Winner of QF1", "Loser of W2-1", "Bye". */
const NAMED_ROUNDS = new Set(["F", "WF", "LF", "GF", "GF-R"]);

/**
 * The round a fixture is listed under, as the pages key it (League.roundOf in league.js; keep the
 * two in step): league weeks "w3"; WF, LF, F, GF, GF-R; double-elimination losers rounds "LR2";
 * last-16 "L16"; "QF", "SF" (a knockout's, or a double elimination's winners side); earlier
 * winners rounds "W1". Playoffs (CP-n) give "" (no round).
 */
export function roundKey(label: string, stage: string, type: string): string {
  const code = String(label || "").trim();
  const de = type === "double-eliminator";
  let m: RegExpMatchArray | null;
  if (stage === "group" || /^\d+$/.test(code)) return "w" + code;
  if (NAMED_ROUNDS.has(code)) return code;
  // Last 64/32/16: a knockout's early rounds, and a double elimination's winners side. A losers
  // round 16 or more can't happen (64 places make 10 losers rounds).
  if ((m = code.match(/^L(64|32|16)-\d+$/i))) return "L" + m[1];
  if (de && (m = code.match(/^L(\d+)-\d+$/i))) return "LR" + m[1];
  if (/^QF\d+$/i.test(code)) return "QF";
  if (/^SF\d+$/i.test(code)) return "SF";
  if ((m = code.match(/^W(\d+)-\d+$/i))) return "W" + m[1];
  if ((m = code.match(/^L(\d+)-\d+$/i))) return "LR" + m[1];
  if (/^CP-\d+$/i.test(code)) return "";
  return "x" + code;
}

/** The key a round's best of is kept under (feedback-2026-12-16 item 7): the grand final rematch follows the grand final. */
export function bestOfKey(label: string, stage: string, type: string): string {
  const k = roundKey(label, stage, type);
  return k === "GF-R" ? "GF" : k;
}

export function slotLabel(slot: string | null): string {
  if (!slot) return "";
  if (slot === BYE_SLOT) return "Bye";
  if (slot.startsWith("wo:")) return `Winner of ${slot.slice(3)}`;
  if (slot.startsWith("lo:")) return `Loser of ${slot.slice(3)}`;
  return slot;
}
