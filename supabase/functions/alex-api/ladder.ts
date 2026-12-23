// Ladder engine: pure functions, no database (docs/plans/ladder.md). ladders.ts loads the data
// and calls these; scripts/check-ladder.mjs exercises them.
//
// The order is never stored. It is worked out by replaying, from the starting order, every late
// join and every decided challenge in the order its result was first posted. Correcting an old
// result therefore puts everything after it right too.
//   Starting order: the competition's players by seed (set on the Players tab), then by when they
//   were added. Players added after the first challenge join at the bottom when they are added.
//   A challenge: player A (the challenger) against player B, a few places above. If A wins, A
//   jumps above B and everyone between moves down one ("leapfrog"), or the two swap places
//   ("swap"): the rule the ladder had when the challenge was made. If B wins, nobody moves. A
//   challenger already above B by then (they moved up in another match) gains nothing.

export type MoveRule = "leapfrog" | "swap";

export type LadderPrize = { name: string; date: string };

export type LadderRules = {
  /** A player may challenge anyone up to this many places above them. */
  range: number;
  /** Days from the challenge to play it; after that it is overdue and a club admin decides it. */
  playDays: number;
  /** Open challenges a player may have at once, made and received together. */
  maxOpen: number;
  move: MoveRule;
  /** After defending their place, nobody may challenge the player for this many days (0: off). */
  protectDays: number;
  /** The same two players may not play each other again for this many days (0: off). */
  againDays: number;
  /** "Top of the ladder on this date" prizes. */
  prizes: LadderPrize[];
  mostDays: boolean;
  climber: boolean;
  mostPlayed: boolean;
};

export const DEFAULT_RULES: LadderRules = {
  range: 3,
  playDays: 14,
  maxOpen: 1,
  move: "leapfrog",
  protectDays: 7,
  againDays: 28,
  prizes: [],
  mostDays: true,
  climber: false,
  mostPlayed: false,
};

export type LadderMember = {
  playerId: string;
  seed: number | null;
  /** When the player was added to the competition (ISO timestamp). */
  joinedAt: string;
  name: string;
};

export type LadderChallenge = {
  fixtureId: string;
  challengerId: string;
  defenderId: string;
  moveRule: MoveRule;
  /** When the challenge was made (ISO timestamp). */
  createdAt: string;
  /** Last day to play it (YYYY-MM-DD). */
  playBy: string;
  /** Challenger's and defender's scores; both null until there is a result. */
  scoreA: number | null;
  scoreB: number | null;
  /** When the result was first posted (ISO timestamp): its place in the replay. */
  postedAt: string | null;
  awarded: boolean;
};

export type Move = { challengerFrom: number; challengerTo: number; defenderFrom: number; defenderTo: number };

export type Snapshot = { at: string; date: string; order: string[] };

/* ---------- dates (YYYY-MM-DD, UTC) ---------- */

export function dateOf(isoTime: string): string {
  return new Date(isoTime).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000);
}

/* ---------- results ---------- */

export function isDecided(c: LadderChallenge): boolean {
  return c.scoreA != null && c.scoreB != null && !!c.postedAt;
}

export function winnerOf(c: LadderChallenge): string | null {
  if (!isDecided(c) || c.scoreA === c.scoreB) return null;
  return c.scoreA! > c.scoreB! ? c.challengerId : c.defenderId;
}

/** The order after the challenger beats the defender. */
export function applyWin(order: string[], challengerId: string, defenderId: string, rule: MoveRule): string[] {
  const out = order.slice();
  const i = out.indexOf(challengerId);
  const j = out.indexOf(defenderId);
  if (i < 0 || j < 0 || i < j) return out;
  if (rule === "swap") {
    out[i] = defenderId;
    out[j] = challengerId;
  } else {
    out.splice(i, 1);
    out.splice(j, 0, challengerId);
  }
  return out;
}

/** Members by seed (no seed last), then by when they were added, then by name. */
export function bySeed(members: LadderMember[]): LadderMember[] {
  return members.slice().sort((a, b) => {
    const sa = a.seed ?? Number.MAX_SAFE_INTEGER;
    const sb = b.seed ?? Number.MAX_SAFE_INTEGER;
    if (sa !== sb) return sa - sb;
    if (a.joinedAt !== b.joinedAt) return a.joinedAt < b.joinedAt ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/** When the ladder started: its first challenge (ISO), or null when it has none yet. */
export function firstChallengeAt(challenges: LadderChallenge[]): string | null {
  let first: string | null = null;
  for (const c of challenges) if (!first || c.createdAt < first) first = c.createdAt;
  return first;
}

export type Replay = {
  order: string[];
  snapshots: Snapshot[];
  moves: Record<string, Move>;
  /** Each player's place when they came onto the ladder (the starting order, or the bottom when they joined). */
  startPos: Record<string, number>;
};

/**
 * Replays the ladder. seasonStart (YYYY-MM-DD) dates the starting order's snapshot.
 */
export function replay(members: LadderMember[], challenges: LadderChallenge[], seasonStart: string): Replay {
  const first = firstChallengeAt(challenges);
  const sorted = bySeed(members);
  const initial = first ? sorted.filter((m) => m.joinedAt <= first) : sorted;
  const late = first ? sorted.filter((m) => m.joinedAt > first).sort((a, b) => (a.joinedAt < b.joinedAt ? -1 : 1)) : [];
  let order = initial.map((m) => m.playerId);
  const startPos: Record<string, number> = {};
  order.forEach((id, i) => { startPos[id] = i + 1; });
  const snapshots: Snapshot[] = [{ at: seasonStart + "T00:00:00.000Z", date: seasonStart, order: order.slice() }];
  const moves: Record<string, Move> = {};

  type Ev = { at: string; join?: LadderMember; result?: LadderChallenge };
  const events: Ev[] = [
    ...late.map((m) => ({ at: m.joinedAt, join: m })),
    ...challenges.filter(isDecided).map((c) => ({ at: c.postedAt!, result: c })),
  ];
  // Joins before results at the same moment; results in the order posted.
  events.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.join ? -1 : b.join ? 1 : 0));

  for (const ev of events) {
    if (ev.join) {
      if (order.includes(ev.join.playerId)) continue;
      order = order.concat(ev.join.playerId);
      startPos[ev.join.playerId] = order.length;
    } else {
      const c = ev.result!;
      const chFrom = order.indexOf(c.challengerId) + 1;
      const dfFrom = order.indexOf(c.defenderId) + 1;
      if (!chFrom || !dfFrom) continue;
      if (winnerOf(c) === c.challengerId) order = applyWin(order, c.challengerId, c.defenderId, c.moveRule);
      moves[c.fixtureId] = {
        challengerFrom: chFrom,
        challengerTo: order.indexOf(c.challengerId) + 1,
        defenderFrom: dfFrom,
        defenderTo: order.indexOf(c.defenderId) + 1,
      };
    }
    snapshots.push({ at: ev.at, date: dateOf(ev.at), order: order.slice() });
  }
  return { order, snapshots, moves, startPos };
}

/** The last snapshot of each day (for the position chart). */
export function dailySnapshots(snapshots: Snapshot[]): { date: string; order: string[] }[] {
  const out: { date: string; order: string[] }[] = [];
  for (const s of snapshots) {
    const last = out[out.length - 1];
    if (last && last.date === s.date) last.order = s.order;
    else out.push({ date: s.date, order: s.order });
  }
  return out;
}

/** The order at the end of a day: the last snapshot dated on or before it (the first, before the start). */
export function orderOn(snapshots: Snapshot[], date: string): string[] {
  let o = snapshots[0]?.order ?? [];
  for (const s of snapshots) {
    if (s.date <= date) o = s.order;
    else break;
  }
  return o;
}

/**
 * Days at the top from `from` to `to` (both counted): each day goes to whoever was at the top at
 * the end of it.
 */
export function daysAtTop(snapshots: Snapshot[], from: string, to: string): Record<string, number> {
  const out: Record<string, number> = {};
  if (!snapshots.length || to < from) return out;
  let k = 0;
  let top = snapshots[0]!.order[0];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    while (k < snapshots.length && snapshots[k]!.date <= d) {
      top = snapshots[k]!.order[0];
      k++;
    }
    if (top) out[top] = (out[top] || 0) + 1;
  }
  return out;
}

/** How many days the player at the top on `to` has been there without a break, `to` counted. */
export function topStreak(snapshots: Snapshot[], from: string, to: string): number {
  const leader = orderOn(snapshots, to)[0];
  if (!leader || to < from) return 0;
  let n = 0;
  for (let d = to; d >= from; d = addDays(d, -1)) {
    if (orderOn(snapshots, d)[0] !== leader) break;
    n++;
  }
  return n;
}

/* ---------- who may challenge whom ---------- */

export type Reason = {
  ok: boolean;
  /** Why not: not-on-ladder, self, not-above, out-of-range, not-started, over, own-open, their-open, protected, again. */
  code?: string;
  /** protected: the last day of protection; again: the first day they may play again; not-started: the start. */
  date?: string;
};

export function openChallenges(challenges: LadderChallenge[], playerId: string): LadderChallenge[] {
  return challenges.filter((c) => !isDecided(c) && (c.challengerId === playerId || c.defenderId === playerId));
}

/** The last day a player is protected after defending their place, or null. */
export function protectedUntil(challenges: LadderChallenge[], playerId: string, rules: LadderRules): string | null {
  if (!(rules.protectDays > 0)) return null;
  let until: string | null = null;
  for (const c of challenges) {
    if (c.defenderId !== playerId || winnerOf(c) !== playerId) continue;
    const last = addDays(dateOf(c.postedAt!), rules.protectDays - 1);
    if (!until || last > until) until = last;
  }
  return until;
}

/** The first day two players may play each other again, or null when nothing stops them. */
export function againFrom(challenges: LadderChallenge[], a: string, b: string, rules: LadderRules): string | null {
  if (!(rules.againDays > 0)) return null;
  let last: string | null = null;
  for (const c of challenges) {
    if (!isDecided(c)) continue;
    const pair = (c.challengerId === a && c.defenderId === b) || (c.challengerId === b && c.defenderId === a);
    if (!pair) continue;
    const d = dateOf(c.postedAt!);
    if (!last || d > last) last = d;
  }
  return last ? addDays(last, rules.againDays) : null;
}

export type LadderCtx = {
  order: string[];
  challenges: LadderChallenge[];
  rules: LadderRules;
  today: string;
  startsOn: string | null;
  endsOn: string | null;
};

export function eligibility(ctx: LadderCtx, challengerId: string, defenderId: string): Reason {
  const pc = ctx.order.indexOf(challengerId) + 1;
  const pd = ctx.order.indexOf(defenderId) + 1;
  if (!pc || !pd) return { ok: false, code: "not-on-ladder" };
  if (challengerId === defenderId) return { ok: false, code: "self" };
  if (pd >= pc) return { ok: false, code: "not-above" };
  if (pc - pd > ctx.rules.range) return { ok: false, code: "out-of-range" };
  if (ctx.startsOn && ctx.today < ctx.startsOn) return { ok: false, code: "not-started", date: ctx.startsOn };
  if (ctx.endsOn && ctx.today > ctx.endsOn) return { ok: false, code: "over" };
  if (openChallenges(ctx.challenges, challengerId).length >= ctx.rules.maxOpen) return { ok: false, code: "own-open" };
  if (openChallenges(ctx.challenges, defenderId).length >= ctx.rules.maxOpen) return { ok: false, code: "their-open" };
  const prot = protectedUntil(ctx.challenges, defenderId, ctx.rules);
  if (prot && prot >= ctx.today) return { ok: false, code: "protected", date: prot };
  const again = againFrom(ctx.challenges, challengerId, defenderId, ctx.rules);
  if (again && again > ctx.today) return { ok: false, code: "again", date: again };
  return { ok: true };
}

/** For every player, the players above them in range and whether they may challenge each now. */
export function eligibilityTable(ctx: LadderCtx): Record<string, { defenderId: string; ok: boolean; code?: string; date?: string }[]> {
  const out: Record<string, { defenderId: string; ok: boolean; code?: string; date?: string }[]> = {};
  ctx.order.forEach((id, i) => {
    const list = [];
    for (let j = Math.max(0, i - ctx.rules.range); j < i; j++) {
      const r = eligibility(ctx, id, ctx.order[j]!);
      list.push({ defenderId: ctx.order[j]!, ...r });
    }
    out[id] = list;
  });
  return out;
}
