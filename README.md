# 工程-进行中 · 码字工作台（Web 版原型）

> 从底层架构模仿 MangaNest：**本地静态前端 + 后续 Python 后端（本地 HTTP / JS 桥）+ WebView2 宿主**。
> 这里先只做 **UI 原型**：不接编辑器、不接真实数据，重点验证壳层、设计令牌与动效手感。
> 
> 现有的 Qt 版在 `..\码字工作台`，本目录**完全独立**，不引用、不修改它。

## 怎么打开

直接双击 `web/index.html` 即可（纯静态，不需要服务器、不需要装依赖）。

想用本地 HTTP（和将来 MangaNest 一致的运行方式）：

```bat
cd web
python -m http.server 8765
:: 然后浏览器打开 http://127.0.0.1:8765/
```

## 目录结构

```
工程-进行中/
├── README.md                 本文件
├── web/                      前端（对应 MangaNest 的 _internal/web）
│   ├── index.html            壳层：标题栏 / 侧栏 / 三个模式视图 / 状态栏 / 浮条
│   ├── css/
│   │   ├── 01-base.css       设计令牌 · 基础 · 按钮体系（数值照搬 MangaNest）
│   │   ├── 02-shell.css      标题栏 / 侧栏 / 状态栏 / 浮条 / 玻璃层
│   │   ├── 03-modes.css      日常 / 阅读 / 连载 三个视图的布局
│   │   └── 04-anim.css       keyframes 与动效辅助类
│   ├── anim.js               ANIM 引擎：rAF 手写补间（同 MangaNest 的 anim.js 思路）
│   └── app.js                交互接线：模式切换、侧栏折叠、面板显隐、演示数据
└── 预留：app.py / server.py   后续 Python 后端（本地 HTTP + JSON API），原型阶段不写
```

## 与 MangaNest 的对应关系

| MangaNest                       | 本项目                   | 说明                                                       |
| ------------------------------- | --------------------- | -------------------------------------------------------- |
| `_internal/web/css/01-base.css` | `web/css/01-base.css` | 令牌照搬：色板、圆角 16/8/6、`--t-fast/mid/slow/page`               |
| `anim.js`（ANIM.*）               | `web/anim.js`         | 同样只用 rAF + transform/opacity；`prefers-reduced-motion` 退化 |
| `index.html` 壳层                 | `web/index.html`      | 标题栏 42px、侧栏 184/56px、状态栏、浮条                              |
| Python 后端 + 本地 HTTP             | 预留 `app.py`           | 编码阶段再接：文件读写、快照、字数、项目数据                                   |
| WebView2（pywebview）             | 预留宿主                  | 打包时再引入；注意工程路径必须是纯 ASCII                                  |

## 原型里已经能做的手势

| 操作                  | 效果                                  |
| ------------------- | ----------------------------------- |
| 侧栏顶部 日常/阅读/连载       | 视图叠化切换（360ms）                       |
| 侧栏右上 `⟨` 或 `Ctrl+B` | 侧栏收成 56px 图标条（280ms）                |
| 点「文件」               | 文件组高度展开/收起（180ms 展开 / 120ms 收起）     |
| 点「⋯」或底部「批量」         | 浮条滑入（`translateY(14px)` + 淡入，240ms） |
| 切换模式时               | 列表逐项错落入场（20ms 间隔，最多 60 项）           |
| `Ctrl+Shift+M`      | 关/开全部动效（调试用，和 Qt 版一致）               |
| 右上 `☾/☀`            | 暗/亮主题切换（暗色为默认）                      |

## 明确不做（原型阶段）

- 不接编辑器：正文区是**静态占位**，标注「编辑器区域」。真实编辑器候选 CodeMirror 6，见下一阶段。
- 不读真实稿件、不写任何文件。
- 不加 npm 依赖：原型只用原生 HTML/CSS/JS，双击即开。

## 下一阶段（按顺序）

1. **技术验证**：WebView2 壳 + CodeMirror 6 + 150 万字压测（决定编辑器选型）
2. **后端**：`app.py` 起本地 HTTP，提供 `/api/files`、`/api/chapters`、`/api/save`、`/api/snapshot`
3. **编辑器接入**：43 字排版、字数、自动保存、快照、查找替换
4. **项目模式**：`project.json` + 章节树 + 拖拽排序 + 导出
5. **打包**：PyInstaller onedir + WebView2 宿主，路径纯 ASCII

---

## 迭代方式（原型 → 成品）

### 阶段划分

| 阶段                | 做什么                                           | 结束标志            |
| ----------------- | --------------------------------------------- | --------------- |
| **1. UI 迭代期（当前）** | 只改 `web/`，不接数据、不接编辑器                          | 你说「UI 定稿」       |
| 2. 定稿             | 打 tag `ui-v1`，锁住视觉基线                          | `git tag ui-v1` |
| 3. 接能力            | 在同一份 `web/` 上加 `app.py` 与本地 HTTP，前端不重写        | 能读写临时目录里的 txt   |
| 4. 套壳打包           | pywebview + WebView2 + PyInstaller，纯 ASCII 路径 | exe 双击出窗口       |
| 5. 灰度             | 临时目录 → 稿件只读副本 → 真实目录                          | 你日常使用不再出问题      |

### 每轮迭代的约定

- 改动只落在本目录（`web/` 与 README），**绝不碰** `..\码字工作台` 的 Qt 版
- 每轮收尾：`node --check web/*.js` + 浏览器实机截图核对，然后 git 提交一条
- 随时回退：`git log --oneline` 找到上一版，`git checkout <sha> -- web/`
- 反馈只要说清「哪一屏、哪个元素、怎么变」，例如：
  - 「侧栏 184 太宽，收窄到 160」
  - 「阅读区行距再松一点，正文 20pt 不动」
  - 「连载模式的章节行太矮，44 改 52」
  - 「模式切换太慢，能再快一点」

### 定稿前要一起过一遍的检查项

- [ ] 窗口窄到 1000px 时，左右两栏是否还站得住
- [ ] 亮色主题下每个面是否还有足够对比度（重点看浮条与状态栏）
- [ ] 正文 43 字在 100% 缩放下连读两屏是否累
- [ ] 所有可点元素是否都有 hover 反馈
- [ ] 动画总时长是否都在 300ms 内，打字路径上是否干净
- [ ] 收起侧栏、切模式、开浮条三条路径是否都「关得快、开得慢」

---

## M0 技术验证结果（2026-11-19，已完成）

| 项          | 结果                                                          |
| ---------- | ----------------------------------------------------------- |
| 编辑器        | **CodeMirror 6**，离线打包 `web/vendor/cm6.js`（378 KB，esbuild）   |
| 压测 135 万字  | 批量灌入 35 ms · **单键 12.3 ms** · 滚动 0.3 ms                     |
| 压测 1440 万字 | 单键约 130 ms（远超稿件量级，不追求）                                      |
| 外壳         | pywebview 6.2.1 + WebView2（pythonnet 3.2.1 / clr_loader）    |
| 打包         | PyInstaller onedir → `D:\ai-misc\dist\WritingStudio`（27 MB） |
| exe 验证     | 双击出窗口，标题「乱崎的无职工作台」，CM 在 WebView2 内渲染正常                      |

### 必须遵守的两条约束

1. **程序目录与数据目录都用纯 ASCII 路径**。pywebview 走 pythonnet/.NET，
   路径含中文会出现 `Failed to resolve Python.Runtime.Loader.Initialize`
   （MangaNest 就是被这个卡住的）。所以本工程源码目录虽然是
   `D:\ai-misc\工程-进行中`，运行壳与打包产物要放到 `D:\ai-misc\dist` 这类纯英文路径。
2. **PyInstaller 的 `--add-data` 要用绝对路径**。它按 spec 文件所在目录解析相对路径，
   写 `--add-data "web;web"` 会报 `Unable to find ...\build\web`。

### 重新构建

首次准备：`python -m pip install pywebview pyinstaller`、`npm i`

```bat
:: 1) 前端 bundle（只有改了 src/cm6-entry.js 才需要重跑）
npx esbuild src/cm6-entry.js --bundle --minify --format=iife --outfile=web/vendor/cm6.js

:: 2) 打包（在 ASCII 目录里执行；把 <SRC> 换成本工程绝对路径）
python -m PyInstaller --noconfirm --windowed --name WritingStudio ^
  --add-data "<SRC>\web;web" ^
  --collect-all webview --collect-all pythonnet --collect-all clr_loader ^
  --distpath "D:\ai-misc\dist" --workpath "D:\ai-misc\build" --specpath "D:\ai-misc\build" ^
  "<SRC>\app.py"
```

产物 `dist\WritingStudio\` 是绿色目录：整个文件夹拷走即可运行。
