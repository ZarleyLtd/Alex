// Standings, top breaks and handicaps.
//
// Standings order (per group):
//   1. points (each competition sets points per win and per frame won)
//   2. frame difference
//   3. head-to-head among the tied players (mini-league points, then frame difference),
//      applied again within any smaller set that is still level
// Players still level after that share a place (`position`, `tied`). Name is not a tiebreak:
// tied players are listed by name only so the order on screen is stable.

import { type Actor, actorLabel, requireClubAdmin } from "./accounts.ts";
import { KO_GROUP_ID, compOut, resolveComp } from "./competitions.ts";
import { ApiError, type Data, type Sql, gameType, isUuid, optDate, str, uuidField } from "./db.ts";

type StandRow = {
  playerId: string;
  playerName: string;
  played: number;
  won: number;
  lost: number;
  drawn: number;
  framesFor: number;
  framesAgainst: number;
  frameDiff: number;
  points: number;
  unapproved: boolean;
};

type RankedRow = StandRow & { position: number; tied: boolean };

type H2H = { player_id: string; opponent_id: string; h2h_points: number; h2h_frame_diff: number };

/**
 * Splits rows into runs that are level by `key` (already sorted by it, best first).
 * `key` returns a tuple of numbers; equal tuples are level.
 */
function splitLevel<T>(rows: T[], key: (r: T) => number[]): T[][] {
  const sorted = [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (kb[i]! !== ka[i]!) return kb[i]! - ka[i]!;
    return 0;
  });
  const runs: T[][] = [];
  for (const r of sorted) {
    const last = runs[runs.length - 1];
    if (last && key(last[0]!).every((v, i) => v === key(r)[i])) last.push(r);
    else runs.push([r]);
  }
  return runs;
}

/**
 * Orders a set of players level on points and frame difference by their matches against each
 * other. Any smaller set still level is compared again on its own matches; when a pass separates
 * nobody, that set stays tied. Returns the runs in order, each run being one shared place.
 */
function breakTie(tied: StandRow[], h2h: Map<string, H2H>): StandRow[][] {
  if (tied.length < 2) return [tied];
  const mini = new Map(tied.map((t) => [t.playerId, { pts: 0, fd: 0 }]));
  for (const a of tied) {
    for (const b of tied) {
      if (a === b) continue;
      const r = h2h.get(`${a.playerId}|${b.playerId}`);
      if (!r) continue;
      const s = mini.get(a.playerId)!;
      s.pts += Number(r.h2h_points) || 0;
      s.fd += Number(r.h2h_frame_diff) || 0;
    }
  }
  const runs = splitLevel(tied, (t) => {
    const s = mini.get(t.playerId)!;
    return [s.pts, s.fd];
  });
  if (runs.length === 1) return runs; // no one separated: they stay tied
  return runs.flatMap((run) => breakTie(run, h2h));
}

function rankStandings(rows: StandRow[], h2hRows: H2H[]): RankedRow[] {
  const h2h = new Map(h2hRows.map((r) => [`${r.player_id}|${r.opponent_id}`, r]));
  const out: RankedRow[] = [];
  for (const level of splitLevel(rows, (r) => [r.points, r.frameDiff])) {
    for (const run of breakTie(level, h2h)) {
      const position = out.length + 1;
      const tied = run.length > 1;
      // Name only keeps the screen order stable; it doesn't rank anyone.
      run.sort((a, b) => a.playerName.localeCompare(b.playerName));
      for (const r of run) out.push({ ...r, position, tied });
    }
  }
  return out;
}

export async function getStandings(sql: Sql, clubId: string, params: URLSearchParams) {
  const comp = await resolveComp(sql, clubId, params.get("comp"), params.get("competitionType") || "league");
  if (!comp) return { success: true, competition: null, groups: [] };
  const id = comp.competition_id;
  const [groups, members, standings, h2h, unapproved] = await Promise.all([
    sql<{ group_id: string; name: string }[]>`
      select group_id, name from alex.competition_groups
       where competition_id = ${id} and group_id <> ${KO_GROUP_ID}
       order by display_order, group_id
    `,
    sql<{ group_id: string; player_id: string; player_name: string }[]>`
      select cp.group_id, cp.player_id, p.player_name
        from alex.competition_players cp join alex.players p on p.player_id = cp.player_id
       where cp.competition_id = ${id}
    `,
    sql<{
      group_id: string;
      player_id: string;
      played: number;
      won: number;
      lost: number;
      drawn: number;
      frames_for: number;
      frames_against: number;
      frame_diff: number;
      points: number;
    }[]>`
      select group_id, player_id, played, won, lost, drawn, frames_for, frames_against, frame_diff, points
        from alex.league_standings_v where competition_id = ${id}
    `,
    sql<(H2H & { group_id: string })[]>`
      select group_id, player_id, opponent_id, h2h_points, h2h_frame_diff
        from alex.head_to_head_v where competition_id = ${id}
    `,
    sql<{ group_id: string; player_a_id: string; player_b_id: string }[]>`
      select group_id, player_a_id, player_b_id from alex.fixtures
       where competition_id = ${id} and stage = 'group' and result_approved = false and score_a is not null
    `,
  ]);
  const stand = new Map(standings.map((s) => [`${s.group_id}|${s.player_id}`, s]));
  const pending = new Set<string>();
  for (const f of unapproved) {
    pending.add(`${f.group_id}|${f.player_a_id}`);
    pending.add(`${f.group_id}|${f.player_b_id}`);
  }
  return {
    success: true,
    competition: compOut(comp),
    groups: groups.map((g) => {
      const rows: StandRow[] = members
        .filter((m) => m.group_id === g.group_id)
        .map((m) => {
          const s = stand.get(`${g.group_id}|${m.player_id}`);
          return {
            playerId: m.player_id,
            playerName: m.player_name,
            played: s?.played ?? 0,
            won: s?.won ?? 0,
            lost: s?.lost ?? 0,
            drawn: s?.drawn ?? 0,
            framesFor: s?.frames_for ?? 0,
            framesAgainst: s?.frames_against ?? 0,
            frameDiff: s?.frame_diff ?? 0,
            points: s?.points ?? 0,
            unapproved: pending.has(`${g.group_id}|${m.player_id}`),
          };
        });
      return {
        groupId: g.group_id,
        name: g.name,
        rows: rankStandings(rows, h2h.filter((r) => r.group_id === g.group_id)),
      };
    }),
  };
}

/**
 * Highest breaks: one competition (comp=…), or the whole club when comp is omitted.
 * withStages=1 with a league also counts its linked knockout stages (competitions whose parent
 * it is); group= then still narrows to that league group, so stages are left out.
 * player= narrows to one player's breaks (for the player page).
 * Each break is listed only when it reaches its own competition's min_top_break.
 */
export async function getTopBreaks(sql: Sql, clubId: string, params: URLSearchParams) {
  const compParam = str(params.get("comp"));
  const comp = compParam ? await resolveComp(sql, clubId, compParam, null) : null;
  const group = str(params.get("group")) || null;
  const withStages = !!comp && !group && ["1", "true"].includes(str(params.get("withStages")));
  const playerParam = str(params.get("player"));
  const player = isUuid(playerParam) ? playerParam : null;
  const limitRaw = Number(params.get("limit") || 25);
  const limit = Number.isInteger(limitRaw) && limitRaw > 0 && limitRaw <= 200 ? limitRaw : 25;
  const rows = await sql<{
    break_id: string;
    fixture_id: string;
    value: number;
    player_id: string;
    player_name: string;
    competition_id: string;
    competition_name: string;
    group_id: string | null;
    round_label: string;
    stage: string;
    match_date: string | null;
    player_a_id: string | null;
    player_a_name: string | null;
    player_b_name: string | null;
  }[]>`
    select b.break_id, b.fixture_id, b.value, b.player_id, p.player_name,
           f.competition_id, c.name as competition_name, f.group_id, f.round_label, f.stage,
           to_char(f.match_date, 'YYYY-MM-DD') as match_date,
           f.player_a_id, pa.player_name as player_a_name, pb.player_name as player_b_name
      from alex.breaks b
      join alex.fixtures f on f.fixture_id = b.fixture_id
      join alex.competitions c on c.competition_id = f.competition_id
      join alex.players p on p.player_id = b.player_id
      left join alex.players pa on pa.player_id = f.player_a_id
      left join alex.players pb on pb.player_id = f.player_b_id
     where b.club_id = ${clubId}
       and (${comp?.competition_id ?? null}::uuid is null or f.competition_id = ${comp?.competition_id ?? null}::uuid
            or (${withStages} and c.parent_competition_id = ${comp?.competition_id ?? null}::uuid))
       and (${group}::text is null or f.group_id = ${group})
       and b.value >= c.min_top_break
       and (${player}::uuid is null or b.player_id = ${player}::uuid)
     order by b.value desc, f.match_date nulls last, p.player_name
     limit ${limit}
  `;
  return {
    success: true,
    competition: comp ? compOut(comp) : null,
    breaks: rows.map((r) => ({
      breakId: r.break_id,
      fixtureId: r.fixture_id,
      playerId: r.player_id,
      playerName: r.player_name,
      value: r.value,
      compId: r.competition_id,
      compName: r.competition_name,
      groupId: r.group_id || "",
      stage: r.stage,
      roundLabel: r.round_label,
      matchDate: r.match_date || "",
      opponentName: (r.player_id === r.player_a_id ? r.player_b_name : r.player_a_name) || "",
    })),
  };
}

/**
 * Every handicap of the club, newest first, with each player's current handicap per game type
 * (the latest one already in effect). Handicaps are kept per game type.
 */
export async function getHandicaps(sql: Sql, clubId: string) {
  const rows = await sql<{
    handicap_id: string;
    player_id: string;
    player_name: string;
    active: boolean;
    game_type: string;
    handicap: number;
    effective_date: string;
    reason: string | null;
    set_by: string | null;
  }[]>`
    select h.handicap_id, h.player_id, p.player_name, p.active, h.game_type, h.handicap,
           to_char(h.effective_date, 'YYYY-MM-DD') as effective_date, h.reason, h.set_by
      from alex.handicaps h join alex.players p on p.player_id = h.player_id
     where h.club_id = ${clubId}
     order by h.effective_date desc, h.created_at desc, p.player_name
  `;
  const all = rows.map((r) => ({
    handicapId: r.handicap_id,
    playerId: r.player_id,
    playerName: r.player_name,
    active: r.active,
    gameType: r.game_type,
    handicap: r.handicap,
    effectiveDate: r.effective_date,
    reason: r.reason || "",
    setBy: r.set_by || "",
  }));
  const today = new Date().toISOString().slice(0, 10);
  const seen = new Set<string>();
  const latest = [];
  for (const r of all) {
    const key = r.playerId + "|" + r.gameType;
    if (r.effectiveDate > today || seen.has(key)) continue;
    seen.add(key);
    latest.push(r);
  }
  latest.sort((a, b) => a.playerName.localeCompare(b.playerName));
  return { success: true, handicaps: all, latest };
}

export async function upsertHandicap(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const playerId = uuidField(data, "playerId", "Player");
  if (!str(data.gameType)) throw new ApiError("Choose the game type");
  const game = gameType(data.gameType);
  const handicap = Number(data.handicap);
  if (!Number.isInteger(handicap) || handicap < -200 || handicap > 200) {
    throw new ApiError("Handicap must be a whole number from -200 to 200");
  }
  const reason = str(data.reason) || null;
  if (reason && reason.length > 300) throw new ApiError("Keep the reason to 300 characters or fewer");
  const effectiveDate = optDate(data.effectiveDate, "Date") || new Date().toISOString().slice(0, 10);
  const player = await sql`select 1 from alex.players where club_id = ${clubId} and player_id = ${playerId}`;
  if (!player.length) throw new ApiError("Player not found", 404);
  const setBy = await actorLabel(sql, actor!, clubId);
  const handicapId = str(data.handicapId);
  try {
    if (handicapId) {
      if (!isUuid(handicapId)) throw new ApiError("Handicap not found", 404);
      const rows = await sql`
        update alex.handicaps set player_id = ${playerId}, game_type = ${game}, handicap = ${handicap},
               effective_date = ${effectiveDate}, reason = ${reason}, set_by = ${setBy}, updated_at = now()
         where club_id = ${clubId} and handicap_id = ${handicapId} returning handicap_id
      `;
      if (!rows.length) throw new ApiError("Handicap not found", 404);
      return { success: true, handicapId };
    }
    const rows = await sql<{ handicap_id: string }[]>`
      insert into alex.handicaps (club_id, player_id, game_type, handicap, effective_date, reason, set_by)
      values (${clubId}, ${playerId}, ${game}, ${handicap}, ${effectiveDate}, ${reason}, ${setBy})
      returning handicap_id
    `;
    return { success: true, handicapId: rows[0]!.handicap_id };
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      throw new ApiError("That player already has a handicap for this game on that date. Edit that one instead.", 409);
    }
    throw err;
  }
}

export async function deleteHandicap(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const handicapId = uuidField(data, "handicapId", "Handicap");
  await sql`delete from alex.handicaps where club_id = ${clubId} and handicap_id = ${handicapId}`;
  return { success: true };
}
