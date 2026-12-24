#!/usr/bin/env node
/* ============================================================================
   scripts/smoke.mjs —— 关键路径冒烟回归（不依赖 npm：直接 `node scripts/smoke.mjs`）

   起一份隔离服务（临时目录，不碰真实 data/）+ msedge 无头运行，把以下走一遍：
     启动无报错 / 默认主题 / 四模式切换 / 日常编辑落盘与重载 / 阅读打开书 /
     连载打开项目、新建章节、切章前旧章先落盘 / 设置页与主题切换 / 回收站页
   退出码 0 = 全过；1 = 有失败（逐条列出）。
   ============================================================================ */
import { chromium } from "playwright";
import { startTestServer, waitUntil } from "../tests/helpers.mjs";

let pass = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass += 1; console.log("  ✓ " + name); }
  else {
    fails.push(name + (extra ? " — " + extra : ""));
    console.log("  ✗ " + name + (extra ? " — " + extra : ""));
  }
}

const server = await startTestServer({ prefix: "ws-smoke-", mainText: "序章\r\n第一章 起\r\n正文一\r\n" });
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
try {
  await page.goto(server.base + "/index.html", { waitUntil: "load" });
  await page.waitForSelector("#shell", { timeout: 10000 });
  await page.waitForFunction(() => {
    const v = document.querySelector("#bootVeil");
    return !v || v.hidden;
  }, null, { timeout: 8000 });

  /* 准备数据：一本书 + 一个连载项目；reload 让界面从后端重新拉 */
  await page.evaluate(async (main) => {
    await window.WSAPI.importTxt(main);
    await window.WSAPI.createProject("冒烟项目");
  }, server.mainDoc);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#shell", { timeout: 10000 });
  await page.waitForFunction(() => !!(window.__WS_DEBUG__ && window.__WS_DEBUG__.daily), null, { timeout: 6000 });

  ok("启动无 pageerror", errs.length === 0, errs.join(" | "));
  ok("默认主题为暖炭陶土 clay", await page.evaluate(() => document.body.dataset.theme === "clay"));

  /* 四模式切换 */
  for (const m of ["read", "serial", "lore", "daily"]) {
    await page.locator('.navitem[data-mode="' + m + '"]').click();
    await waitUntil(async () => (await page.evaluate(() => document.body.dataset.mode)) === m, 3000);
    ok("切到 " + m + " 模式", await page.evaluate(() => document.body.dataset.mode) === m);
  }

  /* 日常：打字 → Ctrl+S → 落盘 → 重载后还在 */
  await page.evaluate(() => {
    const v = window.__WS_DEBUG__.daily;
    v.focus();
    v.dispatch({ changes: { from: 0, insert: "SMOKE-EDIT " } });
  });
  await page.keyboard.press("Control+s");
  const saved = await waitUntil(async () => {
    const r = await page.evaluate(() => window.WSAPI.doc());
    return !!(r && r.text && r.text.includes("SMOKE-EDIT"));
  }, 5000);
  ok("日常编辑可落盘", saved);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#shell", { timeout: 10000 });
  await page.waitForFunction(() => !!(window.__WS_DEBUG__ && window.__WS_DEBUG__.daily), null, { timeout: 6000 });
  await waitUntil(async () =>
    (await page.evaluate(() => window.__WS_DEBUG__.daily.state.doc.toString())).includes("SMOKE-EDIT"), 4000);
  ok("重载后日常仍读到改动", (await page.evaluate(() => window.__WS_DEBUG__.daily.state.doc.toString())).includes("SMOKE-EDIT"));

  /* 阅读：导入的书能打开 */
  await page.locator('.navitem[data-mode="read"]').click();
  await waitUntil(async () => (await page.locator("#thumbgrid .bookcard").count()) >= 1, 4000);
  await page.locator("#thumbgrid .bookcard").first().click();
  const readOk = await waitUntil(async () => await page.locator("#readerView").isVisible(), 4000);
  ok("阅读：点击书卡打开阅读器", readOk);

  /* 连载：打开项目 → 新建第 2 章 → 第 1 章打字后立即切章 → 改动已落盘 */
  await page.locator('.navitem[data-mode="serial"]').click();
  await waitUntil(async () => (await page.locator("#serialGrid .bookcard").count()) >= 1, 4000);
  await page.locator("#serialGrid .bookcard").first().click();
  await waitUntil(async () => await page.locator("#serialEditor").isVisible(), 5000);
  ok("连载：项目能打开写作界面", (await page.locator("#serialList .citem").count()) >= 1);
  await page.locator("#btnNewChapter").click();
  await page.waitForTimeout(200);
  await page.locator('#menu [data-act="chapter"]').click();
  await waitUntil(async () => (await page.locator("#serialList .citem").count()) >= 2, 5000);
  ok("连载：新建章节出现在目录", (await page.locator("#serialList .citem").count()) >= 2);
  await page.locator("#serialList .citem").nth(0).click();
  await page.waitForTimeout(600);
  await page.evaluate(() => window.__WS_DEBUG__.serial.dispatch({ changes: { from: 0, insert: "SMOKE-FLUSH" } }));
  await page.locator("#serialList .citem").nth(1).click();
  await page.waitForTimeout(1200);
  const flush = await page.evaluate(async () => {
    const list = await window.WSAPI.projects();
    const p = (list.items || []).find((x) => x.title === "冒烟项目");
    const r = await window.WSAPI.project(p.dir, 0);
    return (r.text || "").includes("SMOKE-FLUSH");
  });
  ok("连载：切章前未保存的改动先落盘", flush);

  /* 设置页 + 主题切换 */
  await page.locator("#btnTheme").click();
  await waitUntil(async () => await page.locator("#view-settings").isVisible(), 3000);
  ok("设置页可打开", await page.locator("#view-settings").isVisible());
  await page.locator('#themeGrid .theme-chip[data-theme="prism"]').click();
  ok("主题能切到夜阑诸色", await waitUntil(async () => (await page.evaluate(() => document.body.dataset.theme)) === "prism", 2000));
  await page.locator('#themeGrid .theme-chip[data-theme="clay"]').click();
  ok("主题能切回暖炭陶土", await waitUntil(async () => (await page.evaluate(() => document.body.dataset.theme)) === "clay", 2000));
  await page.locator("#settingsClose").click();

  /* 回收站页 */
  await page.locator("#btnRecycle").click();
  await waitUntil(async () => await page.locator("#view-trash").isVisible(), 3000);
  ok("回收站页可打开", await page.locator("#view-trash").isVisible());
  await page.locator("#trashPageClose").click();

  ok("全程无 pageerror", errs.length === 0, errs.join(" | "));
} catch (e) {
  fails.push("脚本异常：" + (e && e.message ? e.message : String(e)));
  console.log("  ✗ 脚本异常：" + (e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : e));
} finally {
  await browser.close();
  await server.close();
}
console.log("\n冒烟结果：" + pass + " 过 / " + fails.length + " 败");
if (fails.length) {
  fails.forEach((f) => console.log("  - " + f));
  process.exit(1);
}
