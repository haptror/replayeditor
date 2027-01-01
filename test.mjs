import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
assert.equal(scripts.length, 4, "expected 3 vendor scripts + app");

class El {
  constructor(tag) { this.tag = tag; this.children = []; this.className = ""; this.attrs = {}; this._value = ""; this.hidden = false; this._text = ""; }
  set value(v) { this._value = String(v); }
  get value() { return this._value; }
  appendChild(c) { this.children.push(c); return c; }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k]; }
  set textContent(v) { this._text = v; this.children = []; }
  get textContent() { return this._text; }
  get childNodes() { return this.children; }
  querySelectorAll(sel) { const out = []; const walk = e => { for (const c of e.children) { if (match(c, sel)) out.push(c); walk(c); } }; walk(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  click() {}
}
const match = (e, sel) => sel.startsWith(".") ? e.className.split(" ").includes(sel.slice(1)) : sel.split(".").every((p, i) => i === 0 ? e.tag === p : e.className.split(" ").includes(p));

const ids = {};
const document = {
  getElementById: id => ids[id] || (ids[id] = new El("div")),
  createElement: tag => new El(tag),
  addEventListener: (ev, cb) => { if (ev === "DOMContentLoaded") cb(); }
};
let fetchCalls = [];
const sandbox = {
  console, URLSearchParams, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView,
  document, navigator: { clipboard: { writeText: () => Promise.resolve() } },
  confirm: () => true,
  fetch: (url, opts) => { fetchCalls.push({ url, opts }); return Promise.resolve({ status: 200, text: () => Promise.resolve('{"r":"success"}') }); }
};
sandbox.window = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const s of scripts) vm.runInContext(s, sandbox, { filename: "index.html" });

const $ = id => document.getElementById(id);
const captured = JSON.parse(fs.readFileSync(new URL("./tests/sample-replay.json", import.meta.url), "utf8"));

// 1. decode captured JSON via the UI
$("input").value = JSON.stringify(captured);
$("decodeBtn").onclick();
const rows = $("players").querySelectorAll("fieldset.player");
assert.equal(rows.length, 1, "one player row");
assert.equal(rows[0].querySelector(".p-name").value, "Fracturae");
assert.equal(rows[0].querySelector(".p-lvl").value, "122");

// 2. untouched encode forces mapid/mid to 0 and copies based-on from mn/ma
$("encodeBtn").onclick();
const round = sandbox.ReplayEditor.decode($("output").value);
assert.equal(round.mid, 0, "mid forced to 0");
assert.equal(round.rxn, round.mn, "rxn = mn");
assert.equal(round.rxa, round.ma, "rxa = ma");
const expected = sandbox.ReplayEditor.decode(captured.replaydata);
expected.mid = 0;
expected.rxn = expected.mn;
expected.rxa = expected.ma;
expected.startingState.mm.n = expected.mn;
expected.startingState.mm.a = expected.ma;
expected.startingState.mm.dbid = 0;
expected.startingState.mm.rxid = 0;
expected.startingState.mm.rxn = expected.mn;
expected.startingState.mm.rxa = expected.ma;
expected.startingState.mm.cr = [expected.ma];
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v;
assert.equal(JSON.stringify(canon(round)), JSON.stringify(canon(expected)), "round-trip identical apart from forced fields");
assert.match($("status").textContent, /self-check decode OK/);

// 3. edit name, level, avatar, map name
rows[0].querySelector(".p-name").value = "Tester";
rows[0].querySelector(".p-lvl").value = "7";
const av = JSON.parse(rows[0].querySelector(".p-avatar").value);
av.bc = 255;
av.layers = av.layers.slice(0, 1);
rows[0].querySelector(".p-avatar").value = JSON.stringify(av);
$("f-mn").value = "Edited Map";
$("encodeBtn").onclick();
const edited = sandbox.ReplayEditor.decode($("output").value);
assert.equal(edited.mn, "Edited Map");
assert.equal(edited.ma, "The _ Llama");
assert.equal(edited.mid, 0);
assert.equal(edited.rxn, "Edited Map");
assert.equal(edited.rxa, "The _ Llama");
assert.equal(edited.startingState.mm.n, "Edited Map");
assert.equal(edited.startingState.mm.a, "The _ Llama");
assert.equal(edited.startingState.mm.dbid, 0);
assert.equal(edited.startingState.mm.rxid, 0);
assert.deepEqual(edited.startingState.mm.cr, ["The _ Llama"]);
assert.equal(edited.playerArray[0].userName, "Tester");
assert.equal(edited.playerArray[0].level, 7);
assert.equal(edited.playerArray[0].avatar.bc, 255);
assert.equal(edited.playerArray[0].avatar.layers.length, 1);

// 4. invalid avatar JSON blocks encode with an error status
rows[0].querySelector(".p-avatar").value = "{bad";
$("encodeBtn").onclick();
assert.match($("status").textContent, /avatar JSON error/);
rows[0].querySelector(".p-avatar").value = JSON.stringify(av);

// 5. submit posts form-encoded body to replay_submit.php
fetchCalls = [];
$("encodeSubmitBtn").onclick();
assert.equal(fetchCalls.length, 1);
assert.equal(fetchCalls[0].url, "https://bonk2.io/scripts/replay_submit.php");
assert.equal(fetchCalls[0].opts.method, "POST");
assert.equal(fetchCalls[0].opts.mode, undefined, "normal CORS fetch, not no-cors");
const body = new URLSearchParams(fetchCalls[0].opts.body);
assert.equal(body.get("version"), "49");
assert.equal(body.get("mapid"), "0");
assert.equal(body.get("mode"), "b");
assert.equal(body.get("replaydata"), $("output").value);
assert.ok(fetchCalls[0].opts.body.includes("replaydata="));
const wait = () => new Promise(r => setTimeout(r, 0));
await wait();
assert.match($("status").textContent, /Bonk replied \(200\): \{"r":"success"\}/);

// 6. unreadable reply (CORS block) says it may have been sent; no retry
fetchCalls = [];
sandbox.fetch = (url, opts) => { fetchCalls.push({ url, opts }); return Promise.reject(new Error("Failed to fetch")); };
$("submitBtn").onclick();
await wait();
assert.equal(fetchCalls.length, 1, "no automatic retry");
assert.match($("status").textContent, /may still have been sent/);
console.log("all assertions passed");
