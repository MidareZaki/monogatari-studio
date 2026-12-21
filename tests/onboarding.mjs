/* ============================================================================
   onboarding.mjs —— 首次启动「给你的工坊起个名字」交互测试（Playwright + Edge）

   流程：
   1. 把 app.py / store.py / exporter.py / web 复制到临时目录（不预置 settings.json，
      模拟全新用户），用 WS_* 环境变量起隔离服务
   2. 全新浏览器上下文打开 → 应弹出命名弹窗
   3. 填写工坊名 + 笔名 → 确定 → 左上角品牌、页面标题、settings.json 落盘
   4. 刷新 → 不再弹窗、工坊名保留
   5. 设置抽屉里改工坊名 → 左上角即时联动、防抖落盘
   6. 清空后端设置 + 全新上下文 → 再弹一次 → 点「先用默认名」→ 默认名「物语工坊」

   用法：node tests/onboarding.mjs（HEADED=1 有头）
   ============================================================================ */

import { spawn } from "node:child_process";
import { mkdtemp, mkdir, copyFile, cp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { startTestServer, waitUntil } from "./helpers.mjs";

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
  return startTestServer({
    prefix: "ws-onboard-",
    settings: false,
    mainRel: path.join("data", "workspace", "main.txt"),
    mainText: false,
  });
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
    await waitUntil(async () => (await page.locator("#onboardModal").isHidden()), Math.max(500, 3000));
    ok("命名后弹窗关闭", await page.locator("#onboardModal").isHidden());
    await page.waitForSelector("#guideModal", { state: "visible", timeout: 3000 });
    ok("命名完成后出现新手指引", await page.locator("#guideModal").isVisible());
    ok("新手指引第 1 步介绍四个模式", ((await page.locator("#guideStep").textContent()) || "").includes("四个模式"));
    ok("新手指引进度显示 1 / 5", ((await page.locator("#guideKicker").textContent()) || "").includes("1 / 5"));
    ok("第 1 步上一步按钮禁用", await page.locator("#guidePrev").isDisabled());
    await page.locator("#guideNext").click();
    await waitUntil(async () => (((await page.locator("#guideStep").textContent()) || "").includes("自动保存")), Math.max(260, 3000));
    ok("下一步切到第 2 步（自动保存）", ((await page.locator("#guideStep").textContent()) || "").includes("自动保存"));
    ok("新手指引进度显示 2 / 5", ((await page.locator("#guideKicker").textContent()) || "").includes("2 / 5"));
    await page.locator("#guidePrev").click();
    await waitUntil(async () => (((await page.locator("#guideKicker").textContent()) || "").includes("1 / 5")), Math.max(260, 3000));
    ok("上一步可回到第 1 步", ((await page.locator("#guideKicker").textContent()) || "").includes("1 / 5"));
    await page.locator("#guideSkip").click();
    await waitUntil(async () => (await page.locator("#guideModal").isHidden()), Math.max(350, 3000));
    ok("跳过指引后弹窗关闭", await page.locator("#guideModal").isHidden());
    ok("左上角工坊名自动替换",
      (await page.locator(".brand").first().textContent()).trim() === "小满的工坊",
      await page.locator(".brand").first().textContent());
    ok("页面标题自动替换", (await page.title()) === "小满的工坊 / Monogatari Studio", await page.title());
    const st1 = await waitSettings(server.base,
      (s) => s.workshopName === "小满的工坊" && s.penName === "小满" && s.onboarded === true && s.guideDone === true);
    ok("工坊名 / 笔名 / onboarded / guideDone 已写入 settings.json",
      st1.workshopName === "小满的工坊" && st1.penName === "小满" && st1.onboarded === true && st1.guideDone === true,
      JSON.stringify(st1));

    await page.reload({ waitUntil: "load" });
    await waitUntil(async () =>
      ((await page.locator(".brand").first().textContent()) || "").trim() === "小满的工坊", 3000);
    ok("刷新后不再弹出命名弹窗", await page.locator("#onboardModal").isHidden());
    ok("刷新后不再弹出新手指引", await page.locator("#guideModal").isHidden());
    ok("刷新后工坊名保留",
      (await page.locator(".brand").first().textContent()).trim() === "小满的工坊");

    console.log("设置里改名");
    await page.click("#btnTheme");
    await page.waitForTimeout(400);
    await page.locator('#setNav .set-nav-item[data-sec="about"]').click();
    await page.waitForTimeout(250);
    await page.fill("#setWorkshopName", "夜航工坊");
    await waitUntil(async () => ((await page.locator(".brand").first().textContent()).trim() === "夜航工坊"), Math.max(300, 3000));
    ok("设置里改名即时联动左上角",
      (await page.locator(".brand").first().textContent()).trim() === "夜航工坊",
      await page.locator(".brand").first().textContent());
    const st2 = await waitSettings(server.base, (s) => s.workshopName === "夜航工坊", 2500);
    ok("设置里改名已落盘", st2.workshopName === "夜航工坊", JSON.stringify(st2));

    /* 帮助弹窗里重新查看新手指引 */
    await page.locator("#btnHelp").click();
    await page.waitForSelector("#helpModal", { state: "visible", timeout: 2000 });
    ok("帮助弹窗里有新手指引入口", await page.locator("#helpGuide").isVisible());
    await page.locator("#helpGuide").click();
    await waitUntil(async () => (await page.locator("#guideModal").isVisible()), Math.max(300, 3000));
    ok("点新手指引可重新打开指引", await page.locator("#guideModal").isVisible());
    ok("重新打开回到第 1 步", ((await page.locator("#guideKicker").textContent()) || "").includes("1 / 5"));
    await page.locator("#guideClose").click();
    await waitUntil(async () => (await page.locator("#guideModal").isHidden()), Math.max(300, 3000));
    ok("关闭按钮可关闭新手指引", await page.locator("#guideModal").isHidden());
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
    await page2.waitForSelector("#guideModal", { state: "visible", timeout: 3000 });
    ok("先用默认名后也出现新手指引", await page2.locator("#guideModal").isVisible());
    ok("跳过命名默认叫物语工坊",
      (await page2.locator(".brand").first().textContent()).trim() === "物语工坊",
      await page2.locator(".brand").first().textContent());
    for (let i = 0; i < 4; i++) {
      await page2.locator("#guideNext").click();
      await page2.waitForTimeout(220);
    }
    ok("走到最后一步按钮变成「开始写作」",
      ((await page2.locator("#guideNext").textContent()) || "").trim() === "开始写作",
      await page2.locator("#guideNext").textContent());
    await page2.locator("#guideNext").click();
    await page2.waitForTimeout(350);
    ok("点开始写作关闭新手指引", await page2.locator("#guideModal").isHidden());
    const st3 = await waitSettings(server.base, (s) => s.onboarded === true && s.guideDone === true);
    ok("跳过后也记下 onboarded 与 guideDone true",
      st3.onboarded === true && st3.guideDone === true, JSON.stringify(st3));
    await ctx2.close();
    await new Promise((r) => setTimeout(r, 400));

    console.log("中途退出后恢复新手指引");
    await fetch(server.base + "/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ settings: { onboarded: true, workshopName: "物语工坊", guideDone: false } }),
    });
    const ctx3 = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const page3 = await ctx3.newPage();
    page3.on("pageerror", (e) => jsErrors.push(String(e)));
    await page3.goto(server.base + "/index.html", { waitUntil: "load" });
    await page3.waitForSelector("#guideModal", { state: "visible", timeout: 5000 }).catch(() => {});
    ok("未看完指引的老用户下次打开继续显示新手指引", await page3.locator("#guideModal").isVisible());
    await page3.keyboard.press("Escape");
    await page3.waitForTimeout(320);
    ok("Esc 可关闭新手指引", await page3.locator("#guideModal").isHidden());
    const st4 = await waitSettings(server.base, (s) => s.guideDone === true);
    ok("Esc 关闭后 guideDone 落盘 true", st4.guideDone === true, JSON.stringify(st4.guideDone));
    await ctx3.close();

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
