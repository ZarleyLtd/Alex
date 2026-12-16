// Connect-style user accounts for Alex, ported from theGolfApp.
//
// One account (nickname + password) can belong to any number of clubs.
//   accounts.is_admin        main admin: every club, plus the master pages
//   account_clubs.role       per club: 'admin' (club admin), 'approver', 'player'
// A club admin or approver need not be linked to a player; a player must be.
// Passwords: bcrypt (bcryptjs, cost 10). Invite/reset codes and session
// tokens are stored as SHA-256 hex. The UI calls the handle "Nickname".

import bcrypt from "https://esm.sh/bcryptjs@2.4.3";
import { ApiError, type Data, type Sql, isUuid, str } from "./db.ts";

const BCRYPT_COST = 10;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const HANDLE_RE = /^[a-z0-9]{3,20}$/;
const SESSION_DAYS = 90;
const INVITE_DAYS = 30;
const RESET_HOURS = 24;

export type ClubRole = "admin" | "approver" | "player";

export type Membership = { clubId: string; playerId: string | null; role: ClubRole };

export type Actor = {
  accountId: string;
  /** The session this request came with (Change password keeps it and ends the others). */
  sessionId: string;
  handle: string;
  isAdmin: boolean;
  clubs: Membership[];
};

/* ---------- helpers ---------- */

type RateBucket = { n: number; reset: number };
const rateBuckets = new Map<string, RateBucket>();

function rateOk(key: string, max = 10, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.reset) {
    rateBuckets.set(key, { n: 1, reset: now + windowMs });
    return true;
  }
  if (bucket.n >= max) return false;
  bucket.n += 1;
  return true;
}

function limit(key: string) {
  if (!rateOk(key)) throw new ApiError("Too many attempts. Try again later.", 429);
}

function clientIp(req: Request) {
  const fwd = req.headers.get("x-forwarded-for") || "";
  return fwd.split(",")[0]!.trim() || req.headers.get("cf-connecting-ip") || "unknown";
}

function randomCode(len = 8) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let s = "";
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  return s;
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function normCode(v: unknown) {
  return String(v ?? "").trim().toUpperCase().replace(/[\s-]+/g, "");
}

function normHandle(v: unknown) {
  return String(v ?? "").trim().toLowerCase();
}

export async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function validateHandle(handle: string) {
  if (!HANDLE_RE.test(handle)) throw new ApiError("Nickname must be 3 to 20 letters or digits, with no spaces.");
}

function validatePassword(password: string) {
  if (password.length < 8) throw new ApiError("Password must be at least 8 characters.");
  if (password.length > 72) throw new ApiError("Password must be at most 72 characters.");
}

function normRole(v: unknown): ClubRole {
  const r = str(v).toLowerCase();
  if (r === "admin" || r === "club-admin") return "admin";
  if (r === "approver") return "approver";
  return "player";
}

function isUniqueViolation(err: unknown) {
  return !!err && typeof err === "object" && (err as { code?: string }).code === "23505";
}

/* ---------- sessions & actor ---------- */

async function loadMemberships(sql: Sql, accountId: string): Promise<Membership[]> {
  const rows = await sql<{ club_id: string; player_id: string | null; role: string }[]>`
    select club_id, player_id, role from alex.account_clubs where account_id = ${accountId}
  `;
  return rows.map((r) => ({
    clubId: String(r.club_id),
    playerId: r.player_id ? String(r.player_id) : null,
    role: normRole(r.role),
  }));
}

async function issueSession(sql: Sql, accountId: string) {
  const token = randomToken();
  await sql`
    insert into alex.sessions (account_id, token_hash, expires_at)
    values (${accountId}, ${await sha256Hex(token)}, now() + make_interval(days => ${SESSION_DAYS}))
  `;
  await sql`update alex.accounts set last_seen_at = now() where id = ${accountId}`;
  return token;
}

/** The signed-in actor for a session token, or null (no token, expired, revoked, disabled). */
export async function readActor(sql: Sql, token: unknown): Promise<Actor | null> {
  const raw = typeof token === "string" ? token.trim() : "";
  if (!raw) return null;
  const rows = await sql<{ id: string; handle: string; is_admin: boolean; session_id: string }[]>`
    select a.id, a.handle, a.is_admin, s.id as session_id
      from alex.sessions s
      join alex.accounts a on a.id = s.account_id
     where s.token_hash = ${await sha256Hex(raw)}
       and s.revoked_at is null
       and s.expires_at > now()
       and a.disabled_at is null
     limit 1
  `;
  const account = rows[0];
  if (!account) return null;
  return {
    accountId: String(account.id),
    sessionId: String(account.session_id),
    handle: String(account.handle),
    isAdmin: account.is_admin === true,
    clubs: await loadMemberships(sql, String(account.id)),
  };
}

export function membershipOf(actor: Actor | null, clubId: string): Membership | null {
  if (!actor || !clubId) return null;
  return actor.clubs.find((m) => m.clubId === clubId) || null;
}

export function isClubAdmin(actor: Actor | null, clubId: string) {
  if (!actor) return false;
  if (actor.isAdmin) return true;
  return membershipOf(actor, clubId)?.role === "admin";
}

/** Club admins and approvers (and the main admin) may enter, edit and approve any result. */
export function isApprover(actor: Actor | null, clubId: string) {
  if (!actor) return false;
  if (isClubAdmin(actor, clubId)) return true;
  return membershipOf(actor, clubId)?.role === "approver";
}

export function requireActor(actor: Actor | null): Actor {
  if (!actor) throw new ApiError("Connect your account to do this.", 401);
  return actor;
}

export function requireAdmin(actor: Actor | null) {
  if (!actor) throw new ApiError("Connect as the main admin to do this.", 401);
  if (!actor.isAdmin) throw new ApiError("Only the main admin can do this.", 403);
}

export function requireClubAdmin(actor: Actor | null, clubId: string) {
  if (!actor) throw new ApiError("Connect as a club admin to do this.", 401);
  if (!clubId || !isClubAdmin(actor, clubId)) {
    throw new ApiError("Only an admin of this club can do this.", 403);
  }
}

export function requireApprover(actor: Actor | null, clubId: string) {
  if (!actor) throw new ApiError("Connect as a club admin or approver to do this.", 401);
  if (!clubId || !isApprover(actor, clubId)) {
    throw new ApiError("Only a club admin or approver can do this.", 403);
  }
}

/** Name to show as "entered by" / "approved by": the linked player's name, else the nickname. */
export async function actorLabel(sql: Sql, actor: Actor, clubId: string): Promise<string> {
  const m = membershipOf(actor, clubId);
  if (m?.playerId) {
    const rows = await sql<{ player_name: string }[]>`
      select player_name from alex.players where club_id = ${clubId} and player_id = ${m.playerId}
    `;
    const name = str(rows[0]?.player_name);
    if (name) return name;
  }
  return actor.handle;
}

/** Account summary returned to the client: memberships with club and player names. */
async function accountSummary(sql: Sql, accountId: string) {
  const rows = await sql<{ id: string; handle: string; is_admin: boolean }[]>`
    select id, handle, is_admin from alex.accounts where id = ${accountId}
  `;
  const account = rows[0];
  if (!account) throw new ApiError("Account not found", 404);
  const clubs = await sql<{
    club_id: string;
    club_name: string;
    status: string;
    player_id: string | null;
    player_name: string | null;
    role: string;
  }[]>`
    select ac.club_id, c.name as club_name, c.status, ac.player_id, p.player_name, ac.role
      from alex.account_clubs ac
      join alex.clubs c on c.club_id = ac.club_id
      left join alex.players p on p.club_id = ac.club_id and p.player_id = ac.player_id
     where ac.account_id = ${accountId}
     order by c.name
  `;
  return {
    id: String(account.id),
    handle: String(account.handle),
    isAdmin: account.is_admin === true,
    clubs: clubs.map((c) => ({
      clubId: c.club_id,
      clubName: c.club_name,
      clubStatus: c.status,
      playerId: c.player_id || "",
      playerName: c.player_name || "",
      role: normRole(c.role),
    })),
  };
}

/* ---------- invites ---------- */

type InviteRow = {
  id: string;
  purpose: string;
  club_id: string | null;
  player_id: string | null;
  role: string | null;
  make_admin: boolean;
  account_id: string | null;
};

async function findPendingInvite(sql: Sql, code: string, purpose: "invite" | "reset"): Promise<InviteRow | null> {
  const rows = await sql<InviteRow[]>`
    select id, purpose, club_id, player_id, role, make_admin, account_id
      from alex.invites
     where code_hash = ${await sha256Hex(code)}
       and purpose = ${purpose}
       and used_at is null
       and expires_at > now()
     limit 1
  `;
  return rows[0] || null;
}

/** Atomically marks the invite used; false if someone else used it first. */
async function claimInvite(sql: Sql, inviteId: string) {
  const rows = await sql`
    update alex.invites set used_at = now() where id = ${inviteId} and used_at is null returning id
  `;
  return rows.length > 0;
}

async function unclaimInvite(sql: Sql, inviteId: string) {
  await sql`update alex.invites set used_at = null, used_by = null where id = ${inviteId}`;
}

async function playerIsLinked(sql: Sql, clubId: string, playerId: string) {
  const rows = await sql`
    select 1 from alex.account_clubs where club_id = ${clubId} and player_id = ${playerId} limit 1
  `;
  return rows.length > 0;
}

async function describeInvite(sql: Sql, invite: InviteRow) {
  let clubName = "";
  let playerName = "";
  if (invite.club_id) {
    const c = await sql<{ name: string }[]>`select name from alex.clubs where club_id = ${invite.club_id}`;
    clubName = String(c[0]?.name || invite.club_id);
  }
  if (invite.club_id && invite.player_id) {
    const p = await sql<{ player_name: string }[]>`
      select player_name from alex.players where club_id = ${invite.club_id} and player_id = ${invite.player_id}
    `;
    playerName = String(p[0]?.player_name || "");
  }
  return {
    clubId: invite.club_id || "",
    clubName,
    playerId: invite.player_id || "",
    playerName,
    role: invite.role || "",
    makeAdmin: invite.make_admin === true,
  };
}

/**
 * Add (or upgrade) a club membership from an invite. An existing membership in
 * that club keeps the higher role and gains the invite's player when it had none.
 */
async function applyClubInvite(sql: Sql, accountId: string, invite: InviteRow) {
  if (!invite.club_id) return;
  const role = normRole(invite.role);
  const existing = await sql<{ player_id: string | null; role: string }[]>`
    select player_id, role from alex.account_clubs where account_id = ${accountId} and club_id = ${invite.club_id}
  `;
  if (!existing[0]) {
    await sql`
      insert into alex.account_clubs (account_id, club_id, player_id, role)
      values (${accountId}, ${invite.club_id}, ${invite.player_id}, ${role})
    `;
    return;
  }
  const cur = existing[0];
  if (invite.player_id && cur.player_id && cur.player_id !== invite.player_id) {
    throw new ApiError("Your account is already linked to a different player in that club.");
  }
  const rank: Record<ClubRole, number> = { player: 0, approver: 1, admin: 2 };
  const nextRole = rank[role] > rank[normRole(cur.role)] ? role : normRole(cur.role);
  await sql`
    update alex.account_clubs
       set player_id = coalesce(player_id, ${invite.player_id}),
           role = ${nextRole},
           updated_at = now()
     where account_id = ${accountId} and club_id = ${invite.club_id}
  `;
}

/* ---------- public account actions ---------- */

export async function previewInvite(sql: Sql, req: Request, data: Data) {
  limit("preview:" + clientIp(req));
  const code = normCode(data.inviteCode);
  if (!code) throw new ApiError("Invite code is required");
  const invite = await findPendingInvite(sql, code, "invite");
  if (!invite) throw new ApiError("Invite code is invalid, used, or expired", 403);
  return { success: true, invite: await describeInvite(sql, invite) };
}

export async function registerAccount(sql: Sql, req: Request, data: Data) {
  limit("register:" + clientIp(req));
  const code = normCode(data.inviteCode);
  const handle = normHandle(data.handle);
  const password = String(data.password ?? "");
  if (!code) throw new ApiError("Invite code is required");
  validateHandle(handle);
  validatePassword(password);

  const invite = await findPendingInvite(sql, code, "invite");
  if (!invite) throw new ApiError("Invite code is invalid, used, or expired", 403);

  const taken = await sql`select 1 from alex.accounts where handle = ${handle} limit 1`;
  if (taken.length) throw new ApiError("That nickname is already taken");
  if (invite.club_id && invite.player_id && (await playerIsLinked(sql, invite.club_id, invite.player_id))) {
    throw new ApiError("That player already has an account. Ask your club admin for help.");
  }
  if (!(await claimInvite(sql, invite.id))) throw new ApiError("Invite code is invalid, used, or expired", 403);

  let accountId = "";
  try {
    const hash = bcrypt.hashSync(password, BCRYPT_COST);
    const created = await sql<{ id: string }[]>`
      insert into alex.accounts (handle, password_hash, is_admin)
      values (${handle}, ${hash}, ${invite.make_admin === true})
      returning id
    `;
    accountId = String(created[0]!.id);
    await applyClubInvite(sql, accountId, invite);
  } catch (err) {
    if (accountId) await sql`delete from alex.accounts where id = ${accountId}`;
    await unclaimInvite(sql, invite.id);
    if (isUniqueViolation(err)) throw new ApiError("That nickname or player is already taken.");
    throw err;
  }
  await sql`update alex.invites set used_by = ${accountId} where id = ${invite.id}`;

  const sessionToken = await issueSession(sql, accountId);
  return { success: true, sessionToken, account: await accountSummary(sql, accountId) };
}

/** A signed-in account redeems an invite to join a club (or gain a role or admin rights). */
export async function redeemInvite(sql: Sql, actorIn: Actor | null, req: Request, data: Data) {
  const actor = requireActor(actorIn);
  limit("redeem:" + clientIp(req));
  const code = normCode(data.inviteCode);
  if (!code) throw new ApiError("Invite code is required");
  const invite = await findPendingInvite(sql, code, "invite");
  if (!invite) throw new ApiError("Invite code is invalid, used, or expired", 403);
  if (invite.club_id && invite.player_id) {
    const mine = membershipOf(actor, invite.club_id);
    if (mine?.playerId === invite.player_id) throw new ApiError("Your account is already linked to that player.");
    if (await playerIsLinked(sql, invite.club_id, invite.player_id)) {
      throw new ApiError("That player already has an account. Ask your club admin for help.");
    }
  }
  if (!(await claimInvite(sql, invite.id))) throw new ApiError("Invite code is invalid, used, or expired", 403);
  try {
    await applyClubInvite(sql, actor.accountId, invite);
  } catch (err) {
    await unclaimInvite(sql, invite.id);
    if (isUniqueViolation(err)) throw new ApiError("That player already has an account.");
    throw err;
  }
  if (invite.make_admin) {
    await sql`update alex.accounts set is_admin = true, updated_at = now() where id = ${actor.accountId}`;
  }
  await sql`update alex.invites set used_by = ${actor.accountId} where id = ${invite.id}`;
  return { success: true, account: await accountSummary(sql, actor.accountId) };
}

export async function connectAccount(sql: Sql, req: Request, data: Data) {
  limit("connect:" + clientIp(req));
  const handle = normHandle(data.handle);
  const password = String(data.password ?? "");
  if (!handle || !password) throw new ApiError("Nickname and password are required");
  limit("connect-h:" + handle);
  const rows = await sql<{ id: string; password_hash: string; disabled_at: string | null }[]>`
    select id, password_hash, disabled_at from alex.accounts where handle = ${handle} limit 1
  `;
  const account = rows[0];
  if (!account || !bcrypt.compareSync(password, String(account.password_hash))) {
    throw new ApiError("Nickname or password is wrong", 403);
  }
  if (account.disabled_at) throw new ApiError("This account has been disabled.", 403);
  const sessionToken = await issueSession(sql, String(account.id));
  return { success: true, sessionToken, account: await accountSummary(sql, String(account.id)) };
}

export async function whoAmI(sql: Sql, actor: Actor | null, token: unknown) {
  if (!actor) throw new ApiError("Session expired. Connect again.", 401);
  await sql`
    update alex.sessions
       set last_seen_at = now(), expires_at = now() + make_interval(days => ${SESSION_DAYS})
     where token_hash = ${await sha256Hex(String(token).trim())}
  `;
  await sql`update alex.accounts set last_seen_at = now() where id = ${actor.accountId}`;
  return { success: true, account: await accountSummary(sql, actor.accountId) };
}

export async function signOut(sql: Sql, token: unknown) {
  const raw = typeof token === "string" ? token.trim() : "";
  if (raw) {
    await sql`
      update alex.sessions set revoked_at = now()
       where token_hash = ${await sha256Hex(raw)} and revoked_at is null
    `;
  }
  return { success: true };
}

export async function changePassword(sql: Sql, actorIn: Actor | null, req: Request, data: Data) {
  const actor = requireActor(actorIn);
  limit("chpw:" + clientIp(req));
  if (!rateOk("chpw-a:" + actor.accountId, 8)) throw new ApiError("Too many attempts. Try again later.", 429);
  const current = String(data.currentPassword ?? "");
  const next = String(data.newPassword ?? "");
  validatePassword(next);
  const rows = await sql<{ password_hash: string }[]>`
    select password_hash from alex.accounts where id = ${actor.accountId}
  `;
  if (!rows[0] || !bcrypt.compareSync(current, String(rows[0].password_hash))) {
    throw new ApiError("Current password is wrong", 403);
  }
  const passwordHash = bcrypt.hashSync(next, BCRYPT_COST);
  // The new password, and every other device signed out (this one stays connected).
  await sql.begin(async (tx) => {
    await tx`
      update alex.accounts set password_hash = ${passwordHash}, updated_at = now()
       where id = ${actor.accountId}
    `;
    await tx`
      update alex.sessions set revoked_at = now()
       where account_id = ${actor.accountId}
         and id <> ${actor.sessionId}
         and revoked_at is null
    `;
  });
  return { success: true };
}

export async function resetPassword(sql: Sql, req: Request, data: Data) {
  limit("reset:" + clientIp(req));
  const handle = normHandle(data.handle);
  const code = normCode(data.resetCode);
  const newPassword = String(data.newPassword ?? "");
  if (!handle || !code) throw new ApiError("Nickname and reset code are required");
  validatePassword(newPassword);
  const rows = await sql<{ id: string; disabled_at: string | null }[]>`
    select id, disabled_at from alex.accounts where handle = ${handle} limit 1
  `;
  const account = rows[0];
  if (!account) throw new ApiError("Nickname or reset code is wrong", 403);
  if (account.disabled_at) throw new ApiError("This account has been disabled.", 403);
  const invite = await findPendingInvite(sql, code, "reset");
  if (!invite || String(invite.account_id) !== String(account.id)) {
    throw new ApiError("Nickname or reset code is wrong", 403);
  }
  if (!(await claimInvite(sql, invite.id))) throw new ApiError("Nickname or reset code is wrong", 403);
  await sql`
    update alex.accounts set password_hash = ${bcrypt.hashSync(newPassword, BCRYPT_COST)}, updated_at = now()
     where id = ${account.id}
  `;
  await sql`update alex.invites set used_by = ${account.id} where id = ${invite.id}`;
  await sql`update alex.sessions set revoked_at = now() where account_id = ${account.id} and revoked_at is null`;
  return { success: true };
}

/* ---------- club admin / main admin management ---------- */

async function getAccount(sql: Sql, accountId: string) {
  if (!accountId || !isUuid(accountId)) throw new ApiError("accountId is required");
  const rows = await sql<{ id: string; handle: string; is_admin: boolean }[]>`
    select id, handle, is_admin from alex.accounts where id = ${accountId}
  `;
  if (!rows[0]) throw new ApiError("Account not found", 404);
  return rows[0];
}

async function getMembership(sql: Sql, accountId: string, clubId: string) {
  const rows = await sql<{ player_id: string | null; role: string }[]>`
    select player_id, role from alex.account_clubs where account_id = ${accountId} and club_id = ${clubId}
  `;
  return rows[0] || null;
}

async function holdsAnyClubAdmin(sql: Sql, accountId: string) {
  const rows = await sql`
    select 1 from alex.account_clubs where account_id = ${accountId} and role = 'admin' limit 1
  `;
  return rows.length > 0;
}

async function clubExists(sql: Sql, clubId: string) {
  const rows = await sql`select 1 from alex.clubs where club_id = ${clubId}`;
  return rows.length > 0;
}

/**
 * Issue a one-time code.
 * purpose 'invite':
 *   { playerId, role: 'player'|'approver'|'admin' } for the request's club. Club admins may
 *   issue any club role for their own club. Approvers and club admins need no player.
 *   { makeAdmin: true } with no club = main admin invite (main admin only).
 * purpose 'reset': { accountId } — the main admin for anyone; a club admin for accounts in
 *   their club that are not the main admin and not a club admin anywhere.
 */
export async function issueInvite(sql: Sql, actor: Actor | null, clubIdCtx: string, data: Data) {
  const purpose = str(data.purpose) || "invite";
  const clubId = (str(data.clubId) || clubIdCtx).toLowerCase();
  const label = str(data.label).slice(0, 80) || null;
  const code = randomCode(8);
  const codeHash = await sha256Hex(code);
  const issuedBy = actor?.accountId ?? null;

  if (purpose === "reset") {
    const accountId = str(data.accountId);
    const target = await getAccount(sql, accountId);
    if (!actor?.isAdmin) {
      requireClubAdmin(actor, clubId);
      if (!(await getMembership(sql, accountId, clubId))) {
        throw new ApiError("That account is not part of this club.", 403);
      }
      if (target.is_admin || (await holdsAnyClubAdmin(sql, accountId))) {
        throw new ApiError("Only the main admin can reset an admin's password.", 403);
      }
    }
    const rows = await sql<{ expires_at: Date }[]>`
      insert into alex.invites (purpose, code_hash, club_id, account_id, issued_by, label, expires_at)
      values ('reset', ${codeHash}, ${clubId || null}, ${accountId}, ${issuedBy}, ${label},
              now() + make_interval(hours => ${RESET_HOURS}))
      returning expires_at
    `;
    return { success: true, code, purpose: "reset", handle: target.handle, expiresAt: rows[0]!.expires_at };
  }

  if (purpose !== "invite") throw new ApiError("purpose must be invite or reset");
  const makeAdmin = data.makeAdmin === true || data.makeAdmin === "true";

  if (makeAdmin) {
    requireAdmin(actor);
    const rows = await sql<{ expires_at: Date }[]>`
      insert into alex.invites (purpose, code_hash, make_admin, issued_by, label, expires_at)
      values ('invite', ${codeHash}, true, ${issuedBy}, ${label}, now() + make_interval(days => ${INVITE_DAYS}))
      returning expires_at
    `;
    return { success: true, code, purpose: "invite", makeAdmin: true, expiresAt: rows[0]!.expires_at };
  }

  if (!clubId || !(await clubExists(sql, clubId))) throw new ApiError("Club not found", 404);
  requireClubAdmin(actor, clubId);
  const role = normRole(data.role);
  const playerId = str(data.playerId) || null;
  if (role === "player" && !playerId) throw new ApiError("Choose the player this invite is for.");

  let playerName = "";
  if (playerId) {
    if (!isUuid(playerId)) throw new ApiError("Player not found in this club", 404);
    const players = await sql<{ player_name: string }[]>`
      select player_name from alex.players where club_id = ${clubId} and player_id = ${playerId}
    `;
    if (!players[0]) throw new ApiError("Player not found in this club", 404);
    if (await playerIsLinked(sql, clubId, playerId)) throw new ApiError("That player already has an account.");
    playerName = String(players[0].player_name || "");
    // One live invite per player: retire any older pending ones.
    await sql`
      update alex.invites set used_at = now()
       where purpose = 'invite' and club_id = ${clubId} and player_id = ${playerId} and used_at is null
    `;
  }

  const rows = await sql<{ expires_at: Date }[]>`
    insert into alex.invites (purpose, code_hash, club_id, player_id, role, issued_by, label, expires_at)
    values ('invite', ${codeHash}, ${clubId}, ${playerId}, ${role}, ${issuedBy}, ${label},
            now() + make_interval(days => ${INVITE_DAYS}))
    returning expires_at
  `;
  return { success: true, code, purpose: "invite", playerName, role, makeAdmin: false, expiresAt: rows[0]!.expires_at };
}

export async function revokeInvite(sql: Sql, actor: Actor | null, data: Data) {
  const inviteId = str(data.inviteId);
  if (!isUuid(inviteId)) throw new ApiError("inviteId is required");
  const rows = await sql<{ club_id: string | null; make_admin: boolean }[]>`
    select club_id, make_admin from alex.invites where id = ${inviteId}
  `;
  const invite = rows[0];
  if (!invite) throw new ApiError("Invite not found", 404);
  if (invite.club_id && !invite.make_admin) requireClubAdmin(actor, invite.club_id);
  else requireAdmin(actor);
  await sql`update alex.invites set used_at = now() where id = ${inviteId} and used_at is null`;
  return { success: true };
}

/** Members and players of a club, plus pending codes for that club. */
export async function listClubAccounts(sql: Sql, actor: Actor | null, clubId: string) {
  requireClubAdmin(actor, clubId);
  const [players, members, invites] = await Promise.all([
    sql<{ player_id: string; player_name: string; active: boolean }[]>`
      select player_id, player_name, active from alex.players where club_id = ${clubId} order by player_name
    `,
    sql<{
      account_id: string;
      player_id: string | null;
      role: string;
      handle: string;
      is_admin: boolean;
      disabled_at: string | null;
      last_seen_at: string | null;
    }[]>`
      select ac.account_id, ac.player_id, ac.role, a.handle, a.is_admin, a.disabled_at, a.last_seen_at
        from alex.account_clubs ac
        join alex.accounts a on a.id = ac.account_id
       where ac.club_id = ${clubId}
       order by a.handle
    `,
    sql<{
      id: string;
      purpose: string;
      player_id: string | null;
      role: string | null;
      handle: string | null;
      label: string | null;
      expires_at: string;
    }[]>`
      select i.id, i.purpose, i.player_id, i.role, a.handle, i.label, i.expires_at
        from alex.invites i
        left join alex.accounts a on a.id = i.account_id
       where i.club_id = ${clubId} and i.used_at is null and i.expires_at > now()
       order by i.created_at desc
    `,
  ]);
  const names = new Map(players.map((p) => [String(p.player_id), String(p.player_name)]));
  const memberByPlayer = new Map(members.filter((m) => m.player_id).map((m) => [String(m.player_id), m]));
  const memberOut = (m: typeof members[number]) => ({
    id: String(m.account_id),
    handle: String(m.handle),
    role: normRole(m.role),
    playerId: m.player_id || "",
    playerName: m.player_id ? names.get(String(m.player_id)) || "" : "",
    isAdmin: m.is_admin === true,
    disabled: !!m.disabled_at,
    lastSeenAt: m.last_seen_at,
  });
  return {
    success: true,
    players: players.map((p) => {
      const m = memberByPlayer.get(String(p.player_id));
      return {
        playerId: String(p.player_id),
        playerName: String(p.player_name),
        active: p.active,
        account: m ? memberOut(m) : null,
      };
    }),
    members: members.map(memberOut),
    invites: invites.map((i) => ({
      id: String(i.id),
      purpose: i.purpose,
      playerId: i.player_id || "",
      playerName: i.player_id ? names.get(String(i.player_id)) || "" : "",
      role: i.role || "",
      handle: i.handle || "",
      label: i.label || "",
      expiresAt: i.expires_at,
    })),
  };
}

/** Remove an account from a club. Club admins may remove anyone but themselves. */
export async function unlinkAccount(sql: Sql, actor: Actor | null, clubIdCtx: string, data: Data) {
  const accountId = str(data.accountId);
  const clubId = (str(data.clubId) || clubIdCtx).toLowerCase();
  requireClubAdmin(actor, clubId);
  if (!isUuid(accountId)) throw new ApiError("accountId is required");
  if (accountId === actor!.accountId && !actor!.isAdmin) {
    throw new ApiError("You can't remove yourself from the club. Ask another club admin.");
  }
  const rows = await sql`
    delete from alex.account_clubs where account_id = ${accountId} and club_id = ${clubId} returning account_id
  `;
  if (!rows.length) throw new ApiError("That account is not part of this club.", 404);
  return { success: true };
}

/** Change a member's role, and optionally the player they are linked to. */
export async function setClubRole(sql: Sql, actor: Actor | null, clubIdCtx: string, data: Data) {
  const accountId = str(data.accountId);
  const clubId = (str(data.clubId) || clubIdCtx).toLowerCase();
  requireClubAdmin(actor, clubId);
  if (!isUuid(accountId)) throw new ApiError("accountId is required");
  const membership = await getMembership(sql, accountId, clubId);
  if (!membership) throw new ApiError("That account is not part of this club.", 404);
  const role = normRole(data.role);
  if (accountId === actor!.accountId && !actor!.isAdmin && role !== "admin") {
    throw new ApiError("You can't remove your own club admin role. Ask another club admin.");
  }
  if (role === "player" && !membership.player_id) {
    throw new ApiError("Link this account to a player before making it a player-only account.");
  }
  await sql`
    update alex.account_clubs set role = ${role}, updated_at = now()
     where account_id = ${accountId} and club_id = ${clubId}
  `;
  return { success: true, role };
}

/**
 * Club admin: link a member of the club (themselves included) to one of its players, or unlink
 * them (playerId ''). A player-only account must keep a player. Open invite codes for the newly
 * linked player stop working.
 */
export async function setMemberPlayer(sql: Sql, actor: Actor | null, clubIdCtx: string, data: Data) {
  const accountId = str(data.accountId);
  const clubId = (str(data.clubId) || clubIdCtx).toLowerCase();
  requireClubAdmin(actor, clubId);
  if (!isUuid(accountId)) throw new ApiError("accountId is required");
  const membership = await getMembership(sql, accountId, clubId);
  if (!membership) throw new ApiError("That account is not part of this club.", 404);
  const playerId = str(data.playerId) || null;
  if (!playerId && membership.role === "player") {
    throw new ApiError("A player account needs a player. Give it another role first, or remove it.");
  }
  if (playerId) {
    if (!isUuid(playerId)) throw new ApiError("Player not found in this club", 404);
    const players = await sql`select 1 from alex.players where club_id = ${clubId} and player_id = ${playerId}`;
    if (!players.length) throw new ApiError("Player not found in this club", 404);
  }
  try {
    await sql`
      update alex.account_clubs set player_id = ${playerId}, updated_at = now()
       where account_id = ${accountId} and club_id = ${clubId}
    `;
  } catch (err) {
    if (isUniqueViolation(err)) throw new ApiError("That player is already linked to another account.");
    throw err;
  }
  if (playerId) {
    await sql`
      update alex.invites set used_at = now()
       where purpose = 'invite' and club_id = ${clubId} and player_id = ${playerId} and used_at is null
    `;
  }
  return { success: true, playerId: playerId || "" };
}

/** Main admin links an existing account to a club (optionally to a player, with a role). */
export async function linkAccount(sql: Sql, actor: Actor | null, clubIdCtx: string, data: Data) {
  requireAdmin(actor);
  const clubId = (str(data.clubId) || clubIdCtx).toLowerCase();
  const playerId = str(data.playerId) || null;
  const role = normRole(data.role);
  if (!clubId || !(await clubExists(sql, clubId))) throw new ApiError("Club not found", 404);
  let account;
  if (str(data.handle)) {
    const rows = await sql<{ id: string; handle: string; is_admin: boolean }[]>`
      select id, handle, is_admin from alex.accounts where handle = ${normHandle(data.handle)}
    `;
    if (!rows[0]) throw new ApiError("No account has that nickname", 404);
    account = rows[0];
  } else {
    account = await getAccount(sql, str(data.accountId));
  }
  if (role === "player" && !playerId) throw new ApiError("Choose the player to link.");
  if (playerId) {
    if (!isUuid(playerId)) throw new ApiError("Player not found in this club", 404);
    const players = await sql`select 1 from alex.players where club_id = ${clubId} and player_id = ${playerId}`;
    if (!players.length) throw new ApiError("Player not found in this club", 404);
  }
  const existing = await getMembership(sql, String(account.id), clubId);
  try {
    if (existing) {
      if (playerId && existing.player_id && existing.player_id !== playerId) {
        throw new ApiError(`${account.handle} is already linked to another player in this club. Unlink that first.`);
      }
      await sql`
        update alex.account_clubs
           set player_id = coalesce(${playerId}, player_id), role = ${role}, updated_at = now()
         where account_id = ${account.id} and club_id = ${clubId}
      `;
    } else {
      await sql`
        insert into alex.account_clubs (account_id, club_id, player_id, role)
        values (${account.id}, ${clubId}, ${playerId}, ${role})
      `;
    }
  } catch (err) {
    if (isUniqueViolation(err)) throw new ApiError("That player is already linked to another account.");
    throw err;
  }
  if (playerId) {
    await sql`
      update alex.invites set used_at = now()
       where purpose = 'invite' and club_id = ${clubId} and player_id = ${playerId} and used_at is null
    `;
  }
  return { success: true, handle: account.handle, role };
}

export async function listAccounts(sql: Sql, actor: Actor | null) {
  requireAdmin(actor);
  const [accounts, links, pending] = await Promise.all([
    sql<{
      id: string;
      handle: string;
      is_admin: boolean;
      disabled_at: string | null;
      last_seen_at: string | null;
      created_at: string;
    }[]>`
      select id, handle, is_admin, disabled_at, last_seen_at, created_at from alex.accounts order by handle
    `,
    sql<{
      account_id: string;
      club_id: string;
      club_name: string;
      player_id: string | null;
      player_name: string | null;
      role: string;
    }[]>`
      select ac.account_id, ac.club_id, c.name as club_name, ac.player_id, p.player_name, ac.role
        from alex.account_clubs ac
        join alex.clubs c on c.club_id = ac.club_id
        left join alex.players p on p.club_id = ac.club_id and p.player_id = ac.player_id
       order by c.name
    `,
    sql<{ id: string; created_at: string; expires_at: string; label: string | null }[]>`
      select id, created_at, expires_at, label from alex.invites
       where purpose = 'invite' and make_admin = true and club_id is null
         and used_at is null and expires_at > now()
       order by created_at desc
    `,
  ]);
  return {
    success: true,
    accounts: accounts.map((a) => ({
      id: String(a.id),
      handle: String(a.handle),
      isAdmin: a.is_admin === true,
      disabled: !!a.disabled_at,
      lastSeenAt: a.last_seen_at,
      createdAt: a.created_at,
      clubs: links
        .filter((l) => String(l.account_id) === String(a.id))
        .map((l) => ({
          clubId: l.club_id,
          clubName: l.club_name,
          playerId: l.player_id || "",
          playerName: l.player_name || "",
          role: normRole(l.role),
        })),
    })),
    adminInvites: pending.map((i) => ({
      id: String(i.id),
      label: i.label || "",
      createdAt: i.created_at,
      expiresAt: i.expires_at,
    })),
  };
}

export async function setAccountAdmin(sql: Sql, actor: Actor | null, data: Data) {
  requireAdmin(actor);
  const accountId = str(data.accountId);
  const isAdmin = data.isAdmin === true || data.isAdmin === "true";
  if (!isAdmin && accountId === actor!.accountId) throw new ApiError("You can't remove your own admin rights.");
  await getAccount(sql, accountId);
  await sql`update alex.accounts set is_admin = ${isAdmin}, updated_at = now() where id = ${accountId}`;
  return { success: true, isAdmin };
}

export async function setAccountDisabled(sql: Sql, actor: Actor | null, data: Data) {
  requireAdmin(actor);
  const accountId = str(data.accountId);
  const disabled = data.disabled === true || data.disabled === "true";
  if (disabled && accountId === actor!.accountId) throw new ApiError("You can't disable your own account.");
  await getAccount(sql, accountId);
  await sql`
    update alex.accounts
       set disabled_at = case when ${disabled} then now() else null end, updated_at = now()
     where id = ${accountId}
  `;
  if (disabled) {
    await sql`update alex.sessions set revoked_at = now() where account_id = ${accountId} and revoked_at is null`;
  }
  return { success: true, disabled };
}
