# Bonk Replay Editor

Static web page: decode a captured Bonk replay, edit map metadata, player names / levels / avatars and the full replay JSON, re-encode, then download or submit it to Bonk.

Live: https://haptror.github.io/replayeditor/

Everything runs in the browser. Bundle format: swap case of the first 101 chars, LZString `compressToEncodedURIComponent`, base64, PSON with Bonk's 70-entry `Map.dict`.

## Files

- `src/app.js` — codec + page logic
- `src/template.html` — page shell/styles
- `src/dict.json` — Bonk's 70-entry PSON dictionary
- `vendor/` — ByteBuffer.js, PSON, lz-string (with licenses)
- `build.mjs` — builds `index.html`
- `index.html` — built, self-contained page served by GitHub Pages
- `test.mjs` — `bun test.mjs` (codec + page logic against a sample replay)

## Build & test

```sh
bun build.mjs
bun test.mjs
```

`index.html` is committed for GitHub Pages; rebuild after editing `src/` or `vendor/`.

## Input

- Paste into the textarea, or drop a replay file (or replay text) anywhere on the page
- Drop a skin JSON file (`layers` + `bc`) onto a player fieldset to load it as that player's avatar
- Captured replay JSON: `{ capturedAt, version, mapid, mode, replaydata }`
- Decoded JSON: `{ _meta: { version, mapid, mode }, replay: {...} }`
- Raw `replaydata` string

## Notes

- Field inputs override matching keys in the JSON textarea on Encode.
- `inputs`, `adminInputs`, `startingState`, `es` are kept as decoded; edit them only if you know the step/input format.
- Client-side limits: username ≤ 25 chars, map/author/credit < 30 chars, `startingState.physics.ppm` 5–30, ≤ 8 discs.
- Submit posts to `https://bonk2.io/scripts/replay_submit.php` cross-origin with `mode: "no-cors"`, so the page cannot read the reply. If Bonk requires a session, use Copy form body in DevTools on bonk.io.
