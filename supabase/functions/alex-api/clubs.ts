// Clubs (tenants): public club info, the main admin's club management, hero
// images, club settings for club admins, and the per-club limits.
//
// Limits: clubs.max_competitions counts competitions that are not archived;
// clubs.max_players counts active players. 0 means unlimited. They are checked
// whenever a competition or player is created or brought back, and refuse with
// code LIMIT_REACHED. Lowering a limit below current usage deletes nothing.

import { type Actor, requireAdmin, requireClubAdmin } from "./accounts.ts";
import { ApiError, type Data, type Sql, bool, gameType, intOr, optText, str } from "./db.ts";
import { HERO_BUCKET, SLIP_BUCKET, decodeImage, extFor, publicUrl, remove, removeFolder, upload } from "./storage.ts";

const CLUB_ID_RE = /^[a-z0-9][a-z0-9-]{1,29}$/;

export type ClubRow = {
  club_id: string;
  name: string;
  short_name: string | null;
  venue: string | null;
  contact: string | null;
  default_game: string;
  max_competitions: number;
  max_players: number;
  hero_key: string | null;
  hero_path: string | null;
  notes: string | null;
  rules: string | null;
  previous_rules: string | null;
  previous_rules_until: string | Date | null;
  currency: string;
  player_results: boolean;
  result_window_hours: number;
  opening_hours: OpeningHours | null;
  status: string;
  created_at?: string;
};

/** Find a time: opening hours per weekday ("0" = Sunday). Matches start on the hour, from `from` to `to` - 1. */
export type OpeningDay = { open: boolean; from: number; to: number };
export type OpeningHours = Record<string, OpeningDay>;

/** Checks opening hours sent by Club settings. Null or empty turns Find a time off. */
export function parseOpeningHours(v: unknown): OpeningHours | null {
  if (v === undefined || v === null || v === "" || v === false) return null;
  const raw = typeof v === "string" ? (() => { try { return JSON.parse(v); } catch { return null; } })() : v;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ApiError("Opening hours are not valid.");
  const out: OpeningHours = {};
  for (let d = 0; d < 7; d++) {
    const day = (raw as Record<string, unknown>)[String(d)] as Record<string, unknown> | undefined;
    const open = !!day && bool(day.open);
    const from = Number(day?.from ?? 12);
    const to = Number(day?.to ?? 23);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > 24 || from >= to) {
      throw new ApiError("Each day's opening hours must open before they close (00:00 to 24:00).");
    }
    out[String(d)] = { open, from, to };
  }
  return out;
}

export function normClubId(v: unknown): string {
  return str(v).toLowerCase();
}

export async function loadClub(sql: Sql, clubId: string): Promise<ClubRow | null> {
  if (!CLUB_ID_RE.test(clubId)) return null;
  const rows = await sql<ClubRow[]>`select * from alex.clubs where club_id = ${clubId}`;
  return rows[0] || null;
}

/**
 * The club a request is for. Unknown clubs are 404 (CLUB_NOT_FOUND). Suspended
 * clubs are 403 (CLUB_SUSPENDED) except for the main admin.
 */
export async function requireClub(sql: Sql, clubId: string, actor: Actor | null = null): Promise<ClubRow> {
  if (!clubId) throw new ApiError("Club is required", 400, "CLUB_REQUIRED");
  const club = await loadClub(sql, clubId);
  if (!club) throw new ApiError("Club not found", 404, "CLUB_NOT_FOUND");
  if (club.status === "suspended" && !actor?.isAdmin) {
    throw new ApiError("This club is suspended.", 403, "CLUB_SUSPENDED");
  }
  return club;
}

async function usage(sql: Sql, clubId: string) {
  const rows = await sql<{ competitions: number; players: number }[]>`
    select
      (select count(*)::int from alex.competitions where club_id = ${clubId} and archived_at is null) as competitions,
      (select count(*)::int from alex.players where club_id = ${clubId} and active) as players
  `;
  return rows[0] || { competitions: 0, players: 0 };
}

export async function assertCompetitionCapacity(sql: Sql, clubId: string) {
  const rows = await sql<{ max_competitions: number; used: number }[]>`
    select c.max_competitions,
           (select count(*)::int from alex.competitions x where x.club_id = c.club_id and x.archived_at is null) as used
      from alex.clubs c where c.club_id = ${clubId}
  `;
  const r = rows[0];
  if (r && r.max_competitions > 0 && r.used >= r.max_competitions) {
    throw new ApiError(
      `This club has reached its limit of ${r.max_competitions} competitions. Archive one, or ask the main admin to raise the limit.`,
      409,
      "LIMIT_REACHED",
    );
  }
}

export async function assertPlayerCapacity(sql: Sql, clubId: string, adding = 1) {
  const rows = await sql<{ max_players: number; used: number }[]>`
    select c.max_players,
           (select count(*)::int from alex.players p where p.club_id = c.club_id and p.active) as used
      from alex.clubs c where c.club_id = ${clubId}
  `;
  const r = rows[0];
  if (r && r.max_players > 0 && r.used + adding > r.max_players) {
    const left = Math.max(0, r.max_players - r.used);
    throw new ApiError(
      left > 0
        ? `This club can have ${r.max_players} active players and has room for ${left} more.`
        : `This club has reached its limit of ${r.max_players} active players. Make one inactive, or ask the main admin to raise the limit.`,
      409,
      "LIMIT_REACHED",
    );
  }
}

function heroUrl(club: ClubRow) {
  return club.hero_path ? publicUrl(HERO_BUCKET, club.hero_path) : "";
}

/** A date column as YYYY-MM-DD (select * gives a Date). */
function dayText(v: string | Date | null): string {
  if (!v) return "";
  return v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
}

function clubOut(club: ClubRow, used?: { competitions: number; players: number }) {
  return {
    clubId: club.club_id,
    name: club.name,
    shortName: club.short_name || "",
    venue: club.venue || "",
    contact: club.contact || "",
    defaultGame: club.default_game,
    heroKey: club.hero_key || "",
    heroUrl: heroUrl(club),
    notes: club.notes || "",
    rules: club.rules || "",
    previousRules: club.previous_rules || "",
    previousRulesUntil: dayText(club.previous_rules_until),
    currency: club.currency || "€",
    playerResults: club.player_results,
    resultWindowHours: club.result_window_hours,
    openingHours: club.opening_hours || null,
    status: club.status,
    limits: {
      maxCompetitions: club.max_competitions,
      maxPlayers: club.max_players,
      competitions: used?.competitions ?? 0,
      players: used?.players ?? 0,
    },
  };
}

/* ---------- GET ---------- */

/** Public club info. Suspended clubs answer too (status says so) so the page can explain. */
export async function getClub(sql: Sql, clubId: string) {
  if (!clubId) throw new ApiError("Club is required", 400, "CLUB_REQUIRED");
  const club = await loadClub(sql, clubId);
  if (!club) throw new ApiError("Club not found", 404, "CLUB_NOT_FOUND");
  return { success: true, club: clubOut(club, await usage(sql, clubId)) };
}

/* ---------- main admin ---------- */

export async function listClubs(sql: Sql, actor: Actor | null) {
  requireAdmin(actor);
  const rows = await sql<(ClubRow & { competitions: number; players: number; members: number; admins: number })[]>`
    select c.*,
           (select count(*)::int from alex.competitions x where x.club_id = c.club_id and x.archived_at is null) as competitions,
           (select count(*)::int from alex.players p where p.club_id = c.club_id and p.active) as players,
           (select count(*)::int from alex.account_clubs ac where ac.club_id = c.club_id) as members,
           (select count(*)::int from alex.account_clubs ac where ac.club_id = c.club_id and ac.role = 'admin') as admins
      from alex.clubs c
     order by c.name
  `;
  return {
    success: true,
    clubs: rows.map((r) => ({
      ...clubOut(r, { competitions: r.competitions, players: r.players }),
      members: r.members,
      admins: r.admins,
      createdAt: r.created_at,
    })),
  };
}

export async function upsertClub(sql: Sql, actor: Actor | null, data: Data) {
  requireAdmin(actor);
  const clubId = normClubId(data.clubId);
  const isNew = data.isNew === true || data.isNew === "true";
  if (!CLUB_ID_RE.test(clubId)) {
    throw new ApiError("Club ID must be 2 to 30 lowercase letters, digits or hyphens, starting with a letter or digit.");
  }
  const name = optText(data.name, 120);
  if (!name) throw new ApiError("Club name is required");
  const status = str(data.status) === "suspended" ? "suspended" : "active";
  const fields = {
    name,
    short_name: optText(data.shortName, 40),
    venue: optText(data.venue, 200),
    contact: optText(data.contact, 200),
    default_game: gameType(data.defaultGame),
    max_competitions: intOr(data.maxCompetitions, 0, 0, 1000, "Competition limit"),
    max_players: intOr(data.maxPlayers, 0, 0, 10000, "Player limit"),
    hero_key: optText(data.heroKey, 60),
    status,
  };
  const existing = await loadClub(sql, clubId);
  if (isNew && existing) throw new ApiError("That club ID is already in use.", 409);
  if (!isNew && !existing) throw new ApiError("Club not found", 404, "CLUB_NOT_FOUND");
  if (existing) {
    await sql`
      update alex.clubs set ${sql(fields)}, updated_at = now() where club_id = ${clubId}
    `;
  } else {
    await sql`insert into alex.clubs ${sql({ club_id: clubId, ...fields })}`;
  }
  const club = (await loadClub(sql, clubId))!;
  return { success: true, created: !existing, club: clubOut(club, await usage(sql, clubId)) };
}

export async function deleteClub(sql: Sql, actor: Actor | null, data: Data) {
  requireAdmin(actor);
  const clubId = normClubId(data.clubId);
  const club = await loadClub(sql, clubId);
  if (!club) throw new ApiError("Club not found", 404, "CLUB_NOT_FOUND");
  if (normClubId(data.confirm) !== clubId) {
    throw new ApiError("Type the club ID to confirm deleting the club and everything in it.");
  }
  await sql`delete from alex.clubs where club_id = ${clubId}`;
  await removeFolder(HERO_BUCKET, clubId).catch(() => {});
  await removeFolder(SLIP_BUCKET, `${clubId}/fixtures`).catch(() => {});
  return { success: true };
}

export async function uploadClubHero(sql: Sql, actor: Actor | null, data: Data) {
  requireAdmin(actor);
  const clubId = normClubId(data.clubId);
  const club = await loadClub(sql, clubId);
  if (!club) throw new ApiError("Club not found", 404, "CLUB_NOT_FOUND");
  const img = decodeImage(data.base64 ?? data.imageBase64, data.mimeType);
  const path = `${clubId}/hero-${Date.now()}.${extFor(img.mime)}`;
  await upload(HERO_BUCKET, path, img.bytes, img.mime);
  await sql`update alex.clubs set hero_path = ${path}, updated_at = now() where club_id = ${clubId}`;
  if (club.hero_path && club.hero_path !== path) await remove(HERO_BUCKET, [club.hero_path]).catch(() => {});
  return { success: true, heroUrl: publicUrl(HERO_BUCKET, path) };
}

export async function removeClubHero(sql: Sql, actor: Actor | null, data: Data) {
  requireAdmin(actor);
  const clubId = normClubId(data.clubId);
  const club = await loadClub(sql, clubId);
  if (!club) throw new ApiError("Club not found", 404, "CLUB_NOT_FOUND");
  await sql`update alex.clubs set hero_path = null, updated_at = now() where club_id = ${clubId}`;
  if (club.hero_path) await remove(HERO_BUCKET, [club.hero_path]).catch(() => {});
  return { success: true };
}

/* ---------- club admin ---------- */

/** What a club admin may change. Name, limits, hero and status stay with the main admin. */
export async function updateClubSettings(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const club = await requireClub(sql, clubId, actor);
  const fields = {
    short_name: optText(data.shortName, 40),
    venue: optText(data.venue, 200),
    contact: optText(data.contact, 200),
    default_game: gameType(data.defaultGame, club.default_game as never),
    notes: optText(data.notes, 4000),
    rules: optText(data.rules, 20000),
    player_results: data.playerResults === undefined ? club.player_results : bool(data.playerResults),
    result_window_hours: intOr(data.resultWindowHours, club.result_window_hours, 0, 720, "Result window"),
    currency: data.currency === undefined ? club.currency || "€" : optText(data.currency, 3) || "€",
  };
  // Leaving openingHours out keeps them; null (or empty) turns Find a time off.
  const hours: Record<string, unknown> = {};
  if (Object.prototype.hasOwnProperty.call(data, "openingHours")) {
    const parsed = parseOpeningHours(data.openingHours);
    hours.opening_hours = parsed ? sql.json(parsed as never) : null;
  }
  // Previous rules: keepPreviousRules files the rules being replaced (when they change);
  // removePreviousRules drops what was kept.
  const prior: Record<string, unknown> = {};
  if (bool(data.removePreviousRules)) {
    prior.previous_rules = null;
    prior.previous_rules_until = null;
  } else if (bool(data.keepPreviousRules) && club.rules && (fields.rules || "") !== club.rules) {
    prior.previous_rules = club.rules;
    prior.previous_rules_until = new Date().toISOString().slice(0, 10);
  }
  await sql`update alex.clubs set ${sql({ ...fields, ...prior, ...hours })}, updated_at = now() where club_id = ${clubId}`;
  const updated = (await loadClub(sql, clubId))!;
  return { success: true, club: clubOut(updated, await usage(sql, clubId)) };
}
