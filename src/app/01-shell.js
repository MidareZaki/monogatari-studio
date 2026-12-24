/* ============================================================================
   app.js 源码分片 01 / 14：外壳 —— 全局状态、模式切换、侧栏、批量选择
   ----------------------------------------------------------------------------
   注意：这不是单独运行的文件。src/app/*.js 会按文件名顺序被
   scripts/build-app.mjs 拼成同一个外层 IIFE，输出到 web/app.js。
   改完任何分片后运行 npm run build:app（npm run check / npm test / npm run build
   都会自动先拼接）。不要直接改 web/app.js —— 那是生成产物。

   分片一览：
     01-shell.js            全局状态 / 模式切换 / 侧栏 / 批量
     02-reader.js           阅读器：章节 / 书签 / 抽屉 / 翻页 / 纯阅读
     03-keys.js             全局快捷键 / 状态栏时钟
     04-library.js          书库：封面卡片 / 排序 / 搜索 / 右键动作 / 标签批注 / 导入
     05-find.js             查找 / 替换
     06-settings.js         设置抽屉 / 主题 / 阅读字号行宽 / 历史 / Diff / 专注
     07-daily-files.js      编辑器工具栏菜单 / 保存 / 另存为 / 打开文件对话框
     08-daily-tabs.js       日常标签页 / 拖拽 / 草稿恢复 / 输入框快捷键 / 插入「」
     09-daily-tools.js      错别字 / 重复词 / 标点检查
     10-serial-core.js      连载项目库 / 章节树 / 写作界面 / 侧栏仪表
     11-serial-export.js    打字速度 / 每日统计 / 新建卷章 / 导出 / 回收站 / 章节菜单
     12-settings-persist.js 设置持久化（本地 + 后端）
     13-editor.js           CodeMirror 6 编辑器 / 字数统计 / 启动流程 / 编辑区右键
     14-layout.js           滑块 / 阅读字体 / 笔记本横线 / 界面缩放 / 窗口边缘拖拽
   ============================================================================ */
(function () {
  "use strict";

  var shell = $("#shell");
  var views = {
    daily: $("#view-daily"),
    read: $("#view-read"),
    serial: $("#view-serial"),
    lore: $("#view-lore")
  };
  var current = "daily";
  var workshopName = "物语工坊";   /* 工坊显示名（首次命名 / 设置里可改） */
  var penName = "";                /* 导出默认署名（可选） */
  var onboardingDone = false;      /* 首次命名是否已处理（老用户静默 true） */
  var onboardingPending = false;   /* 首次命名弹窗未确认前不落盘设置 */
  var guideDone = true;            /* 新手指引是否已看过（全新用户在命名完成后弹出；老用户默认 true） */
  var settingsOpen = false;        /* 当前是否在独立设置页 */
  var bgImage = "";                /* 自定义背景图（压缩后的 dataURL） */
  var bgDim = 40;                  /* 背景遮罩浓度 0–80 */
  var bgBlur = 0;                  /* 背景图静态模糊 px */
  var statsIncludeSerial = true;      /* 连载章节计入每日字数 */
  var formatIndent = false;           /* 一键排版时每段首行缩进两格 */
  var dividerStyle = "★   ★   ★";      /* 分割线样式（设置里可改；导出纯文本时两侧加破折号） */
  var defaultSaveDir = "";         /* 默认保存文件夹（设置里可改） */
  var noDefaultDirTip = false;     /* 勾选过「不再展示」后为 true */
  var publishSites = [];            /* 连载发布页快捷跳转：多站点 [{id,name,url}] */
  var pubBallFloat = false;          /* 发布页悬浮球（旧偏好）：默认收起，改用项目库顶部「发布页」按钮 */
  var publishActiveId = "";         /* 当前选中的发布站点 id */
  var dailyGoal = 12000;
  var lastStats = null;
  var DRAFTS_KEY = "ws.dailyDrafts";
  var draftTimer = 0;
  var READ_FONTS = {
    "default": "inherit",
    serif: '"Source Han Serif SC", "Noto Serif SC", "Songti SC", "SimSun", serif',
    sans: '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif',
    kai: '"KaiTi", "STKaiti", "FangSong", serif'
  };
  var readFont = "default";
  var writeFont = "";            /* 写作字体（系统字体名；空 = 跟随界面字体） */
  var fontFavorites = [];        /* 收藏的字体（置顶在字体选择器里） */
  var readFontSize = 20;
  var UI_ZOOM_BASE = 1.2;         /* 界面缩放基准：100% = 旧版 120% 的观感 */
  var readLineWidthChars = 43;
  var notebookLines = true;
  var readBottomAt = 0;
  var readWheelLock = 0;
  var titles = {
    daily: "日常",
    read: "阅读 · 书库",
    serial: "连载 · 项目库",
    lore: "设定 · 设定集与大纲"
  };

  /* ---------------------------------------------------------- 模式切换 */
  var modeSeq = 0;   /* 快速连点模式时只让最后一次的延迟任务（列表入场 / 重新分页）生效 */
  function setMode(name) {
    if (!views[name]) return;
    if (trashPageOpen) {
      /* 回收站页和设置页一样：点模式就离开它 */
      hideTrashPageSilently();
      if (name === current) {
        views[name].classList.add("on");
        $$(".modeitem").forEach(function (b) { b.classList.toggle("on", b.dataset.mode === name); });
        if ($("#wintitle")) $("#wintitle").textContent = titles[name];
        return;
      }
    } else if (settingsOpen) {
      settingsOpen = false;
      document.body.classList.remove("settings-open");
      var sp = $("#view-settings");
      if (sp) sp.classList.remove("on");
      if ($("#btnTheme")) $("#btnTheme").classList.remove("on");
      if (name === current) {
        views[name].classList.add("on");
        $$(".modeitem").forEach(function (b) { b.classList.toggle("on", b.dataset.mode === name); });
        if ($("#wintitle")) $("#wintitle").textContent = titles[name];
        return;
      }
    } else if (name === current) return;
    var from = views[current];
    current = name;
    var mySeq = ++modeSeq;
    document.body.dataset.mode = name;      /* 驱动「工作台」组在阅读模式下隐藏 */
    if (window.WSMusic) window.WSMusic.close();   /* 切页时收起音乐面板，播放不中断 */
    if (typeof closeFind === "function") closeFind();     /* 查找栏不跨模式残留 */
    ANIM.switchView(from, views[name]);

    $$(".modeitem").forEach(function (b) {
      b.classList.toggle("on", b.dataset.mode === name);
    });
    $("#wintitle").textContent = titles[name];

    /* 切到阅读/连载后，让列表错落入场一次（切页动画一起步就排，不再等 280ms） */
    if (name !== "daily") {
      setTimeout(function () {
        if (mySeq !== modeSeq) return;      /* 已经切去别的模式了 */
        var sel = name === "read" ? ".chap" : (name === "lore" ? ".lore-card" : ".citem");
        if (name === "serial" && typeof scrollSerialListToCurrent === "function") scrollSerialListToCurrent();
        ANIM.listIn(views[name], sel);
      }, 50);
    }
    /* 切回阅读模式后重新分页：只在阅读器开着时才需要算（停在书库时不用重新分页） */
    if (name === "read") {
      setTimeout(function () {
        if (mySeq !== modeSeq) return;
        var rv = $("#readerView");
        if (rv && !rv.hidden) paginate();
      }, 90);
    }
    if (name === "serial") {
      if (typeof paintSerialLore === "function") paintSerialLore();
      if (typeof renderSerialLoreLinks === "function") renderSerialLoreLinks();
      if (typeof loadStats === "function") loadStats();
    }
  }

  $$(".navitem[data-mode]").forEach(function (b) {
    b.addEventListener("click", function () { setMode(b.dataset.mode); });
  });
  /* ---------------------------------------------------------- 侧栏折叠 */
  var railAnimTimer = 0;
  function toggleRail() {
    shell.classList.toggle("compact");
    var folded = shell.classList.contains("compact");
    /* 音乐面板是 shell 外的固定定位元素，用 body 类同步侧栏状态 */
    document.body.classList.toggle("rail-compact", folded);
    $("#railfold").title = (folded ? "展开侧栏" : "收起侧栏") + " (Ctrl+B)";

    /* 动画期间关掉毛玻璃、暂停正文分栏（见 02-shell.css 的 .rail-anim），
       结束后移除并重新分栏，避免宽度过渡逐帧重排导致的卡顿 */
    document.body.classList.add("rail-anim");
    clearTimeout(railAnimTimer);
    railAnimTimer = setTimeout(function () {
      document.body.classList.remove("rail-anim");
      if (typeof paginate === "function") paginate();
    }, 240);
  }
  $("#railfold").addEventListener("click", toggleRail);

  /* ---------------------------------------------------------- 参考书入口 */
  /* 侧栏只保留一条参考书，文件组折叠按钮已移除 */

  /* ---------------------------------------------------------- 批量：书库多选 */
  var dock = $("#dock");
  var batchMode = false;
  var batchSel = new Set();

  function batchUpdate() {
    $("#dockText").textContent = "已选 " + batchSel.size + " 本";
    var rm = $("#dockRemove");
    if (rm) rm.disabled = batchSel.size === 0;
    $$("#thumbgrid .bookcard").forEach(function (el) {
      el.classList.toggle("sel", batchSel.has(String(el.dataset.id)));
    });
  }

  function startBatch() {
    if (current !== "read") setMode("read");
    batchMode = true;
    batchSel.clear();
    document.body.classList.add("batch-mode");
    ANIM.dockIn(dock);
    batchUpdate();
    flashStatus("点书卡就能多选，再点一下侧栏「批量」就退出来", "warn");
  }

  function stopBatch() {
    batchMode = false;
    batchSel.clear();
    document.body.classList.remove("batch-mode");
    ANIM.dockOut(dock);
    $$("#thumbgrid .bookcard").forEach(function (el) { el.classList.remove("sel"); });
  }

  function toggleBatch() {
    if (batchMode) stopBatch(); else startBatch();
  }

  if ($("#btnDock")) $("#btnDock").addEventListener("click", toggleBatch);
  if ($("#btnBatchLib")) $("#btnBatchLib").addEventListener("click", toggleBatch);
  $("#dockClose").addEventListener("click", stopBatch);

  $("#dockAll").addEventListener("click", function () {
    var list = $$("#thumbgrid .bookcard");
    if (!list.length) return;
    var all = list.every(function (el) { return batchSel.has(String(el.dataset.id)); });
    batchSel.clear();
    if (!all) {
      list.forEach(function (el) { batchSel.add(String(el.dataset.id)); });
    }
    batchUpdate();
  });

  $("#dockRemove").addEventListener("click", function () {
    if (!batchSel.size) return;
    var ids = Array.from(batchSel);
    askConfirm("移出书库？", "这 " + ids.length + " 本书只会从书架列表里移出，电脑里的原文件会原封不动留着，想看随时能再导回来")
      .then(function (yes) {
        if (!yes) return null;
        var jobs = [];
        ids.forEach(function (id) {
          var hit = null;
          books.forEach(function (x) { if (String(x.id) === String(id)) hit = x; });
          if (hit) {
            jobs.push(window.WSAPI.libraryRemove(hit.id, hit.path).catch(function () { return null; }));
          }
        });
        return Promise.all(jobs);
      })
      .then(function (res) {
        if (!res) return;
        flashStatus("已移出 " + ids.length + " 本", "ok");
        stopBatch();
        loadLibrary();
      })
      .catch(function (e) {
        flashStatus("移出失败：" + e.message, "err");
      });
  });

  /* ---------- 批量框选：批量模式下在书库空白处拖出矩形，碰到的书卡加入已选 ---------- */
  (function initMarquee() {
    var gridEl = $("#thumbgrid");
    if (!gridEl) return;
    var drag = null;
    function start(e) {
      if (!batchMode || e.button !== 0) return;
      if (e.target.closest(".bookcard, button, input, a")) return;
      drag = { sx: e.clientX, sy: e.clientY, moved: false, box: null, base: new Set(batchSel) };
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    }
    function move(e) {
      if (!drag) return;
      var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      drag.moved = true;
      if (!drag.box) {
        drag.box = document.createElement("div");
        drag.box.className = "marquee-box";
        document.body.appendChild(drag.box);
      }
      var x1 = Math.min(drag.sx, e.clientX), y1 = Math.min(drag.sy, e.clientY);
      var x2 = Math.max(drag.sx, e.clientX), y2 = Math.max(drag.sy, e.clientY);
      drag.box.style.left = x1 + "px";
      drag.box.style.top = y1 + "px";
      drag.box.style.width = (x2 - x1) + "px";
      drag.box.style.height = (y2 - y1) + "px";
      batchSel.clear();
      drag.base.forEach(function (id) { batchSel.add(id); });
      $$("#thumbgrid .bookcard").forEach(function (el) {
        var r = el.getBoundingClientRect();
        if (r.left < x2 && r.right > x1 && r.top < y2 && r.bottom > y1) {
          batchSel.add(String(el.dataset.id));
        }
      });
      batchUpdate();
      e.preventDefault();
    }
    function up() {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      if (drag && drag.box && drag.box.parentNode) drag.box.parentNode.removeChild(drag.box);
      drag = null;
    }
    gridEl.addEventListener("mousedown", start);
  })();
