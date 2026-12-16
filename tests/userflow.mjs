/* ============================================================================
   userflow.mjs —— 全流程用户动作模拟 + 视觉审计截图（Playwright + Edge）
   - 模拟：日常写作/自动保存、文件菜单、帮助/新手指引、设置页各分类与搜索、
     书库导入→阅读器→翻页/目录/排版、连载项目创建/绑定设定/保存/仪表统计/导出菜单、
     设定星图右键新建/双击新建/Shift 拖线/关系弹窗、全局搜索、Ctrl+点击角色卡
   - 截图输出到 UI_AUDIT_DIR（默认 D:/ai-misc/.tmp/ui-audit）
   ============================================================================ */
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { startTestServer } from "./helpers.mjs";

const OUT = process.env.UI_AUDIT_DIR || path.join(os.tmpdir(), "ws-ui-audit");
let passed = 0; const fails = []; const jsErrors = [];
function ok(name, cond, extra) {
  if (cond) { passed++; console.log("  ✓ " + name); }
  else { fails.push(name + (extra ? " — " + extra : "")); console.log("  ✗ " + name + (extra ? " — " + extra : "")); }
}
async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name + ".png") });
}
async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if (await fn()) return true; } catch { /* 重试 */ } await pageWait(120); }
  return false;
}
function pageWait(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function planetCenter(loc) { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }

async function main() {
  await mkdir(OUT, { recursive: true });
  const server = await startTestServer({
    prefix: "ws-flow-",
    mainText: "第一章 起\r\n洛琪希 站在门口。\r\n第二章 承\r\n正文二\r\n",
    setup: async (ctx) => {
      const book = path.join(ctx.tmp, "书库测试书.txt");
      await writeFile(book,
        "第一章 开端\r\n这是书库第一段正文，用来检查阅读器的排版和翻页。\r\n".repeat(1) +
        "第二章 发展\r\n" + "翻页测试正文内容。".repeat(60) + "\r\n" +
        "第三章 结尾\r\n这是第三章的正文。\r\n", "utf8");
      ctx.bookPath = book;
    },
  });
  console.log("服务就绪：" + server.base);
  const browser = await chromium.launch({ channel: "msedge", headless: !process.env.HEADED });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => jsErrors.push(String(e)));
    await page.goto(server.base + "/index.html", { waitUntil: "load" });
    await page.waitForFunction(() => { const v = document.querySelector("#bootVeil"); return !v || v.hidden; }, null, { timeout: 8000 });
    await page.waitForTimeout(700);

    console.log("1. 日常写作 / 自动保存 / 文件菜单");
    await shot(page, "01-daily-initial");
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText("\n自动保存视觉检查");
    await page.waitForTimeout(2200);
    const stSave = (await page.locator("#stSave").textContent()) || "";
    ok("日常输入后自动保存生效", stSave.includes("已保存") || stSave.includes("自动保存"), stSave);
    await shot(page, "02-daily-after-edit");
    await page.locator(".js-save").first().click();
    await page.waitForTimeout(400);
    await page.locator(".js-filemenu").first().click();
    await page.waitForTimeout(300);
    ok("文件菜单可弹出", await page.locator("#menu").isVisible());
    await page.waitForTimeout(260);
    await shot(page, "03-file-menu");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    console.log("2. 帮助 / 新手指引");
    await page.locator("#btnHelp").click();
    await page.waitForTimeout(250);
    ok("帮助弹窗打开", await page.locator("#helpModal").isVisible());
    await page.locator("#helpGuide").click();
    await page.waitForTimeout(350);
    ok("新手指引从帮助打开", await page.locator("#guideModal").isVisible());
    await shot(page, "04-guide");
    await page.locator("#guideClose").click();
    await page.waitForTimeout(350);

    console.log("3. 设置页各分类与搜索");
    await page.locator("#btnTheme").click();
    await page.waitForTimeout(450);
    const secs = ["look", "read", "write", "data", "keys", "about"];
    for (const sec of secs) {
      await page.locator('#setNav .set-nav-item[data-sec="' + sec + '"]').click();
      await page.waitForTimeout(200);
    }
    ok("设置页 6 个分类都可切换", await page.locator('#view-settings .set-sec[data-sec="about"]').isVisible());
    await page.locator('#setNav .set-nav-item[data-sec="look"]').click();
    await page.waitForTimeout(200);
    await page.locator("#setSearch").fill("配色");
    await page.waitForTimeout(350);
    ok("设置搜索过滤生效", await page.locator('#view-settings .set-sec[data-sec="look"]').isVisible());
    await shot(page, "05-settings-look");
    await page.locator("#setSearch").fill("");
    await page.waitForTimeout(250);
    await page.locator('#setNav .set-nav-item[data-sec="write"]').click();
    await page.waitForTimeout(250);
    await shot(page, "06-settings-write");
    await page.locator("#settingsClose").click();
    await page.waitForTimeout(350);

    console.log("4. 书库导入 → 阅读器 → 翻页 / 目录 / 排版");
    await page.locator('.modeitem[data-mode="read"]').click();
    await page.waitForTimeout(500);
    await page.locator("#btnImport").click();
    await page.waitForSelector("#importModal", { state: "visible", timeout: 3000 });
    await page.locator("#importPath").fill(server.bookPath);
    await page.locator("#importByPath").click();
    await waitFor(() => page.locator("#thumbgrid .bookcard").count().then((n) => n >= 1), 8000);
    await page.waitForTimeout(400);
    ok("书库导入 txt 成功", (await page.locator("#thumbgrid .bookcard").count()) >= 1);
    await shot(page, "07-library");
    await page.locator("#thumbgrid .bookcard").first().click();
    await page.waitForSelector("#readerView", { state: "visible", timeout: 5000 });
    await page.waitForTimeout(700);
    ok("阅读器打开并显示正文", ((await page.locator("#rtext").textContent()) || "").length > 20);
    const firstP = ((await page.locator("#rtext p").first().textContent()) || "").trim();
    ok("阅读器正文不重复显示章名", firstP !== "第一章 开端", firstP);
    await shot(page, "08-reader");
    await page.locator("#btnNext").click();
    await page.waitForTimeout(500);
    await page.locator("#btnReadMode").click();
    await page.waitForTimeout(450);
    ok("阅读器可切换翻页模式", await page.evaluate(() => document.body.classList.contains("read-paged")));
    await page.locator("#btnReadMode").click();
    await page.waitForTimeout(300);
    await page.locator("#btnToggleSide").click();
    await page.waitForTimeout(450);
    ok("阅读器目录抽屉打开", await page.locator("#readerDrawer").isVisible());
    await shot(page, "09-reader-toc");
    await page.locator("#drawerClose").click();
    await page.waitForTimeout(400);
    await page.locator("#btnReadTypo").click();
    await page.waitForTimeout(350);
    ok("阅读器排版浮层打开", await page.locator("#readTypoPop").isVisible());
    await shot(page, "10-reader-typography");
    await page.locator("#btnReadTypo").click();
    await page.waitForTimeout(250);
    await page.locator("#btnBack").click();
    await page.waitForTimeout(500);

    console.log("5. 设定星图：右键新建 / 双击新建 / Shift 拖线");
    await page.locator('.modeitem[data-mode="lore"]').click();
    await page.waitForTimeout(600);
    const cbox = await page.locator("#loreGraphCanvas").boundingBox();
    const p1 = { x: cbox.x + cbox.width * 0.22, y: cbox.y + cbox.height * 0.34 };
    const blank = async (fx, fy) => { const b = await page.locator("#loreGraphCanvas").boundingBox(); return { x: b.x + b.width * fx, y: b.y + b.height * fy }; };
    await page.mouse.click(p1.x, p1.y, { button: "right" });
    await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
    await page.locator("#menu button", { hasText: "新建角色" }).first().click();
    await page.waitForTimeout(450);
    await page.locator("#lfName").fill("洛琪希");
    await page.waitForTimeout(350);
    const p2 = await blank(0.70, 0.34);
    await page.mouse.dblclick(p2.x, p2.y);
    await page.waitForTimeout(600);
    await page.locator("#lfName").fill("鲁迪乌斯");
    await page.waitForTimeout(400);
    ok("星图新建两位角色", (await page.locator("#loreGraphNodes .lg-node").count()) === 2);
    const nL = page.locator("#loreGraphNodes .lg-node", { hasText: "洛琪希" }).first();
    const nR = page.locator("#loreGraphNodes .lg-node", { hasText: "鲁迪乌斯" }).first();
    const lc = await planetCenter(nL.locator(".lg-planet"));
    const rc = await planetCenter(nR.locator(".lg-planet"));
    await page.keyboard.down("Shift");
    await page.mouse.move(lc.x, lc.y);
    await page.mouse.down();
    await page.mouse.move(rc.x, rc.y, { steps: 10 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    await page.waitForSelector("#lgRelModal", { state: "visible", timeout: 3000 });
    ok("拖线弹出关系弹窗", await page.locator("#lgRelModal").isVisible());
    ok("新建关系弹窗不显示「删除连线」", await page.locator("#lgRelDel").isHidden());
    await page.waitForTimeout(420);
    await shot(page, "11-lore-relation-modal");
    await page.locator('#lgRelTypes .lg-rel-type[data-rtype="rival"]').click();
    await page.locator("#lgRelLabel").fill("宿敌");
    await page.locator("#lgRelOk").click();
    await page.waitForTimeout(700);
    ok("关系连线生成", (await page.locator("#loreGraphSvg .lg-edge").count()) >= 1);
    await page.waitForTimeout(300);
    await shot(page, "12-lore-graph");
    const rc2 = await planetCenter(nR.locator(".lg-planet"));
    await page.mouse.click(rc2.x, rc2.y, { button: "right" });
    await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
    ok("星图角色右键菜单打开", ((await page.locator("#menu").textContent()) || "").includes("编辑角色"));
    await page.waitForTimeout(260);
    await shot(page, "13-lore-node-menu");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    console.log("6. 连载：新建绑定设定 / 写作 / 仪表统计 / 导出菜单");
    await page.locator('.modeitem[data-mode="serial"]').click();
    await page.waitForTimeout(500);
    await page.locator("#btnNewProject").click();
    await page.waitForSelector("#projectDialog", { state: "visible", timeout: 3000 });
    await waitFor(() => page.locator("#pdLore option").count().then((n) => n >= 2), 3000);
    await page.locator("#pdName").fill("视觉检查连载");
    const loreOpt = await page.locator("#pdLore option").nth(1).getAttribute("value");
    await page.locator("#pdLore").selectOption(loreOpt);
    await shot(page, "14-project-dialog");
    await page.locator("#pdOk").click();
    await page.waitForSelector("#serialEditor", { state: "visible", timeout: 8000 });
    await page.waitForTimeout(700);
    await page.locator("#btnSerialGauge").click();
    await page.waitForTimeout(450);
    ok("连载仪表盘可展开", await page.locator("#serialEditor .gauge").isVisible());
    const cname = ((await page.locator("#serialList .cname").first().textContent()) || "").trim();
    ok("连载章节列表不重复显示序号", cname === "第一章", cname);
    await page.locator("#serialEditorBody .cm-content").click();
    await page.keyboard.insertText("视觉检查章节正文 洛琪希");
    await page.keyboard.press("Control+s");
    await page.waitForTimeout(1000);
    ok("连载仪表柱状图有 7 列日期/字数",
      (await page.locator("#sparkBars .spark-col").count()) === 7 &&
      /^\d{2}\/\d{2}$/.test(((await page.locator("#sparkBars .spark-date").last().textContent()) || "").trim()));
    const gaugeChapter = ((await page.locator("#gaugeChapter").textContent()) || "").trim();
    ok("连载保存后仪表「本章」字数刷新", !gaugeChapter.startsWith("0 /"), gaugeChapter);
    const wbMeta = ((await page.locator("#wbMeta").textContent()) || "").trim();
    ok("连载保存后项目字数/已写章数刷新", wbMeta.includes("1/1") && !wbMeta.includes("· 0 字"), wbMeta);
    await shot(page, "15-serial");
    await page.locator("#serialEditor .gauge").screenshot({ path: path.join(OUT, "15b-serial-gauge.png") });
    await page.locator("#btnExportChapter").click();
    await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
    ok("连载导出菜单打开", await page.locator("#menu").isVisible());
    await page.waitForTimeout(260);
    await shot(page, "16-serial-export-menu");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    console.log("7. 全局搜索 / Ctrl+点击角色卡");
    await page.keyboard.press("Control+Shift+F");
    await page.waitForSelector("#globalSearchModal", { state: "visible", timeout: 3000 });
    await page.locator("#gsInput").fill("洛琪希");
    await waitFor(() => page.locator("#gsResults .gs-hit").count().then((n) => n >= 1), 5000);
    ok("全局搜索结果出现", (await page.locator("#gsResults .gs-hit").count()) >= 1);
    await shot(page, "17-global-search");
    await page.locator("#gsClose").click();
    await page.waitForTimeout(250);
    await page.locator('.modeitem[data-mode="daily"]').click();
    await page.waitForTimeout(500);
    const line2 = page.locator("#dailyEditor .cm-line").nth(1);
    const lb = await line2.boundingBox();
    if (lb) {
      await page.keyboard.down("Control");
      await page.mouse.click(lb.x + 16, lb.y + lb.height / 2);
      await page.keyboard.up("Control");
      await page.waitForTimeout(350);
      ok("Ctrl+点击角色名弹出角色卡", await page.locator("#loreHoverCard").isVisible());
      if (await page.locator("#loreHoverCard").isVisible()) await shot(page, "18-hover-card");
      await page.keyboard.press("Escape");
    }

    ok("全程无 JS 异常", jsErrors.length === 0, jsErrors.join(" | "));
    await ctx.close();
  } finally {
    await browser.close().catch(() => {});
    await server.close();
  }
  console.log("\n通过 " + passed + " 项，失败 " + fails.length + " 项；截图目录：" + OUT);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
