/* ============================================================================
   music.memory.mjs —— 验证「音乐记住上次听的那首 + 播放进度」

   要点：真实运行时 localStorage 不一定保得住（WebView2 的 private_mode 就会清空），
   所以这里特意**清掉 localStorage 再刷新**，验证后端 data/music_prefs.json 能兜住。

   用法：node tests/music.memory.mjs
   ============================================================================ */

import { spawn } from "node:child_process";
import { mkdtemp, mkdir, copyFile, cp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve(import.meta.dirname, "..");
const PYTHON = process.env.PYTHON || "python";

/* 自己生成指定长度的静音 WAV：Windows/Media 里的音效通常只有 1~2 秒，
   播不到「进度保存器」的 5 秒周期就结束了，测不出进度记忆。 */
function makeWav(seconds, sampleRate = 8000) {
  const n = seconds * sampleRate;
  const buf = Buffer.alloc(44 + n);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);          /* PCM */
  buf.writeUInt16LE(1, 22);          /* 单声道 */
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);          /* 8 bit */
  buf.write("data", 36);
  buf.writeUInt32LE(n, 40);
  buf.fill(128, 44);                 /* 8bit 静音 */
  return buf;
}

let passed = 0;
const failed = [];
function ok(name, cond, extra) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed.push(name); console.log(`  ✗ ${name}${extra ? " — " + extra : ""}`); }
}

async function startServer() {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "ws-music-"));
  await copyFile(path.join(ROOT, "app.py"), path.join(tmp, "app.py"));
  await copyFile(path.join(ROOT, "store.py"), path.join(tmp, "store.py"));
  await copyFile(path.join(ROOT, "exporter.py"), path.join(tmp, "exporter.py"));
  await copyFile(path.join(ROOT, "epub.py"), path.join(tmp, "epub.py"));
  await cp(path.join(ROOT, "web"), path.join(tmp, "web"), { recursive: true });

  const music = path.join(tmp, "music");
  for (const d of ["data", "projects", "exports"]) await mkdir(path.join(tmp, d), { recursive: true });
  /* 预置为老用户（已完成首次命名），避免命名弹窗挡住后续断言 */
  await writeFile(path.join(tmp, "data", "settings.json"), JSON.stringify({
    onboarded: true, workshopName: "物语工坊", penName: ""
  }), "utf8");
  await mkdir(music, { recursive: true });
  /* 文件名排序后 alpha 在前、beta 在后，方便断言「记住了第二首」；
     两个文件都给足长度，才测得出「播放进度」 */
  await writeFile(path.join(music, "alpha.wav"), makeWav(12));
  await writeFile(path.join(music, "beta.wav"), makeWav(20));
  /* 短的一首，用来验证「播完自动切下一首」 */
  await writeFile(path.join(music, "gamma.wav"), makeWav(3));

  const mainDoc = path.join(tmp, "main.txt");
  await writeFile(mainDoc, "序章\r\n第一章\r\n正文\r\n", "utf8");

  const env = {
    ...process.env,
    WS_MAIN_DOC: mainDoc,
    WS_PROJECTS: path.join(tmp, "projects"),
    WS_EXPORTS: path.join(tmp, "exports"),
    WS_MUSIC: music,
  };
  const proc = spawn(PYTHON, ["app.py", "--serve-only"], { cwd: tmp, env, stdio: ["ignore", "pipe", "pipe"] });

  const base = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("服务启动超时")), 30000);
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (c) => {
      buf += c;
      const m = buf.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (m) { clearTimeout(timer); resolve(m[0]); }
    });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("服务提前退出 " + code)); });
  });

  return {
    base, tmp,
    close: async () => {
      try { proc.kill(); } catch {}
      await new Promise((r) => setTimeout(r, 300));
      await rm(tmp, { recursive: true, force: true }).catch(() => {});
    },
  };
}

async function main() {
  const server = await startServer();
  const browser = await chromium.launch({ channel: "msedge", headless: !process.env.HEADED });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

  try {
    console.log("第一轮：播放并让它记住");
    await page.goto(server.base + "/index.html", { waitUntil: "load" });
    await page.waitForSelector("#shell");

    /* 等歌单加载完（bootDoc 里会调 WSMusic.load） */
    await page.waitForFunction(
      () => document.querySelector("#musicState") &&
            !document.querySelector("#musicState").textContent.includes("空"),
      { timeout: 15000 }
    );

    await page.locator("#musicBlock").click();
    await page.waitForTimeout(500);
    const names = await page.locator("#mpList .mp-item .mp-name").allTextContents();
    ok("歌单读到 3 首", names.length === 3, names.join("/"));

    /* 播放第二首（beta） */
    await page.locator("#mpList .mp-item").nth(1).click();
    await page.waitForTimeout(6500);   /* 等进度保存器跑至少一轮（5 秒） */

    const title1 = (await page.locator("#musicTitle").textContent()).trim();
    ok("正在播的是 beta", title1.includes("beta"), title1);

    const prefs1 = await page.evaluate(() => fetch("/api/music/prefs").then((r) => r.json()));
    ok("后端已存下曲目", !!(prefs1.prefs && prefs1.prefs.path), JSON.stringify(prefs1.prefs));
    ok("后端记录的进度 > 0", Number(prefs1.prefs.position) > 0,
      "position=" + prefs1.prefs.position);

    /* 关键一步：清掉 localStorage（模拟 private_mode / 换机器），再刷新 */
    console.log("\n第二轮：清空 localStorage 后刷新（模拟 WebView2 清空状态）");
    await page.evaluate(() => {
      try { localStorage.clear(); } catch {}
    });
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("#shell");
    await page.waitForTimeout(2500);   /* 等 loadMusic + syncPrefsFromServer */

    const title2 = (await page.locator("#musicTitle").textContent()).trim();
    ok("刷新后仍停在 beta（靠后端恢复）", title2.includes("beta"), title2);

    const prefs2 = await page.evaluate(() => fetch("/api/music/prefs").then((r) => r.json()));
    ok("后端记录的进度仍在", Number(prefs2.prefs.position) > 0, "position=" + prefs2.prefs.position);

    /* 模式也要能记住：切成随机 → 刷新 → 仍是随机 */
    console.log("\n第三轮：随机模式是否记住");
    await page.locator("#musicBlock").click();
    await page.waitForTimeout(400);
    await page.locator('[data-act="mode"]').click();   /* 列表 → 单曲 */
    await page.locator('[data-act="mode"]').click();   /* 单曲 → 随机 */
    await page.waitForTimeout(600);
    const mode1 = (await page.locator("#mpMode").textContent()).trim();
    ok("已切到随机", mode1 === "随机", mode1);

    await page.evaluate(() => { try { localStorage.clear(); } catch {} });
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(2500);
    await page.locator("#musicBlock").click();
    await page.waitForTimeout(400);
    const mode2 = (await page.locator("#mpMode").textContent()).trim();
    ok("刷新后仍是随机", mode2 === "随机", mode2);

    /* 第四轮：一首放完要自动接下一首
       （旧 bug：播完判定要求 playing=true，而 MCI 播完是 stopped，导致永远不切） */
    console.log("\n第四轮：播完自动下一首");
    await page.locator('[data-act="mode"]').click();      /* 随机 → 列表 */
    await page.waitForTimeout(500);
    const list = await page.evaluate(() =>
      [...document.querySelectorAll("#mpList .mp-item .mp-name")].map((x) => x.textContent));
    const gidx = list.indexOf("gamma");
    ok("歌单里有 gamma", gidx >= 0, list.join("/"));
    await page.locator("#mpList .mp-item").nth(gidx).click();
    await page.waitForTimeout(5500);                      /* gamma 3 秒，留足播完 + 切歌时间 */
    const afterTitle = (await page.locator("#musicTitle").textContent()).trim();
    ok("播完自动切到下一首", !afterTitle.includes("gamma"), afterTitle);

    /* 切过去的新歌必须从头播：resumeAt 只能作用于「上次那一首」，
       否则会出现「拉到末尾切歌，下一首从中间开始」的怪现象 */
    const st4 = await page.evaluate(() => fetch("/api/music/state").then((r) => r.json()));
    ok("切过去的新歌从头开始", Number(st4.state.position) < 3000,
      "position=" + st4.state.position + " length=" + st4.state.length);

    /* 第五轮：歌单排序可以切换 */
    console.log("\n第五轮：歌单排序");
    const panelStillOpen = await page.locator("#musicPanel").isVisible();
    if (!panelStillOpen) {
      console.log("  ！音乐面板在播放期间被关闭了，重新打开");
      await page.locator("#musicBlock").click();
      await page.waitForTimeout(700);
    }
    ok("音乐面板可打开", await page.locator("#musicPanel").isVisible());
    const sortBefore = (await page.locator("#mpSort").textContent()).trim();
    await page.locator("#mpSort").click();
    await page.waitForTimeout(500);
    const sortAfter = (await page.locator("#mpSort").textContent()).trim();
    ok("排序方式可切换", sortBefore !== sortAfter, `${sortBefore} → ${sortAfter}`);
    ok("切换后歌单数量不变", (await page.locator("#mpList .mp-item").count()) === 3);

    /* 第六轮：歌单搜索——只过滤显示，不动播放与顺序 */
    console.log("\n第六轮：歌单搜索");
    const names6 = await page.evaluate(() =>
      [...document.querySelectorAll("#mpList .mp-item .mp-name")].map((x) => x.textContent));
    const target6 = names6[0];
    const titleBefore = (await page.locator("#mpTitle").textContent()).trim();
    await page.fill("#mpSearch", target6);
    await page.waitForTimeout(350);
    ok("搜索后只剩匹配项", (await page.locator("#mpList .mp-item").count()) === 1,
      `查「${target6}」→ ${await page.locator("#mpList .mp-item").count()} 项`);
    ok("计数显示 匹配/总数", (await page.locator("#mpCount").textContent()).includes("/"),
      await page.locator("#mpCount").textContent());
    ok("搜索不改变正在播放", (await page.locator("#mpTitle").textContent()).trim() === titleBefore);
    await page.locator("#mpSearchClear").click();
    await page.waitForTimeout(350);
    ok("清除后恢复全部", (await page.locator("#mpList .mp-item").count()) === 3);
    ok("清除后搜索框为空", (await page.locator("#mpSearch").inputValue()) === "");
    await page.fill("#mpSearch", "不存在的歌");
    await page.waitForTimeout(350);
    ok("无匹配时显示空提示", (await page.locator("#mpList .mp-empty").count()) === 1);
    await page.locator("#mpSearchClear").click();
    await page.waitForTimeout(300);

    /* 收藏与自建歌单（在面板展开态下测试） */
    console.log("\n收藏与自建歌单");
    await page.locator("#mpList .mp-fav").first().click();
    await page.waitForTimeout(200);
    await page.locator('#mpPlaylists [data-pl="fav"]').click();
    await page.waitForTimeout(200);
    ok("收藏列表只显示已收藏曲目", await page.locator("#mpList .mp-item").count() === 1);
    await page.locator('#mpPlaylists [data-pl="all"]').click();
    await page.waitForTimeout(200);
    await page.locator("#mpAddPlaylist").click();
    await page.waitForTimeout(200);
    await page.locator("#tpInput").fill("燃曲");
    await page.locator("#tpOk").click();
    await page.waitForTimeout(200);
    ok("新建自定义歌单标签出现", await page.locator('#mpPlaylists [data-pl="燃曲"]').isVisible());
    await page.locator('#mpPlaylists [data-pl="all"]').click();
    await page.waitForTimeout(200);

    /* 第七轮：球形态悬停面板里打字，鼠标移开也不能自己收起
       （旧 bug：列表重建让鼠标瞬间“离开”面板，650ms 后自动关闭） */
    console.log("\n第七轮：球形态下输入不误关");
    await page.locator("#btnToBall").click();
    await page.waitForTimeout(500);
    ok("已切到音乐球", await page.locator("#musicBall").isVisible());
    await page.locator("#musicBall").hover();
    await page.waitForTimeout(700);
    ok("悬停展开面板", await page.locator("#musicPanel").isVisible());
    await page.locator("#mpSearch").click();
    await page.locator("#mpSearch").fill("a");
    await page.mouse.move(8, 8);          /* 鼠标离开面板，焦点仍留在搜索框 */
    await page.waitForTimeout(1100);
    ok("打字时面板不收起", await page.locator("#musicPanel").isVisible());
    await page.locator("#mpSearch").fill("");
    await page.locator("#musicBall").dblclick();
    await page.waitForTimeout(400);
    ok("双击球回到侧栏", await page.locator("#musicBlock").isVisible());

    /* 第八轮：界面缩放 120% 时球不能跑出视口（曾经按未缩放尺寸定位） */
    console.log("\n第八轮：缩放下球的位置");
    await page.evaluate(() => { document.body.style.zoom = "1.2"; });
    await page.locator("#btnToBall").click();
    await page.waitForTimeout(700);
    const ballInside = await page.evaluate(() => {
      const b = document.querySelector("#musicBall");
      const r = b.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 &&
        r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1;
    });
    ok("缩放下音乐球在视口内", ballInside);
    await page.evaluate(() => { document.body.style.zoom = ""; });
  } finally {
    await browser.close();
    await server.close();
  }

  console.log(`\n通过 ${passed} 项，失败 ${failed.length} 项`);
  if (failed.length) { console.error("失败项：" + failed.join(" / ")); process.exit(1); }
}

main().catch((e) => { console.error("测试崩溃：", e); process.exit(2); });
