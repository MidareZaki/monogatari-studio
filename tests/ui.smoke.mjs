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
  const tmp = await mkdtemp(path.join(os.tmpdir(), "ws-ui-"));
  await copyFile(path.join(ROOT, "app.py"), path.join(tmp, "app.py"));
  await cp(path.join(ROOT, "web"), path.join(tmp, "web"), { recursive: true });

  const dirs = {
    data: path.join(tmp, "data"),
    music: path.join(tmp, "music"),
    projects: path.join(tmp, "projects"),
    exports: path.join(tmp, "exports"),
  };
  for (const d of Object.values(dirs)) await mkdir(d, { recursive: true });

  const mainDoc = path.join(tmp, "main.txt");
  await writeFile(mainDoc, "序章\r\n第一章 起\r\n正文一\r\n第二章 承\r\n正文二\r\n", "utf8");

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
      if (m) {
        clearTimeout(timer);
        resolve(m[0]);
      }
    });
    proc.stderr.on("data", (c) => process.env.VERBOSE && process.stderr.write(c));
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("服务提前退出，code=" + code));
    });
  });

  return {
    base,
    mainDoc,
    tmp,
    close: async () => {
      try { proc.kill(); } catch { /* 忽略 */ }
      await new Promise((r) => setTimeout(r, 300));
      await rm(tmp, { recursive: true, force: true }).catch(() => {});
    },
  };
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
    ok("页面加载出壳层", await page.locator("#shell").count() === 1);
    ok("模式为 daily", await page.evaluate(() => document.body.dataset.mode) === "daily");
    ok("编辑器可编辑", await page.locator("#dailyEditor .cm-content").getAttribute("contenteditable") === "true");

    // 新建标签
    await page.locator("#view-daily .tab.plus").click();
    await page.waitForTimeout(300);
    ok("新建标签生效", await page.locator("#view-daily .tab:not(.plus)").count() >= 1);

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

    // 打开书
    await page.locator("#thumbgrid .bookcard").first().click();
    await page.waitForTimeout(700);
    ok("阅读器打开", await page.locator("#readerView").isVisible());
    ok("书名已填充", (await page.locator("#rbName").textContent()).trim().length > 0);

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

    // 最后再开目录抽屉（展开后会覆盖顶栏按钮）
    await page.locator("#btnToggleSide").click();
    await page.waitForTimeout(400);
    ok("目录抽屉打开", await page.locator("#readerDrawer").isVisible());
    ok("目录里能看到书签", await page.locator("#bmList .bm-item").count() === 1);

    /* ---- 4. 连载 ---- */
    console.log("连载模式");
    await page.locator('.navitem[data-mode="serial"]').click();
    await page.waitForTimeout(600);
    ok("切到连载", await page.evaluate(() => document.body.dataset.mode) === "serial");
    ok("项目卡出现", await page.locator("#serialGrid .bookcard").count() >= 1);

    await page.locator("#serialGrid .bookcard").first().click();
    await page.waitForTimeout(900);
    ok("写作界面打开", await page.locator("#serialEditor").isVisible());
    ok("章节列表非空", await page.locator("#serialList .citem").count() >= 1);

    /* 新建章节：标题留空应当自动编号并真的建出来
       （曾经的 bug：askText 把空串当取消，点确认后毫无反应）
       同时校验请求体不带 volume 字段——后端靠「没有这个键」来判断继承最后一卷 */
    const beforeNew = await page.locator("#serialList .citem").count();
    await page.locator("#btnNewChapter").click();
    await page.waitForTimeout(400);
    const appendReqP = page.waitForRequest((r) => r.url().includes("/api/project/append"));
    await page.locator('#serialNewMenu [data-act="chapter"]').click();
    await page.waitForTimeout(450);
    await page.locator("#tpInput").fill("");
    await page.locator("#tpOk").click();
    const appendBody = JSON.parse((await appendReqP).postData() || "{}");
    ok("新建章节请求不带 volume 字段", !("volume" in appendBody), JSON.stringify(appendBody));
    await page.waitForTimeout(900);
    const afterNew = await page.locator("#serialList .citem").count();
    ok("留空新建章节会真的建出来", afterNew === beforeNew + 1, `${beforeNew} → ${afterNew}`);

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

    /* ---- 5. 设置抽屉 ---- */
    await page.locator("#btnTheme").click();
    await page.waitForTimeout(350);
    ok("设置抽屉打开", await page.locator("#settingsDrawer").isVisible());
    ok("主题色卡 12 个", await page.locator("#themeGrid .theme-chip").count() === 12);

    await page.locator('#themeGrid .theme-chip[data-theme="teal"]').click();
    await page.waitForTimeout(250);
    ok("主题切换生效", await page.evaluate(() => document.body.dataset.theme) === "teal");

    // 关掉设置抽屉（它的遮罩会盖住侧栏）
    await page.locator("#settingsDrawer .sd-close").click();
    await page.waitForTimeout(400);
    ok("设置抽屉可关闭", await page.locator("#settingsDrawer").isHidden());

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
