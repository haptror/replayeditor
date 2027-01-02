(function () {
  var DICT = __DICT__;
  var pson = new dcodeIO.PSON.StaticPair(DICT);

  function swap(s) {
    var o = "";
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (i <= 100 && c === c.toLowerCase()) o += c.toUpperCase();
      else if (i <= 100 && c === c.toUpperCase()) o += c.toLowerCase();
      else o += c;
    }
    return o;
  }
  function decode(replaydata) {
    var b64 = LZString.decompressFromEncodedURIComponent(swap(replaydata));
    return pson.decode(dcodeIO.ByteBuffer.fromBase64(b64));
  }
  function encode(obj) {
    var b64 = pson.encode(obj).toBase64();
    return swap(LZString.compressToEncodedURIComponent(b64));
  }
  window.ReplayEditor = { decode: decode, encode: encode };
  if (typeof document === "undefined") return;

  var $ = function (id) { return document.getElementById(id); };
  var state = { version: "49", mapid: "0", mode: "b", replay: null };

  function status(msg) { $("status").textContent = msg; }

  function playerRow(i, p) {
    var fs = document.createElement("fieldset");
    fs.className = "player";
    fs.setAttribute("data-index", String(i));
    var lg = document.createElement("legend");
    lg.textContent = "Player " + i;
    fs.appendChild(lg);

    var row = document.createElement("div");
    row.className = "row";
    var nameLab = document.createElement("label");
    nameLab.textContent = "Name";
    var name = document.createElement("input");
    name.className = "p-name wide";
    name.maxLength = 25;
    name.value = p.userName || "";
    nameLab.appendChild(name);
    var lvlLab = document.createElement("label");
    lvlLab.textContent = "Level";
    var lvl = document.createElement("input");
    lvl.className = "p-lvl";
    lvl.type = "number";
    lvl.min = "1";
    lvl.step = "1";
    lvl.value = p.level != null ? p.level : "";
    lvlLab.appendChild(lvl);
    row.appendChild(nameLab);
    row.appendChild(lvlLab);
    fs.appendChild(row);

    var avLab = document.createElement("label");
    avLab.textContent = "Avatar (JSON: layers + bc)";
    var av = document.createElement("textarea");
    av.className = "p-avatar";
    av.spellcheck = false;
    av.rows = 3;
    av.value = p.avatar ? JSON.stringify(p.avatar) : "";
    var skinRow = document.createElement("div");
    skinRow.className = "io";
    skinRow.appendChild(av);
    var drop = document.createElement("div");
    drop.className = "drop skin-drop";
    drop.textContent = "Drop skin file here";
    var dropHint = document.createElement("span");
    dropHint.textContent = "or anywhere in the player box";
    drop.appendChild(dropHint);
    skinRow.appendChild(drop);
    avLab.appendChild(skinRow);
    fs.appendChild(avLab);
    return fs;
  }

  function showPlayers(r) {
    var box = $("players");
    box.textContent = "";
    var arr = Array.isArray(r.playerArray) ? r.playerArray : [];
    for (var i = 0; i < arr.length; i++) {
      if (arr[i]) box.appendChild(playerRow(i, arr[i]));
    }
    if (!box.childNodes.length) {
      var none = document.createElement("p");
      none.textContent = "No players found in playerArray.";
      box.appendChild(none);
    }
  }

  function showReplay() {
    var r = state.replay;
    $("metaBox").hidden = false;
    $("json").value = JSON.stringify(r, null, 2);
    $("f-mn").value = r.mn || "";
    $("f-ma").value = r.ma || "";
    $("f-version").value = state.version || "49";
    $("f-mapid").value = state.mapid != null ? state.mapid : "0";
    $("f-mode").value = state.mode || "b";
    showPlayers(r);
    status("Decoded: " + (r.mn || "(no name)") + " — edit fields or JSON, then Encode.");
  }

  function loadInput() {
    var raw = $("input").value.trim();
    if (!raw) return;
    try {
      var parsed = null;
      if (raw.charAt(0) === "{") parsed = JSON.parse(raw);
      if (parsed && parsed.replay) {
        state.replay = parsed.replay;
        if (parsed._meta) {
          state.version = String(parsed._meta.version || "49");
          state.mapid = String(parsed._meta.mapid != null ? parsed._meta.mapid : "0");
          state.mode = String(parsed._meta.mode || "b");
        }
        showReplay();
        return;
      }
      if (parsed && parsed.replaydata) {
        state.version = String(parsed.version || "49");
        state.mapid = String(parsed.mapid != null ? parsed.mapid : "0");
        state.mode = String(parsed.mode || "b");
        state.replay = decode(parsed.replaydata);
        showReplay();
        return;
      }
      state.replay = decode(raw);
      showReplay();
    } catch (e) {
      status("Decode failed: " + e.message);
    }
  }

  function applyEdits() {
    if (!state.replay) return null;
    var obj;
    try { obj = JSON.parse($("json").value); }
    catch (e) { status("JSON error: " + e.message); return null; }

    var fields = [["mn", "f-mn"], ["ma", "f-ma"]];
    for (var i = 0; i < fields.length; i++) {
      var v = $(fields[i][1]).value;
      if (v !== "") obj[fields[i][0]] = v;
      else delete obj[fields[i][0]];
    }
    obj.rxn = obj.mn || "";
    obj.rxa = obj.ma || "";
    if (obj.startingState && obj.startingState.mm) {
      var mm = obj.startingState.mm;
      mm.n = obj.mn || "";
      mm.a = obj.ma || "";
      if ("dbid" in mm) mm.dbid = 0;
      if ("rxid" in mm) mm.rxid = 0;
      mm.rxn = obj.rxn;
      mm.rxa = obj.rxa;
      if (Array.isArray(mm.cr)) mm.cr = obj.ma ? [obj.ma] : [];
    }
    state.version = $("f-version").value.trim() || "49";
    state.mapid = "0";
    state.mode = $("f-mode").value.trim() || "b";
    obj.mid = 0;

    var rows = $("players").querySelectorAll("fieldset.player");
    for (var j = 0; j < rows.length; j++) {
      var row = rows[j];
      var idx = Number(row.getAttribute("data-index"));
      var p = obj.playerArray && obj.playerArray[idx];
      if (!p) continue;
      p.userName = row.querySelector(".p-name").value;
      var lvl = row.querySelector(".p-lvl").value.trim();
      if (lvl !== "" && !isNaN(Number(lvl))) p.level = Number(lvl);
      var avText = row.querySelector(".p-avatar").value.trim();
      if (avText !== "") {
        var av;
        try { av = JSON.parse(avText); }
        catch (e) { status("Player " + idx + " avatar JSON error: " + e.message); return null; }
        p.avatar = av;
      }
    }
    state.replay = obj;
    return obj;
  }

  function runEncode() {
    var obj = applyEdits();
    if (!obj) return false;
    try {
      var rd = encode(obj);
      decode(rd);
      $("output").value = rd;
      $("outBox").hidden = false;
      status("Encoded " + rd.length + " chars (self-check decode OK).");
      return true;
    } catch (e) {
      status("Encode failed: " + e.message);
      return false;
    }
  }

  function submitReplay() {
    if (!runEncode()) return;
    var rd = $("output").value;
    var msg = "Submit this replay to Bonk?\nversion=" + state.version + ", mapid=" + state.mapid + ", mode=" + state.mode +
      "\nIf accepted it becomes publicly visible in Bonk's main-menu replay rotation.";
    if (!window.confirm(msg)) { status("Submit cancelled."); return; }
    // Form navigation in a new tab is not subject to CORS, so Bonk's reply is visible there.
    var form = document.createElement("form");
    form.method = "POST";
    form.action = "https://bonk2.io/scripts/replay_submit.php";
    form.target = "_blank";
    var fields = { version: state.version, replaydata: rd, mapid: state.mapid, mode: state.mode };
    Object.keys(fields).forEach(function (k) {
      var input = document.createElement("input");
      input.type = "hidden";
      input.name = k;
      input.value = fields[k];
      form.appendChild(input);
    });
    document.body.appendChild(form);
    form.submit();
    form.remove();
    status("Submit opened in a new tab — Bonk's reply is shown there.");
  }

  function download(name, text) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }

  function copy(text, done) {
    if (!navigator.clipboard) { status("Clipboard unavailable; copy manually."); return; }
    navigator.clipboard.writeText(text).then(function () { status(done); }, function (e) { status("Copy failed: " + e.message); });
  }

  function playerFieldset(el) {
    while (el) {
      if (String(el.className || "").split(/\s+/).indexOf("player") !== -1) return el;
      el = el.parentElement || el.parent;
    }
    return null;
  }

  function loadSkin(file, fs) {
    var reader = new FileReader();
    reader.onload = function () {
      var skin;
      try { skin = JSON.parse(String(reader.result)); }
      catch (e) { status("Skin file " + file.name + " is not valid JSON: " + e.message); return; }
      if (skin && !Array.isArray(skin.layers) && skin.skin) skin = skin.skin;
      if (!skin || !Array.isArray(skin.layers)) { status("Skin file " + file.name + " has no layers array."); return; }
      fs.querySelector(".p-avatar").value = JSON.stringify(skin);
      status("Loaded skin " + file.name + " onto Player " + fs.getAttribute("data-index") + " — Encode to apply.");
    };
    reader.onerror = function () { status("Could not read " + file.name); };
    reader.readAsText(file);
  }

  function wireDrop() {
    document.addEventListener("dragover", function (e) {
      if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") !== -1) e.preventDefault();
    });
    document.addEventListener("drop", function (e) {
      var dt = e.dataTransfer;
      if (!dt) return;
      if (dt.files && dt.files.length) {
        e.preventDefault();
        var file = dt.files[0];
        if (dt.files.length > 1) status("Multiple files dropped — using " + file.name + ".");
        var fsEl = playerFieldset(e.target);
        if (fsEl) { loadSkin(file, fsEl); return; }
        var reader = new FileReader();
        reader.onload = function () { $("input").value = String(reader.result); loadInput(); };
        reader.onerror = function () { status("Could not read " + file.name); };
        reader.readAsText(file);
        return;
      }
      var t = e.target;
      if (t && (String(t.tagName).toUpperCase() === "TEXTAREA" || String(t.tagName).toUpperCase() === "INPUT" || t.isContentEditable)) return;
      var text = dt.getData && dt.getData("text/plain");
      if (text) { e.preventDefault(); $("input").value = text; loadInput(); }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    wireDrop();
    $("decodeBtn").onclick = loadInput;
    $("encodeBtn").onclick = runEncode;
    $("encodeSubmitBtn").onclick = submitReplay;
    $("submitBtn").onclick = submitReplay;
    $("downloadJson").onclick = function () {
      download("bonk-replay-edited.json", JSON.stringify({
        capturedAt: new Date().toISOString(),
        version: state.version,
        mapid: state.mapid,
        mode: state.mode,
        replaydata: $("output").value
      }, null, 2));
    };
    $("copyData").onclick = function () { copy($("output").value, "Copied replaydata."); };
    $("copyBody").onclick = function () {
      copy(new URLSearchParams({ version: state.version, replaydata: $("output").value, mapid: state.mapid, mode: state.mode }).toString(),
        "Copied form body.");
    };
  });
})();
