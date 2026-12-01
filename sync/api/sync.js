// MY LIST sync for What Are We Watching — one endpoint, POST /api/sync.
//
// Each device keeps its list locally and sends it here as { entries: { id: { t, del, item } } }.
// The service merges by id (newest t wins; a removal is an entry with del: true, so it
// syncs too), stores the merged map as one private Vercel Blob, and returns it.
// A request must carry the X-Sync-Code header matching the SYNC_CODE env var.
//
// Cost: called on app open, when the app comes back to the front, and after a star —
// no timer. ~10 calls a day ≈ 300/month, each one Blob read + at most one write.
// Far inside the Hobby plan's free Functions and Blob allowances; nothing kept awake.
//
// ponytail: last write wins at the Blob. Two devices saving in the same instant can drop
// one side's change from the stored copy; that device still holds it locally and puts it
// back on its next sync. Fine for a movie list (owner: "out of whack sometimes… okay").
import { get, put } from "@vercel/blob";
import { timingSafeEqual } from "node:crypto";
import { merge } from "../lib/merge.js";

const KEY = "mylist/entries.json";
const ORIGINS = new Set(["https://themaxlong.github.io"]);
const MAX_BYTES = 512 * 1024;
const MAX_ENTRIES = 5000;


function cors(req) {
  const origin = req.headers.get("origin");
  const h = { Vary: "Origin" };
  if (ORIGINS.has(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type, X-Sync-Code";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

function authed(req) {
  const want = process.env.SYNC_CODE || "";
  const got = (req.headers.get("x-sync-code") || "").trim().toUpperCase();
  if (!want || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

async function load() {
  const r = await get(KEY, { access: "private", useCache: false });
  if (!r || r.statusCode !== 200) return {};
  const doc = JSON.parse(await new Response(r.stream).text());
  return doc && typeof doc.entries === "object" ? doc.entries : {};
}

const json = (status, body, headers) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "no-store" } });

export function OPTIONS(req) {
  return new Response(null, { status: 204, headers: cors(req) });
}

export async function POST(req) {
  const h = cors(req);
  if (!authed(req)) return json(401, { error: "bad sync code" }, h);
  const text = await req.text();
  if (text.length > MAX_BYTES) return json(413, { error: "too big" }, h);
  let body;
  try { body = JSON.parse(text); } catch { return json(400, { error: "not json" }, h); }
  const stored = await load();
  const merged = merge(stored, body && typeof body.entries === "object" ? body.entries : {});
  if (Object.keys(merged).length > MAX_ENTRIES) return json(413, { error: "too many" }, h);
  if (JSON.stringify(merged) !== JSON.stringify(stored)) {
    await put(KEY, JSON.stringify({ entries: merged, at: Date.now() }), {
      access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json",
    });
  }
  return json(200, { entries: merged }, h);
}
