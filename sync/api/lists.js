// The named lists — POST /api/lists
//   {}                → { lists }
//   { add: "Name" }   → makes a list           { lists, added }
//   { remove: "id" }  → deletes a list         { lists, removed }
// Called when the sync box opens on a device and when a list is added or deleted; no timer.
//
// Deleting takes the list off every device, but its stored entries are kept (lists/<id>.json
// is not erased) and its id is retired, so a new list with the same name starts empty and the
// old one can still be brought back by hand. Max's list can't be deleted: every device
// lands on it.
import { cors, authed, json, readJson, writeJson, DEFAULT_LISTS, LIST_ID, REGISTRY_KEY } from "../lib/http.js";

const MAX_LISTS = 50;

export function OPTIONS(req) {
  return new Response(null, { status: 204, headers: cors(req) });
}

export async function POST(req) {
  const h = cors(req);
  if (!authed(req)) return json(401, { error: "bad sync code" }, h);
  let body = {};
  try { body = JSON.parse((await req.text()) || "{}"); } catch { return json(400, { error: "not json" }, h); }
  const doc = (await readJson(REGISTRY_KEY, null)) || {};
  const lists = doc.lists || DEFAULT_LISTS;
  const retired = doc.retired || [];

  if (typeof body.remove === "string") {
    const id = body.remove;
    if (id === "max") return json(400, { error: "Max's list stays" }, h);
    if (!LIST_ID.test(id) || !lists.some(l => l.id === id)) return json(200, { lists, removed: null }, h);
    const next = lists.filter(l => l.id !== id);
    await writeJson(REGISTRY_KEY, { lists: next, retired: [...new Set([...retired, id])], at: Date.now() });
    return json(200, { lists: next, removed: id }, h);
  }

  const name = typeof body.add === "string" ? body.add.replace(/\s+/g, " ").trim().slice(0, 40) : "";
  if (!name) return json(200, { lists }, h);
  const existing = lists.find(l => l.name.toLowerCase() === name.toLowerCase());
  if (existing) return json(200, { lists, added: existing.id }, h);
  if (lists.length >= MAX_LISTS) return json(413, { error: "too many lists" }, h);
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "list";
  let id = base, n = 2;
  while (id === "max" || lists.some(l => l.id === id) || retired.includes(id)) id = `${base}-${n++}`;
  const next = [...lists, { id, name }];
  await writeJson(REGISTRY_KEY, { lists: next, retired, at: Date.now() });
  return json(200, { lists: next, added: id }, h);
}
