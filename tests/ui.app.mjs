/* ============================================================================
   ui.app.mjs —— 音乐面板 + 设置页（主题 / 背景 / 字体 / 自检 / 关于）

   由 tests/ui.smoke.mjs 按域拆分而来：每个分片各自起隔离服务 + 一个 page，
   可单独运行（node tests/ui.app.mjs），由 npm run test:ui 依次跑完。

   用法：
     node tests/ui.app.mjs            # 无头
     HEADED=1 node tests/ui.app.mjs   # 有头，方便看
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

    /* ---- 4. 音乐面板 ---- */
    console.log("音乐与设置");
    await page.locator("#musicBlock").click();
    await waitUntil(async () => (await page.locator("#musicPanel").isVisible()), Math.max(400, 3000));
    ok("音乐面板打开", await page.locator("#musicPanel").isVisible());
    ok("空目录显示空态", (await page.locator("#mpTitle").textContent()).includes("空")
      || (await page.locator("#mpList").innerHTML()).includes("mp-empty"));

    // 点面板外应收起
    await page.mouse.click(700, 500);
    await waitUntil(async () => (await page.locator("#musicPanel").isHidden()), Math.max(350, 3000));
    ok("点空白收起音乐面板", await page.locator("#musicPanel").isHidden());

    /* ---- 5. 独立设置页 ---- */
    await page.locator("#btnTheme").click();
    await waitUntil(async () => (await page.locator("#view-settings").isVisible()), Math.max(450, 3000));
    ok("设置页打开", await page.locator("#view-settings").isVisible());
    ok("主题色卡 18 个", await page.locator("#themeGrid .theme-chip").count() === 18);
    ok("设置分类导航 6 个", await page.locator("#setNav .set-nav-item").count() === 6);

    await page.locator('#themeGrid .theme-chip[data-theme="teal"]').click();
    await waitUntil(async () => (await page.evaluate(() => document.body.dataset.theme) === "teal"), Math.max(250, 3000));
    ok("主题切换生效", await page.evaluate(() => document.body.dataset.theme) === "teal");

    // 自定义背景图（1×1 PNG → 前端压缩为 dataURL → 背景层开启；清除恢复）
    await page.locator("#setBgFile").setInputFiles({
      name: "bg.png",
      mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
    });
    await waitUntil(async () => (await page.evaluate(() =>
      document.body.classList.contains("has-bg") &&
      (document.querySelector("#bgLayer").style.backgroundImage || "").includes("data:image"))), Math.max(550, 3000));
    ok("选择背景图启用背景层", await page.evaluate(() =>
      document.body.classList.contains("has-bg") &&
      (document.querySelector("#bgLayer").style.backgroundImage || "").includes("data:image")));
    await page.locator("#btnClearBg").click();
    await waitUntil(async () => (await page.evaluate(() => !document.body.classList.contains("has-bg"))), Math.max(250, 3000));
    ok("清除背景图恢复默认", await page.evaluate(() => !document.body.classList.contains("has-bg")));

    // 操作 OSD
    ok("OSD 提示可显示", await page.evaluate(() => {
      window.osd("测试提示");
      const o = document.querySelector("#osd");
      return !!o && o.classList.contains("show") && o.textContent === "测试提示";
    }));

    // 写作 / 阅读字体：系统字体选择弹层（用 route 模拟 /api/fonts，不依赖本机字体扫描）
    await page.route("**/api/fonts*", (route) => route.fulfill({
      status: 200, contentType: "application/json; charset=utf-8",
      body: JSON.stringify({ ok: true, fonts: ["测试字体甲", "测试字体乙", "宋体"], scanned: true, cached: false }),
    }));
    await page.locator('#setNav .set-nav-item[data-sec="read"]').click();
    await waitUntil(async () => (await page.locator("#setWriteFontBtn").isVisible() && await page.locator("#setReadFontBtn").isVisible()), Math.max(250, 3000));
    ok("设置里有写作字体 / 阅读字体两项",
      await page.locator("#setWriteFontBtn").isVisible() && await page.locator("#setReadFontBtn").isVisible());
    await page.locator("#setWriteFontBtn").click();
    await page.waitForSelector("#fontPickerModal", { state: "visible", timeout: 3000 });
    await page.waitForSelector('#fontPickerList [data-font-pick="测试字体甲"]', { state: "visible", timeout: 3000 });
    ok("字体选择弹层列出系统字体",
      (await page.locator("#fontPickerList [data-font-pick]").count()) === 3,
      String(await page.locator("#fontPickerList [data-font-pick]").count()));
    await page.fill("#fontPickerSearch", "甲");
    await waitUntil(async () => ((await page.locator("#fontPickerList [data-font-pick]").count()) === 1), Math.max(150, 3000));
    ok("字体搜索能过滤", (await page.locator("#fontPickerList [data-font-pick]").count()) === 1);
    await page.locator("#fontPickerList [data-font-fav]").first().click();
    await waitUntil(async () => (((await page.locator("#fontPickerList [data-font-fav]").first().textContent()) || "").includes("★")), Math.max(150, 3000));
    ok("点 ☆ 收藏字体变成 ★",
      ((await page.locator("#fontPickerList [data-font-fav]").first().textContent()) || "").includes("★"));
    await page.locator("#fontPickerList [data-font-pick]").first().click();
    await waitUntil(async () => (await page.locator("#fontPickerModal").isHidden() &&
      (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--write-font"))).includes("测试字体甲")), Math.max(250, 3000));
    ok("选写作字体后弹层关闭、--write-font 生效",
      await page.locator("#fontPickerModal").isHidden() &&
      (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--write-font"))).includes("测试字体甲"));
    await page.locator("#setReadFontBtn").click();
    await page.waitForSelector("#fontPickerModal", { state: "visible", timeout: 3000 });
    await page.waitForTimeout(250);
    await page.locator('#fontPickerList [data-font-pick="测试字体乙"]').click();
    await waitUntil(async () => ((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-font"))).includes("测试字体乙")), Math.max(250, 3000));
    ok("选阅读字体后 --read-font 生效",
      (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--read-font"))).includes("测试字体乙"));
    await page.unroute("**/api/fonts*");

    // 切到「写作」分类再改今日目标
    await page.locator('#setNav .set-nav-item[data-sec="write"]').click();
    await waitUntil(async () => (await page.locator('#view-settings .set-sec[data-sec="write"]').isVisible()), Math.max(250, 3000));
    ok("设置分类切换生效", await page.locator('#view-settings .set-sec[data-sec="write"]').isVisible());
    ok("自动保存默认 1.5 秒",
      Number(await page.locator("#setAutoSave").inputValue()) === 1.5,
      await page.locator("#setAutoSave").inputValue());
    await page.locator("#setGoal").fill("5000");
    await page.locator("#setGoal").dispatchEvent("change");
    await waitUntil(async () => ((await page.locator("#todayGoalLabel").textContent()).includes("5,000")), Math.max(150, 3000));
    ok("今日目标更新", (await page.locator("#todayGoalLabel").textContent()).includes("5,000"));
    await page.locator('#view-settings .set-sec[data-sec="write"] .set-row[data-reset="dailyGoal"] .set-reset').click();
    await waitUntil(async () => ((await page.locator("#todayGoalLabel").textContent()).includes("12,000")), Math.max(150, 3000));
    ok("设置单项恢复默认生效", (await page.locator("#todayGoalLabel").textContent()).includes("12,000"));

    // 搜索过滤
    await page.fill("#setSearch", "字号");
    await waitUntil(async () => (await page.locator('#view-settings .set-sec[data-sec="read"]').isVisible() &&
      await page.locator('#view-settings .set-sec[data-sec="about"]').isHidden()), Math.max(250, 3000));
    ok("设置搜索过滤生效",
      await page.locator('#view-settings .set-sec[data-sec="read"]').isVisible() &&
      await page.locator('#view-settings .set-sec[data-sec="about"]').isHidden());
    await page.fill("#setSearch", "");
    await page.waitForTimeout(200);

    // 关于分类
    await page.locator('#setNav .set-nav-item[data-sec="about"]').click();
    await waitUntil(async () => (await page.locator('#view-settings .set-sec[data-sec="about"]').isVisible()), Math.max(220, 3000));
    ok("切到关于分类", await page.locator('#view-settings .set-sec[data-sec="about"]').isVisible());

    ok("关于页有联系邮箱（带复制按钮）",
      ((await page.locator("#aboutMail").textContent()) || "").trim() === "2031530984@qq.com" &&
      (await page.locator("#btnCopyMail").count()) === 1);

    /* 关于页 · 赞赏码：默认模糊，点一下看清 */
    ok("关于页有赞赏码卡片（默认模糊）",
      (await page.locator("#aboutDonate .donate-card img").count()) === 2 &&
      (await page.evaluate(() => getComputedStyle(document.querySelector("#aboutDonate .donate-card img")).filter)).includes("blur"));
    await page.locator("#aboutDonate .donate-card").first().click();
    await waitUntil(async () => (await page.locator("#aboutDonate .donate-card").first().evaluate((el) => el.classList.contains("clear"))), Math.max(250, 3000));
    ok("点一下赞赏码变清晰",
      await page.locator("#aboutDonate .donate-card").first().evaluate((el) => el.classList.contains("clear")));
    await page.locator("#aboutDonate .donate-card").first().click();
    await page.waitForTimeout(200);

    // 数据与备份：自检
    await page.locator('#setNav .set-nav-item[data-sec="data"]').click();
    await page.waitForTimeout(250);
    await page.locator("#btnSelfcheck").click();
    await waitUntil(async () => ((await page.locator("#selfcheckList .sc-row").count()) >= 7), Math.max(650, 3000));
    ok("一键自检有结果", (await page.locator("#selfcheckList .sc-row").count()) >= 7);
    ok("一键自检正常项存在", (await page.locator('#selfcheckList .sc-row[data-s="ok"]').count()) >= 3);
    ok("数据目录已填充", ((await page.locator("#setDataDir").textContent()) || "").trim().length > 0);

    // 关闭设置页返回原模式
    await page.locator("#settingsClose").click();
    await waitUntil(async () => (await page.locator("#view-settings").isHidden()), Math.max(450, 3000));
    ok("设置页可关闭", await page.locator("#view-settings").isHidden());
    ok("关闭设置页后回到原模式",
      await page.evaluate(() => !document.body.classList.contains("settings-open")
        && document.querySelectorAll(".view.on").length === 1));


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
