/* ============================================================================
   ui.lore.mjs —— 设定模式（星图 / 卡片 / 词条 / 时间轴 / 多作品隔离）

   由 tests/ui.smoke.mjs 按域拆分而来：每个分片各自起隔离服务 + 一个 page，
   可单独运行（node tests/ui.lore.mjs），由 npm run test:ui 依次跑完。

   用法：
     node tests/ui.lore.mjs            # 无头
     HEADED=1 node tests/ui.lore.mjs   # 有头，方便看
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

    /* ---- 5c. 第四视图：设定集 / 关系星图为主 / 隐藏写作底栏 ---- */
    await page.locator('.modeitem[data-mode="lore"]').click();
    await waitUntil(async () => (await page.locator("#view-lore").isVisible()), Math.max(350, 3000));
    ok("设定模式视图打开", await page.locator("#view-lore").isVisible());
    ok("设定模式侧栏「帮助」仍可见", await page.locator("#btnHelp").isVisible());
    ok("设定模式隐藏写作底栏", await page.locator(".bottomtools").isHidden());
    ok("角色默认进入关系星图", await page.locator("#loreGraphWrap").isVisible());
    await page.locator("#btnLoreAdd").click();
    await page.waitForTimeout(200);
    await page.locator("#lfName").fill("沈知微");
    await waitUntil(async () => ((await page.locator("#loreGraphNodes .lg-node").first().textContent()).includes("沈知微")), Math.max(150, 3000));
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
    await waitUntil(async () => ((await page.locator("#loreGraphNodes .lg-node").count()) === 1 &&
      ((await page.locator("#loreGraphNodes .lg-node").first().textContent()) || "").includes("顾清和")), Math.max(260, 3000));
    ok("设定搜索支持拼音首字母",
      (await page.locator("#loreGraphNodes .lg-node").count()) === 1 &&
      ((await page.locator("#loreGraphNodes .lg-node").first().textContent()) || "").includes("顾清和"));
    await page.fill("#loreSearch", "");
    await page.waitForTimeout(260);
    await page.locator('#loreEditorForm [data-focus-field="hiddenNotes"]').click();
    await waitUntil(async () => (await page.locator("#loreFocusModal").isVisible()), Math.max(150, 3000));
    ok("设定专注编辑弹窗打开", await page.locator("#loreFocusModal").isVisible());
    await page.locator("#loreFocusDone").click();
    await page.waitForTimeout(150);
    await page.locator('#loreCharViewSeg [data-lview="cards"]').click();
    await waitUntil(async () => (await page.locator("#loreList .lore-card").first().isVisible()), Math.max(200, 3000));
    ok("次要角色卡片视图可切换", await page.locator("#loreList .lore-card").first().isVisible());
    await page.locator('#loreTabs [data-ltab="entries"]').click();
    await waitUntil(async () => (await page.locator("#loreShelf").isVisible()), Math.max(200, 3000));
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
      await waitUntil(async () => ((await page.locator(".lore-drag-ghost").count()) === 1 && (await page.locator(".drag-placeholder").count()) === 1), Math.max(80, 3000));
      ok("拖拽时生成浮空克隆体与虚线占位", (await page.locator(".lore-drag-ghost").count()) === 1 && (await page.locator(".drag-placeholder").count()) === 1);
      await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2, { steps: 12 });
      await page.waitForTimeout(200);
      await page.mouse.up();
      await waitUntil(async () => ((await page.locator(".lore-drag-ghost").count()) === 0 && (await page.locator(".drag-placeholder").count()) === 0), Math.max(900, 3000));
      ok("松手后克隆体飞回并被移除", (await page.locator(".lore-drag-ghost").count()) === 0 && (await page.locator(".drag-placeholder").count()) === 0);
      const secondId = await page.locator("#loreList .lore-card").nth(1).getAttribute("data-lid");
      ok("拖拽后卡片顺序已交换", secondId === firstId);
    }
    await page.locator('#loreTabs [data-ltab="outlines"]').click();
    await waitUntil(async () => (await page.locator("#loreTimelineStrip").isVisible()), Math.max(200, 3000));
    ok("横向时间线在时间线标签显示", await page.locator("#loreTimelineStrip").isVisible());
    await page.locator("#btnLoreAdd").click();
    await page.waitForTimeout(200);
    await page.locator("#lfFore").fill("水神流伏笔");
    await waitUntil(async () => ((await page.locator("#loreList .lore-card").first().textContent()).includes("水神流伏笔")), Math.max(150, 3000));
    ok("大纲伏笔标记显示", (await page.locator("#loreList .lore-card").first().textContent()).includes("水神流伏笔"));
    await page.locator("#btnLoreSync").click();
    await waitUntil(async () => (await page.locator("#menu").isVisible()), Math.max(200, 3000));
    ok("设定同步导出菜单打开", await page.locator("#menu").isVisible());
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);

    /* ---- 剧情时间线（第四视图）：右键新建 / 右键删除 / 纪年设置 ---- */
    await page.locator('#loreTabs [data-ltab="timeline"]').click();
    await waitUntil(async () => (await page.locator("#stCanvas").isVisible()), Math.max(250, 3000));
    ok("时间线视图打开", await page.locator("#stCanvas").isVisible());
    ok("时间线工具条显示纪年", ((await page.locator("#stName").textContent()) || "").trim().length > 0);
    const tlBefore = await page.locator("#stCanvas .st-card").count();
    const tlBox = await page.locator("#stCanvas").boundingBox();
    await page.mouse.click(tlBox.x + 24, tlBox.y + 24, { button: "right" });
    await waitUntil(async () => (await page.locator("#menu").isVisible()), Math.max(200, 3000));
    ok("时间线右键空白弹出菜单", await page.locator("#menu").isVisible());
    ok("右键菜单有「在此新建时间点」", (await page.locator("#menu button").filter({ hasText: "在此新建时间点" }).count()) === 1);
    await page.locator("#menu button").filter({ hasText: "在此新建时间点" }).first().click();
    await waitUntil(async () => (await page.locator("#stCanvas .st-card").count()) === tlBefore + 1, Math.max(350, 3000));
    ok("右键新建时间点成功", (await page.locator("#stCanvas .st-card").count()) === tlBefore + 1);
    await page.locator("#stCanvas .st-card").first().click({ button: "right" });
    await waitUntil(async () => (await page.locator("#menu").isVisible()), Math.max(200, 3000));
    ok("右键节点弹出菜单（含删除）", (await page.locator("#menu button").filter({ hasText: "删除这个" }).count()) >= 1);
    await page.locator("#menu button").filter({ hasText: "删除这个" }).first().click();
    await waitUntil(async () => (await page.locator("#confirmPrompt").isVisible()), Math.max(200, 3000));
    await page.locator("#cfOk").click();
    await waitUntil(async () => (await page.locator("#stCanvas .st-card").count()) === tlBefore, Math.max(500, 3000));
    ok("右键删除节点成功", (await page.locator("#stCanvas .st-card").count()) === tlBefore);
    await page.locator("#stSettings").click();
    await waitUntil(async () => (await page.locator("#stCalendar").isVisible()), Math.max(200, 3000));
    ok("纪年设置弹窗打开", await page.locator("#stCalendar").isVisible());
    await page.locator("#stCalCancel").click();
    await page.waitForTimeout(200);


    /* ---- 5d. 设定多作品：切换器 / 新建 / 切换 / 数据隔离 ---- */
    ok("设定作品切换器显示", await page.locator("#loreWorkSwitch").isVisible());
    const workName1 = ((await page.locator("#loreWorkName").textContent()) || "").trim();
    ok("默认作品名显示", workName1.length > 0, workName1);
    await page.locator("#loreWorkSwitch").click();
    await waitUntil(async () => (await page.locator("#menu").isVisible()), Math.max(250, 3000));
    ok("作品菜单打开", await page.locator("#menu").isVisible());
    await page.locator("#menu button").filter({ hasText: "新建作品" }).first().click();
    await waitUntil(async () => (await page.locator("#textPrompt").isVisible()), Math.max(300, 3000));
    ok("新建作品输入弹窗打开", await page.locator("#textPrompt").isVisible());
    await page.fill("#tpInput", "第二部设定");
    await page.locator("#tpOk").click();
    await waitUntil(async () => (((await page.locator("#loreWorkName").textContent()) || "").trim() === "第二部设定"), Math.max(850, 3000));
    ok("新作品成为当前作品", ((await page.locator("#loreWorkName").textContent()) || "").trim() === "第二部设定");
    ok("新作品角色为空（数据隔离）", ((await page.locator("#loreCntChar").textContent()) || "").trim() === "0");
    await page.locator("#loreWorkSwitch").click();
    await page.waitForTimeout(250);
    await page.locator("#menu button").filter({ hasText: workName1 }).first().click();
    await waitUntil(async () => (((await page.locator("#loreWorkName").textContent()) || "").trim() === workName1 &&
      Number(((await page.locator("#loreCntChar").textContent()) || "0").trim()) >= 2), Math.max(850, 3000));
    ok("切回原作品恢复数据",
      ((await page.locator("#loreWorkName").textContent()) || "").trim() === workName1 &&
      Number(((await page.locator("#loreCntChar").textContent()) || "0").trim()) >= 2);
    const loreV2Saved = () => page.evaluate(async () => {
      const r = await fetch("/api/lore");
      const j = await r.json();
      return !!(j && j.ok && j.lore && j.lore.v === 2 && Array.isArray(j.lore.works) && j.lore.works.length >= 2);
    });
    await waitUntil(loreV2Saved, 4000);
    ok("后端已保存多作品 v2", await loreV2Saved());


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
