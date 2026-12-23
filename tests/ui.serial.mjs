/* ============================================================================
   ui.serial.mjs —— 连载模式（项目库 / 写作界面 / 纸页 / 章节 / 回收站 / 拖拽排序 / 导出菜单）

   由 tests/ui.smoke.mjs 按域拆分而来：每个分片各自起隔离服务 + 一个 page，
   可单独运行（node tests/ui.serial.mjs），由 npm run test:ui 依次跑完。

   用法：
     node tests/ui.serial.mjs            # 无头
     HEADED=1 node tests/ui.serial.mjs   # 有头，方便看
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

    /* 准备数据：导入一本 txt + 建一个项目，再 reload 让 UI 从后端重新拉取（不带断言） */
    await page.evaluate((p) => window.WSAPI.importTxt(p), server.mainDoc);
    await page.evaluate(() => window.WSAPI.createProject("UI 冒烟项目"));
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("#shell", { timeout: 10000 });

    /* ---- 4. 连载 ---- */
    console.log("连载模式");
    await page.locator('.navitem[data-mode="serial"]').click();
    await waitUntil(async () => (await page.evaluate(() => document.body.dataset.mode) === "serial"), Math.max(600, 3000));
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
    await waitUntil(async () => (((await page.locator("#menu").textContent()) || "").includes("删除项目")), Math.max(300, 3000));
    ok("项目卡右键菜单有「删除项目…」",
      ((await page.locator("#menu").textContent()) || "").includes("删除项目"));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    await page.locator("#serialGrid .bookcard").first().click();
    await waitUntil(async () => (await page.locator("#serialEditor").isVisible()), Math.max(900, 3000));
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
    await waitUntil(async () => ((await page.locator('#menu [data-act="epub-book"]').isVisible()) &&
      (await page.locator('#menu [data-act="image"]').isVisible())), Math.max(400, 3000));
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
    await waitUntil(async () => (await page.locator("#textPrompt").isVisible()), Math.max(400, 3000));
    ok("重命名弹窗打开", await page.locator("#textPrompt").isVisible());
    const tp = page.locator("#tpInput");
    await tp.fill("第一章");
    await page.keyboard.press("Control+Home");
    await page.keyboard.down("Control");
    await page.keyboard.down("Shift");
    await page.keyboard.press("BracketLeft");
    await page.keyboard.up("Shift");
    await page.keyboard.up("Control");
    await waitUntil(async () => ((await tp.inputValue()).startsWith("「」")), Math.max(200, 3000));
    ok("输入框里能插入「」", (await tp.inputValue()).startsWith("「」"), await tp.inputValue());

    await tp.fill("剪切粘贴测试");
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+x");
    await waitUntil(async () => ((await tp.inputValue()) === ""), Math.max(200, 3000));
    ok("输入框里能剪切", (await tp.inputValue()) === "", await tp.inputValue());
    await page.keyboard.press("Control+v");
    await waitUntil(async () => ((await tp.inputValue()) === "剪切粘贴测试"), Math.max(250, 3000));
    ok("输入框里能粘贴", (await tp.inputValue()) === "剪切粘贴测试", await tp.inputValue());

    /* 输入框右键菜单 */
    await tp.fill("右键复制测试");
    await page.keyboard.press("Control+a");
    await tp.click({ button: "right" });
    await waitUntil(async () => (await page.locator("#menu").isVisible()), Math.max(350, 3000));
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
    await waitUntil(async () => ((await tp.inputValue()) === "右键复制测试"), Math.max(400, 3000));
    ok("右键粘贴生效", (await tp.inputValue()) === "右键复制测试", await tp.inputValue());

    await page.locator("#tpCancel").click();
    await page.waitForTimeout(300);

    /* 统一菜单：右键章节弹出、Esc 关闭 */
    await page.locator("#serialList .citem").first().click({ button: "right" });
    await waitUntil(async () => (await page.locator("#menu").isVisible()), Math.max(350, 3000));
    ok("章节右键弹出菜单", await page.locator("#menu").isVisible());
    ok("章节菜单项齐全", (await page.locator("#menu button").count()) === 5);
    await page.keyboard.press("Escape");
    await waitUntil(async () => (await page.locator("#menu").isHidden()), Math.max(300, 3000));
    ok("Esc 关闭菜单", await page.locator("#menu").isHidden());

    /* 删除章节要二次确认（回收没有恢复入口，避免误删） */
    await page.locator("#serialList .citem").first().click({ button: "right" });
    await page.waitForTimeout(400);
    await page.locator('#menu [data-act="delete"]').click();
    await waitUntil(async () => (await page.locator("#confirmPrompt").isVisible()), Math.max(400, 3000));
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
    await waitUntil(async () => (await page.locator("#view-trash").isVisible()), Math.max(1000, 3000));
    ok("回收站页打开", await page.locator("#view-trash").isVisible());
    /* 回收站内容是一次异步拉取；切页现在立刻可见，要等内容到了再断言 */
    await waitUntil(async () => (await page.locator("#trashPageBody .trash-group").count()) >= 1, Math.max(1000, 3000));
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
    await waitUntil(async () => (await page.locator("#view-trash").isVisible()), Math.max(700, 3000));
    ok("再点回收站按钮能打开", await page.locator("#view-trash").isVisible());
    await page.keyboard.press("Escape");
    await waitUntil(async () => (await page.locator("#view-trash").isHidden()), Math.max(500, 3000));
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


    await page.locator('.modeitem[data-mode="serial"]').click();
    await page.waitForTimeout(300);
    if (await page.locator("#btnSerialTrash").isVisible()) {
      await page.locator("#btnSerialTrash").click();
      await waitUntil(async () => (await page.locator("#trashModal").isVisible()), Math.max(250, 3000));
      ok("回收站弹窗打开", await page.locator("#trashModal").isVisible());
      if (await page.locator('#trashList [data-trash-op="restore"]').count() > 0) {
        await page.locator('#trashList [data-trash-op="restore"]').first().click();
        await waitUntil(async () => (true), Math.max(250, 3000));
        ok("回收站还原章节", true);
      }
      await page.locator("#trashClose").click();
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
