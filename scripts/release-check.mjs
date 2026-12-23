#!/usr/bin/env node
/**
 * scripts/release-check.mjs —— 发布前检查：
 *  1) web/app.js / web/lore.js / web/music.js 与源码分片一致
 *  2) 运行时源码 / 打包 web 内不含操作者私人词
 *  3) dist-lab 的 _internal 里没有 data/（运行数据不得进安装包）
 *  4) dist-lab 的 web/app.js 与源码 web/app.js 一致
 *  5) assets/app.ico 是多尺寸 ICO（≥5 个尺寸）
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST = path.resolve(ROOT, "..", "dist-lab", "WritingStudio");
const PRIVATE = ["乱" + "崎", "无" + "职", "ai" + "writing", "Mu" + "shoku", "洛" + "琪希", "鲁" + "迪", "卢" + "迪"];
let bad = 0;
function ok(name, cond, extra) {
  console.log((cond ? "  ✓ " : "  ✗ ") + name + (cond || !extra ? "" : " — " + extra));
  if (!cond) bad += 1;
}
function runCheck(script) {
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", script), "--check"], { cwd: ROOT, encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout || "") + (r.stderr || "") };
}

console.log("发布前检查\n");

const a = runCheck("build-app.mjs");
ok("web/app.js 与 src/app 分片一致", a.ok, a.out.trim());
const b = runCheck("build-bundles.mjs");
ok("web/lore.js / web/music.js 与源码分片一致", b.ok, b.out.trim());

/* 扫描运行时文本文件 */
const files = [];
function walk(p) {
  if (!existsSync(p)) return;
  const st = statSync(p);
  if (st.isDirectory()) {
    if (/vendor|node_modules|data|pack-lab|build-pack|dist/.test(path.basename(p))) return;
    for (const f of readdirSync(p)) walk(path.join(p, f));
  } else if (/\.(py|js|html|css|mjs|json|md|txt|svg)$/i.test(p) && !/\.min\./.test(p)) {
    files.push(p);
  }
}
for (const rel of ["app.py", "store.py", "exporter.py", "epub.py",
  "routes_daily.py", "routes_library.py", "routes_lore.py", "routes_misc.py", "routes_project.py", "routes_themes.py",
  "src", "web", "scripts", "tests",
  "README.md", "接手说明.md", "交接-Antigravity.md", "物语工坊改造计划.md", "用户使用说明.md",
  "读者使用说明.md", "设定自动填写提示词.md"]) walk(path.join(ROOT, rel));
const hits = [];
for (const f of files) {
  let txt = "";
  try { txt = readFileSync(f, "utf8"); } catch { continue; }
  for (const word of PRIVATE) {
    if (txt.includes(word)) hits.push(path.relative(ROOT, f) + " ← " + word);
  }
}
ok("源码 / 测试 / 文档不含私人词", hits.length === 0, hits.join("; "));

/* dist 检查（若已打包） */
if (existsSync(DIST)) {
  const internal = path.join(DIST, "_internal");
  ok("dist-lab/_internal 不含 data/", !existsSync(path.join(internal, "data")));
  const distApp = path.join(internal, "web", "app.js");
  const hash = (p) => existsSync(p) ? createHash("md5").update(readFileSync(p)).digest("hex") : "";
  ok("dist-lab 的 web/app.js 与源码一致", hash(distApp) === hash(path.join(ROOT, "web", "app.js")),
    hash(distApp) + " vs " + hash(path.join(ROOT, "web", "app.js")));
  const distLore = path.join(internal, "web", "lore.js");
  ok("dist-lab 的 web/lore.js 与源码一致", hash(distLore) === hash(path.join(ROOT, "web", "lore.js")));
  const distMusic = path.join(internal, "web", "music.js");
  ok("dist-lab 的 web/music.js 与源码一致", hash(distMusic) === hash(path.join(ROOT, "web", "music.js")));
} else {
  console.log("  - dist-lab 尚未打包，跳过 dist 一致性检查");
}

/* ICO 尺寸数量 */
try {
  const ico = readFileSync(path.join(ROOT, "assets", "app.ico"));
  const count = ico.readUInt16LE(4);
  ok("assets/app.ico 包含多尺寸（≥5）", count >= 5, "entries=" + count);
} catch (e) {
  ok("assets/app.ico 可读", false, e.message);
}

console.log("\n" + (bad ? "发布前检查失败：" + bad + " 项" : "发布前检查通过"));
process.exit(bad ? 1 : 0);
