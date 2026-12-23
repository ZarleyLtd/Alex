// Alex API: one Edge Function for the multi-club snooker and pool app.
// Full contract: docs/API.md.
//
// GET  ?action=<name>&club=<clubId>&...      public reads (no headers, CORS-simple)
// POST Content-Type: application/x-www-form-urlencoded, one field `data` holding
//      JSON { action, clubId, data, sessionToken }   (CORS-simple, no preflight)
//
// Errors: { success: false, error, code } with an HTTP status. Codes include
// AUTH_REQUIRED, FORBIDDEN, NOT_FOUND, CONFLICT, LIMIT_REACHED, CLUB_NOT_FOUND,
// CLUB_SUSPENDED, CLUB_REQUIRED, NOT_EMPTY, RATE_LIMITED.

import * as accounts from "./accounts.ts";
import { type Actor, readActor } from "./accounts.ts";
import * as clubs from "./clubs.ts";
import { normClubId, requireClub } from "./clubs.ts";
import * as comps from "./competitions.ts";
import { ApiError, type Data, type Sql, corsHeaders, db, errorJson, json, str } from "./db.ts";
import * as fees from "./fees.ts";
import * as feedback from "./feedback.ts";
import * as fixtures from "./fixtures.ts";
import * as ladders from "./ladders.ts";
import * as players from "./players.ts";
import * as schedule from "./schedule.ts";
import * as stats from "./stats.ts";

type GetHandler = (sql: Sql, clubId: string, params: URLSearchParams) => Promise<unknown>;

const GET_ACTIONS: Record<string, GetHandler> = {
  getCompetitions: comps.getCompetitions,
  getCompetitionGroups: comps.getCompetitionGroups,
  getPlayers: players.getPlayers,
  getPlayerComps: players.getPlayerComps,
  getFixtures: fixtures.getFixtures,
  getPlayerFixtures: fixtures.getPlayerFixtures,
  getBreaksForFixture: fixtures.getBreaksForFixture,
  getStandings: stats.getStandings,
  getLadder: ladders.getLadder,
  getTopBreaks: stats.getTopBreaks,
  getHandicaps: (sql, clubId) => stats.getHandicaps(sql, clubId),
  matchCalendar: schedule.matchCalendar, // answers with a calendar file, not JSON
};

type Ctx = {
  sql: Sql;
  req: Request;
  clubId: string;
  data: Data;
  token: string;
  actor: Actor | null;
};

type PostHandler = (ctx: Ctx) => Promise<unknown>;

/** Actions that need no club. */
const GLOBAL_POST: Record<string, PostHandler> = {
  previewInvite: (c) => accounts.previewInvite(c.sql, c.req, c.data),
  register: (c) => accounts.registerAccount(c.sql, c.req, c.data),
  connect: (c) => accounts.connectAccount(c.sql, c.req, c.data),
  resetPassword: (c) => accounts.resetPassword(c.sql, c.req, c.data),
  signOut: (c) => accounts.signOut(c.sql, c.token),
  whoAmI: (c) => accounts.whoAmI(c.sql, c.actor, c.token),
  redeemInvite: (c) => accounts.redeemInvite(c.sql, c.actor, c.req, c.data),
  changePassword: (c) => accounts.changePassword(c.sql, c.actor, c.req, c.data),
  // Main admin
  listClubs: (c) => clubs.listClubs(c.sql, c.actor),
  upsertClub: (c) => clubs.upsertClub(c.sql, c.actor, c.data),
  deleteClub: (c) => clubs.deleteClub(c.sql, c.actor, c.data),
  uploadClubHero: (c) => clubs.uploadClubHero(c.sql, c.actor, c.data),
  removeClubHero: (c) => clubs.removeClubHero(c.sql, c.actor, c.data),
  listAccounts: (c) => accounts.listAccounts(c.sql, c.actor),
  setAccountAdmin: (c) => accounts.setAccountAdmin(c.sql, c.actor, c.data),
  setAccountDisabled: (c) => accounts.setAccountDisabled(c.sql, c.actor, c.data),
  linkAccount: (c) => accounts.linkAccount(c.sql, c.actor, c.clubId, c.data),
  // Club optional: main admin invites have none; revoking works from the invite row.
  issueInvite: (c) => accounts.issueInvite(c.sql, c.actor, c.clubId, c.data),
  revokeInvite: (c) => accounts.revokeInvite(c.sql, c.actor, c.data),
  // Feedback reports (club optional: the envelope's clubId is recorded when there is one)
  submitFeedback: (c) => feedback.submitFeedback(c.sql, c.actor, c.clubId, c.data),
  listFeedback: (c) => feedback.listFeedback(c.sql, c.actor, c.data),
  getFeedback: (c) => feedback.getFeedback(c.sql, c.actor, c.data),
  setFeedbackStatus: (c) => feedback.setFeedbackStatus(c.sql, c.actor, c.data),
  editFeedback: (c) => feedback.editFeedback(c.sql, c.actor, c.data),
  deleteFeedback: (c) => feedback.deleteFeedback(c.sql, c.actor, c.data),
};

type ClubHandler = (ctx: Ctx, club: clubs.ClubRow) => Promise<unknown>;

/** Actions inside one club. The club must exist and (except for the main admin) be active. */
const CLUB_POST: Record<string, ClubHandler> = {
  updateClubSettings: (c) => clubs.updateClubSettings(c.sql, c.actor, c.clubId, c.data),
  listClubAccounts: (c) => accounts.listClubAccounts(c.sql, c.actor, c.clubId),
  unlinkAccount: (c) => accounts.unlinkAccount(c.sql, c.actor, c.clubId, c.data),
  setClubRole: (c) => accounts.setClubRole(c.sql, c.actor, c.clubId, c.data),
  setMemberPlayer: (c) => accounts.setMemberPlayer(c.sql, c.actor, c.clubId, c.data),
  upsertPlayer: (c) => players.upsertPlayer(c.sql, c.actor, c.clubId, c.data),
  deletePlayer: (c) => players.deletePlayer(c.sql, c.actor, c.clubId, c.data),
  bulkAddPlayers: (c) => players.bulkAddPlayers(c.sql, c.actor, c.clubId, c.data),
  upsertCompetition: (c) => comps.upsertCompetition(c.sql, c.actor, c.clubId, c.data),
  setCompetitionArchived: (c) => comps.setCompetitionArchived(c.sql, c.actor, c.clubId, c.data),
  deleteCompetition: (c) => comps.deleteCompetition(c.sql, c.actor, c.clubId, c.data),
  moveCompetition: (c) => comps.moveCompetition(c.sql, c.actor, c.clubId, c.data),
  upsertCompetitionGroup: (c) => comps.upsertCompetitionGroup(c.sql, c.actor, c.clubId, c.data),
  deleteCompetitionGroup: (c) => comps.deleteCompetitionGroup(c.sql, c.actor, c.clubId, c.data),
  setCompetitionPlayer: (c) => comps.setCompetitionPlayer(c.sql, c.actor, c.clubId, c.data),
  setGroupRoster: (c) => comps.setGroupRoster(c.sql, c.actor, c.clubId, c.data),
  upsertFixture: (c) => fixtures.upsertFixture(c.sql, c.actor, c.clubId, c.data),
  deleteFixture: (c) => fixtures.deleteFixture(c.sql, c.actor, c.clubId, c.data),
  swapFixturePlayer: (c) => fixtures.swapFixturePlayer(c.sql, c.actor, c.clubId, c.data),
  swapFixturePlace: (c) => fixtures.swapFixturePlace(c.sql, c.actor, c.clubId, c.data),
  setRoundBestOf: (c) => fixtures.setRoundBestOf(c.sql, c.actor, c.clubId, c.data),
  generateFixtures: (c) => fixtures.generateFixtures(c.sql, c.actor, c.clubId, c.data),
  deleteAllFixtures: (c) => fixtures.deleteAllFixtures(c.sql, c.actor, c.clubId, c.data),
  bulkAddFixtures: (c) => fixtures.bulkAddFixtures(c.sql, c.actor, c.clubId, c.data),
  updateFixtureResult: (c, club) => fixtures.updateFixtureResult(c.sql, club, c.actor, c.data),
  checkFixtureResultChange: (c, club) => fixtures.checkFixtureResultChange(c.sql, club, c.actor, c.data),
  approveFixtureResult: (c, club) => fixtures.approveFixtureResult(c.sql, club, c.actor, c.data),
  listPendingResults: (c, club) => fixtures.listPendingResults(c.sql, club, c.actor),
  getResultSlip: (c, club) => fixtures.getResultSlip(c.sql, club, c.actor, c.data),
  uploadResultSlip: (c, club) => fixtures.uploadResultSlip(c.sql, club, c.actor, c.data),
  commitResultSlip: (c, club) => fixtures.commitResultSlip(c.sql, club, c.actor, c.data),
  discardResultSlip: (c, club) => fixtures.discardResultSlip(c.sql, club, c.actor, c.data),
  removeResultSlip: (c, club) => fixtures.removeResultSlip(c.sql, club, c.actor, c.data),
  upsertBreak: (c, club) => fixtures.upsertBreak(c.sql, club, c.actor, c.data),
  deleteBreak: (c, club) => fixtures.deleteBreak(c.sql, club, c.actor, c.data),
  upsertHandicap: (c) => stats.upsertHandicap(c.sql, c.actor, c.clubId, c.data),
  deleteHandicap: (c) => stats.deleteHandicap(c.sql, c.actor, c.clubId, c.data),
  // Entry fees (club admin)
  listEntryFees: (c) => fees.listEntryFees(c.sql, c.actor, c.clubId, c.data),
  saveEntryFee: (c) => fees.saveEntryFee(c.sql, c.actor, c.clubId, c.data),
  // Ladders (docs/plans/ladder.md): challenges by the challenger or a club admin; the rest club admins
  makeChallenge: (c) => ladders.makeChallenge(c.sql, c.actor, c.clubId, c.data),
  cancelChallenge: (c) => ladders.cancelChallenge(c.sql, c.actor, c.clubId, c.data),
  awardChallenge: (c) => ladders.awardChallenge(c.sql, c.actor, c.clubId, c.data),
  setLadderOrder: (c) => ladders.setLadderOrder(c.sql, c.actor, c.clubId, c.data),
  // Find a time (the two players; approvers and club admins read; club admins cancel)
  getSchedule: (c) => schedule.getSchedule(c.sql, c.actor, c.clubId, c.data),
  offerTimes: (c) => schedule.offerTimes(c.sql, c.actor, c.clubId, c.data),
  narrowTimes: (c) => schedule.narrowTimes(c.sql, c.actor, c.clubId, c.data),
  agreeTime: (c) => schedule.agreeTime(c.sql, c.actor, c.clubId, c.data),
  cancelSchedule: (c) => schedule.cancelSchedule(c.sql, c.actor, c.clubId, c.data),
};

/** Actions that don't need the actor loaded. */
const NO_ACTOR = new Set(["previewInvite", "register", "connect", "resetPassword", "signOut"]);

async function handleGet(req: Request): Promise<unknown> {
  const url = new URL(req.url);
  const action = str(url.searchParams.get("action"));
  const clubId = normClubId(url.searchParams.get("club"));
  const sql = db();
  if (action === "ping") return { success: true, service: "alex-api" };
  if (action === "getClub") return await clubs.getClub(sql, clubId);
  const handler = GET_ACTIONS[action];
  if (!handler) throw new ApiError(`Unknown action: ${action || "(none)"}`);
  await requireClub(sql, clubId);
  return await handler(sql, clubId, url.searchParams);
}

async function readEnvelope(req: Request): Promise<{ action: string; clubId: string; data: Data; token: string }> {
  const type = req.headers.get("content-type") || "";
  let raw: unknown;
  try {
    if (type.includes("application/json")) {
      raw = await req.json();
    } else {
      const form = await req.formData();
      raw = JSON.parse(String(form.get("data") ?? "{}"));
    }
  } catch {
    throw new ApiError("Request body could not be read");
  }
  const env = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const data = env.data && typeof env.data === "object" ? env.data as Data : {};
  return {
    action: str(env.action),
    clubId: normClubId(env.clubId),
    data,
    token: str(env.sessionToken),
  };
}

async function handlePost(req: Request): Promise<unknown> {
  const env = await readEnvelope(req);
  const sql = db();
  const actor = NO_ACTOR.has(env.action) ? null : await readActor(sql, env.token);
  const ctx: Ctx = { sql, req, clubId: env.clubId, data: env.data, token: env.token, actor };
  const global = GLOBAL_POST[env.action];
  if (global) return await global(ctx);
  const clubHandler = CLUB_POST[env.action];
  if (!clubHandler) throw new ApiError(`Unknown action: ${env.action || "(none)"}`);
  const club = await requireClub(sql, env.clubId, actor);
  return await clubHandler(ctx, club);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (req.method === "GET") {
      const out = await handleGet(req);
      return out instanceof Response ? out : json(out);
    }
    if (req.method === "POST") return json(await handlePost(req));
    return errorJson("Method not allowed", 405);
  } catch (err) {
    if (err instanceof ApiError) return errorJson(err.message, err.status, err.code);
    console.error("alex-api error", err);
    const message = err instanceof Error ? err.message : String(err);
    return errorJson(`Something went wrong: ${message}`, 500, "SERVER_ERROR");
  }
});
