# 物语工坊 / Monogatari Studio

本地优先的 Windows 桌面写作工具：同人 / 原创小说写作、书库阅读、连载管理与设定资料整理。
所有稿件、设定、书库与统计数据都只保存在本地磁盘，不联网。

## 技术栈

Python 3.13 + pywebview 6.2.1（WebView2）+ 原生 HTML/CSS/JS（无前端框架）

+ CodeMirror 6（离线 `web/vendor/cm6.js`）+ .NET MCI（音乐）+ PyInstaller onedir。

## 四个模式

| 模式  | 内容                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------- |
| 日常  | 多标签文档、自动保存（默认停手 1.5 秒）、每日目标、空白草稿恢复、错别字校对、历史版本 Diff                                                 |
| 阅读  | 书库（TXT / MD / EPUB）与阅读器：字体/字号/字数、暖褐底色、排版浮层、目录定位、滚动跨章、书签/进度；EPUB 净化阅读、插图按窗口自适应并支持点击全屏灯箱；EPUB / 长图导出 |
| 连载  | 项目 / 卷 / 章、大纲伏笔、回收站恢复、绑定设定作品、导出 EPUB（可选带设定附录）                                                      |
| 设定  | 多作品（切换 / 新建 / 命名 / 复制 / 删除）、动感有向关系星图（缩放拖拽、右键菜单、悬停 / Shift 连线、双击快捷操作）、世界观书架、糖刀情绪时间轴、同步导出 / 导入       |

全局能力：首次启动「为你的工坊命名」+ 5 步新手指引；独立设置页（外观 / 阅读 / 写作 / 数据与备份 / 快捷键 / 关于）；
12 套主题、笔记本横线、音乐收藏与歌单、界面缩放、拼音搜索、拖放导入、底部日常工具栏、查找 / 历史 / 专注、
全局搜索与 Ctrl+点击角色卡联动。默认窗口按屏幕工作区约 96% 居中打开（上限 2200×1360，更宽更高，减少按钮换行）；界面缩放默认 100% 已采用更舒适的字号基准（相当于旧版 120%），可在设置里 80%–140% 微调。
**整库备份 / 恢复**（zip，设置 → 数据与备份）；连载支持 **导入 TXT 拆章** 与 TXT / Markdown 导出；
设定支持 **回收站** 与 **里程碑快照**；连载**项目库**右下角有 **发布页快捷跳转圆球**（左键打开当前发布页，右键打开多站点配置：下拉切换、站点命名、URL 校验；颜色随 12 套主题自动配亮/配暗反差；进入写作界面时自动收起）。界面文案全部为中文。

## 运行与数据

- 启动器：`dist-lab/启动-物语工坊.bat`（等价于直接运行 `dist-lab/WritingStudio/物语工坊.exe`）。
- 发布目录只包含 `物语工坊.exe` 与 `_internal/`，**不预置 `data/`**；首次启动自动生成数据目录并弹出首次命名与指引。
- 运行数据位于 `WritingStudio/data/`：`settings.json`、`library.json`、`lore.json`、`stats.json`、
  `workspace/`（主稿与项目）、`projects/`、`exports/`、`music/`、`backups/`、`webview/`。
- 自动化测试通过 `WS_MAIN_DOC / WS_WORKSPACE / WS_PROJECTS / WS_EXPORTS / WS_MUSIC` 等环境变量隔离到临时目录，
  不会写真实稿件或正式数据。

## 项目结构

```
工程-实验/
├── app.py                    后端：http.server + pywebview 窗口壳 + MCI 音乐 + 接口（GET_ROUTES / POST_ROUTES）
├── store.py                  数据层：路径 / 书库 / 统计 / 备份 / 文件读写 / 跨库搜索
├── exporter.py               EPUB 3 导出
├── epub.py                   书库 EPUB 阅读解析（元数据 / 目录 / HTML 白名单净化 / 图片资源）
├── web/
│   ├── index.html            单页（四模式 DOM + 弹层 / 抽屉）
│   ├── app.js                日常 + 阅读 + 连载（由 src/app/ 18 个分片拼接，勿直接改）
│   ├── lore.js               设定模式（由 src/lore/ 5 片拼接）
│   ├── music.js              音乐（由 src/music/ 4 片拼接）
│   ├── api.js / util.js / anim.js
│   ├── vendor/cm6.js         CodeMirror 6（离线包，勿手改）
│   └── css/                  14 个 CSS（01-base … 11-polish；05/07/09 各拆 a/b）
├── src/app/                  app.js 源码分片（18 个）
├── src/lore/                 lore.js 源码分片（5 个）
├── src/music/                music.js 源码分片（4 个）
├── scripts/
│   ├── build.mjs             一键打包并覆盖 dist-lab，最后启动验证
│   ├── build-app.mjs         拼接 src/app/*.js → web/app.js
│   ├── build-bundles.mjs     拼接 src/lore、src/music → web/lore.js、web/music.js
│   └── release-check.mjs     发布前检查（分片一致 / 私人词 / dist 一致 / ico 多尺寸）
├── tests/                    smoke_test.py + ui.smoke / music / onboarding / saveflow / epub / loregraph / interlink / userflow
├── assets/app.ico            多尺寸应用图标
├── package.json              check / lint / build:app / build:bundles / test:* / release:check / build
├── eslint.config.mjs         前端 ESLint 配置
├── pyproject.toml            ruff 配置（E9/F/W/I/B，忽略 E402）
└── 用户使用说明.md / 接手说明.md / 交接-Antigravity.md / 物语工坊改造计划.md
```

脚本加载顺序：`vendor/cm6.js` → `api.js` → `anim.js` → `util.js` → `music.js` → `lore.js` → `app.js`。

## 开发与验证

```bash
npm run check          # 拼接分片 + 语法检查 + ESLint + ruff
npm run test:fast      # check + 后端 33 组
npm test               # 后端 43 + 前端 206 + 音乐 28 + 首次命名与指引 35 + 保存流程 23 + EPUB 29 + 星图手势 42 + 功能联动 12 + 用户流程 52 = 470 项
npm run test:onboard   # 只跑首次命名与指引
npm run test:save      # 只跑保存流程 / 默认保存文件夹
npm run test:epub      # 只跑书库 EPUB 阅读
npm run test:loregraph # 只跑设定星图鼠标手势
npm run test:interlink # 只跑功能联动
npm run test:flow      # 只跑全流程用户动作 + 截图审计（UI_AUDIT_DIR 可指定截图目录）
npm run build:app      # 改 src/app/*.js 后重新拼接 web/app.js
npm run build:bundles  # 改 src/lore、src/music 后重新拼接
npm run build:cm6      # 改 src/cm6-entry.js 后必须重打 CM6
npm run build          # 打包 + 覆盖 dist-lab（自用版，无赞赏码）+ 启动验证（--no-start 只构建）
npm run build:public   # 打包发布版（带赞赏码）到 dist-pub-lab/WritingStudio
npm run build:installer  # 生成安装包（dist-pub-lab/installer：物语工坊安装程序.exe + payload）
npm run release:check  # 发布前检查
```

## 约定

1. 不引入第三方前端框架；CM6 是唯一例外（已离线打包）。
2. 界面文案一律中文，语气克制。
3. 编辑 `src/` 下分片后必须重新拼接（`npm run build:app` / `build:bundles`），不要手改生成物 `web/app.js`、`web/lore.js`、`web/music.js`。
4. 新增顶层 `.py` 模块时，需同步更新测试的 `startServer` 与 `scripts/build.mjs` 的复制列表。
5. 打包临时目录保持纯 ASCII（`pack-lab` / `dist-new-lab`）；构建只覆盖 `物语工坊.exe` 与 `_internal/`，不触碰 `data/`。
6. 所有交互需带动效并支持 `prefers-reduced-motion` 与 `body.no-anim` 降级；具体规范见 `物语工坊改造计划.md`。
7. 发布前运行 `npm run release:check`，确认分片一致、无私人词、dist 不含运行数据、图标多尺寸。
