#!/usr/bin/env node
/** scripts/build-bundles.mjs —— 把 src/lore/*.js 拼回 web/lore.js，src/music/*.js 拼回 web/music.js */
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const entries = [
  ["src/lore", "web/lore.js", "/* 自动生成：源码在 src/lore/，改完运行 npm run build:bundles */\n"],
  ["src/music", "web/music.js", "/* 自动生成：源码在 src/music/，改完运行 npm run build:bundles */\n"],
];
const CHECK = process.argv.includes("--check");
let bad = false;
for (const [srcDir, outFile, banner] of entries) {
  const dir = path.join(ROOT, srcDir);
  const parts = readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
  const out = banner + parts.map((f) => {
    const text = readFileSync(path.join(dir, f), "utf8").replace(/\r\n/g, "\n");
    return "/* ===== " + srcDir + "/" + f + " ===== */\n" + text.replace(/\n+$/, "");
  }).join("\n\n") + "\n";
  const outPath = path.join(ROOT, outFile);
  if (CHECK) {
    const old = existsSync(outPath) ? readFileSync(outPath, "utf8").replace(/\r\n/g, "\n") : "";
    if (old !== out) { console.error(outFile + " 已过期：请运行 npm run build:bundles"); bad = true; }
    else console.log(outFile + " 与源码一致（" + parts.length + " 片）");
  } else {
    writeFileSync(outPath, out, "utf8");
    console.log("已拼接 " + outFile + "（" + parts.length + " 片）");
  }
}
if (CHECK && bad) process.exit(1);
