// Supabase Storage helpers. supabase-js is used only here, for Storage.
//   alex-heroes        public bucket: uploaded club hero images
//   alex-result-slips  private bucket: scorecard photos, served via signed URLs
//   alex-feedback      private bucket: feedback report screenshots and pictures

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { ApiError } from "./db.ts";

export const HERO_BUCKET = "alex-heroes";
export const SLIP_BUCKET = "alex-result-slips";
export const FEEDBACK_BUCKET = "alex-feedback";
const SLIP_URL_TTL = 3600;
const MAX_IMAGE_BYTES = 1_000_000;
const MIME_OK = new Set(["image/jpeg", "image/png", "image/webp"]);

// deno-lint-ignore no-explicit-any
let _client: any = null;

function client() {
  if (_client) return _client;
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Storage is not configured");
  _client = createClient(url, key, { auth: { persistSession: false } });
  return _client;
}

export function publicUrl(bucket: string, path: string | null | undefined): string {
  if (!path) return "";
  const base = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
  return `${base}/storage/v1/object/public/${bucket}/${path}`;
}

/** Decode a base64 image (optionally a data: URL). Throws on bad or oversized input. */
export function decodeImage(raw: unknown, mimeRaw: unknown): { bytes: Uint8Array; mime: string } {
  let b64 = String(raw ?? "").trim();
  let mime = String(mimeRaw ?? "").trim().toLowerCase();
  const m = b64.match(/^data:([^;,]+);base64,(.*)$/s);
  if (m) {
    mime = mime || m[1]!.toLowerCase();
    b64 = m[2]!;
  }
  if (!b64) throw new ApiError("Image is required");
  if (!mime) mime = "image/jpeg";
  if (!MIME_OK.has(mime)) throw new ApiError("Image must be a JPEG, PNG or WebP");
  let bytes: Uint8Array;
  try {
    const bin = atob(b64.replace(/\s+/g, ""));
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } catch {
    throw new ApiError("Image could not be read");
  }
  if (!bytes.length) throw new ApiError("Image is empty");
  if (bytes.length > MAX_IMAGE_BYTES) throw new ApiError("Image is too large (1 MB at most)");
  return { bytes, mime };
}

export function extFor(mime: string) {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

export async function upload(bucket: string, path: string, bytes: Uint8Array, mime: string) {
  const { error } = await client().storage.from(bucket).upload(path, bytes, {
    contentType: mime,
    upsert: true,
    cacheControl: bucket === HERO_BUCKET ? "31536000" : "0",
  });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
}

export async function download(bucket: string, path: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const { data, error } = await client().storage.from(bucket).download(path);
  if (error || !data) return null;
  return { bytes: new Uint8Array(await data.arrayBuffer()), mime: data.type || "image/jpeg" };
}

export async function remove(bucket: string, paths: (string | null | undefined)[]) {
  const list = [...new Set(paths.filter((p): p is string => !!p))];
  if (!list.length) return;
  await client().storage.from(bucket).remove(list);
}

/** Every object under a folder prefix (one level of nesting below it). */
export async function removeFolder(bucket: string, prefix: string) {
  const store = client().storage.from(bucket);
  const { data } = await store.list(prefix, { limit: 1000 });
  const paths: string[] = [];
  for (const item of data || []) {
    if (item.id) paths.push(`${prefix}/${item.name}`);
    else {
      const { data: inner } = await store.list(`${prefix}/${item.name}`, { limit: 1000 });
      for (const f of inner || []) if (f.id) paths.push(`${prefix}/${item.name}/${f.name}`);
    }
  }
  await remove(bucket, paths);
}

export async function signedSlipUrl(path: string): Promise<string | null> {
  return await signedUrl(SLIP_BUCKET, path);
}

/** A signed URL (1 hour) for an object in a private bucket, or null. */
export async function signedUrl(bucket: string, path: string): Promise<string | null> {
  const { data, error } = await client().storage.from(bucket).createSignedUrl(path, SLIP_URL_TTL);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl as string;
}

export function slipPendingPath(clubId: string, fixtureId: string) {
  return `${clubId}/fixtures/${fixtureId}/pending.jpg`;
}

export function slipCommittedPath(clubId: string, fixtureId: string) {
  return `${clubId}/fixtures/${fixtureId}/slip.jpg`;
}
