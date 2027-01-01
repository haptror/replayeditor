import fs from "node:fs";

const read = p => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const vendor = ["ByteBufferAB.min.js", "PSON.min.js", "lz-string.min.js"]
  .map(f => "<script>\n" + read("./vendor/" + f) + "\n<\/script>")
  .join("\n");
const dict = read("./src/dict.json").trim();
const app = read("./src/app.js").replace("__DICT__", () => dict);
const html = read("./src/template.html")
  .replace("<!--VENDOR-->", () => vendor)
  .replace("<!--APP-->", () => "<script>\n" + app + "\n<\/script>");
fs.writeFileSync(new URL("./index.html", import.meta.url), html);
console.log("wrote index.html", html.length, "bytes");
