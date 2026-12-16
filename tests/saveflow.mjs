/* ============================================================================
   saveflow.mjs —— 保存流程与默认保存文件夹测试（Playwright + Edge）

   覆盖：
   1. 新建未落盘标签点保存（Ctrl+S）→ 先提示并自动打开「另存为」窗口
   2. 另存为成功 → 弹出「设置为默认保存文件夹？」
      - 勾选「我知道了，不再展示」+ 暂不设置 → noDefaultDirTip=true，defaultSaveDir 仍为空
   3. 重置为新设备：另存为后点「设为默认」→ defaultSaveDir 写入 settings.json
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
  const tmp = await mkdtemp(path.join(os.tmpdir(), "ws-save-"));
  await copyFile(path.join(ROOT, "app.py"), path.join(tmp, "app.py"));
  await copyFile(path.join(ROOT, "store.py"), path.join(tmp, "store.py"));
  await copyFile(path.join(ROOT, "exporter.py"), path.join(tmp, "exporter.py"));
  await copyFile(path.join(ROOT, "epub.py"), path.join(tmp, "epub.py"));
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
  await writeFile(mainDoc, "序章\r\n第一章 起\r\n正文一\r\n", "utf8");
  const savedDir = path.join(tmp, "saved");
  await mkdir(savedDir, { recursive: true });

  const env = {
    ...process.env,
    WS_MAIN_DOC: mainDoc,
    WS_PROJECTS: dirs.projects,
    WS_EXPORTS: dirs.exports,
    WS_MUSIC: dirs.music,
  };
  const proc = spawn(PYTHON, ["app.py", "--serve-only"], {
    cwd: tmp,
    env,
    stdio: ["ignore", "pipe", "pipe"],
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
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("服务提前退出，code=" + code));
    });
  });

  return {
    base,
    tmp,
    savedDir,
    close: async () => {
      try { proc.kill(); } catch { /* 忽略 */ }
      await new Promise((r) => setTimeout(r, 300));
      await rm(tmp, { recursive: true, force: true }).catch(() => {});
    },
  };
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
    await page.waitForTimeout(350);
    ok("点「暂不设置」后弹窗关闭", await page.locator("#defaultDirModal").isHidden());
    const st1 = await waitSettings(server.base, (s) => s.noDefaultDirTip === true);
    ok("勾选「不再展示」已写入设置", st1.noDefaultDirTip === true && !st1.defaultSaveDir,
      JSON.stringify({ tip: st1.noDefaultDirTip, dir: st1.defaultSaveDir }));
    await c1.ctx.close();
    await new Promise((r) => setTimeout(r, 500));

    /* ================= 第二轮：设为默认 → 新标签直接保存到默认目录 ================= */
    await postSettings(server.base, { onboarded: true, workshopName: "物语工坊", penName: "" });
    console.log("第二轮：另存为后设为默认 → 新标签直接保存到默认目录");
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
    ok("点「设为默认」后弹窗关闭", await page2.locator("#defaultDirModal").isHidden());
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
