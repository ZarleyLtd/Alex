// Fixture generation: league round-robin, knockout and double-eliminator.
// Pure functions (no database). Ported from ierne-snooker, with one change:
// bracket placeholders are "slots" on the fixture side ('wo:QF1', 'lo:W2-1',
// 'bye'), not fake player rows.
//
// Round codes
//   Knockout:  L32-n, L16-n, QF1-4, SF1-2, F
//   Double-eliminator: W{r}-{m}, WF, L{r}-{m}, LF, GF, GF-R
//   Custom playoff (any bracket comp): CP-n with an optional round name
//   League: week numbers '1', '2', ...
// Byes: shuffle, pad to the next power of two, and put byes on the highest
// seed slots via standard bracket seed order, so byes split top and bottom and
// nobody gets byes in consecutive rounds. A bye fixture (player vs 'bye') is
// left unscored; the player is advanced straight into the next round.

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

export function generateDoubleElim(players: { id: string; seed: number | null }[]): GeneratedFixture[] {
  if (players.length < 2) throw new Error("Need at least 2 players to make a double-elimination draw");
  if (players.length > 64) throw new Error("A double-elimination draw can have at most 64 players");
  const slots = placeWithBalancedByes(players);
  const roundsWb = Math.log2(slots.length);
  const out: GeneratedFixture[] = [];
  let sortOrder = 1;

  // Winners bracket: W1-*, W2-*, ... WF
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
      const code = isFinal ? "WF" : `W${r}-${m + 1}`;
      if (a && b) {
        out.push(ko(code, a, b, sortOrder++));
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

  const pending: GeneratedFixture[] = [];
  const pairRound = (entrants: (Side | null)[], codeFor: (m: number) => string) => {
    const winners: (Side | null)[] = [];
    const list = entrants.slice();
    if (list.length % 2 === 1) list.push(null);
    for (let m = 0; m < list.length / 2; m++) {
      const a = list[m * 2] ?? null;
      const b = list[m * 2 + 1] ?? null;
      const code = codeFor(m + 1);
      if (a && b) {
        pending.push(ko(code, a, b, 0));
        winners.push(feed(winnerOf(code)));
      } else if (a || b) {
        const through = (a || b)!;
        pending.push(ko(code, through, BYE, 0));
        winners.push(through);
      } else {
        winners.push(null);
      }
    }
    return winners;
  };

  /** Full-slot absorb round: one match per WB dropper; spare droppers get byes. */
  const absorbRound = (lbWinners: (Side | null)[], droppers: (Side | null)[], codeFor: (m: number) => string) => {
    const lbs = lbWinners.filter(Boolean) as Side[];
    const drops = droppers.filter(Boolean) as Side[];
    if (!drops.length) return lbs.slice() as (Side | null)[];
    if (!lbs.length) return pairRound(drops, codeFor);
    const winners: (Side | null)[] = [];
    drops.forEach((dropper, i) => {
      const lb = lbs[i] ?? null;
      const code = codeFor(i + 1);
      if (lb) {
        pending.push(ko(code, lb, dropper, 0));
        winners.push(feed(winnerOf(code)));
      } else {
        pending.push(ko(code, dropper, BYE, 0));
        winners.push(dropper);
      }
    });
    if (lbs.length > drops.length) {
      const excess = lbs.slice(drops.length);
      if (excess.length === 1) winners.push(excess[0]!);
      else for (const w of pairRound(excess, (m) => codeFor(drops.length + m))) winners.push(w);
    }
    return winners;
  };

  const flush = () => {
    for (const f of pending) {
      f.sortOrder = sortOrder++;
      out.push(f);
    }
    pending.length = 0;
  };

  // L1 pairs only the losers of played W1 matches.
  let lbRound = 1;
  let lbCurrent: (Side | null)[] = (wbByRound[0] || []).filter((m) => m.played).map((m) => feed(loserOf(m.code)));
  if (lbCurrent.length >= 2) {
    lbCurrent = pairRound(lbCurrent, (m) => `L${lbRound}-${m}`);
    flush();
    lbRound++;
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
    lbRound++;
    // Consolidate while LB survivors outnumber the next WB drop.
    const alive = lbCurrent.filter(Boolean).length;
    const nextDrop = (wbByRound[wr + 1] || []).filter((m) => m.played).length;
    if (alive > 1 && alive > nextDrop && wr < roundsWb - 1) {
      lbCurrent = pairRound(lbCurrent, (m) => `L${lbRound}-${m}`);
      flush();
      lbRound++;
    }
  }

  out.push(ko("GF", feed(winnerOf("WF")), feed(winnerOf("LF")), sortOrder++));
  out.push(ko("GF-R", feed(winnerOf("GF")), feed(loserOf("GF")), sortOrder++));
  return out;
}

/**
 * Circle-method round-robin for one group. Week numbers are the round labels.
 * With `double`, a second half repeats every pairing with sides swapped.
 * An odd group gives one player a bye fixture each week.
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
        if (x === BYE_MARK || y === BYE_MARK) {
          const p = x === BYE_MARK ? y : x;
          out.push({ groupId, stage: "group", roundLabel: week, roundName: null, a: real(p), b: BYE, sortOrder: sortOrder++ });
          continue;
        }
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
export function slotLabel(slot: string | null): string {
  if (!slot) return "";
  if (slot === BYE_SLOT) return "Bye";
  if (slot.startsWith("wo:")) return `Winner of ${slot.slice(3)}`;
  if (slot.startsWith("lo:")) return `Loser of ${slot.slice(3)}`;
  return slot;
}
