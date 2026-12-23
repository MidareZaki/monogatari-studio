/* ============================================================================
   saveflow.mjs —— 保存流程与默认保存文件夹测试（Playwright + Edge）

   覆盖：
   1. 新建未落盘标签点保存（Ctrl+S）→ 先提示并自动打开「另存为」窗口
   2. 另存为成功 → 弹出「要把这个设成默认保存文件夹吗？」
      - 勾选「知道了，不用再问」+ 先不用 → noDefaultDirTip=true，defaultSaveDir 仍为空
   3. 重置为新设备：另存为后点「设成默认」→ defaultSaveDir 写入 settings.json
   4. 已设置默认文件夹后：新标签点保存 → 不弹另存为、不弹询问，直接保存到默认目录；
      同名文件已存在时不覆盖，自动加序号另存
   5. 设置页：默认保存文件夹显示 / 手动输入选择 / 清除

   用法：node tests/saveflow.mjs（HEADED=1 有头）
   ============================================================================ */

import { spawn } from "node:child_process";
import { mkdtemp, mkdir, copyFile, cp, writeFile, readFile, readdir, rm } from "node:fs/promises";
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

async function startServer() {
  return startTestServer({
    prefix: "ws-save-",
    mainText: "序章\r\n第一章 起\r\n正文一\r\n",
    setup: async (ctx) => {
      const savedDir = path.join(ctx.tmp, "saved");
      await mkdir(savedDir, { recursive: true });
      ctx.savedDir = savedDir;
    },
  });
}

async function getSettings(base) {
  const r = await fetch(base + "/api/settings");
  const j = await r.json();
  return (j && j.settings) || {};
}

async function waitSettings(base, pred, ms = 3000) {
  const deadline = Date.now() + ms;
  let last = {};
  while (Date.now() < deadline) {
    last = await getSettings(base);
    if (pred(last)) return last;
    await new Promise((r) => setTimeout(r, 120));
  }
  return last;
}

async function postSettings(base, obj) {
  await fetch(base + "/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ settings: obj }),
  });
}

async function waitBoot(page) {
  await page.goto("about:blank");
}

function normPath(s) {
  return String(s || "").replace(/[\\/]+$/, "").replace(/\\/g, "/").toLowerCase();
}

async function openApp(browser, base, jsErrors) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => jsErrors.push(String(e)));
  await page.goto(base + "/index.html", { waitUntil: "load" });
  await page.waitForFunction(() => {
    const v = document.querySelector("#bootVeil");
    return !v || v.hidden;
  }, null, { timeout: 8000 });
  await page.waitForTimeout(550);
  return { ctx, page };
}

async function newTabAndType(page, text) {
  await page.locator("#view-daily .tab.plus").click();
  await page.waitForTimeout(380);
  await page.locator("#dailyEditor .cm-content").click();
  await page.keyboard.insertText(text);
  await page.waitForTimeout(300);
}

async function main() {
  const server = await startServer();
  console.log(`服务就绪：${server.base}\n`);
  const browser = await chromium.launch({
    channel: "msedge",
    headless: !process.env.HEADED,
  });
  const jsErrors = [];

  try {
    /* ================= 第一轮：未设置默认文件夹，勾选不再展示 ================= */
    console.log("第一轮：未落盘新标签保存 → 另存为 → 弹默认文件夹询问");
    const c1 = await openApp(browser, server.base, jsErrors);
    const page = c1.page;
    await newTabAndType(page, "保存流程测试一");
    await page.locator(".js-save").first().click();
    await page.waitForSelector("#fileDialog", { state: "visible", timeout: 5000 });
    ok("点击工具栏保存图标会打开另存为窗口", await page.locator("#fileDialog").isVisible());
    ok("另存为窗口标题正确", ((await page.locator("#fdTitle").textContent()) || "").includes("另存为"));

    const firstPath = path.join(server.savedDir, "新稿.txt");
    await page.fill("#fdName", firstPath);
    await page.locator("#fdOk").click();
    await page.waitForSelector("#defaultDirModal", { state: "visible", timeout: 5000 });
    ok("另存为成功后弹出默认保存文件夹询问", await page.locator("#defaultDirModal").isVisible());
    const ddShown = ((await page.locator("#ddPath").textContent()) || "").trim();
    ok("弹窗显示刚才保存的文件夹", normPath(ddShown) === normPath(server.savedDir), ddShown + " vs " + server.savedDir);
    ok("另存为的文件已经真的落盘", (await readFile(firstPath, "utf8")).includes("保存流程测试一"));

    await page.locator("#ddNever").check();
    await page.locator("#ddLater").click();
    await waitUntil(async () => (await page.locator("#defaultDirModal").isHidden()), Math.max(350, 3000));
    ok("点「先不用」后弹窗关闭", await page.locator("#defaultDirModal").isHidden());
    const st1 = await waitSettings(server.base, (s) => s.noDefaultDirTip === true);
    ok("勾选「不再展示」已写入设置", st1.noDefaultDirTip === true && !st1.defaultSaveDir,
      JSON.stringify({ tip: st1.noDefaultDirTip, dir: st1.defaultSaveDir }));
    await c1.ctx.close();
    await new Promise((r) => setTimeout(r, 500));

    /* ================= 第二轮：设成默认 → 新标签直接保存到默认目录 ================= */
    await postSettings(server.base, { onboarded: true, workshopName: "物语工坊", penName: "" });
    console.log("第二轮：另存为后设成默认 → 新标签直接保存到默认目录");
    const c2 = await openApp(browser, server.base, jsErrors);
    const page2 = c2.page;
    await newTabAndType(page2, "保存流程测试二");
    await page2.keyboard.press("Control+s");
    await page2.waitForSelector("#fileDialog", { state: "visible", timeout: 5000 });
    const secondPath = path.join(server.savedDir, "第二稿.txt");
    await page2.fill("#fdName", secondPath);
    await page2.locator("#fdOk").click();
    await page2.waitForSelector("#defaultDirModal", { state: "visible", timeout: 5000 });
    await page2.locator("#ddOk").click();
    await page2.waitForTimeout(400);
    ok("点「设成默认」后弹窗关闭", await page2.locator("#defaultDirModal").isHidden());
    const st2 = await waitSettings(server.base, (s) => !!s.defaultSaveDir);
    ok("默认保存文件夹写入设置", normPath(st2.defaultSaveDir) === normPath(server.savedDir), st2.defaultSaveDir);

    /* 新标签直接保存到默认目录；同名已有文件时不覆盖，自动加序号 */
    await page2.locator("#view-daily .tab.plus").click();
    await page2.waitForTimeout(400);
    const tabName = ((await page2.locator("#view-daily .tab.on").textContent()) || "").replace("×", "").trim();
    const conflictName = /\.[a-z0-9]+$/i.test(tabName) ? tabName : (tabName || "未命名") + ".txt";
    await writeFile(path.join(server.savedDir, conflictName), "原有文件内容", "utf8");
    await page2.locator("#dailyEditor .cm-content").click();
    await page2.keyboard.insertText("直接保存到默认目录的正文");
    await page2.waitForTimeout(300);
    await page2.keyboard.press("Control+s");
    await page2.waitForTimeout(1200);
    ok("有默认文件夹后新标签保存不弹另存为窗口", await page2.locator("#fileDialog").isHidden());
    ok("有默认文件夹后新标签保存不弹默认文件夹询问", await page2.locator("#defaultDirModal").isHidden());
    const files = await readdir(server.savedDir);
    const originalKept = files.includes(conflictName) &&
      (await readFile(path.join(server.savedDir, conflictName), "utf8")) === "原有文件内容";
    let directName = "";
    for (const f of files) {
      if (f === "新稿.txt" || f === "第二稿.txt" || f === conflictName) continue;
      try {
        const txt = await readFile(path.join(server.savedDir, f), "utf8");
        if (txt.includes("直接保存到默认目录的正文")) { directName = f; break; }
      } catch (e) { /* 忽略 */ }
    }
    ok("新标签已直接保存到默认文件夹", !!directName, files.join(", "));
    ok("同名文件未被覆盖（自动换名另存）", originalKept && !!directName && directName !== conflictName,
      conflictName + " / " + directName);
    ok("自动换名的文件名带序号", directName.includes("(2)"), directName);

    /* 保存失败（模拟 /api/save 返回 500）→ 状态栏提示稍后重试、dirty 保留 → 5 秒后自动重试成功 */
    let failNextSave = true;
    await page2.route("**/api/save", (route) => {
      if (failNextSave) {
        failNextSave = false;
        return route.fulfill({
          status: 500,
          contentType: "application/json; charset=utf-8",
          body: JSON.stringify({ ok: false, error: "模拟磁盘忙" }),
        });
      }
      return route.continue();
    });
    await page2.locator("#dailyEditor .cm-content").click();
    await page2.keyboard.insertText("保存失败自动重试测试");
    await page2.waitForTimeout(2200);        /* 1.5 秒自动保存撞上失败 */
    const failState = ((await page2.locator("#stSave").textContent()) || "").trim();
    ok("保存失败后状态栏提示稍后重试", failState.includes("保存失败") && failState.includes("重试"), failState);
    let retried = true;
    try {
      await page2.waitForFunction(
        () => {
          const t = ((document.querySelector("#stSave") || {}).textContent || "");
          return t.includes("自动保存") || t.includes("已保存") || t.includes("已保存到默认文件夹");
        }, null, { timeout: 9000 });
    } catch (e) { retried = false; }
    const docAfterRetry = directName ? await readFile(path.join(server.savedDir, directName), "utf8") : "";
    ok("保存失败后 5 秒自动重试成功并落盘",
      retried && docAfterRetry.includes("保存失败自动重试测试"),
      ((await page2.locator("#stSave").textContent()) || "").trim());
    await page2.unroute("**/api/save");

    /* 保存竞态：第一笔 /api/save 延迟 900ms；在飞期间继续打字（B）→ 回包不能清掉 B 的未保存态，B 必须落盘 */
    let slowSave = true;
    await page2.route("**/api/save", async (route) => {
      if (slowSave) { slowSave = false; await new Promise((r) => setTimeout(r, 900)); }
      return route.continue();
    });
    await page2.locator("#dailyEditor .cm-content").click();
    await page2.keyboard.insertText("竞态A");
    await page2.waitForTimeout(1650);                    /* 1.5 秒自动保存发出（慢回包在飞） */
    await page2.keyboard.insertText("竞态B");
    await page2.keyboard.press("Control+s");             /* 手动保存：要等最新一版也落盘 */
    let raceSaved = true;
    try {
      await page2.waitForFunction(() => {
        const t = ((document.querySelector("#stSave") || {}).textContent || "");
        return (t.includes("已保存") || t.includes("自动保存")) && !t.includes("保存失败");
      }, null, { timeout: 5000 });
    } catch (e) { raceSaved = false; }
    await page2.waitForTimeout(300);
    const raceDoc = directName ? await readFile(path.join(server.savedDir, directName), "utf8") : "";
    const raceState = ((await page2.locator("#stSave").textContent()) || "").trim();
    ok("保存竞态：慢回包不会清掉新改动的未保存态，B 最终落盘", raceSaved && raceDoc.includes("竞态B"), "state=" + raceState + " | " + raceDoc.slice(-60));
    await page2.unroute("**/api/save");

    /* ================= 设置页：显示 / 清除 / 手动输入设置 ================= */
    console.log("设置页：默认保存文件夹查看 / 清除 / 手动设置");
    await page2.locator("#btnTheme").click();
    await page2.waitForTimeout(450);
    await page2.locator('#setNav .set-nav-item[data-sec="data"]').click();
    await page2.waitForTimeout(300);
    ok("设置页显示当前默认保存文件夹",
      normPath(await page2.locator("#setDefaultDirText").textContent()) === normPath(server.savedDir),
      await page2.locator("#setDefaultDirText").textContent());
    ok("设置页「不再询问」与提示状态一致（未勾选）", !(await page2.locator("#setNoDefaultDirTip").isChecked()));
    await page2.locator("#btnClearDefaultDir").click();
    await page2.waitForTimeout(400);
    ok("清除后显示未设置", ((await page2.locator("#setDefaultDirText").textContent()) || "").includes("未设置"));
    const st3 = await waitSettings(server.base, (s) => !s.defaultSaveDir, 2500);
    ok("清除后设置已落盘", !st3.defaultSaveDir, JSON.stringify(st3.defaultSaveDir || ""));

    await page2.locator("#btnPickDefaultDir").click();
    await page2.waitForSelector("#textPrompt", { state: "visible", timeout: 3000 });
    await page2.fill("#tpInput", server.savedDir);
    await page2.locator("#tpOk").click();
    await page2.waitForTimeout(500);
    ok("手动输入路径后设置页即时显示",
      normPath(await page2.locator("#setDefaultDirText").textContent()) === normPath(server.savedDir),
      await page2.locator("#setDefaultDirText").textContent());
    const st4 = await waitSettings(server.base, (s) => !!s.defaultSaveDir, 2500);
    ok("手动设置的默认文件夹已落盘", normPath(st4.defaultSaveDir) === normPath(server.savedDir), st4.defaultSaveDir);
    await c2.ctx.close();

    ok("全程无 JS 异常", jsErrors.length === 0, jsErrors.join(" | "));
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

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
