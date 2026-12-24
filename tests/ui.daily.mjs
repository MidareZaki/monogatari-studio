/* ============================================================================
   ui.daily.mjs —— 日常模式（标签 / 查找 / 历史 / 文件菜单 / 校对 / 排版 / 速查 / 灵感 / 拖放 / 侧栏）

   由 tests/ui.smoke.mjs 按域拆分而来：每个分片各自起隔离服务 + 一个 page，
   可单独运行（node tests/ui.daily.mjs），由 npm run test:ui 依次跑完。

   用法：
     node tests/ui.daily.mjs            # 无头
     HEADED=1 node tests/ui.daily.mjs   # 有头，方便看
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
    ok("底部工具栏按 编辑/检查/资料/工具/文件 分组，查找/历史/专注仍在工具栏",
      (await page.locator(".bottomtools #btnFind").count()) === 1 &&
      (await page.locator(".bottomtools #btnHistory").count()) === 1 &&
      (await page.locator(".bottomtools #btnFocus").count()) === 1 &&
      (await page.locator("#titlebar #btnFind, #titlebar #btnHistory, #titlebar #btnFocus").count()) === 0 &&
      await page.evaluate(() => {
        const groups = Array.from(document.querySelectorAll(".bottomtools .bt-group")).map((g) => g.dataset.group).join(",");
        return groups === "edit,style,check,file,more" &&
          !!document.querySelector('.bottomtools .bt-group[data-group="check"] #btnFind') &&
          !!document.querySelector("#btnMoreTools") &&
          !!document.querySelector(".bottomtools .bt-extra #btnHistory") &&
          !!document.querySelector(".bottomtools .bt-extra #btnFocus");
      }));
    ok("侧栏页面组只剩四个模式",
      (await page.locator("#nav .modeitem").count()) === 4 &&
      (await page.locator("#nav #btnFind, #nav #btnHistory, #nav #btnFocus").count()) === 0);
    ok("侧栏模式顺序为 阅读 / 日常 / 连载 / 设定",
      (await page.evaluate(() =>
        Array.from(document.querySelectorAll("#nav .modeitem")).map((b) => b.dataset.mode).join(",")
      )) === "read,daily,serial,lore");
    await page.locator("#btnFind").click();
    await waitUntil(async () => (await page.locator("#findbar").isVisible()), Math.max(320, 3000));
    ok("工具栏查找按钮可打开查找栏", await page.locator("#findbar").isVisible());
    await page.locator("#btnFind").click();
    await waitUntil(async () => (await page.locator("#findbar").isHidden()), Math.max(380, 3000));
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
    await waitUntil(async () => ((await page.locator("#stSave").textContent()).trim() === "未保存"), Math.max(400, 3000));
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
    await waitUntil(async () => (!((await page.locator("#stSave").textContent()) || "").includes("未保存")), Math.max(300, 3000));
    ok("flush 后状态不再是未保存",
      !((await page.locator("#stSave").textContent()) || "").includes("未保存"),
      await page.locator("#stSave").textContent());
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(300);

    /* 查找：计数 + 逐处跳转 + 全部替换（曾经的 bug：上一处/下一处只重算数字不跳） */
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+f");
    await waitUntil(async () => (await page.locator("#findbar").isVisible()), Math.max(250, 3000));
    ok("Ctrl+F 打开查找栏", await page.locator("#findbar").isVisible());
    await page.fill("#fbFind", "正文");
    await waitUntil(async () => ((await page.textContent("#fbCount")).trim().startsWith("2")), Math.max(450, 3000));
    ok("查找计数正确", (await page.textContent("#fbCount")).trim().startsWith("2"), await page.textContent("#fbCount"));
    await page.locator("#fbNext").click();
    await waitUntil(async () => ((await page.textContent("#fbCount")).trim().startsWith("1 /")), Math.max(200, 3000));
    ok("下一处会真的跳过去", (await page.textContent("#fbCount")).trim().startsWith("1 /"));
    ok("命中处被选中", (await page.evaluate(() => window.getSelection().toString())) === "正文");
    await page.locator("#fbPrev").click();
    await waitUntil(async () => ((await page.textContent("#fbCount")).trim().startsWith("2 /")), Math.max(200, 3000));
    ok("上一处能回退", (await page.textContent("#fbCount")).trim().startsWith("2 /"));
    await page.locator("#fbClose").click();
    await waitUntil(async () => ((await page.locator("#dailyEditor .cm-searchMatch").count()) === 0), Math.max(350, 3000));
    ok("关闭查找后无高亮残留", (await page.locator("#dailyEditor .cm-searchMatch").count()) === 0);

    /* 统一菜单：按钮下拉、点外面关闭（在 115% 界面缩放下验证向上展开且完整可见） */
    await page.evaluate(() => { document.body.style.zoom = "1.15"; });
    await page.waitForTimeout(120);
    await page.locator(".js-filemenu").first().click();
    await waitUntil(async () => (await page.locator("#menu").isVisible()), Math.max(300, 3000));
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
    await waitUntil(async () => (await page.locator("#menu").isHidden()), Math.max(300, 3000));
    ok("点外面关闭菜单", await page.locator("#menu").isHidden());
    await page.evaluate(() => { document.body.style.zoom = ""; });

    // 新建标签
    await page.locator("#view-daily .tab.plus").click();
    await waitUntil(async () => (await page.locator("#view-daily .tab:not(.plus)").count() >= 1), Math.max(300, 3000));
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
    /* 每个标签各自的撤销栈：切走再切回后 Ctrl+Z 只撤本标签的输入 */
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(250);
    const afterUndo = await page.evaluate(() =>
      document.querySelector("#dailyEditor .cm-content").textContent);
    ok("切回标签后撤销栈独立（撤销只撤本标签的输入）", !afterUndo.includes("BBB"), afterUndo.slice(0, 60));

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
    await page.evaluate(() => document.querySelector("#btnHistory").click());
    await waitUntil(async () => ((await page.locator("#histList .hist-item").count()) >= 2), Math.max(700, 3000));
    ok("历史快照存在", (await page.locator("#histList .hist-item").count()) >= 2);
    await page.locator("#histList .hist-item").first().click();
    await page.locator("#histRestore").click();
    await page.waitForTimeout(800);
    const histText = await page.evaluate(() =>
      document.querySelector("#dailyEditor .cm-content").textContent);
    ok("历史恢复生效", histText.includes("历史甲") && !histText.includes("历史乙"));
    await waitUntil(async () => (await page.locator("#historyDrawer").isHidden()), Math.max(350, 3000));
    ok("恢复后抽屉自动关闭", await page.locator("#historyDrawer").isHidden());


    /* ---- 5b. 新功能回归：校对 / 历史对比 / 阅读字体 / 回收站 ---- */
    await page.locator('.modeitem[data-mode="daily"]').click();
    await page.waitForTimeout(250);
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+a");
    await page.keyboard.type("即然如此，即然如此，的的，你好,");
    await page.evaluate(() => document.querySelector("#btnTypoCheck").click());
    await waitUntil(async () => (await page.locator("#typoModal").isVisible()), Math.max(200, 3000));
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
    await waitUntil(async () => ((await page.locator("#typoList .trash-item").count()) === beforeIgn - 1), Math.max(150, 3000));
    ok("点「忽略」后该条不再列出",
      (await page.locator("#typoList .trash-item").count()) === beforeIgn - 1);
    ok("忽略后出现「恢复已忽略」按钮", await page.locator("#typoClearIgnore").isVisible());
    await page.locator("#typoClearIgnore").click();
    await waitUntil(async () => ((await page.locator("#typoList .trash-item").count()) === beforeIgn), Math.max(150, 3000));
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
    await page.evaluate(() => document.querySelector("#btnFormatDoc").click());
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
    await page.evaluate(() => document.querySelector("#btnQuickRef").click());
    await waitUntil(async () => (await page.locator("#quickRefDrawer").isVisible()), Math.max(300, 3000));
    ok("点「速查」打开资料速查抽屉", await page.locator("#quickRefDrawer").isVisible());
    await waitUntil(async () => ((await page.locator("#qrList .qr-item").count()) === 3), Math.max(400, 3000));
    ok("速查抽屉列出设定条目",
      (await page.locator("#qrList .qr-item").count()) === 3,
      String(await page.locator("#qrList .qr-item").count()));
    await page.fill("#qrSearch", "沈知微");
    await waitUntil(async () => ((await page.locator("#qrList .qr-item").count()) === 1), Math.max(200, 3000));
    ok("速查能按关键词过滤设定", (await page.locator("#qrList .qr-item").count()) === 1);
    await page.locator("#qrList .qr-item").first().click();
    await page.waitForTimeout(250);
    const qrText = await page.evaluate(() => window.__WS_DEBUG__.daily.state.doc.toString());
    ok("点速查条目把名字插入到光标", qrText.includes("沈知微"), qrText.slice(-30));
    await page.locator("#qrClose").click();
    await waitUntil(async () => (await page.locator("#quickRefDrawer").isHidden()), Math.max(200, 3000));
    ok("速查抽屉可关闭", await page.locator("#quickRefDrawer").isHidden());
    await page.unroute("**/api/lore");

    /* 灵感卡片：添加 / 置顶 / 搜索 / 插入正文 / 删除（挂在 WSLore.ideas） */
    await page.evaluate(() => document.querySelector("#btnIdeas").click());
    await page.waitForSelector("#ideasModal", { state: "visible", timeout: 3000 });
    ok("点「灵感」打开灵感卡片弹层", await page.locator("#ideasModal").isVisible());
    await page.fill("#ideaInput", "雨夜的钟声会倒着走");
    await page.locator("#ideaAdd").click();
    await page.waitForTimeout(200);
    await page.fill("#ideaInput", "沈照第一次听见河底钟声");
    await page.locator("#ideaAdd").click();
    await waitUntil(async () => ((await page.locator("#ideaList .trash-item").count()) === 2), Math.max(250, 3000));
    ok("灵感卡片能添加（列表 2 条）",
      (await page.locator("#ideaList .trash-item").count()) === 2,
      String(await page.locator("#ideaList .trash-item").count()));
    await page.locator("#ideaList .trash-item").first().locator('[data-idea-pin="1"]').click();
    await page.waitForTimeout(200);
    const firstIdea = (await page.locator("#ideaList .trash-item").first().textContent()) || "";
    ok("点「置顶」后该条排到最前", firstIdea.includes("沈照第一次听见河底钟声") && firstIdea.includes("已置顶"), firstIdea.slice(0, 60));
    await page.fill("#ideaSearch", "雨夜");
    await waitUntil(async () => ((await page.locator("#ideaList .trash-item").count()) === 1), Math.max(200, 3000));
    ok("灵感可按关键词搜索", (await page.locator("#ideaList .trash-item").count()) === 1);
    await page.fill("#ideaSearch", "");
    await page.waitForTimeout(150);
    await page.locator("#ideasClose").click();
    await page.waitForTimeout(200);
    await page.locator("#dailyEditor .cm-content").click();
    await page.keyboard.press("Control+End");
    await page.evaluate(() => document.querySelector("#btnIdeas").click());
    await page.waitForTimeout(300);
    await page.locator("#ideaList .trash-item").first().locator('[data-idea-insert="1"]').click();
    await page.waitForTimeout(400);
    const ideaDoc = await page.evaluate(() => window.__WS_DEBUG__.daily.state.doc.toString());
    ok("点「插入」把灵感写进正文", ideaDoc.includes("沈照第一次听见河底钟声"), ideaDoc.slice(-40));
    ok("插入后灵感弹层自动关闭", await page.locator("#ideasModal").isHidden());
    await page.evaluate(() => document.querySelector("#btnIdeas").click());
    await page.waitForTimeout(250);
    const beforeDel = await page.locator("#ideaList .trash-item").count();
    await page.locator("#ideaList .trash-item").first().locator('[data-idea-del="1"]').click();
    await waitUntil(async () => ((await page.locator("#ideaList .trash-item").count()) === beforeDel - 1), Math.max(200, 3000));
    ok("灵感可删除", (await page.locator("#ideaList .trash-item").count()) === beforeDel - 1);
    await page.locator("#ideasClose").click();
    await waitUntil(async () => (await page.locator("#ideasModal").isHidden()), Math.max(200, 3000));
    ok("灵感弹层可关闭", await page.locator("#ideasModal").isHidden());

    await page.evaluate(() => document.querySelector("#btnHistory").click());
    await page.waitForTimeout(350);
    if (await page.locator("#histList .hist-item").count() > 0) {
      await page.locator("#histDiffBtn").click();
      await waitUntil(async () => (await page.locator("#diffModal").isVisible()), Math.max(200, 3000));
      ok("历史对比弹窗打开", await page.locator("#diffModal").isVisible());
      await page.locator("#diffClose").click();
    }
    await page.locator("#historyDrawer .sd-close").click();
    await page.waitForTimeout(300);

    /* ---- 5e. 拖放导入：.txt 拖进窗口 → 新标签打开 ---- */
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(["拖放导入的正文内容"], "拖放测试.txt", { type: "text/plain" }));
      window.dispatchEvent(new DragEvent("dragenter", { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await waitUntil(async () => (await page.evaluate(() => document.querySelector("#dropHint").classList.contains("show"))), Math.max(300, 3000));
    ok("拖入文件显示全屏提示", await page.evaluate(() => document.querySelector("#dropHint").classList.contains("show")));
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(["拖放导入的正文内容"], "拖放测试.txt", { type: "text/plain" }));
      window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await waitUntil(async () => (await page.evaluate(() =>
      document.body.dataset.mode === "daily" &&
      Array.from(document.querySelectorAll("#view-daily .tab")).some(t => t.textContent.includes("拖放测试")))), Math.max(800, 3000));
    ok("拖放文件导入为新标签", await page.evaluate(() =>
      document.body.dataset.mode === "daily" &&
      Array.from(document.querySelectorAll("#view-daily .tab")).some(t => t.textContent.includes("拖放测试"))));
    ok("拖放内容已载入编辑器", ((await page.locator("#dailyEditor .cm-content").textContent()) || "").includes("拖放导入的正文内容"));


    // 侧栏收起动画（不报错即可）
    await page.locator("#railfold").click();
    await waitUntil(async () => (await page.evaluate(() => document.querySelector(".shell").classList.contains("compact"))), Math.max(350, 3000));
    /* S2 · A 布局：日常左区「近期文件」 */
    ok("日常左区有近期文件区", await page.locator("#dailyRecent").isVisible());
    const recentCount = await page.locator("#recentList .recent-item").count();
    ok("近期文件列出当前主稿", recentCount >= 1, String(recentCount));
    await page.locator("#btnDailyRecent").click();
    await waitUntil(async () => (await page.locator("#dailyRecent").isHidden()), Math.max(200, 3000));
    ok("点「近期」可收起近期文件区", await page.locator("#dailyRecent").isHidden());
    await page.locator("#btnDailyRecent").click();
    await waitUntil(async () => (await page.locator("#dailyRecent").isVisible()), Math.max(200, 3000));
    ok("再点「近期」重新展开", await page.locator("#dailyRecent").isVisible());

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
