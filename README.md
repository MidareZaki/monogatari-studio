<div align="center">

# 物语工坊 · Monogatari Studio

**一间写给同人与原创作者的本地写作工坊。**

日常短篇 · 书库阅读 · 连载卷章 · 角色设定，全部收进同一个桌面窗口。  
**不联网 · 无 AI · 不上传** — 写下的每一个字，都安安静静留在你自己的硬盘里。

[下载最新版 (v1.1)](https://github.com/MidareZaki/monogatari-studio/releases) · [问题反馈](https://github.com/MidareZaki/monogatari-studio/issues) · [使用说明](用户使用说明.md)

</div>

![日常写作界面](docs/screenshots/03-daily-editor.jpg)

---

## 为什么做它

写故事的人往往不需要复杂的云端协作，也不想每次打开编辑器就被弹窗、账号或“智能续写”打断思路。  
**物语工坊**把写作者日常真正用得上的四件事做到了一起：

1. **随手记灵感与短篇（日常）** — 多标签打开即写，停手 1.5 秒自动落盘。
2. **顺手翻参考书和旧稿（阅读）** — TXT / MD / EPUB 自动分章，中文与拼音搜索。
3. **踏实写长篇与连载（连载）** — 像铺开一张纸一样写章节，支持样式排版、批注、统计仪表与多格式导出。
4. **理清人物与世界观（设定）** — 关系星图、世界观书架、情绪伏笔与剧情时间线，和连载项目直接联动。

---

## 上手三步

1. **安装或免安装运行**  
   前往 [Releases](https://github.com/MidareZaki/monogatari-studio/releases) 下载 `monogatari-studio-v1.1-win64.zip`：
   - **安装版**：解压后双击 `物语工坊安装程序.exe`，默认装到 `%LOCALAPPDATA%\Programs\MonogatariStudio`，自动创建桌面与开始菜单快捷方式；覆盖升级或卸载时**默认保留 `data/` 数据**。
   - **绿色版**：解压后直接双击 `payload\物语工坊.exe` 即可运行。
2. **给工坊起个名字**  
   首次启动会请你为自己的工坊命名并填写笔名（导出作品时作为默认作者），随后有 3 步聚光新手指引，随时可跳过或在左下角「帮助」里重看。
3. **开始写作**  
   默认进入「日常」，点顶部 `＋` 开新标签即可落笔；停手 1.5 秒自动保存，关窗前会自动把未落盘的改动写回磁盘。

| 首次启动 · 命名你的工坊 | 5 步新手指引 |
| :---: | :---: |
| ![首次启动](docs/screenshots/01-onboard-name.jpg) | ![新手指引](docs/screenshots/02-guide-step.jpg) |

---

## 四大核心模式

顶部胶囊导航切换四个模式：**阅读 · 日常 · 连载 · 设定**（支持展开「设定」子菜单）。

### 1. 日常 —— 写草稿、随笔与片段

![日常写作](docs/screenshots/03-daily-editor.jpg)

- **多标签与近期文件**：`Ctrl+N` 新建、`Ctrl+S` 保存、`Ctrl+Tab` 切标签；左侧「近期文件」列出最近打开或保存的 14 份稿件。
- **错别字校对与一键排版**：内置 200+ 常见错别字与标点规则，支持逐条替换、忽略或全部替换；`Ctrl+Shift+L` 一键整理空行、空格与中文标点（可一次 `Ctrl+Z` 撤销）。
- **右侧辅助区**：随时拉开「资料速查」搜角色/词条并点击插入光标，或用「灵感卡片」收集一闪而过的句子和画面。
- **角色卡联动**：按住 `Ctrl` 点击正文里的角色名，直接弹出对应角色卡。

| 错别字校对 | 资料速查 | 灵感卡片 |
| :---: | :---: | :---: |
| ![错别字校对](docs/screenshots/04-typo-check.jpg) | ![资料速查](docs/screenshots/06-quickref.jpg) | ![灵感卡片](docs/screenshots/07-ideas.jpg) |

---

### 2. 阅读 —— 书库与沉浸阅读器

![书库](docs/screenshots/08-library.jpg)

- **书库管理**：拖入或导入 TXT / MD / EPUB 自动分章；支持程序化封面、右键换封面、标签筛选、批注、批量移出，以及最近 30 本的**阅读历史**。
- **中文与拼音搜索**：支持全拼、首字母与多音字过滤书名，也可一键搜遍全书库正文。
- **阅读器**：支持上下滚动与左右翻页、目录定位、书签、全文查找、字体/字号/纸色调节；EPUB 经过脚本与外链净化，**点击插图可全屏灯箱放大**（`Esc` 或点空白关闭）。

![阅读器](docs/screenshots/09-reader.jpg)

---

### 3. 连载 —— 面向长篇的纸页写作区

![连载项目库](docs/screenshots/10-serial-library.jpg)

- **项目与分卷**：一个项目对应一本书；支持「导入 TXT 拆章」自动按章拆分，左侧章节目录支持平滑分卷折叠（带章节计数徽章与树形引导线）、拖拽排序、右键改名与放入回收站。
- **纸页写作与富文本样式**：默认宋体纸页，首行大号宋体章名与目录实时同步；支持加粗 / 斜体 / 下划线 / 字体 / Word 风格横向色块变色 / 5 色高亮 / 首行缩进（可 `Ctrl+Z` 撤销）。
- **文字块、分割线与行内批注**：支持引文 / 诗词 / 书信文字块、可自定义样式的分割线（导出时自动转成横线装饰），以及 `【批注：…】` 行内悬停展开小标签；右键插入内容可弹出专用删除菜单。
- **进度仪表与发布页**：`Ctrl+]` 展开右侧辅助区，查看今日已写字数、码字速度、每日目标与近 7 天柱状图；顶栏「发布页」按钮支持左键直达站点、右键管理多个发布站点。
- **多格式导出与回收站**：支持整本或单章导出 TXT / Markdown / DOCX / EPUB（可附带设定附录）/ 长图；删掉的章节先进入项目回收站，随时还原。

| 纸页写作区 | 写作进度仪表 |
| :---: | :---: |
| ![纸页写作](docs/screenshots/11-serial-paper.jpg) | ![写作进度仪表](docs/screenshots/12-serial-gauge.jpg) |

---

### 4. 设定 —— 角色、世界观、时间线与世界地图

![关系星图](docs/screenshots/05-lore-graph.jpg)

- **多作品独立管理**：顶部「作品」菜单支持切换、新建、重命名、复制与删除，每部作品数据完全隔离。
- **角色卡与关系星图**：支持星图与卡片双视图；右键空白新建角色，拖拽节点边缘的「＋」（或 `Shift`+拖拽）即可建立带方向和标签的关系连线，支持滚轮缩放与拖动画布，双击节点打开右侧详情栏。
- **世界观书架与大纲伏笔**：按分类管理世界观词条并按词条类型区分右侧编辑面板；大纲与伏笔时间轴支持糖 / 刀情绪刻度与「已回收 / 未回收」自动标签标记。
- **剧情时间线**：大纲节点与独立时间点共用一条可缩放时间轴，支持自定义纪年（历法、月长与起点）、拖动排版、撤销重做与右键增删。
- **世界地图**：支持程序化随机大陆生成、自定义 PNG/SVG 图章、势力涂抹/多边形版图、路线与地标联动世界观词条，以及 6 种地形笔刷（自然大陆 / 平原 / 高地 / 山脉 / 浅海 / 深海）。
- **回收站、快照与绑定**：误删条目先入回收站；随时保存「里程碑快照」回滚；可导出/导入设定同步包，或绑定到连载项目并在导出 EPUB 时附带设定附录。

---

## 个性化、全局搜索与数据安全

| 外观与 19 套主题 | 全局搜索（Ctrl+Shift+F） |
| :---: | :---: |
| ![外观设置](docs/screenshots/13-settings-look.jpg) | ![全局搜索](docs/screenshots/14-global-search.jpg) |

- **19 套内置主题 + 配色编辑器**：默认「羊皮（parchment）」暖纸质感，另有暖炭陶土（clay）、夜阑诸色（prism）等共 19 套主题；在「设置 → 外观 → 我的主题」中可自由定制底色、文字与强调色，实时预览并自动做 7 项对比度体检。
- **全局搜索、本地音乐与写作氛围**：`Ctrl+Shift+F` 一次搜遍日常、连载、书库与设定；内置本地音乐播放器（支持歌单与悬浮球模式），日常与连载支持打字音效与雨声环境音开关。
- **无标题栏现代窗口**：窗口控制按钮融入右上角，拖动顶栏空白移动窗口，四边 6px 均可自由缩放；支持 80%–140% 界面缩放与系统字体选择。
- **数据安全与防丢机制**：
  - 所有内容全部存在程序目录 `data/` 下，**不联网、不上传**。
  - 保存前自动留存 `.bak` 历史快照；JSON 损坏时自动回退最近一份可用备份。
  - 关窗前自动 `flush` 未保存内容；支持整库 ZIP 打包备份与一键恢复（恢复前自动先备份当前数据）。
  - 本地 HTTP 服务启用随机访问令牌（`X-WS-Token`）、严格 CSP 与 ZIP 解压字节上限校验。

---

## 技术栈

- **桌面外壳与后端**：Python 3.13 + pywebview 6.2.1（WebView2）+ 标准库 `ThreadingHTTPServer` + PyInstaller（onedir）
- **前端界面**：原生 HTML / CSS / JavaScript + CodeMirror 6（离线打包）+ 自研轻量化动效（支持 `prefers-reduced-motion` 与 `body.no-anim`）
- **文档解析与导出**：自研 EPUB 3 解析/净化与导出（`epub.py` / `exporter.py`）、DOCX 导出、长图渲染

---

## 项目结构

```text
.
├── app.py                    # 主入口：HTTP 服务、窗口外壳、API 分发与安全策略
├── store.py                  # 本地存储、写锁、历史快照、搜索与整库备份恢复
├── epub.py                   # EPUB 解析、HTML 净化与安全解压
├── exporter.py               # EPUB 3 / DOCX 导出
├── routes_*.py               # 按域拆分的路由（daily / library / project / lore / themes / misc）
├── src/                      # 前端源码分片（app 20 片 / lore 11 片 / music 4 片）
├── web/                      # 静态页面、CSS（18 个模块）与构建产物（app.js / lore.js / music.js / vendor）
├── scripts/                  # 构建、打包、安装器、截图与发布检查脚本
├── installer/                # C# 图形安装程序与卸载程序源码
├── tests/                    # 后端单元测试与 Playwright UI 回归套件
└── docs/screenshots/         # README 展示截图（14 张）
```

---

## 开发与构建

> 本项目构建与验证直接调用 `node` 与 `python` 脚本，不依赖 `npm` 包装命令。

```bash
# 1. 前端分片拼接与语法校验
node scripts/build-app.mjs
node scripts/build-bundles.mjs
node --check web/app.js
python -m py_compile app.py store.py exporter.py epub.py routes_*.py

# 2. 自动化测试
python -m unittest tests.smoke_test   # 后端接口与安全测试（47 项）
node scripts/smoke.mjs                # 关键路径冒烟（33 项）
node tests/ui.app.mjs                 # 音乐与设置（50 项）
node tests/ui.daily.mjs               # 日常模式（67 项）
node tests/ui.read.mjs                # 阅读模式（52 项）
node tests/ui.serial.mjs              # 连载模式（48 项）
node tests/ui.lore.mjs                # 设定模式（33 项）

# 3. 打包与发布检查
node scripts/build.mjs                # 构建自用版（dist-lab）+ 启动验证
node scripts/build.mjs --public       # 构建发布版（dist-pub-lab）
node scripts/build-installer.mjs      # 生成安装程序与 payload
node scripts/release-check.mjs        # 8 项发布前检查
node scripts/screenshots.mjs          # 重拍 14 张文档截图
```

---

## 开源许可

本项目采用 **MIT License** 开源，详见 [LICENSE](LICENSE)。
