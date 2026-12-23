// Shared helpers for alex-api: the Postgres connection, errors, responses and
// small value parsers. Every other module imports from here.
//
// The function connects straight to Postgres (not PostgREST), because schema
// `alex` is not exposed through the API.

import postgres from "https://deno.land/x/postgresjs@v3.4.4/mod.js";

export type Sql = ReturnType<typeof postgres>;
export type Data = Record<string, unknown>;

let _sql: Sql | null = null;

export function db(): Sql {
  if (_sql) return _sql;
  const dbUrl = Deno.env.get("SUPABASE_DB_URL") || Deno.env.get("DATABASE_URL");
  if (!dbUrl) throw new Error("SUPABASE_DB_URL is not set");
  _sql = postgres(dbUrl, { max: 4, idle_timeout: 20, connect_timeout: 10, prepare: false });
  return _sql;
}

/** An error the caller should see. `code` is a stable machine-readable tag. */
export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = "") {
    super(message);
    this.status = status;
    this.code = code || defaultCode(status);
  }
}

function defaultCode(status: number): string {
  if (status === 401) return "AUTH_REQUIRED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 429) return "RATE_LIMITED";
  return "BAD_REQUEST";
}

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

export function errorJson(message: string, status = 400, code = ""): Response {
  return json({ success: false, error: message, code: code || defaultCode(status) }, status);
}

/* ---------- value helpers ---------- */

export function str(v: unknown): string {
  return String(v ?? "").trim();
}

/** Trimmed text, or null when empty. `max` truncates. */
export function optText(v: unknown, max = 4000): string | null {
  const s = str(v);
  return s ? s.slice(0, max) : null;
}

export function bool(v: unknown): boolean {
  return v === true || v === "true" || v === 1 || v === "1";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): boolean {
  return typeof v === "string" && UUID_RE.test(v.trim());
}

/** A required uuid field; throws a readable error when missing or malformed. */
export function uuidField(data: Data, key: string, label = key): string {
  const v = str(data[key]);
  if (!v) throw new ApiError(`${label} is required`);
  if (!isUuid(v)) throw new ApiError(`${label} is not valid`);
  return v.toLowerCase();
}

export function optUuid(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  if (!isUuid(s)) throw new ApiError("An id is not valid");
  return s.toLowerCase();
}

/** Integer in [min, max], or null for blank. Throws on junk. */
export function optInt(v: unknown, min: number, max: number, label: string): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || Math.trunc(n) !== n) throw new ApiError(`${label} must be a whole number`);
  if (n < min || n > max) throw new ApiError(`${label} must be between ${min} and ${max}`);
  return n;
}

export function intOr(v: unknown, fallback: number, min: number, max: number, label: string): number {
  const n = optInt(v, min, max, label);
  return n === null ? fallback : n;
}

/** An amount of money such as "10", "7.5" or "€12.50" as whole cents; null when blank. */
export function optCents(v: unknown, label = "Amount"): number | null {
  if (typeof v === "number") v = String(v);
  const s = str(v).replace(/^[^\d.,-]+/, "").replace(",", ".");
  if (!s) return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) throw new ApiError(`${label} must be an amount such as 10 or 7.50`);
  return Math.round(Number(s) * 100);
}

/** Cents as an amount for the page (10.5 for 1050); null stays null. */
export function amountOut(cents: number | null | undefined): number | null {
  return cents === null || cents === undefined ? null : cents / 100;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function optDate(v: unknown, label = "Date"): string | null {
  const s = str(v);
  if (!s) return null;
  if (!DATE_RE.test(s) || Number.isNaN(Date.parse(s + "T00:00:00Z"))) {
    throw new ApiError(`${label} must be a date (YYYY-MM-DD)`);
  }
  return s;
}

export function iso(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

/** Odd best-of in [1, 25], or null when invalid. */
export function parseBestOf(v: unknown, fallback: number): number | null {
  if (v === undefined || v === null || v === "") return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || Math.trunc(n) !== n) return null;
  if (n < 1 || n > 25 || n % 2 !== 1) return null;
  return n;
}

export const GAME_TYPES = ["snooker", "pool-8", "pool-9", "pool-10"] as const;   // Blackball went into 8-ball (feedback-2026-12-19 item 8)
export type GameType = typeof GAME_TYPES[number];

export function gameType(v: unknown, fallback: GameType = "snooker"): GameType {
  const s = str(v).toLowerCase();
  if (!s) return fallback;
  if ((GAME_TYPES as readonly string[]).includes(s)) return s as GameType;
  throw new ApiError("Game type is not valid");
}

export const COMPETITION_TYPES = ["league", "knockout", "double-eliminator", "ladder"] as const;
export type CompetitionType = typeof COMPETITION_TYPES[number];

export function competitionType(v: unknown): CompetitionType {
  const t = str(v).toLowerCase();
  if (t === "knockout") return "knockout";
  if (t === "double-eliminator" || t === "double_eliminator" || t === "doubleelim") return "double-eliminator";
  if (t === "ladder") return "ladder";
  return "league";
}

export function isBracketType(t: string | null | undefined): boolean {
  return t === "knockout" || t === "double-eliminator";
}

/** Types that hold all their players in one group, id 'ko': the draws and the ladder. */
export function isSingleGroupType(t: string | null | undefined): boolean {
  return isBracketType(t) || t === "ladder";
}
