/* ============================================================================
   epub.mjs —— 书库 EPUB 阅读测试（Playwright + Edge）

   覆盖：导入 EPUB → 书库卡片（目录/作者/封面）→ 阅读器渲染净化 HTML →
   插图加载、脚本/事件属性不生效、书内跳章、章节目录、翻页模式、阅读进度、书库搜索
   ============================================================================ */

import { spawn, spawnSync } from "node:child_process";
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

async function startServer() {
  return startTestServer({
    prefix: "ws-epub-",
    mainText: "第一卷\r\n第一章 起\r\n正文一\r\n",
    setup: async (ctx) => {
  /* 用 Python 标准库拼一本测试 EPUB（含两章、封面、插图、恶意脚本/事件属性、书内跳转） */
  const builder = path.join(ctx.tmp, "make_epub.py");
  await writeFile(builder, `
import base64, sys, zipfile
out = sys.argv[1]
png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
container = (
    '<?xml version="1.0" encoding="utf-8"?>'
    '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
    '<rootfiles><rootfile full-path="OEBPS/content.opf" '
    'media-type="application/oebps-package+xml"/></rootfiles></container>')
opf = (
    '<?xml version="1.0" encoding="utf-8"?>'
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bid">'
    '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
    '<dc:identifier id="bid">urn:uuid:epub-test</dc:identifier>'
    '<dc:title>异世界手记</dc:title><dc:creator>无名作者</dc:creator>'
    '<dc:language>zh-CN</dc:language><meta name="cover" content="cover-img"/>'
    '</metadata><manifest>'
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
    '<item id="cover-img" href="cover.png" media-type="image/png"/>'
    '<item id="pic" href="img/pic.png" media-type="image/png"/>'
    '<item id="tall" href="img/tall.bmp" media-type="image/bmp"/>'
    '<item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>'
    '<item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>'
    '</manifest><spine><itemref idref="ch1"/><itemref idref="ch2"/></spine></package>')
nav = (
    '<?xml version="1.0" encoding="utf-8"?>'
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">'
    '<body><nav epub:type="toc"><ol>'
    '<li><a href="ch1.xhtml">第一章 降临</a></li>'
    '<li><a href="ch2.xhtml">第二章 夜行</a></li>'
    '</ol></nav></body></html>')
ch1 = (
    '<?xml version="1.0" encoding="utf-8"?>'
    '<html xmlns="http://www.w3.org/1999/xhtml"><body>'
    '<h1>第一章 降临</h1>'
    '<p>第一章的正文来了。</p>'
    '<script>window.__evil = 1;</script>'
    '<p onclick="window.__clicked=1">带危险属性的段落。</p>'
    '<img src="img/tall.bmp" alt="插图" onerror="window.__imgErr=1"/>'
    '<p><a href="ch2.xhtml">跳到第二章</a> '
    '<a href="https://example.com/ext">外部链接</a> '
    '<a href="#note1">脚注一</a></p>'
    '<p id="note1">这是脚注内容。</p>'
    '</body></html>')
ch2 = (
    '<?xml version="1.0" encoding="utf-8"?>'
    '<html xmlns="http://www.w3.org/1999/xhtml"><body>'
    '<h1>第二章 夜行</h1><p>第二章的正文在这里。</p>'
    '<blockquote><p>引用的话。</p></blockquote></body></html>')
# 一张 600x1400 的竖版大图（24 位 BMP），用来验证按阅读窗口缩放
bw, bh = 600, 1400
row = bytes((0x20, 0x30, 0x40)) * bw
row += bytes((4 - len(row) % 4) % 4)
pix = row * bh
hdr = (b"BM" + (54 + len(pix)).to_bytes(4, "little") + bytes(4)
       + (54).to_bytes(4, "little") + (40).to_bytes(4, "little")
       + bw.to_bytes(4, "little", signed=True) + bh.to_bytes(4, "little", signed=True)
       + (1).to_bytes(2, "little") + (24).to_bytes(2, "little")
       + (0).to_bytes(4, "little") + len(pix).to_bytes(4, "little")
       + (2835).to_bytes(4, "little", signed=True) + (2835).to_bytes(4, "little", signed=True)
       + (0).to_bytes(4, "little") + (0).to_bytes(4, "little"))
tall_bmp = hdr + pix
with zipfile.ZipFile(out, "w") as z:
    z.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)
    z.writestr("META-INF/container.xml", container)
    z.writestr("OEBPS/content.opf", opf)
    z.writestr("OEBPS/nav.xhtml", nav)
    z.writestr("OEBPS/ch1.xhtml", ch1)
    z.writestr("OEBPS/ch2.xhtml", ch2)
    z.writestr("OEBPS/cover.png", png)
    z.writestr("OEBPS/img/pic.png", png)
    z.writestr("OEBPS/img/tall.bmp", tall_bmp)
`, "utf8");
  const epubPath = path.join(ctx.tmp, "异世界手记.epub");
  ctx.epubPath = epubPath;
  const r = spawnSync(PYTHON, [builder, epubPath], { cwd: ctx.tmp, encoding: "utf8" });
  if (r.status !== 0) throw new Error("生成测试 EPUB 失败：" + r.stderr);

    },
  });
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
    await page.waitForTimeout(600);
    await page.locator('.navitem[data-mode="read"]').click();
    await page.waitForTimeout(600);

    console.log("导入 EPUB");
    await page.locator("#btnImport").click();
    await page.waitForSelector("#importModal", { state: "visible", timeout: 3000 });
    await page.fill("#importPath", server.epubPath);
    await page.locator("#importByPath").click();
    await page.waitForFunction(() => document.querySelectorAll("#thumbgrid .bookcard").length >= 1, null, { timeout: 8000 });
    await waitUntil(async () => ((await page.locator("#thumbgrid .bookcard").count()) === 1), Math.max(400, 3000));
    ok("EPUB 导入后出现在书库", (await page.locator("#thumbgrid .bookcard").count()) === 1);
    const cardText = (await page.locator("#thumbgrid .bookcard").first().textContent()) || "";
    ok("书卡标题为 EPUB 元数据书名", cardText.includes("异世界手记"), cardText);
    ok("书卡标出 EPUB 与作者", cardText.includes("EPUB") && cardText.includes("无名作者"), cardText);
    ok("书卡使用 EPUB 内封面图",
      (await page.locator("#thumbgrid .bookcard .cover-img").count()) === 1);

    console.log("打开 EPUB 阅读器");
    await page.locator("#thumbgrid .bookcard").first().click();
    await page.waitForSelector("#readerView", { state: "visible", timeout: 5000 });
    await waitUntil(async () => (((await page.locator("#rbName").textContent()) || "").includes("异世界手记")), Math.max(700, 3000));
    ok("阅读器显示书名", ((await page.locator("#rbName").textContent()) || "").includes("异世界手记"));
    ok("打开显示第一章标题", ((await page.locator("#rtitle").textContent()) || "").trim() === "第一章 降临",
      await page.locator("#rtitle").textContent());
    ok("渲染章节 HTML 正文", ((await page.locator("#rtext .epub-content").textContent()) || "").includes("第一章的正文来了"));
    ok("章节标题没有重复显示",
      ((await page.locator("#rtext .epub-content h1").count()) === 0),
      await page.locator("#rtext .epub-content h1").count());
    ok("脚本标签被清除且未执行",
      (await page.evaluate(() => typeof window.__evil)) === "undefined");
    ok("事件属性被清除", (await page.locator("#rtext .epub-content [onclick]").count()) === 0);
    ok("外链被去掉可点击 href", (await page.locator("#rtext .epub-content a[href^='http']").count()) === 0);
    ok("书内跳章链接保留为 data-chapter", (await page.locator("#rtext .epub-content a.epub-jump").count()) >= 1);
    await page.waitForFunction(() => {
      const img = document.querySelector("#rtext .epub-content img");
      return img && img.complete && img.naturalWidth > 0;
    }, null, { timeout: 5000 }).catch(() => {});
    /* 阅读器从书库切过来后 fitEpubImages() 才会算出 --epub-img-max-h，且版面稳定前可能先写一次旧值；
       直接等「图片真的被缩到阅读区里」再做精确断言，避免和这一帧的时序赛跑 */
    await waitUntil(async () =>
      await page.evaluate(() => {
        const img = document.querySelector("#rtext .epub-content img");
        const body = document.querySelector("#readerBody");
        if (!img || !body || !body.clientHeight) return false;
        const r = img.getBoundingClientRect();
        return r.height > 0 && r.height <= body.clientHeight;
      }), Math.max(900, 3000));
    const imgInfo = await page.evaluate(() => {
      const img = document.querySelector("#rtext .epub-content img");
      if (!img) return null;
      const r = img.getBoundingClientRect();
      const body = document.querySelector("#readerBody");
      return {
        src: img.src, w: img.naturalWidth, h: img.naturalHeight,
        rw: Math.round(r.width), rh: Math.round(r.height),
        bw: body ? body.clientWidth : 0, bh: body ? body.clientHeight : 0,
        err: typeof window.__imgErr
      };
    });
    ok("插图通过资源接口加载成功",
      !!imgInfo && imgInfo.w === 600 && imgInfo.src.includes("/api/epub/asset"),
      JSON.stringify(imgInfo));
    ok("大图按阅读窗口缩放并完整显示",
      !!imgInfo && imgInfo.rh > 0 && imgInfo.rh <= imgInfo.bh && imgInfo.rw <= imgInfo.bw + 1 && imgInfo.rh < imgInfo.h,
      JSON.stringify(imgInfo));

    /* 点击插图：全屏放大灯箱 */
    await page.locator("#rtext .epub-content img").first().click();
    await page.waitForSelector("#imgLightbox", { state: "visible", timeout: 3000 });
    ok("点击插图打开全屏放大", await page.locator("#imgLightbox").isVisible());
    await page.waitForFunction(() => {
      const i = document.querySelector("#imgLbImg");
      return i && i.complete && i.naturalWidth > 0;
    }, null, { timeout: 3000 }).catch(() => {});
    const lbInfo = await page.evaluate(() => {
      const i = document.querySelector("#imgLbImg");
      return i ? { src: i.src, w: i.naturalWidth, h: i.naturalHeight } : null;
    });
    ok("全屏预览图加载成功且为原图尺寸",
      !!lbInfo && lbInfo.w === 600 && lbInfo.h === 1400 && lbInfo.src.includes("/api/epub/asset"),
      JSON.stringify(lbInfo));
    await page.keyboard.press("Escape");
    await waitUntil(async () => (await page.locator("#imgLightbox").isHidden()), Math.max(380, 3000));
    ok("按 Esc 关闭全屏预览", await page.locator("#imgLightbox").isHidden());
    await page.locator("#rtext .epub-content img").first().click();
    await page.waitForTimeout(300);
    await page.locator("#imgLbClose").click();
    await waitUntil(async () => (await page.locator("#imgLightbox").isHidden()), Math.max(380, 3000));
    ok("点关闭按钮可关闭全屏预览", await page.locator("#imgLightbox").isHidden());
    await page.locator("#rtext .epub-content img").first().click();
    await page.waitForTimeout(300);
    await page.locator("#imgLightbox").click({ position: { x: 8, y: 8 } });
    await waitUntil(async () => (await page.locator("#imgLightbox").isHidden()), Math.max(380, 3000));
    ok("点空白处可关闭全屏预览", await page.locator("#imgLightbox").isHidden());

    console.log("翻章 / 目录 / 跳转 / 翻页");
    await page.locator("#btnNext").click();
    await waitUntil(async () => {
      const title = ((await page.locator("#rtitle").textContent()) || "").trim();
      const txt = (await page.locator("#rtext .epub-content").textContent()) || "";
      return title === "第二章 夜行" && txt.includes("第二章的正文在这里");
    }, Math.max(500, 3000));
    ok("下一章切到第二章", ((await page.locator("#rtitle").textContent()) || "").trim() === "第二章 夜行",
      await page.locator("#rtitle").textContent());
    ok("第二章正文正确", ((await page.locator("#rtext .epub-content").textContent()) || "").includes("第二章的正文在这里"));
    ok("章节进度显示 2 / 2", ((await page.locator("#chapPos").textContent()) || "").includes("2 / 2"));
    await page.locator("#btnToggleSide").click();
    await waitUntil(async () => ((await page.locator("#readTree .chap").count()) === 2 &&
      ((await page.locator("#readTree").textContent()) || "").includes("第一章 降临")), Math.max(400, 3000));
    ok("目录抽屉列出 EPUB 章节",
      (await page.locator("#readTree .chap").count()) === 2 &&
      ((await page.locator("#readTree").textContent()) || "").includes("第一章 降临"));
    await page.locator("#readTree .chap").first().click();
    await waitUntil(async () => (((await page.locator("#rtitle").textContent()) || "").trim() === "第一章 降临"), Math.max(500, 3000));
    ok("点目录回到第一章", ((await page.locator("#rtitle").textContent()) || "").trim() === "第一章 降临");
    await page.locator("#rtext .epub-content a.epub-jump").first().click();
    await waitUntil(async () => (((await page.locator("#rtitle").textContent()) || "").trim() === "第二章 夜行"), Math.max(500, 3000));
    ok("书内跳章链接跳到第二章", ((await page.locator("#rtitle").textContent()) || "").trim() === "第二章 夜行");

    await page.locator("#btnPrev").click();
    await page.waitForTimeout(500);
    await page.locator("#btnReadMode").click();
    await waitUntil(async () => (await page.evaluate(() => document.body.classList.contains("read-paged"))), Math.max(500, 3000));
    ok("EPUB 可切换左右翻页模式", await page.evaluate(() => document.body.classList.contains("read-paged")));
    await page.locator("#btnReadMode").click();
    await page.waitForTimeout(300);

    console.log("返回书库 / 搜索 / 进度");
    await page.locator("#btnBack").click();
    await page.waitForTimeout(600);
    await page.fill("#libSearch", "第二章的正文");
    await page.locator("#btnLibFulltext").click();
    await waitUntil(async () => ((await page.locator("#libHits .libhit").count()) >= 1 &&
      ((await page.locator("#libHits").textContent()) || "").includes("第二章 夜行")), Math.max(900, 3000));
    ok("书库全文搜索能命中 EPUB 章节",
      (await page.locator("#libHits .libhit").count()) >= 1 &&
      ((await page.locator("#libHits").textContent()) || "").includes("第二章 夜行"),
      await page.locator("#libHits").textContent());
    await page.locator("#libHits .libhit").first().click();
    await page.waitForSelector("#readerView", { state: "visible", timeout: 5000 });
    await waitUntil(async () => (((await page.locator("#rtitle").textContent()) || "").trim() === "第二章 夜行"), Math.max(700, 3000));
    ok("点搜索结果直接打开命中章节", ((await page.locator("#rtitle").textContent()) || "").trim() === "第二章 夜行");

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
