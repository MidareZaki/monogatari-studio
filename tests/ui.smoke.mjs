/* ============================================================================
   ui.smoke.mjs —— 前端交互冒烟测试（Playwright + 系统 Edge）

   做三件事：
   1. 把 app.py + web/ 复制到临时目录，用 WS_* 环境变量起一个隔离服务
      （碰不到真实书库、设置和主稿）
   2. 用 Playwright 驱动真实的 Edge（channel: msedge，不下载 Chromium）
   3. 走一遍三大模式的关键路径，任何一步不对就以非 0 退出

   用法：
     node tests/ui.smoke.mjs            # 无头
     HEADED=1 node tests/ui.smoke.mjs   # 有头，方便看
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

/* ---------------- 隔离服务 ---------------- */

async function startServer() {
  return startTestServer({
    prefix: "ws-ui-",
    mainText: "序章\r\n第一章 起\r\n正文一\r\n第二章 承\r\n正文二\r\n",
    setup: async (ctx) => {
      const longDoc = path.join(ctx.tmp, "long.txt");
      const longLines = [];
      for (let c = 1; c <= 10; c++) {
        longLines.push("第" + c + "章 测试");
        for (let i = 1; i <= 80; i++) {
          longLines.push("段落" + i + " " + "翻页与页码记忆测试内容。".repeat(3));
        }
      }
      await writeFile(longDoc, longLines.join("\r\n"), "utf8");
      ctx.longDoc = longDoc;
    },
  });
}

/* ---------------- 主体 ---------------- */

async function main() {
  console.log("启动隔离服务…");
  const server = await startServer();
  console.log(`服务就绪：${server.base}\n`);

  const browser = await chromium.launch({
    channel: "msedge",
    headless: !process.env.HEADED,
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  /* 输入框里的复制/粘贴测试需要剪贴板权限 */
  try {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  } catch (e) { /* 环境不支持就跳过，相关断言会失败并提示 */ }

  const jsErrors = [];
  page.on("pageerror", (e) => jsErrors.push(String(e)));
  /* 4xx 单独收集：前端对「没有封面」「空音乐目录」这类是正常降级，不算失败 */
  const badResponses = [];
  page.on("response", (r) => {
    if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`);
  });

  try {
    /* ---- 1. 加载 ---- */
    console.log("日常模式");
    await page.goto(server.base + "/index.html", { waitUntil: "load" });
    await page.waitForSelector("#shell", { timeout: 10000 });
    await page.waitForFunction(() => {
      const v = document.querySelector("#bootVeil");
      return !v || v.hidden;
    }, null, { timeout: 6000 });
    ok("页面加载出壳层", await page.locator("#shell").count() === 1);
    ok("启动遮罩已淡出", await page.locator("#bootVeil").isHidden());
    ok("今日目标环形进度存在", await page.locator("#todayRing").count() === 1);
    ok("查找/历史/专注在日常工具栏左侧",
      (await page.locator(".bottomtools #btnFind").count()) === 1 &&
      (await page.locator(".bottomtools #btnHistory").count()) === 1 &&
      (await page.locator(".bottomtools #btnFocus").count()) === 1 &&
      (await page.locator("#titlebar #btnFind, #titlebar #btnHistory, #titlebar #btnFocus").count()) === 0 &&
      await page.evaluate(() => {
        const btns = document.querySelectorAll(".bottomtools button");
        return btns.length > 0 && btns[0].id === "btnFind";
      }));
    ok("侧栏页面组只剩四个模式",
      (await page.locator("#nav .modeitem").count()) === 4 &&
      (await page.locator("#nav #btnFind, #nav #btnHistory, #nav #btnFocus").count()) === 0);
    ok("侧栏模式顺序为 阅读 / 日常 / 连载 / 设定",
      (await page.evaluate(() =>
        Array.from(document.querySelectorAll("#nav .modeitem")).map((b) => b.dataset.mode).join(",")
      )) === "read,daily,serial,lore");
    await page.locator("#btnFind").click();
    await page.waitForTimeout(320);
    ok("工具栏查找按钮可打开查找栏", await page.locator("#findbar").isVisible());
    await page.locator("#btnFind").click();
    await page.waitForTimeout(380);
    ok("再次点击闭合查找栏", await page.locator("#findbar").isHidden());
    ok("窗口按钮保留字符按钮", await page.locator(".winbtns .winbtn").count() === 3 && ((await page.locator('.winbtn[data-win="close"]').textContent()) || "").trim() === "✕");
    ok("模式为 daily", await page.evaluate(() => document.body.dataset.mode) === "daily");
    ok("编辑器可编辑", await page.locator("#dailyEditor .cm-content").getAttribute("contenteditable") === "true");

    /* 日常输入：updateListener 不应抛错，状态栏应变成「未保存」、字数实时刷新
       （回归：`if (view === cmDaily)` 少写了 u.，打字时 ReferenceError 让后续 markDirty 不执行） */
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+End");
    const leftBefore = (await page.locator("#stLeft").textContent()).trim();
    await page.keyboard.insertText("工坊");
    await page.waitForTimeout(400);
    ok("日常输入后状态栏变为未保存", (await page.locator("#stSave").textContent()).trim() === "未保存",
      await page.locator("#stSave").textContent());
    ok("日常输入后字数实时刷新", (await page.locator("#stLeft").textContent()).trim() !== leftBefore,
      leftBefore + " → " + (await page.locator("#stLeft").textContent()).trim());
    ok("底部保存条已移除（改为默认自动保存）", await page.locator("#saveBar").count() === 0);

    /* 关窗前的落盘握手：__wsFlushAll 立刻把「未保存」的内容落盘（窗口关闭/✕ 都走它） */
    ok("关窗落盘钩子存在", await page.evaluate(() =>
      typeof window.__wsFlushAll === "function" && typeof window.__wsBeforeClose === "function"));
    const flushResp = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/save") && r.request().method() === "POST", { timeout: 4000 }),
      page.evaluate(() => window.__wsFlushAll()),
    ]);
    ok("__wsFlushAll 立刻触发保存", flushResp[0].ok());
    await page.waitForTimeout(300);
    ok("flush 后状态不再是未保存",
      !((await page.locator("#stSave").textContent()) || "").includes("未保存"),
      await page.locator("#stSave").textContent());
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(300);

    /* 查找：计数 + 逐处跳转 + 全部替换（曾经的 bug：上一处/下一处只重算数字不跳） */
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+f");
    await page.waitForTimeout(250);
    ok("Ctrl+F 打开查找栏", await page.locator("#findbar").isVisible());
    await page.fill("#fbFind", "正文");
    await page.waitForTimeout(450);
    ok("查找计数正确", (await page.textContent("#fbCount")).trim().startsWith("2"), await page.textContent("#fbCount"));
    await page.locator("#fbNext").click();
    await page.waitForTimeout(200);
    ok("下一处会真的跳过去", (await page.textContent("#fbCount")).trim().startsWith("1 /"));
    ok("命中处被选中", (await page.evaluate(() => window.getSelection().toString())) === "正文");
    await page.locator("#fbPrev").click();
    await page.waitForTimeout(200);
    ok("上一处能回退", (await page.textContent("#fbCount")).trim().startsWith("2 /"));
    await page.locator("#fbClose").click();
    await page.waitForTimeout(350);
    ok("关闭查找后无高亮残留", (await page.locator("#dailyEditor .cm-searchMatch").count()) === 0);

    /* 统一菜单：按钮下拉、点外面关闭（在 115% 界面缩放下验证向上展开且完整可见） */
    await page.evaluate(() => { document.body.style.zoom = "1.15"; });
    await page.waitForTimeout(120);
    await page.locator(".js-filemenu").first().click();
    await page.waitForTimeout(300);
    ok("文件菜单能打开", await page.locator("#menu").isVisible());
    ok("菜单项数量正确", (await page.locator("#menu button").count()) === 4);
    const menuGeo = await page.evaluate(() => {
      const b = document.querySelector(".js-filemenu").getBoundingClientRect();
      const m = document.querySelector("#menu").getBoundingClientRect();
      return {
        above: m.bottom <= b.top + 2,
        inside: m.top >= 0 && m.bottom <= window.innerHeight + 1 && m.left >= 0 && m.right <= window.innerWidth + 1,
      };
    });
    ok("文件菜单向上展开且完整在窗口内", menuGeo.above && menuGeo.inside, JSON.stringify(menuGeo));
    const fileLabels = await page.locator("#menu button").allTextContents();
    ok("没有假导出项", !fileLabels.some((t) => t.includes("导出为 txt")), fileLabels.join("/"));
    await page.mouse.click(900, 500);
    await page.waitForTimeout(300);
    ok("点外面关闭菜单", await page.locator("#menu").isHidden());
    await page.evaluate(() => { document.body.style.zoom = ""; });

    // 新建标签
    await page.locator("#view-daily .tab.plus").click();
    await page.waitForTimeout(300);
    ok("新建标签生效", await page.locator("#view-daily .tab:not(.plus)").count() >= 1);

    /* 多标签内容互不串：切走再切回，各自正文要还在 */
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.insertText("BBB 新标签正文");
    await page.waitForTimeout(300);
    await page.locator("#view-daily .tab:not(.plus)").first().click();
    await page.waitForTimeout(450);
    const oldDoc = await page.evaluate(() =>
      document.querySelector("#dailyEditor .cm-content").textContent);
    ok("切回旧标签不串内容", !oldDoc.includes("BBB"), oldDoc.slice(0, 40));
    await page.locator("#view-daily .tab:not(.plus)").last().click();
    await page.waitForTimeout(450);
    const newDoc = await page.evaluate(() =>
      document.querySelector("#dailyEditor .cm-content").textContent);
    ok("切回新标签内容保留", newDoc.includes("BBB"), newDoc.slice(0, 40));

    /* 历史快照：保存两次后能恢复到上一版 */
    await page.locator("#view-daily .tab:not(.plus)").first().click();
    await page.waitForTimeout(450);
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText("\n历史甲");
    await page.waitForTimeout(250);
    await page.keyboard.press("Control+s");
    await page.waitForTimeout(800);
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText("\n历史乙");
    await page.waitForTimeout(250);
    await page.keyboard.press("Control+s");
    await page.waitForTimeout(800);
    await page.locator("#btnHistory").click();
    await page.waitForTimeout(700);
    ok("历史快照存在", (await page.locator("#histList .hist-item").count()) >= 2);
    await page.locator("#histList .hist-item").first().click();
    await page.locator("#histRestore").click();
    await page.waitForTimeout(800);
    const histText = await page.evaluate(() =>
      document.querySelector("#dailyEditor .cm-content").textContent);
    ok("历史恢复生效", histText.includes("历史甲") && !histText.includes("历史乙"));
    await page.waitForTimeout(350);
    ok("恢复后抽屉自动关闭", await page.locator("#historyDrawer").isHidden());

    /* ---- 2. 用 API 准备数据，再 reload 让 UI 从后端重新拉取 ---- */
    console.log("准备数据（导入书 + 建项目）");
    const imp = await page.evaluate((p) => window.WSAPI.importTxt(p), server.mainDoc);
    ok("导入 txt 成功", !!(imp && imp.ok), JSON.stringify(imp));

    const made = await page.evaluate(() => window.WSAPI.createProject("UI 冒烟项目"));
    ok("新建项目成功", !!(made && made.ok), JSON.stringify(made));

    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("#shell", { timeout: 10000 });

    /* ---- 3. 阅读 ---- */
    console.log("阅读模式");
    await page.locator('.navitem[data-mode="read"]').click();
    await page.waitForTimeout(600);
    ok("切到阅读", await page.evaluate(() => document.body.dataset.mode) === "read");
    ok("书卡出现", await page.locator("#thumbgrid .bookcard").count() >= 1);
    ok("没有封面时用程序化书封（纹样 + 首字水印）",
      (await page.locator("#thumbgrid .bookcard .cover[data-art] .cv-art").count()) >= 1 &&
      (await page.locator("#thumbgrid .bookcard .cv-wm").count()) >= 1);

    // 书库搜索：输入只过滤书名，不再偷偷去搜正文（点「搜正文」才查书里的内容）
    let libSearchReqs = 0;
    const onLibReq = (r) => { if (r.url().includes("/api/library/search")) libSearchReqs++; };
    page.on("request", onLibReq);
    await page.fill("#libSearch", "main");
    await page.waitForTimeout(600);
    ok("搜书名只过滤书卡，不自动出正文命中",
      (await page.locator("#thumbgrid .bookcard").count()) === 1 &&
      (await page.locator("#libHits").isHidden()) && libSearchReqs === 0,
      `cards=${await page.locator("#thumbgrid .bookcard").count()} hitsHidden=${await page.locator("#libHits").isHidden()} req=${libSearchReqs}`);
    page.off("request", onLibReq);

    // 书库正文搜索：点「搜正文」→ 命中 → 点结果直接进对应章节
    await page.fill("#libSearch", "正文");
    await page.waitForTimeout(400);
    ok("书名没匹配时提示去点「搜正文」",
      ((await page.locator("#thumbgrid").textContent()) || "").includes("搜正文"));
    await page.locator("#btnLibFulltext").click();
    await page.waitForTimeout(800);
    ok("正文搜索结果出现", (await page.locator("#libHits .libhit").count()) >= 1);
    ok("结果里高亮关键词", (await page.locator("#libHits mark").count()) >= 1);
    ok("正文命中表头写明搜索词",
      ((await page.locator("#libHits .lh-head").textContent()) || "").includes("正文命中"));
    await page.locator("#libHits .libhit").first().click();
    await page.waitForTimeout(900);
    const hitMeta = (await page.locator("#rbMeta").textContent()).trim();
    ok("点结果直接进对应章节", hitMeta.includes("第一章"), hitMeta);
    await page.locator("#btnBack").click();
    await page.waitForTimeout(500);
    /* 返回书库后再搜：应把正在读的书作为 current 传过去（优先扫描） */
    await page.fill("#libSearch", "");
    await page.waitForTimeout(200);
    const curReq = page.waitForRequest((r) => r.url().includes("/api/library/search"));
    await page.fill("#libSearch", "正文");
    await page.locator("#btnLibFulltext").click();
    const curUrl = (await curReq).url();
    ok("正文搜索带上当前书", curUrl.includes("current="), curUrl);
    await page.fill("#libSearch", "");
    await page.waitForTimeout(300);
    ok("改搜索词后旧正文命中收起", await page.locator("#libHits").isHidden());

    // 打开书
    await page.locator("#thumbgrid .bookcard").first().click();
    await page.waitForTimeout(700);
    ok("阅读器打开", await page.locator("#readerView").isVisible());
    ok("阅读器章末卡片显示", await page.locator("#chapEnd").isVisible());
    ok("书名已填充", (await page.locator("#rbName").textContent()).trim().length > 0);

    /* 阅读器查找：正文高亮 + 只读（替换行收起，不再出现“改了其实没落盘”） */
    await page.locator("#btnNext").click();          /* 序章是空的，翻到有正文的一章 */
    await page.waitForTimeout(600);
    await page.locator("#rtitle").click();
    await page.keyboard.press("Control+f");
    await page.waitForTimeout(300);
    ok("阅读模式隐藏替换行", !(await page.locator("#fbReplaceAll").isVisible()));
    await page.fill("#fbFind", "正文");
    await page.waitForTimeout(500);
    ok("阅读器正文有高亮", (await page.locator("#rtext mark.find-hit").count()) > 0);
    await page.locator("#fbNext").click();
    await page.waitForTimeout(300);
    ok("阅读器下一处可定位", (await page.locator("#rtext mark.find-hit.cur").count()) === 1);

    /* 切章后正文重建，查找必须跟着重建（旧 mark 已随 innerHTML 消失） */
    await page.locator("#btnNext").click();
    await page.waitForTimeout(900);
    ok("切章后查找自动重建", (await page.locator("#rtext mark.find-hit").count()) > 0);
    await page.locator("#fbNext").click();
    await page.waitForTimeout(300);
    ok("切章后仍能定位", (await page.locator("#rtext mark.find-hit.cur").count()) === 1);
    await page.locator("#fbClose").click();
    await page.waitForTimeout(350);
    ok("关查找后正文恢复", (await page.locator("#rtext mark.find-hit").count()) === 0);

    // 书签：顶栏按钮，必须在目录抽屉打开之前点（抽屉会盖住顶栏）
    await page.locator("#btnBookmark").click();
    await page.waitForTimeout(250);
    ok("书签已添加", await page.locator("#bmList .bm-item").count() === 1);

    // 翻页模式
    await page.locator("#btnReadMode").click();
    await page.waitForTimeout(500);
    ok("切到翻页模式", await page.evaluate(() => document.body.classList.contains("read-paged")));
    const colW = await page.evaluate(() => document.querySelector("#rtext").style.columnWidth);
    ok("正文已分栏", /px$/.test(colW), colW);

    // 行距滑块（也在顶栏）
    await page.evaluate(() => {
      const el = document.querySelector("#readLineHeight");
      el.value = 2.2;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const lh = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--read-line-height").trim());
    ok("行距滑块生效", lh === "2.2", lh);

    /* 纯净阅读：进入/退出（setPureRead 曾整个丢失） */
    await page.locator("#btnPure").click();
    await page.waitForTimeout(500);
    ok("纯净模式进入", await page.evaluate(() => document.body.classList.contains("pure-read")));
    await page.locator("#pureExit").click();
    await page.waitForTimeout(400);
    ok("纯净模式退出",
      !(await page.evaluate(() => document.body.classList.contains("pure-read"))));

    // 最后再开目录抽屉（展开后会覆盖顶栏按钮）
    await page.locator("#btnToggleSide").click();
    await page.waitForTimeout(400);
    ok("目录抽屉打开", await page.locator("#readerDrawer").isVisible());
    ok("目录里能看到书签", await page.locator("#bmList .bm-item").count() === 1);

    /* ---- 4. 阅读模式 / 页码记忆 ---- */
    console.log("阅读记忆");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    const longImp = await page.evaluate((p) => window.WSAPI.importTxt(p), server.longDoc);
    ok("导入长书", !!(longImp && longImp.ok), JSON.stringify(longImp && longImp.error));
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(1600);
    await page.locator('.navitem[data-mode="read"]').click();
    await page.waitForTimeout(700);
    await page.locator("#thumbgrid .bookcard", { hasText: "long" }).first().click();
    await page.waitForTimeout(1200);
    if (!(await page.evaluate(() => document.body.classList.contains("read-paged")))) {
      await page.locator("#btnReadMode").click();
      await page.waitForTimeout(700);
    }
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(200);
    }
    await page.waitForTimeout(1000);
    const libNow = await page.evaluate(() => fetch("/api/library").then((r) => r.json()));
    const longHit = libNow.books.find((b) => b.path.endsWith("long.txt"));
    ok("页码比例已保存",
      !!(longHit && longHit.progress && longHit.progress.ratio > 0),
      JSON.stringify(longHit && longHit.progress));

    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(1800);
    ok("阅读模式刷新后仍是翻页",
      await page.evaluate(() => document.body.classList.contains("read-paged")));
    await page.locator('.navitem[data-mode="read"]').click();
    await page.waitForTimeout(700);
    await page.locator("#thumbgrid .bookcard", { hasText: "long" }).first().click();
    await page.waitForTimeout(1500);
    const restoredTx = await page.evaluate(() => {
      const m = /translateX\((-?\d+(?:\.\d+)?)px\)/.exec(
        document.querySelector("#rtext").style.transform);
      return m ? Number(m[1]) : 0;
    });
    ok("回到上次那一页", restoredTx < -10, String(restoredTx));

    /* 章首往前翻：应停在上一章最后一页，而不是上一章第一页 */
    await page.locator("#btnNext").click();          /* 到第二章（第一页） */
    await page.waitForTimeout(1000);
    const chapSecond = (await page.locator("#chapPos").textContent()).trim();
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(1200);
    const chapBack = (await page.locator("#chapPos").textContent()).trim();
    const backTx = await page.evaluate(() => {
      const m = /translateX\((-?\d+(?:\.\d+)?)px\)/.exec(
        document.querySelector("#rtext").style.transform);
      return m ? Number(m[1]) : 0;
    });
    ok("章首往回翻回到上一章",
      chapBack.split("/")[0].trim() === "1", `${chapSecond} -> ${chapBack}`);
    ok("停在上一章最后一页", backTx < -100, String(backTx));

    /* 阅读搜索：本章 / 全库 */
    await page.locator("#btnFindRead").click();
    await page.waitForTimeout(350);
    ok("阅读查找栏打开", await page.locator("#findbar").isVisible());
    ok("默认选中本章",
      await page.locator("#fbScopeChapter").evaluate((el) => el.classList.contains("on")));
    await page.locator("#fbScopeLibrary").click();
    await page.waitForTimeout(300);
    ok("切到全库",
      await page.locator("#fbScopeLibrary").evaluate((el) => el.classList.contains("on")));
    ok("全库模式输入框提示改为键盘选结果",
      ((await page.locator("#fbFind").getAttribute("placeholder")) || "").includes("选择结果"));
    await page.fill("#fbFind", "正文");
    await page.waitForTimeout(900);
    ok("全库结果出现", (await page.locator("#fbResults .libhit").count()) >= 1);
    const libHead0 = (await page.locator("#fbResults .lh-head").textContent()) || "";
    ok("全库结果表头分「其他书」（当前书无命中）",
      libHead0.includes("其他书") && !libHead0.includes("当前书"), libHead0);
    await page.locator("#fbFind").focus();
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(150);
    ok("全库结果 ↓ 选中第一项", (await page.locator("#fbResults .libhit.sel").count()) === 1);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1400);
    ok("Enter 打开选中的全库结果",
      (await page.locator("#rbName").textContent()).includes("main"),
      await page.locator("#rbName").textContent());
    ok("跳转后正文有高亮", (await page.locator("#rtext mark.find-hit").count()) >= 1);
    await page.locator("#fbScopeChapter").click();
    await page.waitForTimeout(300);
    ok("切回本章隐藏结果", await page.locator("#fbResults").isHidden());
    await page.locator("#fbClose").click();
    await page.waitForTimeout(300);

    /* ---- 4. 连载 ---- */
    console.log("连载模式");
    await page.locator('.navitem[data-mode="serial"]').click();
    await page.waitForTimeout(600);
    ok("切到连载", await page.evaluate(() => document.body.dataset.mode) === "serial");
    ok("项目卡出现", await page.locator("#serialGrid .bookcard").count() >= 1);
    const expOpen = await page.evaluate(() => {
      const orig = window.WSAPI.openFolder;
      let got = null;
      window.WSAPI.openFolder = function (what) { got = what; return Promise.resolve({ ok: true, dir: "X" }); };
      const btn = document.querySelector("#btnExportFolder");
      if (btn) btn.click();
      return new Promise((res) => setTimeout(() => { window.WSAPI.openFolder = orig; res(got); }, 300));
    });
    ok("项目库顶栏有「导出文件夹」按钮，点了打开 exports 目录",
      expOpen === "exports" &&
      ((await page.locator("#serialLibrary .libtools #btnExportFolder").textContent()) || "").includes("导出文件夹"),
      String(expOpen));
    ok("项目卡默认比书卡大（--card-min 200）",
      (await page.evaluate(() => getComputedStyle(document.querySelector("#serialGrid")).getPropertyValue("--card-min").trim())) === "200px");
    await page.locator("#serialGrid .bookcard").first().click({ button: "right" });
    await page.waitForTimeout(300);
    ok("项目卡右键菜单有「删除项目…」",
      ((await page.locator("#menu").textContent()) || "").includes("删除项目"));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    await page.locator("#serialGrid .bookcard").first().click();
    await page.waitForTimeout(900);
    ok("写作界面打开", await page.locator("#serialEditor").isVisible());
    ok("章节列表非空", await page.locator("#serialList .citem").count() >= 1);

    /* 连载写作区是一张纸（纸页包裹编辑器，且纸比文字列宽、与桌面底色不同） */
    ok("连载写作区是纸页（包裹编辑器）",
      (await page.locator("#serialEditor .paper-page #serialEditorBody").count()) === 1 &&
      (await page.locator("#serialPaper .cm-editor").count()) === 1);
    const paperInfo = await page.evaluate(() => {
      const p = document.querySelector("#serialPaper");
      const ed = document.querySelector("#serialEditorBody");
      const pr = p.getBoundingClientRect();
      const er = ed.getBoundingClientRect();
      const cs = getComputedStyle(p);
      return {
        bg: cs.backgroundColor,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        paperA: getComputedStyle(document.documentElement).getPropertyValue("--paper-a").trim(),
        wider: pr.width > er.width + 20,
        radius: parseFloat(cs.borderTopLeftRadius) || 0,
        tall: pr.height > 300,
        shadow: cs.boxShadow,
      };
    });
    ok("纸页底色与桌面底色不同（是一张纸）",
      paperInfo.bg !== paperInfo.bodyBg && paperInfo.bg !== "rgba(0, 0, 0, 0)", JSON.stringify(paperInfo));
    ok("纸页比文字列宽（左右有页边距）", paperInfo.wider, JSON.stringify(paperInfo));
    ok("纸页有圆角、高度与投影", paperInfo.radius > 0 && paperInfo.tall && paperInfo.shadow !== "none", JSON.stringify(paperInfo));
    const paperHeadInfo = await page.evaluate(() => ({
      left: (document.querySelector("#paperHeadLeft") || {}).textContent.trim(),
      right: (document.querySelector("#paperHeadRight") || {}).textContent.trim(),
      wb: (document.querySelector("#wbTitle") || {}).textContent.trim(),
    }));
    ok("纸页页眉显示项目名", paperHeadInfo.left.length > 0 && paperHeadInfo.wb.includes(paperHeadInfo.left), JSON.stringify(paperHeadInfo));

    /* 纸页高度：短内容一屏高、内容变多随文字变长；笔记本横线始终铺满纸页内容区 */
    const paperMetrics = () => page.evaluate(() => {
      const w = document.querySelector("#serialEditor .editorwrap");
      const cm = document.querySelector("#serialEditorBody .cm-editor");
      const cont = document.querySelector("#serialEditorBody .cm-content");
      return {
        gap: w.scrollHeight - w.clientHeight,
        cmH: Math.round(cm.getBoundingClientRect().height),
        contH: Math.round(cont.getBoundingClientRect().height),
        paperH: Math.round(document.querySelector("#serialPaper").getBoundingClientRect().height),
      };
    });
    const paperShort = await paperMetrics();
    ok("短内容时纸页一屏高、不出多余滚动条", paperShort.gap <= 2, JSON.stringify(paperShort));
    ok("笔记本横线铺满纸页内容区", Math.abs(paperShort.contH - paperShort.cmH) < 3, JSON.stringify(paperShort));
    await page.locator("#serialEditor .cm-content").click();
    await page.keyboard.insertText(Array.from({ length: 40 }, (_, i) =>
      "第 " + (i + 1) + " 段。潮水退去的时候，礁石会露出字来。").join("\n\n"));
    await page.waitForTimeout(500);
    const paperLong = await paperMetrics();
    ok("纸页随内容变长（末端跟着文字走）",
      paperLong.paperH > paperShort.paperH + 300 && paperLong.gap > 300,
      JSON.stringify({ short: paperShort.paperH, long: paperLong.paperH, gap: paperLong.gap }));
    ok("纸变长后横线继续铺满", Math.abs(paperLong.contH - paperLong.cmH) < 3, JSON.stringify(paperLong));
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(500);
    const paperBack = await paperMetrics();
    ok("撤销后纸页回到一屏高", Math.abs(paperBack.paperH - paperShort.paperH) < 6, JSON.stringify(paperBack));

    /* 新建章节：标题留空应当自动编号并真的建出来
       （曾经的 bug：askText 把空串当取消，点确认后毫无反应）
       同时校验请求体不带 volume 字段——后端靠「没有这个键」来判断继承最后一卷 */
    const beforeNew = await page.locator("#serialList .citem").count();
    await page.locator("#btnNewChapter").click();
    await page.waitForTimeout(400);
    const appendReqP = page.waitForRequest((r) => r.url().includes("/api/project/append"));
    await page.locator('#menu [data-act="chapter"]').click();
    await page.waitForTimeout(450);
    await page.locator("#tpInput").fill("");
    await page.locator("#tpOk").click();
    const appendBody = JSON.parse((await appendReqP).postData() || "{}");
    ok("新建章节请求不带 volume 字段", !("volume" in appendBody), JSON.stringify(appendBody));
    await waitUntil(async () =>
      (await page.locator("#serialList .citem").count()) === beforeNew + 1, 6000);
    const afterNew = await page.locator("#serialList .citem").count();
    ok("留空新建章节会真的建出来", afterNew === beforeNew + 1, `${beforeNew} → ${afterNew}`);

    /* 导出 EPUB / 本章长图 */
    await page.locator("#serialList .citem").first().click();
    await page.waitForTimeout(800);
    await page.locator("#serialEditor .cm-content").click();
    await page.keyboard.insertText("雨落在旗角，这是一段用来验证导出的正文。");
    await page.waitForTimeout(300);
    await page.keyboard.press("Control+s");
    await page.waitForTimeout(800);

    await page.locator("#btnExportChapter").click();
    await page.waitForTimeout(400);
    ok("导出菜单含 EPUB 与长图",
      (await page.locator('#menu [data-act="epub-book"]').isVisible()) &&
      (await page.locator('#menu [data-act="image"]').isVisible()));

    const epubReq = page.waitForRequest((r) => r.url().includes("/api/export/epub"));
    await page.locator('#menu [data-act="epub-book"]').click();
    await epubReq;
    await page.waitForTimeout(1500);
    let stText = (await page.locator("#stSave").textContent()).trim();
    ok("EPUB 导出有反馈", stText.includes("EPUB"), stText);

    await page.locator("#btnExportChapter").click();
    await page.waitForTimeout(400);
    const imgReq = page.waitForRequest((r) => r.url().includes("/api/export/image"));
    await page.locator('#menu [data-act="image"]').click();
    await imgReq;
    await page.waitForTimeout(3000);
    stText = (await page.locator("#stSave").textContent()).trim();
    ok("长图导出有反馈", stText.includes("长图"), stText);

    /* 重命名弹窗：快捷键要作用于输入框，而不是背后的编辑器 */
    await page.locator("#serialList .citem").first().click({ button: "right" });
    await page.waitForTimeout(350);
    await page.locator('#menu [data-act="rename"]').click();
    await page.waitForTimeout(400);
    ok("重命名弹窗打开", await page.locator("#textPrompt").isVisible());
    const tp = page.locator("#tpInput");
    await tp.fill("第一章");
    await page.keyboard.press("Control+Home");
    await page.keyboard.down("Control");
    await page.keyboard.down("Shift");
    await page.keyboard.press("BracketLeft");
    await page.keyboard.up("Shift");
    await page.keyboard.up("Control");
    await page.waitForTimeout(200);
    ok("输入框里能插入「」", (await tp.inputValue()).startsWith("「」"), await tp.inputValue());

    await tp.fill("剪切粘贴测试");
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+x");
    await page.waitForTimeout(200);
    ok("输入框里能剪切", (await tp.inputValue()) === "", await tp.inputValue());
    await page.keyboard.press("Control+v");
    await page.waitForTimeout(250);
    ok("输入框里能粘贴", (await tp.inputValue()) === "剪切粘贴测试", await tp.inputValue());

    /* 输入框右键菜单 */
    await tp.fill("右键复制测试");
    await page.keyboard.press("Control+a");
    await tp.click({ button: "right" });
    await page.waitForTimeout(350);
    ok("输入框右键弹出菜单", await page.locator("#menu").isVisible());
    ok("菜单含剪切/复制/粘贴",
      (await page.locator('#menu [data-act="cut"]').count()) === 1 &&
      (await page.locator('#menu [data-act="copy"]').count()) === 1 &&
      (await page.locator('#menu [data-act="paste"]').count()) === 1);
    await page.locator('#menu [data-act="copy"]').click();
    await page.waitForTimeout(250);
    await tp.fill("");
    await tp.click({ button: "right" });
    await page.waitForTimeout(350);
    await page.locator('#menu [data-act="paste"]').click();
    await page.waitForTimeout(400);
    ok("右键粘贴生效", (await tp.inputValue()) === "右键复制测试", await tp.inputValue());

    await page.locator("#tpCancel").click();
    await page.waitForTimeout(300);

    /* 统一菜单：右键章节弹出、Esc 关闭 */
    await page.locator("#serialList .citem").first().click({ button: "right" });
    await page.waitForTimeout(350);
    ok("章节右键弹出菜单", await page.locator("#menu").isVisible());
    ok("章节菜单项齐全", (await page.locator("#menu button").count()) === 5);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    ok("Esc 关闭菜单", await page.locator("#menu").isHidden());

    /* 删除章节要二次确认（回收没有恢复入口，避免误删） */
    await page.locator("#serialList .citem").first().click({ button: "right" });
    await page.waitForTimeout(400);
    await page.locator('#menu [data-act="delete"]').click();
    await page.waitForTimeout(400);
    ok("删除章节有确认", await page.locator("#confirmPrompt").isVisible());
    await page.locator("#cfCancel").click();
    await page.waitForTimeout(300);

    /* ---- 回收站页（侧栏「设置」下面）：删一章 → 页面里能看到 → 还原 ---- */
    const chapCountBefore = await page.locator("#serialList .citem").count();
    await page.locator("#serialList .citem").first().click({ button: "right" });
    await page.waitForTimeout(400);
    await page.locator('#menu [data-act="delete"]').click();
    await page.waitForTimeout(400);
    await page.locator("#cfOk").click();
    await page.waitForTimeout(900);
    await page.locator("#btnRecycle").click();
    await page.waitForTimeout(1000);
    ok("回收站页打开", await page.locator("#view-trash").isVisible());
    ok("回收站页列出项目分组", (await page.locator("#trashPageBody .trash-group").count()) >= 1);
    ok("回收站页列出已删章节", (await page.locator("#trashPageBody .trash-item").count()) >= 1);
    await page.locator('#trashPageBody [data-tact="restore"]').first().click();
    await waitUntil(async () => (await page.locator("#trashPageBody .trash-item").count()) === 0, 6000);
    ok("还原后回收站条目消失", (await page.locator("#trashPageBody .trash-item").count()) === 0);
    await page.locator("#trashPageClose").click();
    await waitUntil(async () => (await page.locator("#view-trash").isHidden()), 3000);
    ok("关闭回收站页回到连载",
      (await page.locator("#view-serial").isVisible()) && (await page.locator("#view-trash").isHidden()));
    await waitUntil(async () => (await page.locator("#serialList .citem").count()) === chapCountBefore, 6000);
    ok("还原的章节回到连载章节列表",
      (await page.locator("#serialList .citem").count()) === chapCountBefore,
      `count=${await page.locator("#serialList .citem").count()} before=${chapCountBefore} names=${JSON.stringify(await page.locator("#serialList .citem .cname").allTextContents())}`);
    await page.locator("#btnRecycle").click();
    await page.waitForTimeout(700);
    ok("再点回收站按钮能打开", await page.locator("#view-trash").isVisible());
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    ok("Esc 关闭回收站页", await page.locator("#view-trash").isHidden());

    /* 章节拖拽排序 */
    const beforeOrder = await page.locator("#serialList .citem .cname").allTextContents();
    await page.locator("#serialList .citem").first()
      .dragTo(page.locator("#serialList .citem").last(), { targetPosition: { x: 20, y: 34 } });
    await waitUntil(async () =>
      (await page.locator("#serialList .citem .cname").allTextContents()).join("|") !== beforeOrder.join("|"), 6000);
    const afterOrder = await page.locator("#serialList .citem .cname").allTextContents();
    ok("章节拖拽排序", beforeOrder.join("|") !== afterOrder.join("|"),
      `${beforeOrder.join("/")} -> ${afterOrder.join("/")}`);

    /* 插入「」：按钮 + 快捷键 */
    await page.locator("#serialEditor .cm-content").click();
    await page.keyboard.press("Control+Home");
    await page.locator("#btnInsertQuote").click();
    await page.waitForTimeout(250);
    let quoteText = await page.evaluate(() =>
      document.querySelector("#serialEditor .cm-content").textContent);
    ok("按钮插入「」", quoteText.trimStart().startsWith("「」"), quoteText.slice(0, 12));

    await page.keyboard.press("Backspace");
    await page.waitForTimeout(200);
    quoteText = await page.evaluate(() =>
      document.querySelector("#serialEditor .cm-content").textContent);
    ok("光标落在括号中间", quoteText.trimStart().startsWith("」"), quoteText.slice(0, 12));

    await page.keyboard.press("Control+Home");
    await page.keyboard.down("Control");
    await page.keyboard.down("Shift");
    await page.keyboard.press("BracketLeft");
    await page.keyboard.up("Shift");
    await page.keyboard.up("Control");
    await page.waitForTimeout(250);
    quoteText = await page.evaluate(() =>
      document.querySelector("#serialEditor .cm-content").textContent);
    ok("Ctrl+Shift+[ 插入「」", quoteText.trimStart().startsWith("「」"), quoteText.slice(0, 12));

    /* 阅读器在后台时，连载模式的方向键不能翻动它 */
    const readTxBefore = await page.evaluate(() =>
      document.querySelector("#rtext").style.transform);
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(300);
    const readTxAfter = await page.evaluate(() =>
      document.querySelector("#rtext").style.transform);
    ok("连载模式方向键不动阅读区", readTxBefore === readTxAfter,
      `${readTxBefore} -> ${readTxAfter}`);

    /* ---- 4. 音乐面板 ---- */
    console.log("音乐与设置");
    await page.locator("#musicBlock").click();
    await page.waitForTimeout(400);
    ok("音乐面板打开", await page.locator("#musicPanel").isVisible());
    ok("空目录显示空态", (await page.locator("#mpTitle").textContent()).includes("空")
      || (await page.locator("#mpList").innerHTML()).includes("mp-empty"));

    // 点面板外应收起
    await page.mouse.click(700, 500);
    await page.waitForTimeout(350);
    ok("点空白收起音乐面板", await page.locator("#musicPanel").isHidden());

    /* ---- 5. 独立设置页 ---- */
    await page.locator("#btnTheme").click();
    await page.waitForTimeout(450);
    ok("设置页打开", await page.locator("#view-settings").isVisible());
    ok("主题色卡 12 个", await page.locator("#themeGrid .theme-chip").count() === 12);
    ok("设置分类导航 6 个", await page.locator("#setNav .set-nav-item").count() === 6);

    await page.locator('#themeGrid .theme-chip[data-theme="teal"]').click();
    await page.waitForTimeout(250);
    ok("主题切换生效", await page.evaluate(() => document.body.dataset.theme) === "teal");

    // 自定义背景图（1×1 PNG → 前端压缩为 dataURL → 背景层开启；清除恢复）
    await page.locator("#setBgFile").setInputFiles({
      name: "bg.png",
      mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
    });
    await page.waitForTimeout(550);
    ok("选择背景图启用背景层", await page.evaluate(() =>
      document.body.classList.contains("has-bg") &&
      (document.querySelector("#bgLayer").style.backgroundImage || "").includes("data:image")));
    await page.locator("#btnClearBg").click();
    await page.waitForTimeout(250);
    ok("清除背景图恢复默认", await page.evaluate(() => !document.body.classList.contains("has-bg")));

    // 操作 OSD
    ok("OSD 提示可显示", await page.evaluate(() => {
      window.osd("测试提示");
      const o = document.querySelector("#osd");
      return !!o && o.classList.contains("show") && o.textContent === "测试提示";
    }));

    // 写作 / 阅读字体：系统字体选择弹层（用 route 模拟 /api/fonts，不依赖本机字体扫描）
    await page.route("**/api/fonts*", (route) => route.fulfill({
      status: 200, contentType: "application/json; charset=utf-8",
      body: JSON.stringify({ ok: true, fonts: ["测试字体甲", "测试字体乙", "宋体"], scanned: true, cached: false }),
    }));
    await page.locator('#setNav .set-nav-item[data-sec="read"]').click();
    await page.waitForTimeout(250);
    ok("设置里有写作字体 / 阅读字体两项",
      await page.locator("#setWriteFontBtn").isVisible() && await page.locator("#setReadFontBtn").isVisible());
    await page.locator("#setWriteFontBtn").click();
    await page.waitForSelector("#fontPickerModal", { state: "visible", timeout: 3000 });
    await page.waitForSelector('#fontPickerList [data-font-pick="测试字体甲"]', { state: "visible", timeout: 3000 });
    ok("字体选择弹层列出系统字体",
      (await page.locator("#fontPickerList [data-font-pick]").count()) === 3,
      String(await page.locator("#fontPickerList [data-font-pick]").count()));
    await page.fill("#fontPickerSearch", "甲");
    await page.waitForTimeout(150);
    ok("字体搜索能过滤", (await page.locator("#fontPickerList [data-font-pick]").count()) === 1);
    await page.locator("#fontPickerList [data-font-fav]").first().click();
    await page.waitForTimeout(150);
    ok("点 ☆ 收藏字体变成 ★",
      ((await page.locator("#fontPickerList [data-font-fav]").first().textContent()) || "").includes("★"));
    await page.locator("#fontPickerList [data-font-pick]").first().click();
    await page.waitForTimeout(250);
    ok("选写作字体后弹层关闭、--write-font 生效",
      await page.locator("#fontPickerModal").isHidden() &&
      (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--write-font"))).includes("测试字体甲"));
    await page.locator("#setReadFontBtn").click();
    await page.waitForSelector("#fontPickerModal", { state: "visible", timeout: 3000 });
    await page.waitForTimeout(250);
    await page.locator('#fontPickerList [data-font-pick="测试字体乙"]').click();
    await page.waitForTimeout(250);
    ok("选阅读字体后 --read-font 生效",
      (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-font"))).includes("测试字体乙"));
    await page.unroute("**/api/fonts*");

    // 切到「写作」分类再改今日目标
    await page.locator('#setNav .set-nav-item[data-sec="write"]').click();
    await page.waitForTimeout(250);
    ok("设置分类切换生效", await page.locator('#view-settings .set-sec[data-sec="write"]').isVisible());
    ok("自动保存默认 1.5 秒",
      Number(await page.locator("#setAutoSave").inputValue()) === 1.5,
      await page.locator("#setAutoSave").inputValue());
    await page.locator("#setGoal").fill("5000");
    await page.locator("#setGoal").dispatchEvent("change");
    await page.waitForTimeout(150);
    ok("今日目标更新", (await page.locator("#todayGoalLabel").textContent()).includes("5,000"));
    await page.locator('#view-settings .set-sec[data-sec="write"] .set-row[data-reset="dailyGoal"] .set-reset').click();
    await page.waitForTimeout(150);
    ok("设置单项恢复默认生效", (await page.locator("#todayGoalLabel").textContent()).includes("12,000"));

    // 搜索过滤
    await page.fill("#setSearch", "字号");
    await page.waitForTimeout(250);
    ok("设置搜索过滤生效",
      await page.locator('#view-settings .set-sec[data-sec="read"]').isVisible() &&
      await page.locator('#view-settings .set-sec[data-sec="about"]').isHidden());
    await page.fill("#setSearch", "");
    await page.waitForTimeout(200);

    // 关于分类
    await page.locator('#setNav .set-nav-item[data-sec="about"]').click();
    await page.waitForTimeout(220);
    ok("切到关于分类", await page.locator('#view-settings .set-sec[data-sec="about"]').isVisible());

    ok("关于页有联系邮箱（带复制按钮）",
      ((await page.locator("#aboutMail").textContent()) || "").trim() === "2031530984@qq.com" &&
      (await page.locator("#btnCopyMail").count()) === 1);

    /* 关于页 · 赞赏码：默认模糊，点一下看清 */
    ok("关于页有赞赏码卡片（默认模糊）",
      (await page.locator("#aboutDonate .donate-card img").count()) === 2 &&
      (await page.evaluate(() => getComputedStyle(document.querySelector("#aboutDonate .donate-card img")).filter)).includes("blur"));
    await page.locator("#aboutDonate .donate-card").first().click();
    await page.waitForTimeout(250);
    ok("点一下赞赏码变清晰",
      await page.locator("#aboutDonate .donate-card").first().evaluate((el) => el.classList.contains("clear")));
    await page.locator("#aboutDonate .donate-card").first().click();
    await page.waitForTimeout(200);

    // 数据与备份：自检
    await page.locator('#setNav .set-nav-item[data-sec="data"]').click();
    await page.waitForTimeout(250);
    await page.locator("#btnSelfcheck").click();
    await page.waitForTimeout(650);
    ok("一键自检有结果", (await page.locator("#selfcheckList .sc-row").count()) >= 7);
    ok("一键自检正常项存在", (await page.locator('#selfcheckList .sc-row[data-s="ok"]').count()) >= 3);
    ok("数据目录已填充", ((await page.locator("#setDataDir").textContent()) || "").trim().length > 0);

    // 关闭设置页返回原模式
    await page.locator("#settingsClose").click();
    await page.waitForTimeout(450);
    ok("设置页可关闭", await page.locator("#view-settings").isHidden());
    ok("关闭设置页后回到原模式",
      await page.evaluate(() => !document.body.classList.contains("settings-open")
        && document.querySelectorAll(".view.on").length === 1));

    /* ---- 5b. 新功能回归：校对 / 历史对比 / 阅读字体 / 回收站 ---- */
    await page.locator('.modeitem[data-mode="daily"]').click();
    await page.waitForTimeout(250);
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+a");
    await page.keyboard.type("即然如此，即然如此，的的，你好,");
    await page.locator("#btnTypoCheck").click();
    await page.waitForTimeout(200);
    ok("校对弹窗打开", await page.locator("#typoModal").isVisible());
    ok("校对检出问题", (await page.locator("#typoList .trash-item").count()) >= 3);

    /* 全部替换：同一个错词出现两次，一次事务改掉 */
    ok("同词多次命中出现「全部替换」按钮",
      (await page.locator("#typoList [data-typo-fixall]").count()) >= 1);
    await page.locator("#typoList [data-typo-fixall]").first().click();
    await page.waitForTimeout(200);
    const afterAll = await page.evaluate(() => window.__WS_DEBUG__.daily.state.doc.toString());
    ok("全部替换把两处「即然」都改成「既然」",
      !afterAll.includes("即然") && (afterAll.match(/既然/g) || []).length === 2, afterAll);

    /* 忽略一条 → 列表变短、出现「恢复已忽略」→ 点它恢复 */
    const beforeIgn = await page.locator("#typoList .trash-item").count();
    await page.locator("#typoList [data-typo-ignore]").first().click();
    await page.waitForTimeout(150);
    ok("点「忽略」后该条不再列出",
      (await page.locator("#typoList .trash-item").count()) === beforeIgn - 1);
    ok("忽略后出现「恢复已忽略」按钮", await page.locator("#typoClearIgnore").isVisible());
    await page.locator("#typoClearIgnore").click();
    await page.waitForTimeout(150);
    ok("恢复已忽略后条目回来",
      (await page.locator("#typoList .trash-item").count()) === beforeIgn);
    await page.locator('#typoList [data-typo-fix]').first().click();
    await page.waitForTimeout(150);
    await page.locator("#typoClose").click();

    /* 一键排版：去行尾空白 / 压空行 / 中文标点规范化 / 中文间空格；一次 Ctrl+Z 可撤销 */
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText("第一段 文字   \n\n\n\n第二段，中文 中间 空格,好\n");
    await page.waitForTimeout(700);        /* 超过 CM6 历史合并窗口（500ms），让排版单独成一步 */
    await page.locator("#btnFormatDoc").click();
    await page.waitForTimeout(300);
    const fmtText = await page.evaluate(() => window.__WS_DEBUG__.daily.state.doc.toString());
    ok("一键排版：去行尾空白 / 压空行 / 清中文间空格 / 英文逗号转全角",
      fmtText === "第一段文字\n\n第二段，中文中间空格，好\n", JSON.stringify(fmtText));
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(200);
    const fmtUndo = await page.evaluate(() => window.__WS_DEBUG__.daily.state.doc.toString());
    ok("一键排版可一次 Ctrl+Z 撤销", fmtUndo.includes("第一段 文字   "), JSON.stringify(fmtUndo));

    /* 资料速查抽屉：搜设定里的角色 → 点条目插入到光标 */
    await page.route("**/api/lore", (route) => {
      if (route.request().method() !== "GET") return route.continue();
      return route.fulfill({
        status: 200, contentType: "application/json; charset=utf-8",
        body: JSON.stringify({
          ok: true,
          lore: {
            v: 2, active: "w1",
            works: [{
              id: "w1", name: "速查作品",
              characters: [{ id: "c1", name: "沈知微", role: "主角", faction: "北境旧部", traits: "冷静" }],
              entries: [{ id: "e1", name: "星图", category: "器物", tags: ["重要"] }],
              outlines: [{ id: "o1", title: "第一章 起", status: "idea", notes: "" }],
              relations: [],
            }],
          },
        }),
      });
    });
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+End");
    await page.locator("#btnQuickRef").click();
    await page.waitForTimeout(300);
    ok("点「速查」打开资料速查抽屉",
      await page.locator("#quickRefDrawer").evaluate((el) => el.classList.contains("open")));
    await page.waitForTimeout(400);
    ok("速查抽屉列出设定条目",
      (await page.locator("#qrList .qr-item").count()) === 3,
      String(await page.locator("#qrList .qr-item").count()));
    await page.fill("#qrSearch", "沈知微");
    await page.waitForTimeout(200);
    ok("速查能按关键词过滤设定", (await page.locator("#qrList .qr-item").count()) === 1);
    await page.locator("#qrList .qr-item").first().click();
    await page.waitForTimeout(250);
    const qrText = await page.evaluate(() => window.__WS_DEBUG__.daily.state.doc.toString());
    ok("点速查条目把名字插入到光标", qrText.includes("沈知微"), qrText.slice(-30));
    await page.locator("#qrClose").click();
    await page.waitForTimeout(200);
    ok("速查抽屉可关闭",
      await page.locator("#quickRefDrawer").evaluate((el) => !el.classList.contains("open")));
    await page.unroute("**/api/lore");

    /* 灵感卡片：添加 / 置顶 / 搜索 / 插入正文 / 删除（挂在 WSLore.ideas） */
    await page.locator("#btnIdeas").click();
    await page.waitForSelector("#ideasModal", { state: "visible", timeout: 3000 });
    ok("点「灵感」打开灵感卡片弹层", await page.locator("#ideasModal").isVisible());
    await page.fill("#ideaInput", "雨夜的钟声会倒着走");
    await page.locator("#ideaAdd").click();
    await page.waitForTimeout(200);
    await page.fill("#ideaInput", "沈照第一次听见河底钟声");
    await page.locator("#ideaAdd").click();
    await page.waitForTimeout(250);
    ok("灵感卡片能添加（列表 2 条）",
      (await page.locator("#ideaList .trash-item").count()) === 2,
      String(await page.locator("#ideaList .trash-item").count()));
    await page.locator("#ideaList .trash-item").first().locator('[data-idea-pin="1"]').click();
    await page.waitForTimeout(200);
    const firstIdea = (await page.locator("#ideaList .trash-item").first().textContent()) || "";
    ok("点「置顶」后该条排到最前", firstIdea.includes("沈照第一次听见河底钟声") && firstIdea.includes("已置顶"), firstIdea.slice(0, 60));
    await page.fill("#ideaSearch", "雨夜");
    await page.waitForTimeout(200);
    ok("灵感可按关键词搜索", (await page.locator("#ideaList .trash-item").count()) === 1);
    await page.fill("#ideaSearch", "");
    await page.waitForTimeout(150);
    await page.locator("#ideasClose").click();
    await page.waitForTimeout(200);
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+End");
    await page.locator("#btnIdeas").click();
    await page.waitForTimeout(300);
    await page.locator("#ideaList .trash-item").first().locator('[data-idea-insert="1"]').click();
    await page.waitForTimeout(400);
    const ideaDoc = await page.evaluate(() => window.__WS_DEBUG__.daily.state.doc.toString());
    ok("点「插入」把灵感写进正文", ideaDoc.includes("沈照第一次听见河底钟声"), ideaDoc.slice(-40));
    ok("插入后灵感弹层自动关闭", await page.locator("#ideasModal").isHidden());
    await page.locator("#btnIdeas").click();
    await page.waitForTimeout(250);
    const beforeDel = await page.locator("#ideaList .trash-item").count();
    await page.locator("#ideaList .trash-item").first().locator('[data-idea-del="1"]').click();
    await page.waitForTimeout(200);
    ok("灵感可删除", (await page.locator("#ideaList .trash-item").count()) === beforeDel - 1);
    await page.locator("#ideasClose").click();
    await page.waitForTimeout(200);
    ok("灵感弹层可关闭", await page.locator("#ideasModal").isHidden());

    await page.locator("#btnHistory").click();
    await page.waitForTimeout(350);
    if (await page.locator("#histList .hist-item").count() > 0) {
      await page.locator("#histDiffBtn").click();
      await page.waitForTimeout(200);
      ok("历史对比弹窗打开", await page.locator("#diffModal").isVisible());
      await page.locator("#diffClose").click();
    }
    await page.locator("#historyDrawer .sd-close").click();
    await page.waitForTimeout(300);

    await page.locator('.modeitem[data-mode="read"]').click();
    await page.waitForTimeout(300);
    ok("阅读模式下侧栏「帮助」仍可见", await page.locator("#btnHelp").isVisible());
    if (await page.locator("#btnReadTypo").isVisible()) {
      await page.locator("#btnReadTypo").click();
      await page.waitForTimeout(150);
      await page.locator("#readFontSelect").selectOption("serif");
      await page.waitForTimeout(150);
      ok("阅读字体切换生效", (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-font"))).includes("serif"));
      await page.locator("#readFontSize").fill("24");
      await page.locator("#readFontSize").dispatchEvent("input");
      await page.waitForTimeout(100);
      ok("阅读字号滑块生效", (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-font-size").trim())) === "24px");
      await page.locator("#readLineWidth").fill("30");
      await page.locator("#readLineWidth").dispatchEvent("input");
      await page.waitForTimeout(100);
      ok("阅读字数滑块生效", (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-width").trim())) === "772px");
      await page.locator('.rb-tools .tbtn[data-bg="ember"]').click();
      await page.waitForTimeout(100);
      ok("阅读暖褐底色生效", (await page.evaluate(() => document.querySelector("#readerView").dataset.bg)) === "ember");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(100);
    }

    await page.locator('.modeitem[data-mode="serial"]').click();
    await page.waitForTimeout(300);
    if (await page.locator("#btnSerialTrash").isVisible()) {
      await page.locator("#btnSerialTrash").click();
      await page.waitForTimeout(250);
      ok("回收站弹窗打开", await page.locator("#trashModal").isVisible());
      if (await page.locator('#trashList [data-trash-op="restore"]').count() > 0) {
        await page.locator('#trashList [data-trash-op="restore"]').first().click();
        await page.waitForTimeout(250);
        ok("回收站还原章节", true);
      }
      await page.locator("#trashClose").click();
    }

    /* ---- 5c. 第四视图：设定集 / 关系星图为主 / 隐藏写作底栏 ---- */
    await page.locator('.modeitem[data-mode="lore"]').click();
    await page.waitForTimeout(350);
    ok("设定模式视图打开", await page.locator("#view-lore").isVisible());
    ok("设定模式侧栏「帮助」仍可见", await page.locator("#btnHelp").isVisible());
    ok("设定模式隐藏写作底栏", await page.locator(".bottomtools").isHidden());
    ok("角色默认进入关系星图", await page.locator("#loreGraphWrap").isVisible());
    await page.locator("#btnLoreAdd").click();
    await page.waitForTimeout(200);
    await page.locator("#lfName").fill("沈知微");
    await page.waitForTimeout(150);
    ok("星图节点实时同步角色名", (await page.locator("#loreGraphNodes .lg-node").first().textContent()).includes("沈知微"));
    await page.locator("#btnLoreAdd").click();
    await page.waitForTimeout(150);
    await page.locator("#lfName").fill("顾清和");
    await page.locator("#lfRelLabel").fill("师徒");
    await page.locator("#btnRelAdd").click();
    await page.waitForTimeout(150);
    const edgeInView = await page.evaluate(() => {
      const e = document.querySelector("#loreGraphSvg .lg-edge");
      const c = document.querySelector("#loreGraphCanvas");
      if (!e || !c) return false;
      const er = e.getBoundingClientRect();
      const cr = c.getBoundingClientRect();
      return er.width + er.height > 0 && er.left >= cr.left - 40 && er.top >= cr.top - 40;
    });
    ok("星图关系连线正确渲染在画布内", edgeInView);
    await page.fill("#loreSearch", "gqh");
    await page.waitForTimeout(260);
    ok("设定搜索支持拼音首字母",
      (await page.locator("#loreGraphNodes .lg-node").count()) === 1 &&
      ((await page.locator("#loreGraphNodes .lg-node").first().textContent()) || "").includes("顾清和"));
    await page.fill("#loreSearch", "");
    await page.waitForTimeout(260);
    await page.locator('#loreEditorForm [data-focus-field="hiddenNotes"]').click();
    await page.waitForTimeout(150);
    ok("设定专注编辑弹窗打开", await page.locator("#loreFocusModal").isVisible());
    await page.locator("#loreFocusDone").click();
    await page.waitForTimeout(150);
    await page.locator('#loreCharViewSeg [data-lview="cards"]').click();
    await page.waitForTimeout(200);
    ok("次要角色卡片视图可切换", await page.locator("#loreList .lore-card").first().isVisible());
    await page.locator('#loreTabs [data-ltab="entries"]').click();
    await page.waitForTimeout(200);
    ok("世界观左侧分类书架显示", await page.locator("#loreShelf").isVisible());
    await page.locator("#btnLoreAdd").click();
    await page.waitForTimeout(150);
    await page.locator("#btnLoreAdd").click();
    await page.waitForTimeout(150);
    await page.locator("#btnLoreCloseEditor").click();
    await page.waitForTimeout(350);
    {
      const cards = page.locator("#loreList .lore-card");
      const b1 = await cards.nth(0).boundingBox();
      const b2 = await cards.nth(1).boundingBox();
      const firstId = await cards.nth(0).getAttribute("data-lid");
      await page.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2);
      await page.mouse.down();
      await page.mouse.move(b1.x + b1.width / 2 + 12, b1.y + b1.height / 2 + 6, { steps: 3 });
      await page.waitForTimeout(80);
      ok("拖拽时生成浮空克隆体与虚线占位", (await page.locator(".lore-drag-ghost").count()) === 1 && (await page.locator(".drag-placeholder").count()) === 1);
      await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2, { steps: 12 });
      await page.waitForTimeout(200);
      await page.mouse.up();
      await page.waitForTimeout(900);
      ok("松手后克隆体飞回并被移除", (await page.locator(".lore-drag-ghost").count()) === 0 && (await page.locator(".drag-placeholder").count()) === 0);
      const secondId = await page.locator("#loreList .lore-card").nth(1).getAttribute("data-lid");
      ok("拖拽后卡片顺序已交换", secondId === firstId);
    }
    await page.locator('#loreTabs [data-ltab="outlines"]').click();
    await page.waitForTimeout(200);
    ok("横向时间线在时间线标签显示", await page.locator("#loreTimelineStrip").isVisible());
    await page.locator("#btnLoreAdd").click();
    await page.waitForTimeout(200);
    await page.locator("#lfFore").fill("水神流伏笔");
    await page.waitForTimeout(150);
    ok("大纲伏笔标记显示", (await page.locator("#loreList .lore-card").first().textContent()).includes("水神流伏笔"));
    await page.locator("#btnLoreSync").click();
    await page.waitForTimeout(200);
    ok("设定同步导出菜单打开", await page.locator("#menu").isVisible());
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);

    /* ---- 5d. 设定多作品：切换器 / 新建 / 切换 / 数据隔离 ---- */
    ok("设定作品切换器显示", await page.locator("#loreWorkSwitch").isVisible());
    const workName1 = ((await page.locator("#loreWorkName").textContent()) || "").trim();
    ok("默认作品名显示", workName1.length > 0, workName1);
    await page.locator("#loreWorkSwitch").click();
    await page.waitForTimeout(250);
    ok("作品菜单打开", await page.locator("#menu").isVisible());
    await page.locator("#menu button").filter({ hasText: "新建作品" }).first().click();
    await page.waitForTimeout(300);
    ok("新建作品输入弹窗打开", await page.locator("#textPrompt").isVisible());
    await page.fill("#tpInput", "第二部设定");
    await page.locator("#tpOk").click();
    await page.waitForTimeout(850);
    ok("新作品成为当前作品", ((await page.locator("#loreWorkName").textContent()) || "").trim() === "第二部设定");
    ok("新作品角色为空（数据隔离）", ((await page.locator("#loreCntChar").textContent()) || "").trim() === "0");
    await page.locator("#loreWorkSwitch").click();
    await page.waitForTimeout(250);
    await page.locator("#menu button").filter({ hasText: workName1 }).first().click();
    await page.waitForTimeout(850);
    ok("切回原作品恢复数据",
      ((await page.locator("#loreWorkName").textContent()) || "").trim() === workName1 &&
      Number(((await page.locator("#loreCntChar").textContent()) || "0").trim()) >= 2);
    ok("后端已保存多作品 v2", await page.evaluate(async () => {
      const r = await fetch("/api/lore");
      const j = await r.json();
      return !!(j && j.ok && j.lore && j.lore.v === 2 && Array.isArray(j.lore.works) && j.lore.works.length >= 2);
    }));

    /* ---- 5e. 拖放导入：.txt 拖进窗口 → 新标签打开 ---- */
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(["拖放导入的正文内容"], "拖放测试.txt", { type: "text/plain" }));
      window.dispatchEvent(new DragEvent("dragenter", { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(300);
    ok("拖入文件显示全屏提示", await page.evaluate(() => document.querySelector("#dropHint").classList.contains("show")));
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(["拖放导入的正文内容"], "拖放测试.txt", { type: "text/plain" }));
      window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(800);
    ok("拖放文件导入为新标签", await page.evaluate(() =>
      document.body.dataset.mode === "daily" &&
      Array.from(document.querySelectorAll("#view-daily .tab")).some(t => t.textContent.includes("拖放测试"))));
    ok("拖放内容已载入编辑器", ((await page.locator("#dailyEditor .cm-content").textContent()) || "").includes("拖放导入的正文内容"));

    // 侧栏收起动画（不报错即可）
    await page.locator("#railfold").click();
    await page.waitForTimeout(350);
    ok("侧栏可收起", await page.evaluate(() => document.querySelector(".shell").classList.contains("compact")));

    /* ---- 6. 全程无 JS 异常 ---- */
    ok("全程无 JS 异常", jsErrors.length === 0, jsErrors.slice(0, 3).join(" | "));
    if (badResponses.length) {
      console.log("  提示：出现以下 4xx 响应（前端有降级处理，不计为失败）：");
      for (const b of [...new Set(badResponses)]) console.log("    " + b);
    }
  } finally {
    await browser.close();
    await server.close();
  }

  console.log(`\n通过 ${passed} 项，失败 ${failures.length} 项`);
  if (failures.length) {
    console.error("\n失败项：");
    for (const f of failures) console.error("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("测试崩溃：", e);
  process.exit(2);
});
