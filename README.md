# 乱崎的无职工作台 · 实验工程（WritingStudio Lab）

Windows 桌面写作工具（写/读《无职转生》同人小说），本目录是**实验版**，用于加功能、试改动。

- **正式版**：源码 `D:\ai-misc\工程-进行中`，产物 `D:\ai-misc\dist\WritingStudio` —— 只读，不要碰
- **实验版（本工程）**：源码 `D:\ai-misc\工程-实验`，产物 `D:\ai-misc\dist-lab\WritingStudio`
- 详细交接见 `接手说明.md`（含完整坑表）和 `交接-Antigravity.md`

## 技术栈

Python 3.13 + pywebview 6.2.1（WebView2）+ 原生 HTML/CSS/JS（无前端框架）
+ CodeMirror 6（离线打包成 `web/vendor/cm6.js`）+ .NET MCI（音乐播放）+ PyInstaller onedir 打包。

## 四个模式

| 模式 | 内容 |
| --- | --- |
| 日常 | 多标签 txt 编辑、每日目标可配、空白草稿恢复、错别字校对、历史版本 Diff |
| 阅读 | 书库（TXT / MD / EPUB）→ 阅读器（字体/字号/字数、暖褐底色、排版 Aa 浮层、目录定位、滚动跨章、书签/进度、EPUB 净化阅读/目录/插图按窗口自适应/点击全屏放大/脚注与书内跳章、EPUB 与长图导出） |
| 连载 | 项目 / 卷 / 章、大纲伏笔、回收站恢复、同步导出 |
| 设定 | 多作品（顶部切换器：切换 / 新建 / 命名 / 复制 / 删除；每部作品独立角色卡、世界观、大纲与关系）、动感有向关系星图（滚轮缩放拖拽 + 滑入检查器；右键空白新建角色、悬停连接点拖线 / Shift 拖线、拖到空白新建并连线、右键节点/连线菜单、双击快捷编辑）、世界观书架 / 置顶引用 / 考据私设、糖刀情绪时间轴、iOS 式卡片拖拽、同步导出/导入 |

全局：侧栏只放四个模式与偏好，查找 / 历史 / 专注位于底部日常工具栏最左侧（与撤销/保存同款图标按钮）；未落盘新标签保存自动打开另存为，另存为后可设默认保存文件夹（设置 → 数据与备份可改/清除，已设后新标签直接保存到默认目录，重名不覆盖）；全界面可开关笔记本横线、音乐收藏与自建歌单、界面缩放自适应、齿轮设置、12 套主题、启动遮罩、默认停手 1.5 秒自动保存（状态栏显示保存状态，可在 设置 → 写作 调整）、拼音搜索（书库/连载/设定/歌单）、拖放 .txt 导入为新标签、书库批量框选、Esc 叠层栈、自定义背景图 + 遮罩/模糊、今日目标环形进度、操作 OSD、阅读器章末卡片 + 进度条点击跳章（窗口按钮保持原字符 `─ ▢ ✕`）。

暂缓：回收站独立页。

首次启动会弹出「为你的工坊命名」（默认名「物语工坊」，可跳过，设置里可随时改），随后显示 5 步新手指引（可跳过；左侧「帮助」里可重看）；默认工作区在 `data/workspace`（可用 WS_WORKSPACE 覆盖）。

设置是独立页面（侧栏齿轮进入）：左分类导航（外观/阅读/写作/数据与备份/快捷键/关于）+ 搜索过滤 + 每项/全部恢复默认 + 数据目录/一键自检 + 工坊名与笔名。

## 运行实验版（数据完全隔离）

```bat
D:\ai-misc\dist-lab\run-lab.bat
```

`run-lab.bat` 设置 `WS_MAIN_DOC / WS_PROJECTS / WS_EXPORTS / WS_MUSIC` 指向
`dist-lab\WritingStudio\data`，不会写真实主稿和正式版数据。不要直接双击
`dist-lab\WritingStudio\WuyuStudio.exe`（那样会走默认真实路径）。

## 目录结构

```
工程-实验\
├── app.py                  后端：http.server + pywebview 壳 + MCI 音乐 + 接口（路由表）
├── store.py                数据层：路径 / 书库 / 统计 / 备份 / 文件读写
├── exporter.py             导出：EPUB 3 生成（write_epub）
├── epub.py                 书库 EPUB 阅读解析（元数据/目录/HTML 净化/图片资源）
├── web\
│   ├── index.html          单页（四模式 DOM + 弹层 / 抽屉）
│   ├── app.js              日常 + 阅读 + 连载业务（由 src/app/ 18 个分片拼接生成，勿直接改）
│   ├── lore.js             设定模式（window.WSLore；由 src/lore/ 5 片拼接生成）
│   ├── music.js            音乐：面板 / 歌单 / 球化 / MCI 控制（由 src/music/ 4 片拼接生成）
│   ├── api.js              window.WSAPI：fetch 封装
│   ├── util.js             $ / $$ / esc / fmt / flashStatus / askConfirm / askText / openMenu
│   ├── anim.js             ANIM.* 动效工具
│   ├── vendor\cm6.js       离线打包的 CodeMirror 6（勿手改）
│   └── css\                14 个（01-base … 11-polish；05/07/09 各拆 a/b 两片）
├── src\app\                app.js 源码分片（18 个：01-shell … 15-layout）
├── src\lore\               lore.js 源码分片（5 个）
├── src\music\              music.js 源码分片（4 个）
├── src\cm6-entry.js        CM6 打包入口
├── scripts\build.mjs       一键打包（输出 dist-lab）
├── scripts\build-app.mjs   把 src/app/*.js 拼成 web/app.js
├── scripts\build-bundles.mjs 把 src/lore、src/music 拼回 web/lore.js、web/music.js
├── scripts\release-check.mjs 发布前检查（npm run release:check）
├── tests\                  smoke_test.py / ui.smoke.mjs / music.memory.mjs / onboarding.mjs / saveflow.mjs / epub.mjs / loregraph.mjs / interlink.mjs / userflow.mjs + helpers.mjs
├── assets\app.ico
├── package.json            check / lint / build:app / build:bundles / test:fast / test / test:flow / release:check / build / build:cm6
├── eslint.config.mjs       前端 ESLint 配置（web/*.js）
├── pyproject.toml          ruff 配置（*.py，E9/F/W/I/B，忽略 E402）
├── 用户使用说明.md         面向普通用户的简短使用说明
├── 接手说明.md             完整交接文档（坑表在 §8）
└── 交接-Antigravity.md     实验版专项说明
```

脚本加载顺序（`index.html` 末尾）：
`vendor/cm6.js` → `api.js` → `anim.js` → `util.js` → `music.js` → `lore.js` → `app.js`

`app.js` 的源码拆在 `src/app/` 下 18 个按主题命名的分片（01-shell … 15-layout），由 `scripts/build-app.mjs` 拼成同一个外层 IIFE 输出到 `web/app.js`；`lore.js` / `music.js` 也拆在 `src/lore/`（5 片）、`src/music/`（4 片），由 `scripts/build-bundles.mjs` 拼回；CSS 的 05/07/09 每个拆两片并按原顺序加载。
改分片后运行 `npm run build:app`（或 `npm run build:bundles`）；`npm run check` / `npm test` / `npm run build` 会自动先拼接。发布前运行 `npm run release:check`。

后端结构：`AppHandler` 类里两张路由表（`GET_ROUTES` / `POST_ROUTES`，路径 → 方法名）分发请求；
`store.py` 只管数据读写，`exporter.py` 只管 EPUB 生成，`epub.py` 只管 EPUB 阅读解析。**新增顶层 .py 模块时**，各测试的 `startServer` 和 `scripts/build.mjs` 的复制列表都要同步加上它（否则临时目录/打包里会缺文件）。

## 开发与验证

```bash
cd "D:/ai-misc/工程-实验"

npm run check        # 先拼 web/app.js，再查语法 + ESLint + ruff（lint 已并入 check）
npm run test:fast    # check + 后端 33 组
npm test             # 后端 33 + 前端 150 + 音乐 27 + 首次命名与指引 35 + 保存流程 21 + EPUB 29 + 星图手势 40 + 功能联动 12 + 用户流程 26 = 373 项
npm run lint         # ESLint（web/*.js）+ ruff（*.py）；ruff 需 pip install ruff
npm run build:app    # 只改 src/app/*.js 后重新拼接 web/app.js
npm run build:cm6    # 改了 src/cm6-entry.js 后必须重打 CM6
npm run build        # 构建 + 覆盖 dist-lab + 启动验证（--no-start 只构建）
```

## 硬约束

1. 真实主稿只读：`D:\aiwriting\Re：无职转生 作者：乱崎 .txt`（测试用 `WS_*` 隔离到临时目录）
2. 不碰正式版 `D:\ai-misc\工程-进行中` 和 `D:\ai-misc\dist`
3. 打包路径纯 ASCII（`pack-lab` / `dist-lab`），产物先出到 `dist-new-lab` 再覆盖 `exe` + `_internal`，`data` 永远不碰
4. 不引入第三方前端框架（CM6 是唯一例外）
5. 界面文案一律中文，语气克制
6. 改完必须真打包并启动看一眼
