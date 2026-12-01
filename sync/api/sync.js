// MY LIST sync for What Are We Watching — POST /api/sync { list, entries }.
//
// Each device keeps its list locally and sends it here as { entries: { id: { t, del, item } } }.
// The service merges by id (newest t wins; a removal is an entry with del: true, so it
// syncs too), stores the merged map as one private Vercel Blob per list, and returns it.
//
// Cost: called on app open, when the app comes back to the front, and after a star —
// no timer. ~10 calls a day ≈ 300/month, each one Blob read + at most one write.
// Far inside the Hobby plan's free Functions and Blob allowances; nothing kept awake.
//
// ponytail: last write wins at the Blob. Two devices saving in the same instant can drop
// one side's change from the stored copy; that device still holds it locally and puts it
// back on its next sync. Fine for a movie list (owner: "out of whack sometimes… okay").
import { merge } from "../lib/merge.js";
import { cors, authed, json, readJson, writeJson, LIST_ID, listKey, REGISTRY_KEY } from "../lib/http.js";

const MAX_BYTES = 512 * 1024;
const MAX_ENTRIES = 5000;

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
  const list = body && typeof body.list === "string" ? body.list : "max";
  if (!LIST_ID.test(list)) return json(400, { error: "bad list" }, h);
  // a deleted list stays deleted: a device still on it is told so (410) instead of bringing it back
  if (list !== "max") {
    const lists = (await readJson(REGISTRY_KEY, null))?.lists || [];
    if (!lists.some(l => l.id === list)) return json(410, { error: "list deleted", list }, h);
  }
  const key = listKey(list);
  const stored = (await readJson(key, {})).entries || {};
  const merged = merge(stored, body && typeof body.entries === "object" ? body.entries : {});
  if (Object.keys(merged).length > MAX_ENTRIES) return json(413, { error: "too many" }, h);
  if (JSON.stringify(merged) !== JSON.stringify(stored)) await writeJson(key, { entries: merged, at: Date.now() });
  return json(200, { list, entries: merged }, h);
}
