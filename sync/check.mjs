// check.mjs — the merge rule, offline. Run: node sync/check.mjs  (no network, no installs)
import assert from "node:assert/strict";
import { merge } from "./lib/merge.js";

const a = { x: { t: 1, del: false, item: { title: "X" } }, y: { t: 5, del: false, item: { title: "Y" } } };
const b = { x: { t: 2, del: true, item: { title: "X" } }, z: { t: 3, del: false, item: { title: "Z" } }, y: { t: 4, del: true } };
const m = merge(a, b);
assert.equal(m.x.del, true, "newer removal wins");
assert.equal(m.x.item, null, "a removal keeps no item");
assert.equal(m.y.del, false, "older removal loses to a newer star");
assert.equal(m.z.item.title, "Z", "new entries join");
assert.deepEqual(merge(m, a), m, "merging old state again changes nothing");
assert.deepEqual(merge({}, { bad: { t: "1" } }), {}, "malformed entries are dropped");
console.log("sync/check.mjs: all assertions passed");
