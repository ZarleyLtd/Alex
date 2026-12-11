// Feedback reports: bugs and ideas sent from inside the app, with what the reporter was looking
// at. Plan: docs/plans/feedback-reports.md. A Claude skill reviews new reports and sets their
// status; the Reports page lists them.
//
// Who may send: mayReport() (main admin only for now; widen it here and in feedback-report.js).
// Who may see: the reporter sees their own reports, the main admin sees all of them.
// Images: private bucket alex-feedback, <reportId>/<n>.<ext>, served through signed URLs.

import { type Actor, requireActor, requireAdmin } from "./accounts.ts";
import { loadClub, normClubId } from "./clubs.ts";
import { ApiError, type Data, type Sql, iso, optText, optUuid, str, uuidField } from "./db.ts";
import { FEEDBACK_BUCKET, decodeImage, extFor, remove, signedUrl, upload } from "./storage.ts";

const KINDS = ["bug", "idea"] as const;
const STATUSES = ["new", "planned", "done", "declined", "duplicate"] as const;
const MAX_DESCRIPTION = 5000;
const MAX_PAGE_TEXT = 60_000;
const MAX_CONTEXT = 30_000;
const MAX_IMAGES = 3;
const MAX_PER_HOUR = 30;
/** Query parameters that may carry secrets; removed from the recorded URL. */
const SECRET_PARAMS = ["invite", "code", "token", "reset", "sessiontoken", "password"];

type ReportRow = {
  id: string;
  club_id: string | null;
  account_id: string | null;
  reporter_handle: string;
  reporter_role: string;
  kind: string;
  description: string;
  page: string | null;
  url: string | null;
  app_version: string | null;
  context: Record<string, unknown>;
  page_text: string | null;
  image_paths: string[];
  status: string;
  review_note: string | null;
  plan_ref: string | null;
  duplicate_of: string | null;
  reviewed_at: Date | null;
  created_at: Date;
  updated_at: Date;
  club_name?: string | null;
};

/** Who may send a report. Main admin only for now. */
export function mayReport(actor: Actor | null): boolean {
  return !!actor?.isAdmin;
}

function reporterRole(actor: Actor, clubId: string | null): string {
  if (actor.isAdmin) return "main-admin";
  const m = clubId ? actor.clubs.find((c) => c.clubId === clubId) : null;
  if (m?.role === "admin") return "club-admin";
  if (m?.role === "approver") return "approver";
  return "player";
}

function cleanUrl(raw: unknown): string | null {
  const s = str(raw).slice(0, 2000);
  if (!s) return null;
  try {
    const u = new URL(s);
    for (const key of [...u.searchParams.keys()]) {
      if (SECRET_PARAMS.includes(key.toLowerCase())) u.searchParams.delete(key);
    }
    return u.toString();
  } catch {
    return null;
  }
}

function oneOf<T extends string>(v: unknown, list: readonly T[], label: string): T {
  const s = str(v).toLowerCase();
  if ((list as readonly string[]).includes(s)) return s as T;
  throw new ApiError(`${label} is not valid`);
}

function toReport(r: ReportRow, full: boolean) {
  const out: Record<string, unknown> = {
    id: r.id,
    clubId: r.club_id,
    clubName: r.club_name ?? (r.context?.clubName as string | undefined) ?? null,
    reporterHandle: r.reporter_handle,
    reporterRole: r.reporter_role,
    kind: r.kind,
    description: r.description,
    page: r.page,
    url: r.url,
    appVersion: r.app_version,
    imageCount: r.image_paths.length,
    status: r.status,
    reviewNote: r.review_note,
    planRef: r.plan_ref,
    duplicateOf: r.duplicate_of,
    reviewedAt: iso(r.reviewed_at),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
  if (full) {
    out.context = r.context || {};
    out.pageText = r.page_text;
  }
  return out;
}

async function loadReport(sql: Sql, id: string): Promise<ReportRow> {
  const rows = await sql<ReportRow[]>`
    select f.*, c.name as club_name
      from alex.feedback_reports f
      left join alex.clubs c on c.club_id = f.club_id
     where f.id = ${id}`;
  if (!rows[0]) throw new ApiError("Report not found", 404);
  return rows[0];
}

/** The reporter of this report, or the main admin. */
function requireReader(actor: Actor | null, r: ReportRow): Actor {
  const a = requireActor(actor);
  if (a.isAdmin || (r.account_id && r.account_id === a.accountId)) return a;
  throw new ApiError("Report not found", 404);
}

/* ---------- send ---------- */

export async function submitFeedback(sql: Sql, actor: Actor | null, clubIdCtx: string, data: Data) {
  const a = requireActor(actor);
  if (!mayReport(a)) throw new ApiError("Only the main admin can send reports for now.", 403);

  const kind = oneOf(data.kind, KINDS, "Kind");
  const description = str(data.description);
  if (!description) throw new ApiError("Describe the bug or idea");
  if (description.length > MAX_DESCRIPTION) {
    throw new ApiError(`The description is too long (${MAX_DESCRIPTION} characters at most)`);
  }

  const rawContext = data.context && typeof data.context === "object" && !Array.isArray(data.context)
    ? { ...(data.context as Record<string, unknown>) }
    : {};
  // A report about a club page that won't load is still worth keeping: record the ID asked for.
  const requested = normClubId(clubIdCtx);
  const club = requested ? await loadClub(sql, requested) : null;
  if (requested && !club) rawContext.requestedClubId = requested;
  if (club) rawContext.clubName = club.name;
  // Pass the object itself: postgres.js JSON-encodes jsonb parameters (a string would be stored as a string).
  if (JSON.stringify(rawContext).length > MAX_CONTEXT) throw new ApiError("The captured details are too large");

  const imagesIn = Array.isArray(data.images) ? data.images : [];
  if (imagesIn.length > MAX_IMAGES) throw new ApiError(`${MAX_IMAGES} pictures at most`);
  const images = imagesIn.map((img) => {
    const o = (img && typeof img === "object" ? img : {}) as Data;
    return decodeImage(o.base64 ?? o.data, o.mimeType ?? o.mime);
  });

  const recent = await sql<{ n: number }[]>`
    select count(*)::int as n from alex.feedback_reports
     where account_id = ${a.accountId} and created_at > now() - interval '1 hour'`;
  if ((recent[0]?.n ?? 0) >= MAX_PER_HOUR) {
    throw new ApiError("Too many reports in the last hour. Try again later.", 429);
  }

  const id = crypto.randomUUID();
  const paths: string[] = [];
  try {
    for (let i = 0; i < images.length; i++) {
      const path = `${id}/${i + 1}.${extFor(images[i]!.mime)}`;
      await upload(FEEDBACK_BUCKET, path, images[i]!.bytes, images[i]!.mime);
      paths.push(path);
    }
    await sql`
      insert into alex.feedback_reports
        (id, club_id, account_id, reporter_handle, reporter_role, kind, description,
         page, url, app_version, context, page_text, image_paths)
      values
        (${id}, ${club ? club.club_id : null}, ${a.accountId}, ${a.handle},
         ${reporterRole(a, club ? club.club_id : null)}, ${kind}, ${description},
         ${optText(data.page, 60)}, ${cleanUrl(data.url)}, ${optText(data.appVersion, 60)},
         ${sql.json(rawContext as never)}, ${optText(data.pageText, MAX_PAGE_TEXT)}, ${paths}::text[])`;
  } catch (err) {
    await remove(FEEDBACK_BUCKET, paths).catch(() => {});
    throw err;
  }
  return { success: true, id };
}

/* ---------- read ---------- */

export async function listFeedback(sql: Sql, actor: Actor | null, data: Data) {
  const a = requireActor(actor);
  const all = a.isAdmin && !data.mine;
  const statusRaw = str(data.status).toLowerCase();
  const status = !statusRaw || statusRaw === "all" ? null : oneOf(statusRaw, STATUSES, "Status");
  const before = iso(data.before);
  const limitN = Math.min(Math.max(Number(data.limit) || 50, 1), 100);

  const mineOnly = all ? sql`true` : sql`f.account_id = ${a.accountId}`;
  const rows = await sql<ReportRow[]>`
    select f.id, f.club_id, f.account_id, f.reporter_handle, f.reporter_role, f.kind, f.description,
           f.page, f.url, f.app_version, f.context, f.image_paths, f.status, f.review_note,
           f.plan_ref, f.duplicate_of, f.reviewed_at, f.created_at, f.updated_at,
           c.name as club_name
      from alex.feedback_reports f
      left join alex.clubs c on c.club_id = f.club_id
     where ${mineOnly}
       ${status ? sql`and f.status = ${status}` : sql``}
       ${before ? sql`and f.created_at < ${before}` : sql``}
     order by f.created_at desc
     limit ${limitN + 1}`;
  const counts = await sql<{ status: string; n: number }[]>`
    select f.status, count(*)::int as n from alex.feedback_reports f where ${mineOnly} group by f.status`;

  const page = rows.slice(0, limitN);
  return {
    success: true,
    reports: page.map((r) => toReport(r, false)),
    counts: Object.fromEntries(STATUSES.map((s) => [s, counts.find((c) => c.status === s)?.n ?? 0])),
    nextBefore: rows.length > limitN ? iso(page[page.length - 1]!.created_at) : null,
    canReport: mayReport(a),
    canReview: a.isAdmin,
  };
}

export async function getFeedback(sql: Sql, actor: Actor | null, data: Data) {
  const r = await loadReport(sql, uuidField(data, "id", "Report"));
  requireReader(actor, r);
  const images = await Promise.all(r.image_paths.map(async (p) => ({ url: await signedUrl(FEEDBACK_BUCKET, p) })));
  return { success: true, report: { ...toReport(r, true), images } };
}

/* ---------- review ---------- */

export async function setFeedbackStatus(sql: Sql, actor: Actor | null, data: Data) {
  requireAdmin(actor);
  const id = uuidField(data, "id", "Report");
  const r = await loadReport(sql, id);
  const status = oneOf(data.status ?? r.status, STATUSES, "Status");
  const reviewNote = "reviewNote" in data ? optText(data.reviewNote, 2000) : r.review_note;
  const planRef = "planRef" in data ? optText(data.planRef, 300) : r.plan_ref;
  let duplicateOf = "duplicateOf" in data ? optUuid(data.duplicateOf) : r.duplicate_of;
  if (status !== "duplicate") duplicateOf = null;
  if (status === "duplicate") {
    if (!duplicateOf) throw new ApiError("Say which report this one duplicates");
    if (duplicateOf === id) throw new ApiError("A report can't duplicate itself");
    const other = await sql`select 1 from alex.feedback_reports where id = ${duplicateOf}`;
    if (!other.length) throw new ApiError("The report it duplicates was not found", 404);
  }
  await sql`
    update alex.feedback_reports
       set status = ${status}, review_note = ${reviewNote}, plan_ref = ${planRef},
           duplicate_of = ${duplicateOf},
           reviewed_at = ${status === "new" ? null : sql`coalesce(reviewed_at, now())`},
           updated_at = now()
     where id = ${id}`;
  return { success: true, report: toReport(await loadReport(sql, id), false) };
}

/**
 * Correct a report's kind or text, replace its pictures with marked copies, or add pictures: the
 * reporter while it is new, the reviewer at any status. images[]: { index (0-based in image_paths),
 * base64, mimeType } replaces; addImages[]: { base64, mimeType } adds, up to MAX_IMAGES in all.
 */
export async function editFeedback(sql: Sql, actor: Actor | null, data: Data) {
  const r = await loadReport(sql, uuidField(data, "id", "Report"));
  const a = requireReader(actor, r);
  if (!a.isAdmin && r.status !== "new") {
    throw new ApiError("Only new reports can be edited by their reporter.", 409);
  }
  const kind = "kind" in data ? oneOf(data.kind, KINDS, "Kind") : r.kind;
  const description = "description" in data ? str(data.description) : r.description;
  if (!description) throw new ApiError("Describe the bug or idea");
  if (description.length > MAX_DESCRIPTION) {
    throw new ApiError(`The description is too long (${MAX_DESCRIPTION} characters at most)`);
  }
  const imagesIn = Array.isArray(data.images) ? data.images : [];
  const seen = new Set<number>();
  const replace = imagesIn.map((img) => {
    const o = (img && typeof img === "object" ? img : {}) as Data;
    const index = Number(o.index);
    if (!Number.isInteger(index) || index < 0 || index >= r.image_paths.length || seen.has(index)) {
      throw new ApiError("That picture is not part of this report");
    }
    seen.add(index);
    return { index, ...decodeImage(o.base64 ?? o.data, o.mimeType ?? o.mime) };
  });
  const addIn = Array.isArray(data.addImages) ? data.addImages : [];
  if (r.image_paths.length + addIn.length > MAX_IMAGES) throw new ApiError(`${MAX_IMAGES} pictures at most`);
  const add = addIn.map((img) => {
    const o = (img && typeof img === "object" ? img : {}) as Data;
    return decodeImage(o.base64 ?? o.data, o.mimeType ?? o.mime);
  });
  // A marked picture overwrites the stored one at <reportId>/<n>.<ext>; the unmarked original isn't kept.
  const paths = [...r.image_paths];
  const old: string[] = [];
  for (const img of replace) {
    const path = `${r.id}/${img.index + 1}.${extFor(img.mime)}`;
    await upload(FEEDBACK_BUCKET, path, img.bytes, img.mime);
    if (paths[img.index] !== path) {
      old.push(paths[img.index]!);
      paths[img.index] = path;
    }
  }
  for (const img of add) {
    const path = `${r.id}/${paths.length + 1}.${extFor(img.mime)}`;
    await upload(FEEDBACK_BUCKET, path, img.bytes, img.mime);
    paths.push(path);
  }
  await sql`
    update alex.feedback_reports
       set kind = ${kind}, description = ${description}, image_paths = ${paths}::text[], updated_at = now()
     where id = ${r.id}`;
  await remove(FEEDBACK_BUCKET, old).catch(() => {});
  const images = await Promise.all(paths.map(async (p) => ({ url: await signedUrl(FEEDBACK_BUCKET, p) })));
  return { success: true, report: { ...toReport(await loadReport(sql, r.id), true), images } };
}

export async function deleteFeedback(sql: Sql, actor: Actor | null, data: Data) {
  const r = await loadReport(sql, uuidField(data, "id", "Report"));
  const a = requireReader(actor, r);
  if (!a.isAdmin && r.status !== "new") {
    throw new ApiError("Only new reports can be deleted by their reporter.", 409);
  }
  await sql`delete from alex.feedback_reports where id = ${r.id}`;
  await remove(FEEDBACK_BUCKET, r.image_paths).catch(() => {});
  return { success: true };
}
