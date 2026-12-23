// Competitions, their groups and rosters.
//
// Types: league (groups play a round-robin), knockout, double-eliminator, ladder.
// Knockout, double-eliminator and ladder competitions hold all their players in one
// group, id 'ko'. A league may have a linked knockout via parent_competition_id.
// A ladder's rules are in ladder_rules (ladder.ts; docs/plans/ladder.md).

import { type Actor, requireClubAdmin } from "./accounts.ts";
import { assertCompetitionCapacity } from "./clubs.ts";
import {
  ApiError,
  type Data,
  type Sql,
  bool,
  competitionType,
  gameType,
  intOr,
  isBracketType,
  isSingleGroupType,
  amountOut,
  isUuid,
  optCents,
  optDate,
  optText,
  parseBestOf,
  str,
} from "./db.ts";
import { DEFAULT_RULES, type LadderRules } from "./ladder.ts";

export const KO_GROUP_ID = "ko";
const GROUP_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/;

export type CompRow = {
  competition_id: string;
  club_id: string;
  name: string;
  competition_type: string;
  game_type: string;
  parent_competition_id: string | null;
  best_of: number;
  round_best_of: Record<string, number> | null;
  points_per_win: number;
  points_per_frame: number;
  use_handicaps: boolean;
  show_sit_outs: boolean;
  min_top_break: number;
  entry_fee_cents: number | null;
  payment_methods: string[] | null;
  starts_on: string | null;
  ends_on: string | null;
  is_current: boolean;
  archived_at: string | null;
  display_order: number;
  notes: string | null;
  ladder_rules: Partial<LadderRules> | null;
};

/** A ladder's rules with the defaults filled in. */
export function ladderRulesOf(r: CompRow): LadderRules {
  return { ...DEFAULT_RULES, ...(r.ladder_rules || {}) } as LadderRules;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A ladder's rules from the competition dialog, checked; anything left out keeps `prior`. */
export function parseLadderRules(v: unknown, prior: LadderRules): LadderRules {
  const d = (v && typeof v === "object" ? v : {}) as Data;
  const n = (key: keyof LadderRules, min: number, max: number, label: string) =>
    intOr(d[key], prior[key] as number, min, max, label);
  const move = d.move === undefined ? prior.move : str(d.move);
  if (move !== "leapfrog" && move !== "swap") throw new ApiError("When the challenger wins: jump above, or swap places");
  const prizesIn = d.prizes === undefined ? prior.prizes : Array.isArray(d.prizes) ? d.prizes as Data[] : [];
  if (prizesIn.length > 12) throw new ApiError("At most 12 prize dates.");
  const prizes = prizesIn.map((p) => {
    const name = optText(p?.name, 60);
    const date = str(p?.date);
    if (!name) throw new ApiError("Give each prize date a name, e.g. Top at Christmas.");
    if (!DATE_RE.test(date) || Number.isNaN(Date.parse(date + "T00:00:00Z"))) throw new ApiError(`${name}: choose a date.`);
    return { name, date };
  }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const flag = (key: "mostDays" | "climber" | "mostPlayed") => (d[key] === undefined ? prior[key] : bool(d[key]));
  return {
    range: n("range", 1, 20, "Challenge up to (places)"),
    playDays: n("playDays", 1, 90, "Play within (days)"),
    maxOpen: n("maxOpen", 1, 5, "Open challenges per player"),
    move,
    protectDays: n("protectDays", 0, 90, "Protected after defending (days)"),
    againDays: n("againDays", 0, 365, "Same two players again after (days)"),
    prizes,
    mostDays: flag("mostDays"),
    climber: flag("climber"),
    mostPlayed: flag("mostPlayed"),
  };
}

/**
 * The payment methods Entry fees offers besides Cash and Other (feedback-2026-12-19 item 7): a
 * comma-separated text or a list; trimmed, Cash and Other (any case) and repeats dropped.
 */
export function paymentMethods(v: unknown): string[] {
  const parts = Array.isArray(v) ? v.map((x) => String(x ?? "")) : String(v ?? "").split(",");
  const out: string[] = [];
  const seen = new Set<string>(["cash", "other"]);
  for (const p of parts) {
    const name = p.replace(/\s+/g, " ").trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    if (name.length > 30) throw new ApiError(`Payment method "${name.slice(0, 30)}…" is too long (30 characters at most).`);
    seen.add(name.toLowerCase());
    out.push(name);
  }
  if (out.length > 10) throw new ApiError("At most 10 payment methods besides Cash and Other.");
  return out;
}

/** Competition columns as a nested sql fragment (dates as YYYY-MM-DD text). */
function compCols(sql: Sql) {
  return sql`competition_id, club_id, name, competition_type, game_type, parent_competition_id,
    best_of, round_best_of, points_per_win, points_per_frame, use_handicaps, show_sit_outs, min_top_break, entry_fee_cents, payment_methods,
    to_char(starts_on, 'YYYY-MM-DD') as starts_on, to_char(ends_on, 'YYYY-MM-DD') as ends_on,
    is_current, archived_at, display_order, notes, ladder_rules`;
}

export function compOut(r: CompRow) {
  return {
    compId: r.competition_id,
    name: r.name,
    competitionType: r.competition_type,
    gameType: r.game_type,
    parentCompId: r.parent_competition_id || "",
    bestOf: r.best_of,
    roundBestOf: r.round_best_of || {},
    pointsPerWin: r.points_per_win,
    pointsPerFrame: r.points_per_frame,
    useHandicaps: r.use_handicaps,
    showSitOuts: r.show_sit_outs,
    minTopBreak: r.min_top_break,
    entryFee: amountOut(r.entry_fee_cents),
    paymentMethods: r.payment_methods || [],
    startsOn: r.starts_on || "",
    endsOn: r.ends_on || "",
    isCurrent: r.is_current,
    archived: !!r.archived_at,
    displayOrder: r.display_order,
    notes: r.notes || "",
    ladderRules: r.competition_type === "ladder" ? ladderRulesOf(r) : null,
  };
}

export async function loadComp(sql: Sql, clubId: string, compId: string): Promise<CompRow | null> {
  if (!isUuid(compId)) return null;
  const rows = await sql<CompRow[]>`
    select ${compCols(sql)} from alex.competitions
     where club_id = ${clubId} and competition_id = ${compId}
  `;
  return rows[0] || null;
}

export async function requireComp(sql: Sql, clubId: string, compId: unknown): Promise<CompRow> {
  const id = str(compId);
  if (!id) throw new ApiError("compId is required");
  const comp = await loadComp(sql, clubId, id);
  if (!comp) throw new ApiError("Competition not found", 404);
  return comp;
}

/**
 * The competition a read is about: the one asked for, else the first current
 * (not archived) competition, optionally of a given type. Null when there is none.
 */
export async function resolveComp(
  sql: Sql,
  clubId: string,
  requested: string | null,
  type: string | null,
): Promise<CompRow | null> {
  const id = str(requested);
  if (id) {
    const comp = await loadComp(sql, clubId, id);
    if (!comp) throw new ApiError("Competition not found", 404);
    return comp;
  }
  const t = str(type) ? competitionType(type) : null;
  const rows = await sql<CompRow[]>`
    select ${compCols(sql)} from alex.competitions
     where club_id = ${clubId} and is_current and archived_at is null
       and (${t}::text is null or competition_type = ${t})
     order by display_order, starts_on desc nulls last, created_at desc
     limit 1
  `;
  return rows[0] || null;
}

/** The one group of a draw or a ladder (id 'ko'). */
export async function ensureKnockoutGroup(sql: Sql, comp: CompRow) {
  const name = comp.competition_type === "ladder" ? "Ladder" : "Draw";
  await sql`
    insert into alex.competition_groups (competition_id, group_id, club_id, name, display_order)
    values (${comp.competition_id}, ${KO_GROUP_ID}, ${comp.club_id}, ${name}, 0)
    on conflict (competition_id, group_id) do nothing
  `;
}

/* ---------- GET ---------- */

export async function getCompetitions(sql: Sql, clubId: string, params: URLSearchParams) {
  const includeArchived = bool(params.get("archived"));
  // match_count leaves out what will never be played: byes, and the grand-final rematch (GF-R)
  // unless the grand final was won by player B (the same rule as League.visibleFixtures).
  const rows = await sql<(CompRow & { player_count: number; fixture_count: number; match_count: number; played_count: number })[]>`
    select ${compCols(sql)},
           (select count(*)::int from alex.competition_players cp where cp.competition_id = c.competition_id) as player_count,
           (select count(*)::int from alex.fixtures f where f.competition_id = c.competition_id) as fixture_count,
           (select count(*)::int from alex.fixtures f where f.competition_id = c.competition_id
              and f.slot_b is distinct from 'bye'
              and (f.round_label is distinct from 'GF-R' or exists (
                select 1 from alex.fixtures g where g.competition_id = c.competition_id
                   and g.round_label = 'GF' and g.score_b > g.score_a))) as match_count,
           (select count(*)::int from alex.fixtures f where f.competition_id = c.competition_id
              and f.score_a is not null) as played_count
      from alex.competitions c
     where c.club_id = ${clubId}
       and (${includeArchived} or c.archived_at is null)
     order by (c.archived_at is not null), c.is_current desc, c.display_order,
              c.starts_on desc nulls last, c.created_at desc
  `;
  return {
    success: true,
    competitions: rows.map((r) => ({
      ...compOut(r),
      playerCount: r.player_count,
      fixtureCount: r.fixture_count,
      matchCount: r.match_count,
      playedCount: r.played_count,
    })),
  };
}

export async function getCompetitionGroups(sql: Sql, clubId: string, params: URLSearchParams) {
  const comp = await requireComp(sql, clubId, params.get("compId") ?? params.get("comp"));
  const bracket = isSingleGroupType(comp.competition_type);
  const rows = await sql<{ group_id: string; name: string; display_order: number; player_count: number }[]>`
    select g.group_id, g.name, g.display_order,
           (select count(*)::int from alex.competition_players cp
             where cp.competition_id = g.competition_id and cp.group_id = g.group_id) as player_count
      from alex.competition_groups g
     where g.competition_id = ${comp.competition_id}
       and (${bracket} or g.group_id <> ${KO_GROUP_ID})
     order by g.display_order, g.group_id
  `;
  return {
    success: true,
    competition: compOut(comp),
    groups: rows.map((r) => ({
      groupId: r.group_id,
      name: r.name,
      displayOrder: r.display_order,
      playerCount: r.player_count,
    })),
  };
}

/* ---------- club admin ---------- */

export async function upsertCompetition(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const compId = str(data.compId);
  const name = optText(data.name, 120);
  if (!name) throw new ApiError("Competition name is required");
  const clubRows = await sql<{ default_game: string }[]>`select default_game from alex.clubs where club_id = ${clubId}`;
  const type = competitionType(data.competitionType);
  const bestOf = parseBestOf(data.bestOf, 3);
  if (bestOf === null) throw new ApiError("Best of must be an odd number from 1 to 25");
  const prior = compId ? await requireComp(sql, clubId, compId) : null;
  // A knockout or double elimination may be a stage of a league (parentCompId). Leaving
  // parentCompId out keeps the link a competition already has; a league never has one.
  let parentId: string | null = data.parentCompId === undefined
    ? prior?.parent_competition_id ?? null
    : str(data.parentCompId) || null;
  if (!isBracketType(type)) {
    if (str(data.parentCompId)) throw new ApiError("Only a knockout or double elimination can be a stage of a league");
    parentId = null;
  }
  if (parentId && parentId !== prior?.parent_competition_id) {
    if (parentId === compId) throw new ApiError("A competition can't be its own parent");
    const parent = await loadComp(sql, clubId, parentId);
    if (!parent) throw new ApiError("League not found", 404);
    if (parent.competition_type !== "league") throw new ApiError("A knockout can only be a stage of a league");
    if (parent.archived_at) throw new ApiError("That league is archived");
  }
  if (prior && prior.competition_type === "league" && type !== "league") {
    const stages = await sql`select 1 from alex.competitions where parent_competition_id = ${prior.competition_id} limit 1`;
    if (stages.length) throw new ApiError("Unlink this league's knockout stage before changing its format.", 409);
  }
  const fields = {
    name,
    competition_type: type,
    game_type: gameType(data.gameType, (clubRows[0]?.default_game || "snooker") as never),
    parent_competition_id: parentId,
    best_of: bestOf,
    points_per_win: intOr(data.pointsPerWin, 2, 0, 10, "Points per win"),
    points_per_frame: intOr(data.pointsPerFrame, 0, 0, 10, "Points per frame"),
    use_handicaps: bool(data.useHandicaps),
    show_sit_outs: data.showSitOuts === undefined ? true : bool(data.showSitOuts),
    // Left out, these keep what the competition has (0 and no fee for a new one).
    min_top_break: data.minTopBreak === undefined
      ? prior?.min_top_break ?? 0
      : intOr(data.minTopBreak, 0, 0, 147, "Smallest break to list"),
    entry_fee_cents: data.entryFee === undefined ? prior?.entry_fee_cents ?? null : optCents(data.entryFee, "Entry fee"),
    starts_on: optDate(data.startsOn, "Start date"),
    ends_on: optDate(data.endsOn, "End date"),
    is_current: data.isCurrent === undefined ? true : bool(data.isCurrent),
    // Left out, the order is kept (it is set with moveCompetition, the arrows on Competitions).
    display_order: data.displayOrder === undefined
      ? prior?.display_order ?? 0
      : intOr(data.displayOrder, 0, -1000, 1000, "Display order"),
    notes: optText(data.notes, 4000),
    // A ladder's rules; left out, a ladder keeps the ones it has (the defaults for a new one).
    ladder_rules: type === "ladder"
      ? sql.json(parseLadderRules(data.ladderRules, prior?.competition_type === "ladder" ? ladderRulesOf(prior) : DEFAULT_RULES) as never)
      : prior?.ladder_rules ? sql.json(prior.ladder_rules as never) : null,
  };
  // Saved on its own with a text[] cast (an empty list has no type to infer).
  const methods = data.paymentMethods === undefined ? prior?.payment_methods ?? [] : paymentMethods(data.paymentMethods);
  if (type === "league" && fields.points_per_win === 0 && fields.points_per_frame === 0) {
    throw new ApiError("A league needs points for a win or for each frame won");
  }

  if (compId && prior) {
    if (prior.competition_type !== type) {
      const fx = await sql`select 1 from alex.fixtures where competition_id = ${compId} limit 1`;
      if (fx.length) {
        throw new ApiError("Delete this competition's fixtures before changing its type.", 409);
      }
    }
    await sql`update alex.competitions set ${sql(fields)}, payment_methods = ${methods}::text[], updated_at = now() where competition_id = ${compId}`;
    const comp = (await loadComp(sql, clubId, compId))!;
    if (isSingleGroupType(comp.competition_type)) await ensureKnockoutGroup(sql, comp);
    return { success: true, competition: compOut(comp) };
  }

  await assertCompetitionCapacity(sql, clubId);
  const inserted = await sql<{ competition_id: string }[]>`
    insert into alex.competitions ${sql({ club_id: clubId, ...fields })} returning competition_id
  `;
  if (methods.length) {
    await sql`update alex.competitions set payment_methods = ${methods}::text[] where competition_id = ${inserted[0]!.competition_id}`;
  }
  const comp = (await loadComp(sql, clubId, inserted[0]!.competition_id))!;
  if (isSingleGroupType(comp.competition_type)) {
    await ensureKnockoutGroup(sql, comp);
  } else if (data.createGroup !== false) {
    await sql`
      insert into alex.competition_groups (competition_id, group_id, club_id, name, display_order)
      values (${comp.competition_id}, 'A', ${clubId}, ${str(data.groupName) || "Group A"}, 1)
    `;
  }
  return { success: true, created: true, competition: compOut(comp) };
}

/**
 * Move a competition up or down the club's list (feedback 2026-12-17): data { compId, direction: 'up'|'down' }.
 * The list is ordered archived last, current first, then display_order, so a competition moves
 * within its own block (current, not current). The block is then numbered 1, 2, 3... afresh.
 */
export async function moveCompetition(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  const dir = str(data.direction);
  if (dir !== "up" && dir !== "down") throw new ApiError("direction must be up or down");
  if (comp.archived_at) throw new ApiError("An archived competition has no place on the lists.", 409);
  const rows = await sql<{ competition_id: string; display_order: number }[]>`
    select competition_id, display_order from alex.competitions
     where club_id = ${clubId} and archived_at is null and is_current = ${comp.is_current}
     order by display_order, starts_on desc nulls last, created_at desc
  `;
  const ids = rows.map((r) => r.competition_id);
  const i = ids.indexOf(comp.competition_id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return { success: true, moved: false };
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  const was = new Map(rows.map((r) => [r.competition_id, r.display_order]));
  await sql.begin(async (tx) => {
    for (let k = 0; k < ids.length; k++) {
      if (was.get(ids[k]!) === k + 1) continue;
      await tx`update alex.competitions set display_order = ${k + 1}, updated_at = now() where competition_id = ${ids[k]!}`;
    }
  });
  return { success: true, moved: true };
}

/** Archive (frees a slot under the club's competition limit) or bring back. */
export async function setCompetitionArchived(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  const archived = bool(data.archived);
  if (!archived && comp.archived_at) await assertCompetitionCapacity(sql, clubId);
  await sql`
    update alex.competitions
       set archived_at = case when ${archived} then coalesce(archived_at, now()) else null end,
           is_current = case when ${archived} then false else is_current end,
           updated_at = now()
     where competition_id = ${comp.competition_id}
  `;
  return { success: true, archived };
}

export async function deleteCompetition(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  // Only an empty competition can be deleted: its fixtures, then its players, go first
  // (feedback 2026-12-17). Fixtures with results can't be deleted, so neither can it.
  const used = await sql<{ fixtures: number; players: number }[]>`
    select
      (select count(*)::int from alex.fixtures where competition_id = ${comp.competition_id}) as fixtures,
      (select count(*)::int from alex.competition_players where competition_id = ${comp.competition_id}) as players
  `;
  const u = used[0]!;
  if (u.fixtures || u.players) {
    const what = [u.fixtures ? `${u.fixtures} fixture${u.fixtures === 1 ? "" : "s"}` : "", u.players ? `${u.players} player${u.players === 1 ? "" : "s"}` : ""]
      .filter(Boolean).join(" and ");
    throw new ApiError(`${comp.name} still has ${what}. Delete its fixtures and take its players out first, or archive it to keep its results.`, 409, "NOT_EMPTY");
  }
  await sql`delete from alex.competitions where competition_id = ${comp.competition_id}`;
  return { success: true };
}

export async function upsertCompetitionGroup(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  if (isBracketType(comp.competition_type)) {
    throw new ApiError("Knockout competitions have a single draw, not groups.");
  }
  if (comp.competition_type === "ladder") throw new ApiError("A ladder is one list of players, not groups.");
  const name = optText(data.name, 60);
  if (!name) throw new ApiError("Group name is required");
  const displayOrder = intOr(data.displayOrder, 0, -1000, 1000, "Display order");
  const groupId = str(data.groupId);
  const newGroupId = str(data.newGroupId) || groupId;
  if (!GROUP_ID_RE.test(newGroupId) || newGroupId === KO_GROUP_ID) {
    throw new ApiError("Group ID must be up to 20 letters, digits, hyphens or underscores (not 'ko').");
  }
  const existing = groupId
    ? await sql`select 1 from alex.competition_groups where competition_id = ${comp.competition_id} and group_id = ${groupId}`
    : [];
  try {
    if (existing.length) {
      await sql`
        update alex.competition_groups
           set group_id = ${newGroupId}, name = ${name}, display_order = ${displayOrder}, updated_at = now()
         where competition_id = ${comp.competition_id} and group_id = ${groupId}
      `;
    } else {
      await sql`
        insert into alex.competition_groups (competition_id, group_id, club_id, name, display_order)
        values (${comp.competition_id}, ${newGroupId}, ${clubId}, ${name}, ${displayOrder})
      `;
    }
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw new ApiError("That group ID is already used.", 409);
    throw err;
  }
  return { success: true, groupId: newGroupId };
}

export async function deleteCompetitionGroup(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  const groupId = str(data.groupId);
  if (groupId === KO_GROUP_ID) throw new ApiError("The knockout draw can't be deleted.");
  const used = await sql<{ players: number; fixtures: number }[]>`
    select
      (select count(*)::int from alex.competition_players where competition_id = ${comp.competition_id} and group_id = ${groupId}) as players,
      (select count(*)::int from alex.fixtures where competition_id = ${comp.competition_id} and group_id = ${groupId}) as fixtures
  `;
  if (used[0]!.players || used[0]!.fixtures) {
    throw new ApiError("Move this group's players and delete its fixtures before deleting it.", 409);
  }
  await sql`delete from alex.competition_groups where competition_id = ${comp.competition_id} and group_id = ${groupId}`;
  return { success: true };
}

/**
 * Put a player in a group of the competition, move them, or (groupId empty)
 * take them out. Knockouts always use the 'ko' group.
 */
export async function setCompetitionPlayer(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  const playerId = str(data.playerId);
  if (!isUuid(playerId)) throw new ApiError("playerId is required");
  const player = await sql`select 1 from alex.players where club_id = ${clubId} and player_id = ${playerId}`;
  if (!player.length) throw new ApiError("Player not found", 404);
  const single = isSingleGroupType(comp.competition_type);
  const takeOut = data.groupId === null || data.remove === true || (str(data.groupId) === "" && !single);
  if (takeOut) {
    const fx = await sql`
      select 1 from alex.fixtures where competition_id = ${comp.competition_id}
         and (player_a_id = ${playerId} or player_b_id = ${playerId}) limit 1
    `;
    if (fx.length) throw new ApiError("This player has fixtures in the competition. Delete those first.", 409);
    await sql`delete from alex.competition_players where competition_id = ${comp.competition_id} and player_id = ${playerId}`;
    return { success: true, removed: true };
  }
  const groupId = single ? KO_GROUP_ID : str(data.groupId);
  if (single) await ensureKnockoutGroup(sql, comp);
  const group = await sql`
    select 1 from alex.competition_groups where competition_id = ${comp.competition_id} and group_id = ${groupId}
  `;
  if (!group.length) throw new ApiError("Group not found", 404);
  const seed = data.seed === undefined || data.seed === "" || data.seed === null
    ? null
    : intOr(data.seed, 0, 1, 1024, "Seed");
  await sql`
    insert into alex.competition_players (competition_id, player_id, club_id, group_id, seed)
    values (${comp.competition_id}, ${playerId}, ${clubId}, ${groupId}, ${seed})
    on conflict (competition_id, player_id) do update set
      group_id = excluded.group_id, seed = excluded.seed, updated_at = now()
  `;
  return { success: true, groupId };
}

/** Replace a group's roster with exactly these players (bulk tick-list save). */
export async function setGroupRoster(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const comp = await requireComp(sql, clubId, data.compId);
  const single = isSingleGroupType(comp.competition_type);
  const groupId = single ? KO_GROUP_ID : str(data.groupId);
  if (single) await ensureKnockoutGroup(sql, comp);
  const group = await sql`
    select 1 from alex.competition_groups where competition_id = ${comp.competition_id} and group_id = ${groupId}
  `;
  if (!group.length) throw new ApiError("Group not found", 404);
  const ids = [...new Set((Array.isArray(data.playerIds) ? data.playerIds : []).map((v) => str(v)).filter(isUuid))];
  const valid = ids.length
    ? await sql<{ player_id: string }[]>`
        select player_id from alex.players where club_id = ${clubId} and player_id = any(${ids}::uuid[])
      `
    : [];
  const keep = valid.map((v) => String(v.player_id));
  const leaving = await sql<{ player_id: string }[]>`
    select cp.player_id from alex.competition_players cp
     where cp.competition_id = ${comp.competition_id} and cp.group_id = ${groupId}
       and not (cp.player_id = any(${keep}::uuid[]))
       and exists(select 1 from alex.fixtures f where f.competition_id = cp.competition_id
                   and (f.player_a_id = cp.player_id or f.player_b_id = cp.player_id))
  `;
  if (leaving.length) {
    throw new ApiError("Some players being removed already have fixtures. Delete the fixtures first.", 409);
  }
  await sql.begin(async (tx) => {
    await tx`
      delete from alex.competition_players
       where competition_id = ${comp.competition_id} and group_id = ${groupId}
         and not (player_id = any(${keep}::uuid[]))
    `;
    if (keep.length) {
      await tx`
        insert into alex.competition_players ${tx(keep.map((player_id) => ({
          competition_id: comp.competition_id,
          player_id,
          club_id: clubId,
          group_id: groupId,
        })))}
        on conflict (competition_id, player_id) do update set group_id = excluded.group_id, updated_at = now()
      `;
    }
  });
  return { success: true, groupId, count: keep.length };
}
