// Ladder engine: pure functions, no database (docs/plans/ladder.md). ladders.ts loads the data
// and calls these; scripts/check-ladder.mjs exercises them.
//
// The order is never stored. It is worked out by replaying, from the starting order, every late
// join and every decided challenge in the order the matches were played (the match date; matches
// of one day in the order their results were first posted). Correcting an old result, or entering
// one late, therefore puts everything after it right too; impactOf says what that rewrites.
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
  /** When the result was first posted (ISO timestamp): its place among the matches of its day. */
  postedAt: string | null;
  /** The match date (YYYY-MM-DD); null for a walkover or a result without one: the day it was posted. */
  playedOn: string | null;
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

/** The day a decided challenge was played: its match date, else the day its result was posted. */
export function playedDate(c: LadderChallenge): string {
  return c.playedOn || dateOf(c.postedAt!);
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
 * Replays the ladder. seasonStart (YYYY-MM-DD) dates the starting order's snapshot. A match dated
 * before the season started, or before one of its players joined, counts on that later day.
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

  type Ev = { date: string; at: string; join?: LadderMember; result?: LadderChallenge };
  const joinedOn = new Map(late.map((m) => [m.playerId, dateOf(m.joinedAt)]));
  const countedOn = (c: LadderChallenge) =>
    [seasonStart, joinedOn.get(c.challengerId) || "", joinedOn.get(c.defenderId) || ""]
      .reduce((d, x) => (x > d ? x : d), playedDate(c));
  const events: Ev[] = [
    ...late.map((m) => ({ date: dateOf(m.joinedAt), at: m.joinedAt, join: m })),
    ...challenges.filter(isDecided).map((c) => ({ date: countedOn(c), at: c.postedAt!, result: c })),
  ];
  // By day; within a day by time, joins before results at the same moment.
  events.sort((a, b) =>
    a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.at < b.at ? -1 : a.at > b.at ? 1 : a.join ? -1 : b.join ? 1 : 0);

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
    snapshots.push({ at: ev.at, date: ev.date, order: order.slice() });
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
    const last = addDays(playedDate(c), rules.protectDays - 1);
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
    const d = playedDate(c);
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

/* ---------- awards ---------- */

export type Awards = {
  mostDays: { playerId: string; days: number }[];
  climber: { playerId: string; from: number; to: number; gain: number }[];
  mostPlayed: { playerId: string; played: number }[];
};

/** The best three for each award the ladder gives (most days at the top is always listed). */
export function awardsOf(rp: Replay, challenges: LadderChallenge[], rules: LadderRules, days: Record<string, number>): Awards {
  const played: Record<string, number> = {};
  for (const c of challenges) {
    if (!isDecided(c) || c.awarded) continue;
    played[c.challengerId] = (played[c.challengerId] || 0) + 1;
    played[c.defenderId] = (played[c.defenderId] || 0) + 1;
  }
  const top3 = <T>(list: T[], key: (x: T) => number) => list.slice().sort((a, b) => key(b) - key(a)).slice(0, 3);
  return {
    mostDays: top3(Object.keys(days).map((id) => ({ playerId: id, days: days[id]! })), (x) => x.days),
    climber: rules.climber
      ? top3(rp.order.map((id, i) => ({ playerId: id, from: rp.startPos[id] ?? i + 1, to: i + 1, gain: (rp.startPos[id] ?? i + 1) - (i + 1) })), (x) => x.gain)
      : [],
    mostPlayed: rules.mostPlayed
      ? top3(Object.keys(played).map((id) => ({ playerId: id, played: played[id]! })), (x) => x.played)
      : [],
  };
}

/* ---------- what a changed result rewrites ---------- */

export type LadderSeason = {
  members: LadderMember[];
  rules: LadderRules;
  seasonStart: string;
  startsOn: string | null;
  endsOn: string | null;
  today: string;
};

export type Impact = {
  /** Prizes already decided that would go to someone else. date is null for the season's awards. */
  prizes: { name: string; date: string | null; from: string | null; to: string | null }[];
  /** Challenges that were allowed when they were made and would not have been. */
  challenges: { challenge: LadderChallenge; reason: Reason }[];
};

/**
 * Whether challenge c could be made at the moment it was, given these results. A match counts as
 * played by then from its match date, whenever its result was entered.
 */
function allowedWhenMade(season: LadderSeason, challenges: LadderChallenge[], c: LadderChallenge): Reason {
  const day = dateOf(c.createdAt);
  const decidedBefore = (x: LadderChallenge) => {
    if (!isDecided(x)) return false;
    const d = playedDate(x);
    return d < day || (d === day && x.postedAt! < c.createdAt);
  };
  const undecided = (x: LadderChallenge): LadderChallenge => ({ ...x, scoreA: null, scoreB: null, postedAt: null });
  // The challenge itself stays in, without its result, so the ladder's first challenge is unchanged.
  const rp = replay(season.members, challenges.map((x) => (x.fixtureId === c.fixtureId ? undecided(x) : x)), season.seasonStart);
  let order = rp.snapshots[0]!.order;
  for (const s of rp.snapshots) {
    if (s.date < day || (s.date === day && s.at < c.createdAt)) order = s.order;
    else break;
  }
  const then = challenges
    .filter((x) => x.fixtureId !== c.fixtureId && (decidedBefore(x) || x.createdAt < c.createdAt))
    .map((x) => (decidedBefore(x) ? x : undecided(x)));
  return eligibility(
    { order, challenges: then, rules: season.rules, today: day, startsOn: season.startsOn, endsOn: season.endsOn },
    c.challengerId,
    c.defenderId,
  );
}

/** What going from one set of results to another changes in what has already happened. */
export function impactOf(season: LadderSeason, before: LadderChallenge[], after: LadderChallenge[]): Impact {
  const { rules, today, seasonStart, endsOn } = season;
  const out: Impact = { prizes: [], challenges: [] };
  const a = replay(season.members, before, seasonStart);
  const b = replay(season.members, after, seasonStart);
  for (const p of rules.prizes) {
    if (p.date >= today) continue;
    const from = orderOn(a.snapshots, p.date)[0] || null;
    const to = orderOn(b.snapshots, p.date)[0] || null;
    if (from !== to) out.prizes.push({ name: p.name, date: p.date, from, to });
  }
  if (endsOn && endsOn < today) {
    const wa = awardsOf(a, before, rules, daysAtTop(a.snapshots, seasonStart, endsOn));
    const wb = awardsOf(b, after, rules, daysAtTop(b.snapshots, seasonStart, endsOn));
    const award = (on: boolean, name: string, from?: { playerId: string }, to?: { playerId: string }) => {
      if (on && from && from.playerId !== to?.playerId) out.prizes.push({ name, date: null, from: from.playerId, to: to?.playerId || null });
    };
    award(rules.mostDays, "Most days at the top", wa.mostDays[0], wb.mostDays[0]);
    award(rules.climber, "Biggest climber", wa.climber[0], wb.climber[0]);
    award(rules.mostPlayed, "Most challenges played", wa.mostPlayed[0], wb.mostPlayed[0]);
  }
  for (const c of after) {
    const was = before.find((x) => x.fixtureId === c.fixtureId);
    if (!was || !allowedWhenMade(season, before, was).ok) continue;
    const reason = allowedWhenMade(season, after, c);
    if (!reason.ok) out.challenges.push({ challenge: c, reason });
  }
  return out;
}
