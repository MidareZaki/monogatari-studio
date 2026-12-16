/* ============================================================================
   loregraph.mjs —— 设定星图鼠标手势测试（Playwright + Edge）

   覆盖：右键空白新建角色 / 双击空白新建 / 悬停连接点拖线 / Shift 拖线 /
        拖到空白新建并连线 / 右键节点菜单 / 点选连线模式 / Esc 取消 /
        连线右键（反转 / 编辑 / 删除）/ 双击连线 / 双击节点 / 右键删除角色
   ============================================================================ */

import { spawn } from "node:child_process";
import { mkdtemp, mkdir, copyFile, cp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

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

async function startServer() {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "ws-lore-"));
  for (const f of ["app.py", "store.py", "exporter.py", "epub.py"]) {
    await copyFile(path.join(ROOT, f), path.join(tmp, f));
  }
  await cp(path.join(ROOT, "web"), path.join(tmp, "web"), { recursive: true });
  const dirs = {
    data: path.join(tmp, "data"),
    music: path.join(tmp, "music"),
    projects: path.join(tmp, "projects"),
    exports: path.join(tmp, "exports"),
  };
  for (const d of Object.values(dirs)) await mkdir(d, { recursive: true });
  await writeFile(path.join(dirs.data, "settings.json"), JSON.stringify({
    onboarded: true, workshopName: "物语工坊", penName: ""
  }), "utf8");
  const mainDoc = path.join(tmp, "main.txt");
  await writeFile(mainDoc, "序章\r\n正文\r\n", "utf8");
  const env = {
    ...process.env,
    WS_MAIN_DOC: mainDoc,
    WS_PROJECTS: dirs.projects,
    WS_EXPORTS: dirs.exports,
    WS_MUSIC: dirs.music,
  };
  const proc = spawn(PYTHON, ["app.py", "--serve-only"], {
    cwd: tmp, env, stdio: ["ignore", "pipe", "pipe"],
  });
  const base = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("服务 30 秒内没起来")), 30000);
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk) => {
      buf += chunk;
      const m = buf.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (m) { clearTimeout(timer); resolve(m[0]); }
    });
    proc.stderr.on("data", (c) => process.env.VERBOSE && process.stderr.write(c));
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("服务提前退出，code=" + code)); });
  });
  return {
    base, tmp,
    close: async () => {
      try { proc.kill(); } catch { /* 忽略 */ }
      await new Promise((r) => setTimeout(r, 300));
      await rm(tmp, { recursive: true, force: true }).catch(() => {});
    },
  };
}

async function loreState(page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem("ws.lore.v2");
    if (!raw) return null;
    const d = JSON.parse(raw);
    const w = (d.works || []).find((x) => x.id === d.active) || (d.works || [])[0];
    if (!w) return null;
    return { chars: w.characters || [], rels: w.relations || [] };
  });
}

async function waitState(page, pred, ms = 4000) {
  const end = Date.now() + ms;
  let st = null;
  while (Date.now() < end) {
    st = await loreState(page);
    if (st && pred(st)) return st;
    await page.waitForTimeout(120);
  }
  return st;
}

async function planetCenter(loc) {
  const b = await loc.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

async function edgeMidpoint(page, relId) {
  return page.evaluate((rid) => {
    const line = document.querySelector('.lg-edge-hit[data-rel-id="' + rid + '"]');
    if (!line) return null;
    const svg = line.ownerSVGElement;
    const x = (Number(line.getAttribute("x1")) + Number(line.getAttribute("x2"))) / 2;
    const y = (Number(line.getAttribute("y1")) + Number(line.getAttribute("y2"))) / 2;
    const p = svg.createSVGPoint();
    p.x = x; p.y = y;
    const q = p.matrixTransform(svg.getScreenCTM());
    return { x: q.x, y: q.y };
  }, relId);
}

async function main() {
  const server = await startServer();
  console.log(`服务就绪：${server.base}\n`);
  const browser = await chromium.launch({ channel: "msedge", headless: !process.env.HEADED });
  const jsErrors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => jsErrors.push(String(e)));
    await page.goto(server.base + "/index.html", { waitUntil: "load" });
    await page.waitForFunction(() => {
      const v = document.querySelector("#bootVeil");
      return !v || v.hidden;
    }, null, { timeout: 8000 });
    await page.waitForTimeout(500);
    await page.locator('.modeitem[data-mode="lore"]').click();
    await page.waitForSelector("#loreGraphWrap", { state: "visible", timeout: 5000 });
    await page.waitForTimeout(500);

    const box = await page.locator("#loreGraphCanvas").boundingBox();
    const p1 = { x: box.x + box.width * 0.20, y: box.y + box.height * 0.32 };
    const blankPoint = async (fx, fy) => {
      const b = await page.locator("#loreGraphCanvas").boundingBox();
      return { x: b.x + b.width * fx, y: b.y + b.height * fy };
    };
    const p2 = await blankPoint(0.70, 0.34);
    const p3 = await blankPoint(0.46, 0.80);

    console.log("右键空白 / 双击空白新建角色");
    await page.mouse.click(p1.x, p1.y, { button: "right" });
    await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
    const menuBlank = (await page.locator("#menu").textContent()) || "";
    ok("空白右键菜单包含新建角色与视角操作",
      menuBlank.includes("新建角色") && menuBlank.includes("居中重置视角") && menuBlank.includes("环形排布"),
      menuBlank);
    await page.locator("#menu button", { hasText: "新建角色" }).first().click();
    await page.waitForTimeout(500);
    ok("右键新建角色出现在星图", (await page.locator("#loreGraphNodes .lg-node").count()) === 1);
    ok("新建后自动打开编辑器并聚焦姓名",
      await page.locator("#loreEditorForm").isVisible() &&
      (await page.locator("#lfName").inputValue()).startsWith("新角色"));
    await page.locator("#lfName").fill("洛琪希");
    await page.waitForTimeout(400);
    ok("节点名实时同步", ((await page.locator("#loreGraphNodes .lg-node").first().textContent()) || "").includes("洛琪希"));

    const p2now = await blankPoint(0.70, 0.34);
    await page.mouse.dblclick(p2now.x, p2now.y);
    await page.waitForTimeout(650);
    ok("双击空白新建第二个角色", (await page.locator("#loreGraphNodes .lg-node").count()) === 2);
    await page.locator("#lfName").fill("鲁迪乌斯");
    await page.waitForTimeout(450);

    const nodeL = page.locator("#loreGraphNodes .lg-node", { hasText: "洛琪希" }).first();
    const nodeR = page.locator("#loreGraphNodes .lg-node", { hasText: "鲁迪乌斯" }).first();

    console.log("悬停连接点拖线");
    /* 复现真实用户的 115% 界面缩放：预览线末端必须紧贴鼠标 */
    await page.evaluate(() => { document.body.style.zoom = "1.15"; });
    await page.waitForTimeout(450);
    await nodeL.locator(".lg-planet").hover();
    await page.waitForTimeout(350);
    const hb = await nodeL.locator(".lg-connect-handle").boundingBox();
    ok("悬停角色出现连接点＋", !!hb && hb.width > 0);
    const rc0 = await planetCenter(nodeR.locator(".lg-planet"));
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + 30, hb.y + 30, { steps: 4 });
    const midAim = { x: (hb.x + rc0.x) / 2, y: (hb.y + rc0.y) / 2 };
    await page.mouse.move(midAim.x, midAim.y, { steps: 6 });
    await page.waitForTimeout(120);
    const dotCenter = await page.evaluate(() => {
      const d = document.querySelector("#lgLinkDot");
      if (!d) return null;
      const r = d.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    const dotErr = dotCenter ? Math.hypot(dotCenter.x - midAim.x, dotCenter.y - midAim.y) : 999;
    ok("预览线末端紧贴鼠标（115% 界面缩放下误差 < 4px）", dotErr < 4,
      "err=" + dotErr.toFixed(1) + " dot=" + JSON.stringify(dotCenter) + " aim=" + JSON.stringify(midAim));
    await page.mouse.move(rc0.x, rc0.y, { steps: 10 });
    await page.waitForTimeout(150);
    const previewOn = await page.evaluate(() => {
      const svg = document.querySelector("#lgLinkSvg");
      return !!svg && svg.classList.contains("on") &&
        document.querySelectorAll(".lg-node.link-target").length === 1;
    });
    ok("拖线过程中显示虚线预览与目标高亮", previewOn);
    await page.mouse.up();
    await page.waitForSelector("#lgRelModal", { state: "visible", timeout: 3000 });
    ok("从连接点拖到角色弹出关系弹窗", await page.locator("#lgRelModal").isVisible());
    const sub1 = (await page.locator("#lgRelSub").textContent()) || "";
    ok("关系弹窗显示起止角色", sub1.includes("洛琪希") && sub1.includes("鲁迪乌斯"), sub1);
    await page.locator('#lgRelTypes .lg-rel-type[data-rtype="rival"]').click();
    await page.locator("#lgRelLabel").fill("宿敌");
    await page.locator("#lgRelOk").click();
    await page.waitForTimeout(750);
    ok("确定后生成关系连线", (await page.locator("#loreGraphSvg .lg-edge").count()) === 1);
    const st1 = await waitState(page, (s) => s.rels.length === 1 && s.chars.length === 2);
    const idL = st1.chars.find((c) => c.name === "洛琪希").id;
    const idR = st1.chars.find((c) => c.name === "鲁迪乌斯").id;
    const r1 = st1.rels[0];
    ok("新关系类型 / 方向 / 关系词正确",
      r1.type === "rival" && r1.dir === "oneway" && r1.label === "宿敌" && r1.from === idL && r1.to === idR,
      JSON.stringify(r1));
    await page.evaluate(() => { document.body.style.zoom = "1"; });
    await page.waitForTimeout(350);

    console.log("Shift + 拖拽连线（双向 / 暗线）");
    const lc1 = await planetCenter(nodeL.locator(".lg-planet"));
    const rc1 = await planetCenter(nodeR.locator(".lg-planet"));
    await page.keyboard.down("Shift");
    await page.mouse.move(rc1.x, rc1.y);
    await page.mouse.down();
    await page.mouse.move(lc1.x, lc1.y, { steps: 12 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    await page.waitForSelector("#lgRelModal", { state: "visible", timeout: 3000 });
    ok("Shift 拖拽打开关系弹窗", await page.locator("#lgRelModal").isVisible());
    await page.locator('#lgRelTypes .lg-rel-type[data-rtype="secret"]').click();
    await page.locator('#lgRelDir .seg-btn[data-rdir="both"]').click();
    ok("切换双向后弹窗箭头变为 ↔",
      ((await page.locator("#lgRelSub").textContent()) || "").includes("↔"),
      await page.locator("#lgRelSub").textContent());
    await page.locator("#lgRelLabel").fill("义兄妹");
    await page.locator("#lgRelOk").click();
    await page.waitForTimeout(750);
    ok("Shift 拖拽后关系数变成 2", (await page.locator("#loreGraphSvg .lg-edge").count()) === 2);
    const st2 = await waitState(page, (s) => s.rels.length === 2);
    const r2 = st2.rels.find((r) => r.id !== r1.id);
    ok("Shift 建出的关系为 鲁迪乌斯 ↔ 洛琪希（暗线/义兄妹）",
      r2 && r2.type === "secret" && r2.dir === "both" && r2.label === "义兄妹" &&
      r2.from === idR && r2.to === idL, JSON.stringify(r2));

    console.log("拖到空白处新建角色并连线");
    const lc2 = await planetCenter(nodeL.locator(".lg-planet"));
    const p3now = await blankPoint(0.46, 0.80);
    await page.keyboard.down("Shift");
    await page.mouse.move(lc2.x, lc2.y);
    await page.mouse.down();
    await page.mouse.move(p3now.x, p3now.y, { steps: 12 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    await page.waitForSelector("#lgRelModal", { state: "visible", timeout: 3000 });
    await page.waitForTimeout(200);
    ok("拖到空白自动新建第三个角色", (await page.locator("#loreGraphNodes .lg-node").count()) === 3);
    const sub3 = (await page.locator("#lgRelSub").textContent()) || "";
    ok("弹窗起点为洛琪希、终点为新角色", sub3.includes("洛琪希") && sub3.includes("新角色 3"), sub3);
    await page.locator("#lgRelLabel").fill("同伴");
    await page.locator("#lgRelOk").click();
    await page.waitForTimeout(750);
    ok("新角色连线生成（关系 3 条）", (await page.locator("#loreGraphSvg .lg-edge").count()) === 3);
    const st3 = await waitState(page, (s) => s.rels.length === 3 && s.chars.length === 3);
    const newChar = st3.chars.find((c) => c.name.startsWith("新角色 3"));
    const r3 = st3.rels.find((r) => r.label === "同伴");
    ok("新角色带坐标且关系从洛琪希指向新角色",
      !!newChar && typeof newChar.gx === "number" && newChar.gy === newChar.gy &&
      r3 && r3.from === idL && r3.to === newChar.id, JSON.stringify({ newChar, r3 }));

    console.log("右键节点 / 点选连线模式 / Esc 取消");
    const nodeNew = page.locator("#loreGraphNodes .lg-node", { hasText: "新角色 3" }).first();
    const nc = await planetCenter(nodeNew.locator(".lg-planet"));
    await page.mouse.click(nc.x, nc.y, { button: "right" });
    await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
    const nodeMenu = (await page.locator("#menu").textContent()) || "";
    ok("角色右键菜单包含编辑 / 连线 / 删除",
      nodeMenu.includes("编辑角色") && nodeMenu.includes("从此角色开始连线") && nodeMenu.includes("删除角色"),
      nodeMenu);
    await page.locator("#menu button", { hasText: "从此角色开始连线" }).first().click();
    await page.waitForTimeout(400);
    ok("进入连线点选模式并显示提示条", await page.locator("#lgLinkHint").isVisible());
    const rc3 = await planetCenter(nodeR.locator(".lg-planet"));
    await page.mouse.click(rc3.x, rc3.y);
    await page.waitForSelector("#lgRelModal", { state: "visible", timeout: 3000 });
    ok("点选模式下点击目标角色打开关系弹窗", await page.locator("#lgRelModal").isVisible());
    await page.locator("#lgRelOk").click();
    await page.waitForTimeout(750);
    ok("点选连线完成（关系 4 条）", (await page.locator("#loreGraphSvg .lg-edge").count()) === 4);
    const st4 = await waitState(page, (s) => s.rels.length === 4);

    const nc2 = await planetCenter(nodeNew.locator(".lg-planet"));
    await page.mouse.click(nc2.x, nc2.y, { button: "right" });
    await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
    await page.locator("#menu button", { hasText: "从此角色开始连线" }).first().click();
    await page.waitForTimeout(350);
    ok("再次进入连线点选模式", await page.locator("#lgLinkHint").isVisible());
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    ok("按 Esc 取消连线点选模式",
      (await page.locator("#lgLinkHint").isHidden()) && (await page.locator("#lgRelModal").isHidden()));

    console.log("连线右键菜单 / 双击连线");
    const mid3 = await edgeMidpoint(page, r3.id);
    ok("连线热区可定位", !!mid3);
    await page.mouse.move(mid3.x, mid3.y);
    await page.waitForTimeout(150);
    await page.mouse.click(mid3.x, mid3.y, { button: "right" });
    await page.waitForSelector("#menu", { state: "visible", timeout: 2000 }).catch(() => {});
    const edgeMenu = (await page.locator("#menu").textContent()) || "";
    ok("连线右键菜单包含编辑 / 反转 / 删除",
      edgeMenu.includes("编辑关系") && edgeMenu.includes("反转方向") && edgeMenu.includes("删除连线"),
      edgeMenu);
    await page.locator("#menu button", { hasText: "反转方向" }).first().click();
    await page.waitForTimeout(750);
    const st5 = await waitState(page, (s) => {
      const r = s.rels.find((x) => x.id === r3.id);
      return r && r.from === newChar.id && r.to === idL;
    });
    const r3rev = st5.rels.find((x) => x.id === r3.id);
    ok("反转方向后起止交换", r3rev && r3rev.from === newChar.id && r3rev.to === idL, JSON.stringify(r3rev));

    const mid3b = await edgeMidpoint(page, r3.id);
    await page.mouse.click(mid3b.x, mid3b.y, { button: "right" });
    await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
    await page.locator("#menu button", { hasText: "编辑关系" }).first().click();
    await page.waitForSelector("#lgRelModal", { state: "visible", timeout: 3000 });
    ok("连线右键编辑打开预填弹窗",
      (await page.locator("#lgRelTitle").textContent()) === "编辑关系" &&
      (await page.locator("#lgRelLabel").inputValue()) === "同伴" &&
      !(await page.locator("#lgRelDel").isHidden()));
    await page.locator('#lgRelTypes .lg-rel-type[data-rtype="mentor"]').click();
    await page.locator("#lgRelLabel").fill("师徒");
    await page.locator("#lgRelOk").click();
    await page.waitForTimeout(750);
    const st6 = await waitState(page, (s) => {
      const r = s.rels.find((x) => x.id === r3.id);
      return r && r.type === "mentor" && r.label === "师徒";
    });
    const r3edit = st6.rels.find((x) => x.id === r3.id);
    ok("编辑关系保存成功", r3edit && r3edit.type === "mentor" && r3edit.label === "师徒", JSON.stringify(r3edit));

    const mid3c = await edgeMidpoint(page, r3.id);
    await page.mouse.dblclick(mid3c.x, mid3c.y);
    await page.waitForSelector("#lgRelModal", { state: "visible", timeout: 3000 }).catch(() => {});
    ok("双击连线打开编辑弹窗",
      await page.locator("#lgRelModal").isVisible() &&
      ((await page.locator("#lgRelTitle").textContent()) || "") === "编辑关系");
    await page.locator("#lgRelCancel").click();
    await page.waitForTimeout(350);

    console.log("双击节点 / 右键删除角色");
    const lcClick = await planetCenter(nodeL.locator(".lg-planet"));
    await page.mouse.dblclick(lcClick.x, lcClick.y);
    await page.waitForTimeout(450);
    ok("双击角色打开编辑并选中对应角色",
      await page.locator("#loreEditorForm").isVisible() &&
      (await page.locator("#lfName").inputValue()) === "洛琪希");
    const roleGeom = await page.evaluate(() => {
      const node = document.querySelector("#loreGraphNodes .lg-node.on");
      if (!node) return null;
      const role = node.querySelector(".lg-role");
      const planet = node.querySelector(".lg-planet");
      if (!role || !planet) return null;
      const rr = role.getBoundingClientRect();
      const pr = planet.getBoundingClientRect();
      return {
        roleBottom: rr.bottom, planetTop: pr.top,
        roleZ: getComputedStyle(role).zIndex,
        overlap: rr.bottom > pr.top
      };
    });
    ok("选中角色时浮起圈不遮挡「重要角色」文字框",
      !!roleGeom && roleGeom.overlap === false && Number(roleGeom.roleZ) >= 3,
      JSON.stringify(roleGeom));

    const mid3d = await edgeMidpoint(page, r3.id);
    await page.mouse.click(mid3d.x, mid3d.y, { button: "right" });
    await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
    await page.locator("#menu button", { hasText: "删除连线" }).first().click();
    await page.waitForTimeout(750);
    ok("右键删除连线后边数减 1", (await page.locator("#loreGraphSvg .lg-edge").count()) === 3);
    const st7 = await waitState(page, (s) => !s.rels.some((x) => x.id === r3.id));
    ok("删除连线已写入数据", !st7.rels.some((x) => x.id === r3.id));

    const rcDel = await planetCenter(nodeR.locator(".lg-planet"));
    await page.mouse.click(rcDel.x, rcDel.y, { button: "right" });
    await page.waitForSelector("#menu", { state: "visible", timeout: 3000 });
    await page.locator("#menu button", { hasText: "删除角色" }).first().click();
    await page.waitForSelector("#confirmPrompt", { state: "visible", timeout: 3000 });
    await page.locator("#cfOk").click();
    await page.waitForTimeout(850);
    ok("右键删除角色后节点数变为 2", (await page.locator("#loreGraphNodes .lg-node").count()) === 2);
    const st8 = await waitState(page, (s) => s.chars.length === 2 && s.rels.length === 0);
    ok("删除角色同时清理关联连线", st8.chars.length === 2 && st8.rels.length === 0,
      JSON.stringify({ chars: st8.chars.length, rels: st8.rels.length }));

    ok("全程无 JS 异常", jsErrors.length === 0, jsErrors.join(" | "));
    await ctx.close();
  } finally {
    await browser.close().catch(() => {});
    await server.close();
  }
  console.log(`\n通过 ${passed} 项，失败 ${failures.length} 项`);
  if (failures.length) {
    for (const f of failures) console.log("  ✗ " + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
