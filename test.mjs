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
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); }
  submit() { submittedForms.push(this); }
  get tagName() { return this.tag.toUpperCase(); }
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
const listeners = {};
const document = {
  getElementById: id => ids[id] || (ids[id] = new El("div")),
  createElement: tag => new El(tag),
  body: new El("body"),
  addEventListener: (ev, cb) => { if (ev === "DOMContentLoaded") cb(); else (listeners[ev] ||= []).push(cb); }
};
const fire = (ev, e) => (listeners[ev] || []).forEach(cb => cb(e));
let submittedForms = [];
let droppedText;
class FileReader {
  readAsText() { this.result = droppedText; this.onload(); }
}
const sandbox = {
  console, URLSearchParams, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView, FileReader,
  document, navigator: { clipboard: { writeText: () => Promise.resolve() } },
  confirm: () => true
};
sandbox.window = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const s of scripts) vm.runInContext(s, sandbox, { filename: "index.html" });

const $ = id => document.getElementById(id);
const capturedText = fs.readFileSync(new URL("./tests/sample-replay.json", import.meta.url), "utf8");
const captured = JSON.parse(capturedText);
droppedText = capturedText;

// 1. decode captured JSON via the UI
$("input").value = JSON.stringify(captured);
$("decodeBtn").onclick();
const rows = $("players").querySelectorAll("fieldset.player");
assert.equal(rows.length, 1, "one player row");
assert.equal(rows[0].querySelector(".p-name").value, "Fracturae");
assert.equal(rows[0].querySelector(".p-lvl").value, "122");
assert.match(rows[0].querySelector(".skin-drop").textContent, /Drop skin file here/);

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

// 5. submit posts a form in a new tab to replay_submit.php (no CORS)
submittedForms = [];
$("encodeSubmitBtn").onclick();
assert.equal(submittedForms.length, 1);
const form = submittedForms[0];
assert.equal(form.action, "https://bonk2.io/scripts/replay_submit.php");
assert.equal(form.method, "POST");
assert.equal(form.target, "_blank");
const fields = Object.fromEntries(form.children.map(c => [c.name, c.value]));
assert.equal(fields.version, "49");
assert.equal(fields.mapid, "0");
assert.equal(fields.mode, "b");
assert.equal(fields.replaydata, $("output").value);
assert.equal(document.body.children.length, 0, "form removed after submit");
assert.match($("status").textContent, /new tab/);

// 6. Submit to Bonk button uses the same path
submittedForms = [];
$("submitBtn").onclick();
assert.equal(submittedForms.length, 1);
// 7. dropping a replay file loads it through the same decode path
let prevented = 0;
fire("drop", { preventDefault: () => { prevented++; }, target: new El("main"), dataTransfer: { types: ["Files"], files: [{ name: "replay.json" }], getData: () => "" } });
assert.equal(prevented, 1, "file drop prevented default");
assert.match($("status").textContent, /Decoded: /);
assert.match($("json").value, /Fracturae/);
assert.equal($("input").value, capturedText);

// 8. dropping replay text on a textarea is left to the textarea; elsewhere it loads
prevented = 0;
fire("drop", { preventDefault: () => { prevented++; }, target: new El("textarea"), dataTransfer: { types: ["text/plain"], files: [], getData: () => capturedText } });
assert.equal(prevented, 0, "textarea text drop untouched");
$("input").value = "";
fire("drop", { preventDefault: () => { prevented++; }, target: new El("main"), dataTransfer: { types: ["text/plain"], files: [], getData: () => capturedText } });
assert.equal(prevented, 1, "page text drop prevented default");
assert.equal($("input").value, capturedText);
assert.match($("json").value, /Fracturae/);
// 9. dropping a skin file on a player loads its avatar without touching the replay input
const skin = { layers: [{ id: 3, scale: 1, angle: 0, x: 0, y: 0, flipX: false, flipY: false, color: 16777215 }], bc: 123456 };
droppedText = JSON.stringify(skin);
prevented = 0;
fire("drop", { preventDefault: () => { prevented++; }, target: rows[0].querySelector(".p-avatar"), dataTransfer: { types: ["Files"], files: [{ name: "my.bskin" }], getData: () => "" } });
assert.equal(prevented, 1, "skin drop prevented default");
assert.deepEqual(JSON.parse(rows[0].querySelector(".p-avatar").value), skin);
assert.match($("status").textContent, /Loaded skin my\.bskin onto Player 0/);
assert.equal($("input").value, capturedText, "replay input untouched by skin drop");

// 10. a skin file that is not a valid skin leaves the avatar alone with an error
const beforeSkin = rows[0].querySelector(".p-avatar").value;
droppedText = "{bad";
fire("drop", { preventDefault: () => {}, target: rows[0], dataTransfer: { types: ["Files"], files: [{ name: "bad.json" }], getData: () => "" } });
assert.match($("status").textContent, /not valid JSON/);
droppedText = JSON.stringify({ hello: 1 });
fire("drop", { preventDefault: () => {}, target: rows[0], dataTransfer: { types: ["Files"], files: [{ name: "nope.json" }], getData: () => "" } });
assert.match($("status").textContent, /no layers array/);
assert.equal(rows[0].querySelector(".p-avatar").value, beforeSkin, "avatar unchanged on bad skin");
console.log("all assertions passed");
