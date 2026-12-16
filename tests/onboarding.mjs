/* ============================================================================
   onboarding.mjs —— 首次启动「为你的工坊命名」交互测试（Playwright + Edge）

   流程：
   1. 把 app.py / store.py / exporter.py / web 复制到临时目录（不预置 settings.json，
      模拟全新用户），用 WS_* 环境变量起隔离服务
   2. 全新浏览器上下文打开 → 应弹出命名弹窗
   3. 填写工坊名 + 笔名 → 确定 → 左上角品牌、页面标题、settings.json 落盘
   4. 刷新 → 不再弹窗、工坊名保留
   5. 设置抽屉里改工坊名 → 左上角即时联动、防抖落盘
   6. 清空后端设置 + 全新上下文 → 再弹一次 → 点「用默认名开始」→ 默认名「物语工坊」

   用法：node tests/onboarding.mjs（HEADED=1 有头）
   ============================================================================ */

import { spawn } from "node:child_process";
import { mkdtemp, mkdir, copyFile, cp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve(import.meta.dirname, "..");
const PYTHON = process.env.PYTHON || "python";

let passed = 0;
const failures = [];

function ok(name, cond, extra) {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name + (extra ? ` — ${extra}` : ""));
    console.log(`  ✗ ${name}${extra ? " — " + extra : ""}`);
  }
}

async function startServer() {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "ws-onboard-"));
  await copyFile(path.join(ROOT, "app.py"), path.join(tmp, "app.py"));
  await copyFile(path.join(ROOT, "store.py"), path.join(tmp, "store.py"));
  await copyFile(path.join(ROOT, "exporter.py"), path.join(tmp, "exporter.py"));
  await cp(path.join(ROOT, "web"), path.join(tmp, "web"), { recursive: true });

  const dirs = {
    data: path.join(tmp, "data"),
    music: path.join(tmp, "music"),
    projects: path.join(tmp, "projects"),
    exports: path.join(tmp, "exports"),
  };
  for (const d of Object.values(dirs)) await mkdir(d, { recursive: true });

  /* 空工作区：没有主稿 */
  const env = {
    ...process.env,
    WS_MAIN_DOC: path.join(dirs.data, "workspace", "main.txt"),
    WS_PROJECTS: dirs.projects,
    WS_EXPORTS: dirs.exports,
    WS_MUSIC: dirs.music,
  };
  const proc = spawn(PYTHON, ["app.py", "--serve-only"], {
    cwd: tmp,
    env,
    stdio: ["ignore", "pipe", "pipe"],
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
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("服务提前退出，code=" + code));
    });
  });

  return {
    base,
    tmp,
    close: async () => {
      try { proc.kill(); } catch { /* 忽略 */ }
      await new Promise((r) => setTimeout(r, 300));
      await rm(tmp, { recursive: true, force: true }).catch(() => {});
    },
  };
}

async function getSettings(base) {
  const r = await fetch(base + "/api/settings");
  const j = await r.json();
  return (j && j.settings) || {};
}

async function waitSettings(base, pred, ms = 3000) {
  const deadline = Date.now() + ms;
  let last = {};
  while (Date.now() < deadline) {
    last = await getSettings(base);
    if (pred(last)) return last;
    await new Promise((r) => setTimeout(r, 120));
  }
  return last;
}

async function main() {
  const server = await startServer();
  console.log(`服务就绪：${server.base}\n`);
  const browser = await chromium.launch({
    channel: "msedge",
    headless: !process.env.HEADED,
  });
  const jsErrors = [];

  try {
    console.log("全新用户首次打开");
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => jsErrors.push(String(e)));
    await page.goto(server.base + "/index.html", { waitUntil: "load" });
    await page.waitForSelector("#onboardModal", { state: "visible", timeout: 10000 });
    ok("首次打开出现命名弹窗", await page.locator("#onboardModal").isVisible());
    ok("默认工坊名为物语工坊",
      (await page.locator(".brand").first().textContent()).trim() === "物语工坊");
    ok("空工作区不弹报错（欢迎空白态）",
      !(await page.evaluate(() => (window.__wsLogs || []).length)),
      await page.evaluate(() => JSON.stringify(window.__wsLogs || [])));

    await page.fill("#obWorkshop", "小满的工坊");
    await page.fill("#obPen", "小满");
    await page.click("#obOk");
    await page.waitForTimeout(500);
    ok("命名后弹窗关闭", await page.locator("#onboardModal").isHidden());
    ok("左上角工坊名自动替换",
      (await page.locator(".brand").first().textContent()).trim() === "小满的工坊",
      await page.locator(".brand").first().textContent());
    ok("页面标题自动替换", (await page.title()) === "小满的工坊", await page.title());
    const st1 = await waitSettings(server.base,
      (s) => s.workshopName === "小满的工坊" && s.penName === "小满" && s.onboarded === true);
    ok("工坊名 / 笔名 / onboarded 已写入 settings.json",
      st1.workshopName === "小满的工坊" && st1.penName === "小满" && st1.onboarded === true,
      JSON.stringify(st1));

    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(900);
    ok("刷新后不再弹出命名弹窗", await page.locator("#onboardModal").isHidden());
    ok("刷新后工坊名保留",
      (await page.locator(".brand").first().textContent()).trim() === "小满的工坊");

    console.log("设置里改名");
    await page.click("#btnTheme");
    await page.waitForTimeout(400);
    await page.locator('#setNav .set-nav-item[data-sec="about"]').click();
    await page.waitForTimeout(250);
    await page.fill("#setWorkshopName", "夜航工坊");
    await page.waitForTimeout(300);
    ok("设置里改名即时联动左上角",
      (await page.locator(".brand").first().textContent()).trim() === "夜航工坊",
      await page.locator(".brand").first().textContent());
    const st2 = await waitSettings(server.base, (s) => s.workshopName === "夜航工坊", 2500);
    ok("设置里改名已落盘", st2.workshopName === "夜航工坊", JSON.stringify(st2));
    await ctx.close();

    console.log("跳过命名（默认名）");
    await fetch(server.base + "/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ settings: {} }),
    });
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const page2 = await ctx2.newPage();
    page2.on("pageerror", (e) => jsErrors.push(String(e)));
    await page2.goto(server.base + "/index.html", { waitUntil: "load" });
    await page2.waitForSelector("#onboardModal", { state: "visible", timeout: 10000 });
    ok("清空设置后全新用户再次看到命名弹窗", await page2.locator("#onboardModal").isVisible());
    await page2.click("#obSkip");
    await page2.waitForTimeout(500);
    ok("跳过命名后弹窗关闭", await page2.locator("#onboardModal").isHidden());
    ok("跳过命名默认叫物语工坊",
      (await page2.locator(".brand").first().textContent()).trim() === "物语工坊",
      await page2.locator(".brand").first().textContent());
    const st3 = await waitSettings(server.base, (s) => s.onboarded === true);
    ok("跳过后也记下 onboarded", st3.onboarded === true, JSON.stringify(st3));
    await ctx2.close();

    ok("全程无 JS 异常", jsErrors.length === 0, jsErrors.join(" | "));
  } finally {
    await browser.close().catch(() => {});
    await server.close();
  }

  console.log(`\n通过 ${passed} 项，失败 ${failures.length} 项`);
  if (failures.length) {
    for (const f of failures) console.log("  ✗ " + f);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
