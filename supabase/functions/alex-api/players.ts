// Players of a club: lists, rosters, add/rename/activate, delete, bulk add.

import { type Actor, requireClubAdmin } from "./accounts.ts";
import { assertPlayerCapacity } from "./clubs.ts";
import { ApiError, type Data, type Sql, bool, isUuid, optText, str } from "./db.ts";
import { resolveComp } from "./competitions.ts";

/* ---------- GET ---------- */

/** Every player of the club with usage counts, or (with comp) a competition's roster. */
export async function getPlayers(sql: Sql, clubId: string, params: URLSearchParams) {
  const compParam = params.get("comp");
  const groupParam = str(params.get("group")) || null;

  if (!compParam) {
    const rows = await sql<{
      player_id: string;
      player_name: string;
      active: boolean;
      comp_count: number;
      match_count: number;
      claimed: boolean;
    }[]>`
      select p.player_id, p.player_name, p.active,
             (select count(distinct cp.competition_id)::int
                from alex.competition_players cp where cp.player_id = p.player_id) as comp_count,
             (select count(*)::int from alex.fixtures f
               where (f.player_a_id = p.player_id or f.player_b_id = p.player_id)
                 and f.score_a is not null) as match_count,
             exists(select 1 from alex.account_clubs ac
                     where ac.club_id = p.club_id and ac.player_id = p.player_id) as claimed
        from alex.players p
       where p.club_id = ${clubId}
       order by p.player_name
    `;
    return {
      success: true,
      players: rows.map((p) => ({
        playerId: p.player_id,
        playerName: p.player_name,
        active: p.active,
        compCount: p.comp_count,
        matchCount: p.match_count,
        claimed: p.claimed,
      })),
    };
  }

  const comp = await resolveComp(sql, clubId, compParam, null);
  if (!comp) return { success: true, compId: null, players: [] };
  const rows = await sql<{
    player_id: string;
    player_name: string;
    active: boolean;
    group_id: string;
    seed: number | null;
    claimed: boolean;
  }[]>`
    select cp.player_id, p.player_name, p.active, cp.group_id, cp.seed,
           exists(select 1 from alex.account_clubs ac
                   where ac.club_id = p.club_id and ac.player_id = p.player_id) as claimed
      from alex.competition_players cp
      join alex.players p on p.player_id = cp.player_id
     where cp.competition_id = ${comp.competition_id}
       and (${groupParam}::text is null or cp.group_id = ${groupParam})
     order by p.player_name
  `;
  return {
    success: true,
    compId: comp.competition_id,
    players: rows.map((r) => ({
      playerId: r.player_id,
      playerName: r.player_name,
      groupId: r.group_id,
      seed: r.seed,
      active: r.active,
      claimed: r.claimed,
    })),
  };
}

/** Competitions a player has a roster place or a fixture in. */
export async function getPlayerComps(sql: Sql, clubId: string, params: URLSearchParams) {
  const playerId = str(params.get("playerId"));
  if (!isUuid(playerId)) throw new ApiError("playerId is required");
  const rows = await sql<{
    competition_id: string;
    name: string;
    is_current: boolean;
    competition_type: string;
    game_type: string;
    archived_at: string | null;
  }[]>`
    select c.competition_id, c.name, c.is_current, c.competition_type, c.game_type, c.archived_at
      from alex.competitions c
     where c.club_id = ${clubId}
       and (exists(select 1 from alex.competition_players cp
                    where cp.competition_id = c.competition_id and cp.player_id = ${playerId})
         or exists(select 1 from alex.fixtures f
                    where f.competition_id = c.competition_id
                      and (f.player_a_id = ${playerId} or f.player_b_id = ${playerId})))
     order by c.starts_on desc nulls last, c.created_at desc
  `;
  return {
    success: true,
    playerId,
    competitions: rows.map((r) => ({
      compId: r.competition_id,
      name: r.name,
      isCurrent: r.is_current,
      competitionType: r.competition_type,
      gameType: r.game_type,
      archived: !!r.archived_at,
    })),
  };
}

/* ---------- club admin ---------- */

export async function upsertPlayer(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const playerId = str(data.playerId);
  const name = optText(data.playerName, 80);
  if (!name) throw new ApiError("Player name is required");
  const active = data.active === undefined ? true : bool(data.active);
  try {
    if (playerId) {
      if (!isUuid(playerId)) throw new ApiError("Player not found", 404);
      const rows = await sql<{ active: boolean }[]>`
        select active from alex.players where club_id = ${clubId} and player_id = ${playerId}
      `;
      if (!rows[0]) throw new ApiError("Player not found", 404);
      if (active && !rows[0].active) await assertPlayerCapacity(sql, clubId);
      await sql`
        update alex.players set player_name = ${name}, active = ${active}, updated_at = now()
         where club_id = ${clubId} and player_id = ${playerId}
      `;
      return { success: true, playerId };
    }
    if (active) await assertPlayerCapacity(sql, clubId);
    const inserted = await sql<{ player_id: string }[]>`
      insert into alex.players (club_id, player_name, active) values (${clubId}, ${name}, ${active})
      returning player_id
    `;
    return { success: true, playerId: inserted[0]!.player_id, created: true };
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      throw new ApiError("There is already a player with that name in this club.", 409);
    }
    throw err;
  }
}

export async function deletePlayer(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const playerId = str(data.playerId);
  if (!isUuid(playerId)) throw new ApiError("playerId is required");
  const rows = await sql<{ in_fixtures: boolean; in_breaks: boolean; linked: boolean }[]>`
    select
      exists(select 1 from alex.fixtures f where f.club_id = ${clubId}
              and (f.player_a_id = ${playerId} or f.player_b_id = ${playerId})) as in_fixtures,
      exists(select 1 from alex.breaks b where b.club_id = ${clubId} and b.player_id = ${playerId}) as in_breaks,
      exists(select 1 from alex.account_clubs ac where ac.club_id = ${clubId} and ac.player_id = ${playerId}) as linked
  `;
  const r = rows[0]!;
  if (r.in_fixtures || r.in_breaks) {
    throw new ApiError(
      "This player has fixtures or breaks, so they can't be deleted. Make them inactive instead.",
      409,
    );
  }
  if (r.linked) {
    throw new ApiError("This player is linked to an account. Unlink it on the Accounts page first.", 409);
  }
  const del = await sql`
    delete from alex.players where club_id = ${clubId} and player_id = ${playerId} returning player_id
  `;
  if (!del.length) throw new ApiError("Player not found", 404);
  return { success: true };
}

/** Add many players by name. Existing names (any case) are skipped, not duplicated. */
export async function bulkAddPlayers(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const raw = Array.isArray(data.names) ? data.names : String(data.names ?? "").split(/\r?\n/);
  const seen = new Set<string>();
  const names: string[] = [];
  for (const n of raw) {
    const name = String(n ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  if (!names.length) throw new ApiError("Enter at least one player name");
  if (names.length > 500) throw new ApiError("Add at most 500 players at a time");
  const existing = await sql<{ k: string }[]>`
    select lower(btrim(player_name)) as k from alex.players where club_id = ${clubId}
  `;
  const have = new Set(existing.map((e) => e.k));
  const toAdd = names.filter((n) => !have.has(n.toLowerCase()));
  if (toAdd.length) {
    await assertPlayerCapacity(sql, clubId, toAdd.length);
    await sql`
      insert into alex.players ${sql(toAdd.map((player_name) => ({ club_id: clubId, player_name })))}
    `;
  }
  return { success: true, added: toAdd, skipped: names.filter((n) => have.has(n.toLowerCase())) };
}
