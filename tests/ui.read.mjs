/* ============================================================================
   ui.read.mjs —— 阅读模式（书库搜索 / 阅读器 / 翻页 / 目录 / 阅读记忆 / 全库搜索 / 阅读设置）

   由 tests/ui.smoke.mjs 按域拆分而来：每个分片各自起隔离服务 + 一个 page，
   可单独运行（node tests/ui.read.mjs），由 npm run test:ui 依次跑完。

   用法：
     node tests/ui.read.mjs            # 无头
     HEADED=1 node tests/ui.read.mjs   # 有头，方便看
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
    await page.goto(server.base + "/index.html", { waitUntil: "load" });
    await page.waitForSelector("#shell", { timeout: 10000 });
    await page.waitForFunction(() => {
      const v = document.querySelector("#bootVeil");
      return !v || v.hidden;
    }, null, { timeout: 6000 });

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
    await waitUntil(async () => (await page.evaluate(() => document.body.dataset.mode) === "read"), Math.max(600, 3000));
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
    await waitUntil(async () => ((await page.locator("#thumbgrid .bookcard").count()) === 1 &&
      (await page.locator("#libHits").isHidden()) && libSearchReqs === 0), Math.max(600, 3000));
    ok("搜书名只过滤书卡，不自动出正文命中",
      (await page.locator("#thumbgrid .bookcard").count()) === 1 &&
      (await page.locator("#libHits").isHidden()) && libSearchReqs === 0,
      `cards=${await page.locator("#thumbgrid .bookcard").count()} hitsHidden=${await page.locator("#libHits").isHidden()} req=${libSearchReqs}`);
    page.off("request", onLibReq);

    // 书库正文搜索：点「搜正文」→ 命中 → 点结果直接进对应章节
    await page.fill("#libSearch", "正文");
    await waitUntil(async () => (((await page.locator("#thumbgrid").textContent()) || "").includes("搜正文")), Math.max(400, 3000));
    ok("书名没匹配时提示去点「搜正文」",
      ((await page.locator("#thumbgrid").textContent()) || "").includes("搜正文"));
    await page.locator("#btnLibFulltext").click();
    await waitUntil(async () => ((await page.locator("#libHits .libhit").count()) >= 1), Math.max(800, 3000));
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
    await waitUntil(async () => (await page.locator("#libHits").isHidden()), Math.max(300, 3000));
    ok("改搜索词后旧正文命中收起", await page.locator("#libHits").isHidden());

    // 打开书
    await page.locator("#thumbgrid .bookcard").first().click();
    await waitUntil(async () => (await page.locator("#readerView").isVisible()), Math.max(700, 3000));
    ok("阅读器打开", await page.locator("#readerView").isVisible());
    ok("阅读器章末卡片显示", await page.locator("#chapEnd").isVisible());
    ok("书名已填充", (await page.locator("#rbName").textContent()).trim().length > 0);

    /* 阅读器查找：正文高亮 + 只读（替换行收起，不再出现“改了其实没落盘”） */
    await page.locator("#btnNext").click();          /* 序章是空的，翻到有正文的一章 */
    await page.waitForTimeout(600);
    await page.locator("#rtitle").click();
    await page.keyboard.press("Control+f");
    await waitUntil(async () => (!(await page.locator("#fbReplaceAll").isVisible())), Math.max(300, 3000));
    ok("阅读模式隐藏替换行", !(await page.locator("#fbReplaceAll").isVisible()));
    await page.fill("#fbFind", "正文");
    await waitUntil(async () => ((await page.locator("#rtext mark.find-hit").count()) > 0), Math.max(500, 3000));
    ok("阅读器正文有高亮", (await page.locator("#rtext mark.find-hit").count()) > 0);
    await page.locator("#fbNext").click();
    await waitUntil(async () => ((await page.locator("#rtext mark.find-hit.cur").count()) === 1), Math.max(300, 3000));
    ok("阅读器下一处可定位", (await page.locator("#rtext mark.find-hit.cur").count()) === 1);

    /* 切章后正文重建，查找必须跟着重建（旧 mark 已随 innerHTML 消失） */
    await page.locator("#btnNext").click();
    await waitUntil(async () => ((await page.locator("#rtext mark.find-hit").count()) > 0), Math.max(900, 3000));
    ok("切章后查找自动重建", (await page.locator("#rtext mark.find-hit").count()) > 0);
    await page.locator("#fbNext").click();
    await waitUntil(async () => ((await page.locator("#rtext mark.find-hit.cur").count()) === 1), Math.max(300, 3000));
    ok("切章后仍能定位", (await page.locator("#rtext mark.find-hit.cur").count()) === 1);
    await page.locator("#fbClose").click();
    await waitUntil(async () => ((await page.locator("#rtext mark.find-hit").count()) === 0), Math.max(350, 3000));
    ok("关查找后正文恢复", (await page.locator("#rtext mark.find-hit").count()) === 0);

    // 书签：顶栏按钮，必须在目录抽屉打开之前点（抽屉会盖住顶栏）
    await page.locator("#btnBookmark").click();
    await waitUntil(async () => (await page.locator("#bmList .bm-item").count() === 1), Math.max(250, 3000));
    ok("书签已添加", await page.locator("#bmList .bm-item").count() === 1);

    // 翻页模式
    await page.locator("#btnReadMode").click();
    await waitUntil(async () => (await page.evaluate(() => document.body.classList.contains("read-paged"))), Math.max(500, 3000));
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
    await waitUntil(async () => (await page.evaluate(() => document.body.classList.contains("pure-read"))), Math.max(500, 3000));
    ok("纯净模式进入", await page.evaluate(() => document.body.classList.contains("pure-read")));
    await page.locator("#pureExit").click();
    await waitUntil(async () => (!(await page.evaluate(() => document.body.classList.contains("pure-read")))), Math.max(400, 3000));
    ok("纯净模式退出",
      !(await page.evaluate(() => document.body.classList.contains("pure-read"))));

    // 最后再开目录抽屉（展开后会覆盖顶栏按钮）
    await page.locator("#btnToggleSide").click();
    await waitUntil(async () => (await page.locator("#readerDrawer").isVisible()), Math.max(400, 3000));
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
    await waitUntil(async () => (await page.evaluate(() => document.body.classList.contains("read-paged"))), Math.max(1800, 3000));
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
    await waitUntil(async () => (await page.locator("#findbar").isVisible()), Math.max(350, 3000));
    ok("阅读查找栏打开", await page.locator("#findbar").isVisible());
    ok("默认选中本章",
      await page.locator("#fbScopeChapter").evaluate((el) => el.classList.contains("on")));
    await page.locator("#fbScopeLibrary").click();
    await waitUntil(async () => (await page.locator("#fbScopeLibrary").evaluate((el) => el.classList.contains("on"))), Math.max(300, 3000));
    ok("切到全库",
      await page.locator("#fbScopeLibrary").evaluate((el) => el.classList.contains("on")));
    ok("全库模式输入框提示改为键盘选结果",
      ((await page.locator("#fbFind").getAttribute("placeholder")) || "").includes("选择结果"));
    await page.fill("#fbFind", "正文");
    await waitUntil(async () => ((await page.locator("#fbResults .libhit").count()) >= 1), Math.max(900, 3000));
    ok("全库结果出现", (await page.locator("#fbResults .libhit").count()) >= 1);
    const libHead0 = (await page.locator("#fbResults .lh-head").textContent()) || "";
    ok("全库结果表头分「其他书」（当前书无命中）",
      libHead0.includes("其他书") && !libHead0.includes("当前书"), libHead0);
    await page.locator("#fbFind").focus();
    await page.keyboard.press("ArrowDown");
    await waitUntil(async () => ((await page.locator("#fbResults .libhit.sel").count()) === 1), Math.max(150, 3000));
    ok("全库结果 ↓ 选中第一项", (await page.locator("#fbResults .libhit.sel").count()) === 1);
    await page.keyboard.press("Enter");
    await waitUntil(async () => ((await page.locator("#rbName").textContent()).includes("main")), Math.max(1400, 3000));
    ok("Enter 打开选中的全库结果",
      (await page.locator("#rbName").textContent()).includes("main"),
      await page.locator("#rbName").textContent());
    ok("跳转后正文有高亮", (await page.locator("#rtext mark.find-hit").count()) >= 1);
    await page.locator("#fbScopeChapter").click();
    await waitUntil(async () => (await page.locator("#fbResults").isHidden()), Math.max(300, 3000));
    ok("切回本章隐藏结果", await page.locator("#fbResults").isHidden());
    await page.locator("#fbClose").click();
    await page.waitForTimeout(300);


    await page.locator('.modeitem[data-mode="read"]').click();
    await waitUntil(async () => (await page.locator("#btnHelp").isVisible()), Math.max(300, 3000));
    ok("阅读模式下侧栏「帮助」仍可见", await page.locator("#btnHelp").isVisible());
    if (await page.locator("#btnReadTypo").isVisible()) {
      await page.locator("#btnReadTypo").click();
      await page.waitForTimeout(150);
      await page.locator("#readFontSelect").selectOption("serif");
      await waitUntil(async () => ((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-font"))).includes("serif")), Math.max(150, 3000));
      ok("阅读字体切换生效", (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-font"))).includes("serif"));
      await page.locator("#readFontSize").fill("24");
      await page.locator("#readFontSize").dispatchEvent("input");
      await waitUntil(async () => ((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-font-size").trim())) === "24px"), Math.max(100, 3000));
      ok("阅读字号滑块生效", (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-font-size").trim())) === "24px");
      await page.locator("#readLineWidth").fill("30");
      await page.locator("#readLineWidth").dispatchEvent("input");
      await waitUntil(async () => ((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-width").trim())) === "772px"), Math.max(100, 3000));
      ok("阅读字数滑块生效", (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-width").trim())) === "772px");
      await page.locator('.rb-tools .tbtn[data-bg="ember"]').click();
      await waitUntil(async () => ((await page.evaluate(() => document.querySelector("#readerView").dataset.bg)) === "ember"), Math.max(100, 3000));
      ok("阅读暖褐底色生效", (await page.evaluate(() => document.querySelector("#readerView").dataset.bg)) === "ember");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(100);
    }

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
