// check.mjs — self-test of the parsers on fixed samples. No network. Run: node check.mjs
import assert from "node:assert/strict";
import { parseFilmList, classifyFilm, pickPremieres, revivalGap, stripWiki } from "./fetch.mjs";

// Shape copied from the live "List of American films of 2026" page, including its
// "Decmber" typo and rowspan day cells that carry forward.
const WIKI = `{| class="wikitable sortable"
|-
! colspan="2" | Opening
! Title
|-
! rowspan="3" style="background:#f7bf87;" data-sort-value="11" |<span aria-label="November">N</span>
| rowspan="2" style="text-align:center;" | '''20'''
| ''[[Big Film (2026 film)|Big Film]]'' || [[Universal Pictures]] / [[Blumhouse Productions|Blumhouse]] || [[Jane Roe]] (director); [[Ann Actor]], Bob Actor, [[Cy Actor]] || style="text-align:center" |<ref>{{cite web|title=x}}</ref>
|-
| ''Unlinked Film'' || [[Netflix]] || Sam Dir (director/screenplay); Dee Star || <ref name="a" />
|-
! rowspan="2" style="background:#87f7bf;" data-sort-value="12" |<span aria-label="Decmber">D</span>
| style="text-align: center;" | '''2'''
| ''[[The Man with the Bag (film)|The Man with the Bag]]'' || [[Amazon MGM Studios]] || [[Adam Shankman]] (director); [[Arnold Schwarzenegger]] || <ref>{{Cite web|title=Holiday Comedy Lands Release Date On Prime Video}}</ref>
|}`;

const films = parseFilmList(WIKI, 2026);
assert.equal(films.length, 3, "three films parsed");
assert.deepEqual(films.map((f) => f.date), ["2026-11-20", "2026-11-20", "2026-12-02"], "rowspan day carries; typo'd month still read");
assert.equal(films[0].title, "Big Film");
assert.equal(films[0].wiki, "Big Film (2026 film)");
assert.equal(films[1].wiki, null);

const [big, net, bag] = films.map(classifyFilm);
assert.equal(big.where, "THEATERS"); assert.equal(big.big, true);
assert.equal(big.director, "Jane Roe"); assert.equal(big.cast, "Ann Actor, Bob Actor, Cy Actor");
assert.equal(net.where, "NETFLIX"); assert.equal(net.streaming, true); assert.equal(net.big, false);
assert.equal(bag.where, "PRIME VIDEO", "citation headline names the streamer");
assert.equal(stripWiki("''[[A|B]]''<ref>x</ref> {{y}}"), "B");

const show = (o) => ({ id: 1, name: "Show", language: "English", type: "Scripted", genres: ["Drama"], webChannel: { name: "Netflix", country: null }, summary: "<p>Hi &amp; bye</p>", ...o });
const sched = [
  { airdate: "2026-12-05", season: 1, number: 1, _embedded: { show: show({}) } },
  { airdate: "2026-12-05", season: 1, number: 2, _embedded: { show: show({}) } },                 // not a premiere
  { airdate: "2026-12-06", season: 4, number: 1, _embedded: { show: show({ id: 2, webChannel: null, network: { name: "Starz", country: { code: "US" } } }) } },
  { airdate: "2026-12-07", season: 1, number: 1, _embedded: { show: show({ id: 3, type: "Sports" }) } },   // skipped type
  { airdate: "2026-12-07", season: 1, number: 1, _embedded: { show: show({ id: 4, language: "Korean" }) } },
  { airdate: "2026-11-30", season: 1, number: 1, _embedded: { show: show({ id: 5 }) } },          // before window
];
const prem = pickPremieres(sched, "2026-12-01", "2027-05-30");
assert.equal(prem.length, 2);
assert.equal(prem[0].tag, "NEW SERIES"); assert.equal(prem[0].where, "NETFLIX"); assert.equal(prem[0].blurb, "Hi & bye", "HTML entities decoded");
assert.equal(prem[1].tag, "RETURNING"); assert.equal(prem[1].streaming, false);

assert.deepEqual(revivalGap([{ number: 3, endDate: "2022-08-01" }, { number: 2, endDate: "2021-01-01" }], 4, "2026-12-04"), { years: 4, lastAired: "2022" });
assert.equal(revivalGap([{ number: 3, endDate: "2025-08-01" }], 4, "2026-12-04"), null, "short gap is not a revival");

console.log("check.mjs: all assertions passed");
