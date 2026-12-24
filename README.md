<div align="center">

# 物语工坊 / Monogatari Studio

**给同人 & 原创小说写作者的本地写作工坊** —— 写稿、读参考、管连载、整设定，一个窗口全搞定。

不联网 · 无 AI · 稿子和设定只保存在自己电脑里

</div>

![日常写作](docs/screenshots/03-daily-editor.jpg)

---

## 快速上手

1. **装**：下载 Releases 里的 `monogatari-studio-v1.1-win64.zip`，解压后双击 `物语工坊安装程序.exe`（默认装到 `%LOCALAPPDATA%\Programs\MonogatariStudio`，会建桌面 + 开始菜单快捷方式）。不想安装就解压后直接运行 `物语工坊.exe`。
2. **开**：第一次打开会请你**给工坊起个名字**，接着是 **5 步新手指引**（不想看就点「跳过指引」，以后在左下角「帮助」里能重看）。
3. **写**：打开就是「日常」，点标签栏的 `＋` 新建一篇稿子，直接开始打字，停手 1.5 秒自动保存。

| 首次启动：给工坊起名 | 5 步新手指引 |
| :---: | :---: |
| ![首次启动](docs/screenshots/01-onboard-name.jpg) | ![新手指引](docs/screenshots/02-guide-step.jpg) |

---

## 四个模式

左侧切换四个页面：**阅读 · 日常 · 连载 · 设定**。

### 日常 —— 平时写字的地方

![日常写作](docs/screenshots/03-daily-editor.jpg)

- **多标签**：Ctrl+N 新建、Ctrl+S 保存、Ctrl+Tab 切换；停手 1.5 秒自动保存
- **底部工具栏**：图标按钮 + 「更多」菜单 —— 撤销 / 重做 ｜ 查找 ｜ 保存 · 文件 ｜ 更多（校对 / 排版 / 插入「」/ 速查 / 灵感 / 字号 / 历史版本 / 专注 F9 都在更多里）
- **错别字校对**：点工具栏「校对」，列出疑似错字与标点问题，可以逐条替换、忽略，或一键「全部替换」
- **一键排版**（Ctrl+Shift+L）：整理空行、行首行尾空格、中文标点
- **资料速查**：右侧抽屉搜角色 / 词条 / 大纲，点一下插入光标位置
- **灵感卡片**：随手记下想到的句子和画面，可以置顶、搜索、插入正文
- **角色卡联动**：按住 Ctrl 点正文里的角色名，直接弹出对应的角色卡
- **近期文件**：左侧一列「近期文件」（最多 14 条，标签栏「近期」按钮可收起 / 展开），点一条切回或重新打开

| 错别字校对 | 资料速查抽屉 | 灵感卡片 |
| :---: | :---: | :---: |
| ![校对](docs/screenshots/04-typo-check.jpg) | ![速查](docs/screenshots/06-quickref.jpg) | ![灵感](docs/screenshots/07-ideas.jpg) |

### 阅读 —— 书库 + 阅读器

![书库](docs/screenshots/08-library.jpg)

- **书库**：把参考文稿（TXT / MD / EPUB）拖进窗口或导入成书，自动分章；每本书的封面由书名自动生成，右键换封面，卡片大小可调
- **中文或拼音搜索**：输入全拼 / 首字母都能搜到书名
- **打开一本书**：上下滚动或左右翻页、目录定位、书签、全文查找、字号字体纸色都能调
- **EPUB**：插图按阅读窗口自适应显示，**点一下插图全屏放大**（Esc / 点空白关闭）；支持导出 EPUB 和整书长图

![阅读器](docs/screenshots/09-reader.jpg)

### 连载 —— 长篇和连载项目

![项目库](docs/screenshots/10-serial-library.jpg)

- **项目库**：一个项目一本书。「＋ 新建项目」起手；「导入 TXT 拆章」可以把整本 TXT 按「第 X 章」自动拆成章节
- **项目卡右键**：更换封面 / 恢复默认封面 / 删除项目
- **顶栏「发布页」按钮**：左键直达当前发布页，右键管理多个站点（下拉切换、站点命名、网址校验）；右下角悬浮球改成 设置 → 写作 →「发布页悬浮球」开关（默认关）
- **写作界面**：左侧章节目录（分卷、拖拽排序、右键改名 / 放进回收站、当前章高亮），中间是纸页写作区（默认宋体，第一行是大号宋体章名，改名同步目录；新建章节直接建「未命名章节」）
- **文字样式**：加粗 / 斜体 / 下划线 / 字体 / 颜色（Word 风格横向色块盘）/ 高亮（5 色）/ 首行缩进 / 清除，可 Ctrl+Z 撤销、随章节保存；**文字块**（引文 / 诗词 / 书信文书）；**分割线**（设置 → 写作可改样式，导出时变成 `——————样式——————`）；**批注**（`【批注：…】` 行内小标签，悬停展开）；右键批注 / 分割线 / 文字块会弹出专用的「插入内容」菜单来删除
- **仪表盘**（`Ctrl+]`）：今日已写、字数速度、今日目标、近 7 天字数柱状图（在右侧统一辅助区的「进度」页签里；辅助区还有资料 / 历史 / 灵感页签）
- **导出**：TXT / Markdown / DOCX / EPUB（可带设定附录）/ 长图，可导出整本或单章
- **回收站**：删掉的章节先进项目的「回收」目录，可还原 / 彻底删除；侧栏「更多 → 回收站」里能集中看所有项目

| 纸页写作 | 仪表盘 |
| :---: | :---: |
| ![纸页写作](docs/screenshots/11-serial-paper.jpg) | ![仪表盘](docs/screenshots/12-serial-gauge.jpg) |

### 设定 —— 角色卡、世界观、大纲

![关系星图](docs/screenshots/05-lore-graph.jpg)

- **多作品**：顶部「作品」按钮切换 / 新建 / 重命名 / 复制 / 删除，每个作品各自独立
- **角色卡**：星图 / 卡片两种视图；右键空白新建角色；按住角色边上的「＋」拖到另一个角色即可连线（Shift+拖也行）
- **关系星图**：滚轮缩放、拖拽平移、点节点编辑、右键菜单、双击快捷操作
- **世界观设定**：词条书架，可以按分类筛选
- **大纲与伏笔**：时间轴（糖 / 刀情绪刻度）、伏笔「已回收 / 未回收」标记
- **剧情时间线**（设定第四视图）：大纲节点 + 独立时间点共用一条可缩放时间轴，拖气泡排位置 / 拖箭头改时间 / 双击或右键新建 / 右键删除节点 / 自定义纪年（历法与月长）/ 撤销重做
- **回收站 / 里程碑快照**：删掉的角色、词条、大纲、连线先放回收站；快照可以随时回滚
- **和连载联动**：把设定作品绑定到连载项目，导出 EPUB 可以带「设定附录」

---

## 设置与全局

| 外观：19 套主题（含「夜阑诸色」分区配色） | 全局搜索（Ctrl+Shift+F） |
| :---: | :---: |
| ![设置](docs/screenshots/13-settings-look.jpg) | ![全局搜索](docs/screenshots/14-global-search.jpg) |

- **设置**（左下角齿轮）：外观 / 阅读 / 写作 / 数据与备份 / 快捷键 / 关于，支持搜索、单项或全部恢复默认、**一键自检**
  - 19 套内置主题（**默认「暖炭陶土」clay**：暖调深色，像深夜木桌台灯；另有「夜阑诸色」prism 暗底 + 分区色相——壳层暖炭黑，日常墨绿 / 阅读深青蓝 / 连载暖棕（纸页深棕）/ 设定暗紫 / 设置石板蓝 / 回收站暗锈红）+ **自定义配色主题**（设置 → 外观 → 我的主题：配色编辑器，改底色 / 主文字 / 强调色即时预览，自动派生其余颜色并做对比度体检）、界面缩放 80%–140%、侧栏宽度、笔记本横线、自定义背景图、写作 / 阅读字体（可以用系统字体）
  - 自动保存间隔、今日目标、默认保存文件夹、**分割线样式**（默认 `★   ★   ★`）、**发布页悬浮球**开关
- **整库备份 / 恢复**：设置 → 数据与备份，把设置、书库、设定、稿子和音乐偏好打成一个 zip；换电脑一键搬过去
- **本地音乐**：侧栏自带播放器（把 mp3 / wav / flac 放进 `data/music`），可收成悬浮球，双击放回侧栏
- **全局搜索**：`Ctrl+Shift+F` 搜遍整个工坊（书库 / 设定 / 连载 / 日常）
- **常用快捷键**：`Ctrl+S` 保存 · `Ctrl+F` 查找 · `Ctrl+Shift+F` 全局搜索 · `Ctrl+Shift+L` 一键排版 · `Ctrl+Shift+[` 插入「」 · `F9` 专注 · `F11` 全屏阅读 · `Ctrl+B` 收起侧栏 · `Esc` 关闭弹层

---

## 数据与安全

- 所有稿件、设定、书库、统计都在程序目录的 `data/` 里，**不联网、不上传**。
- **自动保存**：停手 1.5 秒自动落盘；保存失败会自动重试，状态栏有提示。
- **历史版本**：每次保存前留一份旧版（带 `.bak`），可以在「历史」里对比、恢复。
- **写坏也不怕**：settings / library / lore / stats / themes 的 JSON 读取失败时会自动回退到最近一份能解析的备份，并在「一键自检」里提示。
- **关窗落盘**：关窗口前会先把没保存的内容 flush 完（有 3 秒兜底），不会丢最后一段。
- **首次启动自动建目录**：换新电脑不用手动配文件夹，程序会自己建 `data/`（settings、workspace、projects、exports、music、backups、webview …）。
- **卸载保留数据**：卸载时会询问是否保留 `data`（默认保留，只删程序文件）；覆盖安装不会动 `data`。

---

## 技术栈

Python 3.13 + pywebview 6.2.1（WebView2）+ 原生 HTML/CSS/JS（无前端框架）
+ CodeMirror 6（离线 `web/vendor/cm6.js`）+ .NET MCI（音乐）+ PyInstaller onedir。

## 项目结构

```
工程-实验/
├── app.py                    后端：http.server + pywebview 窗口壳 + MCI 音乐 + 路由表（GET_ROUTES / POST_ROUTES）
├── routes_library.py         路由 mixin：书库 / 阅读 / 书内搜索 / 全局搜索 / 封面
├── routes_daily.py           路由 mixin：日常稿子的读 / 存 / 另存为 / 历史
├── routes_project.py         路由 mixin：连载项目（卷/章/回收站/绑定）+ 导出
├── routes_lore.py            路由 mixin：设定（多作品 / 角色 / 词条 / 大纲 / 导出导入）
├── routes_misc.py            路由 mixin：健康检查 / 统计 / 自检 / 字体 / 设置读 / 音乐偏好
├── routes_themes.py          路由 mixin：自定义配色主题（data/themes.json 的读 / 存 / 删 / 导入）
├── store.py                  数据层：路径 / 书库 / 统计 / 备份 / 文件读写 / 跨库搜索
├── exporter.py               EPUB 3 导出
├── epub.py                   书库 EPUB 阅读解析（元数据 / 目录 / HTML 白名单净化 / 图片资源）
├── installer/                安装 / 卸载程序（C#，系统自带 csc 编译）
├── docs/screenshots/         README 用的截图
├── web/
│   ├── index.html            单页（四模式 DOM + 弹层 / 抽屉）
│   ├── app.js                日常 + 阅读 + 连载 + 配色编辑器（由 src/app/ 19 个分片拼接，勿直接改）
│   ├── lore.js               设定模式（由 src/lore/ 5 片拼接）
│   ├── music.js              音乐（由 src/music/ 4 片拼接）
│   ├── api.js / util.js / anim.js
│   ├── vendor/cm6.js         CodeMirror 6（离线包，勿手改）
│   └── css/                  15 个 CSS（01-base … 12-theme-editor；05/07/09 各拆 a/b）
├── src/app/                  app.js 源码分片（19 个）
├── src/lore/                 lore.js 源码分片（6 个）
├── src/music/                music.js 源码分片（4 个）
├── scripts/
│   ├── build.mjs             一键打包并覆盖 dist-lab，最后启动验证
│   ├── build-app.mjs         拼接 src/app/*.js → web/app.js
│   ├── build-bundles.mjs     拼接 src/lore、src/music → web/lore.js、web/music.js
│   ├── build-installer.mjs   生成安装包（安装程序 + 卸载程序）
│   ├── patch-cm6.mjs         给 web/vendor/cm6.js 打 CSS zoom 精确缩放补丁（幂等）
│   ├── smoke.mjs             关键路径冒烟回归（`node scripts/smoke.mjs`，不走 npm）
│   └── release-check.mjs     发布前检查（分片一致 / 私人词 / dist 一致 / ico 多尺寸）
├── tests/                    smoke_test.py + ui.daily / ui.read / ui.serial / ui.app / ui.lore / music / onboarding / saveflow / epub / loregraph / interlink / userflow
├── assets/app.ico            多尺寸应用图标
├── package.json              check / lint / build:app / build:bundles / test:* / release:check / build
├── eslint.config.mjs         前端 ESLint 配置
└── pyproject.toml            ruff 配置（E9/F/W/I/B，忽略 E402）
```

脚本加载顺序：`vendor/cm6.js` → `api.js` → `anim.js` → `util.js` → `music.js` → `lore.js` → `app.js`。

## 开发与验证

> 2026-12-24 起：改完验证**直接调 node / python 脚本**，不跑 npm 命令。

```bash
node scripts/build-app.mjs        # 改 src/app/*.js 后重新拼接 web/app.js
node --check web/app.js           # 语法检查
node scripts/build-bundles.mjs    # 改 src/lore、src/music 后重新拼接
python -m py_compile app.py store.py exporter.py epub.py routes_*.py
node scripts/build.mjs            # 打包自用版 → dist-lab + 启动验证（--no-start 只构建）
node scripts/build.mjs --public   # 打包发布版 → dist-pub-lab
node scripts/build-installer.mjs  # 安装包：dist-pub-lab/installer（安装程序 + payload）
node scripts/release-check.mjs    # 8 项发布前检查
node scripts/smoke.mjs            # 关键路径冒烟回归（隔离服务 + 无头浏览器，17 项）
python -m unittest tests.smoke_test  # 后端 46 项
node tests/ui.app.mjs             # 设置 / 主题（50）
node tests/ui.daily.mjs           # 日常（67）
node tests/ui.read.mjs            # 阅读（52）
node tests/ui.serial.mjs          # 连载（48）
node tests/ui.lore.mjs            # 设定（33）
```

## 约定

1. 不引入第三方前端框架；CM6 是唯一例外（已离线打包）。
2. 界面文案一律中文，语气克制。
3. 编辑 `src/` 下分片后必须重新拼接（`node scripts/build-app.mjs` / `node scripts/build-bundles.mjs`），不要手改生成物 `web/app.js`、`web/lore.js`、`web/music.js`。
4. 新增顶层 `.py` 模块时，需同步更新测试的 `startServer` 与 `scripts/build.mjs` 的复制列表。
5. 打包临时目录保持纯 ASCII（`pack-lab` / `dist-new-lab`）；构建只覆盖 `物语工坊.exe` 与 `_internal/`，不触碰 `data/`。
6. 所有交互需带动效并支持 `prefers-reduced-motion` 与 `body.no-anim` 降级。
7. 发布前运行 `node scripts/release-check.mjs`（8 项）与 `node scripts/smoke.mjs`（17 项冒烟），确认分片一致、无私人词、dist 不含运行数据、图标多尺寸。

## 许可

MIT License，见仓库根目录的 [LICENSE](LICENSE)。
