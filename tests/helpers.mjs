/* tests/helpers.mjs —— 前端/交互测试共用的隔离服务启动器。
 *
 * 每个 *.mjs 测试都在临时目录复制 app.py/store.py/exporter.py/epub.py + web，
 * 用 WS_* 环境变量起一份隔离服务（不碰真实 data/ 与主稿）；这里把重复的
 * 目录准备、settings 预置、端口等待与清理收拢成一份实现。
 */
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, copyFile, cp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PYTHON = process.env.PYTHON || "python";
const PY_FILES = ["app.py", "store.py", "exporter.py", "epub.py",
  "routes_daily.py", "routes_library.py", "routes_lore.py", "routes_misc.py", "routes_project.py", "routes_themes.py"];
const DEFAULT_SETTINGS = { onboarded: true, workshopName: "物语工坊", penName: "" };

export async function startTestServer(opts = {}) {
  const {
    prefix = "ws-test-",
    settings = DEFAULT_SETTINGS,
    mainText = "序章\r\n第一章 起\r\n正文一\r\n",
    mainRel = "main.txt",
    setup = null,
  } = opts;
  const tmp = await mkdtemp(path.join(os.tmpdir(), prefix));
  for (const f of PY_FILES) await copyFile(path.join(ROOT, f), path.join(tmp, f));
  await cp(path.join(ROOT, "web"), path.join(tmp, "web"), { recursive: true });

  const dirs = {
    data: path.join(tmp, "data"),
    music: path.join(tmp, "music"),
    projects: path.join(tmp, "projects"),
    exports: path.join(tmp, "exports"),
  };
  for (const d of Object.values(dirs)) await mkdir(d, { recursive: true });
  if (settings !== false) {
    await writeFile(path.join(dirs.data, "settings.json"), JSON.stringify(settings), "utf8");
  }
  const mainDoc = path.join(tmp, mainRel);
  if (mainText !== false) {
    await mkdir(path.dirname(mainDoc), { recursive: true });
    await writeFile(mainDoc, mainText, "utf8");
  }
  const ctx = { tmp, dirs, mainDoc };
  if (typeof setup === "function") await setup(ctx);

  const env = {
    ...process.env,
    WS_MAIN_DOC: mainDoc,
    WS_PROJECTS: dirs.projects,
    WS_EXPORTS: dirs.exports,
    WS_MUSIC: dirs.music,
  };
  const proc = spawn(PYTHON, ["app.py", "--serve-only"], {
    cwd: tmp, env, stdio: ["ignore", "pipe", "pipe"],
  });
  const base = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("服务 30 秒内没起来")), 30000);
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk) => {
      buf += chunk;
      const m = buf.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (m) { clearTimeout(timer); resolve(m[0]); }
    });
    proc.stderr.on("data", (c) => process.env.VERBOSE && process.stderr.write(c));
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("服务提前退出，code=" + code)); });
  });
  return {
    base, ...ctx,
    close: async () => {
      try { proc.kill(); } catch { /* 忽略 */ }
      await new Promise((r) => setTimeout(r, 300));
      await rm(tmp, { recursive: true, force: true }).catch(() => {});
    },
  };
}

/* 轮询直到条件成立（返回值或 false）；各测试里零散的 waitFor 可复用 */
export async function waitUntil(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if (await fn()) return true; } catch { /* 重试 */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  return false;
}
