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
  ok("默认主题为羊皮 parchment", await page.evaluate(() => document.body.dataset.theme === "parchment"));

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

  /* F9 专注模式（隐藏底部工具栏，保留底部字数与日期状态栏）+ 可拖动大纲小窗 */
  await page.keyboard.press("F9");
  const focusOn = await waitUntil(async () => await page.evaluate(() => document.body.classList.contains("focus")), 2000);
  const btoolsHidden = !(await page.locator(".bottomtools").isVisible());
  const statusVisible = await page.locator(".statusbar").isVisible();
  ok("专注模式：F9 隐藏工具栏并保留状态栏", focusOn && btoolsHidden && statusVisible);

  await page.locator("#stOutline").click();
  const ofOpen = await waitUntil(async () => await page.locator("#outlineFloat").isVisible(), 2000);
  const ofDraftEditable = await page.evaluate(() => {
    const el = document.querySelector("#ofDraft");
    return !!(el && el.tagName === "TEXTAREA" && el.getBoundingClientRect().height >= 60);
  });
  await page.locator("#ofWorkBtn").click();
  const ofWorkMenuTop = await page.evaluate(() => {
    const m = document.querySelector("#menu");
    const f = document.querySelector("#outlineFloat");
    return !!(m && f && Number(getComputedStyle(m).zIndex || 0) > Number(getComputedStyle(f).zIndex || 0));
  });
  await page.keyboard.press("Escape");
  const ob0 = await page.locator("#outlineFloat").boundingBox();
  const dh = await page.locator("#outlineDragHandle").boundingBox();
  await page.mouse.move(dh.x + dh.width / 2, dh.y + dh.height / 2);
  await page.mouse.down();
  await page.mouse.move(dh.x + dh.width / 2 + 60, dh.y + dh.height / 2 + 30);
  await page.mouse.up();
  const ob1 = await page.locator("#outlineFloat").boundingBox();
  await page.locator("#ofBtnClose").click();
  const ofClosed = await waitUntil(async () => !(await page.locator("#outlineFloat").isVisible()), 2000);
  ok("大纲小窗：专注模式下可打开、编辑总纲、顶层切作品、拖动与关闭", ofOpen && ofDraftEditable && ofWorkMenuTop && ob1.x > ob0.x + 20 && ofClosed);
  await page.keyboard.press("F9");
  await waitUntil(async () => !(await page.evaluate(() => document.body.classList.contains("focus"))), 2000);
  const btnOutlineVis = await page.locator("#btnOutlineFloat").isVisible();
  await page.keyboard.press("Alt+o");
  const altOOpen = await waitUntil(async () => await page.locator("#outlineFloat").isVisible(), 2000);
  await page.locator("#ofBtnGhost").click();
  const ofGhost = await page.evaluate(() => document.querySelector("#outlineFloat").classList.contains("ghost"));
  await page.locator("#ofBtnGhost").click();
  await page.locator("#ofBtnAddNode").click();
  await page.fill("#ofNewTitle", "冒烟测试节点");
  await page.fill("#ofNewFore", "测试伏笔");
  await page.fill("#ofNewNotes", "节点备忘内容");
  await page.locator("#ofNewSave").click();
  const nodeAdded = await waitUntil(async () => (await page.locator("#ofList .of-item").count()) >= 1, 2000);
  await page.locator("#ofList .of-item").first().click();
  const nodeExpanded = await page.locator("#ofList .of-item .of-item-detail").first().isVisible();
  await page.locator("#ofList .js-of-fore").first().click();
  const foreToggled = await waitUntil(async () => (await page.locator("#ofList .js-of-fore").first().textContent()) === "已回收", 2000);
  await page.keyboard.press("Alt+o");
  const altOClosed = await waitUntil(async () => !(await page.locator("#outlineFloat").isVisible()), 2000);
  await page.locator("#btnTypewriter").click();
  const twOn = await page.evaluate(() => document.body.classList.contains("typewriter-on") && document.querySelector("#btnTypewriter").classList.contains("on") && document.querySelector("#stTypewriter").classList.contains("on"));
  /* 验证打字机模式真正生效：写入多行后底部留白可滚动居中，且非当前行变暗 */
  await page.locator("#dailyEditor .cm-content").click();
  await page.keyboard.type("\n" + Array.from({ length: 28 }, (_, i) => "第" + (i + 1) + "行测试内容").join("\n"));
  await page.waitForTimeout(120);
  const twEffective = await page.evaluate(() => {
    const wrap = document.querySelector("#view-daily .editorwrap");
    const lines = Array.from(document.querySelectorAll("#dailyEditor .cm-line"));
    const nonActive = lines.find((l) => !l.classList.contains("cm-activeLine"));
    const op = nonActive ? parseFloat(getComputedStyle(nonActive).opacity) : 1;
    return !!(wrap && wrap.scrollTop > 0 && op < 0.6);
  });
  /* 验证「更多」菜单里的图标与大纲/打字机入口（且图标不能是实心黑 fill） */
  await page.locator("#btnMoreTools").click();
  const moreMenuOk = await waitUntil(async () => await page.evaluate(() => {
    const m = document.querySelector(".ctxmenu.open");
    if (!m) return false;
    const icos = Array.from(m.querySelectorAll(".ctx-ico"));
    const allStroke = icos.length >= 5 && icos.every((i) => getComputedStyle(i).fill === "none");
    const txt = m.textContent || "";
    return allStroke && txt.includes("大纲速览小窗") && txt.includes("打字机模式") && txt.includes("快捷命令面板");
  }), 2000);
  await page.keyboard.press("Escape");
  await page.locator("#btnTypewriter").click();
  /* 验证大纲小窗分段切换组件 & Ctrl+K 命令面板 */
  await page.keyboard.press("Alt+o");
  await waitUntil(async () => await page.locator("#outlineFloat.is-open").isVisible(), 2000);
  await page.locator('#ofSeg [data-ofview="draft"]').click();
  const segDraftOk = await page.evaluate(() => document.querySelector("#outlineFloat").getAttribute("data-view") === "draft" && getComputedStyle(document.querySelector(".of-nodes-wrap")).display === "none");
  await page.locator('#ofSeg [data-ofview="all"]').click();
  await page.keyboard.press("Alt+o");
  await waitUntil(async () => !(await page.locator("#outlineFloat").isVisible()), 2000);
  await page.keyboard.press("Control+p");
  const cpOpen = await waitUntil(async () => await page.locator("#cmdPalMask.open").isVisible(), 2000);
  await page.fill("#cmdPalInput", "打字机");
  await page.keyboard.press("Enter");
  const cpExecuted = await waitUntil(async () => await page.evaluate(() => document.body.classList.contains("typewriter-on") && document.querySelector("#cmdPalMask").hidden), 2000);
  await page.locator("#btnTypewriter").click();
  ok("大纲小窗、命令面板与打字机：工具栏/更多菜单描边图标、分段控件、Ctrl+P 与打字机居中聚焦生效",
    btnOutlineVis && altOOpen && ofGhost && nodeAdded && nodeExpanded && foreToggled && altOClosed && twOn && twEffective && moreMenuOk && segDraftOk && cpOpen && cpExecuted);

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

  /* 连载：目录分卷可点击收起与重新展开（含当前章所在卷） */
  await page.locator("#serialList .vtoggle").first().click();
  const volFolded = await waitUntil(async () => !(await page.locator("#serialList .citem").first().isVisible()), 2000);
  await page.locator("#serialList .vtoggle").first().click();
  const volExpanded = await waitUntil(async () => await page.locator("#serialList .citem").first().isVisible(), 2000);
  ok("连载：目录分卷可收起与展开", volFolded && volExpanded);

  /* 设定台：子菜单展开收起 + 五子页面切换 + 角色卡/世界观/大纲伏笔/世界地图 */
  async function switchLoreSub(lsub) {
    if ((await page.locator("#loreSubArrow").getAttribute("aria-expanded")) !== "true") {
      await page.locator("#loreSubArrow").click();
      await waitUntil(async () => (await page.locator("#loreSubArrow").getAttribute("aria-expanded")) === "true", 2000);
    }
    await page.locator('#loreRailSub .lore-subitem[data-lsub="' + lsub + '"]').click();
    await waitUntil(async () => (await page.locator('#loreRailSub .lore-subitem[data-lsub="' + lsub + '"].on').count()) === 1, 3000);
  }
  await page.locator('.navitem[data-mode="lore"]').click();
  await waitUntil(async () => (await page.evaluate(() => document.body.dataset.mode)) === "lore", 3000);
  await page.locator("#loreSubArrow").click();
  await waitUntil(async () => (await page.locator("#loreSubArrow").getAttribute("aria-expanded")) === "true", 2000);
  ok("设定：子菜单箭头可展开", (await page.locator("#loreSubArrow").getAttribute("aria-expanded")) === "true");
  await page.locator("#loreSubArrow").click();
  await waitUntil(async () => (await page.locator("#loreSubArrow").getAttribute("aria-expanded")) === "false", 2000);
  ok("设定：子菜单箭头可收起", (await page.locator("#loreSubArrow").getAttribute("aria-expanded")) === "false");
  for (const lsub of ["entries", "outlines", "timeline", "map", "characters"]) {
    await switchLoreSub(lsub);
    ok("设定：切到子页面 " + lsub, (await page.locator('#loreRailSub .lore-subitem[data-lsub="' + lsub + '"].on').count()) === 1);
  }

  /* 角色卡：新建后双击星图节点可打开右侧详情 */
  await page.locator("#btnLoreAdd").click();
  await waitUntil(async () => (await page.locator("#loreGraphNodes .lg-node .lg-planet").count()) >= 1, 3000);
  await page.locator("#loreGraphCanvas").click({ position: { x: 20, y: 20 } });
  await page.locator("#loreGraphNodes .lg-node .lg-planet").first().dblclick();
  const charEditorVisible = await waitUntil(async () => await page.locator("#loreEditorForm").isVisible(), 3000);
  ok("设定：角色卡双击打开右侧编辑栏", charEditorVisible);

  /* 世界观：新建词条 + 右键菜单删除 */
  await switchLoreSub("entries");
  await waitUntil(async () => await page.locator("#loreList").isVisible(), 3000);
  const entryBefore = await page.locator("#loreList .lore-card.kind-entry").count();
  await page.locator("#btnLoreAdd").click();
  const entryAdded = await waitUntil(async () => (await page.locator("#loreList .lore-card.kind-entry").count()) === entryBefore + 1, 3000);
  ok("设定：世界观可新建词条", entryAdded);
  await page.locator("#loreList .lore-card.kind-entry").first().click({ button: "right" });
  await waitUntil(async () => await page.locator('#menu [data-act="entry-del"]').isVisible(), 2000);
  await page.locator('#menu [data-act="entry-del"]').click();
  await waitUntil(async () => await page.locator("#cfOk").isVisible(), 2000);
  await page.locator("#cfOk").click();
  const entryDeleted = await waitUntil(async () => (await page.locator("#loreList .lore-card.kind-entry").count()) === entryBefore, 3000);
  ok("设定：世界观词条可右键删除", entryDeleted);

  /* 大纲与伏笔：未回收伏笔筛选下新建自动带伏笔标记 */
  await switchLoreSub("outlines");
  await waitUntil(async () => (await page.locator('#loreShelf .ls-item[data-lf="unresolved"]').count()) >= 1, 3000);
  await page.locator('#loreShelf .ls-item[data-lf="unresolved"]').click();
  const outlineBefore = await page.locator("#loreList .lore-card.kind-outline").count();
  await page.locator("#btnLoreAdd").click();
  const outlineAdded = await waitUntil(async () => (await page.locator("#loreList .lore-card.kind-outline").count()) === outlineBefore + 1, 3000);
  const hasForeTag = await page.evaluate(() => {
    const f = document.querySelector("#loreEditorForm");
    return !!(f && (f.textContent || "").includes("待补充伏笔") || (f && f.innerHTML && f.innerHTML.includes("待补充伏笔")));
  });
  ok("设定：未回收伏笔下新建自动带伏笔标记", outlineAdded && hasForeTag);

  /* 世界地图：画布可见 + 工具二次点击收起二级栏 */
  await switchLoreSub("map");
  const wmVisible = await waitUntil(async () => await page.locator("#wmCanvas").isVisible(), 3000);
  ok("设定：世界地图画布可打开", wmVisible);
  await page.locator('.wm-tool[data-wtool="stamp"]').click();
  const wmSubOpen = await waitUntil(async () => await page.locator("#wmSubPill").isVisible(), 2000);
  await page.locator('.wm-tool[data-wtool="stamp"]').click();
  const wmSubClosed = await waitUntil(async () => !(await page.locator("#wmSubPill").isVisible()), 2000);
  await page.locator('.wm-tool[data-wtool="region"]').click();
  const wmRegOpen = await waitUntil(async () => await page.locator('#wmSubPill [data-regmode="brush"]').isVisible(), 2000);
  await page.locator('#wmSubPill [data-regmode="brush"]').click();
  const wmRegBrush = await waitUntil(async () => await page.locator("#wmRegBrushSize").isVisible(), 2000);
  ok("设定：世界地图工具栏与势力笔刷可用", wmSubOpen && wmSubClosed && wmRegOpen && wmRegBrush);

  /* 设置页 + 主题切换 */
  await page.locator("#btnTheme").click();
  await waitUntil(async () => await page.locator("#view-settings").isVisible(), 3000);
  ok("设置页可打开", await page.locator("#view-settings").isVisible());
  await page.locator('#themeGrid .theme-chip[data-theme="prism"]').click();
  ok("主题能切到夜阑诸色", await waitUntil(async () => (await page.evaluate(() => document.body.dataset.theme)) === "prism", 2000));
  await page.locator('#themeGrid .theme-chip[data-theme="parchment"]').click();
  ok("主题能切回羊皮", await waitUntil(async () => (await page.evaluate(() => document.body.dataset.theme)) === "parchment", 2000));
  await page.locator("#settingsClose").click();

  /* 音乐球：变球后按钮不与字数卡重叠，悬停面板跟随音乐球 */
  await page.locator("#btnToBall").click();
  await waitUntil(async () => await page.locator("#musicBall").isVisible(), 2000);
  const ballOverlap = await page.evaluate(() => {
    const tc = document.querySelector(".todaycard");
    const btn = document.querySelector("#btnToBall");
    if (!tc || !btn) return false;
    const a = tc.getBoundingClientRect(), b = btn.getBoundingClientRect();
    return !(b.right <= a.left || b.left >= a.right || b.bottom <= a.top || b.top >= a.bottom);
  });
  ok("音乐球：变球按钮不与字数卡重叠", !ballOverlap);
  await page.locator("#musicBall").hover();
  const ballPanelOpen = await waitUntil(async () => await page.locator("#musicPanel.open").isVisible(), 2000);
  const ballPanelNear = await page.evaluate(() => {
    const ball = document.querySelector("#musicBall");
    const p = document.querySelector("#musicPanel");
    if (!ball || !p) return false;
    const br = ball.getBoundingClientRect(), pr = p.getBoundingClientRect();
    return pr.top > 100 && pr.right <= br.left && pr.bottom >= br.top;
  });
  ok("音乐球：悬停展开菜单跟随音乐球", ballPanelOpen && ballPanelNear);
  await page.locator("#btnToBall").click();
  await waitUntil(async () => !(await page.locator("#musicBall").isVisible()), 2000);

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
