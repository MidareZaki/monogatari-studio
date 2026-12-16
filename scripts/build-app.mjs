#!/usr/bin/env node
/**
 * scripts/build-app.mjs —— 把 src/app/*.js 分片按文件名顺序拼成 web/app.js。
 *
 * 背景：
 *   原来 app.js 是一个 4833 行的单文件 IIFE（日常/阅读/连载全在一起）。
 *   现在源码按主题拆在 src/app/ 下的 14 个分片里，所有分片拼起来仍是
 *   同一个外层 IIFE，共享作用域、零行为变化；index.html 仍只加载 web/app.js。
 *
 * 用法：
 *   node scripts/build-app.mjs           重新生成 web/app.js
 *   node scripts/build-app.mjs --check   只检查 web/app.js 是否与分片一致（过期返回 1，不改文件）
 *
 * 约定：
 *   - 分片必须叫 NN-xxx.js，按文件名排序拼接；
 *   - 01-shell.js 以文件头注释 + (function () { "use strict"; 开头；
 *     14-layout.js 以 })(); 结尾；
 *   - 不要手改 web/app.js（它是生成产物）。
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = path.join(ROOT, "src", "app");
const OUT = path.join(ROOT, "web", "app.js");
const CHECK = process.argv.includes("--check");

const parts = readdirSync(SRC_DIR).filter((f) => f.endsWith(".js")).sort();
if (!parts.length) {
  console.error("src/app 下没有分片");
  process.exit(1);
}

const banner = [
  "/* ============================================================================",
  "   web/app.js —— 自动生成，请勿直接修改。",
  "   源码在 src/app/ 下按主题分成 " + parts.length + " 个分片：",
  parts.map((f) => "     " + f).join("\n"),
  "   改完分片后运行 npm run build:app（npm run check / npm test / npm run build 也会自动拼接）。",
  "   ============================================================================ */",
  "",
].join("\n");

const pieces = parts.map((f) => {
  const text = readFileSync(path.join(SRC_DIR, f), "utf8").replace(/\r\n/g, "\n");
  return "/* ===== src/app/" + f + " ===== */\n" + text.replace(/\n+$/, "");
});
const out = banner + "\n" + pieces.join("\n\n") + "\n";

if (CHECK) {
  const old = existsSync(OUT) ? readFileSync(OUT, "utf8").replace(/\r\n/g, "\n") : "";
  if (old !== out) {
    console.error("web/app.js 已过期：请运行 npm run build:app 重新拼接（不要直接改 web/app.js）。");
    process.exit(1);
  }
  console.log("web/app.js 与 src/app/ 分片一致（" + parts.length + " 个分片）");
} else {
  writeFileSync(OUT, out, "utf8");
  console.log("已拼接 web/app.js（" + parts.length + " 个分片，" + out.split("\n").length + " 行）");
}
