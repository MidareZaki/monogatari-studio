#!/usr/bin/env node
/* ============================================================================
   scripts/screenshots.mjs —— 重拍 README 的 14 张界面截图（docs/screenshots/*.jpg）

   做法：起一份隔离服务（临时目录，不碰真实 data/）+ msedge 无头 1200×720，
   用演示数据把关键界面走一遍并写回同名 jpg（默认暖炭陶土主题、无标题栏）。
   用法：node scripts/screenshots.mjs
   ============================================================================ */
import { chromium } from "playwright";
import { startTestServer, waitUntil } from "../tests/helpers.mjs";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "docs", "screenshots");
await mkdir(OUT, { recursive: true });

const DAILY_DEMO = [
  "旧书店的雨夜",
  "",
  "沈知微推开那扇有些年头的木门时，檐下的风铃轻轻响了一声。",
  "",
  "“你来得比约定的时间早。”柜台后的老人没有抬头，只是把一盏灯往这边推了推。",
  "",
  "她这才发现，桌上摊着一本没有署名的旧手记。纸页泛黄，边角却被翻得十分整齐。",
  "",
  "“这是谁留下的？”",
  "",
  "“一个总在下雨天来的人。”老人笑了笑，“他说，等有人读得懂最后那一页，就把它交出去。”"
].join("\n");

const SERIAL_DEMO = [
  "雨下到第三天的时候，沈知微终于决定去找那盏灯。",
  "",
  "旧书店的后院堆着不知多少年的旧木箱，雨水顺着瓦檐落下来，在青石板上砸出一串细碎的声响。",
  "",
  "“顾先生，你确定它就在里面？”",
  "",
  "“那本手记的最后一页写着『灯在未干之处』。”顾清和撑着伞，声音被雨声压得很低，“……我想我们应该把箱子一个一个打开看看。”",
  "",
  "她把手伸进最上面那只箱子，指尖碰到一块冰凉的铜。"
].join("\n");

const BOOK_A = [
  "第一章 重逢",
  "雪落下来的时候，整座城安静得像一页还没写字的纸。沈知微站在书店门口，看着檐下那盏旧灯。",
  "“你终于回来了。”有人说。",
  "",
  "第二章 夜雨",
  ...Array(6).fill("雨声把街道洗得很干净。她翻开那本旧手记，纸页间夹着一片早已干透的银杏叶，脉络清楚得像一封没有寄出的信。")
].join("\r\n");

const BOOK_B = [
  "第一章 旧城",
  "旧城的钟楼在黄昏时敲了七下，沈知微沿着河岸慢慢走回去。",
  "",
  "第二章 灯下",
  ...Array(4).fill("她记得那盏灯的形状：六角的铜框，玻璃上有一道细细的裂纹，像冬天结在窗上的霜。")
].join("\r\n");

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name), type: "jpeg", quality: 86 });
  console.log("  📸 " + name);
}

const server = await startTestServer({
  prefix: "ws-shots-",
  settings: {},
  mainText: DAILY_DEMO,
  setup: async (ctx) => {
    const a = path.join(ctx.tmp, "雪夜书店.txt");
    const b = path.join(ctx.tmp, "旧城手记.txt");
    await writeFile(a, BOOK_A, "utf8");
    await writeFile(b, BOOK_B, "utf8");
    ctx.bookA = a;
    ctx.bookB = b;
  }
});

const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 720 } });
try {
  await page.goto(server.base + "/index.html", { waitUntil: "load" });
  await page.waitForSelector("#onboardModal", { state: "visible", timeout: 10000 });
  await page.fill("#obWorkshop", "物语工坊");
  await page.fill("#obPen", "小满");
  await page.waitForTimeout(350);
  await shot(page, "01-onboard-name.jpg");
  await page.click("#obOk");
  await page.waitForSelector("#wsSpotlight", { state: "visible", timeout: 4000 });
  await page.waitForTimeout(450);
  await shot(page, "02-guide-step.jpg");
  await page.locator("#guideSkip").click();
  await waitUntil(async () => await page.locator("#wsSpotlight").isHidden(), 3000);

  /* 日常编辑器（主稿已载入） */
  await page.waitForFunction(() => window.__WS_DEBUG__ && window.__WS_DEBUG__.daily &&
    window.__WS_DEBUG__.daily.state.doc.toString().includes("沈知微"), null, { timeout: 10000 });
  await page.waitForTimeout(600);
  await shot(page, "03-daily-editor.jpg");

  /* 校对（临时塞一段有错别字的文本，拍完恢复演示正文） */
  await page.evaluate(() => {
    const v = window.__WS_DEBUG__.daily;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: "夜雨敲在窗上，即然如此，即然如此，的的，你好,\n\n沈知微合上了那本旧手记。" } });
  });
  await page.evaluate(() => document.querySelector("#btnTypoCheck").click());
  await waitUntil(async () => await page.locator("#typoModal").isVisible(), 3000);
  await page.waitForTimeout(450);
  await shot(page, "04-typo-check.jpg");
  await page.locator("#typoClose").click();
  await page.waitForTimeout(300);
  await page.evaluate((t) => {
    const v = window.__WS_DEBUG__.daily;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } });
  }, DAILY_DEMO);
  await page.waitForTimeout(250);

  /* 设定：星图里放两个角色 + 一条关系线 */
  await page.locator('.navitem[data-mode="lore"]').click();
  await page.waitForTimeout(700);
  const blankAt = async (fx, fy) => {
    const b = await page.locator("#loreGraphCanvas").boundingBox();
    return { x: b.x + b.width * fx, y: b.y + b.height * fy };
  };
  const p1 = await blankAt(0.24, 0.36);
  await page.mouse.click(p1.x, p1.y, { button: "right" });
  await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
  await page.locator("#menu button", { hasText: "新建角色" }).first().click();
  await page.waitForTimeout(450);
  await page.locator("#lfName").fill("沈知微");
  await page.waitForTimeout(350);
  const p2 = await blankAt(0.70, 0.36);
  await page.mouse.dblclick(p2.x, p2.y);
  await page.waitForTimeout(600);
  await page.locator("#lfName").fill("顾清和");
  const p3 = await blankAt(0.48, 0.68);
  await page.mouse.dblclick(p3.x, p3.y);
  await page.waitForTimeout(600);
  await page.locator("#lfName").fill("林栖");
  await waitUntil(async () => (await page.locator("#loreGraphNodes .lg-node").count()) >= 3, 4000);
  const planetCenter = async (loc) => {
    const b = await loc.locator(".lg-planet").boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const link = async (aName, bName, rtype, label) => {
    const nL = page.locator("#loreGraphNodes .lg-node", { hasText: aName }).first();
    const nR = page.locator("#loreGraphNodes .lg-node", { hasText: bName }).first();
    const lc = await planetCenter(nL);
    const rc = await planetCenter(nR);
    await page.keyboard.down("Shift");
    await page.mouse.move(lc.x, lc.y);
    await page.mouse.down();
    await page.mouse.move(rc.x, rc.y, { steps: 10 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    await page.waitForSelector("#lgRelModal", { state: "visible", timeout: 3000 });
    await page.locator('#lgRelTypes .lg-rel-type[data-rtype="' + rtype + '"]').click();
    await page.locator("#lgRelLabel").fill(label);
    await page.locator("#lgRelOk").click();
    await page.waitForTimeout(500);
  };
  await link("沈知微", "顾清和", "rival", "宿敌");
  await link("沈知微", "林栖", "bond", "同伴");
  await page.waitForTimeout(500);
  await shot(page, "05-lore-graph.jpg");

  /* 日常：资料速查抽屉（右栏） */
  await page.locator('.navitem[data-mode="daily"]').click();
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector("#btnQuickRef").click());
  await waitUntil(async () => await page.locator("#quickRefDrawer").isVisible(), 3000);
  await page.fill("#qrSearch", "");
  await page.waitForTimeout(400);
  await shot(page, "06-quickref.jpg");
  await page.locator("#qrClose").click();
  await page.waitForTimeout(300);

  /* 日常：灵感卡片（右栏） */
  await page.evaluate(() => document.querySelector("#btnIdeas").click());
  await waitUntil(async () => await page.locator("#ideasModal").isVisible(), 3000);
  await page.fill("#ideaInput", "雨夜的钟声会倒着走");
  await page.locator("#ideaAdd").click();
  await page.waitForTimeout(200);
  await page.fill("#ideaInput", "沈知微第一次听见河底钟声");
  await page.locator("#ideaAdd").click();
  await page.waitForTimeout(350);
  await shot(page, "07-ideas.jpg");
  await page.locator("#ideasClose").click();
  await page.waitForTimeout(300);

  /* 导入两本书 → 书库 / 阅读器 */
  await page.evaluate(async (paths) => {
    for (const p of paths) await window.WSAPI.importTxt(p);
  }, [server.bookA, server.bookB]);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#shell", { timeout: 10000 });
  await page.waitForFunction(() => { const v = document.querySelector("#bootVeil"); return !v || v.hidden; }, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  await page.locator('.navitem[data-mode="read"]').click();
  await waitUntil(async () => (await page.locator("#thumbgrid .bookcard").count()) >= 2, 5000);
  await page.waitForTimeout(500);
  await shot(page, "08-library.jpg");
  await page.locator("#thumbgrid .bookcard").first().click();
  await page.waitForSelector("#readerView", { state: "visible", timeout: 5000 });
  await waitUntil(async () => (((await page.locator("#rtext").textContent()) || "").length > 30), 4000);
  await page.waitForTimeout(700);
  await shot(page, "09-reader.jpg");

  /* 连载：两个项目 → 项目库；第一个项目里写字 → 纸页 / 仪表 */
  await page.evaluate(async () => {
    await window.WSAPI.createProject("夜雨集");
    await window.WSAPI.createProject("故城录");
  });
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#shell", { timeout: 10000 });
  await page.waitForFunction(() => { const v = document.querySelector("#bootVeil"); return !v || v.hidden; }, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  await page.locator('.navitem[data-mode="serial"]').click();
  await waitUntil(async () => (await page.locator("#serialGrid .bookcard").count()) >= 2, 5000);
  await page.waitForTimeout(500);
  await shot(page, "10-serial-library.jpg");
  await page.locator("#serialGrid .bookcard", { hasText: "夜雨集" }).first().click();
  await page.waitForSelector("#serialEditor", { state: "visible", timeout: 6000 });
  await waitUntil(async () => !!(window.__WS_DEBUG__ && window.__WS_DEBUG__.serial), 4000);
  await page.waitForTimeout(600);
  await page.evaluate((t) => {
    const v = window.__WS_DEBUG__.serial;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } });
  }, SERIAL_DEMO);
  await page.locator("#serialEditorBody .cm-content").click();
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(900);
  /* 重新加载一次（清掉「程序性整段写入」造成的离谱打字速度，让仪表里的速度显示「—」） */
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#shell", { timeout: 10000 });
  await page.waitForFunction(() => { const v = document.querySelector("#bootVeil"); return !v || v.hidden; }, null, { timeout: 8000 });
  await page.locator('.navitem[data-mode="serial"]').click();
  await waitUntil(async () => (await page.locator("#serialGrid .bookcard").count()) >= 2, 5000);
  await page.locator("#serialGrid .bookcard", { hasText: "夜雨集" }).first().click();
  await page.waitForSelector("#serialEditor", { state: "visible", timeout: 6000 });
  await page.waitForTimeout(900);
  await shot(page, "11-serial-paper.jpg");
  await page.locator("#btnSerialGauge").click();
  await waitUntil(async () => await page.locator("#assistProg .gauge").isVisible(), 3000);
  await page.waitForTimeout(700);
  await shot(page, "12-serial-gauge.jpg");

  /* 设置 → 外观 */
  await page.locator("#btnTheme").click();
  await waitUntil(async () => await page.locator("#view-settings").isVisible(), 3000);
  await page.locator('#setNav .set-nav-item[data-sec="look"]').click();
  await page.waitForTimeout(500);
  await shot(page, "13-settings-look.jpg");
  await page.locator("#settingsClose").click();
  await page.waitForTimeout(300);

  /* 全局搜索 */
  await page.keyboard.press("Control+Shift+F");
  await page.waitForSelector("#globalSearchModal", { state: "visible", timeout: 3000 });
  await page.locator("#gsInput").fill("沈知微");
  await waitUntil(async () => (await page.locator("#gsResults .gs-hit").count()) >= 1, 5000);
  await page.waitForTimeout(500);
  await shot(page, "14-global-search.jpg");

  console.log("截图完成 → " + OUT);
} finally {
  await browser.close();
  await server.close();
}
