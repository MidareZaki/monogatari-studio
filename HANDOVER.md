# 乱崎的无职工作台 · 工程交接文档

> 写给接手的新会话/新开发者。读完这份文件再动手，可以省掉本项目已经踩过的所有坑。
> 最后更新：2026-11-19，最新提交 `bc25d71`

---

## 1. 这是什么

一个 Windows 桌面写作软件，用来写/读同人小说（《无职转生》同人）。

- **形态**：绿色目录（非安装包），双击 `WritingStudio.exe` 运行
- **技术栈**：Python 3.13 + pywebview（WebView2 内核）+ 原生 HTML/CSS/JS + CodeMirror 6（离线打包）
- **设计目标**：抄 MangaNest 的设计语言与动效纪律（暗色、圆角、克制过渡）

**三个模式**（侧栏切换）：

| 模式 | 内容 |
| --- | --- |
| 日常 | 空白草稿区，多标签 txt 编辑（CM6），无预置文件 |
| 阅读 | 书库（3:4 卡片网格）→ 导入 txt → 自动分章 → 阅读器（滚动/翻页双模式、书签、全屏纯净） |
| 连载 | 项目库 → 点书卡进入写作界面（卷/章目录 + 仪表盘 + 编辑器） |

## 2. 绝对不要违反的约束

1. **主稿只读**：`D:\aiwriting\Re：无职转生 作者：乱崎 .txt`
   SHA256 = `0410666d5542e8e1f91e84615a80cdf0bee10833b5c80ff5238bd1d5b5cb8d45`（2,936,914 字节）
   任何测试结束后必须校验这个 SHA，跑测试前先备份。
2. **程序目录必须纯 ASCII**：源码在 `D:\ai-misc\工程-进行中`（含中文父目录）也能开发，但 **pywebview/pythonnet 在中文路径下容易起不来**，打包必须先复制到 `D:\ai-misc\pack`（纯 ASCII）。
3. **不引入第三方前端依赖**（CM6 是唯一例外，已离线打包）。
4. **界面文案一律中文**，语气克制，不写英文提示。
5. **Windows 专属调用**（`os.startfile`、MCI 音乐播放）必须 `try/except` 静默降级。
6. **改完必须真打包**（用户明确要求：不打包就等于没改）。

## 3. 目录与文件

```
D:\ai-misc\工程-进行中\          ← 源码（独立 git 仓库，41 个提交）
├── app.py                       ← 后端：http.server + pywebview 壳（~1300 行）
├── web\
│   ├── index.html    (659 行)   ← 三模式 DOM + 各种弹层/抽屉（单页，不用框架）
│   ├── app.js        (2546 行)  ← 全部业务逻辑（IIFE，无模块化）
│   ├── api.js        (182 行)   ← window.WSAPI：对后端的 fetch 封装
│   ├── anim.js       (195 行)   ← ANIM.*：统一动效工具（switchView/listIn/collapse/fadeIn/reduced）
│   ├── vendor\cm6.js (387 KB)   ← esbuild 打的 CodeMirror 6（勿手改）
│   └── css\
│       ├── 01-base.css     令牌 / 按钮 / 滚动条
│       ├── 02-shell.css    标题栏 / 侧栏（184↔56）
│       ├── 03-modes.css    三模式布局 + 标签栏 + 底部工具条
│       ├── 04-anim.css     keyframes + 降级
│       ├── 05-library.css  书库网格 + 阅读器 + 抽屉 + 翻页
│       ├── 06-music.css    音乐面板
│       ├── 07-panels.css   查找栏 / 设置 / 历史 / 右键菜单 / 帮助
│       └── 08-editor.css   CodeMirror 主题覆写
├── src\cm6-entry.js             ← CM6 打包入口
└── assets\app.ico

D:\ai-misc\dist\WritingStudio\   ← 打包产物（27 MB，绿色目录）
D:\ai-misc\码字工作台\           ← 旧 Qt 版，仅作数据迁移参考，不再维护
```

## 4. 后端（app.py）

### 结构

- `ThreadingHTTPServer` + `AppHandler(QuietHandler)`，**所有 API 方法必须定义在 `AppHandler` 类内部**（踩过：方法写到类外 → `AttributeError` → 连接直接断开，前端表现"无响应"）
- 前端通过 `pywebview` 加载 `http://127.0.0.1:<随机端口>/index.html`
- `--serve-only` 参数：只起 HTTP 不起窗口，用于 curl / 自动化测试（会跳过单实例互斥）

### API 一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/doc?path=` | 读文本（无 path 默认主稿），返回文本/编码/换行 |
| POST | `/api/save` | 原子写（tmp + `os.replace` + fsync），内容未变返回 `{"skipped": true}` |
| GET | `/api/history` `/api/history/content` | 历史快照列表 / 内容 |
| GET | `/api/library` `/api/book?path=&i=` | 书库 / 单章正文（含 `titles`、`volumes`） |
| POST | `/api/import` | 导入 txt 到书库（自动分章） |
| GET | `/api/projects` `/api/project?dir=` | 连载项目列表 / 单项目详情 |
| POST | `/api/projects` `/api/project/chapter` `/api/project/append` `/api/project/rename` `/api/project/delete` `/api/project/move` `/api/project/import` | 项目增删改、章节读写、排序、txt 导入 |
| POST | `/api/export` | 导出（整本或单章） |
| GET/POST | `/api/settings` | 设置持久化 |
| GET | `/api/stats` | 每日字数统计 |
| GET/POST | `/api/music` `/api/music/state` | 音乐列表 / 播放控制（MCI） |
| POST | `/api/openfolder` | 用资源管理器打开音乐目录 |

### 关键实现要点（别改坏）

- **保存**：`atomic_write()` 原子写；写前 `make_backup()`；`read_text()` 记录原编码（utf-8-sig/utf-8/gb18030）与原换行；**内容没变就不写盘**（否则会刷 mtime、刷备份、把孤立 `\r` 规范化）
- **路径安全**：`path_allowed()` 只允许 `D:\aiwriting` 与 `D:\Mushoku Tensei Relife`（用 `normcase + startswith`，**不要用 `commonpath`**，跨盘会抛 `ValueError`）
- **分章**：`split_chapters()`；**阅读模式不再拆卷**（用户明确要求）→ `book_chapters()` 直接返回 `split_chapters()`
- **连载项目**：每个项目是 `D:\aiwriting\_projects\<书名>\`，内含 `project.json` + `章节\*.txt`；章节顺序由 json 决定（可任意重排，不改文件名）；删除 = 移到 `回收\`
- **环境变量**：`WS_MAIN_DOC` / `WS_PROJECTS` / `WS_EXPORTS` / `WS_MUSIC` 可覆盖默认路径（测试时务必用它们隔离，别碰真数据）

## 5. 前端要点

### 设计令牌（`01-base.css`）

```
动效：--t-fast 120ms / --t-mid 180ms / --t-slow 280ms / --t-page 480ms
缓动：ease-out + cubic-bezier(.16,1,.3,1)
圆角：16 / 8 / 6   字号：正文 20px / UI 12.5–15px
```

### 动效纪律（用户很在意）

- 只动 `transform` / `opacity` / `background-color` / `border-color`
- 卡片不做 `backdrop-filter`（只有壳层 rail / statusbar 做模糊）
- 必须支持 `prefers-reduced-motion` + `Ctrl+Shift+M` 手动降级（`ANIM.setReduce()`）

### 踩过的 CSS 坑（都在这里别重犯）

| 坑 | 现象 | 解法 |
| --- | --- | --- |
| `[hidden]` 被 `display:flex/grid` 覆盖 | 元素该隐藏却还在 | 显式写 `.xxx[hidden]{display:none}`（`.library`、`.citem`、`.modal` 都踩过） |
| 全局主题过渡覆盖组件过渡 | 收侧栏/收仪表"硬切" | `04-anim.css` 里只对颜色做全局过渡，`flex-basis` 由组件自己声明 |
| 打开菜单立刻被关掉 | 点"导出"没反应 | 打开菜单的 handler 里 `e.stopPropagation()`（document 上有点击关闭监听） |

### 阅读器（最反复的一块，务必看）

- **翻页 = CSS 原生分栏**，不是 DOM 分页、也不是滚一屏：
  ```js
  colW = clamp(420, W - 120, 880)
  gap  = max(48, W - colW)
  text.style.columnWidth = colW + "px"; columnGap = gap + "px"; height = H - 48
  readPages = ceil(text.scrollWidth / (colW + gap))
  翻页：text.style.transform = translateX(-pageIdx * (colW + gap))
  ```
  为什么不用 DOM 分页：`paintText` 后容器高度未稳定，测出来极小 → **一句一段**（用户报过三次）
- 章末再翻 → 自动进下一章（`pageDir=0` 落首页）；章首往前 → 上一章末页（`pageDir=1`）
- 滚动模式：`←/→` 翻章；顶部还有 `‹` `›` 一键上下章
- 正文 `max-width: 912px`（≈43 字/行，用户要求的宽度，别改窄）
- 右键菜单提供「复制选中 / 全选本章」（WebView2 里系统 Ctrl+C 不稳，`execCommand("copy")` 兜底）

### 连载

- 卷标题可点开收起（`.citem[hidden]` 要显式 `display:none`，否则 `grid` 会盖掉）
- 进入项目默认：**目录收起、仪表展开**
- 章节 hover 出现 `↑ ↓ ✕`，右键菜单：重命名 / 删除到回收 / 导出本章

### 音乐

- 后端 MCI 播放（仅 mp3/wav/wma/mid，**不支持 flac/ogg**）
- 「打开文件夹」走 `/api/openfolder` → `os.startfile(音乐目录)`

## 6. 开发与验证流程

```bash
# 1) 语法检查（每次改完必跑）
cd "D:/ai-misc/工程-进行中"
node --check web/app.js && node --check web/api.js && python -m py_compile app.py

# 2) 隔离环境跑服务（不碰真实数据）
cd /d/ai-misc && rm -rf ws-run && mkdir -p ws-run
cp "工程-进行中/app.py" ws-run/ && cp -r "工程-进行中/web" ws-run/
cd ws-run
WS_MAIN_DOC="D:/aiwriting/_qa_test.txt" \
WS_PROJECTS="D:/ai-misc/ws-run/qa-projects" \
WS_EXPORTS="D:/ai-misc/ws-run/qa-exports" \
WS_MUSIC="D:/ai-misc/ws-run/data/music" \
python app.py --serve-only
# 端口见启动输出，然后 curl 验证

# 3) 打包（必须两步：先复制到纯 ASCII 目录）
cd /d/ai-misc && rm -rf pack && mkdir -p pack
cp "工程-进行中/app.py" pack/ && cp -r "工程-进行中/web" pack/ && cp -r "工程-进行中/assets" pack/
cd pack && python -m PyInstaller --noconfirm --windowed --name WritingStudio \
  --icon "D:/ai-misc/pack/assets/app.ico" \
  --add-data "D:/ai-misc/pack/web;web" \
  --collect-all webview --collect-all pythonnet --collect-all clr_loader \
  --distpath "D:/ai-misc/dist" --workpath "D:/ai-misc/build-pack" \
  --specpath "D:/ai-misc/build-pack" app.py

# 4) 打包后必须补回设置（PyInstaller 会清空 dist/data）
cat > "/d/ai-misc/dist/WritingStudio/data/settings.json" <<'EOF'
{"theme":"dark","fontSize":18,"lineWidth":43,"readBg":"night","mode":"serial","autosaveMs":30000,"boot":"restore","dailyBlank":true,"lastBook":"","lastProject":""}
EOF

# 5) 清理临时目录（打包脚本会留下 pack / build-pack / _build.log）
cd /d/ai-misc && rm -rf pack build-pack && rm -f _build.log
```

### 打包三大坑

1. **先杀 exe**：`taskkill //F //IM WritingStudio.exe`，否则 `dist\...\ClrLoader.dll` 被锁 → `PermissionError: [WinError 5]`
2. `--add-data` 的相对路径按 spec 所在目录解析 → **必须用绝对路径**
3. 中文目录下 PyInstaller 能跑，但**运行时** pywebview 可能起不来 → 产物放 ASCII 路径

## 7. 用户偏好（判断"做对没有"的标准）

- 喜欢：**图标按钮**、克制暗色、细滚动条、**丝滑动画**（对硬切非常敏感）
- 讨厌：说"改好了"但实际没生效；每次改动要**真打包**并自己先跑一遍
- 排版偏好：阅读正文 43 字宽、滚动/翻页双模式、纯净全屏
- 沟通：直接说结论，不要铺陈

## 8. 当前状态与待办

**已完成**：三模式 UI、CM6 编辑、真实文件读写、书库导入与分章、连载项目（卷/章增删改排序导出）、每日统计、MCI 音乐、设置持久化、窗口记忆、单实例、绿色打包。

**已知未做 / 可继续**：
- 阅读模式的书库只有导入，没有删除/重命名书目的 UI
- 日常区「文件 → 另存为」仍是模拟，空白草稿只写 localStorage
- 音乐不支持 flac/ogg（MCI 限制）
- 章节排序是按钮（↑↓）不是拖拽
- 无安装包、无首启动引导
- 导出文件名带时间戳，没有"覆盖上次导出"选项

**最近提交（倒序）**：
```
bc25d71 修复无响应（_api_openfolder 未进类 / 导出菜单被 document 点击关掉）
5f678fa 阅读与交互修复（顶部按钮不竖排、一键上下章、目录加宽、右键复制、菜单向上、连载默认只开仪表、导出单章/整本、音乐文件夹）
5c8b30f 阅读翻页改 CSS 原生分栏（解决"一句一段"）
b68587e / 7913eed 两次翻页方案尝试（均被 5c8b30f 取代，看历史时别照抄）
f1e5b41 / b2670b6 txt 导入成连载项目、按卷导入、空态
```

## 9. 快速自查清单（改完必跑）

- [ ] `node --check web/app.js` / `python -m py_compile app.py`
- [ ] 主稿 SHA256 仍是 `0410666d…`（如果测试碰到过它）
- [ ] 打包成功（`exit=0`）+ `settings.json` 已补回
- [ ] `pack` / `build-pack` / `ws-run` / `_build.log` 已清理
- [ ] 真启动一次 exe，肉眼确认改动生效
