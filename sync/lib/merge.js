// Merge two MY LIST entry maps by id: the newest t wins; a removal (del) is an entry too.
export function merge(a, b) {
  const out = { ...(a || {}) };
  for (const [id, e] of Object.entries(b || {})) {
    if (!e || typeof e.t !== "number" || typeof id !== "string" || id.length > 400) continue;
    if (!out[id] || e.t > out[id].t) out[id] = { t: e.t, del: !!e.del, item: e.del ? null : e.item ?? null };
  }
  return out;
}
