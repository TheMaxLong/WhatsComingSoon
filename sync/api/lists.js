// The named lists — POST /api/lists {} → { lists }, or { add: "Name" } to make one.
// Called when the sync box opens on a device and when a list is added; no timer.
import { cors, authed, json, readJson, writeJson, DEFAULT_LISTS } from "../lib/http.js";

const KEY = "lists/index.json";
const MAX_LISTS = 50;

export function OPTIONS(req) {
  return new Response(null, { status: 204, headers: cors(req) });
}

export async function POST(req) {
  const h = cors(req);
  if (!authed(req)) return json(401, { error: "bad sync code" }, h);
  let body = {};
  try { body = JSON.parse((await req.text()) || "{}"); } catch { return json(400, { error: "not json" }, h); }
  const lists = (await readJson(KEY, null))?.lists || DEFAULT_LISTS;
  const name = typeof body.add === "string" ? body.add.replace(/\s+/g, " ").trim().slice(0, 40) : "";
  if (!name) return json(200, { lists }, h);
  const existing = lists.find(l => l.name.toLowerCase() === name.toLowerCase());
  if (existing) return json(200, { lists, added: existing.id }, h);
  if (lists.length >= MAX_LISTS) return json(413, { error: "too many lists" }, h);
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "list";
  let id = base, n = 2;
  while (lists.some(l => l.id === id)) id = `${base}-${n++}`;
  const next = [...lists, { id, name }];
  await writeJson(KEY, { lists: next, at: Date.now() });
  return json(200, { lists: next, added: id }, h);
}
