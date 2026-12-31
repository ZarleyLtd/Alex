// Ladder competitions: the ladder read, challenges, awards and the starting order
// (docs/plans/ladder.md). The rules and the replay are in ladder.ts.
//
// A challenge is a fixture (stage 'ladder', group 'ko', player A the challenger) plus a row in
// alex.ladder_challenges. Its result is entered like any other (result dialog, approvals,
// scorecard photo, breaks, Find a time) and moves the ladder as soon as it is posted, from the
// date the match was played (checkLadderImpact warns when that rewrites what already happened).
//   makeChallenge    the challenger (a connected player), or a club admin for any player
//   cancelChallenge  the challenger (withdraw) or a club admin, before a result
//   awardChallenge   a club admin, once the challenge is overdue: the winner gets a walkover score
//   setLadderOrder   a club admin: who is on the ladder and the starting order. Once the ladder
//                    has started, the order comes from the results: new players join at the bottom.

import { type Actor, actorLabel, isClubAdmin, membershipOf, requireActor, requireClubAdmin } from "./accounts.ts";
import { type CompRow, KO_GROUP_ID, compOut, ensureKnockoutGroup, ladderRulesOf, requireComp, resolveComp } from "./competitions.ts";
import { ApiError, type Data, type Sql, iso, isUuid, str, uuidField } from "./db.ts";
import {
  type LadderChallenge,
  type LadderCtx,
  type LadderMember,
  type LadderRules,
  type MoveRule,
  type Reason,
  addDays,
  awardsOf,
  bySeed,
  dailySnapshots,
  dateOf,
  daysAtTop,
  eligibility,
  eligibilityTable,
  firstChallengeAt,
  impactOf,
  isDecided,
  orderOn,
  playedDate,
  protectedUntil,
  replay,
  topStreak,
} from "./ladder.ts";
import { SLIP_BUCKET, remove, slipCommittedPath, slipPendingPath } from "./storage.ts";

function requireLadder(comp: CompRow) {
  if (comp.competition_type !== "ladder") throw new ApiError("That competition isn't a ladder.");
}

type MemberRow = { player_id: string; player_name: string; seed: number | null; created_at: Date | string };

type ChallengeRow = {
  fixture_id: string;
  player_a_id: string;
  player_b_id: string;
  move_rule: string;
  created_at: Date | string;
  play_by: string;
  score_a: number | null;
  score_b: number | null;
  result_posted_at: Date | string | null;
  match_date: string | null;
  result_approved: boolean;
  awarded: boolean;
  challenger_pos: number;
  defender_pos: number;
  best_of: number;
};

type State = {
  comp: CompRow;
  rules: LadderRules;
  today: string;
  members: LadderMember[];
  names: Map<string, string>;
  rows: ChallengeRow[];
  challenges: LadderChallenge[];
};

async function loadState(sql: Sql, comp: CompRow): Promise<State> {
  const [members, rows, todayRows] = await Promise.all([
    sql<MemberRow[]>`
      select cp.player_id, p.player_name, cp.seed, cp.created_at
        from alex.competition_players cp join alex.players p on p.player_id = cp.player_id
       where cp.competition_id = ${comp.competition_id}
    `,
    sql<ChallengeRow[]>`
      select f.fixture_id, f.player_a_id, f.player_b_id, lc.move_rule, lc.created_at,
             to_char(lc.play_by, 'YYYY-MM-DD') as play_by, f.score_a, f.score_b, f.result_posted_at,
             to_char(f.match_date, 'YYYY-MM-DD') as match_date,
             f.result_approved, lc.awarded, lc.challenger_pos, lc.defender_pos, f.best_of
        from alex.ladder_challenges lc join alex.fixtures f on f.fixture_id = lc.fixture_id
       where lc.competition_id = ${comp.competition_id}
       order by lc.created_at
    `,
    sql<{ today: string }[]>`select to_char(current_date, 'YYYY-MM-DD') as today`,
  ]);
  const names = new Map(members.map((m) => [String(m.player_id), m.player_name]));
  return {
    comp,
    rules: ladderRulesOf(comp),
    today: todayRows[0]!.today,
    members: members.map((m) => ({ playerId: String(m.player_id), seed: m.seed, joinedAt: iso(m.created_at)!, name: m.player_name })),
    names,
    rows,
    challenges: rows.map((r) => ({
      fixtureId: r.fixture_id,
      challengerId: String(r.player_a_id),
      defenderId: String(r.player_b_id),
      moveRule: (r.move_rule === "swap" ? "swap" : "leapfrog") as MoveRule,
      createdAt: iso(r.created_at)!,
      playBy: r.play_by,
      scoreA: r.score_a,
      scoreB: r.score_b,
      postedAt: iso(r.result_posted_at),
      // A walkover wasn't played: any date on it is only one the players had arranged.
      playedOn: r.awarded ? null : r.match_date,
      awarded: r.awarded,
    })),
  };
}

/** The season's first day: the start date, else the day of the first challenge, else today. */
function seasonStart(st: State): string {
  if (st.comp.starts_on) return st.comp.starts_on;
  const first = firstChallengeAt(st.challenges);
  return first ? dateOf(first) : st.today;
}

function ctxOf(st: State, order: string[]): LadderCtx {
  return { order, challenges: st.challenges, rules: st.rules, today: st.today, startsOn: st.comp.starts_on, endsOn: st.comp.ends_on };
}

/** Why a challenge isn't allowed, in words. */
function reasonText(r: Reason, st: State, challengerId: string, defenderId: string, own: boolean): string {
  const ch = own ? "You" : st.names.get(challengerId) || "That player";
  const df = st.names.get(defenderId) || "That player";
  const day = (d?: string) => (d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : "");
  switch (r.code) {
    case "not-on-ladder": return "Both players must be on this ladder.";
    case "self": return "A player can't challenge themselves.";
    case "not-above": return "A challenge goes to a player above the challenger.";
    case "out-of-range": return `Only players up to ${st.rules.range} place${st.rules.range === 1 ? "" : "s"} above can be challenged.`;
    case "not-started": return `The ladder starts on ${day(r.date)}.`;
    case "over": return "The season is over: no more challenges.";
    case "own-open": return `${ch} already ${own ? "have" : "has"} ${st.rules.maxOpen === 1 ? "a challenge" : st.rules.maxOpen + " challenges"} open.`;
    case "their-open": return `${df} already has ${st.rules.maxOpen === 1 ? "a challenge" : st.rules.maxOpen + " challenges"} open.`;
    case "protected": return `${df} has just defended their place and can't be challenged until after ${day(r.date)}.`;
    case "again": return `${own ? "You" : ch} and ${df} played each other recently: again from ${day(r.date)}.`;
    default: return "That challenge isn't allowed.";
  }
}

async function currentHandicaps(sql: Sql, comp: CompRow): Promise<Record<string, number> | null> {
  if (!comp.use_handicaps) return null;
  const rows = await sql<{ player_id: string; handicap: number }[]>`
    select distinct on (h.player_id) h.player_id, h.handicap
      from alex.handicaps h
     where h.club_id = ${comp.club_id} and h.game_type = ${comp.game_type} and h.effective_date <= current_date
       and h.player_id in (select player_id from alex.competition_players where competition_id = ${comp.competition_id})
     order by h.player_id, h.effective_date desc, h.created_at desc
  `;
  const out: Record<string, number> = {};
  for (const r of rows) out[String(r.player_id)] = r.handicap;
  return out;
}

/* ---------- GET ---------- */

/**
 * The ladder: order, open and played challenges, who may challenge whom now, days at the top,
 * prizes and awards, and the order day by day for the position chart. ?comp= (else the first
 * current ladder).
 */
export async function getLadder(sql: Sql, clubId: string, params: URLSearchParams) {
  const comp = await resolveComp(sql, clubId, params.get("comp"), "ladder");
  if (!comp) return { success: true, competition: null };
  requireLadder(comp);
  const st = await loadState(sql, comp);
  const start = seasonStart(st);
  const rp = replay(st.members, st.challenges, start);
  const end = comp.ends_on && comp.ends_on < st.today ? comp.ends_on : st.today;
  const days = daysAtTop(rp.snapshots, start, end);
  const ctx = ctxOf(st, rp.order);
  const handicaps = await currentHandicaps(sql, comp);

  const byId = new Map(st.rows.map((r) => [r.fixture_id, r]));
  return {
    success: true,
    competition: compOut(comp),
    rules: st.rules,
    today: st.today,
    seasonStart: start,
    started: st.challenges.length > 0,
    players: rp.order.map((id, i) => ({
      playerId: id,
      playerName: st.names.get(id) || "",
      position: i + 1,
      startPos: rp.startPos[id] ?? i + 1,
      daysAtTop: days[id] || 0,
      protectedUntil: (() => {
        const p = protectedUntil(st.challenges, id, st.rules);
        return p && p >= st.today ? p : null;
      })(),
      handicap: handicaps ? handicaps[id] ?? null : undefined,
    })),
    challenges: st.challenges.slice().reverse().map((c) => {
      const r = byId.get(c.fixtureId)!;
      const decided = isDecided(c);
      const mv = rp.moves[c.fixtureId] || null;
      return {
        fixtureId: c.fixtureId,
        challengerId: c.challengerId,
        defenderId: c.defenderId,
        challengerName: st.names.get(c.challengerId) || "",
        defenderName: st.names.get(c.defenderId) || "",
        challengerPos: r.challenger_pos,
        defenderPos: r.defender_pos,
        issuedOn: dateOf(c.createdAt),
        playBy: c.playBy,
        status: decided ? (c.awarded ? "awarded" : "played") : c.playBy < st.today ? "overdue" : "open",
        decidedOn: decided ? playedDate(c) : null,
        scoreA: c.scoreA,
        scoreB: c.scoreB,
        bestOf: r.best_of,
        resultApproved: decided ? r.result_approved !== false : true,
        moveRule: c.moveRule,
        move: mv,
      };
    }),
    eligibility: eligibilityTable(ctx),
    history: dailySnapshots(rp.snapshots),
    topStreak: topStreak(rp.snapshots, start, end),
    prizes: st.rules.prizes.map((p) => ({
      name: p.name,
      date: p.date,
      past: p.date < st.today,
      playerId: rp.order.length ? (p.date < st.today ? orderOn(rp.snapshots, p.date)[0] : rp.order[0]) || null : null,
    })),
    awards: awardsOf(rp, st.challenges, st.rules, days),
    handicaps,
  };
}

/* ---------- a result that rewrites the past ---------- */

function dayText(date: string): string {
  return new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Why a challenge could not have been made, as it would have been at the time. */
function pastReasonText(r: Reason, st: State, c: LadderChallenge): string {
  const ch = st.names.get(c.challengerId) || "the challenger";
  const df = st.names.get(c.defenderId) || "the other player";
  const open = st.rules.maxOpen === 1 ? "a challenge" : `${st.rules.maxOpen} challenges`;
  switch (r.code) {
    case "not-above": return `${df} would already have been below ${ch}`;
    case "out-of-range": return `${df} would have been more than ${st.rules.range} place${st.rules.range === 1 ? "" : "s"} above ${ch}`;
    case "own-open": return `${ch} would still have had ${open} open`;
    case "their-open": return `${df} would still have had ${open} open`;
    case "protected": return `${df} would have been protected until ${dayText(r.date!)}`;
    case "again": return `they would have had to wait until ${dayText(r.date!)} to play each other again`;
    default: return "the rules would not have allowed it";
  }
}

/**
 * Before a ladder result is saved, changed or cleared: refuses a match date still to come, and
 * unless the caller has accepted it, refuses (409 LADDER_IMPACT, one line per thing) a result
 * that would change a prize already decided, or leave a challenge that could not have been made.
 */
export async function checkLadderImpact(
  sql: Sql,
  clubId: string,
  compId: string,
  fixtureId: string,
  next: { scoreA: number | null; scoreB: number | null; matchDate?: string | null },
  accepted: boolean,
) {
  const comp = await requireComp(sql, clubId, compId);
  const st = await loadState(sql, comp);
  const row = st.rows.find((r) => r.fixture_id === fixtureId);
  if (!row) return;
  const clearing = next.scoreA === null;
  const playedOn = clearing ? null : next.matchDate !== undefined ? next.matchDate : row.match_date;
  if (playedOn) {
    const now = await sql<{ today: string }[]>`select to_char(now() at time zone 'Europe/Dublin', 'YYYY-MM-DD') as today`;
    if (playedOn > now[0]!.today) throw new ApiError("The date played is still to come. Set it to the day the match was played.");
  }
  if (accepted) return;
  const after = st.challenges.map((c) => c.fixtureId !== fixtureId ? c : {
    ...c,
    scoreA: next.scoreA,
    scoreB: next.scoreB,
    postedAt: clearing ? null : c.postedAt || new Date().toISOString(),
    playedOn,
    awarded: false,
  });
  const impact = impactOf(
    { members: st.members, rules: st.rules, seasonStart: seasonStart(st), startsOn: comp.starts_on, endsOn: comp.ends_on, today: st.today },
    st.challenges,
    after,
  );
  const who = (id: string | null) => (id && st.names.get(id)) || "nobody";
  const lines = [
    ...impact.prizes.map((p) => `Prize: ${p.name}${p.date ? ` (${dayText(p.date)})` : ""} would go to ${who(p.to)} instead of ${who(p.from)}.`),
    ...impact.challenges.map(({ challenge: c, reason }) =>
      `Challenge: ${who(c.challengerId)} v ${who(c.defenderId)}, made on ${dayText(dateOf(c.createdAt))}, could not have been made: ${pastReasonText(reason, st, c)}.`),
  ];
  if (lines.length) throw new ApiError(lines.join("\n"), 409, "LADDER_IMPACT");
}

/* ---------- challenges ---------- */

/** Locks the competition row, so two challenges at once can't both pass the open-challenge rule. */
async function lockComp(tx: Sql, compId: string) {
  await tx`select 1 from alex.competitions where competition_id = ${compId} for update`;
}

/** data: { compId, defenderId, challengerId? (club admins: for any player) } */
export async function makeChallenge(sql: Sql, actorIn: Actor | null, clubId: string, data: Data) {
  const actor = requireActor(actorIn);
  const comp = await requireComp(sql, clubId, data.compId);
  requireLadder(comp);
  if (comp.archived_at) throw new ApiError("That ladder is archived.", 409);
  const admin = isClubAdmin(actor, clubId);
  const mine = membershipOf(actor, clubId)?.playerId || null;
  const asked = str(data.challengerId);
  let challengerId: string;
  if (asked && asked !== mine) {
    if (!admin) throw new ApiError("You can only make challenges for yourself.", 403);
    if (!isUuid(asked)) throw new ApiError("Choose the challenger.");
    challengerId = asked.toLowerCase();
  } else if (mine) {
    challengerId = mine;
  } else {
    throw new ApiError(admin ? "Choose the challenger." : "Connect as a player to make a challenge.", 403);
  }
  const defenderId = uuidField(data, "defenderId", "Player to challenge");
  const label = await actorLabel(sql, actor, clubId);

  const out = await sql.begin(async (tx) => {
    await lockComp(tx as unknown as Sql, comp.competition_id);
    const st = await loadState(tx as unknown as Sql, comp);
    const rp = replay(st.members, st.challenges, seasonStart(st));
    const r = eligibility(ctxOf(st, rp.order), challengerId, defenderId);
    if (!r.ok) throw new ApiError(reasonText(r, st, challengerId, defenderId, challengerId === mine), 409);
    await ensureKnockoutGroup(tx as unknown as Sql, comp);
    const maxRows = await tx<{ m: number }[]>`
      select coalesce(max(sort_order), 0)::int as m from alex.fixtures where competition_id = ${comp.competition_id}
    `;
    const inserted = await tx<{ fixture_id: string }[]>`
      insert into alex.fixtures ${tx({
        club_id: clubId,
        competition_id: comp.competition_id,
        group_id: KO_GROUP_ID,
        stage: "ladder",
        round_label: "",
        player_a_id: challengerId,
        player_b_id: defenderId,
        best_of: comp.best_of,
        sort_order: (maxRows[0]?.m || 0) + 1,
      })} returning fixture_id
    `;
    const fixtureId = inserted[0]!.fixture_id;
    const playBy = addDays(st.today, st.rules.playDays);
    const challengerPos = rp.order.indexOf(challengerId) + 1;
    const defenderPos = rp.order.indexOf(defenderId) + 1;
    await tx`
      insert into alex.ladder_challenges ${tx({
        fixture_id: fixtureId,
        club_id: clubId,
        competition_id: comp.competition_id,
        challenger_pos: challengerPos,
        defender_pos: defenderPos,
        move_rule: st.rules.move,
        play_by: playBy,
        created_by: label,
      })}
    `;
    return {
      fixtureId,
      playBy,
      challengerPos,
      defenderPos,
      challengerName: st.names.get(challengerId) || "",
      defenderName: st.names.get(defenderId) || "",
    };
  });
  return { success: true, created: true, ...out };
}

async function loadChallengeFixture(sql: Sql, clubId: string, fixtureId: unknown) {
  const id = str(fixtureId);
  if (!isUuid(id)) throw new ApiError("fixtureId is required");
  const rows = await sql<{
    fixture_id: string; competition_id: string; player_a_id: string; player_b_id: string; score_a: number | null;
    best_of: number; result_slip_path: string | null; play_by: string; today: string;
  }[]>`
    select f.fixture_id, f.competition_id, f.player_a_id, f.player_b_id, f.score_a, f.best_of, f.result_slip_path,
           to_char(lc.play_by, 'YYYY-MM-DD') as play_by, to_char(current_date, 'YYYY-MM-DD') as today
      from alex.fixtures f join alex.ladder_challenges lc on lc.fixture_id = f.fixture_id
     where f.club_id = ${clubId} and f.fixture_id = ${id}
  `;
  if (!rows[0]) throw new ApiError("Challenge not found", 404);
  return rows[0];
}

/** Withdraw (the challenger) or cancel (a club admin) a challenge that has no result. data: { fixtureId } */
export async function cancelChallenge(sql: Sql, actorIn: Actor | null, clubId: string, data: Data) {
  const actor = requireActor(actorIn);
  const fx = await loadChallengeFixture(sql, clubId, data.fixtureId);
  const mine = membershipOf(actor, clubId)?.playerId || null;
  if (!isClubAdmin(actor, clubId) && mine !== String(fx.player_a_id)) {
    throw new ApiError("Only the challenger or a club admin can call off a challenge.", 403);
  }
  if (fx.score_a != null) throw new ApiError("This challenge has a result. Clear the result first.", 409);
  await sql`delete from alex.fixtures where fixture_id = ${fx.fixture_id}`;
  await remove(SLIP_BUCKET, [fx.result_slip_path, slipPendingPath(clubId, fx.fixture_id), slipCommittedPath(clubId, fx.fixture_id)]).catch(() => {});
  return { success: true };
}

/**
 * A club admin decides an overdue challenge: data { fixtureId, winnerId }. The winner gets a
 * walkover score (first to the frames needed, against 0), approved, and it moves the ladder now.
 * Entering a result in the result dialog afterwards replaces the award.
 */
export async function awardChallenge(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const fx = await loadChallengeFixture(sql, clubId, data.fixtureId);
  if (fx.score_a != null) throw new ApiError("This challenge already has a result.", 409);
  if (fx.play_by >= fx.today) throw new ApiError("Only an overdue challenge can be awarded: this one can still be played.", 409);
  const winnerId = uuidField(data, "winnerId", "Winner");
  const a = String(fx.player_a_id);
  const b = String(fx.player_b_id);
  if (winnerId !== a && winnerId !== b) throw new ApiError("The winner must be one of the two players.");
  const need = Math.ceil(fx.best_of / 2);
  const label = await actorLabel(sql, actor!, clubId);
  await sql.begin(async (tx) => {
    await tx`
      update alex.fixtures set
        score_a = ${winnerId === a ? need : 0}, score_b = ${winnerId === b ? need : 0},
        result_entered_by = ${label}, result_entered_account = ${actor!.accountId}::uuid,
        result_approved = true, result_approved_by = ${label}, result_approved_at = now(),
        result_posted_at = now(), updated_at = now()
      where fixture_id = ${fx.fixture_id}
    `;
    await tx`update alex.ladder_challenges set awarded = true where fixture_id = ${fx.fixture_id}`;
    await tx`update alex.fixture_schedules set status = 'cancelled', updated_at = now() where fixture_id = ${fx.fixture_id} and status = 'open'`;
  });
  return { success: true };
}

/* ---------- players and the starting order ---------- */

/**
 * Who is on the ladder, in order: data { compId, playerIds: [...] } (top first). Before the first
 * challenge any order goes. After it, the order comes from the results: players already on keep
 * their places (in the order given back), and new ones join at the bottom in the order given.
 * Players with challenges can't be taken off.
 */
export async function setLadderOrder(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  requireLadder(comp);
  const asked = [...new Set((Array.isArray(data.playerIds) ? data.playerIds : []).map((v) => str(v).toLowerCase()).filter(isUuid))];
  const valid = asked.length
    ? new Set((await sql<{ player_id: string }[]>`
        select player_id from alex.players where club_id = ${clubId} and player_id = any(${asked}::uuid[])
      `).map((r) => String(r.player_id)))
    : new Set<string>();
  const ids = asked.filter((id) => valid.has(id));

  await sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    await lockComp(t, comp.competition_id);
    await ensureKnockoutGroup(t, comp);
    const st = await loadState(t, comp);
    const busy = new Set<string>();
    st.challenges.forEach((c) => { busy.add(c.challengerId); busy.add(c.defenderId); });
    const leaving = st.members.filter((m) => !ids.includes(m.playerId) && busy.has(m.playerId));
    if (leaving.length) {
      throw new ApiError(`${leaving.map((m) => m.name).join(", ")} ${leaving.length === 1 ? "has" : "have"} challenges, so can't be taken off the ladder.`, 409);
    }
    // Started: those already on keep their order (their seeds), whatever order they came in, and
    // new players go after them, in the order given.
    let final = ids;
    if (st.challenges.length) {
      const before = bySeed(st.members).map((m) => m.playerId).filter((id) => ids.includes(id));
      final = before.concat(ids.filter((id) => !before.includes(id)));
    }
    await t`
      delete from alex.competition_players
       where competition_id = ${comp.competition_id} and not (player_id = any(${final}::uuid[]))
    `;
    for (let i = 0; i < final.length; i++) {
      await t`
        insert into alex.competition_players (competition_id, player_id, club_id, group_id, seed)
        values (${comp.competition_id}, ${final[i]!}, ${clubId}, ${KO_GROUP_ID}, ${i + 1})
        on conflict (competition_id, player_id) do update set
          group_id = excluded.group_id, seed = excluded.seed, updated_at = now()
      `;
    }
  });
  return { success: true, count: ids.length };
}
