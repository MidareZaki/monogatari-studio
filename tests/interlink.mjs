/* ============================================================================
   interlink.mjs —— 功能联动测试（Playwright + Edge）
   覆盖：连载新建时绑定设定作品 / 设定按钮与跳转 / 大纲关联章节并在连载显示 /
        角色出场反查 / 全局搜索 / 连载导出 EPUB 设定附录入口 / 连载计入每日字数开关
   ============================================================================ */
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, copyFile, cp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve(import.meta.dirname, "..");
const PYTHON = process.env.PYTHON || "python";
let passed = 0; const failures = [];
function ok(name, cond, extra) { if (cond) { passed++; console.log("  ✓ " + name); } else { failures.push(name + (extra ? " — " + extra : "")); console.log("  ✗ " + name + (extra ? " — " + extra : "")); } }

async function startServer() {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "ws-inter-"));
  for (const f of ["app.py", "store.py", "exporter.py", "epub.py"]) await copyFile(path.join(ROOT, f), path.join(tmp, f));
  await cp(path.join(ROOT, "web"), path.join(tmp, "web"), { recursive: true });
  const dirs = { data: path.join(tmp, "data"), music: path.join(tmp, "music"), projects: path.join(tmp, "projects"), exports: path.join(tmp, "exports") };
  for (const d of Object.values(dirs)) await mkdir(d, { recursive: true });
  await writeFile(path.join(dirs.data, "settings.json"), JSON.stringify({ onboarded: true, workshopName: "物语工坊", penName: "" }), "utf8");
  const mainDoc = path.join(tmp, "main.txt");
  await writeFile(mainDoc, "第一章 起\r\n洛琪希 站在门口。\r\n第二章 承\r\n正文二\r\n", "utf8");
  const env = { ...process.env, WS_MAIN_DOC: mainDoc, WS_PROJECTS: dirs.projects, WS_EXPORTS: dirs.exports, WS_MUSIC: dirs.music };
  const proc = spawn(PYTHON, ["app.py", "--serve-only"], { cwd: tmp, env, stdio: ["ignore", "pipe", "pipe"] });
  const base = await new Promise((resolve, reject) => {
    let buf = ""; const timer = setTimeout(() => reject(new Error("服务 30 秒内没起来")), 30000);
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (c) => { buf += c; const m = buf.match(/http:\/\/127\.0\.0\.1:\d+/); if (m) { clearTimeout(timer); resolve(m[0]); } });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("服务提前退出 " + code)); });
  });
  return { base, close: async () => { try { proc.kill(); } catch { /* 忽略 */ } await new Promise((r) => setTimeout(r, 300)); await rm(tmp, { recursive: true, force: true }).catch(() => {}); } };
}
async function waitFor(fn, ms = 5000) { const end = Date.now() + ms; while (Date.now() < end) { try { if (await fn()) return true; } catch (e) { /* 重试 */ } await new Promise((r) => setTimeout(r, 150)); } return false; }

async function main() {
  const server = await startServer();
  console.log("服务就绪：" + server.base);
  const browser = await chromium.launch({ channel: "msedge", headless: !process.env.HEADED });
  const jsErrors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => jsErrors.push(String(e)));
    await page.goto(server.base + "/index.html", { waitUntil: "load" });
    await page.waitForFunction(() => { const v = document.querySelector("#bootVeil"); return !v || v.hidden; }, null, { timeout: 8000 });
    await page.waitForTimeout(500);

    console.log("1. 角色卡 + 出场反查");
    await page.locator('.modeitem[data-mode="lore"]').click();
    await page.waitForTimeout(500);
    await page.locator("#btnLoreAdd").click();
    await page.waitForTimeout(300);
    await page.locator("#lfName").fill("洛琪希");
    await page.waitForTimeout(500);
    await page.locator("#btnLoreAppear").click();
    const hasAppear = await waitFor(() => page.locator("#lfAppearList .lf-appear-hit").count().then((n) => n >= 1), 5000);
    const appearText = (await page.locator("#lfAppearList").textContent()) || "";
    ok("角色卡「查找出场」能反查到日常主稿", hasAppear && appearText.includes("日常") && appearText.includes("洛琪希"), appearText.slice(0, 120));
    await page.locator("#lfAppearList .lf-appear-hit").first().click();
    await page.waitForTimeout(600);
    ok("点出场记录跳到日常对应文件", await page.locator("#view-daily").isVisible() && ((await page.locator("#dailyEditor .cm-content").textContent()) || "").includes("洛琪希"));

    console.log("2. 连载项目新建时绑定设定作品 + 导出设定附录入口");
    await page.locator('.modeitem[data-mode="serial"]').click();
    await page.waitForTimeout(500);
    await page.locator("#btnNewProject").click();
    await page.waitForSelector("#projectDialog", { state: "visible", timeout: 3000 });
    await waitFor(() => page.locator("#pdLore option").count().then((n) => n >= 2), 3000);
    const loreOpt = await page.locator("#pdLore option").nth(1).getAttribute("value");
    await page.locator("#pdName").fill("联动测试");
    await page.locator("#pdLore").selectOption(loreOpt);
    await page.locator("#pdOk").click();
    await page.waitForSelector("#serialEditor", { state: "visible", timeout: 8000 });
    await waitFor(() => page.locator("#btnSerialLore").textContent().then((t) => (t || "").includes("设定：") && !(t || "").includes("未绑定")), 4000);
    const loreBtn = (await page.locator("#btnSerialLore").textContent()) || "";
    ok("新建项目选了所属设定作品并显示在项目栏", !loreBtn.includes("未绑定") && loreBtn.includes("设定："), loreBtn);
    await page.locator("#serialEditorBody .cm-content").click();
    await page.keyboard.insertText("连载统计验证正文");
    await page.keyboard.press("Control+s");
    await page.waitForTimeout(900);
    const sparkInfo = await page.evaluate(() => ({
      cols: document.querySelectorAll("#sparkBars .spark-col").length,
      dates: Array.from(document.querySelectorAll("#sparkBars .spark-date")).map(function (x) { return x.textContent; }),
      vals: Array.from(document.querySelectorAll("#sparkBars .spark-val")).map(function (x) { return x.textContent; }),
      today: ((document.querySelector("#sparkBars .spark-col.today .spark-val") || {}).textContent || ""),
      streak: ((document.querySelector("#streakText") || {}).textContent || "")
    }));
    ok("仪表柱状图 7 天都有日期和字数",
      sparkInfo.cols === 7 && sparkInfo.vals.length === 7 &&
      sparkInfo.dates.every(function (d) { return /^\d{2}\/\d{2}$/.test(d); }), JSON.stringify(sparkInfo));
    ok("今日字数非 0（连载保存计入统计）",
      sparkInfo.today !== "0" && sparkInfo.today.length > 0 && sparkInfo.streak.length > 0, JSON.stringify(sparkInfo));
    await page.locator("#btnExportChapter").click();
    await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
    ok("连载导出菜单包含「EPUB + 设定附录」", ((await page.locator("#menu").textContent()) || "").includes("设定附录"));
    await page.keyboard.press("Escape");

    console.log("3. 大纲节点关联连载章节 + 章节顶部显示");
    await page.locator('.modeitem[data-mode="lore"]').click();
    await page.waitForTimeout(400);
    await page.locator('#loreTabs [data-ltab="outlines"]').click();
    await page.waitForTimeout(300);
    await page.locator("#btnLoreAdd").click();
    await page.waitForTimeout(500);
    await page.locator("#lfTitle").fill("第一章伏笔");
    await waitFor(() => page.locator("#lfLinkProject option").count().then((n) => n >= 2), 4000);
    const projVal = await page.locator("#lfLinkProject option").nth(1).getAttribute("value");
    await page.locator("#lfLinkProject").selectOption(projVal);
    await waitFor(() => page.locator("#lfLinkChapter option").count().then((n) => n >= 2), 4000);
    const chapVal = await page.locator("#lfLinkChapter option").nth(1).getAttribute("value");
    await page.locator("#lfLinkChapter").selectOption(chapVal);
    await page.waitForTimeout(500);
    await page.locator('.modeitem[data-mode="serial"]').click();
    await page.waitForTimeout(500);
    if (await page.locator("#serialLibrary").isVisible()) {
      await page.locator("#serialGrid .bookcard", { hasText: "联动测试" }).first().click();
      await page.waitForSelector("#serialEditor", { state: "visible", timeout: 5000 });
      await page.waitForTimeout(500);
    }
    const hasLink = await waitFor(() => page.locator("#serialLoreLinks").isVisible(), 4000);
    ok("连载章节顶部显示关联大纲节点", hasLink && ((await page.locator("#serialLoreLinks").textContent()) || "").includes("第一章伏笔"));
    await page.locator("#serialLoreLinks .sll-chip").first().click();
    await page.waitForTimeout(600);
    ok("点关联大纲跳回设定并打开对应节点",
      (await page.locator("#view-lore").isVisible()) && ((await page.locator("#loreEditorForm").textContent()) || "").includes("第一章"));

    console.log("4. 全局搜索");
    await page.keyboard.press("Control+Shift+F");
    await page.waitForSelector("#globalSearchModal", { state: "visible", timeout: 3000 });
    await page.locator("#gsInput").fill("洛琪希");
    await waitFor(() => page.locator("#gsResults .gs-hit").count().then((n) => n >= 1), 5000);
    const gsText = (await page.locator("#gsResults").textContent()) || "";
    ok("全局搜索同时命中设定与日常", gsText.includes("洛琪希") && gsText.includes("设定") && gsText.includes("日常"), gsText.slice(0, 160));
    await page.locator("#gsClose").click();

    console.log("5. 连载计入每日字数开关");
    await page.locator("#btnTheme").click();
    await page.waitForTimeout(400);
    await page.locator('#setNav .set-nav-item[data-sec="write"]').click();
    await page.waitForTimeout(250);
    ok("设置页有「连载计入每日字数」开关", await page.locator("#setStatsSerial").isChecked());
    await page.locator("#setStatsSerial").uncheck();
    await page.waitForTimeout(1300);
    const st = await fetch(server.base + "/api/settings").then((r) => r.json());
    ok("关闭后写入 settings.json", st.settings && st.settings.statsIncludeSerial === false, JSON.stringify(st.settings && st.settings.statsIncludeSerial));
    await page.locator("#setStatsSerial").check();
    await page.waitForTimeout(1300);

    ok("全程无 JS 异常", jsErrors.length === 0, jsErrors.join(" | "));
    await ctx.close();
  } finally {
    await browser.close().catch(() => {});
    await server.close();
  }
  console.log("\n通过 " + passed + " 项，失败 " + failures.length + " 项");
  if (failures.length) { for (const f of failures) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
