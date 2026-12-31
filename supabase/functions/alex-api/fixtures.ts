// Fixtures: reads, admin edits, fixture generation, bracket feeds, results,
// approvals, scorecard photos (result slips) and breaks.
//
// Results
//   A club admin or approver may enter or change any result; their saves are
//   approved straight away. A connected player may post the result of their
//   own match (when the club allows it); the result waits for approval, and the
//   players can keep editing it until the club's window (hours after the first
//   post) runs out. Unapproved results still count in standings.
// Brackets
//   A knockout result fills the winner/loser into later fixtures whose side
//   slot is 'wo:<code>' / 'lo:<code>'. Clearing or reversing it empties them
//   again (unplayed fixtures only). Once a fed fixture has been played, the
//   result can't be removed and its winner can't change.
// Ladders
//   A ladder's matches are its challenges (stage 'ladder', made with makeChallenge in ladders.ts),
//   so the admin edits here (add, generate, paste, swap) refuse a ladder. Results work as for any
//   match; a ladder match needs a winner. Each fixture carries its challenge as `ladder`.

import {
  type Actor,
  actorLabel,
  isApprover,
  membershipOf,
  requireActor,
  requireApprover,
  requireClubAdmin,
} from "./accounts.ts";
import type { ClubRow } from "./clubs.ts";
import { type CompRow, KO_GROUP_ID, compOut, ensureKnockoutGroup, requireComp, resolveComp } from "./competitions.ts";
import {
  ApiError,
  type Data,
  type Sql,
  bool,
  intOr,
  iso,
  isBracketType,
  isUuid,
  optDate,
  optText,
  parseBestOf,
  str,
  uuidField,
} from "./db.ts";
import {
  BYE_SLOT,
  type GeneratedFixture,
  bestOfKey,
  generateDoubleElim,
  generateKnockout,
  generateRoundRobin,
  loserOf,
  roundKey,
  slotLabel,
  winnerOf,
} from "./engine.ts";
import { checkLadderImpact } from "./ladders.ts";
import {
  SLIP_BUCKET,
  decodeImage,
  download,
  remove,
  signedSlipUrl,
  slipCommittedPath,
  slipPendingPath,
  upload,
} from "./storage.ts";

const SLOT_RE = /^(wo|lo):[A-Za-z0-9-]{1,20}$/;
const ROUND_RE = /^[A-Za-z0-9][A-Za-z0-9 -]{0,19}$/;

type FixtureCore = {
  fixture_id: string;
  club_id: string;
  competition_id: string;
  group_id: string | null;
  stage: string;
  round_label: string;
  player_a_id: string | null;
  player_b_id: string | null;
  slot_a: string | null;
  slot_b: string | null;
  score_a: number | null;
  score_b: number | null;
  best_of: number;
  sort_order: number;
  result_entered_by: string | null;
  result_posted_at: string | Date | null;
  result_approved: boolean;
  result_approved_by: string | null;
  result_slip_path: string | null;
};

async function loadFixture(sql: Sql, clubId: string, fixtureId: unknown): Promise<FixtureCore> {
  const id = str(fixtureId);
  if (!isUuid(id)) throw new ApiError("fixtureId is required");
  const rows = await sql<FixtureCore[]>`
    select fixture_id, club_id, competition_id, group_id, stage, round_label,
           player_a_id, player_b_id, slot_a, slot_b, score_a, score_b, best_of, sort_order,
           result_entered_by, result_posted_at, result_approved, result_approved_by, result_slip_path
      from alex.fixtures where club_id = ${clubId} and fixture_id = ${id}
  `;
  if (!rows[0]) throw new ApiError("Fixture not found", 404);
  return rows[0];
}

/** A match time on the hour ("19:00" or 19), or null. */
function optHour(v: unknown): string | null {
  const t = str(v);
  if (!t) return null;
  const m = t.match(/^(\d{1,2})(?::00)?$/);
  const h = m ? Number(m[1]) : NaN;
  if (!(h >= 0 && h <= 23)) throw new ApiError("Match time must be on the hour, 00:00 to 23:00");
  return `${String(h).padStart(2, "0")}:00`;
}

/* ---------- reads ---------- */

type FixtureRow = FixtureCore & {
  round_name: string | null;
  player_a_name: string | null;
  player_b_name: string | null;
  match_date: string | null;
  match_time: string | null;
  result_approved_at: string | Date | null;
  break_count: number;
  schedule_status: string | null;
  schedule_last_by: string | null;
  ladder_play_by: string | null;
  ladder_challenger_pos: number | null;
  ladder_defender_pos: number | null;
  ladder_awarded: boolean | null;
};

/** Find a time, for badges: open (with whose turn it is) or agreed; no times. */
function scheduleOut(r: FixtureRow) {
  if (!r.schedule_status || r.schedule_status === "cancelled") return null;
  const turnPlayerId = r.schedule_status === "open" && r.schedule_last_by
    ? (r.schedule_last_by === r.player_a_id ? r.player_b_id : r.player_a_id) || ""
    : "";
  return { status: r.schedule_status, turnPlayerId };
}

function fixtureOut(r: FixtureRow) {
  const scored = r.score_a != null && r.score_b != null;
  return {
    fixtureId: r.fixture_id,
    compId: r.competition_id,
    groupId: r.group_id || "",
    stage: r.stage,
    roundLabel: r.round_label,
    roundName: r.round_name || "",
    playerAId: r.player_a_id || "",
    playerBId: r.player_b_id || "",
    slotA: r.slot_a || "",
    slotB: r.slot_b || "",
    playerAName: r.player_a_name || slotLabel(r.slot_a),
    playerBName: r.player_b_name || slotLabel(r.slot_b),
    isBye: r.slot_b === BYE_SLOT,
    matchDate: r.match_date || "",
    matchTime: r.match_time || "",
    schedule: scheduleOut(r),
    scoreA: r.score_a,
    scoreB: r.score_b,
    bestOf: r.best_of,
    sortOrder: r.sort_order,
    resultEnteredBy: scored ? r.result_entered_by || "" : "",
    resultPostedAt: scored ? iso(r.result_posted_at) : null,
    resultApproved: scored ? r.result_approved !== false : true,
    resultApprovedBy: scored && r.result_approved ? r.result_approved_by || "" : "",
    resultApprovedAt: scored && r.result_approved ? iso(r.result_approved_at) : null,
    hasSlip: !!r.result_slip_path,
    breakCount: r.break_count,
    // A ladder challenge (player A challenged player B): positions as when it was made.
    ladder: r.stage === "ladder" && r.ladder_play_by
      ? {
        playBy: r.ladder_play_by,
        challengerPos: r.ladder_challenger_pos,
        defenderPos: r.ladder_defender_pos,
        awarded: scored && !!r.ladder_awarded,
      }
      : null,
  };
}


async function fixtureRows(sql: Sql, clubId: string, where: { compId?: string; fixtureId?: string; pending?: boolean }) {
  return await sql<(FixtureRow & { competition_name?: string })[]>`
    select f.fixture_id, f.club_id, f.competition_id, f.group_id, f.stage, f.round_label, f.round_name,
           f.player_a_id, f.player_b_id, f.slot_a, f.slot_b,
           pa.player_name as player_a_name, pb.player_name as player_b_name,
           to_char(f.match_date, 'YYYY-MM-DD') as match_date,
           to_char(f.match_time, 'HH24:MI') as match_time,
           s.status as schedule_status, s.turns -> -1 ->> 'playerId' as schedule_last_by,
           f.score_a, f.score_b, f.best_of, f.sort_order,
           f.result_entered_by, f.result_posted_at, f.result_approved, f.result_approved_by,
           f.result_approved_at, f.result_slip_path,
           (select count(*)::int from alex.breaks b where b.fixture_id = f.fixture_id) as break_count,
           c.name as competition_name,
           to_char(lc.play_by, 'YYYY-MM-DD') as ladder_play_by, lc.challenger_pos as ladder_challenger_pos,
           lc.defender_pos as ladder_defender_pos, lc.awarded as ladder_awarded
      from alex.fixtures f
      join alex.competitions c on c.competition_id = f.competition_id
      left join alex.players pa on pa.player_id = f.player_a_id
      left join alex.players pb on pb.player_id = f.player_b_id
      left join alex.fixture_schedules s on s.fixture_id = f.fixture_id
      left join alex.ladder_challenges lc on lc.fixture_id = f.fixture_id
     where f.club_id = ${clubId}
       and (${where.compId ?? null}::uuid is null or f.competition_id = ${where.compId ?? null}::uuid)
       and (${where.fixtureId ?? null}::uuid is null or f.fixture_id = ${where.fixtureId ?? null}::uuid)
       and (${where.pending === true} = false or (f.result_approved = false and f.score_a is not null))
     order by f.sort_order, f.round_label, f.created_at
  `;
}

/**
 * Every handicap of one game type in the club, per player, newest first, and today's date (the
 * database's), so a fixture can show the handicap in force on its match date.
 */
async function handicapHistory(sql: Sql, clubId: string, game: string) {
  const rows = await sql<{ player_id: string; handicap: number; effective_date: string; today: string }[]>`
    select player_id, handicap, to_char(effective_date, 'YYYY-MM-DD') as effective_date,
           to_char(current_date, 'YYYY-MM-DD') as today
      from alex.handicaps
     where club_id = ${clubId} and game_type = ${game}
     order by player_id, effective_date desc
  `;
  const byPlayer = new Map<string, { date: string; value: number }[]>();
  for (const r of rows) {
    const list = byPlayer.get(r.player_id) ?? [];
    list.push({ date: r.effective_date, value: r.handicap });
    byPlayer.set(r.player_id, list);
  }
  const today = rows[0]?.today ?? new Date().toISOString().slice(0, 10);
  /** The handicap in force on a date (YYYY-MM-DD; today when empty), or null when there is none. */
  const on = (playerId: string | null, date: string | null) => {
    if (!playerId) return null;
    const d = date || today;
    for (const h of byPlayer.get(playerId) ?? []) if (h.date <= d) return h.value;
    return null;
  };
  return { byPlayer, on };
}

export async function getFixtures(sql: Sql, clubId: string, params: URLSearchParams) {
  const comp = await resolveComp(sql, clubId, params.get("comp"), params.get("competitionType"));
  if (!comp) return { success: true, competition: null, groups: [], fixtures: [] };
  const [rows, groups, history] = await Promise.all([
    fixtureRows(sql, clubId, { compId: comp.competition_id }),
    sql<{ group_id: string; name: string; display_order: number }[]>`
      select group_id, name, display_order from alex.competition_groups
       where competition_id = ${comp.competition_id} order by display_order, group_id
    `,
    comp.use_handicaps ? handicapHistory(sql, clubId, comp.game_type) : Promise.resolve(null),
  ]);
  // In a handicapped competition each fixture carries both sides' handicaps as on its match date
  // (today when it has none); `handicaps` is everyone's handicap today.
  let handicaps: Record<string, number> | null = null;
  if (history) {
    handicaps = {};
    for (const pid of history.byPlayer.keys()) {
      const v = history.on(pid, null);
      if (v !== null) handicaps[pid] = v;
    }
  }
  return {
    success: true,
    competition: compOut(comp),
    groups: groups.map((g) => ({ groupId: g.group_id, name: g.name, displayOrder: g.display_order })),
    fixtures: rows.map((r) => {
      const out = fixtureOut(r);
      return history
        ? { ...out, handicapA: history.on(r.player_a_id, r.match_date), handicapB: history.on(r.player_b_id, r.match_date) }
        : out;
    }),
    handicaps,
  };
}

/** Fixtures of one player across the club's competitions that aren't archived. */
export async function getPlayerFixtures(sql: Sql, clubId: string, params: URLSearchParams) {
  const playerId = str(params.get("playerId"));
  if (!isUuid(playerId)) throw new ApiError("playerId is required");
  const rows = await sql<(FixtureRow & { competition_name: string })[]>`
    select f.fixture_id, f.club_id, f.competition_id, f.group_id, f.stage, f.round_label, f.round_name,
           f.player_a_id, f.player_b_id, f.slot_a, f.slot_b,
           pa.player_name as player_a_name, pb.player_name as player_b_name,
           to_char(f.match_date, 'YYYY-MM-DD') as match_date,
           to_char(f.match_time, 'HH24:MI') as match_time,
           s.status as schedule_status, s.turns -> -1 ->> 'playerId' as schedule_last_by,
           f.score_a, f.score_b, f.best_of, f.sort_order,
           f.result_entered_by, f.result_posted_at, f.result_approved, f.result_approved_by,
           f.result_approved_at, f.result_slip_path,
           (select count(*)::int from alex.breaks b where b.fixture_id = f.fixture_id) as break_count,
           c.name as competition_name,
           to_char(lc.play_by, 'YYYY-MM-DD') as ladder_play_by, lc.challenger_pos as ladder_challenger_pos,
           lc.defender_pos as ladder_defender_pos, lc.awarded as ladder_awarded
      from alex.fixtures f
      join alex.competitions c on c.competition_id = f.competition_id
      left join alex.players pa on pa.player_id = f.player_a_id
      left join alex.players pb on pb.player_id = f.player_b_id
      left join alex.fixture_schedules s on s.fixture_id = f.fixture_id
      left join alex.ladder_challenges lc on lc.fixture_id = f.fixture_id
     where f.club_id = ${clubId}
       and c.archived_at is null
       and (f.player_a_id = ${playerId} or f.player_b_id = ${playerId})
     order by f.match_date nulls last, c.name, f.sort_order
  `;
  return {
    success: true,
    playerId,
    fixtures: rows.map((r) => ({ ...fixtureOut(r), compName: r.competition_name })),
  };
}

/* ---------- bracket feeds ---------- */

function winnerLoser(fx: FixtureCore, sa: number | null, sb: number | null) {
  if (sa == null || sb == null || sa === sb) return null;
  if (!fx.player_a_id || !fx.player_b_id) return null;
  return sa > sb
    ? { winnerId: fx.player_a_id, loserId: fx.player_b_id }
    : { winnerId: fx.player_b_id, loserId: fx.player_a_id };
}

async function syncBracket(sql: Sql, fx: FixtureCore, nextA: number | null, nextB: number | null) {
  if (fx.stage !== "knockout" || !fx.round_label) return;
  const wo = winnerOf(fx.round_label);
  const lo = loserOf(fx.round_label);
  const prev = winnerLoser(fx, fx.score_a, fx.score_b);
  const next = winnerLoser(fx, nextA, nextB);
  if (prev && (!next || prev.winnerId !== next.winnerId)) {
    for (const side of ["a", "b"] as const) {
      const slotCol = sql(`slot_${side}`);
      const playerCol = sql(`player_${side}_id`);
      // The player taken out of a fed match loses any breaks recorded for them on it.
      await sql`
        delete from alex.breaks
         where fixture_id in (
                 select fixture_id from alex.fixtures
                  where competition_id = ${fx.competition_id} and fixture_id <> ${fx.fixture_id}
                    and ${slotCol} in (${wo}, ${lo}) and score_a is null and ${playerCol} is not null)
           and player_id in (
                 select ${playerCol} from alex.fixtures
                  where competition_id = ${fx.competition_id} and fixture_id <> ${fx.fixture_id}
                    and ${slotCol} in (${wo}, ${lo}) and score_a is null and ${playerCol} is not null)
      `;
      await sql`
        update alex.fixtures set ${playerCol} = null, updated_at = now()
         where competition_id = ${fx.competition_id} and fixture_id <> ${fx.fixture_id}
           and ${slotCol} in (${wo}, ${lo}) and score_a is null
      `;
    }
  }
  if (next) {
    for (const side of ["a", "b"] as const) {
      const slotCol = sql(`slot_${side}`);
      const playerCol = sql(`player_${side}_id`);
      await sql`
        update alex.fixtures
           set ${playerCol} = case when ${slotCol} = ${wo} then ${next.winnerId}::uuid else ${next.loserId}::uuid end,
               updated_at = now()
         where competition_id = ${fx.competition_id} and fixture_id <> ${fx.fixture_id}
           and ${slotCol} in (${wo}, ${lo}) and score_a is null
      `;
    }
  }
}

/** Error text when a knockout result change would undo a later match already played; else null. */
async function laterRoundLock(sql: Sql, fx: FixtureCore, nextA: number | null, nextB: number | null) {
  if (fx.stage !== "knockout" || fx.score_a == null || fx.score_b == null) return null;
  const prev = winnerLoser(fx, fx.score_a, fx.score_b);
  if (!prev) return null;
  const next = winnerLoser(fx, nextA, nextB);
  if (next && next.winnerId === prev.winnerId) return null;
  const wo = winnerOf(fx.round_label);
  const lo = loserOf(fx.round_label);
  const rows = await sql<{ round_label: string }[]>`
    select round_label from alex.fixtures
     where competition_id = ${fx.competition_id} and fixture_id <> ${fx.fixture_id}
       and score_a is not null
       and (slot_a in (${wo}, ${lo}) or slot_b in (${wo}, ${lo}))
     limit 1
  `;
  if (!rows.length) return null;
  const what = next ? "change the winner of this match" : "remove this result";
  return `Can't ${what}: ${rows[0]!.round_label}, which it feeds, has already been played. Remove that result first.`;
}

/* ---------- admin: fixtures ---------- */

/**
 * Fill the wo:/lo: sides of an unplayed fixture whose feeding match already has a winner, so a
 * playoff added (or re-pointed) after that match was played still gets its players.
 */
/**
 * A bye's player goes straight through, as the draw generator does: the unplayed match waiting on
 * "Winner of <code>" gets them as a placed player (feedback-2026-12-16 item 6, a draw match added by hand).
 */
async function carryBye(sql: Sql, compId: string, code: string, playerId: string) {
  for (const side of ["a", "b"] as const) {
    const player = sql(`player_${side}_id`);
    const slot = sql(`slot_${side}`);
    await sql`
      update alex.fixtures set ${player} = ${playerId}, ${slot} = null, updated_at = now()
       where competition_id = ${compId} and ${slot} = ${"wo:" + code} and score_a is null
    `;
  }
}

async function fillFromFeeders(sql: Sql, compId: string, fixtureId: string) {
  const rows = await sql<{ slot_a: string | null; slot_b: string | null; score_a: number | null }[]>`
    select slot_a, slot_b, score_a from alex.fixtures where fixture_id = ${fixtureId}
  `;
  const fx = rows[0];
  if (!fx || fx.score_a != null) return;
  for (const side of ["a", "b"] as const) {
    const slot = side === "a" ? fx.slot_a : fx.slot_b;
    if (!slot || !SLOT_RE.test(slot)) continue;
    const feeders = await sql<{ player_a_id: string | null; player_b_id: string | null; score_a: number | null; score_b: number | null }[]>`
      select player_a_id, player_b_id, score_a, score_b from alex.fixtures
       where competition_id = ${compId} and round_label = ${slot.slice(3)} and fixture_id <> ${fixtureId}
       limit 1
    `;
    const f = feeders[0];
    let playerId: string | null = null;
    if (f && f.score_a != null && f.score_b != null && f.score_a !== f.score_b && f.player_a_id && f.player_b_id) {
      const aWon = f.score_a > f.score_b;
      playerId = slot.startsWith("wo:") === aWon ? f.player_a_id : f.player_b_id;
    }
    const col = sql(`player_${side}_id`);
    await sql`update alex.fixtures set ${col} = ${playerId} where fixture_id = ${fixtureId}`;
  }
}

function parseSide(data: Data, side: "A" | "B", clubPlayers: Set<string>) {
  const playerId = str(data[`player${side}Id`]) || null;
  const slot = str(data[`slot${side}`]) || null;
  if (playerId && !clubPlayers.has(playerId)) throw new ApiError(`Player ${side} is not in this club`);
  if (slot && !(SLOT_RE.test(slot) || (side === "B" && slot === BYE_SLOT))) {
    throw new ApiError(`Side ${side} placeholder must look like wo:QF1 or lo:L16-2${side === "B" ? ", or bye" : ""}`);
  }
  if (slot === BYE_SLOT && playerId) throw new ApiError("A bye side can't have a player");
  if (!playerId && !slot) throw new ApiError(`Choose player ${side}`);
  return { playerId, slot };
}

/** A ladder's matches are its challenges: the admin fixture edits refuse it. */
function refuseLadder(comp: CompRow) {
  if (comp.competition_type === "ladder") {
    throw new ApiError("A ladder's matches are its challenges: players make them from the ladder on Standings.", 409);
  }
}

export async function upsertFixture(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  refuseLadder(comp);
  const fixtureId = str(data.fixtureId);
  const bracket = isBracketType(comp.competition_type);
  const stage = bracket ? "knockout" : "group";
  const groupId = bracket ? KO_GROUP_ID : str(data.groupId);
  if (bracket) await ensureKnockoutGroup(sql, comp);
  const groups = await sql`
    select 1 from alex.competition_groups where competition_id = ${comp.competition_id} and group_id = ${groupId}
  `;
  if (!groups.length) throw new ApiError("Choose a group for this fixture");
  const roundLabel = str(data.roundLabel);
  if (!ROUND_RE.test(roundLabel)) throw new ApiError("Round must be up to 20 letters, digits, spaces or hyphens");
  const players = await sql<{ player_id: string }[]>`select player_id from alex.players where club_id = ${clubId}`;
  const ids = new Set(players.map((p) => String(p.player_id)));
  const a = parseSide(data, "A", ids);
  const b = parseSide(data, "B", ids);
  if (a.playerId && a.playerId === b.playerId) throw new ApiError("Choose two different players");
  if (!bracket && b.slot === BYE_SLOT) {
    throw new ApiError("A league has no bye fixtures: whoever has no match that week sits out.");
  }
  if (bracket && b.slot === BYE_SLOT) {
    // A bye has no loser: refuse it where a losers-side match waits on this one's loser.
    const waiting = await sql<{ round_label: string }[]>`
      select round_label from alex.fixtures
       where competition_id = ${comp.competition_id} and (slot_a = ${"lo:" + roundLabel} or slot_b = ${"lo:" + roundLabel})
         and fixture_id <> ${fixtureId || "00000000-0000-0000-0000-000000000000"}
       limit 1
    `;
    if (waiting[0]) {
      throw new ApiError(`${waiting[0].round_label} waits for the loser of ${roundLabel}, so ${roundLabel} can't be a bye.`, 409);
    }
  }
  const bestOf = parseBestOf(data.bestOf, roundBestOf(comp, roundLabel, stage));
  if (bestOf === null) throw new ApiError("Best of must be an odd number from 1 to 25");
  const fields = {
    group_id: groupId,
    stage,
    round_label: roundLabel,
    round_name: optText(data.roundName, 60),
    player_a_id: a.playerId,
    slot_a: a.slot,
    player_b_id: b.playerId,
    slot_b: b.slot,
    match_date: optDate(data.matchDate, "Match date"),
    match_time: optHour(data.matchTime),
    best_of: bestOf,
  };
  try {
    if (fixtureId) {
      const prior = await loadFixture(sql, clubId, fixtureId);
      if (prior.competition_id !== comp.competition_id) throw new ApiError("Fixture not found", 404);
      const pairingChanged = prior.player_a_id !== a.playerId || prior.player_b_id !== b.playerId ||
        prior.round_label !== roundLabel;
      if (pairingChanged && prior.score_a != null) {
        throw new ApiError("Clear this fixture's result before changing its players or round.", 409);
      }
      // A played match keeps the length it was played over (feedback 2026-12-17).
      if (prior.score_a != null) {
        if (data.bestOf != null && data.bestOf !== "" && fields.best_of !== prior.best_of) {
          throw new ApiError("This match has a result, so its best of can't change. Clear the result first.", 409);
        }
        fields.best_of = prior.best_of;
      }
      const sortOrder = intOr(data.sortOrder, prior.sort_order, -100000, 100000, "Order");
      await sql`
        update alex.fixtures set ${sql({ ...fields, sort_order: sortOrder })}, updated_at = now()
         where fixture_id = ${prior.fixture_id}
      `;
      if (bracket) await fillFromFeeders(sql, comp.competition_id, prior.fixture_id);
      if (bracket && b.slot === BYE_SLOT && a.playerId) await carryBye(sql, comp.competition_id, roundLabel, a.playerId);
      return { success: true, fixtureId: prior.fixture_id };
    }
    const maxRows = await sql<{ m: number }[]>`
      select coalesce(max(sort_order), 0)::int as m from alex.fixtures where competition_id = ${comp.competition_id}
    `;
    const sortOrder = intOr(data.sortOrder, (maxRows[0]?.m || 0) + 1, -100000, 100000, "Order");
    const inserted = await sql<{ fixture_id: string }[]>`
      insert into alex.fixtures ${sql({
        club_id: clubId,
        competition_id: comp.competition_id,
        ...fields,
        sort_order: sortOrder,
      })} returning fixture_id
    `;
    if (bracket) await fillFromFeeders(sql, comp.competition_id, inserted[0]!.fixture_id);
    if (bracket && b.slot === BYE_SLOT && a.playerId) await carryBye(sql, comp.competition_id, roundLabel, a.playerId);
    return { success: true, fixtureId: inserted[0]!.fixture_id, created: true };
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      throw new ApiError(`There is already a ${roundLabel} match in this draw.`, 409);
    }
    throw err;
  }
}

export async function deleteFixture(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const fx = await loadFixture(sql, clubId, data.fixtureId);
  // A match with a result can't be deleted: clear the result first (feedback 2026-12-17).
  if (fx.score_a != null) throw new ApiError("This match has a result, so it can't be deleted. Clear the result on the Fixtures page first.", 409);
  const locked = await laterRoundLock(sql, fx, null, null);
  if (locked) throw new ApiError(locked, 409);
  const isBye = fx.slot_a === BYE_SLOT || fx.slot_b === BYE_SLOT;
  // A match a later match waits on ("Winner of" / "Loser of" it) can't be deleted; byes still can
  // (feedback-2026-12-19 item 4).
  if (!isBye && fx.round_label) {
    const wo = winnerOf(fx.round_label);
    const lo = loserOf(fx.round_label);
    const fed = await sql<{ round_label: string; slot_a: string | null; slot_b: string | null }[]>`
      select round_label, slot_a, slot_b from alex.fixtures
       where competition_id = ${fx.competition_id} and fixture_id <> ${fx.fixture_id}
         and (slot_a in (${wo}, ${lo}) or slot_b in (${wo}, ${lo}))
       order by sort_order limit 1
    `;
    if (fed.length) {
      const f = fed[0]!;
      const what = f.slot_a === wo || f.slot_b === wo ? "winner" : "loser";
      throw new ApiError(`${f.round_label} waits for the ${what} of this match, so it can't be deleted.`, 409);
    }
  }
  // A bye in a draw put its player straight into a later match: that place goes back to
  // "winner of <code>", so Add match can put the match back (feedback 2026-12-17).
  const byePlayer = fx.slot_b === BYE_SLOT ? fx.player_a_id : fx.slot_a === BYE_SLOT ? fx.player_b_id : null;
  const carried: { fixture_id: string; side: "a" | "b" }[] = [];
  if (byePlayer && !/^CP-/i.test(fx.round_label || "")) {
    const typeRows = await sql<{ competition_type: string }[]>`
      select competition_type from alex.competitions where competition_id = ${fx.competition_id}
    `;
    const type = typeRows[0]?.competition_type || "";
    const byeRound = roundKey(fx.round_label, fx.stage, type);
    const later = await sql<{ fixture_id: string; round_label: string; stage: string; player_a_id: string | null; player_b_id: string | null; slot_a: string | null; slot_b: string | null; score_a: number | null }[]>`
      select fixture_id, round_label, stage, player_a_id, player_b_id, slot_a, slot_b, score_a from alex.fixtures
       where competition_id = ${fx.competition_id} and fixture_id <> ${fx.fixture_id}
         and round_label not ilike 'CP-%' and round_label <> ${fx.round_label}
         and ((player_a_id = ${byePlayer} and slot_a is null) or (player_b_id = ${byePlayer} and slot_b is null))
    `;
    for (const f of later) {
      if (roundKey(f.round_label, f.stage, type) === byeRound) continue;   // another first-round match, not the bye's carry
      if (f.score_a != null) throw new ApiError(`${f.round_label} has been played with this bye's player in it, so the bye can't be deleted.`, 409);
      carried.push({ fixture_id: f.fixture_id, side: f.player_a_id === byePlayer && !f.slot_a ? "a" : "b" });
    }
  }
  await sql.begin(async (tx) => {
    for (const c of carried) {
      const player = tx(`player_${c.side}_id`);
      const slot = tx(`slot_${c.side}`);
      await tx`update alex.fixtures set ${player} = null, ${slot} = ${"wo:" + fx.round_label}, updated_at = now() where fixture_id = ${c.fixture_id}`;
      await tx`update alex.fixture_schedules set status = 'cancelled', updated_at = now() where fixture_id = ${c.fixture_id} and status = 'open'`;
    }
    await tx`delete from alex.fixtures where fixture_id = ${fx.fixture_id}`;
  });
  await remove(SLIP_BUCKET, [
    fx.result_slip_path,
    slipPendingPath(clubId, fx.fixture_id),
    slipCommittedPath(clubId, fx.fixture_id),
  ]).catch(() => {});
  return { success: true };
}

/**
 * Replace or swap a player in a fixture (feedback-2026-12-16 item 5), from the competition's Fixtures tab.
 * data: { compId, fixtureId, side: 'a'|'b', playerId, withFixtureId? }
 *
 * Draw (knockout, double elimination): a player's direct placements (a first-round match, plus the
 * next-round place a bye puts them in) move together. If playerId is placed in the draw, the two
 * swap everywhere they are placed; otherwise playerId takes the side's player's places. Playoff
 * matches (CP-n) are left alone. League: with withFixtureId, the side's player and playerId swap
 * between the two matches; without, playerId takes the side in this match only (refused if they
 * already have a match in that week and group).
 * Sides filled from another match (wo:/lo:) or a bye can't be changed. A match with a result
 * can't change. Open Find a time schedules on changed matches are stopped.
 */
export async function swapFixturePlayer(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  refuseLadder(comp);
  const fx = await loadFixture(sql, clubId, data.fixtureId);
  if (fx.competition_id !== comp.competition_id) throw new ApiError("Fixture not found", 404);
  const side = str(data.side).toLowerCase();
  if (side !== "a" && side !== "b") throw new ApiError("side must be a or b");
  const slot = side === "a" ? fx.slot_a : fx.slot_b;
  if (slot === BYE_SLOT) throw new ApiError("That side is a bye.");
  if (slot) throw new ApiError("That side is filled from another match's result, so it can't be changed here.");
  const from = (side === "a" ? fx.player_a_id : fx.player_b_id) || null;
  const to = str(data.playerId);
  if (!isUuid(to)) throw new ApiError("playerId is required");
  if (from === to) return { success: true, changed: 0 };

  const names = new Map<string, string>();
  const people = await sql<{ player_id: string; player_name: string }[]>`
    select player_id, player_name from alex.players where club_id = ${clubId}
  `;
  people.forEach((p) => names.set(String(p.player_id), p.player_name));
  const nameOf = (id: string | null) => (id && names.get(id)) || "That player";
  const inComp = await sql`
    select 1 from alex.competition_players where competition_id = ${comp.competition_id} and player_id = ${to}
  `;
  if (!inComp.length) throw new ApiError(`${nameOf(to)} isn't playing in this competition: add them on the Players tab first.`);

  type Row = Pick<FixtureCore, "fixture_id" | "group_id" | "round_label" | "player_a_id" | "player_b_id" | "slot_a" | "slot_b" | "score_a">;
  const rows = await sql<Row[]>`
    select fixture_id, group_id, round_label, player_a_id, player_b_id, slot_a, slot_b, score_a
      from alex.fixtures where competition_id = ${comp.competition_id}
  `;
  const isPlayoff = (f: Row) => /^CP-/i.test(f.round_label || "");
  // New sides, by fixture: { a?, b? } (undefined = unchanged).
  const next = new Map<string, { a?: string | null; b?: string | null }>();
  const set = (f: Row, s: "a" | "b", v: string | null) => {
    const n = next.get(f.fixture_id) || {};
    n[s] = v;
    next.set(f.fixture_id, n);
  };

  if (isBracketType(comp.competition_type)) {
    for (const f of rows) {
      if (isPlayoff(f)) continue;
      for (const s of ["a", "b"] as const) {
        if (s === "a" ? f.slot_a : f.slot_b) continue;   // fed from a result, or a bye
        const pid = (s === "a" ? f.player_a_id : f.player_b_id) || null;
        if (from && pid === from) set(f, s, to);
        else if (pid === to) set(f, s, from);
      }
    }
    set(fx as unknown as Row, side, to);
  } else {
    const withId = str(data.withFixtureId);
    if (withId) {
      const other = rows.find((f) => f.fixture_id === withId);
      if (!other) throw new ApiError("That match isn't in this competition.", 404);
      if (other.round_label !== fx.round_label || other.group_id !== fx.group_id) {
        throw new ApiError("Swap only with a match in the same week and group.", 409);
      }
      const s = !other.slot_a && other.player_a_id === to ? "a" : !other.slot_b && other.player_b_id === to ? "b" : "";
      if (!s) throw new ApiError(`${nameOf(to)} isn't in that match.`);
      if (!from) throw new ApiError("Choose a player for this side first.");
      if (other.fixture_id === fx.fixture_id) {
        set(other, "a", other.player_b_id); set(other, "b", other.player_a_id);
      } else {
        set(fx as unknown as Row, side, to);
        set(other, s, from);
      }
    } else {
      const busy = rows.find((f) => f.fixture_id !== fx.fixture_id && f.round_label === fx.round_label &&
        f.group_id === fx.group_id && (f.player_a_id === to || f.player_b_id === to));
      if (busy) throw new ApiError(`${nameOf(to)} already has a match that week: choose them under Swap with instead.`, 409);
      set(fx as unknown as Row, side, to);
    }
  }

  // Check every changed match before writing any.
  const byId = new Map(rows.map((f) => [f.fixture_id, f]));
  const writes: { id: string; a: string | null; b: string | null }[] = [];
  for (const [id, n] of next) {
    const f = byId.get(id)!;
    const a = n.a !== undefined ? n.a : f.player_a_id;
    const b = n.b !== undefined ? n.b : f.player_b_id;
    if (a === f.player_a_id && b === f.player_b_id) continue;
    if (f.score_a != null) {
      const round = /^\d+$/.test(f.round_label) ? `Week ${f.round_label}` : f.round_label;
      throw new ApiError(`${round} (${nameOf(f.player_a_id)} v ${nameOf(f.player_b_id)}) has a result, so its players can't change.`, 409);
    }
    if (a && a === b) throw new ApiError(`That would put ${nameOf(a)} against themselves.`, 409);
    writes.push({ id, a, b });
  }
  await sql.begin(async (tx) => {
    for (const w of writes) {
      await tx`update alex.fixtures set player_a_id = ${w.a}, player_b_id = ${w.b}, updated_at = now() where fixture_id = ${w.id}`;
      await tx`
        update alex.fixture_schedules set status = 'cancelled', updated_at = now()
         where fixture_id = ${w.id} and status = 'open'
      `;
    }
  });
  return { success: true, changed: writes.length };
}

/**
 * Swap two places of a draw round (feedback-2026-12-19 item 5), from the competition's Fixtures tab.
 * data: { compId, fixtureId, side: 'a'|'b', withFixtureId, withSide: 'a'|'b' }
 * Both sides must be filled from another match ("Winner of" / "Loser of": a wo:/lo: slot), in
 * matches of the same round (roundKey) with no result, neither a playoff. Each place moves whole:
 * its slot and whoever is already in it. Open Find a time schedules on both matches are stopped.
 */
export async function swapFixturePlace(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  if (!isBracketType(comp.competition_type)) throw new ApiError("Places can only be swapped in a draw.");
  const sideOf = (v: unknown) => {
    const s = str(v).toLowerCase();
    if (s !== "a" && s !== "b") throw new ApiError("side must be a or b");
    return s as "a" | "b";
  };
  const side = sideOf(data.side);
  const withSide = sideOf(data.withSide);
  const fx = await loadFixture(sql, clubId, data.fixtureId);
  const other = await loadFixture(sql, clubId, data.withFixtureId);
  if (fx.competition_id !== comp.competition_id || other.competition_id !== comp.competition_id) {
    throw new ApiError("Fixture not found", 404);
  }
  if (fx.fixture_id === other.fixture_id && side === withSide) return { success: true, changed: 0 };
  for (const f of [fx, other]) {
    if (/^CP-/i.test(f.round_label || "")) throw new ApiError("Playoff matches can't swap places.", 409);
    if (f.score_a != null) throw new ApiError(`${f.round_label} has a result, so its places can't change.`, 409);
  }
  const type = comp.competition_type;
  if (roundKey(fx.round_label, fx.stage, type) !== roundKey(other.round_label, other.stage, type)) {
    throw new ApiError("Swap only with a place in the same round.", 409);
  }
  const slotA = side === "a" ? fx.slot_a : fx.slot_b;
  const slotB = withSide === "a" ? other.slot_a : other.slot_b;
  const fed = (s: string | null) => !!s && (s.startsWith("wo:") || s.startsWith("lo:"));
  if (!fed(slotA) || !fed(slotB)) {
    throw new ApiError("Only places filled from another match (Winner of / Loser of) can be swapped here.");
  }
  const playerA = (side === "a" ? fx.player_a_id : fx.player_b_id) || null;
  const playerB = (withSide === "a" ? other.player_a_id : other.player_b_id) || null;
  await sql.begin(async (tx) => {
    if (fx.fixture_id === other.fixture_id) {
      await tx`update alex.fixtures set slot_a = slot_b, slot_b = slot_a, player_a_id = player_b_id, player_b_id = player_a_id, updated_at = now() where fixture_id = ${fx.fixture_id}`;
    } else {
      const put = async (id: string, s: "a" | "b", slot: string | null, player: string | null) => {
        const slotCol = tx(`slot_${s}`);
        const playerCol = tx(`player_${s}_id`);
        await tx`update alex.fixtures set ${slotCol} = ${slot}, ${playerCol} = ${player}, updated_at = now() where fixture_id = ${id}`;
      };
      await put(fx.fixture_id, side, slotB, playerB);
      await put(other.fixture_id, withSide, slotA, playerA);
    }
    await tx`
      update alex.fixture_schedules set status = 'cancelled', updated_at = now()
       where fixture_id in (${fx.fixture_id}, ${other.fixture_id}) and status = 'open'
    `;
  });
  return { success: true, changed: fx.fixture_id === other.fixture_id ? 1 : 2 };
}

/**
 * A round's best of (feedback-2026-12-16 item 7), from the competition's Fixtures tab.
 * data: { compId, roundKey, bestOf } (bestOf '' clears it: the round follows the competition's).
 * Saved on the competition for generating; the round's unplayed matches that still had the round's
 * previous best of take the new one, so a match given its own best of keeps it.
 */
export async function setRoundBestOf(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  const key = str(data.roundKey);
  if (!/^[A-Za-z0-9 -]{1,24}$/.test(key)) throw new ApiError("roundKey is required");
  const clear = data.bestOf === "" || data.bestOf == null;
  const bestOf = clear ? null : parseBestOf(data.bestOf, comp.best_of);
  if (!clear && bestOf === null) throw new ApiError("Best of must be an odd number from 1 to 25");
  const map: Record<string, number> = { ...(comp.round_best_of || {}) };
  const was = Number(map[key]) > 0 ? Number(map[key]) : comp.best_of;
  if (clear) delete map[key];
  else map[key] = bestOf!;
  const now = Number(map[key]) > 0 ? Number(map[key]) : comp.best_of;
  let changed = 0;
  await sql.begin(async (tx) => {
    await tx`update alex.competitions set round_best_of = ${tx.json(map as never)}, updated_at = now() where competition_id = ${comp.competition_id}`;
    if (now === was) return;
    const rows = await tx<{ fixture_id: string; round_label: string; stage: string }[]>`
      select fixture_id, round_label, stage from alex.fixtures
       where competition_id = ${comp.competition_id} and score_a is null and best_of = ${was}
    `;
    for (const r of rows) {
      if (bestOfKey(r.round_label, r.stage, comp.competition_type) !== key) continue;
      await tx`update alex.fixtures set best_of = ${now}, updated_at = now() where fixture_id = ${r.fixture_id}`;
      changed++;
    }
  });
  return { success: true, roundBestOf: map, changed };
}

async function hasPlayedFixture(sql: Sql, compId: string) {
  const rows = await sql`select 1 from alex.fixtures where competition_id = ${compId} and score_a is not null limit 1`;
  return rows.length > 0;
}

async function deleteCompFixtures(sql: Sql, clubId: string, compId: string) {
  const rows = await sql<{ fixture_id: string; result_slip_path: string | null }[]>`
    delete from alex.fixtures where competition_id = ${compId} returning fixture_id, result_slip_path
  `;
  const paths: string[] = [];
  for (const r of rows) {
    if (r.result_slip_path) paths.push(r.result_slip_path);
    paths.push(slipPendingPath(clubId, r.fixture_id));
  }
  await remove(SLIP_BUCKET, paths).catch(() => {});
  return rows.length;
}

export async function deleteAllFixtures(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  refuseLadder(comp);
  if (await hasPlayedFixture(sql, comp.competition_id)) {
    throw new ApiError("Can't delete the fixtures: some already have results.", 409);
  }
  const deleted = await deleteCompFixtures(sql, clubId, comp.competition_id);
  return { success: true, deleted };
}

/** A new match's best of: its round's (feedback-2026-12-16 item 7), else the competition's. */
function roundBestOf(comp: CompRow, label: string, stage: string): number {
  const key = bestOfKey(label, stage, comp.competition_type);
  const v = key ? Number((comp.round_best_of || {})[key]) : 0;
  return v > 0 ? v : comp.best_of;
}

function generatedRows(clubId: string, comp: CompRow, list: GeneratedFixture[]) {
  return list.map((f) => ({
    club_id: clubId,
    competition_id: comp.competition_id,
    group_id: f.groupId,
    stage: f.stage,
    round_label: f.roundLabel,
    round_name: f.roundName,
    player_a_id: f.a.playerId,
    slot_a: f.a.slot,
    player_b_id: f.b.playerId,
    slot_b: f.b.slot,
    best_of: roundBestOf(comp, f.roundLabel, f.stage),
    sort_order: f.sortOrder,
  }));
}

export async function generateFixtures(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  refuseLadder(comp);
  const regenerate = bool(data.regenerate);
  const existing = await sql<{ n: number }[]>`
    select count(*)::int as n from alex.fixtures where competition_id = ${comp.competition_id}
  `;
  const existingCount = existing[0]?.n || 0;
  if (existingCount > 0) {
    if (!regenerate) {
      throw new ApiError("This competition already has fixtures. Choose re-generate to replace them.", 409);
    }
    if (await hasPlayedFixture(sql, comp.competition_id)) {
      throw new ApiError("Can't re-generate: some fixtures already have results.", 409);
    }
  }

  let generated: GeneratedFixture[] = [];
  try {
    if (isBracketType(comp.competition_type)) {
      await ensureKnockoutGroup(sql, comp);
      const members = await sql<{ player_id: string; seed: number | null }[]>`
        select cp.player_id, cp.seed from alex.competition_players cp
         where cp.competition_id = ${comp.competition_id} and cp.group_id = ${KO_GROUP_ID}
      `;
      const players = members.map((m) => ({ id: String(m.player_id), seed: m.seed }));
      generated = comp.competition_type === "double-eliminator" ? generateDoubleElim(players) : generateKnockout(players);
    } else {
      const groups = await sql<{ group_id: string }[]>`
        select group_id from alex.competition_groups
         where competition_id = ${comp.competition_id} and group_id <> ${KO_GROUP_ID}
         order by display_order, group_id
      `;
      const members = await sql<{ group_id: string; player_id: string }[]>`
        select group_id, player_id from alex.competition_players where competition_id = ${comp.competition_id}
      `;
      let sortStart = 1;
      for (const g of groups) {
        const ids = members.filter((m) => m.group_id === g.group_id).map((m) => String(m.player_id));
        const rr = generateRoundRobin(g.group_id, ids, sortStart, bool(data.doubleRoundRobin));
        generated = generated.concat(rr);
        sortStart += rr.length + 1;
      }
      if (!generated.length) throw new Error("Add at least two players to a group first.");
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err instanceof Error ? err.message : String(err));
  }

  await sql.begin(async (tx) => {
    if (existingCount > 0) await tx`delete from alex.fixtures where competition_id = ${comp.competition_id}`;
    await tx`insert into alex.fixtures ${tx(generatedRows(clubId, comp, generated))}`;
  });
  return { success: true, created: generated.length, regenerated: existingCount > 0 };
}

/**
 * Add many fixtures from rows of names (the Bulk Fixtures page). Each row:
 * { groupId?, roundLabel, playerA, playerB, matchDate?, bestOf? }. Names must
 * match club players (any case). Nothing is saved if any row is wrong.
 */
export async function bulkAddFixtures(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  refuseLadder(comp);
  const rows = Array.isArray(data.rows) ? data.rows as Data[] : [];
  if (!rows.length) throw new ApiError("Add at least one fixture row");
  if (rows.length > 500) throw new ApiError("Add at most 500 fixtures at a time");
  const bracket = isBracketType(comp.competition_type);
  if (bracket) await ensureKnockoutGroup(sql, comp);
  const [players, groups, maxRows] = await Promise.all([
    sql<{ player_id: string; k: string }[]>`
      select player_id, lower(btrim(player_name)) as k from alex.players where club_id = ${clubId}
    `,
    sql<{ group_id: string; k: string }[]>`
      select group_id, lower(name) as k from alex.competition_groups where competition_id = ${comp.competition_id}
    `,
    sql<{ m: number }[]>`
      select coalesce(max(sort_order), 0)::int as m from alex.fixtures where competition_id = ${comp.competition_id}
    `,
  ]);
  const byName = new Map(players.map((p) => [p.k, String(p.player_id)]));
  const groupIds = new Map<string, string>();
  for (const g of groups) {
    groupIds.set(g.group_id.toLowerCase(), g.group_id);
    groupIds.set(g.k, g.group_id);
  }
  let sortOrder = (maxRows[0]?.m || 0) + 1;
  const errors: string[] = [];
  const out = rows.map((r, i) => {
    const line = `Row ${i + 1}`;
    const pa = byName.get(str(r.playerA).toLowerCase());
    const bye = str(r.playerB).toLowerCase() === "bye";
    if (bye && !bracket) return null;   // a league has no bye fixtures: whoever has no match sits out
    const pb = bye ? null : byName.get(str(r.playerB).toLowerCase());
    if (!pa) errors.push(`${line}: no player called "${str(r.playerA)}"`);
    if (!bye && !pb) errors.push(`${line}: no player called "${str(r.playerB)}"`);
    if (pa && pa === pb) errors.push(`${line}: both players are the same`);
    const groupId = bracket ? KO_GROUP_ID : groupIds.get(str(r.groupId).toLowerCase()) || (groups.length === 1 ? groups[0]!.group_id : "");
    if (!groupId) errors.push(`${line}: unknown group "${str(r.groupId)}"`);
    const roundLabel = str(r.roundLabel);
    if (!ROUND_RE.test(roundLabel)) errors.push(`${line}: round "${roundLabel}" is not valid`);
    let matchDate: string | null = null;
    try {
      matchDate = optDate(r.matchDate);
    } catch {
      errors.push(`${line}: date "${str(r.matchDate)}" is not YYYY-MM-DD`);
    }
    const roundDefault = roundBestOf(comp, roundLabel, bracket ? "knockout" : "group");
    const bestOf = parseBestOf(r.bestOf, roundDefault);
    if (bestOf === null) errors.push(`${line}: best of must be odd, 1 to 25`);
    return {
      club_id: clubId,
      competition_id: comp.competition_id,
      group_id: groupId,
      stage: bracket ? "knockout" : "group",
      round_label: roundLabel,
      player_a_id: pa || null,
      player_b_id: pb || null,
      slot_b: bye ? BYE_SLOT : null,
      match_date: matchDate,
      best_of: bestOf || roundDefault,
      sort_order: sortOrder++,
    };
  });
  if (errors.length) throw new ApiError(errors.slice(0, 12).join("\n"));
  const toInsert = out.filter((f): f is NonNullable<typeof f> => f !== null);
  if (!toInsert.length) return { success: true, created: 0 };
  try {
    await sql`insert into alex.fixtures ${sql(toInsert)}`;
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw new ApiError("A knockout round code is used twice.", 409);
    throw err;
  }
  return { success: true, created: toInsert.length };
}

/* ---------- results ---------- */

type Gate = { privileged: boolean; playerId: string | null };

function windowOpen(club: ClubRow, postedAt: string | Date | null) {
  if (!postedAt) return true;
  const posted = new Date(postedAt as string).getTime();
  return Date.now() < posted + club.result_window_hours * 3600_000;
}

/** Who may change this fixture's result (score, breaks, slip). Throws when not allowed. */
function resultGate(club: ClubRow, actorIn: Actor | null, fx: FixtureCore): Gate {
  const actor = requireActor(actorIn);
  const m = membershipOf(actor, club.club_id);
  if (isApprover(actor, club.club_id)) return { privileged: true, playerId: m?.playerId ?? null };
  if (!m?.playerId || (m.playerId !== fx.player_a_id && m.playerId !== fx.player_b_id)) {
    throw new ApiError("You can only post results for your own matches.", 403);
  }
  if (!club.player_results) {
    throw new ApiError("In this club, results are entered by the club admins and approvers.", 403);
  }
  if (!fx.player_a_id || !fx.player_b_id) throw new ApiError("This match doesn't have both players yet.", 409);
  if (!windowOpen(club, fx.result_posted_at)) {
    throw new ApiError("This result is locked now. Ask a club admin or approver to change it.", 403);
  }
  return { privileged: false, playerId: m.playerId };
}

function parseScores(data: Data, fx: FixtureCore): { sa: number | null; sb: number | null } {
  const blank = (v: unknown) => v === undefined || v === null || v === "";
  if (blank(data.scoreA) && blank(data.scoreB)) return { sa: null, sb: null };
  if (blank(data.scoreA) || blank(data.scoreB)) throw new ApiError("Enter both scores, or clear both");
  const sa = Number(data.scoreA);
  const sb = Number(data.scoreB);
  for (const s of [sa, sb]) {
    if (!Number.isInteger(s) || s < 0 || s > 99) throw new ApiError("Scores must be whole numbers from 0 to 99");
  }
  if (sa + sb > fx.best_of) throw new ApiError(`That's more than ${fx.best_of} frames for a best of ${fx.best_of}`);
  if (fx.stage === "knockout" && sa === sb) throw new ApiError("A knockout match needs a winner");
  if (fx.stage === "ladder" && sa === sb) throw new ApiError("A ladder match needs a winner");
  if (fx.slot_b === BYE_SLOT || !fx.player_a_id || !fx.player_b_id) {
    throw new ApiError("This match doesn't have both players yet.", 409);
  }
  return { sa, sb };
}

/** A ladder result dated into the past can rewrite prizes and challenges: see checkLadderImpact. */
async function ladderGate(sql: Sql, club: ClubRow, fx: FixtureCore, data: Data, sa: number | null, sb: number | null) {
  if (fx.stage !== "ladder") return;
  const matchDate = Object.prototype.hasOwnProperty.call(data, "matchDate") ? optDate(data.matchDate, "Match date") : undefined;
  await checkLadderImpact(sql, club.club_id, fx.competition_id, fx.fixture_id, { scoreA: sa, scoreB: sb, matchDate }, bool(data.acceptImpact));
}

export async function checkFixtureResultChange(sql: Sql, club: ClubRow, actor: Actor | null, data: Data) {
  const fx = await loadFixture(sql, club.club_id, data.fixtureId);
  resultGate(club, actor, fx);
  const { sa, sb } = parseScores(data, fx);
  const locked = await laterRoundLock(sql, fx, sa, sb);
  if (locked) throw new ApiError(locked, 409);
  await ladderGate(sql, club, fx, data, sa, sb);
  return { success: true };
}

export async function updateFixtureResult(sql: Sql, club: ClubRow, actorIn: Actor | null, data: Data) {
  const fx = await loadFixture(sql, club.club_id, data.fixtureId);
  const gate = resultGate(club, actorIn, fx);
  const actor = actorIn!;
  const { sa, sb } = parseScores(data, fx);
  const locked = await laterRoundLock(sql, fx, sa, sb);
  if (locked) throw new ApiError(locked, 409);
  await ladderGate(sql, club, fx, data, sa, sb);
  const clearing = sa === null;
  const label = await actorLabel(sql, actor, club.club_id);
  const hadScore = fx.score_a != null;

  let enteredBy: string | null = label;
  let approved = true;
  let approvedBy: string | null = null;
  let keepApproval = false;
  if (clearing) {
    enteredBy = null;
  } else if (!gate.privileged) {
    approved = false;
  } else if (hadScore && fx.result_approved === false) {
    // An approver saving a pending player result approves it (even if corrected).
    enteredBy = fx.result_entered_by;
    approvedBy = label;
  } else if (hadScore && fx.result_approved_by) {
    // An approved player result edited by an approver keeps its history.
    enteredBy = fx.result_entered_by;
    keepApproval = true;
  }

  const hasDate = Object.prototype.hasOwnProperty.call(data, "matchDate");
  const matchDate = hasDate ? optDate(data.matchDate, "Match date") : null;

  await sql`
    update alex.fixtures set
      score_a = ${sa},
      score_b = ${sb},
      match_date = case when ${clearing} then null
                        when ${hasDate} then ${matchDate}::date else match_date end,
      match_time = case when ${clearing} then null else match_time end,
      result_entered_by = ${enteredBy},
      result_entered_account = case when ${clearing} then null
                                    when ${keepApproval || approvedBy !== null} then result_entered_account
                                    else ${actor.accountId}::uuid end,
      result_approved = ${approved},
      result_approved_by = case when ${keepApproval} then result_approved_by else ${approvedBy} end,
      result_approved_at = case when ${keepApproval} then result_approved_at
                                when ${approvedBy !== null} then now() else null end,
      result_posted_at = case when ${clearing} then null else coalesce(result_posted_at, now()) end,
      updated_at = now()
    where fixture_id = ${fx.fixture_id}
  `;
  await syncBracket(sql, fx, sa, sb);
  // A result entered (or cleared) in the result dialog is no longer a club admin's award.
  if (fx.stage === "ladder") {
    await sql`update alex.ladder_challenges set awarded = false where fixture_id = ${fx.fixture_id} and awarded`;
  }
  // A result (or clearing one) ends any arranging of the match time.
  await sql`
    update alex.fixture_schedules set status = 'cancelled', updated_at = now()
     where fixture_id = ${fx.fixture_id} and status = 'open'
  `;
  if (clearing) {
    // An unplayed match keeps no breaks: they would still count on Top Breaks.
    await sql`delete from alex.breaks where club_id = ${club.club_id} and fixture_id = ${fx.fixture_id}`;
    await clearSlip(sql, club.club_id, fx);
  }
  return { success: true, resultApproved: approved };
}

export async function approveFixtureResult(sql: Sql, club: ClubRow, actor: Actor | null, data: Data) {
  requireApprover(actor, club.club_id);
  const fx = await loadFixture(sql, club.club_id, data.fixtureId);
  if (fx.score_a == null) throw new ApiError("There is no result to approve");
  if (fx.result_approved) return { success: true, resultApproved: true, already: true };
  const label = await actorLabel(sql, actor!, club.club_id);
  await sql`
    update alex.fixtures
       set result_approved = true, result_approved_by = ${label}, result_approved_at = now(), updated_at = now()
     where fixture_id = ${fx.fixture_id}
  `;
  return { success: true, resultApproved: true };
}

/** Player-posted results waiting for approval, across the club. */
export async function listPendingResults(sql: Sql, club: ClubRow, actor: Actor | null) {
  requireApprover(actor, club.club_id);
  const rows = await fixtureRows(sql, club.club_id, { pending: true });
  return {
    success: true,
    fixtures: rows.map((r) => ({ ...fixtureOut(r), compName: r.competition_name || "" })),
  };
}

/* ---------- result slips (scorecard photos) ---------- */

async function clearSlip(sql: Sql, clubId: string, fx: FixtureCore) {
  await remove(SLIP_BUCKET, [
    fx.result_slip_path,
    slipPendingPath(clubId, fx.fixture_id),
    slipCommittedPath(clubId, fx.fixture_id),
  ]).catch(() => {});
  await sql`
    update alex.fixtures set result_slip_path = null, result_slip_mime = null, updated_at = now()
     where fixture_id = ${fx.fixture_id}
  `;
}

export async function getResultSlip(sql: Sql, club: ClubRow, actorIn: Actor | null, data: Data) {
  const actor = requireActor(actorIn);
  const fx = await loadFixture(sql, club.club_id, data.fixtureId);
  const m = membershipOf(actor, club.club_id);
  const ownMatch = !!m?.playerId && (m.playerId === fx.player_a_id || m.playerId === fx.player_b_id);
  if (!isApprover(actor, club.club_id) && !ownMatch) {
    throw new ApiError("Only the two players, approvers and club admins can see the scorecard.", 403);
  }
  if (!fx.result_slip_path) return { success: true, hasImage: false, imageUrl: null };
  return { success: true, hasImage: true, imageUrl: await signedSlipUrl(fx.result_slip_path) };
}

/** Stage a photo while the result dialog is open; commitResultSlip keeps it. */
export async function uploadResultSlip(sql: Sql, club: ClubRow, actor: Actor | null, data: Data) {
  const fx = await loadFixture(sql, club.club_id, data.fixtureId);
  resultGate(club, actor, fx);
  const img = decodeImage(data.base64 ?? data.imageBase64, data.mimeType);
  const path = slipPendingPath(club.club_id, fx.fixture_id);
  await upload(SLIP_BUCKET, path, img.bytes, img.mime);
  return { success: true, pending: true, imageUrl: await signedSlipUrl(path) };
}

export async function commitResultSlip(sql: Sql, club: ClubRow, actor: Actor | null, data: Data) {
  const fx = await loadFixture(sql, club.club_id, data.fixtureId);
  resultGate(club, actor, fx);
  const pending = slipPendingPath(club.club_id, fx.fixture_id);
  const committed = slipCommittedPath(club.club_id, fx.fixture_id);
  const file = await download(SLIP_BUCKET, pending);
  if (!file) return { success: true, committed: false };
  await upload(SLIP_BUCKET, committed, file.bytes, file.mime);
  await remove(SLIP_BUCKET, [pending]);
  await sql`
    update alex.fixtures set result_slip_path = ${committed}, result_slip_mime = ${file.mime}, updated_at = now()
     where fixture_id = ${fx.fixture_id}
  `;
  return { success: true, committed: true, imageUrl: await signedSlipUrl(committed) };
}

export async function discardResultSlip(sql: Sql, club: ClubRow, actor: Actor | null, data: Data) {
  const fx = await loadFixture(sql, club.club_id, data.fixtureId);
  resultGate(club, actor, fx);
  await remove(SLIP_BUCKET, [slipPendingPath(club.club_id, fx.fixture_id)]);
  return { success: true };
}

export async function removeResultSlip(sql: Sql, club: ClubRow, actor: Actor | null, data: Data) {
  const fx = await loadFixture(sql, club.club_id, data.fixtureId);
  resultGate(club, actor, fx);
  await clearSlip(sql, club.club_id, fx);
  return { success: true };
}

/* ---------- breaks ---------- */

async function requireSnooker(sql: Sql, fx: FixtureCore) {
  const rows = await sql<{ game_type: string }[]>`
    select game_type from alex.competitions where competition_id = ${fx.competition_id}
  `;
  if (rows[0]?.game_type !== "snooker") throw new ApiError("Breaks are recorded for snooker competitions only.");
}

export async function getBreaksForFixture(sql: Sql, clubId: string, params: URLSearchParams) {
  const fixtureId = str(params.get("fixtureId"));
  if (!isUuid(fixtureId)) throw new ApiError("fixtureId is required");
  const rows = await sql<{ break_id: string; player_id: string; value: number }[]>`
    select break_id, player_id, value from alex.breaks
     where club_id = ${clubId} and fixture_id = ${fixtureId}
     order by value desc, created_at
  `;
  return {
    success: true,
    fixtureId,
    breaks: rows.map((r) => ({ breakId: r.break_id, playerId: r.player_id, value: r.value })),
  };
}

export async function upsertBreak(sql: Sql, club: ClubRow, actor: Actor | null, data: Data) {
  const fx = await loadFixture(sql, club.club_id, data.fixtureId);
  const gate = resultGate(club, actor, fx);
  await requireSnooker(sql, fx);
  const playerId = uuidField(data, "playerId", "Player");
  if (playerId !== fx.player_a_id && playerId !== fx.player_b_id) {
    throw new ApiError("Breaks on this match can only be recorded for its two players.");
  }
  const value = intOr(data.value, 0, 1, 155, "Break");
  if (!value) throw new ApiError("Enter the break (1 to 155)");
  const label = await actorLabel(sql, actor!, club.club_id);
  const breakId = str(data.breakId);
  if (breakId) {
    if (!isUuid(breakId)) throw new ApiError("Break not found", 404);
    const rows = await sql`
      update alex.breaks set player_id = ${playerId}, value = ${value}, entered_by = ${label}, updated_at = now()
       where break_id = ${breakId} and fixture_id = ${fx.fixture_id}
      returning break_id
    `;
    if (!rows.length) throw new ApiError("Break not found", 404);
    return { success: true, breakId };
  }
  const rows = await sql<{ break_id: string }[]>`
    insert into alex.breaks (club_id, fixture_id, player_id, value, entered_by)
    values (${club.club_id}, ${fx.fixture_id}, ${playerId}, ${value}, ${label})
    returning break_id
  `;
  void gate;
  return { success: true, breakId: rows[0]!.break_id, created: true };
}

export async function deleteBreak(sql: Sql, club: ClubRow, actor: Actor | null, data: Data) {
  const breakId = uuidField(data, "breakId", "Break");
  const rows = await sql<{ fixture_id: string }[]>`
    select fixture_id from alex.breaks where club_id = ${club.club_id} and break_id = ${breakId}
  `;
  if (!rows[0]) throw new ApiError("Break not found", 404);
  const fx = await loadFixture(sql, club.club_id, rows[0].fixture_id);
  resultGate(club, actor, fx);
  await sql`delete from alex.breaks where break_id = ${breakId}`;
  return { success: true };
}
