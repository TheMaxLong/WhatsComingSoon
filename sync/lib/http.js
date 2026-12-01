// Shared by the two endpoints: who may call (CORS + the app key) and the Blob store.
import { get, put } from "@vercel/blob";
import { timingSafeEqual } from "node:crypto";

// the live site, and the copy the Mac app carries (served at waww://app)
const ORIGINS = new Set(["https://themaxlong.github.io", "waww://app"]);

export function cors(req) {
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

// The app key ships inside the public page (owner 2026-12-01: one person's movie lists,
// "pretty harmless"); it only keeps stray traffic out. Not a secret.
export function authed(req) {
  const want = process.env.SYNC_CODE || "";
  const got = (req.headers.get("x-sync-code") || "").trim().toUpperCase();
  if (!want || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export const json = (status, body, headers) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function readJson(key, fallback) {
  const r = await get(key, { access: "private", useCache: false });
  if (!r || r.statusCode !== 200) return fallback;
  return JSON.parse(await new Response(r.stream).text());
}

export const writeJson = (key, value) =>
  put(key, JSON.stringify(value), { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json" });

export const LIST_ID = /^[a-z0-9-]{1,40}$/;
// "max" keeps the key the first version used, so nothing already synced moves
export const listKey = id => (id === "max" ? "mylist/entries.json" : `lists/${id}.json`);
export const DEFAULT_LISTS = [{ id: "max", name: "Max's list" }];
export const REGISTRY_KEY = "lists/index.json";
