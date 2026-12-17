#!/usr/bin/env node
/**
 * scripts/build-installer.mjs —— 生成安装包（安装程序 + 卸载程序）。
 *
 * 用 Windows 自带的 csc.exe（.NET Framework 4）把 installer/*.cs 编成 exe，
 * 再把发布版（dist-pub-lab/WritingStudio，带赞赏码）复制进 payload/：
 *
 *   dist-pub-lab/installer/
 *     物语工坊安装程序.exe     ← 双击安装（选目录 / 桌面快捷方式 / 开始菜单 / 卸载登记）
 *     payload/
 *       物语工坊.exe + _internal/   ← 程序本体
 *       卸载物语工坊.exe            ← 安装时一起复制进安装目录
 *
 * 前置：先跑过 `npm run build:public`（发布版，带赞赏码）。
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const AI = path.resolve(ROOT, "..");
const PUB = path.join(AI, "dist-pub-lab", "WritingStudio");
const OUT = path.join(AI, "dist-pub-lab", "installer");
const PAYLOAD = path.join(OUT, "payload");
const CSC = path.join(process.env.WINDIR || "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
const ICON = path.join(ROOT, "assets", "app.ico");   /* 安装/卸载程序也带软件图标 */

if (!existsSync(CSC)) {
  console.error("找不到 csc.exe：" + CSC + "（需要 .NET Framework 4 的编译器）");
  process.exit(1);
}
if (!existsSync(path.join(PUB, "物语工坊.exe"))) {
  console.error("还没打发布版：" + PUB + " 里没有 物语工坊.exe —— 先跑 npm run build:public");
  process.exit(1);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(PAYLOAD, { recursive: true });

console.log("1/3 复制发布版到 payload");
cpSync(path.join(PUB, "物语工坊.exe"), path.join(PAYLOAD, "物语工坊.exe"));
cpSync(path.join(PUB, "_internal"), path.join(PAYLOAD, "_internal"), { recursive: true });

function compile(src, out, refs) {
  console.log("2/3 编译 " + src + " → " + path.basename(out));
  execFileSync(CSC, [
    "/nologo", "/codepage:65001", "/target:winexe", "/optimize+",
    "/out:" + out,
    "/win32icon:" + ICON,
    ...refs,
    path.join(ROOT, "installer", src),
  ], { stdio: "inherit" });
}

const winRefs = ["/r:System.Windows.Forms.dll", "/r:System.Drawing.dll", "/r:System.dll"];
compile("uninstall.cs", path.join(PAYLOAD, "卸载物语工坊.exe"), winRefs);
compile("setup.cs", path.join(OUT, "物语工坊安装程序.exe"), winRefs);

console.log("3/3 完成");
console.log("安装包在：" + OUT);
console.log("  - 物语工坊安装程序.exe（双击安装）");
console.log("  - payload/（程序本体 + 卸载物语工坊.exe）");
console.log("分发时把整个 installer 文件夹打成一个 zip 就行。");
