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

| MangaNest | 本项目 | 说明 |
| --- | --- | --- |
| `_internal/web/css/01-base.css` | `web/css/01-base.css` | 令牌照搬：色板、圆角 16/8/6、`--t-fast/mid/slow/page` |
| `anim.js`（ANIM.*） | `web/anim.js` | 同样只用 rAF + transform/opacity；`prefers-reduced-motion` 退化 |
| `index.html` 壳层 | `web/index.html` | 标题栏 42px、侧栏 184/56px、状态栏、浮条 |
| Python 后端 + 本地 HTTP | 预留 `app.py` | 编码阶段再接：文件读写、快照、字数、项目数据 |
| WebView2（pywebview） | 预留宿主 | 打包时再引入；注意工程路径必须是纯 ASCII |

## 原型里已经能做的手势

| 操作 | 效果 |
| --- | --- |
| 侧栏顶部 日常/阅读/连载 | 视图叠化切换（360ms） |
| 侧栏右上 `⟨` 或 `Ctrl+B` | 侧栏收成 56px 图标条（280ms） |
| 点「文件」 | 文件组高度展开/收起（180ms 展开 / 120ms 收起） |
| 点「⋯」或底部「批量」 | 浮条滑入（`translateY(14px)` + 淡入，240ms） |
| 切换模式时 | 列表逐项错落入场（20ms 间隔，最多 60 项） |
| `Ctrl+Shift+M` | 关/开全部动效（调试用，和 Qt 版一致） |
| 右上 `☾/☀` | 暗/亮主题切换（暗色为默认） |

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
