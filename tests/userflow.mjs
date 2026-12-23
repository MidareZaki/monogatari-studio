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
import { startTestServer, waitUntil } from "./helpers.mjs";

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
    settings: { onboarded: true, workshopName: "物语工坊", penName: "", uiZoom: 120 },
    mainText: "第一章 起\r\n沈知微 站在门口。\r\n第二章 承\r\n正文二\r\n",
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
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 960 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => jsErrors.push(String(e)));
    await page.goto(server.base + "/index.html", { waitUntil: "load" });
    await page.waitForFunction(() => { const v = document.querySelector("#bootVeil"); return !v || v.hidden; }, null, { timeout: 8000 });
    await page.waitForTimeout(700);

    const zoomState = await page.evaluate(() => {
      const inp = document.querySelector("#setUiZoom");
      const lab = document.querySelector("#setUiZoomVal");
      return {
        value: inp ? inp.value : "",
        label: lab ? lab.textContent : "",
        zoom: parseFloat(document.body.style.zoom) || 1
      };
    });
    ok("旧版 120% 界面缩放迁移为新版 100% 基准",
      zoomState.value === "100" && zoomState.label === "100%" && Math.abs(zoomState.zoom - 1.2) < 0.001,
      JSON.stringify(zoomState));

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
    await waitUntil(async () => (await page.locator("#menu").isVisible()), Math.max(300, 3000));
    ok("文件菜单可弹出", await page.locator("#menu").isVisible());
    await page.waitForTimeout(260);
    await shot(page, "03-file-menu");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    console.log("2. 帮助 / 新手指引");
    await page.locator("#btnHelp").click();
    await waitUntil(async () => (await page.locator("#helpModal").isVisible()), Math.max(250, 3000));
    ok("帮助弹窗打开", await page.locator("#helpModal").isVisible());
    await page.locator("#helpGuide").click();
    await waitUntil(async () => (await page.locator("#guideModal").isVisible()), Math.max(350, 3000));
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
    await shot(page, "05-settings-look");
    await page.locator("#setSearch").fill("");
    await page.waitForTimeout(250);
    await page.locator('#setNav .set-nav-item[data-sec="write"]').click();
    await page.waitForTimeout(250);
    await shot(page, "06-settings-write");
    await page.locator('#setNav .set-nav-item[data-sec="data"]').click();
    await page.waitForTimeout(250);
    await page.locator("#btnBackupAll").click();
    const backupReady = await waitFor(() => page.locator("#backupInfo").textContent().then((t) => (t || "").includes("已备份")), 5000);
    const backupInfo = ((await page.locator("#backupInfo").textContent()) || "").trim();
    ok("设置页可一键整库备份", backupReady && backupInfo.includes(".zip"), backupInfo);
    await shot(page, "19-settings-backup");
    const bm = backupInfo.match(/：(.+\.zip)\s*$/);
    let restoredReload = false;
    if (bm) {
      await page.locator("#btnRestoreAll").click();
      await page.waitForSelector("#textPrompt", { state: "visible", timeout: 3000 });
      await page.locator("#tpInput").fill(bm[1]);
      await page.locator("#tpOk").click();
      await page.waitForSelector("#confirmPrompt", { state: "visible", timeout: 3000 });
      await page.locator("#cfOk").click();
      await page.waitForTimeout(1700);
      await page.waitForSelector("#shell", { timeout: 6000 });
      await waitUntil(async () => (await page.locator("#shell").isVisible()), Math.max(600, 3000));
      ok("从备份恢复后页面自动重载", await page.locator("#shell").isVisible());
      restoredReload = true;
    }
    if (!restoredReload) {
      await page.locator("#settingsClose").click();
      await page.waitForTimeout(350);
    }

    console.log("4. 书库导入 → 阅读器 → 翻页 / 目录 / 排版");
    await page.locator('.modeitem[data-mode="read"]').click();
    await page.waitForTimeout(500);
    await page.locator("#btnImport").click();
    await page.waitForSelector("#importModal", { state: "visible", timeout: 3000 });
    await page.locator("#importPath").fill(server.bookPath);
    await page.locator("#importByPath").click();
    await waitFor(() => page.locator("#thumbgrid .bookcard").count().then((n) => n >= 1), 8000);
    await waitUntil(async () => ((await page.locator("#thumbgrid .bookcard").count()) >= 1), Math.max(400, 3000));
    ok("书库导入 txt 成功", (await page.locator("#thumbgrid .bookcard").count()) >= 1);
    await shot(page, "07-library");
    await page.locator("#thumbgrid .bookcard").first().click();
    await page.waitForSelector("#readerView", { state: "visible", timeout: 5000 });
    await waitUntil(async () => (((await page.locator("#rtext").textContent()) || "").length > 20), Math.max(700, 3000));
    ok("阅读器打开并显示正文", ((await page.locator("#rtext").textContent()) || "").length > 20);
    const firstP = ((await page.locator("#rtext p").first().textContent()) || "").trim();
    ok("阅读器正文不重复显示章名", firstP !== "第一章 开端", firstP);
    await shot(page, "08-reader");
    await page.locator("#btnNext").click();
    await page.waitForTimeout(500);
    await page.locator("#btnReadMode").click();
    await waitUntil(async () => (await page.evaluate(() => document.body.classList.contains("read-paged"))), Math.max(450, 3000));
    ok("阅读器可切换翻页模式", await page.evaluate(() => document.body.classList.contains("read-paged")));
    await page.locator("#btnReadMode").click();
    await page.waitForTimeout(300);
    await page.locator("#btnToggleSide").click();
    await waitUntil(async () => (await page.locator("#readerDrawer").isVisible()), Math.max(450, 3000));
    ok("阅读器目录抽屉打开", await page.locator("#readerDrawer").isVisible());
    await shot(page, "09-reader-toc");
    await page.locator("#drawerClose").click();
    await page.waitForTimeout(400);
    await page.locator("#btnReadTypo").click();
    await waitUntil(async () => (await page.locator("#readTypoPop").isVisible()), Math.max(350, 3000));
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
    await page.locator("#lfName").fill("沈知微");
    await page.waitForTimeout(350);
    const p2 = await blank(0.70, 0.34);
    await page.mouse.dblclick(p2.x, p2.y);
    await page.waitForTimeout(600);
    await page.locator("#lfName").fill("顾清和");
    await waitUntil(async () => ((await page.locator("#loreGraphNodes .lg-node").count()) === 2), Math.max(400, 3000));
    ok("星图新建两位角色", (await page.locator("#loreGraphNodes .lg-node").count()) === 2);
    const nL = page.locator("#loreGraphNodes .lg-node", { hasText: "沈知微" }).first();
    const nR = page.locator("#loreGraphNodes .lg-node", { hasText: "顾清和" }).first();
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
    await page.waitForTimeout(420);
    await shot(page, "11-lore-relation-modal");
    await page.locator('#lgRelTypes .lg-rel-type[data-rtype="rival"]').click();
    await page.locator("#lgRelLabel").fill("宿敌");
    await page.locator("#lgRelOk").click();
    await waitUntil(async () => ((await page.locator("#loreGraphSvg .lg-edge").count()) >= 1), Math.max(700, 3000));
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

    console.log("5b. 设定回收站 / 里程碑快照");
    const binCount0 = await page.locator("#loreGraphNodes .lg-node").count();
    const rc3 = await planetCenter(nR.locator(".lg-planet"));
    await page.mouse.click(rc3.x, rc3.y);
    await page.waitForTimeout(350);
    await page.locator("#btnLoreDel").click();
    await page.waitForSelector("#confirmPrompt", { state: "visible", timeout: 3000 });
    await page.locator("#cfOk").click();
    await waitUntil(async () => ((await page.locator("#loreGraphNodes .lg-node").count()) === binCount0 - 1), Math.max(550, 3000));
    ok("删除角色先移到回收站", (await page.locator("#loreGraphNodes .lg-node").count()) === binCount0 - 1);
    await page.locator("#btnLoreTrash").click();
    await page.waitForSelector("#loreTrashModal", { state: "visible", timeout: 3000 });
    ok("回收站列出已删角色", (await page.locator("#loreTrashList .lore-bin-item").count()) >= 1);
    await shot(page, "19-lore-trash");
    await page.locator('#loreTrashList [data-bin-act="restore"]').first().click();
    await page.waitForTimeout(450);
    await page.locator("#loreTrashClose").click();
    await waitUntil(async () => ((await page.locator("#loreGraphNodes .lg-node").count()) === binCount0), Math.max(300, 3000));
    ok("回收站恢复角色回到星图", (await page.locator("#loreGraphNodes .lg-node").count()) === binCount0);
    await page.locator("#btnLoreSnap").click();
    await page.waitForSelector("#loreSnapModal", { state: "visible", timeout: 3000 });
    await page.locator("#loreSnapName").fill("视觉检查快照");
    await page.locator("#loreSnapSave").click();
    await page.waitForTimeout(550);
    const snapText = ((await page.locator("#loreSnapList").textContent()) || "");
    ok("里程碑快照保存成功", snapText.includes("视觉检查快照"));
    await shot(page, "20-lore-snapshots");
    await page.locator("#loreSnapClose").click();
    await page.waitForTimeout(300);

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
    await waitUntil(async () => (await page.locator("#assistProg .gauge").isVisible()), Math.max(450, 3000));
    ok("连载仪表盘可展开", await page.locator("#assistProg .gauge").isVisible());
    ok("进入连载写作界面时发布球收起（只在项目库显示）",
      await page.locator("#serialPubBall").isHidden());
    const cname = ((await page.locator("#serialList .cname").first().textContent()) || "").trim();
    ok("连载章节列表不重复显示序号", cname === "第一章", cname);
    await page.locator("#serialEditorBody .cm-content").click();
    await page.keyboard.insertText("视觉检查章节正文 沈知微");
    await page.keyboard.press("Control+s");
    await waitUntil(async () => ((await page.locator("#sparkBars .spark-col").count()) === 7 &&
      /^\d{2}\/\d{2}$/.test(((await page.locator("#sparkBars .spark-date").last().textContent()) || "").trim())), Math.max(1000, 3000));
    await waitUntil(async () => {
      const g = ((await page.locator("#gaugeChapter").textContent()) || "").trim();
      const w = ((await page.locator("#wbMeta").textContent()) || "").trim();
      return !g.startsWith("0 /") && w.includes("1/1") && !w.includes("· 0 字");
    }, 5000);
    ok("连载仪表柱状图有 7 列日期/字数",
      (await page.locator("#sparkBars .spark-col").count()) === 7 &&
      /^\d{2}\/\d{2}$/.test(((await page.locator("#sparkBars .spark-date").last().textContent()) || "").trim()));
    const gaugeChapter = ((await page.locator("#gaugeChapter").textContent()) || "").trim();
    ok("连载保存后仪表「本章」字数刷新", !gaugeChapter.startsWith("0 /"), gaugeChapter);
    const wbMeta = ((await page.locator("#wbMeta").textContent()) || "").trim();
    ok("连载保存后项目字数/已写章数刷新", wbMeta.includes("1/1") && !wbMeta.includes("· 0 字"), wbMeta);
    await shot(page, "15-serial");
    await page.locator("#assistProg .gauge").screenshot({ path: path.join(OUT, "15b-serial-gauge.png") });
    await page.locator("#btnExportChapter").click();
    await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
    ok("连载导出菜单打开", await page.locator("#menu").isVisible());
    const exportMenuText = ((await page.locator("#menu").textContent()) || "");
    ok("导出菜单包含 Markdown 选项", exportMenuText.includes("导出整本（Markdown）") && exportMenuText.includes("导出当前章（Markdown）"), exportMenuText.slice(0, 160));
    ok("导出菜单包含 DOCX 选项", exportMenuText.includes("导出整本（DOCX）") && exportMenuText.includes("导出当前章（DOCX）"), exportMenuText.slice(0, 220));
    await page.waitForTimeout(260);
    await shot(page, "16-serial-export-menu");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    console.log("6b. 批量导入 TXT 拆章");
    await page.locator("#btnSerialBack").click();
    await waitUntil(async () => (await page.locator("#serialLibrary").isVisible()), Math.max(600, 3000));
    ok("返回连载项目库", await page.locator("#serialLibrary").isVisible());
    await waitUntil(async () => (((await page.locator("#serialGrid").textContent()) || "").includes("1/1")), Math.max(500, 3000));
    ok("返回项目库后项目卡进度/字数已刷新",
      ((await page.locator("#serialGrid").textContent()) || "").includes("1/1"),
      ((await page.locator("#serialGrid").textContent()) || "").slice(0, 140));
    const importTxt = path.join(server.tmp, "导入拆章测试.txt");
    await writeFile(importTxt, "第一章 导入甲\r\n导入正文甲\r\n第二章 导入乙\r\n导入正文乙\r\n", "utf8");
    const beforeBooks = await page.locator("#serialGrid .bookcard").count();
    await page.locator("#btnImportProject").click();
    await page.waitForSelector("#textPrompt", { state: "visible", timeout: 3000 });
    await page.locator("#tpInput").fill(importTxt);
    await page.locator("#tpOk").click();
    const imported = await waitFor(() => page.locator("#serialGrid .bookcard").count().then((n) => n > beforeBooks), 8000);
    const afterBooks = await page.locator("#serialGrid .bookcard").count();
    ok("导入 TXT 拆章生成项目", imported && afterBooks === beforeBooks + 1, beforeBooks + " -> " + afterBooks);
    await waitFor(() => page.locator("#serialGrid").textContent().then((t) => (t || "").includes("导入拆章测试")), 4000);
    ok("批量导入项目出现在项目库", ((await page.locator("#serialGrid").textContent()) || "").includes("导入拆章测试"));
    await shot(page, "21-serial-import");

    console.log("6c. 连载发布页快捷跳转圆球");
    await page.evaluate(() => {
      window.__openedUrls = [];
      window.__origOpen = window.open;
      window.open = function (u) { window.__openedUrls.push(String(u)); return null; };
    });
    const ball = page.locator("#serialPubBall");
    const pubBtn = page.locator("#btnPubPage");
    ok("回到连载项目库后工具栏出现「发布页」按钮", await pubBtn.isVisible());
    ok("发布页悬浮球默认收起（旧偏好保留在设置里）", await ball.isHidden());
    await shot(page, "22-publish-ball");

    await pubBtn.click({ button: "right" });
    await page.waitForSelector("#pubLinkModal", { state: "visible", timeout: 3000 });
    ok("右键「发布页」打开设置", await page.locator("#pubLinkModal").isVisible());
    await page.locator("#pubSiteAdd").click();
    await page.locator("#pubSiteName").fill("站点甲");
    await page.locator("#pubSiteUrl").fill("example.com/novel");
    await page.locator("#pubSiteAdd").click();
    await page.locator("#pubSiteName").fill("站点乙");
    await page.locator("#pubSiteUrl").fill("https://example.org/b");
    ok("发布页下拉可配置多个网站", (await page.locator("#pubSiteSelect option").count()) === 2);
    await shot(page, "23-publish-modal");
    await page.locator("#pubSiteSave").click();
    await waitUntil(async () => (await page.locator("#pubLinkModal").isHidden()), Math.max(350, 3000));
    ok("保存后弹层关闭", await page.locator("#pubLinkModal").isHidden());
    ok("发布页提示显示当前站点", ((await pubBtn.getAttribute("title")) || "").includes("站点乙"), await pubBtn.getAttribute("title"));
    await pubBtn.click();
    await page.waitForTimeout(300);
    let opened = await page.evaluate(() => window.__openedUrls || []);
    ok("左键「发布页」直接跳转当前站点", opened.length === 1 && opened[0] === "https://example.org/b", JSON.stringify(opened));

    await pubBtn.click({ button: "right" });
    await page.waitForSelector("#pubLinkModal", { state: "visible", timeout: 3000 });
    await page.locator("#pubSiteSelect").selectOption({ label: "站点甲" });
    await page.locator("#pubSiteSave").click();
    await page.waitForTimeout(350);
    await pubBtn.click();
    await page.waitForTimeout(300);
    opened = await page.evaluate(() => window.__openedUrls || []);
    ok("下拉切换站点后左键打开新站点", opened.length === 2 && opened[1] === "https://example.com/novel", JSON.stringify(opened));

    await pubBtn.click({ button: "right" });
    await page.waitForSelector("#pubLinkModal", { state: "visible", timeout: 3000 });
    await page.locator("#pubSiteUrl").fill("javascript:alert(1)");
    await page.locator("#pubSiteSave").click();
    await waitUntil(async () => (await page.locator("#pubLinkModal").isVisible() &&
      ((await page.locator("#pubSiteHint").getAttribute("class")) || "").includes("err")), Math.max(250, 3000));
    ok("非法链接被拦截并留在设置弹层", await page.locator("#pubLinkModal").isVisible() &&
      ((await page.locator("#pubSiteHint").getAttribute("class")) || "").includes("err"));
    await page.locator("#pubSiteCancel").click();
    await waitUntil(async () => (((await pubBtn.getAttribute("title")) || "").includes("站点甲")), Math.max(250, 3000));
    ok("取消不会污染已保存配置", ((await pubBtn.getAttribute("title")) || "").includes("站点甲"));

    const savedPub = await waitFor(async () => {
      const r = await page.evaluate(() => window.WSAPI.settings());
      const st = (r && r.settings) || {};
      return Array.isArray(st.publishSites) && st.publishSites.length === 2 && st.publishActiveId;
    }, 4000);
    ok("发布页配置写入设置持久化", savedPub);

    const ballColors = await page.evaluate(() => {
      const b = document.getElementById("serialPubBall");
      const oldTheme = document.body.dataset.theme || "";
      const oldCls = document.body.className;
      function lum() {
        const m = getComputedStyle(b).backgroundColor.match(/[0-9.]+/g) || [0, 0, 0];
        return (0.2126 * Number(m[0]) + 0.7152 * Number(m[1]) + 0.0722 * Number(m[2])) / 255;
      }
      document.body.classList.add("dark");
      document.body.dataset.theme = "night";
      const darkLum = lum();
      document.body.classList.remove("dark");
      document.body.dataset.theme = "paper";
      const lightLum = lum();
      document.body.className = oldCls;
      if (oldTheme) document.body.dataset.theme = oldTheme; else delete document.body.dataset.theme;
      return { darkLum, lightLum };
    });
    ok("发布球配色：暗色主题亮球、亮色主题深球", ballColors.darkLum > 0.55 && ballColors.lightLum < 0.45, JSON.stringify(ballColors));

    /* 旧悬浮偏好：设置里打开 → 右下角圆球回来；再关掉又收起 */
    await page.locator("#btnTheme").click();
    await page.waitForTimeout(350);
    await page.locator('#setNav .set-nav-item[data-sec="write"]').click();
    await page.locator("#setPubBallFloat").check();
    await page.waitForTimeout(200);
    ok("设置里打开「发布页悬浮球」写入偏好",
      await page.evaluate(() => document.body.classList.contains("pub-ball-float")));
    await page.keyboard.press("Escape");
    await waitUntil(async () => (await page.locator("#view-serial").isVisible()) && (await ball.isVisible()), 3000);
    ok("打开悬浮偏好后发布球回到项目库右下角", await ball.isVisible());
    const ballGeom = await ball.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const view = document.getElementById("view-serial").getBoundingClientRect();
      return {
        round: Math.abs(r.width - r.height) < 1 && (cs.borderTopLeftRadius.includes("%") || parseFloat(cs.borderTopLeftRadius) >= r.width / 2 - 1),
        rightBottom: r.right > view.right - 90 && r.bottom > view.bottom - 110 && r.right <= view.right + 1 && r.bottom <= view.bottom + 1
      };
    });
    ok("发布球是圆形并位于连载页右下角", ballGeom.round && ballGeom.rightBottom, JSON.stringify(ballGeom));
    await ball.click();
    await page.waitForTimeout(300);
    opened = await page.evaluate(() => window.__openedUrls || []);
    ok("悬浮球左键也能直接跳转当前站点", opened.length === 3 && opened[2] === "https://example.com/novel", JSON.stringify(opened));
    await shot(page, "22b-publish-ball-float");

    await page.locator("#btnTheme").click();
    await page.waitForTimeout(350);
    await page.locator('#setNav .set-nav-item[data-sec="write"]').click();
    await page.locator("#setPubBallFloat").uncheck();
    await page.waitForTimeout(150);
    await page.keyboard.press("Escape");
    await waitUntil(async () => (await ball.isHidden()), 3000);
    ok("关掉悬浮偏好后圆球收起", await ball.isHidden());

    console.log("7. 全局搜索 / Ctrl+点击角色卡");
    await page.keyboard.press("Control+Shift+F");
    await page.waitForSelector("#globalSearchModal", { state: "visible", timeout: 3000 });
    await page.locator("#gsInput").fill("沈知微");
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
      await waitUntil(async () => (await page.locator("#loreHoverCard").isVisible()), Math.max(350, 3000));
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
