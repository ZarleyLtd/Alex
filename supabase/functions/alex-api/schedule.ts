// Find a time: the two players of a match arrange its date and time in turns
// (feedback-2026-12-12 item 5; design in prototypes/scheduler.html).
//
// One player offers hours (free or maybe) within the next 14 days when the club is
// open. The other ticks from that list only: one time agrees it (it becomes the
// match's date and time), several (at least 2, fewer than offered) go back, and so
// on. Instead of ticking, the player whose turn it is can offer fresh times.
// Only the two players, signed in, can take a turn; approvers and club admins can
// read it, and a club admin can cancel it.

import { type Actor, isApprover, membershipOf, requireActor, requireClubAdmin } from "./accounts.ts";
import { type ClubRow, type OpeningHours, requireClub } from "./clubs.ts";
import { ApiError, type Data, type Sql, bool, corsHeaders, isUuid, str } from "./db.ts";

/** "Today" and "now" for the window are in the clubs' local time. */
const CLUB_TIME_ZONE = "Europe/Dublin";
const WINDOW_DAYS = 14;
const MAX_SLOTS = WINDOW_DAYS * 24;

type Slot = { d: string; h: number; s: "free" | "maybe" };
type Turn = { no: number; playerId: string; kind: "offer" | "narrow"; slots: Slot[]; at: string };
type ScheduleRow = {
  status: "open" | "agreed" | "cancelled";
  turns: Turn[];
  agreed_date: string | null;
  agreed_hour: number | null;
  agreed_by: string | null;
};
type Match = {
  fixture_id: string;
  player_a_id: string | null;
  player_b_id: string | null;
  player_a_name: string | null;
  player_b_name: string | null;
  score_a: number | null;
  match_date: string | null;
  match_time: string | null;
  competition_name: string;
  competition_type: string;
  game_type: string;
  best_of: number;
  round_label: string;
  round_name: string | null;
};

/* ---------- time ---------- */

/** Today (YYYY-MM-DD) and the current hour in the clubs' time zone. */
function clubNow(): { today: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CLUB_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return { today: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function weekday(day: string): number {
  return new Date(`${day}T12:00:00Z`).getUTCDay();
}

function isOpenHour(hours: OpeningHours, day: string, h: number): boolean {
  const o = hours[String(weekday(day))];
  return !!o && o.open && h >= o.from && h < o.to;
}

const keyOf = (s: { d: string; h: number }) => `${s.d}|${s.h}`;

/** Checks one slot: a real day in the window, on an open hour, not already past. */
function slotProblem(hours: OpeningHours, d: string, h: number): string | null {
  const { today, hour } = clubNow();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isInteger(h) || h < 0 || h > 23) return "That time isn't valid.";
  if (d < today || d > addDays(today, WINDOW_DAYS - 1)) return "Times must be within the next 14 days.";
  if (d === today && h <= hour) return "That time has already passed.";
  if (!isOpenHour(hours, d, h)) return "The club is closed at one of those times.";
  return null;
}

/* ---------- calendar ---------- */

/** How long a calendar entry lasts, from the match's best-of: snooker 30 minutes a frame plus 30, pool 10 a rack plus 15. */
function calendarMinutes(match: Match): number {
  const frames = Math.max(1, Number(match.best_of) || 1);
  return match.game_type === "snooker" ? frames * 30 + 30 : frames * 10 + 15;
}

/** A wall-clock time in the clubs' time zone as a UTC Date (handles summer time). */
function clubTimeToUtc(day: string, h: number, m = 0): Date {
  const [y, mo, d] = day.split("-").map(Number);
  const guess = Date.UTC(y!, mo! - 1, d!, h, m);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CLUB_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(guess));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(guess - (shown - guess));
}

type CalendarEvent = { title: string; location: string; details: string; date: string; time: string; minutes: number };

/** The match as a calendar entry, or null without a date and time. Same text for the file and the Google link. */
function calendarEvent(match: Match, club: { name: string; venue: string | null }): CalendarEvent | null {
  if (!match.match_date || !match.match_time) return null;
  const round = /^\d+$/.test(match.round_label) ? `Week ${match.round_label}` : (match.round_name || "");
  const comp = match.competition_name + (round ? ` (${round})` : "");
  return {
    title: `${match.player_a_name || "TBC"} v ${match.player_b_name || "TBC"}: ${comp}`,
    location: [club.name, club.venue].filter(Boolean).join(", "),
    details: `${comp} at ${club.name}. Arranged in Alex.`,
    date: match.match_date,
    time: match.match_time,
    minutes: calendarMinutes(match),
  };
}

function icsText(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Folds a content line at 75 bytes, as the iCalendar format asks. */
function icsFold(line: string): string {
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ""; }
    cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const icsUtc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/**
 * GET ?action=matchCalendar&club=&fixture= -> the match as a calendar file (text/calendar), for
 * "Add to calendar". No sign-in: it holds only what Fixtures already shows.
 */
export async function matchCalendar(sql: Sql, clubId: string, params: URLSearchParams): Promise<Response> {
  const club = await requireClub(sql, clubId);
  const match = await loadMatch(sql, clubId, params.get("fixture"));
  const ev = calendarEvent(match, club);
  if (!ev) throw new ApiError("This match doesn't have a date and time yet.", 409);
  const [hh, mm] = ev.time.split(":").map(Number);
  const start = clubTimeToUtc(ev.date, hh!, mm || 0);
  const end = new Date(start.getTime() + ev.minutes * 60000);
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Alex//Match times//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${match.fixture_id}@alex-snooker`,
    `DTSTAMP:${icsUtc(new Date())}`,
    `DTSTART:${icsUtc(start)}`,
    `DTEND:${icsUtc(end)}`,
    `SUMMARY:${icsText(ev.title)}`,
    ...(ev.location ? [`LOCATION:${icsText(ev.location)}`] : []),
    `DESCRIPTION:${icsText(ev.details)}`,
    "END:VEVENT", "END:VCALENDAR",
  ];
  return new Response(lines.map(icsFold).join("\r\n") + "\r\n", {
    headers: {
      ...corsHeaders,
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="alex-match.ics"',
      "Cache-Control": "no-store",
    },
  });
}

/* ---------- loading and gates ---------- */

async function loadMatch(sql: Sql, clubId: string, fixtureId: unknown): Promise<Match> {
  const id = str(fixtureId);
  if (!isUuid(id)) throw new ApiError("fixtureId is required");
  const rows = await sql<Match[]>`
    select f.fixture_id, f.player_a_id, f.player_b_id, pa.player_name as player_a_name, pb.player_name as player_b_name,
           f.score_a, to_char(f.match_date, 'YYYY-MM-DD') as match_date, to_char(f.match_time, 'HH24:MI') as match_time,
           c.name as competition_name, c.competition_type, c.game_type, f.best_of, f.round_label, f.round_name
      from alex.fixtures f
      join alex.competitions c on c.competition_id = f.competition_id
      left join alex.players pa on pa.player_id = f.player_a_id
      left join alex.players pb on pb.player_id = f.player_b_id
     where f.club_id = ${clubId} and f.fixture_id = ${id}
  `;
  if (!rows[0]) throw new ApiError("Fixture not found", 404);
  return rows[0];
}

type Gate = { club: ClubRow; hours: OpeningHours; match: Match; me: string | null; isPlayer: boolean };

async function gate(sql: Sql, actorIn: Actor | null, clubId: string, data: Data, write: boolean): Promise<Gate> {
  const actor = requireActor(actorIn);
  const club = await requireClub(sql, clubId, actor);
  if (!club.opening_hours) throw new ApiError("This club doesn't use Find a time.", 409, "FIND_TIME_OFF");
  const match = await loadMatch(sql, clubId, data.fixtureId);
  const me = membershipOf(actor, clubId)?.playerId ?? null;
  const isPlayer = !!me && (me === match.player_a_id || me === match.player_b_id);
  const names = `${match.player_a_name || "the two players"} and ${match.player_b_name || ""}`.replace(/ and $/, "");
  if (!isPlayer && (write || !isApprover(actor, clubId))) {
    throw new ApiError(`This is for ${names}'s match: only they can arrange its time.`, 403, "NOT_YOUR_MATCH");
  }
  if (write) {
    if (!match.player_a_id || !match.player_b_id) throw new ApiError("This match doesn't have both players yet.", 409);
    if (match.score_a != null) throw new ApiError("This match has a result already.", 409);
  }
  return { club, hours: club.opening_hours, match, me, isPlayer };
}

function otherPlayer(match: Match, playerId: string | null) {
  return playerId === match.player_a_id ? match.player_b_id : match.player_a_id;
}

function nameOf(match: Match, playerId: string | null) {
  return (playerId === match.player_a_id ? match.player_a_name : match.player_b_name) || "the other player";
}

/** Whose turn it is: the player who didn't make the last turn of an open schedule; '' when anyone may start. */
function turnOf(match: Match, row: ScheduleRow | null): string {
  if (!row || row.status !== "open" || !row.turns.length) return "";
  return otherPlayer(match, row.turns[row.turns.length - 1]!.playerId) || "";
}

async function loadSchedule(sql: Sql, fixtureId: string, lock = false): Promise<ScheduleRow | null> {
  const rows = lock
    ? await sql<ScheduleRow[]>`
        select status, turns, to_char(agreed_date, 'YYYY-MM-DD') as agreed_date, agreed_hour, agreed_by
          from alex.fixture_schedules where fixture_id = ${fixtureId} for update`
    : await sql<ScheduleRow[]>`
        select status, turns, to_char(agreed_date, 'YYYY-MM-DD') as agreed_date, agreed_hour, agreed_by
          from alex.fixture_schedules where fixture_id = ${fixtureId}`;
  return rows[0] || null;
}

function stateOut(g: Gate, row: ScheduleRow | null) {
  const { today, hour } = clubNow();
  const turnPlayerId = turnOf(g.match, row);
  const m = g.match;
  return {
    success: true,
    fixture: {
      fixtureId: m.fixture_id,
      playerAId: m.player_a_id || "",
      playerBId: m.player_b_id || "",
      playerAName: m.player_a_name || "",
      playerBName: m.player_b_name || "",
      compName: m.competition_name,
      compType: m.competition_type,
      roundLabel: m.round_label,
      roundName: m.round_name || "",
      matchDate: m.match_date || "",
      matchTime: m.match_time || "",
      hasResult: m.score_a != null,
    },
    me: g.isPlayer ? g.me : "",
    calendar: calendarEvent(m, g.club),
    openingHours: g.hours,
    window: { today, hourNow: hour, days: WINDOW_DAYS },
    schedule: row
      ? {
        status: row.status,
        turns: row.turns,
        agreedDate: row.agreed_date || "",
        agreedHour: row.agreed_hour,
        agreedBy: row.agreed_by || "",
      }
      : null,
    turnPlayerId,
  };
}

/** The caller saw `turnNo` turns; anything else means the other player has moved since. */
function checkTurnNo(g: Gate, row: ScheduleRow | null, data: Data) {
  const seen = Number(data.turnNo ?? -1);
  const now = row ? row.turns.length : 0;
  if (seen !== now) {
    const other = nameOf(g.match, otherPlayer(g.match, g.me));
    throw new ApiError(`${other} has already answered: reload to see the latest times.`, 409, "STALE_TURN");
  }
}

/**
 * Checks `turnNo`, and with `replace: true` takes back the caller's own last turn while the other
 * player hasn't answered it, so the new answer goes in its place.
 */
function prepareTurn(g: Gate, row: ScheduleRow | null, data: Data): ScheduleRow | null {
  checkTurnNo(g, row, data);
  if (!bool(data.replace)) return row;
  const last = row && row.status === "open" ? row.turns[row.turns.length - 1] : undefined;
  if (!last || last.playerId !== g.me) {
    throw new ApiError("There's nothing of yours to change now: reload to see the latest times.", 409, "STALE_TURN");
  }
  return { ...row!, turns: row!.turns.slice(0, -1) };
}

function requireMyTurn(g: Gate, row: ScheduleRow | null) {
  if (!row || row.status !== "open" || !row.turns.length) throw new ApiError("There are no times to choose from yet.", 409);
  if (turnOf(g.match, row) !== g.me) {
    throw new ApiError(`It's ${nameOf(g.match, turnOf(g.match, row))}'s turn to choose.`, 409, "NOT_YOUR_TURN");
  }
}

function parseKeys(v: unknown): { d: string; h: number }[] {
  const list = typeof v === "string" ? (() => { try { return JSON.parse(v); } catch { return null; } })() : v;
  if (!Array.isArray(list)) throw new ApiError("No times were sent.");
  return list.map((x) => {
    if (typeof x === "string") {
      const [d, h] = x.split("|");
      return { d: d || "", h: Number(h) };
    }
    const o = x as Record<string, unknown>;
    return { d: str(o?.d), h: Number(o?.h) };
  });
}

/* ---------- actions ---------- */

export async function getSchedule(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  const g = await gate(sql, actor, clubId, data, false);
  return stateOut(g, await loadSchedule(sql, g.match.fixture_id));
}

/** A fresh list of times: the first offer, "Suggest other times" on your turn, or starting again. */
export async function offerTimes(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  const g = await gate(sql, actor, clubId, data, true);
  const raw = typeof data.slots === "string" ? (() => { try { return JSON.parse(data.slots as string); } catch { return null; } })() : data.slots;
  if (!Array.isArray(raw) || !raw.length) throw new ApiError("Pick at least one time.");
  const slots: Slot[] = [];
  const seen = new Set<string>();
  const { today, hour } = clubNow();
  for (const x of raw as Record<string, unknown>[]) {
    const d = str(x?.d);
    const h = Number(x?.h);
    // A time that has passed since it was first offered is left out quietly (feedback-2026-12-16 item 1).
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isInteger(h) && (d < today || (d === today && h <= hour))) continue;
    const problem = slotProblem(g.hours, d, h);
    if (problem) throw new ApiError(problem);
    const k = keyOf({ d, h });
    if (seen.has(k)) continue;
    seen.add(k);
    slots.push({ d, h, s: x?.s === "maybe" ? "maybe" : "free" });
  }
  if (!slots.length) throw new ApiError("All of those times have passed: pick some new ones.");
  if (slots.length > MAX_SLOTS) throw new ApiError("That's too many times.");
  slots.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.h - b.h));
  await sql.begin(async (tx) => {
    await tx`
      insert into alex.fixture_schedules (fixture_id, club_id, status)
      values (${g.match.fixture_id}, ${clubId}, 'cancelled') on conflict (fixture_id) do nothing
    `;
    const row = prepareTurn(g, await loadSchedule(tx as unknown as Sql, g.match.fixture_id, true), data);
    const fresh = !row || row.status !== "open" || !row.turns.length;
    if (!fresh) requireMyTurn(g, row);
    const turns: Turn[] = fresh ? [] : row!.turns;
    turns.push({ no: turns.length + 1, playerId: g.me!, kind: "offer", slots, at: new Date().toISOString() });
    await tx`
      update alex.fixture_schedules
         set status = 'open', turns = ${tx.json(turns as never)}, agreed_date = null, agreed_hour = null, agreed_by = null,
             updated_at = now()
       where fixture_id = ${g.match.fixture_id}
    `;
  });
  return stateOut(g, await loadSchedule(sql, g.match.fixture_id));
}

/** Several of the offered times, sent back for the other player to choose from. */
export async function narrowTimes(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  const g = await gate(sql, actor, clubId, data, true);
  const keep = parseKeys(data.keep);
  await sql.begin(async (tx) => {
    const row = prepareTurn(g, await loadSchedule(tx as unknown as Sql, g.match.fixture_id, true), data);
    requireMyTurn(g, row);
    const last = row!.turns[row!.turns.length - 1]!;
    const offered = new Map(last.slots.map((s) => [keyOf(s), s]));
    const picked = new Map<string, Slot>();
    for (const k of keep) {
      const s = offered.get(keyOf(k));
      if (!s) throw new ApiError("You can only tick times from the list you were sent.");
      picked.set(keyOf(s), s);
    }
    if (picked.size < 2) throw new ApiError("Tick at least two times to send back, or one to agree it.");
    if (picked.size >= offered.size) throw new ApiError(`Tick fewer than ${offered.size} times so the list gets shorter.`);
    const turns = row!.turns.concat([{
      no: row!.turns.length + 1, playerId: g.me!, kind: "narrow", slots: [...picked.values()], at: new Date().toISOString(),
    }]);
    await tx`
      update alex.fixture_schedules set turns = ${tx.json(turns as never)}, updated_at = now()
       where fixture_id = ${g.match.fixture_id}
    `;
  });
  return stateOut(g, await loadSchedule(sql, g.match.fixture_id));
}

/** One of the offered times: it becomes the match's date and time. */
export async function agreeTime(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  const g = await gate(sql, actor, clubId, data, true);
  const [slot] = parseKeys(Array.isArray(data.slot) ? data.slot : [data.slot]);
  if (!slot) throw new ApiError("Pick a time.");
  await sql.begin(async (tx) => {
    const row = prepareTurn(g, await loadSchedule(tx as unknown as Sql, g.match.fixture_id, true), data);
    requireMyTurn(g, row);
    const last = row!.turns[row!.turns.length - 1]!;
    if (!last.slots.some((s) => keyOf(s) === keyOf(slot))) throw new ApiError("You can only pick a time from the list you were sent.");
    const { today, hour } = clubNow();
    if (slot.d < today || (slot.d === today && slot.h <= hour)) throw new ApiError("That time has already passed. Suggest other times instead.");
    const time = `${String(slot.h).padStart(2, "0")}:00`;
    await tx`
      update alex.fixtures set match_date = ${slot.d}::date, match_time = ${time}::time, updated_at = now()
       where fixture_id = ${g.match.fixture_id}
    `;
    await tx`
      update alex.fixture_schedules
         set status = 'agreed', turns = ${tx.json(row!.turns as never)}, agreed_date = ${slot.d}::date, agreed_hour = ${slot.h}, agreed_by = ${g.me}, updated_at = now()
       where fixture_id = ${g.match.fixture_id}
    `;
  });
  return stateOut(await gate(sql, actor, clubId, data, false), await loadSchedule(sql, g.match.fixture_id));
}

/** A club admin stops the arranging; the match keeps any date it has. */
export async function cancelSchedule(sql: Sql, actor: Actor | null, clubId: string, data: Data) {
  requireClubAdmin(actor, clubId);
  const match = await loadMatch(sql, clubId, data.fixtureId);
  await sql`
    update alex.fixture_schedules set status = 'cancelled', updated_at = now()
     where fixture_id = ${match.fixture_id} and status = 'open'
  `;
  return { success: true };
}
