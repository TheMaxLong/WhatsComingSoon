// fetch.mjs — builds data/upcoming.json: movies (theaters + streaming) and series
// premieres (new, returning, revivals) for the next WINDOW_DAYS days.
//
// Sources, both free and keyless:
//   TVmaze  /schedule/full                — every known future episode, one call (~9 MB)
//   TVmaze  /shows/{id}/seasons           — only for returning shows, to spot revivals
//   Wikipedia "List of American films of YYYY" — release dates + distributors
//   Wikipedia query API (pageimages|extracts) — poster thumbnail + 2-sentence blurb
//
// Cost (runs once a day from GitHub Actions, public repo = free minutes):
//   1 day → 30 runs/month. Per run: 1 + ~100 TVmaze calls (limit 20 per 10 s; we pace
//   at 1 per 550 ms) and ~25 Wikipedia calls. Neither service meters or bills; nothing
//   is held awake. Release calendars change daily at most, so daily is the right rate.
//
// Usage: node fetch.mjs            (writes data/upcoming.json)

import { writeFileSync, mkdirSync } from "node:fs";

export const WINDOW_DAYS = 180;
export const REVIVAL_GAP_YEARS = 3; // a season returning after ≥3 quiet years = revival
const UA = "WhatsComingSoon/1.0 (+https://github.com/TheMaxLong/WhatsComingSoon)";
const SKIP_TV_TYPES = new Set(["Sports", "News", "Talk Show"]);

// Distributors that mean "this goes straight to a streaming service".
// First match wins, so the more specific names sit first.
const STREAMERS = [
  ["Netflix", "NETFLIX"], ["Prime Video", "PRIME VIDEO"], ["Amazon Prime", "PRIME VIDEO"],
  ["Apple TV", "APPLE TV"], ["Hulu", "HULU"], ["Disney+", "DISNEY+"], ["Peacock", "PEACOCK"],
  ["Paramount+", "PARAMOUNT+"], ["HBO Max", "HBO MAX"], ["Tubi", "TUBI"], ["Roku", "ROKU"],
];
// Studios whose theatrical releases are wide (the "BIG" filter).
const MAJORS = [
  "Universal", "Warner Bros", "Walt Disney", "Disney", "Pixar", "Marvel", "Lucasfilm",
  "20th Century", "Paramount", "Sony", "Columbia", "TriStar", "Lionsgate", "Amazon MGM",
  "A24", "Neon", "Focus Features", "Searchlight", "Legendary", "Illumination", "DreamWorks",
  "New Line", "Blumhouse",
];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august",
  "september", "october", "november", "december"];

// ── small helpers ────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const isoDay = (d) => d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const addDays = (iso, n) => {
  const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

async function get(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    if (attempt === 4) throw new Error(`${res.status} from ${url}`);
    await sleep(res.status === 429 ? 10_000 : 2_000 * attempt);
  }
}

export function stripWiki(s) {
  return String(s ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[^>]*\/>/gi, "")
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/'{2,}/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
const ENTITIES = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", "#39": "'" };
const stripHtml = (s) => String(s ?? "").replace(/<[^>]+>/g, "")
  .replace(/&(amp|quot|apos|lt|gt|nbsp|#39);/g, (_, e) => ENTITIES[e]).replace(/\s+/g, " ").trim();
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);

// ── movies: Wikipedia "List of American films of YYYY" wikitext ──────────────
// Each table row is one film; the month and day cells use rowspan, so they carry
// forward until a new one appears.
const CELL_ATTRS = /^\s*(?:[a-z-]+\s*=\s*"[^"]*"\s*)+\|(?!\|)/i;

export function parseFilmList(wikitext, year) {
  const films = [];
  let month = null, day = null;
  for (const line of wikitext.split("\n")) {
    if (line.startsWith("!")) {
      // the month header carries data-sort-value="MM"; aria-label is the fallback
      // (it has typos on the live page, e.g. "Decmber")
      const n = line.match(/data-sort-value="(\d{1,2})"/);
      const m = line.match(/aria-label="([A-Za-z]+)"/);
      const mm = n && +n[1] >= 1 && +n[1] <= 12 ? +n[1]
        : m && MONTHS.includes(m[1].toLowerCase()) ? MONTHS.indexOf(m[1].toLowerCase()) + 1 : null;
      if (mm) { month = mm; day = null; }
      continue;
    }
    if (/^\{\||^\|\}|^\|\+|^\|-/.test(line)) {
      if (line.startsWith("|}")) { month = null; day = null; } // table ended
      continue;
    }
    if (!line.startsWith("|") || month === null) continue;
    const cells = line.slice(1).split("||").map((c) => c.replace(CELL_ATTRS, "").trim());
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const d = c.match(/^'''\s*(\d{1,2})\s*'''$/);
      if (d) { day = +d[1]; continue; }
      if (/^''[^']/.test(c) && day !== null) {
        const link = c.match(/\[\[([^\]|]+)/);
        const title = stripWiki(c);
        if (!title) break;
        films.push({
          date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
          title,
          wiki: link ? link[1].trim() : null,
          company: stripWiki(cells[i + 1] ?? ""),
          crew: stripWiki(cells[i + 2] ?? ""),
          refs: cells.slice(i + 3).join(" "), // citation titles often name the streamer
        });
        break;
      }
    }
  }
  return films;
}

export function classifyFilm(f) {
  // the distributor names the streamer; failing that, a citation headline like
  // "… Lands Release Date On Prime Video" does (Amazon MGM releases go both ways)
  const hit = STREAMERS.find(([needle]) => f.company.includes(needle))
    ?? STREAMERS.find(([needle]) => new RegExp(`\\b(?:on|to|for|at) ${needle.replace(/[+]/g, "\\+")}`, "i").test(f.refs ?? ""));
  const big = MAJORS.some((m) => f.company.includes(m));
  // crew reads "Name (director); Name (screenplay); Actor, Actor, …" — split it.
  const parts = f.crew.split(";").map((s) => s.trim()).filter(Boolean);
  const director = parts.filter((p) => /\(.*direct/i.test(p)).map((p) => p.replace(/\s*\(.*\)$/, "")).join(", ");
  const castPart = parts.filter((p) => !/\(.*\)$/.test(p)).pop() ?? "";
  return {
    kind: "movie",
    date: f.date,
    title: f.title,
    where: hit ? hit[1] : "THEATERS",
    streaming: Boolean(hit),
    big: !hit && big,
    tag: hit ? "STREAMING" : "THEATERS",
    company: f.company,
    director,
    cast: castPart.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4).join(", "),
    wiki: f.wiki,
  };
}

async function wikiDetails(titles) {
  // extracts allow at most 20 titles per call
  const out = new Map();
  for (let i = 0; i < titles.length; i += 20) {
    const batch = titles.slice(i, i + 20);
    const url = "https://en.wikipedia.org/w/api.php?" + new URLSearchParams({
      action: "query", format: "json", formatversion: "2", redirects: "1",
      prop: "pageimages|extracts", piprop: "thumbnail", pithumbsize: "240", pilicense: "any", // posters are non-free
      exintro: "1", explaintext: "1", exsentences: "2", exlimit: "20",
      titles: batch.join("|"),
    });
    const j = await get(url);
    const back = new Map();
    for (const r of j?.query?.redirects ?? []) back.set(r.to, r.from);
    for (const n of j?.query?.normalized ?? []) back.set(n.to, n.from);
    for (const p of j?.query?.pages ?? []) {
      if (p.missing) continue;
      let key = p.title;
      for (let hop = 0; hop < 3 && !batch.includes(key) && back.has(key); hop++) key = back.get(key);
      out.set(key, { img: p.thumbnail?.source ?? null, blurb: clip(p.extract ?? "", 320) });
    }
    await sleep(300);
  }
  return out;
}

async function buildMovies(today, end) {
  const years = [...new Set([today.slice(0, 4), end.slice(0, 4)])];
  let films = [];
  for (const y of years) {
    const j = await get("https://en.wikipedia.org/w/api.php?" + new URLSearchParams({
      action: "parse", page: `List of American films of ${y}`, prop: "wikitext",
      format: "json", formatversion: "2",
    }));
    if (!j?.parse?.wikitext) { console.warn(`no film list for ${y}`); continue; }
    films.push(...parseFilmList(j.parse.wikitext, +y));
  }
  films = films.filter((f) => f.date >= today && f.date <= end).map(classifyFilm);
  const details = await wikiDetails([...new Set(films.map((f) => f.wiki).filter(Boolean))]);
  for (const f of films) {
    const d = details.get(f.wiki);
    f.img = d?.img ?? null;
    f.blurb = d?.blurb ?? "";
    f.url = f.wiki ? "https://en.wikipedia.org/wiki/" + encodeURIComponent(f.wiki.replace(/ /g, "_")) : null;
    delete f.wiki;
  }
  return films;
}

// ── series: TVmaze full schedule ─────────────────────────────────────────────
export function pickPremieres(schedule, today, end) {
  const seen = new Set();
  const out = [];
  for (const e of schedule) {
    if (!e.airdate || e.airdate < today || e.airdate > end) continue;
    if (e.number !== 1) continue; // first episode of a season = premiere
    const s = e._embedded?.show;
    if (!s || s.language !== "English" || SKIP_TV_TYPES.has(s.type)) continue;
    const key = s.id + ":" + e.season;
    if (seen.has(key)) continue;
    seen.add(key);
    const ch = s.webChannel ?? s.network ?? {};
    out.push({
      kind: "series",
      date: e.airdate,
      title: s.name,
      showId: s.id,
      season: e.season,
      where: (ch.name ?? "TBA").toUpperCase(),
      streaming: Boolean(s.webChannel),
      tag: e.season === 1 ? "NEW SERIES" : "RETURNING",
      type: s.type ?? "",
      genres: (s.genres ?? []).join(", "),
      country: (ch.country ?? {}).code ?? null,
      rating: s.rating?.average ?? null,
      weight: s.weight ?? 0,
      premiered: s.premiered ?? null,
      img: s.image?.medium ?? null,
      blurb: clip(stripHtml(s.summary), 320),
      url: s.url ?? null,
    });
  }
  return out;
}

// A returning season is a revival when the season before it ended ≥ REVIVAL_GAP_YEARS ago.
export function revivalGap(seasons, seasonNo, airdate) {
  const prev = seasons.filter((x) => x.number < seasonNo && x.endDate).sort((a, b) => b.number - a.number)[0];
  if (!prev) return null;
  const years = (Date.parse(airdate) - Date.parse(prev.endDate)) / (365.25 * 864e5);
  return years >= REVIVAL_GAP_YEARS ? { years: Math.floor(years), lastAired: prev.endDate.slice(0, 4) } : null;
}

async function buildSeries(today, end) {
  const schedule = await get("https://api.tvmaze.com/schedule/full");
  const shows = pickPremieres(schedule, today, end);
  for (const s of shows) {
    // annual shows number seasons by year (2026) — never revivals
    if (s.season > 1 && s.season < 1900) {
      const seasons = await get(`https://api.tvmaze.com/shows/${s.showId}/seasons`);
      const gap = seasons && revivalGap(seasons, s.season, s.date);
      if (gap) { s.tag = "REVIVAL"; s.gap = gap; }
      await sleep(550);
    }
    delete s.showId;
  }
  return shows;
}

// ── main ─────────────────────────────────────────────────────────────────────
async function main() {
  const today = isoDay(new Date());
  const end = addDays(today, WINDOW_DAYS);
  const [movies, series] = await Promise.all([buildMovies(today, end), buildSeries(today, end)]);
  if (movies.length < 20 || series.length < 20) {
    // a source changed shape — keep yesterday's file rather than publish a near-empty one
    throw new Error(`suspiciously small result: ${movies.length} movies, ${series.length} series`);
  }
  const items = [...movies, ...series].sort((a, b) => a.date.localeCompare(b.date) || (b.weight ?? 50) - (a.weight ?? 50));
  mkdirSync("data", { recursive: true });
  writeFileSync("data/upcoming.json", JSON.stringify({ asOf: today, through: end, items }));
  const tags = items.reduce((m, i) => ((m[i.tag] = (m[i.tag] ?? 0) + 1), m), {});
  console.log(`wrote ${items.length} items (${today} → ${end})`, tags);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
