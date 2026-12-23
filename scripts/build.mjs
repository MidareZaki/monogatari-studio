#!/usr/bin/env node
/**
 * scripts/build.mjs —— 按「接手说明」§7 打包物语工坊（exe 名 物语工坊.exe）。
 *
 * 安全约定（重要）：
 * - 检测到 WritingStudio 正在运行就停下，绝不结束别人的进程；
 * - 只覆盖 dist 的 物语工坊.exe 与 _internal，data（书库/音乐/设置）永远不动；
 * - 启动验证只关闭本脚本自己拉起的那个 PID；
 * - 任何一步失败都以非 0 退出，并保留 pack/ 与 build-pack/ 方便排查。
 *
 * 用法：
 *   npm run build                # 构建 + 启动验证
 *   npm run build -- --no-start  # 只构建，不开窗口
 */
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const AI = path.resolve(ROOT, "..");
const PACK = path.join(AI, "pack-lab");
const BUILD = path.join(AI, "build-pack-lab");
const DIST_NEW = path.join(AI, "dist-new-lab");
const DIST = path.join(AI, "dist-lab", "WritingStudio");
const DIST_PUB = path.join(AI, "dist-pub-lab", "WritingStudio");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(cmd, args, opts = {}) {
  console.log("$ " + [cmd, ...args].join(" "));
  return execFileSync(cmd, args, { stdio: "inherit", ...opts });
}

function isRunning() {
  /* 新 exe 名是中文「物语工坊.exe」：tasklist 在中文 Windows 上输出编码不可靠，用 PowerShell 只回 ASCII 的 YES/NO */
  try {
    const out = execFileSync("powershell", ["-NoProfile", "-Command",
      "$p = Get-Process -Name '物语工坊' -ErrorAction SilentlyContinue; if ($p) { 'RUNNING' } else { 'IDLE' }"],
      { encoding: "utf8" });
    if (String(out).includes("RUNNING")) return true;
  } catch {
    /* PowerShell 不可用就退回到 tasklist */
  }
  try {
    for (const name of ["WuyuStudio.exe", "WritingStudio.exe"]) {
      const out = execFileSync("tasklist",
        ["/FI", "IMAGENAME eq " + name, "/FO", "CSV", "/NH"],
        { encoding: "utf8" });
      if (out.toLowerCase().includes(name.toLowerCase())) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function windowHandle(pid) {
  try {
    const out = execFileSync("powershell",
      ["-NoProfile", "-Command",
       `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { $p.MainWindowHandle } else { 0 }`],
      { encoding: "utf8" });
    return Number(String(out).trim()) || 0;
  } catch {
    return 0;
  }
}

async function main() {
  const noStart = process.argv.includes("--no-start");
  /* 默认 = 自用版（dist-lab，不带赞赏码）；--public = 发布版（dist-pub-lab，带赞赏码） */
  const isPublic = process.argv.includes("--public");
  const TARGET = isPublic ? DIST_PUB : DIST;
  const EXE = path.join(TARGET, "物语工坊.exe");

  if (isRunning()) {
    console.error("物语工坊正在运行。请先正常关闭窗口再打包（脚本不会结束你的进程）。");
    process.exit(2);
  }

  console.log("1/5 准备纯 ASCII 构建目录");
  /* web/app.js 由 src/app/*.js 拼接生成，打包前先同步一次 */
  run(process.execPath, [path.join(ROOT, "scripts", "build-app.mjs")]);
  run(process.execPath, [path.join(ROOT, "scripts", "build-bundles.mjs")]);
  for (const d of [PACK, BUILD, DIST_NEW]) rmSync(d, { recursive: true, force: true });
  mkdirSync(PACK, { recursive: true });
  for (const f of ["app.py", "store.py", "exporter.py", "epub.py",
    "routes_daily.py", "routes_library.py", "routes_lore.py", "routes_misc.py", "routes_project.py", "routes_themes.py"]) {
    copyFileSync(path.join(ROOT, f), path.join(PACK, f));
  }
  for (const d of ["web", "assets"]) {
    cpSync(path.join(ROOT, d), path.join(PACK, d), { recursive: true });
  }
  if (!isPublic) {
    /* 自用版不带赞赏码：剥掉关于页那块 HTML 与两张赞赏码图；发布版用 npm run build:public */
    const htmlPath = path.join(PACK, "web", "index.html");
    const stripped = readFileSync(htmlPath, "utf8").replace(
      /[ \t]*<!--\s*donate:start\s*-->[\s\S]*?<!--\s*donate:end\s*-->\r?\n?/g, "");
    writeFileSync(htmlPath, stripped);
    for (const f of ["donate-wechat.jpg", "donate-alipay.jpg"]) {
      rmSync(path.join(PACK, "web", f), { force: true });
    }
  }

  console.log("2/5 PyInstaller");
  run("python", ["-m", "PyInstaller", "--noconfirm", "--windowed",
    "--name", "WuyuStudio",
    "--icon", path.join(PACK, "assets", "app.ico"),
    "--add-data", path.join(PACK, "web") + ";web",
    "--collect-all", "webview",
    "--collect-all", "pythonnet",
    "--collect-all", "clr_loader",
    "--distpath", DIST_NEW,
    "--workpath", BUILD,
    "--specpath", BUILD,
    "app.py"], { cwd: PACK });

  const builtExe = path.join(DIST_NEW, "WuyuStudio", "WuyuStudio.exe");
  if (!existsSync(builtExe)) {
    console.error("构建失败：dist-new 里没有 WuyuStudio.exe");
    process.exit(3);
  }

  console.log("3/5 覆盖 " + (isPublic ? "dist-pub-lab（发布版，带赞赏码）" : "dist-lab（自用版，无赞赏码）") +
    "（只动 exe 与 _internal，data 不碰）");
  mkdirSync(TARGET, { recursive: true });
  rmSync(path.join(TARGET, "_internal"), { recursive: true, force: true });
  cpSync(path.join(DIST_NEW, "WuyuStudio", "_internal"),
    path.join(TARGET, "_internal"), { recursive: true });
  copyFileSync(builtExe, EXE);
  for (const old of ["WuyuStudio.exe", "WritingStudio.exe"]) {
    rmSync(path.join(TARGET, old), { force: true });   /* 旧 exe 名（现在叫 物语工坊.exe） */
  }

  console.log("4/5 清理临时目录");
  for (const d of [PACK, BUILD, DIST_NEW]) rmSync(d, { recursive: true, force: true });

  if (noStart) {
    console.log("完成（--no-start：未启动验证）");
    return;
  }

  console.log("5/5 启动验证");
  const child = spawn(EXE, [], {
    detached: true,
    stdio: "ignore",
    /* 实验版的启动验证也不碰真实主稿和真实项目目录 */
    env: {
      ...process.env,
      WS_MAIN_DOC: path.join(DIST, "data", "main.txt"),
      WS_PROJECTS: path.join(DIST, "data", "projects"),
      WS_EXPORTS: path.join(DIST, "data", "exports"),
      WS_MUSIC: path.join(DIST, "data", "music"),
    },
  });
  child.unref();
  const pid = child.pid;
  let handle = 0;
  for (let i = 0; i < 25; i++) {
    await sleep(1000);
    handle = windowHandle(pid);
    if (handle > 0) break;
  }
  if (!handle) {
    console.error("启动验证失败：窗口没有出现（PID " + pid + "）。dist 已更新，可手动检查。");
    process.exit(4);
  }
  console.log("窗口已出现：PID " + pid + "，MainWindowHandle=" + handle);
  try {
    execFileSync("taskkill", ["/F", "/PID", String(pid)], { stdio: "ignore" });
    console.log("已关闭本次启动的实例");
  } catch {
    /* 进程已自行退出 */
  }
  console.log("完成");
}

main().catch((e) => {
  console.error("打包失败：", (e && e.message) || e);
  process.exit(1);
});
