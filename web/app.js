/* ============================================================================
   web/app.js —— 自动生成，请勿直接修改。
   源码在 src/app/ 下按主题分成 20 个分片：
     01-shell.js
     02-reader.js
     03-keys.js
     04a-library.js
     04b-library.js
     05-find.js
     06a-settings.js
     06b-settings.js
     07-daily-files.js
     08-daily-tabs.js
     09-daily-tools.js
     10-serial-core.js
     11a-serial-export.js
     11b-serial-export.js
     12-settings-persist.js
     13-editor.js
     13b-editor-menus.js
     14-interlink.js
     14b-theme-editor.js
     15-layout.js
   改完分片后运行 npm run build:app（npm run check / npm test / npm run build 也会自动拼接）。
   ============================================================================ */

/* ===== src/app/01-shell.js ===== */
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
  var navModePill = $("#navModePill");
  function syncNavPill(instant) {
    if (!navModePill) return;
    var active = $(".navitem.modeitem.on");
    if (!active || !active.offsetWidth) {
      navModePill.style.opacity = "0";
      return;
    }
    if (instant || document.body.classList.contains("no-anim")) {
      navModePill.style.transition = "none";
    } else {
      navModePill.style.transition = "";
    }
    var cs = getComputedStyle(active);
    var soft = cs.getPropertyValue("--mode-tint-soft").trim();
    var tint = cs.getPropertyValue("--mode-tint").trim();
    if (soft) navModePill.style.background = soft;
    if (tint) navModePill.style.boxShadow = "inset 0 0 0 1px color-mix(in srgb, " + tint + " 35%, transparent)";
    navModePill.style.width = active.offsetWidth + "px";
    navModePill.style.transform = "translateX(" + active.offsetLeft + "px)";
    navModePill.style.opacity = "1";
    if (instant) {
      void navModePill.offsetWidth;
      navModePill.style.transition = "";
    }
  }
  window.addEventListener("resize", function () { syncNavPill(true); });
  requestAnimationFrame(function () { syncNavPill(true); });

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
    if (typeof window.resetStatus === "function") window.resetStatus();
    ANIM.switchView(from, views[name]);

    $$(".modeitem").forEach(function (b) {
      b.classList.toggle("on", b.dataset.mode === name);
    });
    syncNavPill(false);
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
    b.addEventListener("click", function () {
      var m = b.dataset.mode;
      setMode(m);
      if (m === "lore" && window.WSLore && typeof window.WSLore.switchTab === "function") {
        var lastSub = "characters";
        try { lastSub = localStorage.getItem("ws.loreLastSub") || "characters"; } catch (e) {}
        window.WSLore.switchTab(lastSub);
      }
    });
  });

  /* 设定按钮右键 & 箭头左键：常驻展开/收起子菜单（切到其他模式不自动收起，再次点击才收起） */
  var loreNavBtn = $('.navitem[data-mode="lore"]');
  var loreRailSub = $("#loreRailSub");
  var loreSubArrow = $("#loreSubArrow");
  if (loreNavBtn && loreRailSub) {
    function syncLoreSubState(open) {
      if (open && loreNavBtn.offsetWidth) {
        loreRailSub.style.left = (loreNavBtn.offsetLeft + loreNavBtn.offsetWidth / 2) + "px";
      }
      loreRailSub.classList.toggle("open", open);
      loreNavBtn.classList.toggle("sub-open", open);
      if (loreSubArrow) loreSubArrow.setAttribute("aria-expanded", open ? "true" : "false");
    }
    function toggleLoreSub() {
      var nextOpen = !loreRailSub.classList.contains("open");
      syncLoreSubState(nextOpen);
      try { localStorage.setItem("ws.loreSubOpen", nextOpen ? "1" : "0"); } catch (err) {}
    }
    window.addEventListener("resize", function () {
      if (loreRailSub.classList.contains("open") && loreNavBtn.offsetWidth) {
        loreRailSub.style.left = (loreNavBtn.offsetLeft + loreNavBtn.offsetWidth / 2) + "px";
      }
    });
    document.addEventListener("click", function (e) {
      if (!loreRailSub.classList.contains("open")) return;
      if (e.target.closest("#loreRailSub") || e.target.closest('.navitem[data-mode="lore"]')) return;
      syncLoreSubState(false);
    });
    try {
      syncLoreSubState(false);
      var savedSub = localStorage.getItem("ws.loreLastSub") || "characters";
      $$(".lore-subitem", loreRailSub).forEach(function (sb) {
        sb.classList.toggle("on", sb.dataset.lsub === savedSub);
      });
    } catch (e) {}
    loreNavBtn.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      toggleLoreSub();
    });
    if (loreSubArrow) {
      loreSubArrow.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        toggleLoreSub();
      });
    }
    loreRailSub.addEventListener("click", function (e) {
      var btn = e.target.closest(".lore-subitem[data-lsub]");
      if (!btn) return;
      var sub = btn.dataset.lsub || "characters";
      try { localStorage.setItem("ws.loreLastSub", sub); } catch (err) {}
      $$(".lore-subitem", loreRailSub).forEach(function (x) { x.classList.toggle("on", x === btn); });
      syncLoreSubState(false);
      if (document.body.dataset.mode !== "lore") setMode("lore");
      if (window.WSLore && typeof window.WSLore.switchTab === "function") {
        window.WSLore.switchTab(sub);
      }
    });
  }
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

  /* ---------------------------------------------------------- 底栏写作计时器 */
  (function initStatusTimer() {
    var wrap = $("#stTimerWrap");
    var btn = $("#stTimerBtn");
    var durBtn = $("#stTimerDur");
    var valEl = $("#stTimerVal");
    if (!wrap || !btn || !valEl) return;

    var presetMin = 25; /* 15 | 25 | 45 | 0(正计时) */
    try {
      var saved = parseInt(localStorage.getItem("ws.timerMin"), 10);
      if ([0, 15, 25, 45].indexOf(saved) >= 0) presetMin = saved;
    } catch (e) {}

    var running = false;
    var sec = presetMin ? presetMin * 60 : 0;
    var tickId = 0;
    var startWords = 0;

    function curDocWords() {
      var t = ($("#stLeft") && $("#stLeft").textContent) || "0";
      var m = t.match(/\d+/);
      return m ? parseInt(m[0], 10) : 0;
    }
    function fmt(s) {
      s = Math.max(0, Math.floor(s));
      var mm = Math.floor(s / 60);
      var ss = s % 60;
      return (mm < 10 ? "0" : "") + mm + ":" + (ss < 10 ? "0" : "") + ss;
    }
    function syncUI() {
      valEl.textContent = fmt(sec);
      wrap.classList.toggle("on", running);
      btn.classList.toggle("on", running);
    }
    function stopTimer() {
      running = false;
      clearInterval(tickId);
      tickId = 0;
      syncUI();
    }
    function resetTimer() {
      stopTimer();
      sec = presetMin ? presetMin * 60 : 0;
      syncUI();
    }
    function toggleTimer() {
      if (running) {
        stopTimer();
        return;
      }
      if (presetMin > 0 && sec <= 0) sec = presetMin * 60;
      startWords = curDocWords();
      running = true;
      syncUI();
      tickId = setInterval(function () {
        if (!running) return;
        if (presetMin === 0) {
          sec += 1;
          syncUI();
        } else {
          sec -= 1;
          if (sec <= 0) {
            sec = 0;
            stopTimer();
            var delta = Math.max(0, curDocWords() - startWords);
            flashStatus("专注计时结束！" + (delta > 0 ? ("本轮净增 " + delta + " 字") : "休息一下吧"), "ok");
            return;
          }
          syncUI();
        }
      }, 1000);
    }
    function setPreset(m) {
      presetMin = m;
      try { localStorage.setItem("ws.timerMin", String(m)); } catch (e) {}
      resetTimer();
    }

    btn.addEventListener("click", toggleTimer);
    btn.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      resetTimer();
    });
    if (durBtn) {
      durBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (typeof window.openMenu !== "function") return;
        window.openMenu([
          { label: (presetMin === 15 ? "✓ " : "") + "15 分钟短冲", act: function () { setPreset(15); } },
          { label: (presetMin === 25 ? "✓ " : "") + "25 分钟番茄", act: function () { setPreset(25); } },
          { label: (presetMin === 45 ? "✓ " : "") + "45 分钟长专注", act: function () { setPreset(45); } },
          { label: (presetMin === 0 ? "✓ " : "") + "正计时（自由写）", act: function () { setPreset(0); } },
          { sep: true },
          { label: "重置计时", act: resetTimer }
        ], { anchor: durBtn, placement: "up" });
      });
    }
    syncUI();
  })();

  /* ---------------------------------------------------------- 全功能可拖动悬浮番茄钟 */
  (function initPomodoroFloat() {
    var btnOpen = $("#btnPomodoro");
    var btLbl = $("#pomoBtLbl");
    var box = $("#pomoFloat");
    if (!btnOpen || !box) return;

    var CIRC = 377; /* 2 * PI * 60 */
    var CFG_KEY = "ws.pomoCfg";
    var STAT_KEY = "ws.pomoStat";
    var POS_KEY = "ws.pomoPos";

    var cfg = { work: 25, short: 5, long: 15, interval: 4, autoNext: false, sound: true };
    try {
      var sc = JSON.parse(localStorage.getItem(CFG_KEY) || "null");
      if (sc && typeof sc === "object") {
        cfg.work = Math.max(1, Math.min(120, Number(sc.work) || 25));
        cfg.short = Math.max(1, Math.min(30, Number(sc.short) || 5));
        cfg.long = Math.max(5, Math.min(60, Number(sc.long) || 15));
        cfg.interval = Math.max(2, Math.min(8, Number(sc.interval) || 4));
        cfg.autoNext = !!sc.autoNext;
        cfg.sound = sc.sound !== false;
      }
    } catch (e) {}

    function todayKey() {
      var d = new Date();
      return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    }
    var stat = { date: todayKey(), count: 0, task: "" };
    try {
      var ss = JSON.parse(localStorage.getItem(STAT_KEY) || "null");
      if (ss && ss.date === todayKey()) {
        stat.count = Number(ss.count) || 0;
        stat.task = String(ss.task || "");
      }
    } catch (e) {}

    var mode = "work"; /* work | short | long */
    var totalSec = cfg.work * 60;
    var leftSec = totalSec;
    var running = false;
    var tickId = 0;
    var startWords = 0;
    var doneInCycle = 0;

    function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {} }
    function saveStat() {
      stat.date = todayKey();
      try { localStorage.setItem(STAT_KEY, JSON.stringify(stat)); } catch (e) {}
    }
    function curDocWords() {
      var t = ($("#stLeft") && $("#stLeft").textContent) || "0";
      var m = t.match(/\d+/);
      return m ? parseInt(m[0], 10) : 0;
    }
    function fmt(s) {
      s = Math.max(0, Math.floor(s));
      var mm = Math.floor(s / 60), ss = s % 60;
      return (mm < 10 ? "0" : "") + mm + ":" + (ss < 10 ? "0" : "") + ss;
    }
    function playChime() {
      if (!cfg.sound) return;
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        var ctx = new AC();
        [523.25, 659.25, 783.99].forEach(function (freq, i) {
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = freq;
          var t0 = ctx.currentTime + i * 0.14;
          gain.gain.setValueAtTime(0.001, t0);
          gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t0);
          osc.stop(t0 + 0.58);
        });
      } catch (e) {}
    }

    function modeLabel(m) { return m === "work" ? "专注" : (m === "short" ? "短休" : "长休"); }

    function syncUI() {
      var tStr = fmt(leftSec);
      if ($("#pomoTime")) $("#pomoTime").textContent = tStr;
      if ($("#pomoMiniTime")) $("#pomoMiniTime").textContent = tStr;
      if ($("#pomoMiniMode")) $("#pomoMiniMode").textContent = modeLabel(mode);
      if ($("#pomoToday")) $("#pomoToday").textContent = "🍅 " + stat.count;
      if ($("#pomoCycle")) $("#pomoCycle").textContent = "周期 " + doneInCycle + " / " + cfg.interval;
      var delta = running && mode === "work" ? Math.max(0, curDocWords() - startWords) : 0;
      if ($("#pomoWords")) $("#pomoWords").textContent = "本轮 +" + delta + " 字";
      if ($("#pomoSub")) {
        $("#pomoSub").textContent = running
          ? ("第 " + (doneInCycle + 1) + " 轮 · " + modeLabel(mode) + "中")
          : (leftSec < totalSec && leftSec > 0 ? "已暂停" : ("第 " + (doneInCycle + 1) + " 轮 · 准备" + modeLabel(mode)));
      }
      var pct = totalSec > 0 ? Math.max(0, Math.min(1, 1 - leftSec / totalSec)) : 0;
      if ($("#pomoRingFg")) $("#pomoRingFg").style.strokeDashoffset = (CIRC * (1 - pct)).toFixed(1);
      if ($("#pomoPlay")) $("#pomoPlay").textContent = running ? "暂停" : (leftSec < totalSec && leftSec > 0 ? "继续" : ("开始" + modeLabel(mode)));
      if ($("#pomoMiniPlay")) $("#pomoMiniPlay").textContent = running ? "暂停" : "开始";
      box.classList.toggle("is-run", running);
      box.dataset.pmode = mode;
      $$(".pomo-mode", box).forEach(function (b) { b.classList.toggle("on", b.dataset.pmode === mode); });
      btnOpen.classList.toggle("on", running || !box.hidden);
      if (btLbl) {
        btLbl.hidden = !running;
        if (running) btLbl.textContent = tStr;
      }
    }

    function stop() {
      running = false;
      clearInterval(tickId);
      tickId = 0;
      syncUI();
    }
    function setMode(m, autoStart) {
      stop();
      mode = m;
      totalSec = (m === "work" ? cfg.work : (m === "short" ? cfg.short : cfg.long)) * 60;
      leftSec = totalSec;
      syncUI();
      if (autoStart) start();
    }
    function finishPhase() {
      stop();
      playChime();
      if (mode === "work") {
        var delta = Math.max(0, curDocWords() - startWords);
        stat.count += 1;
        doneInCycle += 1;
        saveStat();
        var nextMode = doneInCycle >= cfg.interval ? "long" : "short";
        if (doneInCycle >= cfg.interval) doneInCycle = 0;
        var note = stat.task ? ("「" + stat.task + "」") : "本轮番茄";
        flashStatus(note + "完成！" + (delta > 0 ? ("净增 " + delta + " 字 · ") : "") + "进入" + modeLabel(nextMode), "ok");
        setMode(nextMode, cfg.autoNext);
      } else {
        flashStatus(modeLabel(mode) + "结束，准备开始下一轮专注", "ok");
        setMode("work", cfg.autoNext);
      }
    }
    function start() {
      if (running) return;
      if (leftSec <= 0) leftSec = totalSec;
      if (mode === "work" && leftSec === totalSec) startWords = curDocWords();
      running = true;
      syncUI();
      tickId = setInterval(function () {
        if (!running) return;
        leftSec -= 1;
        if (leftSec <= 0) {
          leftSec = 0;
          finishPhase();
          return;
        }
        syncUI();
      }, 1000);
    }
    function toggleRun() { if (running) stop(); else start(); }

    /* 打开 / 关闭与位置恢复 */
    function clampPos(x, y) {
      var z = parseFloat(document.body.style.zoom) || 1;
      var vw = window.innerWidth / z, vh = window.innerHeight / z;
      var w = box.offsetWidth || 292, h = box.offsetHeight || 340;
      return {
        x: Math.max(8, Math.min(vw - w - 8, x)),
        y: Math.max(8, Math.min(vh - h - 8, y))
      };
    }
    function applyPos(x, y) {
      var p = clampPos(x, y);
      box.style.left = p.x + "px";
      box.style.top = p.y + "px";
      box.style.right = "auto";
      box.style.bottom = "auto";
    }
    function openBox() {
      box.hidden = false;
      try {
        var sp = JSON.parse(localStorage.getItem(POS_KEY) || "null");
        if (sp && typeof sp.x === "number" && typeof sp.y === "number") applyPos(sp.x, sp.y);
      } catch (e) {}
      syncUI();
    }
    btnOpen.addEventListener("click", function () {
      if (box.hidden) openBox();
      else { box.hidden = true; syncUI(); }
    });
    if ($("#pomoBtnClose")) $("#pomoBtnClose").addEventListener("click", function () { box.hidden = true; syncUI(); });
    if ($("#pomoBtnMini")) $("#pomoBtnMini").addEventListener("click", function () { box.classList.toggle("mini"); });
    if ($("#pomoMiniExpand")) $("#pomoMiniExpand").addEventListener("click", function () { box.classList.remove("mini"); });
    if ($("#pomoBtnCfg")) $("#pomoBtnCfg").addEventListener("click", function () {
      var c = $("#pomoCfg");
      if (c) c.hidden = !c.hidden;
    });

    /* 模式与控制按钮 */
    $$(".pomo-mode", box).forEach(function (b) {
      b.addEventListener("click", function () { setMode(b.dataset.pmode, false); });
    });
    if ($("#pomoPlay")) $("#pomoPlay").addEventListener("click", toggleRun);
    if ($("#pomoMiniPlay")) $("#pomoMiniPlay").addEventListener("click", toggleRun);
    if ($("#pomoReset")) $("#pomoReset").addEventListener("click", function () { setMode(mode, false); });
    if ($("#pomoSkip")) $("#pomoSkip").addEventListener("click", finishPhase);

    /* 任务输入与设置绑定 */
    if ($("#pomoTask")) {
      $("#pomoTask").value = stat.task;
      $("#pomoTask").addEventListener("input", function () { stat.task = this.value.trim(); saveStat(); });
    }
    function syncCfgInputs() {
      if ($("#pomoCfgWork")) $("#pomoCfgWork").value = cfg.work;
      if ($("#pomoCfgShort")) $("#pomoCfgShort").value = cfg.short;
      if ($("#pomoCfgLong")) $("#pomoCfgLong").value = cfg.long;
      if ($("#pomoCfgInt")) $("#pomoCfgInt").value = cfg.interval;
      if ($("#pomoCfgAuto")) $("#pomoCfgAuto").checked = cfg.autoNext;
      if ($("#pomoCfgSound")) $("#pomoCfgSound").checked = cfg.sound;
    }
    syncCfgInputs();
    [["#pomoCfgWork", "work", 1, 120], ["#pomoCfgShort", "short", 1, 30], ["#pomoCfgLong", "long", 5, 60], ["#pomoCfgInt", "interval", 2, 8]].forEach(function (arr) {
      var el = $(arr[0]);
      if (!el) return;
      el.addEventListener("change", function () {
        cfg[arr[1]] = Math.max(arr[2], Math.min(arr[3], Math.round(Number(this.value) || arr[2])));
        this.value = cfg[arr[1]];
        saveCfg();
        if (!running) setMode(mode, false);
        else syncUI();
      });
    });
    if ($("#pomoCfgAuto")) $("#pomoCfgAuto").addEventListener("change", function () { cfg.autoNext = !!this.checked; saveCfg(); });
    if ($("#pomoCfgSound")) $("#pomoCfgSound").addEventListener("change", function () { cfg.sound = !!this.checked; saveCfg(); });

    /* 拖拽浮窗（标题栏 & 迷你条空白处均可拖） */
    function bindDrag(handle) {
      if (!handle) return;
      handle.addEventListener("mousedown", function (e) {
        if (e.button !== 0 || e.target.closest("button, input")) return;
        e.preventDefault();
        var z = parseFloat(document.body.style.zoom) || 1;
        var rect = box.getBoundingClientRect();
        var startX = e.clientX, startY = e.clientY;
        var origX = rect.left / z, origY = rect.top / z;
        box.classList.add("is-drag");
        function onMove(ev) {
          applyPos(origX + (ev.clientX - startX) / z, origY + (ev.clientY - startY) / z);
        }
        function onUp() {
          box.classList.remove("is-drag");
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          try {
            localStorage.setItem(POS_KEY, JSON.stringify({
              x: parseFloat(box.style.left) || origX,
              y: parseFloat(box.style.top) || origY
            }));
          } catch (err) {}
        }
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      });
    }
    bindDrag($("#pomoDragHandle"));
    bindDrag($("#pomoMiniBar"));
    syncUI();
  })();

  /* ---------------------------------------------------------- 可拖动悬浮大纲小窗（Alt+O / Ctrl+Shift+O / 工具栏按钮） */
  (function initOutlineFloat() {
    var box = $("#outlineFloat");
    var btnStatus = $("#stOutline");
    var btnTool = $("#btnOutlineFloat");
    if (!box) return;
    var POS_KEY = "ws.outlineFloatPos";
    var WORK_KEY = "ws.outlineFloatWork";
    var GHOST_KEY = "ws.outlineFloatGhost";
    var onlyFore = false;
    var searchKw = "";
    var cachedLore = null;
    var cachedWorks = [];
    var curWorkId = "";
    var saveTimer = 0;

    /* 打字机模式开关（状态栏 + 工具栏按钮同步） */
    var btnTwStatus = $("#stTypewriter");
    var btnTwTool = $("#btnTypewriter");
    var TW_KEY = "ws.typewriter";
    function syncTw(on, interactive) {
      var active = !!on;
      document.body.classList.toggle("typewriter-on", active);
      [btnTwStatus, btnTwTool].forEach(function (b) {
        if (!b) return;
        b.classList.toggle("on", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      try { localStorage.setItem(TW_KEY, active ? "1" : "0"); } catch (e) {}
      if (active && typeof window.centerTypewriterActive === "function") {
        window.centerTypewriterActive(!!interactive);
      }
      if (interactive && typeof window.showTip === "function") {
        window.showTip(active ? "打字机模式已开启：光标居中 · 当前行聚焦" : "已关闭打字机模式");
      }
    }
    try { if (localStorage.getItem(TW_KEY) === "1") syncTw(true, false); } catch (e) {}
    [btnTwStatus, btnTwTool].forEach(function (b) {
      if (b) b.addEventListener("click", function () { syncTw(!document.body.classList.contains("typewriter-on"), true); });
    });

    /* 幽灵半透明开关 */
    var btnGhost = $("#ofBtnGhost");
    function syncGhost(on) {
      box.classList.toggle("ghost", !!on);
      if (btnGhost) {
        btnGhost.classList.toggle("on", !!on);
        btnGhost.setAttribute("aria-pressed", on ? "true" : "false");
      }
      try { localStorage.setItem(GHOST_KEY, on ? "1" : "0"); } catch (e) {}
    }
    try { if (localStorage.getItem(GHOST_KEY) === "1") syncGhost(true); } catch (e) {}
    if (btnGhost) btnGhost.addEventListener("click", function () { syncGhost(!box.classList.contains("ghost")); });

    function zFactor() {
      var z = parseFloat(document.body.style.zoom) || 1;
      return z > 0.1 ? z : 1;
    }
    function applyPos(x, y) {
      var z = zFactor();
      var vw = window.innerWidth / z, vh = window.innerHeight / z;
      var bw = box.offsetWidth || 460, bh = box.offsetHeight || 250;
      var nx = Math.max(8, Math.min(x, vw - bw - 8));
      var ny = Math.max(8, Math.min(y, vh - bh - 8));
      box.style.left = Math.round(nx) + "px";
      box.style.top = Math.round(ny) + "px";
    }
    function placeDefault() {
      try {
        var sp = JSON.parse(localStorage.getItem(POS_KEY) || "null");
        if (sp && typeof sp.x === "number" && typeof sp.y === "number") {
          applyPos(sp.x, sp.y);
          return;
        }
      } catch (e) {}
      var z = zFactor();
      var vw = window.innerWidth / z;
      var bw = box.offsetWidth || 460;
      var defY = document.body.classList.contains("focus") ? 18 : 60;
      applyPos(Math.max(8, (vw - bw) / 2), defY);
    }

    function pickDefaultWorkId(works, activeId) {
      if (document.body.dataset.mode === "serial" && typeof serialProject === "object" && serialProject && serialProject.loreWorkId) {
        if (works.some(function (w) { return w.id === serialProject.loreWorkId; })) return serialProject.loreWorkId;
      }
      try {
        var saved = localStorage.getItem(WORK_KEY) || "";
        if (saved && works.some(function (w) { return w.id === saved; })) return saved;
      } catch (e) {}
      return activeId || (works[0] && works[0].id) || "";
    }

    function renderWorkContent(work) {
      var nameEl = $("#ofWorkName");
      var draftEl = $("#ofDraft");
      var listEl = $("#ofList");
      var cntEl = $("#ofNodeCnt");
      var saveEl = $("#ofSaveState");
      if (saveEl) saveEl.textContent = "";
      if (!work) {
        if (nameEl) nameEl.textContent = "暂无作品";
        if (draftEl) { draftEl.value = ""; draftEl.disabled = true; }
        if (listEl) listEl.innerHTML = "";
        if (cntEl) cntEl.textContent = "0";
        return;
      }
      curWorkId = work.id;
      if (nameEl) nameEl.textContent = work.name || "未命名作品";
      if (draftEl) {
        draftEl.disabled = false;
        if (document.activeElement !== draftEl) draftEl.value = String(work.outlineDraft || "");
      }
      var items = (work.outlines || []).slice();
      if (onlyFore) {
        items = items.filter(function (o) { return o.foreshadow && !o.resolved; });
      }
      if (searchKw) {
        var kw = searchKw.toLowerCase();
        items = items.filter(function (o) {
          var hay = ((o.title || "") + " " + (o.notes || "") + " " + (o.foreshadow || "") + " " + (o.volume || "")).toLowerCase();
          return hay.indexOf(kw) >= 0;
        });
      }
      if (cntEl) cntEl.textContent = String(items.length);
      if (!listEl) return;
      if (!items.length) {
        listEl.innerHTML = '<div class="of-empty">' + (searchKw ? "没有匹配的节点" : (onlyFore ? "暂无未回收伏笔" : "暂无大纲节点")) + "</div>";
        return;
      }
      var toneMap = { sugar: "发糖", knife: "刀子", hype: "高燃" };
      listEl.innerHTML = items.map(function (o) {
        var tone = o.tone && toneMap[o.tone] ? '<span class="of-badge">' + esc(toneMap[o.tone]) + "</span>" : "";
        var fore = o.foreshadow
          ? '<span class="of-badge js-of-fore ' + (o.resolved ? "fore-done" : "fore-open") + '" data-oid="' + esc(o.id) + '" title="点击切换已回收/未回收">' + (o.resolved ? "已回收" : "未回收伏笔") + "</span>"
          : "";
        var detail = [];
        if (o.volume) detail.push("分卷：" + o.volume);
        if (o.notes) detail.push(o.notes);
        if (o.foreshadow) detail.push("伏笔：" + o.foreshadow);
        var detailTxt = detail.length ? detail.join("\n") : "暂无节点备忘，可在「设定 → 大纲与伏笔」补充";
        return '<div class="of-item" data-oid="' + esc(o.id) + '">' +
          '<div class="of-item-top">' +
            '<span class="of-item-caret" aria-hidden="true">▸</span>' +
            '<span class="of-item-title">' + esc(o.title || "未命名节点") + "</span>" +
            tone + fore +
            (o.time ? '<span class="of-item-time">' + esc(o.time) + "</span>" : "") +
          "</div>" +
          '<div class="of-item-detail">' + esc(detailTxt) + "</div>" +
        "</div>";
      }).join("");
    }

    function refreshOutline() {
      if (!window.WSAPI || typeof window.WSAPI.lore !== "function") return;
      window.WSAPI.lore().then(function (res) {
        var lore = (res && res.lore) || res || {};
        cachedLore = lore;
        var works = lore.works || [];
        cachedWorks = works;
        var wid = pickDefaultWorkId(works, lore.activeWorkId);
        var cur = works.find(function (w) { return w.id === wid; }) || works[0] || null;
        renderWorkContent(cur);
      }).catch(function () {});
    }

    function saveDraftSoon() {
      var draftEl = $("#ofDraft");
      var saveEl = $("#ofSaveState");
      if (!draftEl || !cachedLore || !curWorkId) return;
      var cur = cachedWorks.find(function (w) { return w.id === curWorkId; });
      if (!cur) return;
      cur.outlineDraft = draftEl.value;
      if (saveEl) saveEl.textContent = "保存中…";
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () {
        if (!window.WSAPI || typeof window.WSAPI.saveLore !== "function") return;
        window.WSAPI.saveLore(cachedLore).then(function () {
          if (saveEl) saveEl.textContent = "已保存";
          if (window.WSLore && typeof window.WSLore.reload === "function") window.WSLore.reload();
        }).catch(function () {
          if (saveEl) saveEl.textContent = "保存失败";
        });
      }, 450);
    }

    var hideTimer = 0;
    function setOpen(on) {
      clearTimeout(hideTimer);
      var active = !!on;
      [btnStatus, btnTool].forEach(function (b) {
        if (!b) return;
        b.classList.toggle("on", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      if (active) {
        box.hidden = false;
        placeDefault();
        refreshOutline();
        void box.offsetWidth;
        box.classList.add("is-open");
      } else {
        box.classList.remove("is-open");
        hideTimer = setTimeout(function () {
          if (!box.classList.contains("is-open")) box.hidden = true;
        }, 210);
      }
    }
    window.toggleOutlineFloat = function () { setOpen(!box.classList.contains("is-open")); };

    if (btnStatus) btnStatus.addEventListener("click", function () { setOpen(!box.classList.contains("is-open")); });
    if (btnTool) btnTool.addEventListener("click", function () { setOpen(!box.classList.contains("is-open")); });
    if ($("#ofBtnClose")) $("#ofBtnClose").addEventListener("click", function () { setOpen(false); });
    if ($("#ofBtnMini")) $("#ofBtnMini").addEventListener("click", function () { box.classList.toggle("mini"); });
    if ($("#ofBtnRefresh")) $("#ofBtnRefresh").addEventListener("click", refreshOutline);
    if ($("#ofDraft")) $("#ofDraft").addEventListener("input", saveDraftSoon);
    if ($("#ofBtnFore")) {
      $("#ofBtnFore").addEventListener("click", function () {
        onlyFore = !onlyFore;
        this.classList.toggle("on", onlyFore);
        this.setAttribute("aria-pressed", onlyFore ? "true" : "false");
        if ($("#ofSeg")) {
          var targetView = onlyFore ? "fore" : "all";
          box.setAttribute("data-view", targetView);
          $$("#ofSeg .of-seg-btn").forEach(function (b) {
            var on = b.dataset.ofview === targetView;
            b.classList.toggle("on", on);
            b.setAttribute("aria-selected", on ? "true" : "false");
          });
        }
        var cur = cachedWorks.find(function (w) { return w.id === curWorkId; }) || cachedWorks[0] || null;
        renderWorkContent(cur);
      });
    }
    if ($("#ofSeg")) {
      $("#ofSeg").addEventListener("click", function (e) {
        var btn = e.target.closest(".of-seg-btn");
        if (!btn) return;
        var v = btn.dataset.ofview || "all";
        box.setAttribute("data-view", v);
        $$("#ofSeg .of-seg-btn").forEach(function (b) {
          var on = b === btn;
          b.classList.toggle("on", on);
          b.setAttribute("aria-selected", on ? "true" : "false");
        });
        onlyFore = (v === "fore");
        if ($("#ofBtnFore")) {
          $("#ofBtnFore").classList.toggle("on", onlyFore);
          $("#ofBtnFore").setAttribute("aria-pressed", onlyFore ? "true" : "false");
        }
        var cur = cachedWorks.find(function (w) { return w.id === curWorkId; }) || cachedWorks[0] || null;
        renderWorkContent(cur);
      });
    }
    if ($("#ofWorkBtn")) {
      $("#ofWorkBtn").addEventListener("click", function (e) {
        e.stopPropagation();
        if (!cachedWorks.length || typeof window.openMenu !== "function") return;
        var items = cachedWorks.map(function (w) {
          return {
            label: w.name || "未命名作品",
            checked: w.id === curWorkId,
            act: function () {
              curWorkId = w.id;
              try { localStorage.setItem(WORK_KEY, w.id); } catch (err) {}
              renderWorkContent(w);
            }
          };
        });
        window.openMenu(items, { anchor: this, placement: "down" });
      });
    }
    if ($("#ofSearch")) {
      $("#ofSearch").addEventListener("input", function () {
        searchKw = (this.value || "").trim();
        var cur = cachedWorks.find(function (w) { return w.id === curWorkId; }) || cachedWorks[0] || null;
        renderWorkContent(cur);
      });
    }
    if ($("#ofBtnAddNode") && $("#ofQuickAdd")) {
      $("#ofBtnAddNode").addEventListener("click", function () {
        var qa = $("#ofQuickAdd");
        qa.hidden = !qa.hidden;
        if (!qa.hidden && $("#ofNewTitle")) $("#ofNewTitle").focus();
      });
      if ($("#ofNewCancel")) $("#ofNewCancel").addEventListener("click", function () { $("#ofQuickAdd").hidden = true; });
      if ($("#ofNewSave")) {
        $("#ofNewSave").addEventListener("click", function () {
          var cur = cachedWorks.find(function (w) { return w.id === curWorkId; }) || cachedWorks[0] || null;
          if (!cur || !cachedLore) return;
          var title = ($("#ofNewTitle") && $("#ofNewTitle").value.trim()) || ("大纲节点 " + ((cur.outlines || []).length + 1));
          var fore = ($("#ofNewFore") && $("#ofNewFore").value.trim()) || "";
          var notes = ($("#ofNewNotes") && $("#ofNewNotes").value.trim()) || "";
          if (!Array.isArray(cur.outlines)) cur.outlines = [];
          cur.outlines.push({
            id: "o_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
            volume: "第一卷",
            title: title,
            status: "idea",
            tone: "setup",
            foreshadow: fore,
            resolved: false,
            notes: notes,
            updated: new Date().toISOString().slice(0, 16).replace("T", " ")
          });
          if ($("#ofNewTitle")) $("#ofNewTitle").value = "";
          if ($("#ofNewFore")) $("#ofNewFore").value = "";
          if ($("#ofNewNotes")) $("#ofNewNotes").value = "";
          $("#ofQuickAdd").hidden = true;
          renderWorkContent(cur);
          if (window.WSAPI && typeof window.WSAPI.saveLore === "function") {
            window.WSAPI.saveLore(cachedLore).then(function () {
              if ($("#ofSaveState")) $("#ofSaveState").textContent = "已添加";
              if (window.WSLore && typeof window.WSLore.reload === "function") window.WSLore.reload();
            }).catch(function () {});
          }
        });
      }
    }
    if ($("#ofList")) {
      $("#ofList").addEventListener("click", function (e) {
        var foreBadge = e.target.closest(".js-of-fore");
        if (foreBadge) {
          e.stopPropagation();
          var oid = foreBadge.dataset.oid;
          var cur = cachedWorks.find(function (w) { return w.id === curWorkId; }) || null;
          var node = cur && (cur.outlines || []).find(function (x) { return x.id === oid; });
          if (!node || !cachedLore) return;
          node.resolved = !node.resolved;
          renderWorkContent(cur);
          if (window.WSAPI && typeof window.WSAPI.saveLore === "function") {
            window.WSAPI.saveLore(cachedLore).then(function () {
              if ($("#ofSaveState")) $("#ofSaveState").textContent = node.resolved ? "伏笔已回收" : "标为未回收";
              if (window.WSLore && typeof window.WSLore.reload === "function") window.WSLore.reload();
            }).catch(function () {});
          }
          return;
        }
        var it = e.target.closest(".of-item");
        if (it) it.classList.toggle("open");
      });
    }

    var dragHandle = $("#outlineDragHandle");
    if (dragHandle) {
      dragHandle.addEventListener("mousedown", function (e) {
        if (e.button !== 0 || e.target.closest("button, select, input")) return;
        e.preventDefault();
        var z = zFactor();
        var rect = box.getBoundingClientRect();
        var startX = e.clientX, startY = e.clientY;
        var origX = rect.left / z, origY = rect.top / z;
        box.classList.add("is-drag");
        function onMove(ev) {
          applyPos(origX + (ev.clientX - startX) / z, origY + (ev.clientY - startY) / z);
        }
        function onUp() {
          box.classList.remove("is-drag");
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          try {
            localStorage.setItem(POS_KEY, JSON.stringify({
              x: parseFloat(box.style.left) || origX,
              y: parseFloat(box.style.top) || origY
            }));
          } catch (err) {}
        }
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      });
    }

    document.addEventListener("keydown", function (e) {
      var k = (e.key || "").toLowerCase();
      var isAltO = e.altKey && !e.ctrlKey && !e.metaKey && k === "o";
      var isCtrlShiftO = e.ctrlKey && e.shiftKey && !e.altKey && k === "o";
      if (isAltO || isCtrlShiftO) {
        var m = document.body.dataset.mode;
        if (m === "daily" || m === "serial") {
          e.preventDefault();
          e.stopPropagation();
          setOpen(box.hidden);
        }
      }
    }, true);
  })();

  /* ---------------------------------------------------------- 打字音效 & 氛围音（日常与连载共用） */
  (function initWritingSounds() {
    var btnType = $("#btnTypeSound");
    var btnAmb = $("#btnAmbientSound");
    if (!btnType && !btnAmb) return;

    var LS_TYPE_ON = "ws.typeSound.on";
    var LS_TYPE_STYLE = "ws.typeSound.style";
    var LS_TYPE_VOL = "ws.typeSound.vol";
    var LS_AMB_KIND = "ws.ambientSound.kind";
    var LS_AMB_VOL = "ws.ambientSound.vol";

    var TYPE_STYLES = {
      mech: "清脆机械轴",
      typewriter: "柔和打字机",
      drop: "轻柔水滴",
      soft: "安静薄膜"
    };
    var AMB_KINDS = {
      rain_pane: "雨声 · 窗棂",
      rain_balcony: "雨声 · 阳台",
      rain_room: "雨声 · 室内",
      rain_skylight: "雨声 · 天窗",
      fire: "夜壁炉火",
      wind: "林间微风",
      cafe: "咖啡馆白噪"
    };
    var AMB_FILES = {
      rain_pane: "assets/sounds/rain-window/pane.m4a",
      rain_balcony: "assets/sounds/rain-window/balcony.m4a",
      rain_room: "assets/sounds/rain-window/room.m4a",
      rain_skylight: "assets/sounds/rain-window/skylight.m4a"
    };

    var typeOn = false;
    var typeStyle = "mech";
    var typeVol = 0.55;
    var ambOn = false;
    var ambKind = "rain_pane";
    var ambVol = 0.45;
    try {
      typeOn = localStorage.getItem(LS_TYPE_ON) === "1";
      var ts = localStorage.getItem(LS_TYPE_STYLE);
      if (ts && TYPE_STYLES[ts]) typeStyle = ts;
      var tv = parseFloat(localStorage.getItem(LS_TYPE_VOL));
      if (isFinite(tv) && tv >= 0.1 && tv <= 1) typeVol = tv;
      var ak = localStorage.getItem(LS_AMB_KIND);
      if (ak && AMB_KINDS[ak]) ambKind = ak;
      var av = parseFloat(localStorage.getItem(LS_AMB_VOL));
      if (isFinite(av) && av >= 0.1 && av <= 1) ambVol = av;
    } catch (e) {}

    var ac = null;
    var noiseBuf = null;
    var ambNodes = null;
    var ambTimer = 0;
    var ambAudio = null;

    function getAudioCtx() {
      if (!ac) {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        ac = new Ctx();
      }
      if (ac.state === "suspended") {
        try { ac.resume(); } catch (e) {}
      }
      return ac;
    }

    function getPinkNoise(ctx) {
      if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
      var len = ctx.sampleRate * 4;
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var out = buf.getChannelData(0);
      var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (var i = 0; i < len; i++) {
        var w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.08;
        b6 = w * 0.115926;
      }
      noiseBuf = buf;
      return buf;
    }

    function playKeystroke(isEnter) {
      var ctx = getAudioCtx();
      if (!ctx) return;
      var t = ctx.currentTime;
      var v = typeVol * (0.88 + Math.random() * 0.24);
      var jitter = 0.94 + Math.random() * 0.12;

      if (typeStyle === "drop") {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = "sine";
        var baseF = (isEnter ? 520 : 680) * jitter;
        osc.frequency.setValueAtTime(baseF, t);
        osc.frequency.exponentialRampToValueAtTime(baseF * 1.45, t + 0.032);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.16 * v, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(t); osc.stop(t + 0.05);
        return;
      }

      /* 噪声瞬态敲击声 */
      var src = ctx.createBufferSource();
      src.buffer = getPinkNoise(ctx);
      var filt = ctx.createBiquadFilter();
      filt.type = typeStyle === "soft" ? "lowpass" : "bandpass";
      filt.frequency.value = (typeStyle === "mech" ? 2600 : (typeStyle === "typewriter" ? 1850 : 900)) * jitter;
      filt.Q.value = typeStyle === "soft" ? 0.7 : 1.8;
      var ng = ctx.createGain();
      var dur = typeStyle === "typewriter" ? 0.028 : 0.018;
      ng.gain.setValueAtTime(0.001, t);
      ng.gain.linearRampToValueAtTime((typeStyle === "soft" ? 0.35 : 0.65) * v, t + 0.002);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filt); filt.connect(ng); ng.connect(ctx.destination);
      src.start(t, Math.random() * 2.5, dur + 0.01);

      /* 键帽触底低频共鸣 */
      var body = ctx.createOscillator();
      var bg = ctx.createGain();
      body.type = "triangle";
      var bf = (isEnter ? 125 : 165) * jitter;
      body.frequency.setValueAtTime(bf, t);
      body.frequency.exponentialRampToValueAtTime(58, t + 0.022);
      bg.gain.setValueAtTime(0.18 * v, t);
      bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.024);
      body.connect(bg); bg.connect(ctx.destination);
      body.start(t); body.stop(t + 0.028);
    }

    function stopAmbient() {
      clearInterval(ambTimer);
      ambTimer = 0;
      if (ambAudio) {
        try { ambAudio.pause(); ambAudio.currentTime = 0; } catch (e) {}
      }
      if (!ambNodes || !ac) { ambNodes = null; return; }
      var old = ambNodes;
      ambNodes = null;
      var t = ac.currentTime;
      try {
        old.master.gain.cancelScheduledValues(t);
        old.master.gain.setValueAtTime(old.master.gain.value, t);
        old.master.gain.linearRampToValueAtTime(0.0001, t + 0.18);
      } catch (e) {}
      setTimeout(function () {
        try { old.src.stop(); } catch (e) {}
        try { if (old.lfo) old.lfo.stop(); } catch (e) {}
        try { old.master.disconnect(); } catch (e) {}
      }, 220);
    }

    function startAmbient() {
      stopAmbient();
      var fileSrc = AMB_FILES[ambKind];
      if (fileSrc) {
        if (!ambAudio) {
          ambAudio = new Audio();
          ambAudio.loop = true;
        }
        if (ambAudio.getAttribute("data-src") !== fileSrc) {
          ambAudio.setAttribute("data-src", fileSrc);
          ambAudio.src = fileSrc;
        }
        ambAudio.volume = Math.max(0, Math.min(1, ambVol));
        try {
          var pr = ambAudio.play();
          if (pr && typeof pr.catch === "function") pr.catch(function () {});
        } catch (e) {}
        return;
      }
      var ctx = getAudioCtx();
      if (!ctx) return;
      var t = ctx.currentTime;
      var src = ctx.createBufferSource();
      src.buffer = getPinkNoise(ctx);
      src.loop = true;

      var f1 = ctx.createBiquadFilter();
      var master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, t);
      master.gain.linearRampToValueAtTime(0.55 * ambVol, t + 0.35);

      var lfo = null;
      if (ambKind === "rain") {
        f1.type = "bandpass";
        f1.frequency.value = 1100;
        f1.Q.value = 0.55;
        src.connect(f1); f1.connect(master);
        ambTimer = setInterval(function () {
          if (!ambOn || !ac || ac.state !== "running") return;
          if (Math.random() > 0.55) return;
          var dt = ac.currentTime;
          var o = ac.createOscillator(), g = ac.createGain();
          o.type = "sine";
          o.frequency.setValueAtTime(900 + Math.random() * 1100, dt);
          g.gain.setValueAtTime(0.0001, dt);
          g.gain.linearRampToValueAtTime(0.025 * ambVol, dt + 0.005);
          g.gain.exponentialRampToValueAtTime(0.0001, dt + 0.06);
          o.connect(g); g.connect(master);
          o.start(dt); o.stop(dt + 0.065);
        }, 240);
      } else if (ambKind === "fire") {
        f1.type = "lowpass";
        f1.frequency.value = 260;
        src.connect(f1); f1.connect(master);
        ambTimer = setInterval(function () {
          if (!ambOn || !ac || ac.state !== "running") return;
          if (Math.random() > 0.45) return;
          var dt = ac.currentTime;
          var ps = ac.createBufferSource();
          ps.buffer = getPinkNoise(ac);
          var pf = ac.createBiquadFilter();
          pf.type = "highpass";
          pf.frequency.value = 2400 + Math.random() * 1800;
          var pg = ac.createGain();
          pg.gain.setValueAtTime(0.001, dt);
          pg.gain.linearRampToValueAtTime(0.18 * ambVol, dt + 0.003);
          pg.gain.exponentialRampToValueAtTime(0.0001, dt + 0.025);
          ps.connect(pf); pf.connect(pg); pg.connect(master);
          ps.start(dt, Math.random() * 2, 0.03);
        }, 180);
      } else if (ambKind === "wind") {
        f1.type = "bandpass";
        f1.frequency.value = 420;
        f1.Q.value = 1.4;
        lfo = ctx.createOscillator();
        var lfoGain = ctx.createGain();
        lfo.frequency.value = 0.14;
        lfoGain.gain.value = 210;
        lfo.connect(lfoGain); lfoGain.connect(f1.frequency);
        lfo.start(t);
        src.connect(f1); f1.connect(master);
      } else {
        f1.type = "lowpass";
        f1.frequency.value = 540;
        src.connect(f1); f1.connect(master);
      }

      master.connect(ctx.destination);
      src.start(t);
      ambNodes = { src: src, master: master, lfo: lfo };
    }

    function syncSoundButtons() {
      if (btnType) {
        btnType.classList.toggle("on", typeOn);
        btnType.title = "打字音效：" + (typeOn ? TYPE_STYLES[typeStyle] : "已关闭") + "（左键开关 / 右键选音色）";
      }
      if (btnAmb) {
        btnAmb.classList.toggle("on", ambOn);
        btnAmb.title = "写作氛围音：" + (ambOn ? AMB_KINDS[ambKind] : "已关闭") + "（左键开关 / 右键选声音与音量）";
      }
    }

    if (btnType) {
      btnType.addEventListener("click", function () {
        typeOn = !typeOn;
        try { localStorage.setItem(LS_TYPE_ON, typeOn ? "1" : "0"); } catch (e) {}
        syncSoundButtons();
        if (typeOn) playKeystroke(false);
        if (typeof flashStatus === "function") flashStatus(typeOn ? ("已开启打字音效 · " + TYPE_STYLES[typeStyle]) : "已关闭打字音效", "ok");
      });
      btnType.addEventListener("contextmenu", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof openMenu !== "function") return;
        var items = Object.keys(TYPE_STYLES).map(function (k) {
          return {
            label: (typeStyle === k ? "✓ " : "　 ") + TYPE_STYLES[k],
            act: function () {
              typeStyle = k;
              typeOn = true;
              try { localStorage.setItem(LS_TYPE_STYLE, k); localStorage.setItem(LS_TYPE_ON, "1"); } catch (err) {}
              syncSoundButtons();
              playKeystroke(false);
            }
          };
        });
        items.push({ sep: true });
        items.push({
          type: "slider", label: "音效音量", min: 0.1, max: 1, step: 0.05, value: typeVol,
          format: function (v) { return Math.round(v * 100) + "%"; },
          onInput: function (v) { typeVol = v; },
          onChange: function (v) {
            typeVol = v;
            try { localStorage.setItem(LS_TYPE_VOL, String(v)); } catch (err) {}
            playKeystroke(false);
          }
        });
        openMenu(items, { anchor: btnType, placement: "up" });
      });
    }

    if (btnAmb) {
      btnAmb.addEventListener("click", function () {
        ambOn = !ambOn;
        syncSoundButtons();
        if (ambOn) startAmbient(); else stopAmbient();
        if (typeof flashStatus === "function") flashStatus(ambOn ? ("已开启氛围音 · " + AMB_KINDS[ambKind]) : "已关闭氛围音", "ok");
      });
      btnAmb.addEventListener("contextmenu", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof openMenu !== "function") return;
        var items = Object.keys(AMB_KINDS).map(function (k) {
          return {
            label: (ambKind === k ? "✓ " : "　 ") + AMB_KINDS[k],
            act: function () {
              ambKind = k;
              ambOn = true;
              try { localStorage.setItem(LS_AMB_KIND, k); } catch (err) {}
              syncSoundButtons();
              startAmbient();
            }
          };
        });
        items.push({ sep: true });
        items.push({
          type: "slider", label: "氛围音量", min: 0.1, max: 1, step: 0.05, value: ambVol,
          format: function (v) { return Math.round(v * 100) + "%"; },
          onInput: function (v) {
            ambVol = v;
            if (ambAudio) ambAudio.volume = Math.max(0, Math.min(1, ambVol));
            if (ambNodes && ac) ambNodes.master.gain.setTargetAtTime(0.55 * ambVol, ac.currentTime, 0.04);
          },
          onChange: function (v) {
            ambVol = v;
            try { localStorage.setItem(LS_AMB_VOL, String(v)); } catch (err) {}
          }
        });
        openMenu(items, { anchor: btnAmb, placement: "up" });
      });
    }

    document.addEventListener("keydown", function (e) {
      if (!typeOn) return;
      var modeNow = document.body.dataset.mode;
      if (modeNow !== "daily" && modeNow !== "serial") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key || "";
      if (k === "Shift" || k === "Control" || k === "Alt" || k === "Meta" || k === "CapsLock" || k === "Escape") return;
      var ae = document.activeElement;
      if (!ae) return;
      if (!ae.closest("#view-daily, #view-serial")) return;
      if (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT" || ae.isContentEditable || ae.closest(".cm-editor")) {
        playKeystroke(k === "Enter");
      }
    }, true);

    syncSoundButtons();
  })();

  /* ---------------------------------------------------------- 统一轻量 Tooltip 组件 */
  (function initTooltip() {
    var tip = document.createElement("div");
    tip.className = "ws-tooltip";
    tip.id = "wsTooltip";
    tip.hidden = true;
    document.body.appendChild(tip);
    var curEl = null;
    var showTimer = 0;

    function formatTipHtml(raw) {
      var m = raw.match(/^(.*?)[（(]([^（）()]+)[）)]$/);
      if (m && m[1].trim()) {
        return "<span>" + esc(m[1].trim()) + '</span><span class="kbd">' + esc(m[2].trim()) + "</span>";
      }
      return "<span>" + esc(raw) + "</span>";
    }

    function placeTip(target) {
      var z = parseFloat(document.body.style.zoom) || 1;
      if (!(z > 0.1)) z = 1;
      var r = target.getBoundingClientRect();
      var vw = window.innerWidth / z, vh = window.innerHeight / z;
      var tw = tip.offsetWidth || 120, th = tip.offsetHeight || 28;
      var x = (r.left + r.width / 2) / z - tw / 2;
      x = Math.max(8, Math.min(x, vw - tw - 8));
      var y = r.top / z - th - 8;
      if (y < 8) y = r.bottom / z + 8;
      if (y + th > vh - 8) y = Math.max(8, vh - th - 8);
      tip.style.left = Math.round(x) + "px";
      tip.style.top = Math.round(y) + "px";
    }

    function hideTip() {
      clearTimeout(showTimer);
      curEl = null;
      tip.classList.remove("open");
      tip.hidden = true;
    }

    document.addEventListener("pointerover", function (e) {
      var t = e.target && e.target.closest ? e.target.closest("[title], [data-ws-tip]") : null;
      if (!t || t.closest("#wsTooltip")) { if (curEl) hideTip(); return; }
      if (t.hasAttribute("title")) {
        var raw = t.getAttribute("title") || "";
        if (raw.trim()) t.setAttribute("data-ws-tip", raw);
        t.removeAttribute("title");
      }
      var text = t.getAttribute("data-ws-tip") || "";
      if (!text) return;
      if (curEl === t) return;
      curEl = t;
      clearTimeout(showTimer);
      showTimer = setTimeout(function () {
        if (curEl !== t) return;
        tip.innerHTML = formatTipHtml(text);
        tip.hidden = false;
        placeTip(t);
        void tip.offsetWidth;
        tip.classList.add("open");
      }, 220);
    }, true);

    document.addEventListener("pointerout", function (e) {
      if (!curEl) return;
      var rel = e.relatedTarget;
      if (rel && curEl.contains(rel)) return;
      hideTip();
    }, true);
    document.addEventListener("pointerdown", hideTip, true);
    window.addEventListener("blur", hideTip);
  })();

  /* ---------------------------------------------------------- 快捷命令面板（Ctrl+K） */
  (function initCommandPalette() {
    var mask = $("#cmdPalMask");
    var inp = $("#cmdPalInput");
    var list = $("#cmdPalList");
    if (!mask || !inp || !list) return;
    var activeIdx = 0;
    var filtered = [];
    var closeTimer = 0;

    function collectCommands() {
      var cmds = [
        { label: "切换到「日常」写作", cat: "模式", kbd: "Ctrl+2", ico: "#i-pen", act: function () { setMode("daily"); } },
        { label: "切换到「连载」写作", cat: "模式", kbd: "Ctrl+3", ico: "#i-bolt", act: function () { setMode("serial"); } },
        { label: "切换到「阅读」书库", cat: "模式", kbd: "Ctrl+1", ico: "#i-book", act: function () { setMode("read"); } },
        { label: "打开「设定」- 角色卡", cat: "设定", ico: "#i-lore", act: function () { setMode("lore"); var b = $('.lore-subitem[data-lsub="characters"]'); if (b) b.click(); } },
        { label: "打开「设定」- 世界观", cat: "设定", ico: "#i-lore", act: function () { setMode("lore"); var b = $('.lore-subitem[data-lsub="entries"]'); if (b) b.click(); } },
        { label: "打开「设定」- 大纲与伏笔", cat: "设定", ico: "#i-outline-win", act: function () { setMode("lore"); var b = $('.lore-subitem[data-lsub="outlines"]'); if (b) b.click(); } },
        { label: "打开「设定」- 时间线", cat: "设定", ico: "#i-list", act: function () { setMode("lore"); var b = $('.lore-subitem[data-lsub="timeline"]'); if (b) b.click(); } },
        { label: "打开「设定」- 世界地图", cat: "设定", ico: "#i-lore", act: function () { setMode("lore"); var b = $('.lore-subitem[data-lsub="map"]'); if (b) b.click(); } },
        { label: "大纲速览小窗", cat: "写作", kbd: "Alt+O", ico: "#i-outline-win", act: function () { if (typeof window.toggleOutlineFloat === "function") window.toggleOutlineFloat(); } },
        { label: (document.body.classList.contains("typewriter-on") ? "关闭" : "开启") + "打字机模式", cat: "写作", ico: "#i-typewriter", act: function () { var b = $("#btnTypewriter") || $("#stTypewriter"); if (b) b.click(); } },
        { label: (document.body.classList.contains("focus") ? "退出" : "进入") + "专注模式", cat: "写作", kbd: "F9", ico: "#i-focus", act: function () { var b = $("#btnFocus") || $("#stFocus"); if (b) b.click(); } },
        { label: "资料速查", cat: "写作", ico: "#i-quickref", act: function () { var b = $("#btnQuickRef"); if (b) b.click(); } },
        { label: "灵感卡片", cat: "写作", ico: "#i-idea", act: function () { var b = $("#btnIdeas"); if (b) b.click(); } },
        { label: "一键排版", cat: "写作", kbd: "Ctrl+Shift+L", ico: "#i-format", act: function () { var b = $("#btnFormatDoc"); if (b) b.click(); } },
        { label: "错别字与标点检查", cat: "写作", ico: "#i-spell", act: function () { var b = $("#btnTypoCheck"); if (b) b.click(); } },
        { label: "查找与替换", cat: "写作", kbd: "Ctrl+F", ico: "#i-search", act: function () { var b = $("#btnFind"); if (b) b.click(); } },
        { label: "立即保存", cat: "文件", kbd: "Ctrl+S", ico: "#i-save", act: function () { var b = $(".js-save"); if (b) b.click(); } },
        { label: "全局搜索", cat: "导航", kbd: "Ctrl+K", ico: "#i-search", act: function () { var b = $("#btnGlobalSearch"); if (b) b.click(); } },
        { label: "打开软件设置", cat: "系统", ico: "#i-gear", act: function () { var b = $("#btnTheme"); if (b) b.click(); } },
        { label: "打开回收站", cat: "系统", ico: "#i-trash", act: function () { var b = $("#btnRecycle"); if (b) b.click(); } }
      ];
      $$("#themeGrid .theme-chip").forEach(function (chip) {
        var name = (chip.textContent || "").trim();
        if (!name) return;
        cmds.push({
          label: "切换主题：" + name,
          cat: "主题",
          ico: "#i-palette",
          act: function () { chip.click(); }
        });
      });
      return cmds;
    }

    function render(kw) {
      var all = collectCommands();
      var q = (kw || "").trim().toLowerCase();
      filtered = q
        ? all.filter(function (c) { return (c.label + " " + c.cat + " " + (c.kbd || "")).toLowerCase().indexOf(q) >= 0; })
        : all;
      activeIdx = 0;
      if (!filtered.length) {
        list.innerHTML = '<div class="cp-empty">没有匹配的命令</div>';
        return;
      }
      list.innerHTML = filtered.map(function (c, i) {
        return '<button type="button" class="cp-item' + (i === 0 ? " on" : "") + '" data-ci="' + i + '" role="option">' +
          '<svg class="ico cp-ico" viewBox="0 0 24 24" aria-hidden="true"><use href="' + esc(c.ico) + '"/></svg>' +
          '<span class="cp-lbl">' + esc(c.label) + '</span>' +
          '<span class="cp-cat">' + esc(c.cat) + '</span>' +
          (c.kbd ? '<span class="kbd">' + esc(c.kbd) + "</span>" : "") +
        "</button>";
      }).join("");
    }

    function highlight(idx) {
      if (!filtered.length) return;
      activeIdx = (idx + filtered.length) % filtered.length;
      $$("#cmdPalList .cp-item").forEach(function (el, i) {
        el.classList.toggle("on", i === activeIdx);
        if (i === activeIdx) el.scrollIntoView({ block: "nearest" });
      });
    }

    function runItem(idx) {
      var cmd = filtered[idx];
      closePalette();
      if (cmd && typeof cmd.act === "function") cmd.act();
    }

    function openPalette() {
      clearTimeout(closeTimer);
      mask.hidden = false;
      inp.value = "";
      render("");
      void mask.offsetWidth;
      mask.classList.add("open");
      inp.focus();
    }

    function closePalette() {
      clearTimeout(closeTimer);
      mask.classList.remove("open");
      closeTimer = setTimeout(function () {
        if (!mask.classList.contains("open")) mask.hidden = true;
      }, 170);
    }

    window.openCommandPalette = openPalette;
    window.closeCommandPalette = closePalette;
    window.toggleCommandPalette = function () {
      if (mask.hidden || !mask.classList.contains("open")) openPalette();
      else closePalette();
    };

    inp.addEventListener("input", function () { render(inp.value); });
    inp.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); highlight(activeIdx + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); highlight(activeIdx - 1); }
      else if (e.key === "Enter") { e.preventDefault(); runItem(activeIdx); }
      else if (e.key === "Escape") { e.preventDefault(); closePalette(); }
    });
    list.addEventListener("click", function (e) {
      var btn = e.target.closest(".cp-item");
      if (!btn) return;
      runItem(parseInt(btn.dataset.ci, 10) || 0);
    });
    mask.addEventListener("mousedown", function (e) {
      if (e.target === mask) closePalette();
    });
  })();

/* ===== src/app/02-reader.js ===== */
  /* ---------------------------------------------------------- 阅读器：章节 / 抽屉 / 底色
     版式照主流网文阅读器：单章一页 + 底部翻章 + 覆盖式目录抽屉 + 三档底色。 */
  var chapEls = $$("#readTree .chap");
  var chapters = chapEls.map(function (el) { return el.textContent.trim(); });
  var chapIdx = Math.max(0, chapters.indexOf("第七章 启程"));
  var currentBook = null;

  function renderChapterEnd() {
    var box = $("#chapEnd");
    if (!box) return;
    var hasNext = chapIdx < chapters.length - 1;
    var sub = $("#chapEndSub");
    if (sub) {
      sub.textContent = hasNext
        ? ("下一章：" + (chapters[chapIdx + 1] || ""))
        : "已经读到最后一章啦";
    }
    var nextBtn = $("#ceNext");
    if (nextBtn) {
      nextBtn.hidden = !hasNext;
      nextBtn.disabled = !hasNext;
    }
    box.hidden = false;
  }

  function updateReadProgressUI() {
    var body = $("#readerBody");
    var chapRatio = 0;
    if (document.body.classList.contains("read-paged")) {
      chapRatio = readPages > 1 ? (pageIdx / (readPages - 1)) : 1;
    } else if (body) {
      var maxScroll = body.scrollHeight - body.clientHeight;
      chapRatio = maxScroll > 4 ? Math.max(0, Math.min(1, body.scrollTop / maxScroll)) : 1;
    }
    var totalChaps = Math.max(1, chapters.length);
    var bookRatio = Math.max(0, Math.min(1, (chapIdx + chapRatio) / totalChaps));
    var pct = Math.round(bookRatio * 100);

    var progEl = $("#readProgress");
    if (progEl) progEl.style.width = (bookRatio * 100).toFixed(1) + "%";

    var ringFill = $("#readProgRingFill");
    if (ringFill) {
      var circ = 56.5487; /* 2 * PI * 9 */
      ringFill.style.strokeDasharray = String(circ);
      ringFill.style.strokeDashoffset = (circ * (1 - bookRatio)).toFixed(2);
    }
    var pctEl = $("#readProgPct");
    if (pctEl) pctEl.textContent = pct + "%";

    var etaEl = $("#readProgEta");
    if (etaEl) {
      var rtext = $("#rtext");
      var totalChars = (rtext && rtext.textContent) ? rtext.textContent.replace(/\s+/g, "").length : 0;
      var remChars = Math.max(0, Math.round(totalChars * (1 - chapRatio)));
      if (totalChars <= 0) {
        etaEl.textContent = "";
      } else if (remChars < 60 || chapRatio >= 0.98) {
        etaEl.textContent = "本章将完";
      } else {
        var mins = Math.max(1, Math.ceil(remChars / 450));
        etaEl.textContent = "余约 " + mins + " 分钟";
      }
    }

    chapEls.forEach(function (el, i) {
      var isCur = i === chapIdx;
      el.classList.toggle("cur", isCur);
      if (isCur) {
        el.style.setProperty("--chap-prog", (chapRatio * 100).toFixed(1) + "%");
      } else {
        el.style.removeProperty("--chap-prog");
      }
    });
  }
  window.__wsUpdateReadProgress = updateReadProgressUI;

  function renderChapter() {
    var name = chapters[chapIdx] || "";
    var total = (currentBook && currentBook.ch) || chapters.length;
    $("#rtitle").textContent = name;
    $("#rbMeta").textContent = name + " · " + total + " 章";
    $("#chapPos").textContent = (chapIdx + 1) + " / " + total;
    $("#readProgress").style.width =
      (((chapIdx + 1) / Math.max(1, chapters.length)) * 100).toFixed(1) + "%";
    chapEls.forEach(function (el, i) { el.classList.toggle("cur", i === chapIdx); });
    $("#readerBody").scrollTop = 0;
    if (drawerOpen) {
      var curChapEl = drawer && drawer.querySelector(".chap.cur");
      if (curChapEl) curChapEl.scrollIntoView({ block: "nearest", behavior: (window.ANIM && ANIM.reduced && ANIM.reduced()) ? "auto" : "smooth" });
    }
    if (pageDir !== 1) {
      /* 普通切章：从第一页开始。
         pageDir === 1 表示「从章首往前翻」，要停在上一章最后一页，不能清掉。 */
      pageDir = 0;
      pageReset = true;
    }
    $("#wintitle").textContent = "阅读 · " + $("#rbName").textContent + " · " + name;
    renderChapterEnd();
    renderBookmarks();
    if (typeof window.__wsNoteReadHistory === "function") window.__wsNoteReadHistory();
    requestAnimationFrame(updateReadProgressUI);

    /* 真实书：拉这一章的正文，并保存阅读进度 */
    if (currentBook && currentBook.real && window.WSAPI && window.WSAPI.available) {
      var want = chapIdx;
      var wantPath = currentBook.path || "";
      if (currentBook.isEpub) {
        window.WSAPI.epub(currentBook.path, want).then(function (r) {
          if (!r || !r.ok || want !== chapIdx) return;
          if (!currentBook || (currentBook.path || "") !== wantPath) return;   /* 已经换了别的书：丢弃过期响应 */
          paintEpubChapter(r);
          $("#rbMeta").textContent = name + " · " + r.chapter_chars.toLocaleString("zh-CN") +
            " 字 · 全书 " + r.chars.toLocaleString("zh-CN") + " 字";
          requestAnimationFrame(updateReadProgressUI);
        }).catch(wsCatch("app"));
      } else {
        window.WSAPI.book(currentBook.path, want).then(function (r) {
          if (!r || !r.ok || want !== chapIdx) return;
          if (!currentBook || (currentBook.path || "") !== wantPath) return;   /* 已经换了别的书：丢弃过期响应 */
          paintText(r.text);
          $("#rbMeta").textContent = name + " · " + r.chars.toLocaleString("zh-CN") + " 字";
          requestAnimationFrame(updateReadProgressUI);
        }).catch(wsCatch("app"));
      }
      if (currentBook.progress) {
        currentBook.progress.chap = chapIdx;
        /* 打开书时保留待恢复位置；手动翻章才从章首开始 */
        if (pendingPageRatio < 0) currentBook.progress.ratio = 0;
      }
      if (pendingPageRatio < 0) saveProgress();
    }
  }

  /* ---------- 书签：当前章切换，目录抽屉里列出 ---------- */
  var bookmarks = new Set();

  function renderBookmarks() {
    var box = $("#bmList");
    if (!box) return;
    var list = [];
    bookmarks.forEach(function (i) { list.push(i); });
    list.sort(function (a, b) { return a - b; });
    box.innerHTML = list.map(function (i) {
      return '<button class="bm-item" data-i="' + i + '">' + (chapters[i] || "") + "</button>";
    }).join("");
    $("#bmBlock").hidden = list.length === 0;
    $("#btnBookmark").classList.toggle("on", bookmarks.has(chapIdx));
    $$("#bmList .bm-item").forEach(function (b) {
      b.addEventListener("click", function () {
        chapIdx = Number(b.dataset.i);
        renderChapter();
        closeDrawer();
      });
    });
  }

  $("#btnBookmark").addEventListener("click", function () {
    var on = bookmarks.has(chapIdx);
    if (on) bookmarks.delete(chapIdx); else bookmarks.add(chapIdx);
    renderBookmarks();
    saveProgress();
    flashStatus(on ? "已移除书签" : "已加书签", "ok");
  });

  var drawer = $("#readerDrawer");
  var mask = $("#drawerMask");
  var drawerOpen = false;

  function openDrawer() {
    if (drawerOpen) return;
    drawerOpen = true;
    drawer.hidden = false;
    mask.hidden = false;
    requestAnimationFrame(function () {
      drawer.classList.add("open");
      mask.classList.add("show");
      var cur = drawer.querySelector(".chap.cur");
      if (cur) cur.scrollIntoView({ block: "center" });
    });
  }

  function closeDrawer() {
    if (!drawerOpen) return;
    drawerOpen = false;
    drawer.classList.remove("open");
    mask.classList.remove("show");
    setTimeout(function () {
      if (!drawerOpen) { drawer.hidden = true; mask.hidden = true; }
    }, 300);
  }

  $("#btnToggleSide").addEventListener("click", function () {
    if (drawerOpen) closeDrawer(); else openDrawer();
  });
  $("#drawerClose").addEventListener("click", closeDrawer);
  mask.addEventListener("click", closeDrawer);

  chapEls.forEach(function (el, i) {
    el.addEventListener("click", function () {
      chapIdx = i;
      renderChapter();
      closeDrawer();
    });
  });

  $("#btnPrev").addEventListener("click", function () {
    if (chapIdx > 0) { chapIdx--; renderChapter(); }
  });
  $("#btnNext").addEventListener("click", function () {
    if (chapIdx < chapters.length - 1) { chapIdx++; renderChapter(); }
  });

  if ($("#ceNext")) $("#ceNext").addEventListener("click", function () {
    if (chapIdx < chapters.length - 1) { chapIdx++; renderChapter(); }
  });
  if ($("#ceToc")) $("#ceToc").addEventListener("click", function () {
    if (typeof openDrawer === "function") openDrawer();
  });
  if ($("#readProgressLine")) $("#readProgressLine").addEventListener("click", function (e) {
    if (!chapters.length) return;
    var r = this.getBoundingClientRect();
    var frac = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    var target = Math.min(chapters.length - 1, Math.floor(frac * chapters.length));
    if (target !== chapIdx) { chapIdx = target; renderChapter(); }
  });

  /* 阅读底色：纸 / 米黄 / 夜间 */
  $$(".tbtn").forEach(function (b) {
    b.addEventListener("click", function () {
      $$(".tbtn").forEach(function (x) { x.classList.toggle("on", x === b); });
      $("#readerView").dataset.bg = b.dataset.bg;
    });
  });

  /* ← / → 翻屏（翻页模式）或翻章（滚动模式），Esc 关抽屉。
     必须限定在阅读模式：阅读器 DOM 即使被切走仍留在页面里，
     只看 #readerView.hidden 会把连载/日常里的方向键也吃掉。 */
  document.addEventListener("keydown", function (e) {
    if (document.body.dataset.mode !== "read") return;
    if ($("#readerView").hidden) return;
    if (e.key === "Escape") { closeDrawer(); return; }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      goPage(-1);
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      goPage(1);
    }
  });

  /* ---------- 阅读方式：上下滚动 / 左右翻页 + 纯净全屏 ---------- */
  var readPaged = false;

  /* ---------- 翻页：CSS 原生分栏排版，一屏一列，翻页只做位移 ---------- */
  var readPages = 1;
  var pageIdx = 0;
  var pageDir = 0;
  var pageReset = false;          /* 切章 / 翻到下一章时置位：分页后回到第一页 */
  var pageStep = 0;
  var pendingPageRatio = -1;      /* 打开书时要恢复的章内位置（0~1），-1 表示不恢复 */
  var posSaveTimer = 0;

  /* 当前位置换算成 0~1 的比例并防抖写盘：
     翻页模式看页序号，滚动模式看 scrollTop 比例。 */
  function rememberReadPos() {
    if (!currentBook || !currentBook.real) return;
    pendingPageRatio = -1;          /* 用户主动改变位置，不再用打开时的旧值覆盖 */
    var ratio = 0;
    if (document.body.classList.contains("read-paged")) {
      ratio = readPages > 1 ? pageIdx / (readPages - 1) : 0;
    } else {
      var body = $("#readerBody");
      if (body) {
        var max = Math.max(1, body.scrollHeight - body.clientHeight);
        ratio = body.scrollTop / max;
      }
    }
    currentBook.progress = currentBook.progress || { chap: chapIdx, ratio: 0 };
    currentBook.progress.ratio = Math.max(0, Math.min(1, ratio));
    clearTimeout(posSaveTimer);
    posSaveTimer = setTimeout(saveProgress, 500);
  }

  /* 按比例恢复位置：只在翻页模式消费 pending。
     滚动模式不抢先消费，否则之后切到翻页就再也恢复不到那一页。 */
  function restoreReadPos() {
    if (pendingPageRatio < 0) return;
    if (!document.body.classList.contains("read-paged")) return;
    var ratio = pendingPageRatio;
    pendingPageRatio = -1;
    pageIdx = Math.round(ratio * Math.max(0, readPages - 1));
    pageIdx = Math.max(0, Math.min(pageIdx, readPages - 1));
    var text = $("#rtext");
    if (text) text.style.transform = "translateX(" + (-pageIdx * pageStep) + "px)";
    if (currentBook && currentBook.progress) currentBook.progress.ratio = ratio;
  }

  function paginate(retry) {
    var body = $("#readerBody");
    var text = $("#rtext");
    if (!body || !text) return;
    if (typeof fitEpubImages === "function") fitEpubImages();

    if (!document.body.classList.contains("read-paged")) {
      text.style.cssText = "";
      if (text.dataset.src) {
        text.innerHTML = text.dataset.src;
        delete text.dataset.src;
      }
      readPages = 1;
      return;
    }

    var W = body.clientWidth;
    var H = body.clientHeight;
    if (W < 240 || H < 240) {
      /* 尺寸还没量到时先清掉上一次的位移，否则正文被推到视口外，看起来就是一片空白 */
      text.style.transform = "";
      var n = retry || 0;
      if (n < 8) setTimeout(function () { paginate(n + 1); }, 120);
      return;
    }

    var targetW = Math.round(readLineWidthChars * readFontSize + 52);
    var colW = Math.max(360, Math.min(targetW, W - 72));
    var gap = Math.max(48, W - colW);
    var side = Math.max(16, Math.round((W - colW) / 2));
    /* 翻页模式下底部还有翻章条：分栏高度要把它让出来，否则最后一行被压住 */
    var nav = document.querySelector(".chapnav");
    var navH = nav ? nav.offsetHeight : 0;

    text.style.height = Math.max(240, H - 24 - navH) + "px";
    text.style.columnWidth = colW + "px";
    text.style.columnGap = gap + "px";
    text.style.columnFill = "auto";
    text.style.width = colW + "px";
    text.style.maxWidth = "none";
    text.style.marginLeft = side + "px";
    text.style.marginTop = "0";
    text.style.marginRight = "0";
    text.style.padding = "24px 0";

    pageStep = colW + gap;
    var prevPages = readPages;
    var prevIdx = pageIdx;
    readPages = Math.max(1, Math.ceil((text.scrollWidth + 1) / pageStep));
    if (pageDir === 1) {
      pageIdx = readPages - 1;                 /* 上一章：停在末尾 */
    } else if (pageReset) {
      pageIdx = 0;                             /* 切章 / 下一章：从头开始 */
    } else if (prevPages > 1) {
      /* 窗口重排 / 重复分页：按比例保持当前页，别把读者踢回第一页 */
      pageIdx = Math.round((prevIdx / (prevPages - 1)) * (readPages - 1));
    } else {
      pageIdx = 0;
    }
    pageIdx = Math.max(0, Math.min(pageIdx, readPages - 1));
    pageDir = 0;
    pageReset = false;
    text.style.transform = "translateX(" + (-pageIdx * pageStep) + "px)";
    restoreReadPos();
    updateReadProgressUI();
  }

  function goPage(delta) {
    if (!document.body.classList.contains("read-paged")) {
      if (delta > 0) $("#btnNext").click();
      else $("#btnPrev").click();
      return;
    }
    var next = pageIdx + delta;
    if (next < 0) { pageDir = 1; $("#btnPrev").click(); return; }
    if (next >= readPages) { pageDir = 0; pageReset = true; $("#btnNext").click(); return; }
    pageIdx = next;
    $("#rtext").style.transform = "translateX(" + (-pageIdx * pageStep) + "px)";
    rememberReadPos();
    updateReadProgressUI();
  }

  function setReadPaged(v, silent) {
    var wasPaged = document.body.classList.contains("read-paged");
    readPaged = !!v;
    document.body.classList.toggle("read-paged", readPaged);
    /* 从滚动切到翻页、且没有待恢复位置时，用当前进度比例恢复 */
    if (readPaged && !wasPaged && currentBook && currentBook.progress &&
        typeof currentBook.progress.ratio === "number" && pendingPageRatio < 0) {
      pendingPageRatio = currentBook.progress.ratio;
    }
    var b = $("#btnReadMode");
    if (b) {
      b.textContent = readPaged ? "翻页" : "滚动";
      b.title = readPaged ? "左右翻页中，用 ← → 翻屏，读完自动接下一章"
                          : "上下滚动中，点一下就能换成左右翻页";
    }
    /* 切换排版前先清位移，避免旧页偏移把正文留在视口外 */
    var text = $("#rtext");
    if (text) text.style.transform = "";
    requestAnimationFrame(function () { paginate(); });
    if (!silent) scheduleSaveSettings();
  }

  window.addEventListener("resize", function () {
    requestAnimationFrame(function () { paginate(); });
  });

  /* 滚动模式：停下来 500ms 后记一次位置（rememberReadPos 内部防抖） */
  var readerBodyEl = $("#readerBody");
  if (readerBodyEl) {
    readerBodyEl.addEventListener("scroll", function () {
      if (document.body.classList.contains("read-paged")) return;
      rememberReadPos();
      updateReadProgressUI();
    });
    /* 滚动模式跨章连续阅读：到底部后再向下滚一次，自动衔接下一章 */
    readerBodyEl.addEventListener("wheel", function (e) {
      if (document.body.classList.contains("read-paged")) return;
      if (e.deltaY <= 0 || Date.now() < readWheelLock) return;
      var atBottom = readerBodyEl.scrollTop + readerBodyEl.clientHeight >= readerBodyEl.scrollHeight - 8;
      if (!atBottom) { readBottomAt = 0; return; }
      var nextBtn = $("#btnNext");
      if (!nextBtn || nextBtn.disabled) return;
      var now = Date.now();
      if (!readBottomAt || now - readBottomAt > 2500) {
        readBottomAt = now;
        flashStatus("到章末啦，再往下滚就进入下一章", "ok");
        return;
      }
      if (now - readBottomAt >= 180) {
        readBottomAt = 0;
        readWheelLock = now + 700;
        nextBtn.click();
      }
    }, { passive: true });
  }

  function setPureRead(on) {
    var active = !!on;
    document.body.classList.toggle("pure-read", active);
    var exit = $("#pureExit");
    if (exit) exit.hidden = !active;
    if (active) closeDrawer();
    /* 进出纯净模式会改变可用空间，重新分页 */
    requestAnimationFrame(function () { paginate(); });
  }

  if ($("#btnReadMode")) {
    $("#btnReadMode").addEventListener("click", function () { setReadPaged(!readPaged); });
  }
  if ($("#btnPure")) {
    $("#btnPure").addEventListener("click", function () { setPureRead(true); });
  }
  if ($("#pureExit")) {
    $("#pureExit").addEventListener("click", function () { setPureRead(false); });
  }
  $$("#serialList .citem").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#serialList .citem").forEach(function (x) { x.classList.remove("cur"); });
      b.classList.add("cur");
      $("#wintitle").textContent = "连载 · " + b.querySelector(".ct").textContent;
    });
  });

/* ===== src/app/03-keys.js ===== */
  /* ---------------------------------------------------------- 快捷键 */
  /* 全局 Esc：先关查找栏，再关弹层与抽屉 */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    /* 叠层栈：只关最上层（z-index 最高；同层取 DOM 靠后的那个） */
    if (window.menuIsOpen && menuIsOpen()) return;   /* 菜单由 util.js 自己处理 */
    var cmdMask = $("#cmdPalMask");
    if (cmdMask && !cmdMask.hidden) {
      if (typeof window.closeCommandPalette === "function") window.closeCommandPalette();
      e.preventDefault();
      return;
    }
    var lbEl = $("#imgLightbox");
    if (lbEl && !lbEl.hidden) {
      if (typeof closeImageLightbox === "function") closeImageLightbox();
      e.preventDefault();
      return;
    }
    var handled = false;
    var layers = $$(".modal:not([hidden]), .sidedrawer:not([hidden]), #readerDrawer:not([hidden]), #readTypoPop:not([hidden])");
    if (layers.length) {
      var top = layers[0], topZ = -1;
      layers.forEach(function (el) {
        var z = parseInt(getComputedStyle(el).zIndex, 10);
        if (!isFinite(z)) z = 0;
        if (z >= topZ) { topZ = z; top = el; }
      });
      if (top.id === "onboardModal") {
        if (typeof finishOnboarding === "function") finishOnboarding("", "");
      } else if (top.id === "guideModal") {
        if (typeof closeGuide === "function") closeGuide(); else top.hidden = true;
      } else if (top.id === "confirmPrompt") {
        var cfCancel = $("#cfCancel"); if (cfCancel) cfCancel.click(); else top.hidden = true;
      } else if (top.id === "textPrompt") {
        var tpCancel = $("#tpCancel"); if (tpCancel) tpCancel.click(); else top.hidden = true;
      } else if (top.id === "lgRelModal") {
        if (window.WSLore && typeof window.WSLore.closeRelDialog === "function") window.WSLore.closeRelDialog(); else top.hidden = true;
      } else if (top.id === "pubLinkModal") {
        if (typeof closePubLinkModal === "function") closePubLinkModal(); else top.hidden = true;
      } else if (top.id === "defaultDirModal") {
        if (typeof dismissDefaultDir === "function") dismissDefaultDir(); else top.hidden = true;
      } else if (top.id === "readerDrawer") {
        if (typeof closeDrawer === "function") closeDrawer(); else top.hidden = true;
      } else if (top.classList.contains("sidedrawer")) {
        closeSideDrawer();
      } else {
        top.hidden = true;
      }
      e.preventDefault();
      return;
    }
    if (findbar && !findbar.hidden) {
      closeFind();
      handled = true;
    }
    if (settingsOpen) {
      closeSettings();
      handled = true;
    }
    if (trashPageOpen) {
      closeTrashPage();
      handled = true;
    }
    if (document.body.classList.contains("pure-read")) {
      setPureRead(false);
      handled = true;
    }
    /* 辅助区放在其他浮层之后：设置页 / 回收站开着时 Esc 先关它们，再按一次才收辅助区 */
    if (!handled && typeof assistIsOpen === "function" && assistIsOpen()) {
      assistClose();
      handled = true;
    }
    if (handled) e.preventDefault();
  });

  document.addEventListener("keydown", function (e) {
    var k = (e.key || "").toLowerCase();

    if (e.ctrlKey && !e.shiftKey && !e.altKey && k === "p") {
      e.preventDefault();
      if (typeof window.toggleCommandPalette === "function") window.toggleCommandPalette();
      return;
    }
    if (e.ctrlKey && !e.shiftKey && k === "b") {
      e.preventDefault(); toggleRail(); return;
    }
    /* Ctrl+Shift+M：关/开全部动效（和 Qt 版同一个调试开关） */
    if (e.ctrlKey && e.shiftKey && k === "m") {
      e.preventDefault();
      var off = !document.body.classList.contains("no-anim");
      ANIM.setReduce(off);
      return;
    }
    if (e.ctrlKey && ["1", "2", "3"].indexOf(e.key) >= 0) {
      e.preventDefault();
      setMode(["read", "daily", "serial"][Number(e.key) - 1]);
    }
  });

  /* ---------------------------------------------------------- 状态栏日期与时钟 */
  function clock() {
    var d = new Date();
    $("#stRight").textContent =
      ("0" + (d.getMonth() + 1)).slice(-2) + "/" + ("0" + d.getDate()).slice(-2) + " " +
      ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  clock();
  setInterval(clock, 30000);

  /* 鼠标点击后主动 blur：桌面应用不需要点击残留焦点环；键盘 Tab 仍保留焦点 */
  document.addEventListener("click", function (e) {
    if (e.detail > 0 && e.target && e.target.closest) {
      var b = e.target.closest("button");
      if (b) b.blur();
    }
  });

/* ===== src/app/04a-library.js ===== */
  /* ================================================================
     书库（阅读模式的第一屏）
     结构对齐 MangaNest：库头 + 网格卡片（3:4 封面）+ 列表视图切换。
     原型阶段用内存数据；接后端后换成 GET /api/library。
     ================================================================ */
  var books = [];
  var nextId = 5;
  var grid = $("#thumbgrid");

  /* 没有上传封面时的「程序化封面」：12 套底色（亮 / 深 / 点缀色）+ 6 种纹样，按书名哈希分配 */
  var COVERS = [
    ["#2f4278", "#141a30", "#8ea6ff"],
    ["#46356e", "#1c1634", "#c4a6ff"],
    ["#275046", "#0f251f", "#79e0bc"],
    ["#5a3f28", "#261a10", "#f0b376"],
    ["#1f4152", "#0e1f29", "#74c7ef"],
    ["#5a2f42", "#26131d", "#ff9cc0"],
    ["#33443f", "#161e1c", "#9fe0c6"],
    ["#552f2f", "#241212", "#ff9b9b"],
    ["#24504e", "#0f2322", "#7fe1d8"],
    ["#413272", "#18122f", "#b9a3ff"],
    ["#5e4726", "#2a1f10", "#ffcf8a"],
    ["#2f4550", "#151f24", "#a9d6e5"]
  ];
  var COVER_ARTS = 6;

  function coverFor(key) {
    var h = 0, i;
    key = String(key || "");
    for (i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 997;
    var pal = COVERS[h % COVERS.length];
    return [pal[0], pal[1], pal[2], Math.floor(h / COVERS.length) % COVER_ARTS];
  }

  /* 默认封面的大号水印字：书名第一个字（跳过空白与开头的标点） */
  function coverMark(title) {
    var t = String(title || "").replace(/^[\s\-_·。，、：:;；!！?？'"“”‘’《》〈〉()（）\[\]【】]+/, "");
    return (t.charAt(0) || "书").toUpperCase();
  }

  /* 后端书 → 卡片数据结构（保留演示字段，缺省由演示值兜底） */
  function mapBook(b) {
    var chap = (b.progress && b.progress.chap) || 0;
    var pct = b.chapters ? Math.round((chap / b.chapters) * 100) : 0;
    var c = coverFor(b.path || b.title);
    var isEpub = b.format === "epub" || /\.epub$/i.test(b.path || "");
    var cover = "";
    if (b.cover) {
      /* 自定义封面：带上封面文件名做版本号，换图后立刻生效 */
      cover = "/api/cover?id=" + encodeURIComponent(b.id) + "&v=" + encodeURIComponent(b.cover);
    } else if (isEpub && b.epub_cover) {
      cover = "/api/epub/asset?path=" + encodeURIComponent(b.path) +
        "&href=" + encodeURIComponent(b.epub_cover);
    }
    var kind = isEpub ? ("EPUB" + (b.author ? " · " + b.author : "")) : "本地 TXT";
    return {
      id: b.id, path: b.path, title: b.title,
      sub: b.exists ? kind : "文件已丢失",
      isEpub: isEpub,
      author: b.author || "",
      ch: b.chapters, words: fmtWords(b.chars), pct: pct,
      chars: Number(b.chars) || 0,
      mtime: Number(b.mtime) || 0,
      favorite: !!b.favorite,
      tags: Array.isArray(b.tags) ? b.tags.slice() : [],
      note: b.note || "",
      c1: c[0], c2: c[1], c3: c[2], art: c[3], real: true,
      cover: cover,
      progress: b.progress || { chap: 0 },
      bookmarks: b.bookmarks || []
    };
  }

  function loadLibrary() {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.library().then(function (r) {
      if (!r || !r.ok) return;
      books = (r.books || []).map(mapBook);
      renderLibrary($("#libSearch").value);
      if (!books.length && grid) {
        grid.innerHTML = window.emptyHTML({ icon: "book", title: "书架还空着呢", desc: "支持导入 TXT、Markdown 与 EPUB 电子书，放几本进来吧", btnText: "＋ 导入书籍", btnTarget: "#btnImport" });
        $("#libCount").textContent = "0 本";
      }
    }).catch(wsCatch("app"));
  }

  /* 把一章正文画进阅读器（只换段落，标题复用） */
  function paintText(text) {
    var box = $("#rtext");
    var title = $("#rtitle");
    if (!box || !title) return;
    box.innerHTML = "";
    box.appendChild(title);
    var curTitle = String(chapters[chapIdx] || "").replace(/\s+/g, "");
    var firstLine = true;
    (text || "").split(/\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) return;
      if (firstLine) {
        firstLine = false;
        if (curTitle && t.replace(/\s+/g, "") === curTitle) return;   /* 章名在标题已显示，正文不再重复 */
      }
      var p = document.createElement("p");
      p.textContent = t;
      box.appendChild(p);
    });
    delete box.dataset.src;
    requestAnimationFrame(function () {
      paginate();
      /* 全库结果点开的书：分页完成后再跳到第一处命中 */
      if (pendingFindJump && findMarks.length) {
        pendingFindJump = false;
        readJump(1);
      }
    });
    /* 切章后正文是新建的 DOM，旧的 <mark> 已脱离文档树：
       查找栏还开着就按当前关键词重新算一遍，否则「下一处」会指向幽灵节点 */
    if (fbOpen && isReadMode() && findQuery) refreshFind();
  }

  /* ---------- EPUB：把净化后的章节 HTML 画进阅读器 ---------- */
  var epubRepagTimer = 0;

  function epubRepaginate() {
    if (epubRepagTimer) clearTimeout(epubRepagTimer);
    epubRepagTimer = setTimeout(function () {
      epubRepagTimer = 0;
      if (document.body.classList.contains("read-paged")) paginate();
    }, 80);
  }

  /* 插图尺寸适配：高度跟随阅读区域（扣掉翻章条和留白），窄屏同时受宽度约束，
     保证整张图能完整显示在窗口里，不被分栏或视口裁掉。 */
  function fitEpubImages() {
    var body = $("#readerBody");
    if (!body) return;
    var h = body.clientHeight;
    if (!h) return;
    var nav = document.querySelector(".chapnav");
    var navH = nav ? nav.offsetHeight : 0;
    var paged = document.body.classList.contains("read-paged");
    var reserve = paged ? 96 : 112;
    var maxH = Math.max(120, h - navH - reserve);
    document.documentElement.style.setProperty("--epub-img-max-h", Math.round(maxH) + "px");
  }

  /* ---------- 插图全屏查看（灯箱：原位 FLIP 放大 + 缩放拖拽） ---------- */
  var imgLb = $("#imgLightbox");
  var imgLbImg = $("#imgLbImg");
  var imgLbTimer = 0;
  var imgLbSourceEl = null;
  var lbScale = 1, lbTx = 0, lbTy = 0;
  var lbDrag = null, lbJustDragged = false;

  function lbReducedMotion() {
    return document.body.classList.contains("no-anim") ||
      (window.ANIM && ANIM.reduced && ANIM.reduced());
  }

  function applyLbTransform(animate) {
    if (!imgLbImg) return;
    imgLbImg.classList.toggle("zoomed", lbScale > 1.02);
    imgLbImg.style.transition = animate ? "transform 180ms cubic-bezier(.16, 1, .3, 1)" : "none";
    imgLbImg.style.transform = (lbScale === 1 && lbTx === 0 && lbTy === 0)
      ? ""
      : "translate(" + lbTx.toFixed(1) + "px, " + lbTy.toFixed(1) + "px) scale(" + lbScale.toFixed(3) + ")";
  }

  function resetLbTransform() {
    lbScale = 1; lbTx = 0; lbTy = 0;
    if (imgLbImg) {
      imgLbImg.classList.remove("zoomed");
      imgLbImg.style.transition = "";
      imgLbImg.style.transform = "";
      imgLbImg.style.opacity = "";
    }
  }

  function openImageLightbox(src, alt, sourceEl) {
    if (!imgLb || !imgLbImg || !src) return;
    clearTimeout(imgLbTimer);
    imgLbSourceEl = sourceEl || null;
    resetLbTransform();
    imgLb.classList.remove("out", "flip-anim");
    imgLbImg.src = src;
    imgLbImg.alt = alt || "";
    imgLb.hidden = false;

    if (imgLbSourceEl && !lbReducedMotion()) {
      var srcRect = imgLbSourceEl.getBoundingClientRect();
      if (srcRect.width > 4 && srcRect.height > 4) {
        imgLb.classList.add("flip-anim");
        requestAnimationFrame(function () {
          if (imgLb.hidden) return;
          var dstRect = imgLbImg.getBoundingClientRect();
          if (dstRect.width > 4 && dstRect.height > 4) {
            var dx = (srcRect.left + srcRect.width / 2) - (dstRect.left + dstRect.width / 2);
            var dy = (srcRect.top + srcRect.height / 2) - (dstRect.top + dstRect.height / 2);
            var sx = Math.max(0.08, srcRect.width / dstRect.width);
            var sy = Math.max(0.08, srcRect.height / dstRect.height);
            imgLbImg.style.transition = "none";
            imgLbImg.style.transform = "translate(" + dx.toFixed(1) + "px, " + dy.toFixed(1) + "px) scale(" + sx.toFixed(3) + ", " + sy.toFixed(3) + ")";
            imgLbImg.style.opacity = "0.75";
            void imgLbImg.offsetWidth;
            requestAnimationFrame(function () {
              if (imgLb.hidden) return;
              imgLbImg.style.transition = "transform 280ms cubic-bezier(.16, 1, .3, 1), opacity 220ms ease-out";
              imgLbImg.style.transform = "none";
              imgLbImg.style.opacity = "1";
            });
          }
        });
      }
    }
  }

  function closeImageLightbox(instant) {
    if (!imgLb || imgLb.hidden) return;
    if (instant || lbReducedMotion()) {
      clearTimeout(imgLbTimer);
      imgLb.hidden = true;
      imgLb.classList.remove("out", "flip-anim");
      resetLbTransform();
      imgLbImg.removeAttribute("src");
      imgLbSourceEl = null;
      return;
    }
    if (imgLb.classList.contains("out")) return;
    imgLb.classList.add("out");
    clearTimeout(imgLbTimer);

    var didFlipOut = false;
    if (imgLbSourceEl && document.body.contains(imgLbSourceEl) && lbScale <= 1.05) {
      var srcRect = imgLbSourceEl.getBoundingClientRect();
      var dstRect = imgLbImg.getBoundingClientRect();
      if (srcRect.width > 4 && srcRect.height > 4 && dstRect.width > 4 && dstRect.height > 4) {
        didFlipOut = true;
        imgLb.classList.add("flip-anim");
        var dx = (srcRect.left + srcRect.width / 2) - (dstRect.left + dstRect.width / 2);
        var dy = (srcRect.top + srcRect.height / 2) - (dstRect.top + dstRect.height / 2);
        var sx = Math.max(0.08, srcRect.width / dstRect.width);
        var sy = Math.max(0.08, srcRect.height / dstRect.height);
        imgLbImg.style.transition = "transform 200ms cubic-bezier(.4, 0, .2, 1), opacity 180ms ease-out";
        imgLbImg.style.transform = "translate(" + dx.toFixed(1) + "px, " + dy.toFixed(1) + "px) scale(" + sx.toFixed(3) + ", " + sy.toFixed(3) + ")";
        imgLbImg.style.opacity = "0";
      }
    }

    imgLbTimer = setTimeout(function () {
      imgLb.hidden = true;
      imgLb.classList.remove("out", "flip-anim");
      resetLbTransform();
      imgLbImg.removeAttribute("src");
      imgLbSourceEl = null;
    }, didFlipOut ? 210 : 180);
  }

  (function bindImageLightbox() {
    if (!imgLb) return;
    imgLb.addEventListener("click", function (e) {
      if (lbJustDragged) { lbJustDragged = false; return; }
      if (e.target === imgLb) closeImageLightbox();
    });
    if ($("#imgLbClose")) $("#imgLbClose").addEventListener("click", function () {
      closeImageLightbox();
    });
    if (imgLbImg) {
      imgLbImg.addEventListener("dblclick", function (e) {
        e.stopPropagation();
        if (lbScale > 1.05) {
          lbScale = 1; lbTx = 0; lbTy = 0;
        } else {
          lbScale = 2; lbTx = 0; lbTy = 0;
        }
        applyLbTransform(true);
      });
      imgLb.addEventListener("wheel", function (e) {
        if (imgLb.hidden) return;
        e.preventDefault();
        var next = lbScale * (e.deltaY < 0 ? 1.16 : 0.86);
        lbScale = Math.max(1, Math.min(3.5, next));
        if (lbScale <= 1.02) { lbScale = 1; lbTx = 0; lbTy = 0; }
        applyLbTransform(false);
      }, { passive: false });
      imgLbImg.addEventListener("mousedown", function (e) {
        if (lbScale <= 1.02 || e.button !== 0) return;
        e.preventDefault();
        lbDrag = { sx: e.clientX, sy: e.clientY, ox: lbTx, oy: lbTy, moved: false };
      });
      window.addEventListener("mousemove", function (e) {
        if (!lbDrag) return;
        var dx = e.clientX - lbDrag.sx;
        var dy = e.clientY - lbDrag.sy;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) lbDrag.moved = true;
        lbTx = lbDrag.ox + dx;
        lbTy = lbDrag.oy + dy;
        applyLbTransform(false);
      });
      window.addEventListener("mouseup", function () {
        if (!lbDrag) return;
        if (lbDrag.moved) lbJustDragged = true;
        lbDrag = null;
      });
    }
  })();

  function paintEpubChapter(r) {
    var box = $("#rtext");
    var title = $("#rtitle");
    if (!box || !title) return;
    closeImageLightbox(true);
    box.innerHTML = "";
    box.appendChild(title);
    var wrap = document.createElement("div");
    wrap.className = "epub-content";
    wrap.innerHTML = r.chapter_html || "<p>（本章为空）</p>";
    box.appendChild(wrap);
    delete box.dataset.src;
    /* 书内跳章 */
    wrap.querySelectorAll("a.epub-jump").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var idx = Number(a.dataset.chapter);
        if (isFinite(idx) && idx >= 0 && idx < chapters.length && idx !== chapIdx) {
          chapIdx = idx;
          renderChapter();
        }
      });
    });
    /* 脚注/章内锚点 */
    wrap.querySelectorAll("a.epub-anchor-link").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var id = decodeURIComponent((a.getAttribute("href") || "").slice(1));
        if (!id) return;
        var nodes = wrap.querySelectorAll("[id]");
        for (var i = 0; i < nodes.length; i++) {
          if (nodes[i].id === id) {
            nodes[i].scrollIntoView({
              block: "center",
              behavior: (window.ANIM && ANIM.reduced && ANIM.reduced()) ? "auto" : "smooth"
            });
            return;
          }
        }
      });
    });
    /* 图片：点击全屏放大；加载完成/失败后翻页模式重新分栏 */
    wrap.querySelectorAll("img").forEach(function (img) {
      img.title = "点击全屏查看";
      img.setAttribute("role", "button");
      img.tabIndex = 0;
      img.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openImageLightbox(img.currentSrc || img.src, img.alt || "", img);
      });
      img.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openImageLightbox(img.currentSrc || img.src, img.alt || "", img);
        }
      });
      img.addEventListener("load", epubRepaginate);
      img.addEventListener("error", epubRepaginate);
    });
    fitEpubImages();
    requestAnimationFrame(function () {
      paginate();
      if (pendingFindJump && findMarks.length) {
        pendingFindJump = false;
        readJump(1);
      }
    });
    if (fbOpen && isReadMode() && findQuery) refreshFind();
  }

  /* 用真实章节标题重建目录树 */
  var chapterVols = [];

  function renderTree() {
    var tree = $("#readTree");
    if (!tree) return;
    var html = "";
    var lastVol = null;
    chapters.forEach(function (t, i) {
      var v = chapterVols[i] || "";
      if (v && v !== lastVol) {
        html += '<div class="vol">' + (v ? esc(v) : "未分卷") + "</div>";
        lastVol = v;
      }
      html += '<div class="chap' + (i === chapIdx ? " cur" : "") + '" data-i="' + i + '">' +
        esc(t) + "</div>";
    });
    tree.innerHTML = html;
    chapEls = $$("#readTree .chap");
    chapEls.forEach(function (el) {
      el.addEventListener("click", function () {
        chapIdx = Number(el.dataset.i);
        renderChapter();
        closeDrawer();
      });
    });
  }

  function saveProgress() {
    if (!currentBook || !currentBook.real || !window.WSAPI || !window.WSAPI.available) return;
    var marks = [];
    bookmarks.forEach(function (i) { marks.push(i); });
    var ratio = (currentBook.progress && currentBook.progress.ratio) || 0;
    window.WSAPI.progress(currentBook.path, chapIdx, ratio, marks).catch(wsCatch("app"));
    if (typeof window.__wsNoteReadHistory === "function") window.__wsNoteReadHistory();
  }

  function cardHTML(b) {
    var tags = (b.tags || []).slice();
    var tagHTML = tags.length
      ? '<span class="cover-tags">' +
          tags.slice(0, 3).map(function (t) {
            return '<i class="tag-chip">' + esc(t) + "</i>";
          }).join("") +
          (tags.length > 3 ? '<i class="tag-chip">+' + (tags.length - 3) + "</i>" : "") +
        "</span>"
      : "";
    var inner = b.cover
      ? '<img class="cover-img" src="' + esc(b.cover) + '" alt="">' +
        '<i class="cv-progress" style="width:' + b.pct + '%"></i>' +
        '<span class="cvhover">继续阅读 →</span>'
      : '<i class="cv-art" aria-hidden="true"></i>' +
        '<span class="cv-wm" aria-hidden="true">' + esc(coverMark(b.title)) + '</span>' +
        '<span class="cv-title">' + esc(b.title) + '</span>' +
        '<span class="cv-meta">' + b.ch + ' 章 · ' + b.words + ' 字</span>' +
        '<i class="cv-progress" style="width:' + b.pct + '%"></i>' +
        '<span class="cvhover">继续阅读 →</span>';
    return '<button class="bookcard" data-id="' + b.id + '" aria-label="打开 ' + esc(b.title) + '">' +
      '<span class="cover' + (b.cover ? " has-img" : "") + '"' +
        (b.cover ? "" : ' data-art="' + (b.art || 0) + '"') +
        ' style="--c1:' + b.c1 + ';--c2:' + b.c2 + ';--c3:' + (b.c3 || "#7f9cf5") + '">' +
        tagHTML +
        inner +
      '</span>' +
      '<span class="cardmeta"><b>' + (b.tags && b.tags.indexOf("喜欢") >= 0 ? '<i class="fav-mark">♥</i>' : '') + esc(b.title) + '</b>' +
        '<span>' + esc(b.sub) + ' · ' + b.ch + ' 章 · 已读 ' + b.pct + '%</span>' +
        (b.note ? '<span class="cardnote" title="' + esc(b.note) + '">' + esc(b.note) + '</span>' : '') +
      '</span>' +
    '</button>';
  }

  /* ---------- 书库排序：时间 / 书名 / 字数 ---------- */
  var SORT_KEY = "ws.libSort";
  var LIB_SORTS = {
    "time-desc": function (a, b) { return b.mtime - a.mtime; },
    "time-asc": function (a, b) { return a.mtime - b.mtime; },
    "name-asc": function (a, b) { return a.title.localeCompare(b.title, "zh-CN"); },
    "name-desc": function (a, b) { return b.title.localeCompare(a.title, "zh-CN"); },
    "chars-desc": function (a, b) { return b.chars - a.chars; },
    "chars-asc": function (a, b) { return a.chars - b.chars; }
  };
  var libSort = "time-desc";
  try { libSort = localStorage.getItem(SORT_KEY) || "time-desc"; } catch (e) { wsLog("app", e); }
  if (!LIB_SORTS[libSort]) libSort = "time-desc";

  function sortBooks(list) {
    var cmp = LIB_SORTS[libSort];
    return cmp ? list.slice().sort(cmp) : list;
  }

  /* 一次先渲染这么多张书卡，剩下的等下一个空闲任务再补（510 本的库不用一口气建 510 个 DOM） */
  var LIB_CHUNK = 90;
  var libRenderSeq = 0;

  function renderLibrary(filter) {
    var kw = (filter || "").trim();
    var list = books.filter(function (b) {
      if (!kw) return true;
      if (window.wsNameMatch) return window.wsNameMatch((b.title || "") + " " + (b.sub || ""), kw);
      return b.title.indexOf(kw) >= 0 || b.sub.indexOf(kw) >= 0;
    });
    list = sortBooks(list);
    var hasTag = function (b, t) { return (b.tags || []).indexOf(t) >= 0; };
    var favs = list.filter(function (b) { return hasTag(b, "喜欢"); });
    var tagged = list.filter(function (b) { return !hasTag(b, "喜欢") && (b.tags || []).length > 0; });
    var rest = list.filter(function (b) { return (b.tags || []).length === 0; });

    var parts = [];
    function sec(title, arr) {
      parts.push('<div class="libsec-title">' + title + " <span>" + arr.length + "</span></div>");
      arr.forEach(function (b) { parts.push(cardHTML(b)); });
    }
    if (favs.length) sec("喜欢的书", favs);
    if (tagged.length) sec("已标签", tagged);
    if (rest.length || (!favs.length && !tagged.length)) {
      /* 没有喜欢 / 标签分组时不再加小标题——大标题「书库」已经写在上面了 */
      if (favs.length || tagged.length) sec("其他书", rest);
      else rest.forEach(function (b) { parts.push(cardHTML(b)); });
    }

    var seq = ++libRenderSeq;      /* 重渲染作废上一轮的分批补全 */
    if (!list.length) {
      var hitsShown = $("#libHits") && !$("#libHits").hidden;
      grid.innerHTML = kw
        ? window.emptyHTML({
            icon: "search",
            title: hitsShown ? "书名没对上，不过正文里搜到了" : "没找到符合的书",
            desc: hitsShown ? "可以看看上面展开的正文命中结果" : "想按正文内容查找，点一下「搜正文」",
            btnText: hitsShown ? "" : "搜正文",
            btnTarget: "#btnLibSearchText"
          })
        : window.emptyHTML({ icon: "book", title: "书架还空着呢", desc: "支持导入 TXT、Markdown 与 EPUB 电子书，放几本进来吧", btnText: "＋ 导入书籍", btnTarget: "#btnImport" });
    } else {
      grid.innerHTML = "";
      var i = 0;
      (function more() {
        if (seq !== libRenderSeq) return;
        var end = Math.min(parts.length, i + LIB_CHUNK);
        grid.insertAdjacentHTML("beforeend", parts.slice(i, end).join(""));
        i = end;
        if (i < parts.length) setTimeout(more, 0);
      })();
    }
    $("#libCount").textContent = list.length + " 本";
    if (batchMode) batchUpdate();
  }

  /* 书卡点击用事件委托（不在每张卡上各挂一个监听器，510 张卡只挂 grid 这一个） */
  if (grid) {
    grid.addEventListener("click", function (e) {
      var el = e.target.closest ? e.target.closest(".bookcard") : null;
      if (!el || !grid.contains(el)) return;
      /* 批量模式：点卡片 = 勾选，不打开书 */
      if (batchMode) {
        var id = String(el.dataset.id);
        if (batchSel.has(id)) batchSel.delete(id);
        else batchSel.add(id);
        batchUpdate();
        return;
      }
      openBook(el.dataset.id);
    });
  }

  /* 块级切换（书库 ↔ 阅读器 / 连载项目库 ↔ 写作界面）：
     rAF 手动补间 opacity / transform —— 和 ANIM 一致，不依赖 CSS transition
     （WebView2 里忙碌的帧会把 CSS opacity 过渡整段吃掉，变成硬切）。
     旧页 120ms 淡出 → 换显示 → 新页 240ms 淡入 + 上浮 10px。动效关闭时直接切。 */
  var swapBlockSeq = 0;
  function swapBlocks(from, to, after) {
    var seq = ++swapBlockSeq;
    function reset(el) {
      if (!el) return;
      el.style.opacity = "";
      el.style.transform = "";
      el.style.transition = "";
    }
    function finish() {
      if (from) { from.hidden = true; reset(from); }
      if (to) { to.hidden = false; reset(to); }
    }
    if (ANIM.reduced()) {
      finish();
      if (typeof after === "function") after();
      return;
    }
    var t1 = 0, outStep = 0, inStep = 0, afterDone = false;
    /* 旧页按帧数淡出（8 帧 ≈ 130ms）：即使某一帧卡顿也不会一帧跳完变硬切 */
    function outFrame() {
      if (seq !== swapBlockSeq) return;
      outStep++;
      var q = Math.min(1, outStep / 8);
      if (from) from.style.opacity = String(1 - q);
      if (q < 1) { requestAnimationFrame(outFrame); return; }
      if (from) { from.hidden = true; reset(from); }
      if (to) {
        to.hidden = false;
        to.style.opacity = "0";
        to.style.transform = "translateY(10px)";
      }
      if (!afterDone && typeof after === "function") { afterDone = true; after(); }
      function inFrame(now2) {
        if (seq !== swapBlockSeq) return;
        if (!t1) t1 = now2;
        inStep++;
        var p = Math.min(1, Math.max(inStep / 14, (now2 - t1) / 240));
        var e = 1 - Math.pow(1 - p, 3);
        if (to) {
          to.style.opacity = String(e);
          to.style.transform = "translateY(" + ((1 - e) * 10).toFixed(2) + "px)";
        }
        if (p < 1) { requestAnimationFrame(inFrame); return; }
        reset(to);
      }
      requestAnimationFrame(inFrame);
    }
    requestAnimationFrame(outFrame);
    /* rAF 被挂起（窗口最小化等）时的兜底：直接回终态 */
    setTimeout(function () {
      if (seq !== swapBlockSeq) return;
      finish();
      if (!afterDone && typeof after === "function") { afterDone = true; after(); }
    }, 900);
  }

  var openBookSeq = 0;   /* 打开书的请求序号：快速连点两本书 / 搜索结果时，晚到的旧响应一律丢弃 */
  function openBook(id, chap) {
    var b = null, i;
    for (i = 0; i < books.length; i++) {
      if (String(books[i].id) === String(id)) b = books[i];
    }
    if (!b) return;
    var openSeq = ++openBookSeq;

    /* 真实书：先向后端要目录与这一章，再切界面 */
    if (b.real && window.WSAPI && window.WSAPI.available) {
      /* 搜索结果会指定章节；普通点书卡仍从上次进度继续 */
      var start = (chap == null) ? ((b.progress && b.progress.chap) || 0) : chap;
      /* 从上次进度继续时才恢复章内位置；搜索跳章从章首开始 */
      pendingPageRatio = (chap == null && b.progress &&
        typeof b.progress.ratio === "number")
        ? Math.max(0, Math.min(1, b.progress.ratio)) : -1;
      var reqP = b.isEpub
        ? window.WSAPI.epub(b.path, start)
        : window.WSAPI.book(b.path, start);
      reqP.then(function (r) {
        if (openSeq !== openBookSeq) return;     /* 过期响应：已经点了别的书 / 别的章 */
        if (!r || !r.ok) {
          flashStatus("没能打开：" + ((r && r.error) || "未知错误"), "err");
          return;
        }
        currentBook = b;
        chapters = r.titles || [];
        chapterVols = r.volumes || [];
        chapIdx = r.index || 0;
        bookmarks = new Set((b.bookmarks || []).map(Number));
        renderTree();
        if (b.isEpub) paintEpubChapter(r); else paintText(r.text);
        showReader(b);
      }).catch(function (e) {
        flashStatus("没能打开：" + e.message, "err");
      });
      return;
    }

    currentBook = b;
    showReader(b);
  }

  function showReader(b) {
    $("#rbName").textContent = b.title;
    $("#rbMeta").textContent = b.ch + " 章 · " + b.words + " 字";
    $("#bookTitle").textContent = b.title;
    $("#bookMeta").textContent = b.ch + " 章 · " + b.words + " 字";
    swapBlocks($("#library"), $("#readerView"), function () {
      /* 阅读器真正显示出来之后再算一次分页 / 插图高度（rAF 过渡下 320ms 定时器可能还赶在显示之前） */
      if (typeof paginate === "function") paginate();
    });
    ANIM.listIn($("#readTree"), ".chap");
    renderChapter();
    /* 视图动画完成后补一次分页，避免刚进入阅读器时尺寸为 0 导致空白 */
    setTimeout(function () { paginate(); }, 320);
  }

/* ===== src/app/04b-library.js ===== */

  function backToLibrary() {
    closeImageLightbox(true);
    swapBlocks($("#readerView"), $("#library"));
    $("#wintitle").textContent = titles.read;
    if (window.WSAPI && window.WSAPI.available) loadLibrary();
  }

  $("#btnBack").addEventListener("click", backToLibrary);
  /* ---------- 书库搜索：输入只过滤书名；点「搜正文」才去书的正文里找 ---------- */
  var libSearchSeq = 0;

  function hideLibHits() {
    var box = $("#libHits");
    if (!box) return;
    box.hidden = true;
    box.innerHTML = "";
  }

  function paintLibHits(r, kw) {
    var box = $("#libHits");
    if (!box) return;
    if (!r || !r.ok) {
      hideLibHits();
      return;
    }
    if (!r.items || !r.items.length) {
      box.innerHTML = '<div class="lh-head">正文里没有找到「' + esc(kw) + '」</div>';
      box.hidden = false;
      return;
    }
    var head = '<div class="lh-head">正文命中「' + esc(kw) + '」' + r.total + (r.truncated ? "+" : "") + " 处" +
      (r.items.length < r.total ? "（显示前 " + r.items.length + " 条）" : "") +
      (r.books && r.scanned < r.books
        ? " · 已扫 " + r.scanned + "/" + r.books + " 本，结果可能不全"
        : "") + "</div>";
    box.innerHTML = head + r.items.map(function (it) {
      return '<button class="libhit" data-id="' + esc(String(it.id)) + '" data-i="' + it.index + '">' +
        '<span class="lh-top"><b>' + esc(it.title) + '</b><span>' + esc(it.chapter) + '</span></span>' +
        '<span class="lh-ctx">' + esc(it.before) + '<mark>' + esc(it.hit) + '</mark>' +
        esc(it.after) + '</span></button>';
    }).join("");
    box.hidden = false;
    $$(".libhit", box).forEach(function (el) {
      el.addEventListener("click", function () {
        openBook(el.dataset.id, Number(el.dataset.i));
      });
    });
  }

  function runLibSearch(kw) {
    if (!window.WSAPI || !window.WSAPI.available) return;
    var seq = ++libSearchSeq;
    if (!kw) {
      hideLibHits();
      return;
    }
    var cur = (isReadMode() && currentBook && currentBook.path) ? currentBook.path : "";
    window.WSAPI.searchLibrary(kw, cur).then(function (r) {
      if (seq === libSearchSeq) paintLibHits(r, kw);      /* 只认最后一次请求 */
    }).catch(function () {
      if (seq === libSearchSeq) hideLibHits();
    });
  }

  var libFilterTimer = 0;
  $("#libSearch").addEventListener("input", function () {
    /* 输入只过滤书名；正文命中是上一次「搜正文」留下的旧结果，立刻收起 */
    libSearchSeq++;
    hideLibHits();
    var val = this.value;
    if (libFilterTimer) clearTimeout(libFilterTimer);
    libFilterTimer = setTimeout(function () {
      libFilterTimer = 0;
      renderLibrary(val);
    }, 100);
  });

  var btnLibFulltext = $("#btnLibFulltext");
  if (btnLibFulltext) {
    btnLibFulltext.addEventListener("click", function () {
      var kw = ($("#libSearch").value || "").trim();
      if (!kw) { $("#libSearch").focus(); return; }
      runLibSearch(kw);
    });
  }

  var libSortEl = $("#libSort");
  if (libSortEl) {
    libSortEl.value = libSort;
    libSortEl.addEventListener("change", function () {
      libSort = this.value;
      try { localStorage.setItem(SORT_KEY, libSort); } catch (e) { wsLog("app", e); }
      renderLibrary($("#libSearch").value);
    });
  }

  /* 网格 / 列表视图切换 */
  $$(".vt").forEach(function (b) {
    b.addEventListener("click", function () {
      $$(".vt").forEach(function (x) { x.classList.toggle("on", x === b); });
      grid.classList.toggle("list", b.dataset.vt === "list");
    });
  });

  /* ---------- 书库右键：喜欢 / 标签 / 批注 / 改名 / 封面 / 移出 ---------- */
  function libAction(book, act) {
    if (act === "favorite") {
      var tags = (book.tags || []).slice();
      var idx = tags.indexOf("喜欢");
      if (idx >= 0) tags.splice(idx, 1); else tags.unshift("喜欢");
      window.WSAPI.libraryTags(book.id, tags, book.path).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "操作失败");
        book.tags = r.tags;
        book.favorite = r.tags.indexOf("喜欢") >= 0;
        renderLibrary($("#libSearch").value);
        flashStatus((book.favorite ? "已加入喜欢：" : "已取消喜欢：") + book.title, "ok");
      }).catch(function (err) {
        flashStatus("操作失败：" + err.message, "err");
      });
      return;
    }

    if (act === "tags") {
      openTagDialog(book);
      return;
    }

    if (act === "note") {
      openNoteDialog(book);
      return;
    }

    if (act === "rename") {
      askText("重命名（只改书库显示名，不动原文件）", book.title).then(function (name) {
        if (!name || name === book.title) return;
        window.WSAPI.libraryRename(book.id, name, book.path).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "重命名失败");
          book.title = r.title;
          renderLibrary($("#libSearch").value);
          if (currentBook && String(currentBook.id) === String(book.id)) {
            currentBook.title = r.title;
            $("#rbName").textContent = r.title;
            $("#bookTitle").textContent = r.title;
          }
          flashStatus("已重命名为：" + r.title, "ok");
        }).catch(function (err) {
          flashStatus("重命名失败：" + err.message, "err");
        });
      });
      return;
    }

    if (act === "cover") {
      if (!(window.pywebview && window.pywebview.api && window.pywebview.api.pick_image)) {
        flashStatus("桌面版才能选择封面图片", "warn");
        return;
      }
      window.pywebview.api.pick_image().then(function (p) {
        if (!p) return null;
        return window.WSAPI.libraryCover(book.id, p, book.path);
      }).then(function (r) {
        if (!r) return;
        if (!r.ok) throw new Error(r.error || "设置封面失败");
        book.cover = r.cover
          ? "/api/cover?id=" + encodeURIComponent(book.id) + "&v=" + encodeURIComponent(r.cover)
          : "";
        renderLibrary($("#libSearch").value);
        flashStatus("封面已更新", "ok");
      }).catch(function (err) {
        flashStatus("设置封面失败：" + err.message, "err");
      });
      return;
    }

    if (act === "cover-reset") {
      window.WSAPI.libraryCover(book.id, "", book.path).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "恢复默认封面失败");
        book.cover = "";
        renderLibrary($("#libSearch").value);
        flashStatus("已恢复默认封面", "ok");
      }).catch(function (err) {
        flashStatus("恢复默认封面失败：" + err.message, "err");
      });
      return;
    }

    if (act === "delete") {
      askConfirm("移出书库？", "《" + book.title + "》只会从书架列表里移出，电脑里的原文件会原封不动留着，想看随时能再导回来")
        .then(function (yes) {
          if (!yes) return;
          return window.WSAPI.libraryRemove(book.id, book.path).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "移出失败");
            books = books.filter(function (x) { return String(x.id) !== String(book.id); });
            renderLibrary($("#libSearch").value);
            flashStatus("已移出书库：" + book.title, "ok");
          });
        }).catch(function (err) {
          flashStatus("移出失败：" + err.message, "err");
        });
    }
  }

  if (grid) {
    grid.addEventListener("contextmenu", function (e) {
      var card = e.target.closest(".bookcard");
      if (!card || !window.WSAPI || !window.WSAPI.available) return;
      var hit = null;
      books.forEach(function (x) { if (String(x.id) === String(card.dataset.id)) hit = x; });
      if (!hit || !hit.real) return;
      e.preventDefault();
      openMenu([
        { label: hit.favorite ? "取消喜欢" : "喜欢",
          act: function () { libAction(hit, "favorite"); } },
        { label: "标签…", act: function () { libAction(hit, "tags"); } },
        { label: "批注…", act: function () { libAction(hit, "note"); } },
        { sep: true },
        { label: "重命名…", act: function () { libAction(hit, "rename"); } },
        { label: "更换封面…", act: function () { libAction(hit, "cover"); } },
        { label: "恢复默认封面", act: function () { libAction(hit, "cover-reset"); } },
        { sep: true },
        { label: "移出书库", danger: true,
          act: function () { libAction(hit, "delete"); } }
      ], { x: e.clientX, y: e.clientY });
    });
  }

  /* ---------- 标签 / 批注 ---------- */
  var PRESET_TAGS = ["喜欢", "异世界", "转生", "奇幻", "魔法", "战斗", "冒险",
                     "恋爱", "恋爱喜剧", "后宫", "校园", "日常", "喜剧", "治愈",
                     "悬疑", "黑暗", "悲剧", "科幻", "妹妹", "傲娇"];

  var tagDialog = $("#tagDialog");
  var tagGrid = $("#tagGrid");
  var tagInput = $("#tagInput");
  var tagTarget = null;
  var tagSel = new Set();

  function refreshTagGrid() {
    var all = PRESET_TAGS.slice();
    tagSel.forEach(function (t) { if (all.indexOf(t) < 0) all.push(t); });
    tagGrid.innerHTML = all.map(function (t) {
      return '<button class="tag-opt' + (tagSel.has(t) ? " on" : "") +
        '" data-t="' + esc(t) + '">' + esc(t) + "</button>";
    }).join("");
  }

  function openTagDialog(book) {
    tagTarget = book;
    tagSel = new Set(book.tags || []);
    refreshTagGrid();
    tagInput.value = "";
    $("#tagTitle").textContent = "标签 · " + book.title;
    tagDialog.hidden = false;
  }

  if (tagDialog) {
    tagGrid.addEventListener("click", function (e) {
      var b = e.target.closest(".tag-opt");
      if (!b) return;
      var t = b.dataset.t;
      if (tagSel.has(t)) {
        tagSel.delete(t);
      } else {
        if (tagSel.size >= 8) { flashStatus("最多 8 个标签", "warn"); return; }
        tagSel.add(t);
      }
      refreshTagGrid();
    });

    tagInput.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      var v = this.value.trim().slice(0, 16);
      if (!v) return;
      if (tagSel.size >= 8) { flashStatus("最多 8 个标签", "warn"); return; }
      tagSel.add(v);
      this.value = "";
      refreshTagGrid();
    });

    $("#tagCancel").addEventListener("click", function () { tagDialog.hidden = true; });
    $("#tagOk").addEventListener("click", function () {
      var book = tagTarget;
      if (!book) return;
      var tags = Array.from(tagSel).slice(0, 8);
      window.WSAPI.libraryTags(book.id, tags, book.path).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "保存失败");
        book.tags = r.tags;
        book.favorite = r.tags.indexOf("喜欢") >= 0;
        tagDialog.hidden = true;
        renderLibrary($("#libSearch").value);
        flashStatus("标签已保存：" + (r.tags.length ? r.tags.join(" / ") : "无"), "ok");
      }).catch(function (err) {
        flashStatus("保存标签失败：" + err.message, "err");
      });
    });
  }

  var noteDialog = $("#noteDialog");
  var noteText = $("#noteText");
  var noteTarget = null;

  function openNoteDialog(book) {
    noteTarget = book;
    noteText.value = book.note || "";
    $("#noteTitle").textContent = "批注 · " + book.title;
    noteDialog.hidden = false;
    noteText.focus();
  }

  if (noteDialog) {
    $("#noteCancel").addEventListener("click", function () { noteDialog.hidden = true; });
    $("#noteOk").addEventListener("click", function () {
      var book = noteTarget;
      if (!book) return;
      var note = noteText.value.trim();
      window.WSAPI.libraryNote(book.id, note, book.path).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "保存失败");
        book.note = r.note;
        noteDialog.hidden = true;
        renderLibrary($("#libSearch").value);
        flashStatus(note ? "批注已保存" : "批注已清除", "ok");
      }).catch(function (err) {
        flashStatus("保存批注失败：" + err.message, "err");
      });
    });
  }

  /* 导入 txt：桌面壳走原生对话框，浏览器退回「按路径导入」 */
  var modal = $("#importModal");

  function doImport(path) {
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("还没连上桌面服务，暂时没法导入", "err");
      return;
    }
    flashStatus("正在识别章节…", "warn");
    window.WSAPI.importTxt(path).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "导入失败");
      flashStatus("已导入：" + r.book.title + " · " + r.book.chapters + " 章", "ok");
      modal.hidden = true;
      return window.WSAPI.library();
    }).then(function (r2) {
      if (r2 && r2.ok) {
        books = r2.books.map(mapBook);
        renderLibrary($("#libSearch").value);
      }
    }).catch(function (e) {
      flashStatus("导入失败：" + e.message, "err");
    });
  }

  /* 批量导入：串行调用，避免 library.json 并发写 */
  function importMany(paths) {
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("还没连上桌面服务，暂时没法导入", "err");
      return;
    }
    var total = paths.length, done = 0, ok = 0, fail = 0, firstErr = "";
    flashStatus("正在导入 0/" + total + " …", "warn");

    function step() {
      if (!paths.length) {
        var tail = fail ? ("，" + fail + " 本失败" + (firstErr ? "（" + firstErr + "）" : "")) : "";
        flashStatus("批量导入完成：" + ok + " 本成功" + tail, (fail && !ok) ? "err" : "ok");
        return window.WSAPI.library().then(function (r2) {
          if (r2 && r2.ok) {
            books = r2.books.map(mapBook);
            renderLibrary($("#libSearch").value);
          }
        }).catch(wsCatch("app"));
      }
      var p = paths.shift();
      window.WSAPI.importTxt(p).then(function (r) {
        if (r && r.ok) ok++;
        else {
          fail++;
          if (!firstErr) firstErr = (r && r.error) || "导入失败";
        }
      }).catch(function (e) {
        fail++;
        if (!firstErr) firstErr = e.message || "导入失败";
      }).then(function () {
        done++;
        flashStatus("正在导入 " + done + "/" + total + " …", "warn");
        step();
      });
    }
    step();
  }

  $("#btnImport").addEventListener("click", function () {
    if (window.WSAPI && window.WSAPI.available &&
        window.pywebview && window.pywebview.api && window.pywebview.api.pick_files) {
      window.pywebview.api.pick_files().then(function (list) {
        if (!list || !list.length) return;
        if (list.length === 1) return doImport(list[0]);
        importMany(list);
      });
      return;
    }
    modal.hidden = false;
  });

  $("#importByPath").addEventListener("click", function () {
    var raw = ($("#importPath").value || "").trim();
    if (!raw) { flashStatus("先贴一个 TXT 文件路径吧", "warn"); return; }
    /* 支持一次粘贴多行路径 */
    var paths = raw.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    modal.hidden = true;
    if (paths.length > 1) importMany(paths);
    else doImport(paths[0]);
  });
  $("#importCancel").addEventListener("click", function () { modal.hidden = true; });
  modal.addEventListener("click", function (e) { if (e.target === modal) modal.hidden = true; });

  function addBook(title, chapCount, words, c1, c2) {
    var bar = $("#chapterizing");
    $("#chapText").textContent = "正在识别章节…";
    bar.hidden = false;
    setTimeout(function () {
      $("#chapText").textContent = "识别到 " + chapCount + " 章，已加入书库";
      setTimeout(function () {
        bar.hidden = true;
        books.unshift({
          id: nextId++, title: title, sub: "导入", ch: chapCount,
          words: words, pct: 0, c1: c1 || "#2b3a67", c2: c2 || "#1b2233"
        });
        renderLibrary($("#libSearch").value);
        var first = $(".bookcard", grid);
        if (first && !ANIM.reduced()) first.classList.add("enter-up");
      }, 700);
    }, 900);
  }

  $$("#pickList .pick").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var d = btn.dataset;
      modal.hidden = true;
      addBook(d.title, Number(d.ch), d.words, d.c1, d.c2);
    });
  });

  renderLibrary("");

  /* 首屏：日常模式的标签与正文淡入一次（列表错落留给阅读/连载模式） */
  if (!ANIM.reduced()) {
    $$("#view-daily .tab, #view-daily .doc-p").forEach(function (el, i) {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      setTimeout(function () {
        el.style.transition = "opacity 240ms cubic-bezier(.16,1,.3,1), transform 240ms cubic-bezier(.16,1,.3,1)";
        el.style.opacity = "";
        el.style.transform = "";
        setTimeout(function () { el.style.transition = ""; }, 300);
      }, 40 * i);
    });
  }

  /* ---------- 阅读历史：最近读过的 30 本书（存 localStorage，无后端改动） ---------- */
  var READ_HIST_KEY = "ws.readHistory";
  var READ_HIST_MAX = 30;

  function readHistLoad() {
    try {
      var raw = localStorage.getItem(READ_HIST_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter(function (x) { return x && (x.id || x.path); }) : [];
    } catch (e) { return []; }
  }

  function readHistSave(list) {
    try { localStorage.setItem(READ_HIST_KEY, JSON.stringify(list.slice(0, READ_HIST_MAX))); }
    catch (e) { wsLog("app", e); }
  }

  function noteReadHistory() {
    if (!currentBook) return;
    var id = String(currentBook.id || "");
    var path = String(currentBook.path || "");
    if (!id && !path) return;
    var entry = {
      id: id, path: path, title: currentBook.title || "",
      chap: chapIdx || 0, chapName: chapters[chapIdx] || "",
      chaps: currentBook.ch || chapters.length || 0,
      ratio: Math.max(0, Math.min(1, (currentBook.progress && typeof currentBook.progress.ratio === "number")
        ? currentBook.progress.ratio : 0)),
      time: Date.now()
    };
    var list = readHistLoad().filter(function (x) { return String(x.path || "") !== path; });
    list.unshift(entry);
    readHistSave(list);
    if (window.WSAPI && window.WSAPI.available && window.WSAPI.readHistoryAdd) {
      window.WSAPI.readHistoryAdd(entry).catch(wsCatch("app"));
    }
    if (readHistOpen) paintReadHist();
  }
  window.__wsNoteReadHistory = noteReadHistory;

  function readHistWhen(ts) {
    var t = Number(ts) || 0;
    var d = Date.now() - t;
    if (!t) return "";
    if (d < 60000) return "刚刚";
    if (d < 3600000) return Math.floor(d / 60000) + " 分钟前";
    if (d < 86400000) return Math.floor(d / 3600000) + " 小时前";
    if (d < 172800000) return "昨天";
    var dt = new Date(t);
    function p2(n) { return (n < 10 ? "0" : "") + n; }
    return (dt.getMonth() + 1) + "-" + dt.getDate() + " " + p2(dt.getHours()) + ":" + p2(dt.getMinutes());
  }

  var readHistOpen = false;
  function readHistPaintList(box, list) {
    if (!list.length) {
      box.innerHTML = '<div class="lh-head">还没有阅读记录：打开一本书就开始记了（最多记最近 30 本）</div>';
      return;
    }
    box.innerHTML = '<div class="lh-head"><span>最近读过的 ' + list.length + ' 本书</span>' +
      '<button class="rh-clear" id="readHistClear" type="button">清空历史</button></div>' +
      list.map(function (x) {
        var pct = Math.round((Number(x.ratio) || 0) * 100);
        var idx = Number(x.chap) || 0;
        return '<button class="libhit rh-item" data-id="' + esc(String(x.id || "")) +
          '" data-chap="' + idx + '" data-path="' + esc(String(x.path || "")) + '">' +
          '<span class="lh-top"><b>' + esc(x.title || "未命名") + '</b><span>' +
            esc(x.chapName || ("第 " + (idx + 1) + " 章")) + '</span></span>' +
          '<span class="lh-ctx">第 ' + (idx + 1) + ' 章 · 已读 ' + pct + '%' +
            (x.time ? " · " + esc(readHistWhen(x.time)) : "") + '</span></button>';
      }).join("");
    $$(".rh-item", box).forEach(function (el) {
      el.addEventListener("click", function () {
        readHistHide(box);
        var id = el.dataset.id;
        if (!id) { flashStatus("这条记录没有书号，打不开了", "warn"); return; }
        var exists = books.some(function (b) { return String(b.id) === String(id); });
        if (!exists) { flashStatus("这本书已经不在书库里了", "warn"); return; }
        openBook(id, Number(el.dataset.chap) || 0);
      });
    });
    var clr = $("#readHistClear", box);
    if (clr) clr.addEventListener("click", function (e) {
      e.stopPropagation();
      readHistSave([]);
      if (window.WSAPI && window.WSAPI.available && window.WSAPI.readHistoryAdd) {
        window.WSAPI.readHistoryAdd({ clear: true }).catch(wsCatch("app"));
      }
      paintReadHist();
      flashStatus("阅读历史已清空", "ok");
    });
  }

  function paintReadHist() {
    var box = $("#readHist");
    if (!box) return;
    readHistPaintList(box, readHistLoad());
    if (window.WSAPI && window.WSAPI.available && window.WSAPI.readHistory) {
      window.WSAPI.readHistory().then(function (r) {
        if (!r || !r.ok) return;
        var items = r.items || [];
        if (items.length) {
          readHistSave(items);
          if (readHistOpen) readHistPaintList(box, items);
        }
      }).catch(wsCatch("app"));
    }
  }

  var readHistHideTimer = 0;
  function readHistShow(box) {
    if (!box) return;
    readHistOpen = true;
    clearTimeout(readHistHideTimer);
    box.hidden = false;
    box.classList.remove("open");
    void box.offsetWidth;              /* 先让 max-height:0 生效，再打开才有过渡 */
    box.classList.add("open");
  }
  function readHistHide(box) {
    if (!box) return;
    readHistOpen = false;
    box.classList.remove("open");
    clearTimeout(readHistHideTimer);
    readHistHideTimer = setTimeout(function () {
      if (!readHistOpen) box.hidden = true;
    }, 320);
  }

  (function bindReadHistory() {
    var btn = $("#btnReadHistory");
    var box = $("#readHist");
    if (!btn || !box) return;
    btn.addEventListener("click", function () {
      if (readHistOpen) { readHistHide(box); return; }
      readHistShow(box);
      paintReadHist();
    });
  })();

/* ===== src/app/05-find.js ===== */
  /* ---------- 查找 / 替换 ----------
     编辑器：CM6 的 search() 扩展负责高亮，这里自己算匹配位置并逐处跳转。
     阅读器：正文是渲染出来的 DOM，包 <mark class="find-hit"> 做高亮。
     阅读模式只读，替换行直接隐藏（以前改 DOM 不落盘，看着像改掉了其实没有）。 */
  var findbar = $("#findbar");
  var fbOpen = false;
  var findHits = [];          /* 编辑器：匹配起点（字符偏移） */
  var findIdx = -1;           /* 当前停在第几处（-1 = 还没跳） */
  var findMarks = [];         /* 阅读器：<mark> 元素 */
  var findQuery = "";         /* 上次计算时用的关键词 */
  var findTimer = 0;
  var findScope = "chapter";  /* chapter = 本章内，library = 全库 */
  var pendingFindJump = false;/* 全库结果点开后，正文加载完要跳到第一处 */
  var libFindSeq = 0;
  var libFindSel = -1;        /* 全库结果当前键盘选中项（-1 = 还没选） */

  function isReadMode() {
    return document.body.dataset.mode === "read";
  }

  function setFindScope(scope) {
    findScope = scope === "library" ? "library" : "chapter";
    var c = $("#fbScopeChapter");
    var l = $("#fbScopeLibrary");
    if (c) c.classList.toggle("on", findScope === "chapter");
    if (l) l.classList.toggle("on", findScope === "library");
    libFindSel = -1;
    var fi = $("#fbFind");
    if (fi) fi.placeholder = findScope === "library"
      ? "找点什么…（↑↓ 选择结果，Enter 打开）"
      : "找点什么…（Enter 下一处，Shift+Enter 上一处）";
    var box = $("#fbResults");
    if (findScope === "chapter") {
      if (box) { box.hidden = true; box.innerHTML = ""; }
      libFindSeq++;
      if (fbOpen) refreshFind();
    } else {
      /* 切到全库时先收起本章高亮，避免和结果列表混淆 */
      clearReadMarks();
      findHits = [];
      findMarks = [];
      findIdx = -1;
      paintFindCount();
      if (fbOpen) refreshLibraryFind();
    }
  }

  function openFind() {
    if (!isReadMode() && !currentCM()) return;
    if (isReadMode() && $("#readerView").hidden) {
      flashStatus("先挑一本书打开再找吧", "warn");
      return;
    }
    if (fbOpen) {
      $("#fbFind").focus();
      $("#fbFind").select();
      return;
    }
    fbOpen = true;
    findbar.hidden = false;
    findbar.classList.toggle("read-only", isReadMode());
    if (!isReadMode() && findScope === "library") {
      /* 日常模式的查找只有「本章」 */
      findScope = "chapter";
      $("#fbScopeChapter").classList.add("on");
      $("#fbScopeLibrary").classList.remove("on");
    }
    requestAnimationFrame(function () { findbar.classList.add("open"); });
    $("#fbFind").focus();
    $("#fbFind").select();
    if (findScope === "library") refreshLibraryFind();
    else refreshFind();
  }

  function closeFind() {
    if (!fbOpen) return;
    fbOpen = false;
    findbar.classList.remove("open");
    setTimeout(function () { if (!fbOpen) findbar.hidden = true; }, 200);
    clearFindState();
  }

  /* 清掉高亮与 CM6 的查询，避免关掉查找栏后正文还留着一片黄 */
  function clearFindState() {
    clearReadMarks();          /* 先把 <mark> 还原成纯文本节点 */
    findHits = [];
    findIdx = -1;
    findQuery = "";
    pendingFindJump = false;
    libFindSeq++;
    var box = $("#fbResults");
    if (box) {
      box.hidden = true;
      box.innerHTML = "";
    }
    var v = currentCM();
    if (v && window.CM6 && window.CM6.setSearchQuery) {
      v.dispatch({
        effects: window.CM6.setSearchQuery.of(
          new window.CM6.SearchQuery({ search: "" })
        )
      });
    }
  }

  /* ---------- 编辑器 ---------- */
  function cmFindAll(kw) {
    var v = currentCM();
    var out = [];
    if (!v || !kw) return out;
    var hay = v.state.doc.toString().toLowerCase();
    var needle = kw.toLowerCase();
    var step = Math.max(1, needle.length);
    var i = hay.indexOf(needle);
    while (i >= 0) {
      out.push(i);
      i = hay.indexOf(needle, i + step);
    }
    return out;
  }

  function setCmQuery(kw) {
    var v = currentCM();
    if (!v || !window.CM6 || !window.CM6.setSearchQuery) return;
    v.dispatch({
      effects: window.CM6.setSearchQuery.of(new window.CM6.SearchQuery({
        search: kw || "", caseSensitive: false, literal: true, wholeWord: false
      }))
    });
  }

  function cmJump(dir) {
    var v = currentCM();
    if (!v || !findHits.length) return;
    var cur = v.state.selection.main.from;
    var idx = -1, i;
    if (dir > 0) {
      for (i = 0; i < findHits.length; i++) {
        if (findHits[i] > cur) { idx = i; break; }
      }
      if (idx < 0) idx = 0;
    } else {
      for (i = findHits.length - 1; i >= 0; i--) {
        if (findHits[i] < cur) { idx = i; break; }
      }
      if (idx < 0) idx = findHits.length - 1;
    }
    findIdx = idx;
    var pos = findHits[idx];
    v.dispatch({
      selection: { anchor: pos, head: pos + findQuery.length },
      effects: window.CM6.EditorView.scrollIntoView(pos, { y: "center" })
    });
    v.focus();
    paintFindCount();
  }

  /* ---------- 阅读器 ---------- */
  function clearReadMarks() {
    if (!findMarks.length) return;
    findMarks.forEach(function (m) {
      var p = m.parentNode;
      if (!p) return;
      p.replaceChild(document.createTextNode(m.textContent), m);
      p.normalize();
    });
    findMarks = [];
  }

  function highlightRead(kw) {
    clearReadMarks();
    var root = $("#rtext");
    if (!root || !kw) return 0;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    var lowKw = kw.toLowerCase();
    nodes.forEach(function (node) {
      var text = node.nodeValue || "";
      var low = text.toLowerCase();
      if (low.indexOf(lowKw) < 0) return;      /* 与编辑器查找一致：不区分大小写 */
      var frag = document.createDocumentFragment();
      var start = 0;
      var idx = low.indexOf(lowKw);
      while (idx >= 0) {
        if (idx > start) frag.appendChild(document.createTextNode(text.slice(start, idx)));
        var m = document.createElement("mark");
        m.className = "find-hit";
        m.textContent = text.slice(idx, idx + kw.length);
        frag.appendChild(m);
        findMarks.push(m);
        start = idx + kw.length;
        idx = low.indexOf(lowKw, start);
      }
      if (start < text.length) frag.appendChild(document.createTextNode(text.slice(start)));
      if (node.parentNode) node.parentNode.replaceChild(frag, node);
    });
    return findMarks.length;
  }

  function readJump(dir) {
    var n = findMarks.length;
    if (!n) return;
    if (findIdx < 0) findIdx = dir > 0 ? 0 : n - 1;
    else findIdx = (findIdx + dir + n) % n;
    findMarks.forEach(function (m, i) { m.classList.toggle("cur", i === findIdx); });
    var mark = findMarks[findIdx];
    if (document.body.classList.contains("read-paged")) {
      /* 翻页模式是横向分栏 + transform：把命中处换算成第几列再翻过去 */
      var box = $("#rtext").getBoundingClientRect();
      var mb = mark.getBoundingClientRect();
      var x = mb.left - box.left + pageIdx * pageStep;
      var p = Math.max(0, Math.min(readPages - 1, Math.floor(x / Math.max(1, pageStep))));
      pageIdx = p;
      $("#rtext").style.transform = "translateX(" + (-pageIdx * pageStep) + "px)";
    } else {
      mark.scrollIntoView({ block: "center" });
    }
    paintFindCount();
  }

  /* ---------- 共用 ---------- */
  function paintFindCount() {
    var n = isReadMode() ? findMarks.length : findHits.length;
    var el = $("#fbCount");
    if (!el) return;
    if (!n) { el.textContent = "0 处"; return; }
    if (findIdx >= 0 && findIdx < n) el.textContent = (findIdx + 1) + " / " + n + " 处";
    else el.textContent = n + " 处";
  }

  function refreshFind() {
    if (!fbOpen) return;
    var kw = $("#fbFind").value.trim();
    findQuery = kw;
    findIdx = -1;
    if (isReadMode()) {
      findHits = [];
      findMarks = [];
      if (kw) highlightRead(kw);
    } else {
      findMarks = [];
      findHits = cmFindAll(kw);
      setCmQuery(kw);
    }
    paintFindCount();
  }

  /* ---------- 全库搜索（阅读模式） ---------- */
  function refreshLibraryFind() {
    var box = $("#fbResults");
    if (!box || !fbOpen) return;
    if (!window.WSAPI || !window.WSAPI.available) {
      box.innerHTML = '<div class="libempty">未连接本地服务，不能全库搜索</div>';
      box.hidden = false;
      return;
    }
    var kw = $("#fbFind").value.trim();
    var seq = ++libFindSeq;
    if (!kw) {
      box.hidden = true;
      box.innerHTML = "";
      libFindSel = -1;
      return;
    }
    var cur = (currentBook && currentBook.path) ? currentBook.path : "";
    window.WSAPI.searchLibrary(kw, cur).then(function (r) {
      if (seq !== libFindSeq) return;
      paintLibraryFind(r, kw);
    }).catch(function (err) {
      wsLog("app", err);
      if (seq !== libFindSeq) return;
      box.innerHTML = '<div class="libempty">搜索失败</div>';
      box.hidden = false;
    });
  }

  function paintLibraryFind(r, kw) {
    var box = $("#fbResults");
    if (!box) return;
    libFindSel = -1;
    if (!r || !r.ok) {
      box.innerHTML = '<div class="libempty">搜索失败</div>';
      box.hidden = false;
      return;
    }
    if (!r.items || !r.items.length) {
      box.innerHTML = '<div class="libempty">没有找到「' + esc(kw) + '」</div>';
      box.hidden = false;
      return;
    }
    var curTotal = Number(r.curTotal || 0), otherTotal = Number(r.otherTotal || 0);
    var curShown = r.items.filter(function (it) { return it.cur; }).length;
    var otherShown = r.items.length - curShown;
    var parts = [];
    if (curTotal > 0) parts.push("当前书 " + curTotal + " 处" +
      (curShown < curTotal ? "（显示前 " + curShown + " 条）" : ""));
    if (otherTotal > 0) parts.push("其他书 " + otherTotal + " 处" +
      (otherShown < otherTotal ? "（显示前 " + otherShown + " 条）" : ""));
    if (!parts.length) parts.push("命中 " + r.total + " 处");
    var head = '<div class="lh-head">' + parts.join(" · ") +
      (r.books && r.scanned < r.books
        ? " · 已扫 " + r.scanned + "/" + r.books + " 本" : "") + "</div>";
    box.innerHTML = head + r.items.map(function (it, i) {
      return '<button class="libhit" data-i="' + i + '">' +
        '<span class="lh-top"><b>' + esc(it.title) + '</b>' +
        (it.cur ? '<em class="lh-cur">当前书</em>' : "") +
        '<span>' + esc(it.chapter) + '</span></span>' +
        '<span class="lh-ctx">' + esc(it.before) + '<mark>' + esc(it.hit) + '</mark>' +
        esc(it.after) + '</span></button>';
    }).join("");
    box.hidden = false;
    var cnt = $("#fbCount");
    if (cnt) cnt.textContent = r.total ? (r.total + " 处") : "0 处";
    $$(".libhit", box).forEach(function (el, i) {
      el.addEventListener("click", function () {
        libFindSel = i;
        var it = r.items[i];
        if (!it) return;
        $("#fbFind").value = kw;
        findQuery = kw;
        pendingFindJump = true;
        openBook(it.id, it.index);
      });
    });
  }

  /* 全库结果键盘选择：↑↓ 移动高亮，Enter 打开选中项（还没选就第一条） */
  function moveLibraryFind(dir) {
    var box = $("#fbResults");
    if (!box) return;
    var list = $$(".libhit", box);
    if (!list.length) return;
    if (libFindSel < 0) libFindSel = dir > 0 ? 0 : list.length - 1;
    else libFindSel = (libFindSel + dir + list.length) % list.length;
    list.forEach(function (el, i) { el.classList.toggle("sel", i === libFindSel); });
    if (list[libFindSel].scrollIntoView) list[libFindSel].scrollIntoView({ block: "nearest" });
  }

  function openLibraryFind() {
    var box = $("#fbResults");
    if (!box) return;
    var list = $$(".libhit", box);
    if (!list.length) return;
    if (libFindSel < 0) libFindSel = 0;
    list.forEach(function (el, i) { el.classList.toggle("sel", i === libFindSel); });
    list[libFindSel].click();
  }

  function stepFind(dir) {
    if (!fbOpen) return;
    if (findScope === "library") {
      /* 全库模式下 ↑↓ 在结果列表里移动选择（Enter 打开） */
      moveLibraryFind(dir);
      return;
    }
    var kw = $("#fbFind").value.trim();
    if (kw !== findQuery) refreshFind();
    if (!kw) return;
    if (isReadMode()) readJump(dir); else cmJump(dir);
  }

  /* 替换：只有编辑器可写；阅读模式拒绝（不再假装改成功） */
  function replaceInActive(kw, to, all) {
    if (isReadMode()) {
      flashStatus("阅读模式只能帮你找内容，不能直接替换", "warn");
      return;
    }
    var v = currentCM();
    if (!v) return;
    var text = v.state.doc.toString();
    var low = text.toLowerCase();
    var needle = kw.toLowerCase();
    var hits = [];
    var p = low.indexOf(needle);
    while (p >= 0) {
      hits.push(p);
      p = low.indexOf(needle, p + Math.max(1, needle.length));
    }
    if (!hits.length) {
      flashStatus("没找到能替换的地方", "warn");
      return;
    }
    var changes = [];
    if (all) {
      hits.forEach(function (pos) { changes.push({ from: pos, to: pos + kw.length, insert: to }); });
    } else {
      /* 单处替换：优先替换当前停着的那一处；没跳转过就换第一处 */
      var at = -1;
      if (findIdx >= 0 && findIdx < findHits.length) {
        var pos = findHits[findIdx];
        if (pos >= 0 && pos + kw.length <= text.length && low.slice(pos, pos + kw.length) === needle) at = pos;
      }
      if (at < 0) at = hits[0];
      changes.push({ from: at, to: at + kw.length, insert: to });
    }
    v.dispatch({ changes: changes });
    refreshFind();
  }

  $("#btnFind").addEventListener("click", function () { fbOpen ? closeFind() : openFind(); });
  var btnFindRead = $("#btnFindRead");
  if (btnFindRead) btnFindRead.addEventListener("click", function () { fbOpen ? closeFind() : openFind(); });
  $("#fbClose").addEventListener("click", closeFind);
  $("#fbFind").addEventListener("input", function () {
    if (findTimer) clearTimeout(findTimer);
    findTimer = setTimeout(function () {
      findTimer = 0;
      if (findScope === "library") refreshLibraryFind();
      else refreshFind();
    }, 160);
  });
  if ($("#fbScopeChapter")) {
    $("#fbScopeChapter").addEventListener("click", function () { setFindScope("chapter"); });
  }
  if ($("#fbScopeLibrary")) {
    $("#fbScopeLibrary").addEventListener("click", function () { setFindScope("library"); });
  }
  $("#fbFind").addEventListener("keydown", function (e) {
    if (findScope === "library") {
      if (e.key === "Enter") { e.preventDefault(); openLibraryFind(); return; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        moveLibraryFind(e.key === "ArrowDown" ? 1 : -1);
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      stepFind(e.shiftKey ? -1 : 1);
    }
  });
  $("#fbNext").addEventListener("click", function () { stepFind(1); });
  $("#fbPrev").addEventListener("click", function () { stepFind(-1); });
  $("#fbReplaceOne").addEventListener("click", function () {
    var kw = $("#fbFind").value.trim();
    if (!kw) return;
    replaceInActive(kw, $("#fbReplace").value || "", false);      /* 允许替换为空（删除） */
  });
  $("#fbReplaceAll").addEventListener("click", function () {
    var kw = $("#fbFind").value.trim();
    if (!kw) return;
    replaceInActive(kw, $("#fbReplace").value || "", true);
  });

/* ===== src/app/06a-settings.js ===== */
  /* ---------- 设置 / 历史抽屉（共用遮罩） ---------- */
  var panelMask = $("#panelMask");
  var openDrawerEl = null;

  function openSideDrawer(el) {
    if (!el || openDrawerEl === el) return;
    if (openDrawerEl) closeSideDrawer();
    openDrawerEl = el;
    el.hidden = false;
    panelMask.hidden = false;
    requestAnimationFrame(function () {
      el.classList.add("open");
      panelMask.classList.add("show");
    });
  }
  function closeSideDrawer() {
    if (!openDrawerEl) return;
    var el = openDrawerEl;
    openDrawerEl = null;
    el.classList.remove("open");
    panelMask.classList.remove("show");
    setTimeout(function () {
      if (!openDrawerEl) {
        el.hidden = true;
        panelMask.hidden = true;
      }
    }, 300);
  }

  $("#btnTheme").addEventListener("click", function () { openSettings(); });
  window.__assistOpenHook = window.__assistOpenHook || {};
  window.__assistOpenHook.hist = function () { loadHistory(); };
  $("#btnHistory").addEventListener("click", function () {
    if (typeof assistToggle === "function") assistToggle("hist");
    else { openSideDrawer($("#historyDrawer")); loadHistory(); }
  });
  $$(".sd-close").forEach(function (b) {
    b.addEventListener("click", function () {
      if (typeof assistClose === "function") assistClose();
      closeSideDrawer();
    });
  });
  panelMask.addEventListener("click", closeSideDrawer);

  /* 设置：配色主题（15 套精选主题 + 旧版主题名兼容映射） */
  var THEME_ALIAS = { teapaper: "paper", teal: "ink", beacon: "ink", slate: "night", ember: "clay" };
  var THEMES = {
    night: { name: "暗夜", dark: true },
    ink: { name: "墨青", dark: true },
    violet: { name: "墨紫", dark: true },
    voyage: { name: "夜航", dark: true },
    clay: { name: "暖炭陶土", dark: true },
    velvet: { name: "酒红鎏金", dark: true },
    neon: { name: "霓虹酸橙", dark: true },
    prism: { name: "夜阑诸色", dark: true },
    mist: { name: "雾灰", dark: true },
    sage: { name: "青灰", dark: true },
    dusk: { name: "暮紫", dark: true },
    light: { name: "亮白", dark: false },
    paper: { name: "米黄", dark: false },
    parchment: { name: "羊皮", dark: false },
    celadon: { name: "青瓷松绿", dark: false }
  };

  function themeInfo(name) {
    if (THEMES[name]) return THEMES[name];
    if (typeof CUSTOM_THEMES === "object" && CUSTOM_THEMES && CUSTOM_THEMES[name]) return CUSTOM_THEMES[name];
    return null;
  }

  function clearThemeInlineVars() {
    if (typeof __themeInlineVars === "undefined" || !__themeInlineVars || !__themeInlineVars.length) return;
    __themeInlineVars.forEach(function (k) { document.body.style.removeProperty(k); });
    __themeInlineVars.length = 0;
  }

  function applyTheme(name) {
    if (THEME_ALIAS[name]) name = THEME_ALIAS[name];
    var info = themeInfo(name);
    if (!info) { name = "parchment"; info = THEMES[name]; }
    clearThemeInlineVars();
    if (!THEMES[name] && info.vars && typeof info.vars === "object") {
      /* 自定义主题：把派生好的变量写到 body 行内样式，盖过 01-base.css 默认的暗/亮变量 */
      Object.keys(info.vars).forEach(function (k) {
        if (!/^--[a-z0-9-]+$/.test(k)) return;
        document.body.style.setProperty(k, String(info.vars[k]));
        __themeInlineVars.push(k);
      });
    }
    document.body.dataset.theme = name;
    document.body.classList.toggle("dark", !!info.dark);
    $$("#themeGrid .theme-chip, #themeGridCustom .theme-chip").forEach(function (b) {
      b.classList.toggle("on", b.dataset.theme === name);
    });
    if (typeof applyBackground === "function") applyBackground(true);
  }

  $$("#themeGrid .theme-chip").forEach(function (b) {
    b.addEventListener("click", function () {
      applyTheme(b.dataset.theme);
      flashStatus("配色：" + THEMES[b.dataset.theme].name, "ok");
    });
  });

  /* 设置：自动保存间隔（滑块绑定在文件末尾统一处理） */

  /* 设置：启动行为 */
  $$("#segBoot .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#segBoot .seg-btn").forEach(function (x) { x.classList.toggle("on", x === b); });
      bootMode = b.dataset.boot || "restore";
      flashStatus(bootMode === "restore" ? "启动时恢复上次内容" : "启动时打开空白", "ok");
    });
  });

  /* 设置：字号 / 行宽（直接作用到日常与连载的正文区） */
  $("#setFontSize").addEventListener("input", function () {
    var v = this.value;
    $("#setFontSizeVal").textContent = v;
    $$(".editor").forEach(function (e) { e.style.fontSize = v + "px"; });
  });
  /* 每行字数：设置抽屉与阅读器顶栏共用同一个值 */
  function applyReadWidth(chars, silent) {
    chars = Math.max(24, Math.min(60, Number(chars) || 43));
    readLineWidthChars = chars;
    document.documentElement.style.setProperty("--read-width", Math.round(chars * readFontSize + 52) + "px");
    $$(".editor").forEach(function (e) { e.style.maxWidth = (chars * 18) + "px"; });
    /* 连载纸页宽度跟「每行字数」一起变（纸宽 = 文字列 + 左右页边距） */
    document.documentElement.style.setProperty("--paper-editor-w", (chars * 18) + "px");
    if ($("#setLineWidth")) {
      $("#setLineWidth").value = chars;
      $("#setLineWidthVal").textContent = chars;
    }
    if ($("#readLineWidth")) $("#readLineWidth").value = chars;
    if ($("#readLineWidthVal")) $("#readLineWidthVal").textContent = chars;
    if ($("#serialLineWidth")) $("#serialLineWidth").value = chars;
    try { localStorage.setItem("ws.lineWidth", String(chars)); } catch (e) { wsLog("app", e); }
    requestAnimationFrame(function () { if (typeof paginate === "function") paginate(); });
    if (!silent && typeof scheduleSaveSettings === "function") scheduleSaveSettings();
  }
  function applyReadFontSize(px, silent) {
    px = Math.max(14, Math.min(28, Number(px) || 20));
    readFontSize = px;
    document.documentElement.style.setProperty("--read-font-size", px + "px");
    if ($("#readFontSize")) $("#readFontSize").value = px;
    if ($("#readFontSizeVal")) $("#readFontSizeVal").textContent = px;
    applyReadWidth(readLineWidthChars, true);
    if (!silent && typeof scheduleSaveSettings === "function") scheduleSaveSettings();
  }
  if ($("#readFontSize")) {
    $("#readFontSize").addEventListener("input", function () { applyReadFontSize(this.value, false); });
  }
  if ($("#btnReadTypo") && $("#readTypoPop")) {
    $("#btnReadTypo").addEventListener("click", function (e) {
      e.stopPropagation();
      $("#readTypoPop").hidden = !$("#readTypoPop").hidden;
    });
    $("#readTypoPop").addEventListener("click", function (e) { e.stopPropagation(); });
    document.addEventListener("click", function () {
      if ($("#readTypoPop") && !$("#readTypoPop").hidden) $("#readTypoPop").hidden = true;
    });
  }
  $("#setLineWidth").addEventListener("input", function () { applyReadWidth(this.value); });
  if ($("#readLineWidth")) {
    $("#readLineWidth").addEventListener("input", function () { applyReadWidth(this.value); });
  }
  if ($("#serialLineWidth")) {
    $("#serialLineWidth").addEventListener("input", function () { applyReadWidth(this.value); });
  }

  /* 设置：阅读底色（与阅读器顶部三档联动） */
  $$("#segReadBg .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#segReadBg .seg-btn").forEach(function (x) { x.classList.toggle("on", x === b); });
      $("#readerView").dataset.bg = b.dataset.readbg;
      $$(".tbtn").forEach(function (x) { x.classList.toggle("on", x.dataset.bg === b.dataset.readbg); });
    });
  });

  /* 历史：接 /api/history 的真实快照（保存前的自动备份） */
  var histSel = null;

  function renderHistory(items) {
    var box = $("#histList");
    if (!box) return;
    if (!items || !items.length) {
      box.innerHTML = '<div class="hist-empty">还没有快照。保存一次后这里会出现历史版本。</div>';
      histSel = null;
      return;
    }
    box.innerHTML = items.map(function (it, i) {
      return '<button class="hist-item' + (i === 0 ? " on" : "") + '" data-name="' + it.name + '">' +
        "<b>" + it.mtime + "</b><span>" + (it.size / 1024).toFixed(1) + " KB</span></button>";
    }).join("");
    histSel = items[0].name;
  }

  function loadHistory() {
    var box = $("#histList");
    if (!window.WSAPI || !window.WSAPI.available) {
      if (box) box.innerHTML = '<div class="hist-empty">还没连上桌面服务，暂时读不到历史版本</div>';
      return;
    }
    if (box) box.innerHTML = '<div class="hist-empty">正在读取…</div>';
    window.WSAPI.history().then(function (r) {
      renderHistory(r && r.items);
    }).catch(function (e) {
      if (box) box.innerHTML = '<div class="hist-empty">读取失败：' + esc((e && e.message) || "") + "</div>";
    });
  }

  $("#histList").addEventListener("click", function (e) {
    var b = e.target.closest(".hist-item");
    if (!b) return;
    $$(".hist-item").forEach(function (x) { x.classList.toggle("on", x === b); });
    histSel = b.dataset.name;
  });

  /* ---------- 行级 Diff：前缀/后缀裁剪 + 有界 LCS ---------- */
  function computeLineDiff(oldText, newText) {
    var a = String(oldText || "").split(/\r?\n/);
    var b = String(newText || "").split(/\r?\n/);
    var pre = 0;
    while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
    var suf = 0;
    while (suf < (a.length - pre) && suf < (b.length - pre) &&
           a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;

    var out = [];
    for (var i = 0; i < pre; i++) out.push({ t: "eq", oldNo: i + 1, newNo: i + 1, text: a[i] });

    var ma = a.slice(pre, a.length - suf);
    var mb = b.slice(pre, b.length - suf);
    var m = ma.length, n = mb.length;

    if (m * n <= 250000) {
      var dp = new Array(m + 1);
      for (var r = 0; r <= m; r++) dp[r] = new Int32Array(n + 1);
      for (var r2 = m - 1; r2 >= 0; r2--) {
        for (var c = n - 1; c >= 0; c--) {
          dp[r2][c] = ma[r2] === mb[c]
            ? dp[r2 + 1][c + 1] + 1
            : Math.max(dp[r2 + 1][c], dp[r2][c + 1]);
        }
      }
      var x = 0, y = 0;
      while (x < m && y < n) {
        if (ma[x] === mb[y]) {
          out.push({ t: "eq", oldNo: pre + x + 1, newNo: pre + y + 1, text: ma[x] });
          x++; y++;
        } else if (dp[x + 1][y] >= dp[x][y + 1]) {
          out.push({ t: "del", oldNo: pre + x + 1, newNo: 0, text: ma[x] });
          x++;
        } else {
          out.push({ t: "add", oldNo: 0, newNo: pre + y + 1, text: mb[y] });
          y++;
        }
      }
      while (x < m) { out.push({ t: "del", oldNo: pre + x + 1, newNo: 0, text: ma[x] }); x++; }
      while (y < n) { out.push({ t: "add", oldNo: 0, newNo: pre + y + 1, text: mb[y] }); y++; }
    } else {
      for (var k = 0; k < m; k++) out.push({ t: "del", oldNo: pre + k + 1, newNo: 0, text: ma[k] });
      for (var l = 0; l < n; l++) out.push({ t: "add", oldNo: 0, newNo: pre + l + 1, text: mb[l] });
    }

    for (var s = 0; s < suf; s++) {
      var oi = a.length - suf + s;
      var ni = b.length - suf + s;
      out.push({ t: "eq", oldNo: oi + 1, newNo: ni + 1, text: a[oi] });
    }
    return out;
  }

  var diffLastRows = null;

  function renderDiffRows() {
    var body = $("#diffBody");
    if (!body || !diffLastRows) return;
    var only = $("#diffOnlyChanges") ? $("#diffOnlyChanges").checked : true;
    var rows = diffLastRows;
    var adds = 0, dels = 0;
    rows.forEach(function (r) { if (r.t === "add") adds++; else if (r.t === "del") dels++; });
    if ($("#diffStats")) {
      $("#diffStats").textContent = (!adds && !dels)
        ? "和你现在写的内容一模一样"
        : ("+" + adds + " 行新增 · -" + dels + " 行删除");
    }
    if (!adds && !dels && only) {
      body.innerHTML = '<div class="trash-empty">两个版本内容完全一致</div>';
      return;
    }

    var keep = new Array(rows.length);
    if (!only) {
      for (var i = 0; i < rows.length; i++) keep[i] = true;
    } else {
      for (var j = 0; j < rows.length; j++) {
        if (rows[j].t !== "eq") {
          for (var d = Math.max(0, j - 2); d <= Math.min(rows.length - 1, j + 2); d++) keep[d] = true;
        }
      }
    }

    function inlinePairHtml(oldStr, newStr) {
      var a = String(oldStr || ""), b = String(newStr || "");
      var pre = 0, minL = Math.min(a.length, b.length);
      while (pre < minL && a.charAt(pre) === b.charAt(pre)) pre++;
      var suf = 0;
      while (suf < minL - pre && a.charAt(a.length - 1 - suf) === b.charAt(b.length - 1 - suf)) suf++;
      var aMid = a.slice(pre, a.length - suf), bMid = b.slice(pre, b.length - suf);
      return {
        delHtml: esc(a.slice(0, pre)) + (aMid ? '<mark class="diff-char-del">' + esc(aMid) + "</mark>" : "") + esc(a.slice(a.length - suf)),
        addHtml: esc(b.slice(0, pre)) + (bMid ? '<mark class="diff-char-add">' + esc(bMid) + "</mark>" : "") + esc(b.slice(b.length - suf))
      };
    }

    var html = [];
    var skipped = false;
    for (var idx = 0; idx < rows.length; idx++) {
      if (!keep[idx]) {
        if (!skipped) {
          html.push('<div class="diff-sep">…… 相同内容已折叠 ……</div>');
          skipped = true;
        }
        continue;
      }
      skipped = false;
      var r = rows[idx];
      var nextR = (idx + 1 < rows.length) ? rows[idx + 1] : null;
      if (r.t === "del" && nextR && nextR.t === "add" && keep[idx + 1]) {
        var pair = inlinePairHtml(r.text, nextR.text);
        html.push('<div class="diff-line del"><span class="dn">' + (r.oldNo || "") + '</span><span class="ds">-</span><span class="dt">' + pair.delHtml + "</span></div>");
        html.push('<div class="diff-line add"><span class="dn">' + (nextR.newNo || "") + '</span><span class="ds">+</span><span class="dt">' + pair.addHtml + "</span></div>");
        idx++;
        continue;
      }
      var sig = r.t === "add" ? "+" : (r.t === "del" ? "-" : " ");
      var no = r.t === "add" ? r.newNo : r.oldNo;
      html.push('<div class="diff-line ' + r.t + '">' +
        '<span class="dn">' + (no || "") + '</span>' +
        '<span class="ds">' + sig + '</span>' +
        '<span class="dt">' + esc(r.text || " ") + '</span></div>');
      if (html.length >= 2500) {
        html.push('<div class="diff-sep">…… 差异过多，仅显示前 2500 行 ……</div>');
        break;
      }
    }
    body.innerHTML = html.join("");
  }

  if ($("#histDiffBtn")) {
    $("#histDiffBtn").addEventListener("click", function () {
      if (!histSel) { flashStatus("先点选一份历史版本吧", "warn"); return; }
      if (!window.WSAPI || !window.WSAPI.available) {
        flashStatus("还没连上桌面服务，暂时没法对比", "err");
        return;
      }
      window.WSAPI.historyContent(histSel).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "读取失败");
        var ed = cmDaily;
        var curText = ed ? ed.state.doc.toString() : "";
        diffLastRows = computeLineDiff(r.text, curText);
        if ($("#diffTitle")) $("#diffTitle").textContent = "版本对比 · " + histSel + " → 当前";
        renderDiffRows();
        if ($("#diffModal")) $("#diffModal").hidden = false;
      }).catch(function (e) { flashStatus("对比失败：" + e.message, "err"); });
    });
  }
  if ($("#diffOnlyChanges")) $("#diffOnlyChanges").addEventListener("change", renderDiffRows);
  if ($("#diffClose")) {
    $("#diffClose").addEventListener("click", function () {
      if ($("#diffModal")) $("#diffModal").hidden = true;
    });
  }
  if ($("#diffModal")) {
    $("#diffModal").addEventListener("click", function (e) {
      if (e.target === $("#diffModal")) $("#diffModal").hidden = true;
    });
  }
  if ($("#diffApply")) {
    $("#diffApply").addEventListener("click", function () {
      if ($("#diffModal")) $("#diffModal").hidden = true;
      if ($("#histRestore")) $("#histRestore").click();
    });
  }

  $("#histRestore").addEventListener("click", function () {
    if (!histSel) {
      flashStatus("先点选一份历史版本吧", "warn");
      return;
    }
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("还没连上桌面服务，暂时没法恢复", "err");
      return;
    }
    window.WSAPI.historyContent(histSel).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "读取失败");
      if (!cmDaily) return;
      setDocText(cmDaily, r.text);
      paintWordCount();
      markDirty();
      flashStatus("已恢复到编辑器 · " + r.chars.toLocaleString("zh-CN") + " 字 · 保存后生效", "ok");
      if (typeof assistClose === "function") assistClose();
      closeSideDrawer();
    }).catch(function (e) {
      flashStatus("恢复失败：" + e.message, "err");
    });
  });

  /* ---------- 专注模式 ---------- */
  function toggleFocus() {
    document.body.classList.toggle("focus");
    var on = document.body.classList.contains("focus");
    if ($("#btnFocus")) $("#btnFocus").classList.toggle("on", on);
    if ($("#stFocus")) $("#stFocus").classList.toggle("on", on);
  }
  $("#btnFocus").addEventListener("click", toggleFocus);
  if ($("#stFocus")) $("#stFocus").addEventListener("click", toggleFocus);
  $("#focusExit").addEventListener("click", toggleFocus);

  /* ---------- 快捷键补全 ---------- */
  document.addEventListener("keydown", function (e) {
    if (e.key === "F9") { e.preventDefault(); toggleFocus(); return; }
    if (e.ctrlKey && !e.shiftKey && (e.key === "f" || e.key === "F")) {
      e.preventDefault(); openFind(); return;
    }
    if (e.key === "Escape") {
      if (fbOpen) closeFind();
      if (openDrawerEl) closeSideDrawer();
      closeMenu();
    }
  });

/* ===== src/app/06b-settings.js ===== */

  /* ================================================================
     独立设置页（侧栏齿轮进入）：分类导航 / 搜索 / 恢复默认 / 自检
     保留原设置控件的 id，所有绑定照旧；这里只管页面切换与附加操作。
     ================================================================ */
  var settingsSection = "look";
  var settingsPrevTitle = "";
  var SETTING_DEFAULTS = {
    uiZoom: 100, railWidth: 184, theme: "parchment", fontSize: 18, lineWidth: 43,
    readBg: "night", notebookLines: true, pageAnim: 480,
    writeFont: "", readFont: "default",
    formatIndent: false, dividerStyle: "★   ★   ★",
    dailyGoal: 12000, boot: "restore", workshopName: "物语工坊", penName: "", autoSave: 1.5, statsIncludeSerial: true,
    bgImage: "", bgDim: 40, bgBlur: 0,
    defaultSaveDir: "", noDefaultDirTip: false,
    pubBallFloat: false
  };

  function settingsSectionEls() { return $$("#setContent .set-sec"); }

  function settingsGo(sec, silent) {
    var page = $("#view-settings");
    if (!page) return;
    var exists = settingsSectionEls().some(function (s) { return s.dataset.sec === sec; });
    if (!exists) sec = "look";
    settingsSection = sec;
    $$("#setNav .set-nav-item").forEach(function (b) {
      b.classList.toggle("on", b.dataset.sec === sec);
    });
    settingsSectionEls().forEach(function (s) {
      var on = s.dataset.sec === sec;
      s.hidden = false;
      s.classList.remove("active");
      if (on) {
        if (!silent) void s.offsetWidth;
        s.classList.add("active");
      }
    });
  }

  function openSettings() {
    var page = $("#view-settings");
    if (!page || settingsOpen) return;
    if (trashPageOpen) hideTrashPageSilently();
    if (openDrawerEl) closeSideDrawer();
    if (typeof closeFind === "function") closeFind();
    settingsOpen = true;
    settingsPrevTitle = $("#wintitle") ? $("#wintitle").textContent : "";
    document.body.classList.add("settings-open");
    var from = (views && views[current]) || null;
    if (window.ANIM && ANIM.switchView) ANIM.switchView(from, page);
    else { if (from) from.classList.remove("on"); page.classList.add("on"); }
    $$(".modeitem").forEach(function (b) { b.classList.remove("on"); });
    if ($("#btnTheme")) $("#btnTheme").classList.add("on");
    if ($("#wintitle")) $("#wintitle").textContent = "设置";
    var sr = $("#setSearch");
    if (sr && sr.value) { sr.value = ""; applySettingsSearch(""); }
    settingsGo(settingsSection, true);
    refreshSettingsInfo();
    runSelfcheck();
  }

  function closeSettings() {
    if (!settingsOpen) return;
    var page = $("#view-settings");
    settingsOpen = false;
    document.body.classList.remove("settings-open");
    if ($("#btnTheme")) $("#btnTheme").classList.remove("on");
    var to = (views && views[current]) || null;
    if (page && to && window.ANIM && ANIM.switchView) ANIM.switchView(page, to);
    else { if (page) page.classList.remove("on"); if (to) to.classList.add("on"); }
    $$(".modeitem").forEach(function (b) { b.classList.toggle("on", b.dataset.mode === current); });
    if ($("#wintitle")) {
      $("#wintitle").textContent = (settingsPrevTitle && settingsPrevTitle !== "设置")
        ? settingsPrevTitle : (titles[current] || "");
    }
  }

  function applySettingsSearch(q) {
    var content = $("#setContent");
    if (!content) return;
    var query = String(q || "").trim().toLowerCase();
    content.classList.toggle("searching", !!query);
    var any = false;
    settingsSectionEls().forEach(function (sec) {
      var rows = $$(".set-row", sec);
      var secHit = false;
      rows.forEach(function (row) {
        var hay = ((row.dataset.keywords || "") + " " + row.textContent).toLowerCase();
        var hit = !query || hay.indexOf(query) >= 0;
        row.hidden = !hit;
        if (hit && query) secHit = true;
      });
      if (query) {
        sec.hidden = !secHit;
        if (secHit) any = true;
      } else {
        sec.hidden = false;
      }
    });
    if ($("#setNoResult")) $("#setNoResult").hidden = !query || any;
  }

  function setRangeValue(id, val) {
    var el = $(id);
    if (!el) return;
    el.value = val;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function resetSetting(key) {
    switch (key) {
      case "uiZoom": setRangeValue("#setUiZoom", SETTING_DEFAULTS.uiZoom); break;
      case "railWidth": setRangeValue("#setRailWidth", SETTING_DEFAULTS.railWidth); break;
      case "theme": {
        var tb = $('#themeGrid .theme-chip[data-theme="parchment"]');
        if (tb) tb.click();
        break;
      }
      case "fontSize": setRangeValue("#setFontSize", SETTING_DEFAULTS.fontSize); break;
      case "writeFont": applyWriteFont("", false); break;
      case "readFont": applyReadFont("default", false); break;
      case "formatIndent": {
        formatIndent = false;
        var fi = $("#setFormatIndent");
        if (fi) fi.checked = false;
        break;
      }
      case "dividerStyle": {
        dividerStyle = SETTING_DEFAULTS.dividerStyle;
        if ($("#setDividerStyle")) $("#setDividerStyle").value = dividerStyle;
        if (typeof refreshDividerStyles === "function") refreshDividerStyles();
        break;
      }
      case "lineWidth": setRangeValue("#setLineWidth", SETTING_DEFAULTS.lineWidth); break;
      case "readBg": {
        var rb = $('#segReadBg .seg-btn[data-readbg="night"]');
        if (rb) rb.click();
        break;
      }
      case "notebookLines": {
        var nb = $("#setNotebookLines");
        if (nb) { nb.checked = true; nb.dispatchEvent(new Event("change", { bubbles: true })); }
        break;
      }
      case "pageAnim": setRangeValue("#setPageAnim", SETTING_DEFAULTS.pageAnim); break;
      case "autoSave": setRangeValue("#setAutoSave", SETTING_DEFAULTS.autoSave); break;
      case "dailyGoal": {
        var g = $("#setGoal");
        if (g) { g.value = String(SETTING_DEFAULTS.dailyGoal); g.dispatchEvent(new Event("change", { bubbles: true })); }
        break;
      }
      case "statsIncludeSerial": {
        statsIncludeSerial = true;
        var ss = $("#setStatsSerial");
        if (ss) ss.checked = true;
        break;
      }
      case "pubBallFloat": {
        pubBallFloat = false;
        document.body.classList.remove("pub-ball-float");
        var pb = $("#setPubBallFloat");
        if (pb) pb.checked = false;
        break;
      }
      case "boot": {
        var bb = $('#segBoot .seg-btn[data-boot="restore"]');
        if (bb) bb.click();
        break;
      }
      case "workshopName": {
        var w = $("#setWorkshopName");
        if (w) { w.value = SETTING_DEFAULTS.workshopName; w.dispatchEvent(new Event("input", { bubbles: true })); }
        break;
      }
      case "penName": {
        var pn = $("#setPenName");
        if (pn) { pn.value = ""; pn.dispatchEvent(new Event("input", { bubbles: true })); }
        break;
      }
      case "bgImage": {
        bgImage = "";
        applyBackground(true);
        break;
      }
      case "bgDim": setRangeValue("#setBgDim", SETTING_DEFAULTS.bgDim); break;
      case "bgBlur": setRangeValue("#setBgBlur", SETTING_DEFAULTS.bgBlur); break;
      case "defaultSaveDir": {
        defaultSaveDir = "";
        if (typeof paintDefaultSaveDir === "function") paintDefaultSaveDir();
        break;
      }
      case "noDefaultDirTip": {
        noDefaultDirTip = false;
        if (typeof paintDefaultSaveDir === "function") paintDefaultSaveDir();
        break;
      }
    }
    scheduleSaveSettings();
  }

  function resetAllSettings() {
    Object.keys(SETTING_DEFAULTS).forEach(function (k) { resetSetting(k); });
    if ($("#setSearch") && $("#setSearch").value) { $("#setSearch").value = ""; applySettingsSearch(""); }
  }

  function refreshSettingsInfo() {
    if (!window.WSAPI || !window.WSAPI.available) {
      if ($("#setDataDir")) $("#setDataDir").textContent = "浏览器模式：还没连上本地服务";
      if ($("#setWorkspaceDir")) $("#setWorkspaceDir").textContent = "浏览器模式：还没连上本地服务";
      return;
    }
    window.WSAPI.health().then(function (h) {
      if (!h) return;
      if ($("#setDataDir")) $("#setDataDir").textContent = h.data_dir || "未知";
      if ($("#setWorkspaceDir")) {
        $("#setWorkspaceDir").textContent = h.workspace
          ? (h.workspace + (h.doc_exists ? "" : "（还没有主稿，新建个标签就能开写）"))
          : "未知";
      }
    }).catch(wsCatch("app"));
  }

  function runSelfcheck() {
    var box = $("#selfcheckList");
    if (!box) return;
    if (!window.WSAPI || !window.WSAPI.available || !window.WSAPI.selfcheck) {
      box.innerHTML = '<div class="sc-empty">当前是浏览器预览模式，连上桌面端后就能自检了。</div>';
      return;
    }
    box.innerHTML = '<div class="sc-row" data-s="run"><span class="sc-dot"></span>' +
      '<span class="sc-name">检查中</span><span class="sc-body">正在读取环境信息…</span></div>';
    window.WSAPI.selfcheck().then(function (r) {
      var items = (r && r.items) || [];
      if (!items.length) { box.innerHTML = '<div class="sc-empty">没有可检查的项目</div>'; return; }
      box.innerHTML = items.map(function (it) {
        var st = it.status === "ok" ? "ok" : (it.status === "bad" ? "bad" : "skip");
        return '<div class="sc-row" data-s="' + st + '"><span class="sc-dot"></span>' +
          '<span class="sc-name">' + esc(it.label || "") + '</span>' +
          '<span class="sc-body"><b class="sc-label">' +
          (st === "ok" ? "正常" : (st === "bad" ? "异常" : "提示")) + '</b>' +
          '<span class="sc-detail">' + esc(it.detail || "") + '</span></span></div>';
      }).join("");
    }).catch(function (e) {
      box.innerHTML = '<div class="sc-empty">自检失败：' + esc((e && e.message) || "") + '</div>';
    });
  }

  (function bindSettingsPage() {
    var closeBtn = $("#settingsClose");
    if (closeBtn) closeBtn.addEventListener("click", closeSettings);

    $$("#setNav .set-nav-item").forEach(function (b) {
      b.addEventListener("click", function () {
        var sr = $("#setSearch");
        if (sr && sr.value) { sr.value = ""; applySettingsSearch(""); }
        settingsGo(b.dataset.sec, false);
      });
    });

    var sr = $("#setSearch");
    if (sr) {
      sr.addEventListener("input", function () { applySettingsSearch(this.value); });
      sr.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          e.preventDefault();
          if (this.value) { this.value = ""; applySettingsSearch(""); }
          else closeSettings();
        }
      });
    }

    $$(".set-reset[data-reset-btn]").forEach(function (b) {
      b.addEventListener("click", function () {
        resetSetting(b.dataset.resetBtn);
        b.classList.remove("flash");
        void b.offsetWidth;
        b.classList.add("flash");
        flashStatus("已恢复默认", "ok");
      });
    });

    var resetAll = $("#settingsResetAll");
    if (resetAll) resetAll.addEventListener("click", function () {
      askConfirm("恢复全部默认设置", "配色、字号、字数、自动保存、工坊名和笔名都会还原回默认，不过你的稿子和设定完全不受影响")
        .then(function (yes) { if (yes) { resetAllSettings(); flashStatus("所有设置都还原回默认了", "ok"); } });
    });

    var pickBg = $("#btnPickBg");
    if (pickBg) pickBg.addEventListener("click", function () {
      var f = $("#setBgFile");
      if (f) { f.value = ""; f.click(); }
    });
    var bgFile = $("#setBgFile");
    if (bgFile) bgFile.addEventListener("change", function () {
      var file = this.files && this.files[0];
      if (!file) return;
      var input = this;
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var maxW = 1600;
          var scale = Math.min(1, maxW / Math.max(1, img.width));
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          var c = document.createElement("canvas");
          c.width = w; c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          var data = "";
          try { data = c.toDataURL("image/jpeg", 0.82); } catch (e) { wsLog("app", e); }
          if (!data) { flashStatus("图片处理失败", "warn"); return; }
          bgImage = data;
          applyBackground(false);
          scheduleSaveSettings();
          flashStatus("已设置背景图", "ok");
        };
        img.onerror = function () { flashStatus("这张图片的格式暂时不支持", "warn"); };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
      input.value = "";
    });
    var clearBg = $("#btnClearBg");
    if (clearBg) clearBg.addEventListener("click", function () {
      bgImage = "";
      applyBackground(false);
      scheduleSaveSettings();
      flashStatus("已清除背景图", "ok");
    });
    var bgDimEl = $("#setBgDim");
    if (bgDimEl) bgDimEl.addEventListener("input", function () {
      bgDim = Math.max(0, Math.min(80, Math.round(Number(this.value) || 0)));
      if ($("#setBgDimVal")) $("#setBgDimVal").textContent = bgDim + "%";
      applyBackground(true);
      scheduleSaveSettings();
    });
    var bgBlurEl = $("#setBgBlur");
    if (bgBlurEl) bgBlurEl.addEventListener("input", function () {
      bgBlur = Math.max(0, Math.min(24, Math.round(Number(this.value) || 0)));
      if ($("#setBgBlurVal")) $("#setBgBlurVal").textContent = bgBlur + "px";
      applyBackground(true);
      scheduleSaveSettings();
    });

    function applyDefaultDirPick(dir) {
      defaultSaveDir = String(dir || "").trim();
      if (typeof paintDefaultSaveDir === "function") paintDefaultSaveDir();
      scheduleSaveSettings();
      flashStatus(defaultSaveDir ? ("默认保存文件夹：" + defaultSaveDir) : "已清除默认保存文件夹", "ok");
    }
    function pickDefaultDirByInput() {
      askText("默认保存文件夹（完整路径）", defaultSaveDir || "", true).then(function (v) {
        if (v === null) return;
        applyDefaultDirPick(v);
      });
    }
    var pickDefDir = $("#btnPickDefaultDir");
    if (pickDefDir) pickDefDir.addEventListener("click", function () {
      if (window.pywebview && window.pywebview.api && window.pywebview.api.pick_folder) {
        window.pywebview.api.pick_folder().then(function (d) {
          if (d) applyDefaultDirPick(d);
        }).catch(function () { pickDefaultDirByInput(); });
      } else {
        pickDefaultDirByInput();
      }
    });
    var clearDefDir = $("#btnClearDefaultDir");
    if (clearDefDir) clearDefDir.addEventListener("click", function () { applyDefaultDirPick(""); });
    var tipCb = $("#setNoDefaultDirTip");
    if (tipCb) tipCb.addEventListener("change", function () {
      noDefaultDirTip = !!this.checked;
      scheduleSaveSettings();
      flashStatus(noDefaultDirTip ? "已关闭默认文件夹询问" : "会继续询问默认文件夹", "ok");
    });

    var statsCb = $("#setStatsSerial");
    if (statsCb) statsCb.addEventListener("change", function () {
      statsIncludeSerial = !!this.checked;
      scheduleSaveSettings();
      flashStatus(statsIncludeSerial ? "每日字数已计入连载章节" : "每日字数只统计日常", "ok");
    });

    var pubBallCb = $("#setPubBallFloat");
    if (pubBallCb) pubBallCb.addEventListener("change", function () {
      pubBallFloat = !!this.checked;
      document.body.classList.toggle("pub-ball-float", pubBallFloat);
      scheduleSaveSettings();
      flashStatus(pubBallFloat ? "发布页悬浮球已打开（连载项目库右下角）" : "发布页悬浮球已收起（用项目库顶部「发布页」）", "ok");
    });

    var dvInp = $("#setDividerStyle");
    if (dvInp) dvInp.addEventListener("input", function () {
      dividerStyle = String(this.value || "").trim() || SETTING_DEFAULTS.dividerStyle;
      if (typeof refreshDividerStyles === "function") refreshDividerStyles();
    });
    var fmtIndentCb = $("#setFormatIndent");
    if (fmtIndentCb) fmtIndentCb.addEventListener("change", function () {
      formatIndent = !!this.checked;
      scheduleSaveSettings();
      flashStatus(formatIndent ? "排版会加首行缩进两格" : "排版不加首行缩进", "ok");
    });

    var sc = $("#btnSelfcheck");
    if (sc) sc.addEventListener("click", runSelfcheck);
    var od = $("#btnOpenDataFolder");
    if (od) od.addEventListener("click", function () {
      if (window.WSAPI && window.WSAPI.openFolder) {
        window.WSAPI.openFolder("data").catch(wsCatch("app"));
      } else flashStatus("还没连上桌面服务", "warn");
    });
    var ow = $("#btnOpenWorkspaceFolder");
    if (ow) ow.addEventListener("click", function () {
      if (window.WSAPI && window.WSAPI.openFolder) {
        window.WSAPI.openFolder("workspace").catch(wsCatch("app"));
      } else flashStatus("还没连上桌面服务", "warn");
    });

    var ba = $("#btnBackupAll");
    if (ba) ba.addEventListener("click", function () {
      if (!window.WSAPI || !window.WSAPI.backupAll) { flashStatus("还没连上桌面服务", "warn"); return; }
      flashStatus("正在备份全部数据…", "warn");
      window.WSAPI.backupAll().then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "备份失败");
        var info = "已备份 " + r.files + " 个文件（" + Math.max(1, Math.round((r.bytes || 0) / 1024)) + " KB）：" + r.path;
        if ($("#backupInfo")) $("#backupInfo").textContent = info;
        flashStatus("已备份全部数据：" + r.path, "ok");
      }).catch(function (e) { flashStatus("备份失败：" + e.message, "err"); });
    });

    var br = $("#btnRestoreAll");
    if (br) br.addEventListener("click", function () {
      if (!window.WSAPI || !window.WSAPI.backupRestore) { flashStatus("还没连上桌面服务", "warn"); return; }
      function go(path) {
        if (!path) return;
        askConfirm("从备份恢复？", "这会用备份覆盖现在的设置、书库、设定、稿子和音乐偏好；别担心，动手前会先帮你备份一份当前的", { danger: true, okLabel: "恢复" }).then(function (ok) {
          if (!ok) return;
          flashStatus("正在恢复备份…", "warn");
          window.WSAPI.backupRestore(path).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "恢复失败");
            flashStatus("已恢复 " + (r.restored || []).length + " 项，页面即将重新载入…", "ok");
            setTimeout(function () { location.reload(); }, 900);
          }).catch(function (e) { flashStatus("恢复失败：" + e.message, "err"); });
        });
      }
      if (window.pywebview && window.pywebview.api && window.pywebview.api.pick_backup) {
        window.pywebview.api.pick_backup().then(go);
      } else {
        askText("贴一下备份 ZIP 的路径", "", false).then(function (v) { if (v) go(String(v).trim()); });
      }
    });
  })();

  /* 关于页 · 反馈邮箱：点一下把邮箱复制走 */
  var copyMailBtn = $("#btnCopyMail");
  if (copyMailBtn) copyMailBtn.addEventListener("click", function () {
    var mail = ($("#aboutMail") || {}).textContent || "";
    var done = function () { flashStatus("邮箱已复制：" + mail, "ok"); };
    var fallbackCopy = function () {
      var ta = document.createElement("textarea");
      ta.value = mail;
      ta.style.cssText = "position:fixed;left:-9999px;top:0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { flashStatus("没能自动复制，直接选中邮箱就行", "warn"); }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(mail).then(done).catch(fallbackCopy);
    } else fallbackCopy();
  });

  /* 关于页 · 赞赏码：默认模糊，点一下看清，再点一下糊回去 */
  $$("#aboutDonate .donate-card").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var on = btn.classList.toggle("clear");
      var hint = btn.querySelector(".donate-hint");
      if (hint) hint.textContent = on ? "点一下糊回去" : "点一下看清";
    });
  });

  /* ================================================================
     回收站页（侧栏「设置」下面）：只收连载章节
     项目里删掉的章节先待在项目自己的「回收」目录，这里集中列出来，
     可以还原、彻底删除，或清空某个项目的回收站。
     ================================================================ */
  var trashPageOpen = false;
  var trashPageData = [];

  function hideTrashPageSilently() {
    if (!trashPageOpen) return;
    trashPageOpen = false;
    document.body.classList.remove("trash-open");
    if ($("#btnRecycle")) $("#btnRecycle").classList.remove("on");
    var tp = $("#view-trash");
    if (tp) tp.classList.remove("on");
  }

  function hideSettingsSilently() {
    if (!settingsOpen) return;
    settingsOpen = false;
    document.body.classList.remove("settings-open");
    if ($("#btnTheme")) $("#btnTheme").classList.remove("on");
    var sp = $("#view-settings");
    if (sp) sp.classList.remove("on");
  }

  function trashPageRender() {
    var box = $("#trashPageBody");
    if (!box) return;
    var groups = [];
    trashPageData.forEach(function (g) { if (g.items && g.items.length) groups.push(g); });
    var total = 0;
    groups.forEach(function (g) { total += g.items.length; });
    var info = $("#trashPageInfo");
    if (info) info.textContent = total ? "共 " + total + " 个已删章节" : "回收站是空的";
    if (!total) {
      box.innerHTML =
        '<div class="trash-empty">还没有删掉的章节。<br>在连载里删章时会先放进项目自己的「回收」目录，随时能来这里找回。</div>';
      return;
    }
    var html = "";
    groups.forEach(function (g) {
      html += '<div class="trash-group">' +
        '<div class="trash-group-head">' +
        '<b>' + esc(g.title || "未命名项目") + '</b>' +
        '<span class="trash-group-n">' + g.items.length + ' 个已删章节</span>' +
        '<button class="btn ghost danger" data-tclear="' + esc(g.dir) + '">清空这个项目的回收站</button>' +
        '</div>' +
        '<div class="trash-list">';
      g.items.forEach(function (it) {
        var kb = Math.max(1, Math.round((Number(it.size) || 0) / 1024));
        html += '<div class="trash-item" data-tdir="' + esc(g.dir) + '" data-tfile="' + esc(it.file) + '">' +
          '<div class="trash-meta"><b>' + esc(it.name || it.file) + '</b>' +
          '<span>' + esc(it.mtime || "") + ' · ' + kb + ' KB</span></div>' +
          '<div class="trash-ops">' +
          '<button class="btn ghost" data-tact="restore">还原</button>' +
          '<button class="btn ghost danger" data-tact="purge">彻底删除</button>' +
          '</div></div>';
      });
      html += '</div></div>';
    });
    box.innerHTML = html;
  }

  var trashLoadSeq = 0;   /* 回收站页加载序号：晚到的旧响应一律丢弃 */
  function loadTrashPage() {
    var box = $("#trashPageBody");
    if (!box) return;
    if (!window.WSAPI || !window.WSAPI.available) {
      box.innerHTML = '<div class="trash-empty">浏览器模式读不到本地项目，回收站看不到内容</div>';
      if ($("#trashPageInfo")) $("#trashPageInfo").textContent = "";
      return;
    }
    var seq = ++trashLoadSeq;
    box.innerHTML = '<div class="trash-empty">正在读取回收站…</div>';
    window.WSAPI.projects().then(function (r) {
      if (seq !== trashLoadSeq) return;
      var list = (r && r.items) || [];
      if (!list.length) { trashPageData = []; trashPageRender(); return; }
      return Promise.all(list.map(function (p) {
        return window.WSAPI.projectTrash(p.dir).then(function (t) {
          return { dir: p.dir, title: p.title || "", items: (t && t.items) || [] };
        }).catch(function () {
          return { dir: p.dir, title: p.title || "", items: [] };
        });
      })).then(function (groups) {
        if (seq !== trashLoadSeq) return;
        trashPageData = groups;
        trashPageRender();
      });
    }).catch(function (e) {
      if (seq !== trashLoadSeq) return;
      box.innerHTML = '<div class="trash-empty">读取失败：' + esc((e && e.message) || "") + '</div>';
    });
  }

  function openTrashPage() {
    var page = $("#view-trash");
    if (!page || trashPageOpen) return;
    if (settingsOpen) hideSettingsSilently();
    if (openDrawerEl) closeSideDrawer();
    if (typeof closeFind === "function") closeFind();
    var from = (views && views[current]) || null;
    trashPageOpen = true;
    document.body.classList.add("trash-open");
    if (window.ANIM && ANIM.switchView) ANIM.switchView(from, page);
    else { if (from) from.classList.remove("on"); page.classList.add("on"); }
    $$(".modeitem").forEach(function (b) { b.classList.remove("on"); });
    if ($("#btnRecycle")) $("#btnRecycle").classList.add("on");
    if ($("#wintitle")) $("#wintitle").textContent = "回收站";
    loadTrashPage();
  }

  function closeTrashPage() {
    if (!trashPageOpen) return;
    var page = $("#view-trash");
    trashPageOpen = false;
    document.body.classList.remove("trash-open");
    if ($("#btnRecycle")) $("#btnRecycle").classList.remove("on");
    var to = (views && views[current]) || null;
    if (page && to && window.ANIM && ANIM.switchView) ANIM.switchView(page, to);
    else { if (page) page.classList.remove("on"); if (to) to.classList.add("on"); }
    $$(".modeitem").forEach(function (b) { b.classList.toggle("on", b.dataset.mode === current); });
    if ($("#wintitle")) $("#wintitle").textContent = titles[current] || "";
  }

  (function () {
    var btn = $("#btnRecycle");
    if (btn) btn.addEventListener("click", function () {
      if (trashPageOpen) closeTrashPage(); else openTrashPage();
    });
    var closeBtn = $("#trashPageClose");
    if (closeBtn) closeBtn.addEventListener("click", closeTrashPage);
    var reloadBtn = $("#trashReload");
    if (reloadBtn) reloadBtn.addEventListener("click", function () { loadTrashPage(); });
    var box = $("#trashPageBody");
    if (box) box.addEventListener("click", function (e) {
      var clearBtn = e.target.closest("[data-tclear]");
      if (clearBtn) {
        var cd = clearBtn.getAttribute("data-tclear");
        askConfirm("清空这个项目的回收站？", "里面这些已删章节都会被彻底删掉，以后找不回了", { danger: true, hold: true, okLabel: "清空" }).then(function (ok) {
          if (!ok) return;
          window.WSAPI.projectTrashPurge(cd, "", true).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "清空失败");
            flashStatus("回收站已清空", "ok");
            loadTrashPage();
          }).catch(function (err) { flashStatus("清空失败：" + err.message, "err"); });
        });
        return;
      }
      var actBtn = e.target.closest("[data-tact]");
      if (!actBtn) return;
      var item = actBtn.closest(".trash-item");
      if (!item) return;
      var dir = item.getAttribute("data-tdir");
      var file = item.getAttribute("data-tfile");
      if (actBtn.getAttribute("data-tact") === "restore") {
        window.WSAPI.projectTrashRestore(dir, file).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "还原失败");
          flashStatus("已还原到项目章节末尾", "ok");
          /* 还原的正好是当前开着的项目：把连载里的章节列表也刷新一下 */
          if (typeof reloadSerialChapters === "function" && serialProject && serialProject.dir === dir) {
            reloadSerialChapters(serialChapter || 0);
          }
          loadTrashPage();
        }).catch(function (err) { flashStatus("还原失败：" + err.message, "err"); });
      } else {
        askConfirm("彻底删除这份章节备份？", "删完就找不回来了", { danger: true, hold: true, okLabel: "删除" }).then(function (ok) {
          if (!ok) return;
          window.WSAPI.projectTrashPurge(dir, file).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "彻底删除失败");
            flashStatus("已彻底删除", "ok");
            loadTrashPage();
          }).catch(function (err) { flashStatus("彻底删除失败：" + err.message, "err"); });
        });
      }
    });
  })();

/* ===== src/app/07-daily-files.js ===== */
  /* ================================================================
     编辑器工具栏：撤销 / 重做 / 保存 / 文件菜单（新建、打开、另存为、导出、最近）
     原型阶段只做界面与状态反馈，不读写真实文件。
     ================================================================ */
  function fileMenuItems() {
    return [
      { label: "新建文件", hint: "Ctrl+N", act: function () {
          addTab("未命名 " + $$("#view-daily .tab").length + ".txt");
          flashStatus("新建文件", "ok");
        } },
      { label: "打开…", hint: "Ctrl+O", act: function () { openFileDialog("open"); } },
      { label: "保存", hint: "Ctrl+S", act: function () { saveNow(); } },
      { label: "另存为…", hint: "Ctrl+Shift+S",
        act: function () { openFileDialog("saveas"); } }
    ];
  }

  $$("#btnFileMenu, .js-filemenu").forEach(function (b) {
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      if (menuIsOpen()) { closeMenu(); return; }
      openMenu(fileMenuItems(), { anchor: b, placement: "up" });
    });
  });

  /* ---------- 保存串行化 + 失败重试 ----------
     同一时刻只允许一个保存请求在飞；在飞期间的保存请求只记一个标记，
     等它回来再用最新内容存一次 —— 避免两次 fetch 乱序把新内容盖回旧内容。
     失败时保留 dirty（未保存状态），5 秒后自动重试。 */
  var saveInFlight = null;
  var saveQueued = false;
  var saveWaiters = [];
  var saveRetryTimer = 0;
  var SAVE_RETRY_MS = 5000;

  function clearSaveRetry() {
    clearTimeout(saveRetryTimer);
    saveRetryTimer = 0;
  }

  function scheduleSaveRetry() {
    clearSaveRetry();
    saveRetryTimer = setTimeout(function () {
      saveRetryTimer = 0;
      if (dirty) saveNow(true);
    }, SAVE_RETRY_MS);
  }

  function onSaveFailed(msg) {
    setSaveState("保存失败 · 稍后重试");
    if (window.osd) window.osd("这次没存上，过几秒会再帮你试一次");
    flashStatus("保存失败：" + (msg || "未知错误") + "（5 秒后自动重试）", "err");
    scheduleSaveRetry();
  }

  function flushSaveWaiters() {
    var w = saveWaiters;
    saveWaiters = [];
    w.forEach(function (fn) { fn(); });
  }

  /* 外面调用的保存入口：串行排队，返回的 Promise 在「最新一版已经发出并落盘」后 resolve */
  function saveNow(auto) {
    if (saveInFlight) {
      saveQueued = true;
      return new Promise(function (resolve) { saveWaiters.push(resolve); });
    }
    var p;
    try {
      p = doSave(auto);
    } catch (e) {
      onSaveFailed((e && e.message) || String(e));
      p = Promise.resolve();
    }
    function loop() {
      return Promise.resolve(p).catch(function () { /* 错误已在内部处理 */ })
        .then(function () {
          if (saveQueued) {
            saveQueued = false;
            if (dirty) { p = doSave(true); return loop(); }
          }
          saveInFlight = null;
          flushSaveWaiters();
        });
    }
    saveInFlight = loop();
    return saveInFlight;
  }

  /* 状态栏反馈 */
  function doSave(auto) {
    if (!auto) flashStatus("保存中…", "warn");
    var rev = editRev;      /* 本次要保存的修订号：回包时若 editRev 已经更大，说明期间又改了，不能清 dirty */

    /* 连载模式：写当前项目的章节文件 */
    if (document.body.dataset.mode === "serial" && serialProject && serialProject.dir &&
        cmSerial && window.WSAPI && window.WSAPI.available) {
      var stext = cmSerial.state.doc.toString();
      var sProj = serialProject, sCh = serialChapter;
      var sStyles = (typeof serialStyleData === "function") ? serialStyleData() : [];
      return window.WSAPI.saveChapter(sProj.dir, sCh, stext, sStyles).then(function (r) {
        if (!r || !r.ok) { onSaveFailed((r && r.error) || "未知错误"); return; }
        if (serialProject !== sProj || serialChapter !== sCh) return;   /* 已经切到别的章 / 项目：旧回包不动当前界面 */
        if (editRev !== rev) { setSaveState("未保存"); return; }        /* 保存期间又有新改动：留给下一轮保存 */
        dirty = false;
        clearAutosave();
        clearSaveRetry();
        setSaveState("已保存 " + r.time);
        loadStats();
        var newChars = (stext || "").replace(/\s/g, "").length;
        if (typeof paintSerialGauge === "function") paintSerialGauge(newChars);
        if (sProj) {
          var oldChars = Number(serialChapterChars) || 0;
          if (oldChars === 0 && newChars > 0) sProj.done = Math.min(Number(sProj.ch) || 1, (Number(sProj.done) || 0) + 1);
          sProj.chars = Math.max(0, (Number(sProj.chars) || 0) + (newChars - oldChars));
          sProj.words = fmtWords(sProj.chars);
          serialChapterChars = newChars;
          if ($("#wbMeta")) $("#wbMeta").textContent = "已写 " + sProj.done + "/" + sProj.ch + " 章 · " + sProj.words + " 字";
          if ($("#serialBookSub")) $("#serialBookSub").textContent = sProj.ch + " 章 · " + sProj.words + " 字";
          if ($("#serialBarFill")) $("#serialBarFill").style.width = (sProj.ch ? Math.round((sProj.done / sProj.ch) * 100) : 0) + "%";
          if ($("#serialBarText")) $("#serialBarText").textContent = sProj.done + " / " + sProj.ch;
        }
        flashStatus(
          (auto ? "自动保存 · " : "已保存 · ") + r.time +
          " · " + r.chars.toLocaleString("zh-CN") + " 字", "ok");
      }).catch(function (e) {
        onSaveFailed(e && e.message);
      });
    }

    var text = cmDaily ? cmDaily.state.doc.toString() : "";

    /* 新建的空白标签还没有对应文件：别把内容写进别的稿子 */
    if (window.WSAPI && window.WSAPI.available && !currentDoc) {
      setSaveState("未保存");
      if (defaultSaveDir) {
        /* 已设置默认保存文件夹：直接保存到默认目录（重名自动加序号，不覆盖已有文件） */
        return saveToDefaultDir(text, rev);
      }
      if (!auto) {
        flashStatus("这一篇还没存到本地呢，先另存为吧", "warn");
        if (window.osd) window.osd("选个保存位置");
        openFileDialog("saveas");
      }
      return Promise.resolve();
    }

    /* 有本地服务就写回真实文件（原子写 + 自动备份） */
    if (window.WSAPI && window.WSAPI.available && currentDoc) {
      var saveDoc = currentDoc;
      return window.WSAPI.save(saveDoc, text).then(function (r) {
        if (!r || !r.ok) { onSaveFailed((r && r.error) || "未知错误"); return; }
        if (document.body.dataset.mode === "serial" || currentDoc !== saveDoc) return;  /* 已切走：旧回包不动当前状态 */
        if (editRev !== rev) { setSaveState("未保存"); return; }   /* 保存期间又有新改动 */
        dirty = false;
        clearAutosave();
        clearSaveRetry();
        if (r.skipped) {
          setSaveState("已保存（无变化）");
          if (!auto) flashStatus("和上次一样，不用重复写盘", "ok");
          return;
        }
        setSaveState("已保存 " + r.time);
        $("#stRight").textContent = r.time;
        loadStats();               /* 今日字数实时刷新 */
        flashStatus(
          (auto ? "自动保存 · " : "已保存 · ") + r.time +
          " · " + r.chars.toLocaleString("zh-CN") + " 字", "ok");
      }).catch(function (e) {
        onSaveFailed(e && e.message);
      });
    }

    /* 浏览器模式：退回 localStorage */
    return new Promise(function (resolve) {
      setTimeout(function () {
        try {
          if (cmDaily) localStorage.setItem("mn.doc.daily", text);
          if (cmSerial) localStorage.setItem("mn.doc.serial", cmSerial.state.doc.toString());
        } catch (e) { /* 隐私模式等场景静默 */ }
        if (editRev === rev) {
          dirty = false;
          clearAutosave();
          clearSaveRetry();
          setSaveState("已保存（本地）");
        }
        if (!auto) flashStatus("已保存（浏览器本地）", "ok");
        resolve();
      }, 300);
    });
  }

  /* 撤销 / 重做：接到 CodeMirror 的命令上 */
  $$("#btnUndo, .js-undo").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = currentCM();
      if (v && window.CM6) { window.CM6.undo(v); v.focus(); paintWordCount(); }
      flashStatus("已撤销", "ok");
    });
  });
  $$("#btnRedo, .js-redo").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = currentCM();
      if (v && window.CM6) { window.CM6.redo(v); v.focus(); paintWordCount(); }
      flashStatus("已重做", "ok");
    });
  });
  $$("#btnSave, .js-save").forEach(function (b) {
    /* 注意包一层：直接把 saveNow 当监听器会把 MouseEvent 当成 auto 参数（truthy），
       导致未落盘标签点保存按钮时不会弹另存为、状态也显示成「自动保存」 */
    b.addEventListener("click", function () { saveNow(); });
  });

  /* 另存为：桌面壳走原生保存对话框，浏览器 / --serve-only 退回手输路径 */
  var fd = $("#fileDialog");
  var fdMode = "open";

  function currentTabName() {
    var cur = $("#view-daily .tab.on");
    return cur ? cur.textContent.replace("×", "").trim() : "";
  }

  /* ---------- 默认保存文件夹：提示弹窗 + 保存到默认目录 ---------- */
  var ddCloseTimer = 0;

  function showDefaultDirPrompt(dir) {
    var m = $("#defaultDirModal");
    if (!m || !dir) return;
    m.dataset.dir = dir;
    var pth = $("#ddPath");
    if (pth) pth.textContent = dir;
    var cb = $("#ddNever");
    if (cb) cb.checked = false;
    clearTimeout(ddCloseTimer);
    m.classList.remove("out");
    m.hidden = false;
  }

  function hideDefaultDirPrompt(instant) {
    var m = $("#defaultDirModal");
    if (!m || m.hidden) return;
    if (instant || (window.ANIM && ANIM.reduced && ANIM.reduced())) {
      m.hidden = true;
      m.classList.remove("out");
      return;
    }
    m.classList.add("out");
    clearTimeout(ddCloseTimer);
    ddCloseTimer = setTimeout(function () {
      if (m.classList.contains("out")) { m.hidden = true; m.classList.remove("out"); }
    }, 180);
  }

  function dismissDefaultDir() {
    var cb = $("#ddNever");
    if (cb && cb.checked) {
      noDefaultDirTip = true;
      if (typeof paintDefaultSaveDir === "function") paintDefaultSaveDir();
      if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
    }
    hideDefaultDirPrompt();
  }

  function acceptDefaultDir() {
    var m = $("#defaultDirModal");
    var dir = m && m.dataset.dir ? m.dataset.dir : "";
    var cb = $("#ddNever");
    if (dir) defaultSaveDir = dir;
    if (cb && cb.checked) noDefaultDirTip = true;
    if (typeof paintDefaultSaveDir === "function") paintDefaultSaveDir();
    hideDefaultDirPrompt();
    if (typeof saveSettings === "function") saveSettings();
    else if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
    flashStatus(dir ? ("已把「" + dir + "」设为默认保存文件夹") : "已关闭", "ok");
  }

  if ($("#ddOk")) $("#ddOk").addEventListener("click", acceptDefaultDir);
  if ($("#ddLater")) $("#ddLater").addEventListener("click", dismissDefaultDir);
  if ($("#defaultDirModal")) $("#defaultDirModal").addEventListener("click", function (e) {
    if (e.target === this) dismissDefaultDir();
  });

  function parentDirOf(path) {
    var s = String(path || "").replace(/[\\/]+$/, "");
    var i = Math.max(s.lastIndexOf("\\"), s.lastIndexOf("/"));
    return i > 0 ? s.slice(0, i) : "";
  }

  function maybePromptDefaultDir(savedPath) {
    if (defaultSaveDir || noDefaultDirTip) return;
    var dir = parentDirOf(savedPath);
    if (dir) showDefaultDirPrompt(dir);
  }

  function uniqueSavePath(dir, name) {
    var clean = String(name || "未命名.txt").replace(/[\\/:*?"<>|]+/g, "_").trim() || "未命名.txt";
    if (!/\.[a-z0-9]+$/i.test(clean)) clean += ".txt";
    var dot = clean.lastIndexOf(".");
    var base = dot > 0 ? clean.slice(0, dot) : clean;
    var ext = dot > 0 ? clean.slice(dot) : "";
    var sep = /[\\/]$/.test(dir) ? "" : "/";
    function tryN(n) {
      var fname = n === 1 ? clean : base + " (" + n + ")" + ext;
      var path = dir + sep + fname;
      return fetch("/api/doc?path=" + encodeURIComponent(path)).then(function (r) {
        if (r.status === 404) return path;
        if (r.status === 200) {
          if (n >= 100) throw new Error("同名文件太多，请清理默认文件夹");
          return tryN(n + 1);
        }
        return path;
      }).catch(function (err) {
        if (err && /同名文件太多/.test(err.message || "")) throw err;
        return path;
      });
    }
    return tryN(1);
  }

  function saveToDefaultDir(text, rev) {
    if (!defaultSaveDir) return Promise.resolve();
    if (!window.WSAPI || !window.WSAPI.available) { setSaveState("未保存"); return Promise.resolve(); }
    flashStatus("正在保存到默认文件夹…", "warn");
    return uniqueSavePath(defaultSaveDir, (currentTabName() || "未命名.txt")).then(function (path) {
      return window.WSAPI.saveas(path, text);
    }).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "保存失败");
      currentDoc = r.path;
      var curTab = $("#view-daily .tab.on");
      if (curTab) { curTab.__path = r.path; curTab.__doc = text; }
      renameCurrentTab(r.name);
      saveDailyDrafts();
      if (rev === undefined || editRev === rev) {
        dirty = false;
        clearAutosave();
        clearSaveRetry();
        setSaveState("已保存 " + r.time);
      }
      if ($("#wintitle")) $("#wintitle").textContent = "日常 · " + r.name;
      if ($("#stRight")) $("#stRight").textContent = r.time;
      loadStats();
      if (typeof noteRecentFile === "function") noteRecentFile(r.path, r.name);
      flashStatus("已保存到默认文件夹：" + r.path, "ok");
    }).catch(function (e) {
      onSaveFailed(e && e.message);
    });
  }

  function doSaveAs(path) {
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("未连接本地服务，无法另存", "err");
      return;
    }
    if (!cmDaily) return;
    var text = cmDaily.state.doc.toString();
    flashStatus("正在另存…", "warn");
    window.WSAPI.saveas(path, text).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "另存失败");
      currentDoc = r.path;
      var curTab = $("#view-daily .tab.on");
      if (curTab) { curTab.__path = r.path; curTab.__doc = text; }
      renameCurrentTab(r.name);
      saveDailyDrafts();
      dirty = false;
      clearAutosave();
      setSaveState("已保存 " + r.time);
      $("#wintitle").textContent = "日常 · " + r.name;
      $("#stRight").textContent = r.time;
      loadStats();
      if (typeof noteRecentFile === "function") noteRecentFile(r.path, r.name);
      flashStatus("已另存为 " + r.path, "ok");
      maybePromptDefaultDir(r.path);
    }).catch(function (e) {
      flashStatus("另存失败：" + e.message, "err");
    });
  }

  function openFileDialog(mode) {
    closeMenu();
    if (mode === "saveas" && window.pywebview && window.pywebview.api &&
        window.pywebview.api.pick_save) {
      var suggested = currentTabName() || "未命名.txt";
      if (!/\.(txt|md)$/i.test(suggested)) suggested += ".txt";
      window.pywebview.api.pick_save(suggested, defaultSaveDir || "").then(function (p) {
        if (p) doSaveAs(p);
      }).catch(function () {
        openFileDialogFallback(mode);
      });
      return;
    }
    openFileDialogFallback(mode);
  }

  function openFileDialogFallback(mode) {
    fdMode = mode;
    $("#fdTitle").textContent = mode === "saveas" ? "另存为" : "打开文件";
    $("#fdNote").textContent = mode === "saveas"
      ? "填完整路径（含盘符）。保存后会写入磁盘，并成为当前正在编辑的文件。"
      : "原型：模拟系统文件对话框，确认后只改界面。";
    var defName = currentDoc || (currentTabName() || "未命名.txt");
    if (mode === "saveas" && !currentDoc && defaultSaveDir) {
      var sep = /[\\/]$/.test(defaultSaveDir) ? "" : "/";
      defName = defaultSaveDir + sep + defName;
    }
    $("#fdName").value = mode === "saveas" ? defName : "未命名.txt";
    fd.hidden = false;
  }

  $("#fdCancel").addEventListener("click", function () { fd.hidden = true; });
  fd.addEventListener("click", function (e) { if (e.target === fd) fd.hidden = true; });
  $$("#fdList .pick").forEach(function (b) {
    b.addEventListener("click", function () { $("#fdName").value = b.dataset.name; });
  });
  $("#fdOk").addEventListener("click", function () {
    var name = ($("#fdName").value || "").trim() || "未命名.txt";
    fd.hidden = true;
    if (fdMode === "open") {
      addTab(name);
      flashStatus("已打开 " + name, "ok");
      return;
    }
    /* 另存为：填完整路径（含盘符）；没写扩展名补 .txt */
    var path = name;
    if (!/\.[a-z0-9]+$/i.test(path)) path += ".txt";
    doSaveAs(path);
  });

/* ===== src/app/08-daily-tabs.js ===== */
  /* ---------- 连载模式：收起目录 / 收起仪表 ---------- */
  var serialCols = $("#view-serial .cols");
  $("#btnSerialSide").addEventListener("click", function () {
    var off = serialCols.classList.toggle("collapsed");   /* off = 目录被收起 */
    this.classList.toggle("on", !off);                    /* 按钮只在目录展开时亮起 */
    this.title = (off ? "展开目录" : "收起目录") + " (Ctrl+[)";
  });
  var gaugeBtn = $("#btnSerialGauge");
  if (gaugeBtn) {
    var gaugeDownAt = 0;
    gaugeBtn.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      gaugeDownAt = Date.now();
      if (typeof assistToggleHandle === "function") assistToggleHandle();
    });
    gaugeBtn.addEventListener("click", function () {
      if (Date.now() - gaugeDownAt < 350) return;
      if (typeof assistToggleHandle === "function") assistToggleHandle();
    });
  }

  /* ---------- 连载底部工具栏已并入页面底部工具条（见文件末尾的 #btnFontCycle） ---------- */

  /* 标签页：切换 / 关闭 / 新建 */
  /* ---------- 日常空态：没有任何标签时显示「新建 / 打开」 ---------- */
  function updateDailyEmpty() {
    var el = $("#dailyEmpty");
    if (!el) return;
    var n = $$("#view-daily .tab:not(.plus)").length;
    el.hidden = n > 0;
    document.body.classList.toggle("no-daily-doc", n === 0);
  }

  var dailyOpenSeq = 0;   /* 日常「打开文件」请求序号：晚到的旧响应一律丢弃，免得把别的文件灌进编辑器 */
  function openDailyFile(path) {
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("浏览器模式不能打开本地文件", "warn");
      return;
    }
    var openSeq = ++dailyOpenSeq;
    window.WSAPI.doc(path).then(function (d) {
      if (openSeq !== dailyOpenSeq) return;     /* 过期响应 */
      if (!d || !d.ok) throw new Error((d && d.error) || "打不开");
      if (!cmDaily) return;
      stashCurrentTab();            /* 先保存当前标签的正文，再换编辑器内容 */
      currentDoc = d.path;
      setDocText(cmDaily, d.text);
      var name = shortName(d.path);
      /* 已经打开过的文件就切到那个标签，别重复开 */
      var exist = null;
      $$("#view-daily .tab:not(.plus)").forEach(function (x) {
        if (x.__path && x.__path === d.path) exist = x;
      });
      if (exist) {
        exist.__doc = d.text;
        selectTab(exist, true);
      } else {
        addTab(name, d.text, d.path, true);
      }
      setSaveState("已打开 " + d.mtime);
      flashStatus("已打开 " + name, "ok");
      updateDailyEmpty();
    }).catch(function (e) {
      flashStatus("没能打开：" + e.message, "err");
    });
  }

  /* ---------- 「用写作工作台打开」：启动参数 / 其它实例转交的文件 ---------- */
  function takeOpenRequest() {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.openFile().then(function (r) {
      if (!r || !r.ok || !r.path) return;
      if (current !== "daily") setMode("daily");
      openDailyFile(r.path);
      flashStatus("已打开：" + r.path, "ok");
    }).catch(wsCatch("app"));
  }
  setInterval(takeOpenRequest, 1500);

  if ($("#deNew")) {
    $("#deNew").addEventListener("click", function () {
      var n = $$("#view-daily .tab:not(.plus)").length + 1;
      addTab("未命名 " + n + ".txt", "");
      updateDailyEmpty();
    });
  }
  if ($("#deOpen")) {
    $("#deOpen").addEventListener("click", function () {
      if (window.pywebview && window.pywebview.api && window.pywebview.api.pick_file) {
        window.pywebview.api.pick_file().then(function (p) { if (p) openDailyFile(p); });
      } else {
        flashStatus("只有桌面版能直接选文件，浏览器里可以先用阅读模式的导入", "warn");
      }
    });
  }

  function addTab(name, initialText, path, noStash) {
    var tabs = $("#view-daily .tabs");
    var plus = tabs.querySelector(".tab.plus");
    var t = document.createElement("div");
    t.className = "tab enter";
    t.innerHTML = esc(name) + ' <span class="x">×</span>';
    /* 每个标签各自记一份正文与文件路径；initialText 省略时取当前编辑器内容 */
    t.__doc = (initialText === undefined)
      ? (cmDaily ? cmDaily.state.doc.toString() : "")
      : String(initialText);
    t.__path = path || "";
    tabs.insertBefore(t, plus);
    bindTab(t);
    selectTab(t, noStash);
    setTimeout(function () { t.classList.remove("enter"); }, 260);
    updateDailyEmpty();
    return t;
  }

  function renameCurrentTab(name) {
    var cur = $("#view-daily .tab.on");
    if (cur && cur.childNodes[0]) cur.childNodes[0].nodeValue = name + " ";
  }

  function stashCurrentTab() {
    var prev = null;
    $$("#view-daily .tab").forEach(function (x) {
      if (x.classList.contains("on")) prev = x;
    });
    if (prev && cmDaily && prev.__doc !== undefined) {
      prev.__doc = cmDaily.state.doc.toString();
      prev.__path = currentDoc || prev.__path || "";
      /* 每个标签各留一份 CM6 EditorState（撤销栈 / 光标 / 选区）与滚动位置，切回来能原地接上 */
      prev.__state = cmDaily.state;
      prev.__scroll = cmDaily.scrollDOM ? cmDaily.scrollDOM.scrollTop : 0;
      prev.__dirty = dirty;
      saveDailyDrafts();
    }
    return prev;
  }

  /* 空白标签未保存草稿自动暂存（localStorage），仅保存无路径且非空的标签 */
  function saveDailyDrafts() {
    try {
      var cur = null;
      $$("#view-daily .tab").forEach(function (x) {
        if (x.classList.contains("on")) cur = x;
      });
      if (cur && cmDaily && cur.__doc !== undefined) {
        cur.__doc = cmDaily.state.doc.toString();
        cur.__path = currentDoc || cur.__path || "";
      }
      var drafts = [];
      $$("#view-daily .tab:not(.plus)").forEach(function (t) {
        if (t.classList.contains("closing") || t.__path) return;
        var doc = String(t.__doc || "");
        if (!doc) return;
        var title = t.childNodes[0] ? String(t.childNodes[0].nodeValue || "").trim() : "未命名.txt";
        drafts.push({ name: title || "未命名.txt", text: doc });
      });
      if (drafts.length) localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
      else localStorage.removeItem(DRAFTS_KEY);
    } catch (e) {
      wsLog("drafts.save", e);
    }
  }

  function scheduleDraftSave() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDailyDrafts, 500);
  }

  function restoreDailyDrafts(hasMainDoc) {
    try {
      var raw = localStorage.getItem(DRAFTS_KEY);
      if (!raw) return 0;
      var drafts = JSON.parse(raw);
      if (!Array.isArray(drafts) || !drafts.length) return 0;
      var count = 0;
      drafts.forEach(function (d) {
        if (!d || typeof d.text !== "string" || !d.text) return;
        addTab(d.name || "未命名.txt", d.text, "", hasMainDoc);
        count++;
      });
      if (count) {
        updateDailyEmpty();
        if (!hasMainDoc) {
          var list = $$("#view-daily .tab:not(.plus)");
          if (list.length) selectTab(list[list.length - 1], true);
        }
      }
      return count;
    } catch (e) {
      wsLog("drafts.restore", e);
      return 0;
    }
  }

  function selectTab(t, noStash) {
    /* 切走之前先把当前编辑器里的内容记回上一个标签。
       noStash：调用方已经提前存过（例如「打开文件」先把新正文写进编辑器），
       这时不能再从编辑器回存，否则会把新文件内容覆盖到旧标签上。 */
    var prev = noStash ? null : stashCurrentTab();
    if (prev === t) prev = null;

    $$("#view-daily .tab").forEach(function (x) { x.classList.remove("on"); });
    t.classList.add("on");
    $("#wintitle").textContent = "日常 · " + t.textContent.replace("×", "").trim();

    /* 载入这个标签自己的正文、撤销栈与滚动位置（每个标签一份 CM6 EditorState） */
    if (cmDaily && t.__doc !== undefined) {
      var canRestoreState = t.__state && t.__state.doc && t.__state.doc.toString() === t.__doc;
      if (canRestoreState) {
        if (cmDaily.state !== t.__state) {
          loadingDoc = true;
          try { cmDaily.setState(t.__state); } finally { loadingDoc = false; }
          wordCounts.set(cmDaily, nonWsLen(t.__doc));
        }
        dirty = !!t.__dirty;
        clearAutosave();
        if (dirty) markDirty();
      } else {
        if (cmDaily.state.doc.toString() !== t.__doc) setDocText(cmDaily, t.__doc);
        dirty = false;
        clearAutosave();
      }
      t.__state = cmDaily.state;
      t.__doc = cmDaily.state.doc.toString();
      if (typeof t.__scroll === "number") cmDaily.scrollDOM.scrollTop = t.__scroll;
      currentDoc = t.__path || "";
      cmDaily.focus();
      paintWordCount();
    }

    /* 切换标签时正文轻微淡入，跟 Qt 版一样有“换页”的感觉 */
    var ed = $("#view-daily .editor");
    if (ed && typeof ANIM !== "undefined" && !ANIM.reduced()) {
      ed.style.transition = "opacity 120ms ease-out";
      ed.style.opacity = ".55";
      requestAnimationFrame(function () { ed.style.opacity = ""; });
      setTimeout(function () { ed.style.transition = ""; }, 200);
    }
  }

  /* 标签拖拽：Pointer Events + FLIP。
     测量一律用 offsetLeft（布局位置，不受 transform 影响），
     否则动画中的位移会被重复计入，标签会越滑越偏。 */
  var dragTab = null;

  function tabList() {
    return $$("#view-daily .tab:not(.plus)");
  }

  function bindTab(t) {
    t.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      if (e.target.classList.contains("x")) return;
      if (t.classList.contains("closing")) return;
      dragTab = {
        el: t,
        startX: e.clientX,
        grabX: e.clientX - t.getBoundingClientRect().left,  /* 光标在标签内的偏移，全程不变 */
        tx: 0,                                              /* 当前 transform 位移 */
        active: false
      };
      /* move/up 挂在 document 上：拖动中 DOM 会重排，元素自身的指针事件不可靠 */
      document.addEventListener("pointermove", onTabMove);
      document.addEventListener("pointerup", onTabUp);
      document.addEventListener("pointercancel", onTabUp);
    });

    function onTabMove(e) {
      if (!dragTab || dragTab.el !== t) return;
      if (!dragTab.active) {
        if (Math.abs(e.clientX - dragTab.startX) < 4) return;   /* 小抖动不算拖拽，保留点击 */
        dragTab.active = true;
        t.classList.add("tab-dragging");
        document.body.classList.add("tab-dragging");
      }
      e.preventDefault();

      /* 每一帧都以光标为基准：标签左边缘 = clientX - grabX。
         「布局位置」用当前视觉位置减当前位移求得，不受 offsetParent / 横向滚动影响，
         所以跨过别的标签重排后也不会从手里"溜走"。 */
      var visualLeft = e.clientX - dragTab.grabX;
      var layout = t.getBoundingClientRect().left - (dragTab.tx || 0);
      dragTab.tx = visualLeft - layout;
      t.style.transform = "translateX(" + dragTab.tx + "px)";

      var tabs = $("#view-daily .tabs");
      var contRect = tabs.getBoundingClientRect();
      var pointerX = e.clientX - contRect.left + tabs.scrollLeft;

      /* 目标位置：指针越过某个标签的中线就插到它前面（用布局坐标比较） */
      var list = tabList();
      var others = list.filter(function (x) { return x !== t; });
      var idx = others.length;
      for (var i = 0; i < others.length; i++) {
        if (pointerX < others[i].offsetLeft + others[i].offsetWidth / 2) {
          idx = i;
          break;
        }
      }
      if (idx === list.indexOf(t)) return;

      /* FLIP：先记下其它标签的布局位置 */
      var before = others.map(function (x) {
        return { el: x, left: x.offsetLeft };
      });

      tabs.insertBefore(t, others[idx] || tabs.querySelector(".tab.plus"));

      /* 重排后立刻按同一个光标基准重算，保证贴着手 */
      layout = t.getBoundingClientRect().left - (dragTab.tx || 0);
      dragTab.tx = visualLeft - layout;
      t.style.transform = "translateX(" + dragTab.tx + "px)";

      /* 其它标签从旧布局位置滑到新布局位置 */
      before.forEach(function (b) {
        var d = b.left - b.el.offsetLeft;
        if (!d) {
          b.el.style.transform = "";
          return;
        }
        b.el.style.transition = "none";
        b.el.style.transform = "translateX(" + d + "px)";
        requestAnimationFrame(function () {
          b.el.style.transition = "transform 180ms cubic-bezier(.16,1,.3,1)";
          b.el.style.transform = "";
        });
      });
    }

    function onTabUp() {
      document.removeEventListener("pointermove", onTabMove);
      document.removeEventListener("pointerup", onTabUp);
      document.removeEventListener("pointercancel", onTabUp);
      if (!dragTab || dragTab.el !== t) return;
      var wasActive = dragTab.active;
      dragTab = null;
      if (!wasActive) return;
      t.classList.remove("tab-dragging");
      document.body.classList.remove("tab-dragging");
      /* 松手后平滑落位 */
      t.style.transition = "transform 180ms cubic-bezier(.16,1,.3,1)";
      t.style.transform = "";
      setTimeout(function () {
        t.style.transition = "";
        /* 兜底：动画结束后不允许任何标签残留位移 */
        tabList().forEach(function (el) { el.style.transform = ""; });
      }, 200);
    }

    t.addEventListener("click", function (e) {
      if (e.target.classList.contains("x")) {
        var wasOn = t.classList.contains("on");
        if (t.classList.contains("closing")) return;
        t.classList.add("closing");
        setTimeout(function () {
          t.remove();
          var rest = $$("#view-daily .tab:not(.plus)");
          saveDailyDrafts();
          if (wasOn) {
            if (rest.length) selectTab(rest[rest.length - 1]);
            else {
              $("#wintitle").textContent = titles.daily;
              currentDoc = "";        /* 没有标签了，别让保存写回上一份文件 */
              saveDailyDrafts();
            }
          }
          updateDailyEmpty();
        }, 140);
        return;
      }
      selectTab(t);
    });
  }
  $$("#view-daily .tab").forEach(function (t) {
    if (t.classList.contains("plus")) {
      /* 加号：新建一个空白标签页 */
      t.addEventListener("click", function () {
        var n = $$("#view-daily .tab:not(.plus)").length + 1;
        addTab("未命名 " + n + ".txt", "");
        flashStatus("新建空白文件", "ok");
      });
      return;
    }
    bindTab(t);
  });

  /* 文件菜单项 */
  /* 快捷键：Ctrl+S / Ctrl+Shift+S / Ctrl+O / Ctrl+N / Ctrl+Z / Ctrl+Y */
  document.addEventListener("keydown", function (e) {
    if (!e.ctrlKey) return;
    var k = (e.key || "").toLowerCase();
    if (e.ctrlKey && e.shiftKey && e.code === "BracketLeft") {
      /* Shift 按下时 e.key 会变成 "{"，所以用 code 判断 */
      e.preventDefault();
      insertQuote();
      return;
    }
    /* 输入框 / textarea 里：只保留「插入」，其余 Ctrl 组合交给原生编辑
       （复制 / 粘贴 / 剪切 / 撤销），别被应用级快捷键抢走 */
    var ae = document.activeElement;
    if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA")) {
      inputEditShortcut(e);
      return;
    }
    if (e.key === "[") { e.preventDefault(); $("#btnSerialSide").click(); return; }
    if (e.key === "]") { e.preventDefault(); $("#btnSerialGauge").click(); return; }
    if (k === "s" && e.shiftKey) { e.preventDefault(); openFileDialog("saveas"); return; }
    if (k === "s") { e.preventDefault(); saveNow(); return; }
    if (k === "o") { e.preventDefault(); openFileDialog("open"); return; }
    if (k === "n") { e.preventDefault(); addTab("未命名.txt"); return; }
    /* Ctrl+Z / Ctrl+Y 交给 CodeMirror 自己处理，不在这里拦 */
  });
  /* ================================================================
     底部工具条：A 按钮循环正文字号 16 / 18 / 20 / 22
     ================================================================ */
  var fontSizes = [16, 18, 20, 22];
  var fontIdx = 1;

  /* 往输入框的光标处插入文本（尽量保留原生撤销栈） */
  function insertIntoInput(el, text) {
    el.focus();
    var ok = false;
    try { ok = document.execCommand("insertText", false, text); } catch (e) { ok = false; }
    if (!ok) {
      var start = typeof el.selectionStart === "number" ? el.selectionStart : el.value.length;
      var end = typeof el.selectionEnd === "number" ? el.selectionEnd : start;
      el.value = el.value.slice(0, start) + text + el.value.slice(end);
      var pos = start + text.length;
      try { el.setSelectionRange(pos, pos); } catch (e) { /* 忽略 */ }
    }
    try { el.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) { /* 忽略 */ }
  }

  /* 输入框里的复制 / 剪切 / 粘贴：WebView2 的原生快捷键不总是可用，
     这里显式处理一遍，行为与系统一致。返回 true 表示已处理。 */
  function inputEditShortcut(e) {
    var ae = document.activeElement;
    if (!ae || (ae.tagName !== "INPUT" && ae.tagName !== "TEXTAREA")) return false;
    if (!e.ctrlKey || e.shiftKey || e.altKey) return false;
    var k = (e.key || "").toLowerCase();
    if (k !== "c" && k !== "v" && k !== "x") return false;
    e.preventDefault();
    var start = typeof ae.selectionStart === "number" ? ae.selectionStart : 0;
    var end = typeof ae.selectionEnd === "number" ? ae.selectionEnd : start;
    var picked = ae.value.slice(start, end);

    function copyOut() {
      try {
        if (!document.execCommand("copy") && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(picked).catch(wsCatch("app"));
        }
      } catch (err) { wsLog("app", err); }
    }

    if (k === "c") {
      if (picked) copyOut();
      return true;
    }
    if (k === "x") {
      if (!picked) return true;
      copyOut();
      insertIntoInput(ae, "");
      return true;
    }
    readClipboard().then(function (text) {
      if (text) insertIntoInput(ae, text);
    }).catch(wsCatch("app"));
    return true;
  }

  /* 输入框右键菜单：剪切 / 复制 / 粘贴 / 全选。
     WebView2 里原生右键菜单不可靠，这里统一接管。 */
  function inputMenuAction(act, el) {
    el.focus();
    var start = typeof el.selectionStart === "number" ? el.selectionStart : 0;
    var end = typeof el.selectionEnd === "number" ? el.selectionEnd : start;
    var picked = el.value.slice(start, end);

    function copyOut() {
      try {
        if (!document.execCommand("copy") && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(picked).catch(wsCatch("app"));
        }
      } catch (err) { wsLog("app", err); }
    }

    if (act === "selectall") {
      try { el.select(); } catch (e) { /* 忽略 */ }
      return;
    }
    if (act === "copy") {
      if (picked) copyOut();
      return;
    }
    if (act === "cut") {
      if (!picked) return;
      copyOut();
      insertIntoInput(el, "");
      return;
    }
    if (act === "paste") {
      readClipboard().then(function (text) {
        if (text) insertIntoInput(el, text);
      }).catch(wsCatch("app"));
    }
  }

  document.addEventListener("contextmenu", function (e) {
    var el = e.target;
    if (!el || (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA")) return;
    if (el.type === "range") return;
    e.preventDefault();
    e.stopPropagation();
    var has = typeof el.selectionStart === "number" &&
      el.selectionStart !== el.selectionEnd;
    openMenu([
      { id: "cut", label: "剪切", hint: "Ctrl+X", disabled: !has,
        act: function () { inputMenuAction("cut", el); } },
      { id: "copy", label: "复制", hint: "Ctrl+C", disabled: !has,
        act: function () { inputMenuAction("copy", el); } },
      { id: "paste", label: "粘贴", hint: "Ctrl+V",
        act: function () { inputMenuAction("paste", el); } },
      { sep: true },
      { id: "selectall", label: "全选", hint: "Ctrl+A",
        act: function () { inputMenuAction("selectall", el); } }
    ], { x: e.clientX, y: e.clientY });
  });

  /* 插入「」：焦点在输入框里就插到输入框，否则插到编辑器。
     无选区时插入空括号并把光标放中间；有选区时把选中文字包进去。 */
  function insertQuote() {
    var ae = document.activeElement;
    if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA")) {
      var start = typeof ae.selectionStart === "number" ? ae.selectionStart : 0;
      var end = typeof ae.selectionEnd === "number" ? ae.selectionEnd : start;
      var picked = ae.value.slice(start, end);
      var text = "「" + picked + "」";
      ae.focus();
      var ok = false;
      try { ok = document.execCommand("insertText", false, text); } catch (e) { ok = false; }
      if (ok) {
        /* 无选区时把光标移到两个括号之间 */
        try { ae.setSelectionRange(start + 1, start + 1 + picked.length); } catch (e) { /* 忽略 */ }
      } else {
        ae.value = ae.value.slice(0, start) + text + ae.value.slice(end);
        try { ae.setSelectionRange(start + 1, start + 1 + picked.length); } catch (e) { /* 忽略 */ }
      }
      try { ae.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) { /* 忽略 */ }
      return;
    }
    if (document.body.dataset.mode !== "serial") return;
    var v = currentCM();
    if (!v) return;
    var sel = v.state.selection.main;
    var picked2 = v.state.sliceDoc(sel.from, sel.to);
    v.dispatch({
      changes: { from: sel.from, to: sel.to, insert: "「" + picked2 + "」" },
      selection: picked2
        ? { anchor: sel.from + 1, head: sel.from + 1 + picked2.length }
        : { anchor: sel.from + 1 }
    });
    v.focus();
    markDirty();
  }

  var btnInsertQuote = $("#btnInsertQuote");
  if (btnInsertQuote) {
    btnInsertQuote.addEventListener("click", insertQuote);
  }

/* ===== src/app/09-daily-tools.js ===== */
  /* ---------- 错别字 / 重复词 / 标点检查 ---------- */
  /* 常见错别字词典：[错, 对]。
     只收「几乎不会写对」的固定搭配和同音/形近词，避免把正常写法误报。 */
  var TYPO_PAIRS = [
    /* 成语 / 固定搭配 */
    ["一愁莫展", "一筹莫展"], ["迫不急待", "迫不及待"], ["甘败下风", "甘拜下风"], ["走头无路", "走投无路"],
    ["无精打彩", "无精打采"], ["自抱自弃", "自暴自弃"], ["按步就班", "按部就班"], ["穿流不息", "川流不息"],
    ["再接再励", "再接再厉"], ["金榜提名", "金榜题名"], ["名符其实", "名副其实"], ["阴谋鬼计", "阴谋诡计"],
    ["悬梁刺骨", "悬梁刺股"], ["不径而走", "不胫而走"], ["世外桃园", "世外桃源"], ["针贬时弊", "针砭时弊"],
    ["一如即往", "一如既往"], ["莫明其妙", "莫名其妙"], ["不可思意", "不可思议"], ["美仑美奂", "美轮美奂"],
    ["谈笑风声", "谈笑风生"], ["出奇不意", "出其不意"], ["出类拔粹", "出类拔萃"], ["一诺千斤", "一诺千金"],
    ["再所不惜", "在所不惜"], ["迫在眉捷", "迫在眉睫"], ["相形见拙", "相形见绌"], ["重蹈复辙", "重蹈覆辙"],
    ["饮鸠止渴", "饮鸩止渴"], ["趋之若骛", "趋之若鹜"], ["金壁辉煌", "金碧辉煌"], ["沤心沥血", "呕心沥血"],
    ["鬼鬼崇崇", "鬼鬼祟祟"], ["默守成规", "墨守成规"], ["破斧沉舟", "破釜沉舟"], ["人才倍出", "人才辈出"],
    ["前扑后继", "前仆后继"], ["病入膏盲", "病入膏肓"], ["草管人命", "草菅人命"], ["娇揉造作", "矫揉造作"],
    ["竭泽而鱼", "竭泽而渔"], ["滥芋充数", "滥竽充数"], ["黄梁美梦", "黄粱美梦"], ["流言霏语", "流言蜚语"],
    ["声名狼籍", "声名狼藉"], ["滔滔不决", "滔滔不绝"], ["天翻地复", "天翻地覆"], ["甜言密语", "甜言蜜语"],
    ["熙熙嚷嚷", "熙熙攘攘"], ["忧心冲冲", "忧心忡忡"], ["有持无恐", "有恃无恐"], ["仗义直言", "仗义执言"],
    ["指手划脚", "指手画脚"], ["专心至志", "专心致志"], ["星罗其布", "星罗棋布"], ["毛骨耸然", "毛骨悚然"],
    ["兴高彩烈", "兴高采烈"], ["不能自己", "不能自已"], ["白璧微暇", "白璧微瑕"], ["抱撼终身", "抱憾终身"],
    ["不记其数", "不计其数"], ["不落巢臼", "不落窠臼"], ["惨绝人圜", "惨绝人寰"], ["苍海桑田", "沧海桑田"],
    ["层峦叠障", "层峦叠嶂"], ["蝉连冠军", "蝉联冠军"], ["成群结对", "成群结队"], ["唇枪舌箭", "唇枪舌剑"],
    ["人才挤挤", "人才济济"], ["虎视耽耽", "虎视眈眈"], ["心无旁鹜", "心无旁骛"], ["独挡一面", "独当一面"],
    ["两全奇美", "两全其美"], ["破镜重园", "破镜重圆"], ["蓬壁生辉", "蓬荜生辉"], ["慢不经心", "漫不经心"],
    ["急言厉色", "疾言厉色"], ["望而怯步", "望而却步"], ["一劳永役", "一劳永逸"], ["心浮气燥", "心浮气躁"],
    ["好高鹜远", "好高骛远"], ["哀声叹气", "唉声叹气"], ["安份守己", "安分守己"], ["汗流夹背", "汗流浃背"],
    ["应接不瑕", "应接不暇"], ["名不符实", "名不副实"], ["以逸代劳", "以逸待劳"], ["提纲契领", "提纲挈领"],
    ["明察秋豪", "明察秋毫"], ["集思广议", "集思广益"], ["群策群利", "群策群力"], ["同心胁力", "同心协力"],
    ["以诚相代", "以诚相待"], ["融汇贯通", "融会贯通"], ["各行其事", "各行其是"], ["雷历风行", "雷厉风行"],
    ["励精图志", "励精图治"], ["厉兵抹马", "厉兵秣马"], ["胜卷在握", "胜券在握"], ["手屈一指", "首屈一指"],
    ["轻歌慢舞", "轻歌曼舞"], ["迫不得以", "迫不得已"], ["沽名钩誉", "沽名钓誉"], ["振耳欲聋", "震耳欲聋"],
    ["毋庸质疑", "毋庸置疑"], ["既往不究", "既往不咎"], ["老奸巨滑", "老奸巨猾"], ["有条不素", "有条不紊"],
    ["脍灸人口", "脍炙人口"], ["阵阵有词", "振振有词"], ["心恢意冷", "心灰意冷"], ["无济于是", "无济于事"],
    ["变本加利", "变本加厉"], ["扑天盖地", "铺天盖地"], ["山青水秀", "山清水秀"], ["一张一驰", "一张一弛"],

    /* 常用词 / 形近字 */
    ["即然", "既然"], ["必竟", "毕竟"], ["布署", "部署"], ["震憾", "震撼"], ["婉惜", "惋惜"], ["装璜", "装潢"],
    ["侯车", "候车"], ["稍侯", "稍候"], ["帐户", "账户"], ["帐号", "账号"], ["帐本", "账本"], ["记帐", "记账"],
    ["欣尝", "欣赏"], ["品偿", "品尝"], ["观尝", "观赏"], ["尝还", "偿还"], ["赔尝", "赔偿"], ["补尝", "补偿"],
    ["抵毁", "诋毁"], ["欧打", "殴打"], ["汇萃", "荟萃"], ["精采", "精彩"], ["色采", "色彩"], ["喝采", "喝彩"],
    ["记裁", "记载"], ["记念", "纪念"], ["纪载", "记载"], ["联续", "连续"], ["连系", "联系"], ["连络", "联络"],
    ["复盖", "覆盖"], ["幅射", "辐射"], ["膨涨", "膨胀"], ["痉孪", "痉挛"], ["部置", "布置"], ["按排", "安排"],
    ["按装", "安装"], ["安照", "按照"], ["按耐不住", "按捺不住"], ["按奈不住", "按捺不住"], ["原故", "缘故"],
    ["精典", "经典"], ["胜名", "盛名"], ["名信片", "明信片"], ["震奋", "振奋"], ["振撼", "震撼"], ["振灾", "赈灾"],
    ["坐位", "座位"], ["请座", "请坐"], ["做为", "作为"], ["过份", "过分"], ["份内", "分内"], ["养份", "养分"],
    ["成份", "成分"], ["缘份", "缘分"], ["辈份", "辈分"], ["松驰", "松弛"], ["急燥", "急躁"], ["干躁", "干燥"],
    ["烦燥", "烦躁"], ["暴燥", "暴躁"], ["脉膊", "脉搏"], ["气慨", "气概"], ["安祥", "安详"], ["凑和", "凑合"],
    ["狼籍", "狼藉"], ["沉缅", "沉湎"], ["重迭", "重叠"], ["防碍", "妨碍"], ["陨命", "殒命"], ["取谛", "取缔"],
    ["通辑", "通缉"], ["编缉", "编辑"], ["迫在眉稍", "迫在眉睫"], ["一劳永易", "一劳永逸"],
    ["形像", "形象"], ["偶而", "偶尔"], ["既使", "即使"], ["以经", "已经"], ["已前", "以前"], ["已后", "以后"],
    ["辩别", "辨别"], ["辩认", "辨认"], ["分辩", "分辨"], ["既将", "即将"], ["因该", "应该"]
  ];
  var EN_TO_ZH_PUNCT = { ",": "，", ".": "。", "!": "！", "?": "？", ":": "：", ";": "；" };
  var typoHits = [];
  var typoIgnored = {};      /* 本次会话里点过「忽略」的条目：kind + "|" + msg */

  function typoKey(h) {
    return h.kind + "|" + h.msg;
  }

  function writingEditor() {
    return current === "serial" ? cmSerial : cmDaily;
  }

  function scanTextIssues(text) {
    var hits = [];
    var MAX = 200;
    function pushHit(kind, pos, len, msg, fix) {
      if (hits.length >= MAX) return;
      var lineStart = text.lastIndexOf("\n", Math.max(0, pos - 1)) + 1;
      var lineEnd = text.indexOf("\n", pos);
      if (lineEnd < 0) lineEnd = text.length;
      var lineNo = text.slice(0, lineStart).split("\n").length;
      var preview = text.slice(Math.max(lineStart, pos - 12), Math.min(lineEnd, pos + len + 12));
      hits.push({ kind: kind, pos: pos, len: len, msg: msg, fix: fix || "", lineNo: lineNo, preview: preview });
    }

    /* 1. 常见错别字 */
    TYPO_PAIRS.forEach(function (pair) {
      var idx = 0;
      while (hits.length < MAX) {
        idx = text.indexOf(pair[0], idx);
        if (idx < 0) break;
        pushHit("错别字", idx, pair[0].length, "疑似错别字「" + pair[0] + "」→「" + pair[1] + "」", pair[1]);
        idx += pair[0].length;
      }
    });

    /* 2. 助词/代词误叠 */
    var reDup = /([的是在了我你他她它着过把被从向往和与跟])\1/g;
    var m;
    while ((m = reDup.exec(text)) && hits.length < MAX) {
      pushHit("重复词", m.index, 2, "疑似误叠「" + m[0] + "」→「" + m[1] + "」", m[1]);
    }

    /* 3. 中英文标点混用（中文后紧跟英文标点） */
    var rePunct = /([\u4e00-\u9fa5])([,\.!?:;])/g;
    while ((m = rePunct.exec(text)) && hits.length < MAX) {
      var zhP = EN_TO_ZH_PUNCT[m[2]] || m[2];
      pushHit("标点混用", m.index + 1, 1, "中文后使用了英文「" + m[2] + "」→「" + zhP + "」", zhP);
    }

    /* 4. 引号未成对（「」与 “”） */
    [["「", "」"], ["“", "”"]].forEach(function (qp) {
      var stack = [];
      for (var i = 0; i < text.length && hits.length < MAX; i++) {
        var ch = text[i];
        if (ch === qp[0]) stack.push(i);
        else if (ch === qp[1]) {
          if (stack.length) stack.pop();
          else pushHit("引号", i, 1, "多余的右引号 " + qp[1], "");
        }
      }
      stack.forEach(function (p) {
        pushHit("引号", p, 1, "未闭合的左引号 " + qp[0], "");
      });
    });

    hits.sort(function (a, b) { return a.pos - b.pos; });
    return hits;
  }

  function runTypoCheck() {
    var ed = writingEditor();
    var box = $("#typoList");
    if (!ed || !box) return;
    var text = ed.state.doc.toString();
    var rawHits = scanTextIssues(text);
    typoHits = rawHits.filter(function (h) { return !typoIgnored[typoKey(h)]; });
    var ignoredCount = rawHits.length - typoHits.length;
    if ($("#typoClearIgnore")) $("#typoClearIgnore").hidden = ignoredCount === 0;
    if ($("#typoSummary")) {
      if (typoHits.length) {
        $("#typoSummary").textContent = "共发现 " + typoHits.length + " 处疑似问题（最多显示 200 处），点击可跳转定位。" +
          (ignoredCount ? "已忽略 " + ignoredCount + " 处。" : "");
      } else {
        $("#typoSummary").textContent = ignoredCount
          ? "没有待处理的问题（本次已忽略 " + ignoredCount + " 处，可点「恢复已忽略」）。"
          : "没扫出常见错别字、误叠词或标点问题，写得很顺";
      }
    }
    if (!typoHits.length) {
      box.innerHTML = '<div class="trash-empty">检查完成，未发现问题</div>';
      return;
    }
    box.innerHTML = typoHits.map(function (h, i) {
      var sameCount = h.fix ? typoHits.filter(function (x) {
        return x.kind === h.kind && x.fix === h.fix;
      }).length : 0;
      return '<div class="trash-item" data-typo-i="' + i + '">' +
        '<div class="trash-meta" style="cursor:pointer" data-typo-jump="' + i + '">' +
        '<b>第 ' + h.lineNo + ' 行 · [' + esc(h.kind) + '] ' + esc(h.msg) + '</b>' +
        '<span>…' + esc(h.preview) + '…</span></div>' +
        '<div class="trash-ops">' +
        (h.fix ? ('<button class="btn ghost" data-typo-fix="' + i + '">替换为「' + esc(h.fix) + '」</button>') : '') +
        (sameCount > 1 ? ('<button class="btn ghost" data-typo-fixall="' + i + '">全部替换（' + sameCount + '）</button>') : '') +
        '<button class="btn ghost" data-typo-ignore="' + i + '">忽略</button>' +
        '<button class="btn ghost" data-typo-jump="' + i + '">定位</button>' +
        '</div></div>';
    }).join("");
  }

  if ($("#btnTypoCheck")) {
    $("#btnTypoCheck").addEventListener("click", function () {
      if (current === "read") { flashStatus("切到日常或连载模式就能用校对了", "warn"); return; }
      if ($("#typoModal")) {
        $("#typoModal").hidden = false;
        runTypoCheck();
      }
    });
  }
  if ($("#typoRescan")) $("#typoRescan").addEventListener("click", runTypoCheck);
  if ($("#typoClearIgnore")) {
    $("#typoClearIgnore").addEventListener("click", function () {
      typoIgnored = {};
      runTypoCheck();
    });
  }
  if ($("#typoClose")) {
    $("#typoClose").addEventListener("click", function () {
      if ($("#typoModal")) $("#typoModal").hidden = true;
    });
  }
  if ($("#typoModal")) {
    $("#typoModal").addEventListener("click", function (e) {
      if (e.target === $("#typoModal")) $("#typoModal").hidden = true;
    });
  }
  if ($("#typoList")) {
    $("#typoList").addEventListener("click", function (e) {
      var ed = writingEditor();
      if (!ed) return;
      var fixBtn = e.target.closest("[data-typo-fix]");
      if (fixBtn) {
        var fi = Number(fixBtn.dataset.typoFix);
        var fh = typoHits[fi];
        if (!fh || !fh.fix) return;
        ed.dispatch({
          changes: { from: fh.pos, to: fh.pos + fh.len, insert: fh.fix },
          selection: { anchor: fh.pos, head: fh.pos + fh.fix.length },
          effects: window.CM6.EditorView.scrollIntoView(fh.pos, { y: "center" })
        });
        runTypoCheck();
        flashStatus("已替换为「" + fh.fix + "」", "ok");
        return;
      }
      var allBtn = e.target.closest("[data-typo-fixall]");
      if (allBtn) {
        var ai = Number(allBtn.dataset.typoFixall);
        var ah = typoHits[ai];
        if (!ah || !ah.fix) return;
        var same = typoHits.filter(function (x) { return x.kind === ah.kind && x.fix === ah.fix; });
        if (!same.length) return;
        /* 一次事务里全部替换（按文档顺序），可一次 Ctrl+Z 撤销 */
        var changes = same.slice().sort(function (a, b) { return a.pos - b.pos; })
          .map(function (x) { return { from: x.pos, to: x.pos + x.len, insert: x.fix }; });
        ed.dispatch({
          changes: changes,
          selection: { anchor: same[0].pos, head: same[0].pos + (ah.fix || "").length },
          effects: window.CM6.EditorView.scrollIntoView(same[0].pos, { y: "center" })
        });
        runTypoCheck();
        flashStatus("已全部替换为「" + ah.fix + "」（" + same.length + " 处）", "ok");
        return;
      }
      var ignBtn = e.target.closest("[data-typo-ignore]");
      if (ignBtn) {
        var ni = Number(ignBtn.dataset.typoIgnore);
        var nh = typoHits[ni];
        if (!nh) return;
        typoIgnored[typoKey(nh)] = 1;
        runTypoCheck();
        return;
      }
      var jumpBtn = e.target.closest("[data-typo-jump]");
      if (jumpBtn) {
        var ji = Number(jumpBtn.dataset.typoJump);
        var jh = typoHits[ji];
        if (!jh) return;
        if ($("#typoModal")) $("#typoModal").hidden = true;
        ed.dispatch({
          selection: { anchor: jh.pos, head: jh.pos + jh.len },
          effects: window.CM6.EditorView.scrollIntoView(jh.pos, { y: "center" })
        });
        ed.focus();
      }
    });
  }

  $("#btnFontCycle").addEventListener("click", function () {
    fontIdx = (fontIdx + 1) % fontSizes.length;
    var v = fontSizes[fontIdx];
    $$(".editor").forEach(function (e) { e.style.fontSize = v + "px"; });
    var slider = $("#setFontSize");
    if (slider) {
      slider.value = v;
      $("#setFontSizeVal").textContent = v;
    }
    flashStatus("正文字号 " + v + "px", "ok");
    if (window.osd) window.osd("正文字号 " + v + "px");
  });

  /* ---------- 一键排版（Ctrl+Shift+L）----------
     1) 去行尾空白   2) 连续空行压成一行   3) 中文标点规范化（英文标点 / 中文间空格）
     4) 可选每段首行缩进两个全角空格（设置 → 写作「排版时首行缩进两格」）
     全部按行生成 CM6 changes 一次 dispatch —— 一次 Ctrl+Z 即可整体撤销。 */
  function fixChinesePunctInLine(s) {
    /* 省略号 / 破折号 / 重复标点 / 全角字母数字（借 Novel Studio 的排版规则） */
    var out = String(s).replace(/\.{3,}|\u3002{3,}/g, "\u2026\u2026");
    out = out.replace(/-{2,}/g, "\u2014\u2014");
    out = out.replace(/([\uff01\uff1f])\1+/g, "$1");
    out = out.replace(/[\uff21-\uff3a\uff41-\uff5a\uff10-\uff19]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xfee0);
    });
    out = out.replace(/([\u4e00-\u9fa5])([,\.!?:;])/g, function (m, ch, p) {
      return ch + (EN_TO_ZH_PUNCT[p] || p);
    });
    out = out.replace(/([\u4e00-\u9fa5])[ \t]+(?=[\u4e00-\u9fa5])/g, "$1");   /* 中文 中文 → 中文中文 */
    out = out.replace(/([，。！？：；、”」）])[ \t]+/g, "$1");                    /* 标点后的空格 */
    out = out.replace(/[ \t]+([，。！？：；、“「（])/g, "$1");                    /* 标点前的空格 */
    return out;
  }

  function computeFormatChanges(text) {
    var changes = [];
    var lines = text.split("\n");
    var pos = 0;
    var blankRun = 0;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var start = pos;
      pos += line.length + 1;
      var fixed = fixChinesePunctInLine(line.replace(/[ \t]+$/, ""));
      if (!fixed.trim()) {
        blankRun++;
        if (blankRun > 1) {
          var end = start + line.length;
          if (end < text.length) end += 1;                 /* 连带删掉这一行的换行 */
          if (end > start) changes.push({ from: start, to: end, insert: "" });
          continue;
        }
        if (fixed !== line) changes.push({ from: start, to: start + line.length, insert: fixed });
        continue;
      }
      blankRun = 0;
      if (formatIndent) {
        fixed = "\u3000\u3000" + fixed.replace(/^[ \t\u3000]+/, "");
      }
      if (fixed !== line) changes.push({ from: start, to: start + line.length, insert: fixed });
    }
    return changes;
  }

  function formatCurrentDoc() {
    if (current === "read") { flashStatus("切到日常或连载模式就能用排版了", "warn"); return; }
    var ed = writingEditor();
    if (!ed) return;
    var text = ed.state.doc.toString();
    var changes = computeFormatChanges(text);
    if (!changes.length) {
      flashStatus("已经很整齐了，不用再排", "ok");
      return;
    }
    ed.dispatch({ changes: changes });
    flashStatus("已排版：" + changes.length + " 处小调整，不顺眼的话按 Ctrl+Z 就能撤销", "ok");
  }
  window.__wsFormatDoc = formatCurrentDoc;
  if ($("#btnFormatDoc")) $("#btnFormatDoc").addEventListener("click", formatCurrentDoc);
  document.addEventListener("keydown", function (e) {
    if (!(e.ctrlKey && e.shiftKey)) return;
    if ((e.key || "").toLowerCase() !== "l") return;
    e.preventDefault();
    formatCurrentDoc();
  });

/* ===== src/app/10-serial-core.js ===== */
  /* ================================================================
     连载项目库：与阅读书库是两套数据（阅读=导入的 txt，连载=写作项目）
     ================================================================ */
  var projects = [];
  var nextProjectId = 5;
  var serialGrid = $("#serialGrid");
  var serialProject = null;
  var serialChapter = 0;
  var serialChapterFile = "";
  var serialChapterChars = 0;

  /* 后端项目 → 卡片数据（id 用目录路径，保证能在磁盘上定位） */
  function mapProject(p) {
    var c = coverFor(p.dir || p.title);
    return {
      id: p.dir, dir: p.dir, title: p.title, sub: "连载项目",
      ch: p.chapters, done: p.done, words: fmtWords(p.chars),
      chars: Number(p.chars) || 0,
      c1: c[0], c2: c[1], c3: c[2], art: c[3], real: true,
      cover: p.cover
        ? "/api/project/cover?dir=" + encodeURIComponent(p.dir) + "&v=" + encodeURIComponent(p.cover)
        : ""
    };
  }

  function loadProjects() {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.projects().then(function (r) {
      if (!r || !r.ok) return;
      projects = (r.items || []).map(mapProject);
      renderSerialLibrary($("#serialSearch").value);
      if (!projects.length && serialGrid) {
        serialGrid.innerHTML = window.emptyHTML({ icon: "pen", title: "还没有连载项目", desc: "建一部作品，分卷管理章节、大纲、设定集与每日字数", btnText: "＋ 新建项目", btnTarget: "#btnNewProj" });
        var cnt0 = $("#serialCount");
        if (cnt0) cnt0.textContent = "0 个";
      }
    }).catch(wsCatch("app"));
  }

  /* 用真实章节目录重建左侧章节列表 */
  /* 卷折叠状态（内存里记，重新打开界面保留） */
  var collapsedVols = {};
  /* 正在拖拽的章节序号（−1 = 没在拖） */
  var dragChapIdx = -1;

  /* 把当前章节（.citem.on，也就是最后一次打开 / 选中的那章）滚到目录列表中间：
     进入连载模式、重新渲染目录（换项目 / 排序 / 增删章 / 展开卷）后都会调用。 */
  function scrollSerialListToCurrent() {
    var box = $("#serialList");
    if (!box || !box.clientHeight) return;
    var cur = box.querySelector(".citem.on") || box.querySelector(".citem.cur");
    if (!cur) return;
    var br = box.getBoundingClientRect();
    var cr = cur.getBoundingClientRect();
    var target = box.scrollTop + (cr.top - br.top) - (box.clientHeight - cr.height) / 2;
    var max = Math.max(0, box.scrollHeight - box.clientHeight);
    box.scrollTop = Math.max(0, Math.min(max, target));
  }

  var serialChapTitles = [];
  var serialChapVolumes = [];

  function renderSerialChapters(chapTitles, cur, volumes, opts) {
    var box = $("#serialList");
    if (!box) return;
    serialChapter = cur || 0;
    volumes = volumes || [];
    serialChapTitles = chapTitles.slice();
    serialChapVolumes = volumes.slice();

    /* 仅在非手动折叠（切章/新建/重开）时确保当前章所在卷展开，避免手动点卷标题收起被瞬间顶回 */
    if (chapTitles.length && !(opts && opts.keepFold)) {
      var curVol = volumes[serialChapter] || "";
      collapsedVols[curVol] = false;
    }

    var volCounts = {};
    chapTitles.forEach(function (_t, i) {
      var v = volumes[i] || "";
      volCounts[v] = (volCounts[v] || 0) + 1;
    });

    var html = "";
    var lastVol = null;
    chapTitles.forEach(function (t, i) {
      var v = volumes[i] || "";
      if (v !== lastVol) {
        if (lastVol !== null) html += "</div></div></div>";
        var folded = !!collapsedVols[v];
        html += '<div class="vol-group' + (folded ? "" : " open") + '" data-vol-group="' + esc(v) + '">' +
          '<button class="vol vtoggle" type="button" data-vol="' + esc(v) + '" aria-expanded="' + (!folded) + '">' +
          '<span class="vcaret" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M4 2.5L8 6L4 9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
          '<span class="vtitle">' + (v ? esc(v) : "未分卷") + '</span>' +
          '<span class="vcnt">' + (volCounts[v] || 0) + '</span></button>' +
          '<div class="vol-branch"' + (folded ? " inert" : "") + '><div class="vol-branch-inner">';
        lastVol = v;
      }
      var cleanName = String(t || "").replace(/^\d{3}\s+/, "");
      html += '<div class="citem' + (i === serialChapter ? " on" : "") + '" data-i="' + i + '"' +
        ' draggable="true" data-tip="' + esc(cleanName) + '">' +
        '<span class="cnum">' + String(i + 1).padStart(3, "0") + '</span>' +
        '<span class="cname" data-raw="' + esc(t) + '">' + esc(cleanName) + '</span>' +
        '<span class="cops">' +
          '<button data-op="del" title="放进回收站">✕</button>' +
        '</span></div>';
    });
    if (lastVol !== null) html += "</div></div></div>";
    box.innerHTML = html;
    syncPaperEndNav();

    /* 点卷标题平滑折叠 / 展开这一卷（原地切换 DOM，保留 CSS Grid 高度动画） */
    $$(".vtoggle", box).forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        var key = el.dataset.vol || "";
        var nextFolded = !collapsedVols[key];
        collapsedVols[key] = nextFolded;
        var grp = el.closest(".vol-group");
        if (grp) {
          grp.classList.toggle("open", !nextFolded);
          el.setAttribute("aria-expanded", nextFolded ? "false" : "true");
          var br = grp.querySelector(".vol-branch");
          if (br) br.inert = nextFolded;
        } else {
          renderSerialChapters(chapTitles, serialChapter, volumes, { keepFold: true });
        }
      });
    });

    $$(".citem", box).forEach(function (el) {
      /* 拖拽排序（↑↓ 按钮和右键菜单仍保留，作为兜底） */
      el.addEventListener("dragstart", function (e) {
        if (!serialProject || !serialProject.dir) {
          e.preventDefault();
          return;
        }
        dragChapIdx = Number(el.dataset.i);
        el.classList.add("dragging");
        try {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", "chapter");
        } catch (err) { wsLog("app", err); }
      });

      el.addEventListener("dragend", function () {
        el.classList.remove("dragging");
        $$(".citem", box).forEach(function (x) {
          x.classList.remove("dropbefore", "dropafter");
        });
        dragChapIdx = -1;
      });

      el.addEventListener("dragover", function (e) {
        if (dragChapIdx < 0 || Number(el.dataset.i) === dragChapIdx) return;
        e.preventDefault();
        try { e.dataTransfer.dropEffect = "move"; } catch (err) { wsLog("app", err); }
        var r = el.getBoundingClientRect();
        var after = e.clientY > r.top + r.height / 2;
        el.classList.toggle("dropafter", after);
        el.classList.toggle("dropbefore", !after);
      });

      el.addEventListener("dragleave", function () {
        el.classList.remove("dropbefore", "dropafter");
      });

      el.addEventListener("drop", function (e) {
        e.preventDefault();
        if (dragChapIdx < 0) return;
        var from = dragChapIdx;
        var target = Number(el.dataset.i);
        var after = el.classList.contains("dropafter");
        el.classList.remove("dropbefore", "dropafter");
        if (target === from) return;
        /* 目标位置换算成「取出源项之后」的下标 */
        var inB = target > from ? target - 1 : target;
        var to = after ? inB + 1 : inB;
        if (to === from) return;
        moveChapterTo(from, to);
      });

      el.addEventListener("click", function (e) {
        var op = e.target.closest("[data-op]");
        if (op) {
          e.stopPropagation();
          var idx = Number(el.dataset.i);
          if (op.dataset.op === "del") doDeleteChapter(idx);
          else doMoveChapter(idx, op.dataset.op === "up" ? -1 : 1);
          return;
        }
        var wantIdx = Number(el.dataset.i);
        if (wantIdx === serialChapter) return;   /* 点的是当前章：不动，免得把没保存的改动刷掉 */
        ensureSerialSaved().then(function (ok) {
          if (!ok) { flashStatus("当前章保存失败，先留在这一章（5 秒后自动重试）", "warn"); return; }
          serialChapter = wantIdx;
          $$(".citem", box).forEach(function (x) {
            x.classList.remove("cur");
            x.classList.toggle("on", x === el);
          });
          syncPaperEndNav();
          loadSerialChapter();
        });
      });
      el.addEventListener("dblclick", function (e) {
        if (e.target.closest && e.target.closest(".cops")) return;
        if (!serialProject || !serialProject.dir) return;
        var idx = Number(el.dataset.i);
        var curName = serialChapTitles[idx] || "";
        askText("重命名章节", curName).then(function (name) {
          if (!name || name === curName) return;
          window.WSAPI.projectRename(serialProject.dir, idx, name).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "重命名失败");
            renderSerialChapters(r.chapters, serialChapter, r.volumes || []);
            if (idx === serialChapter) setSerialPaperTitle(name);
            flashStatus("已重命名为：" + name, "ok");
          }).catch(function (err) {
            flashStatus("重命名失败：" + err.message, "err");
          });
        });
      });
    });
    scrollSerialListToCurrent();
  }

  /* 章节标题就地编辑（点击 #wbTitle 直接改当前章名，适配 Lucian #033） */
  (function bindInlineChapTitle() {
    var wb = $("#wbTitle");
    if (!wb || wb.dataset.inlineBound) return;
    wb.dataset.inlineBound = "1";
    wb.title = "点击直接修改当前章节标题";
    wb.classList.add("wb-title-editable");
    wb.addEventListener("click", function () {
      if (!serialProject || !serialProject.dir || wb.querySelector("input")) return;
      var idx = serialChapter;
      var curName = serialChapTitles[idx] || "";
      if (!curName) return;
      var origHtml = wb.textContent;
      var inp = document.createElement("input");
      inp.type = "text";
      inp.className = "wb-inline-title";
      inp.value = curName;
      wb.textContent = "";
      wb.appendChild(inp);
      inp.focus();
      inp.select();
      var done = false;
      function finish(commit) {
        if (done) return;
        done = true;
        var next = (inp.value || "").trim();
        if (!commit || !next || next === curName) {
          wb.textContent = origHtml;
          return;
        }
        window.WSAPI.projectRename(serialProject.dir, idx, next).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "重命名失败");
          renderSerialChapters(r.chapters, serialChapter, r.volumes || []);
          setSerialPaperTitle(next);
          wb.classList.remove("title-saved-flash");
          void wb.offsetWidth;
          wb.classList.add("title-saved-flash");
          flashStatus("章节已重命名为：" + next, "ok");
        }).catch(function (err) {
          wb.textContent = origHtml;
          flashStatus("重命名失败：" + err.message, "err");
        });
      }
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); finish(true); }
        else if (e.key === "Escape") { e.preventDefault(); finish(false); }
      });
      inp.addEventListener("blur", function () { finish(true); });
    });
  })();

  function syncPaperEndNav() {
    var box = $("#paperEnd");
    var prev = $("#btnPrevChap");
    var next = $("#btnNextChap");
    if (!box || !prev || !next) return;
    var n = serialChapTitles.length;
    box.hidden = n <= 1;
    prev.disabled = serialChapter <= 0;
    next.disabled = serialChapter >= n - 1;
  }

  function stepSerialChapter(delta) {
    if (!serialProject || !serialProject.dir) return;
    var want = serialChapter + delta;
    if (want < 0 || want >= serialChapTitles.length) return;
    var dir = serialProject.dir;
    ensureSerialSaved().then(function (ok) {
      if (!ok) { flashStatus("当前章保存失败，先没切过去", "warn"); return; }
      if (!serialProject || serialProject.dir !== dir) return;
      serialChapter = want;
      renderSerialChapters(serialChapTitles, serialChapter, serialChapVolumes);
      loadSerialChapter();
    });
  }

  if ($("#btnPrevChap")) $("#btnPrevChap").addEventListener("click", function () { stepSerialChapter(-1); });
  if ($("#btnNextChap")) $("#btnNextChap").addEventListener("click", function () { stepSerialChapter(1); });
  document.addEventListener("keydown", function (e) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (document.body.dataset.mode !== "serial") return;
    var ed = $("#serialEditor");
    if (!ed || ed.hidden) return;
    if (e.key === "ArrowUp") { e.preventDefault(); stepSerialChapter(-1); }
    else if (e.key === "ArrowDown") { e.preventDefault(); stepSerialChapter(1); }
  });

  /* 章节操作后统一重新拉一次目录（带卷信息）。
     P0：先确保当前章未保存的改动落盘（保存失败就先不动），再拉新目录，避免晚来的整章重载把刚打的字冲掉 */
  function reloadSerialChapters(index) {
    if (!serialProject || !serialProject.dir) return;
    var dir = serialProject.dir;
    ensureSerialSaved().then(function (ok) {
      if (!ok) { flashStatus("当前章保存失败，先没刷新目录", "warn"); return; }
      if (!serialProject || serialProject.dir !== dir) return;
      return window.WSAPI.project(dir, index || 0).then(function (r) {
        if (!r || !r.ok) return;
        if (!serialProject || serialProject.dir !== dir) return;
        renderSerialChapters(r.chapters, r.index, r.volumes || []);
        loadSerialChapter();
      });
    }).catch(wsCatch("app"));
  }

  function doMoveChapter(index, delta) {
    if (!serialProject || !serialProject.dir) return;
    var dir = serialProject.dir;
    ensureSerialSaved().then(function (ok) {
      if (!ok) { flashStatus("当前章保存失败，先没移动", "warn"); return; }
      return window.WSAPI.projectMove(dir, index, delta).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "移动失败");
        reloadSerialChapters(index + delta);
        flashStatus(delta < 0 ? "已上移" : "已下移", "ok");
      });
    }).catch(function (e) {
      flashStatus("移动失败：" + e.message, "err");
    });
  }

  /* 拖拽后按新顺序重排：正文不动，只更新目录与当前章节下标 */
  function moveChapterTo(from, to) {
    if (!serialProject || !serialProject.dir) return;
    var prevTitle = currentChapterTitles()[serialChapter] || "";
    var dir = serialProject.dir;
    ensureSerialSaved().then(function (ok) {
      if (!ok) { flashStatus("当前章保存失败，先没排序", "warn"); return; }
      return window.WSAPI.projectMoveTo(dir, from, to).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "排序失败");
        var list = r.chapters || [];
        var cur = list.indexOf(prevTitle);
        if (cur < 0) cur = 0;
        serialChapter = cur;
        renderSerialChapters(list, cur, r.volumes || []);
        flashStatus("已移动到第 " + (r.index + 1) + " 章", "ok");
      });
    }).catch(function (e) {
      flashStatus("排序失败：" + e.message, "err");
    });
  }

  function doDeleteChapter(index) {
    if (!serialProject || !serialProject.dir) return;
    var dir = serialProject.dir;
    ensureSerialSaved().then(function (ok) {
      if (!ok) { flashStatus("当前章保存失败，先没删除", "warn"); return; }
      return window.WSAPI.projectDelete(dir, index).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
        reloadSerialChapters(Math.max(0, index - 1));
        flashStatus("已放进项目里的「回收」目录", "ok");
      });
    }).catch(function (e) {
      flashStatus("删除失败：" + e.message, "err");
    });
  }

  function paintSerialLore() {
    var btn = $("#btnSerialLore");
    if (!btn) return;
    function apply(hit) {
      /* 这个按钮不是开关：不常亮（进界面时不应带 .on）；绑定状态只写在 title / aria-label 里 */
      btn.classList.remove("on");
      if (hit) {
        btn.title = "设定：" + (hit.name || "未命名") + "（点击打开设定集 · 右键更换绑定）";
        btn.setAttribute("aria-label", "设定：" + (hit.name || "未命名"));
      } else {
        btn.title = "设定：未绑定（点击提示 · 右键绑定设定作品）";
        btn.setAttribute("aria-label", "设定：未绑定");
      }
    }
    if (!window.WSAPI || !window.WSAPI.available || !window.WSAPI.lore) { apply(null); return; }
    window.WSAPI.lore().then(function (r) {
      var doc = r && r.lore, ws = (doc && doc.works) || [], hit = null;
      if (!Array.isArray(ws) && ws && typeof ws === "object") ws = Object.keys(ws).map(function (k) { return ws[k]; });
      ws.forEach(function (w) { if (serialProject && w.id === serialProject.loreWorkId) hit = w; });
      apply(hit);
    }).catch(function () { apply(null); });
  }
  function renderSerialLoreLinks() {
    var box = $("#serialLoreLinks");
    if (!box) return;
    var links = (window.WSLore && window.WSLore.linkedOutlines && serialProject && serialProject.dir && serialChapterFile)
      ? window.WSLore.linkedOutlines(serialProject.dir, serialChapterFile) : [];
    if (!links.length) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    box.innerHTML = '<span class="sll-title">本章关联大纲：</span>' + links.map(function (x) {
      return '<button type="button" class="sll-chip' + (x.resolved ? " done" : "") + '" data-wid="' + esc(x.workId || "") + '" data-oid="' + esc(x.id || "") + '">' +
        (x.resolved ? "✓ " : (x.foreshadow ? "伏笔·" : "")) + esc(x.title || "未命名") + "</button>";
    }).join("");
    $$(".sll-chip", box).forEach(function (b) {
      b.addEventListener("click", function () { if (window.WSJump) window.WSJump.openLore(b.dataset.wid, "outlines", b.dataset.oid); });
    });
  }
  /* 纸页页眉：左 = 项目名，右 = 当前章名（读 #wbTitle 的「项目 · 章」） */
  function paintSerialPaperHead() {
    var l = $("#paperHeadLeft"), r = $("#paperHeadRight");
    if (!l || !r) return;
    var raw = ($("#wbTitle") && $("#wbTitle").textContent) || "";
    var parts = raw.split(" · ");
    l.textContent = parts[0] || "";
    r.textContent = parts.length > 1 ? parts.slice(1).join(" · ") : "";
  }

  /* ---------- 纸页第一行：大号宋体章节标题（改这里 = 改章节名，目录跟着变） ---------- */
  function setSerialPaperTitle(title) {
    var el = $("#paperTitle");
    var t = String(title || "").replace(/^\d{3}\s+/, "");
    if (el && document.activeElement !== el) el.textContent = t;
    if (!serialProject) return;
    if ($("#wbTitle")) $("#wbTitle").textContent = serialProject.title + " · " + t;
    if ($("#wintitle")) $("#wintitle").textContent = "连载 · " + serialProject.title + " · " + t;
    paintSerialPaperHead();
  }

  function initPaperTitle() {
    var el = $("#paperTitle");
    if (!el || el.__wsBound) return;
    el.__wsBound = true;
    var before = "";
    el.addEventListener("focus", function () { before = (el.textContent || "").trim(); });
    el.addEventListener("keydown", function (e) {
      if (e.isComposing) return;
      if (e.key === "Enter") {
        e.preventDefault();
        el.blur();
        if (cmSerial) {
          try {
            cmSerial.dispatch({ selection: { anchor: 0 } });
            cmSerial.focus();
          } catch (_err) { /* 忽略 */ }
        }
      }
      else if (e.key === "Escape") { e.preventDefault(); el.textContent = before; el.blur(); }
    });
    el.addEventListener("paste", function (e) {
      var cd = e.clipboardData || window.clipboardData;
      var txt = cd ? String(cd.getData("text") || "").replace(/\s+/g, " ").trim() : "";
      e.preventDefault();
      if (!txt) return;
      if (document.execCommand) document.execCommand("insertText", false, txt);
      else el.textContent = (el.textContent || "") + txt;
    });
    el.addEventListener("input", function () {
      if ((el.textContent || "").indexOf("\n") >= 0) el.textContent = el.textContent.replace(/\s+/g, " ");
    });
    el.addEventListener("blur", function () {
      if (!serialProject || !serialProject.dir || !window.WSAPI || !window.WSAPI.available) return;
      var name = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!name) { name = before || "未命名章节"; el.textContent = name; }
      if (name === before) return;
      var dir = serialProject.dir, idx = serialChapter;
      window.WSAPI.projectRename(dir, idx, name).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "重命名失败");
        if (!serialProject || serialProject.dir !== dir || serialChapter !== idx) return;
        renderSerialChapters(r.chapters || [], serialChapter, r.volumes || []);
        setSerialPaperTitle(name);
        flashStatus("已重命名为：" + name, "ok");
      }).catch(function (err) {
        el.textContent = before || "";
        flashStatus("重命名失败：" + err.message, "err");
      });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initPaperTitle);
  else initPaperTitle();

  /* P0：切换章节 / 项目、重排、删除、新建之前，先把当前章还没存的改动落盘（走 saveNow 串行队列）。
     保存失败（dirty 还在）时返回 false，调用方先别切，等 5 秒自动重试或手动 Ctrl+S */
  function ensureSerialSaved() {
    if (!dirty) return Promise.resolve(true);
    if (!(document.body.dataset.mode === "serial" && serialProject && serialProject.dir &&
          cmSerial && window.WSAPI && window.WSAPI.available)) return Promise.resolve(true);
    return Promise.resolve(saveNow(true)).then(function () { return !dirty; }, function () { return !dirty; });
  }

  var serialLoadSeq = 0;   /* 连载章节加载序号：晚到的旧响应一律丢弃，避免把别的章灌进当前正文 */
  var serialOpenSeq = 0;   /* 打开项目的请求序号：快速连点两张卡时，晚到的旧响应一律丢弃 */
  function loadSerialChapter() {
    if (!serialProject || !serialProject.dir || !window.WSAPI || !window.WSAPI.available) return;
    var seq = ++serialLoadSeq;
    var dir = serialProject.dir, chIdx = serialChapter, proj = serialProject;
    window.WSAPI.project(dir, chIdx).then(function (r) {
      if (seq !== serialLoadSeq) return;                                   /* 已点了别的章 / 别的项目 */
      if (!serialProject || serialProject !== proj || serialProject.dir !== dir || serialChapter !== chIdx) return;
      if (!r || !r.ok || !cmSerial) return;
      serialChapterFile = (r.files || [])[chIdx] || "";
      serialChapterChars = (r.text || "").replace(/\s/g, "").length;
      renderSerialLoreLinks();
      setDocText(cmSerial, r.text);
      if (typeof applySerialStyleData === "function") applySerialStyleData(r.styles || []);
      dirty = false;
      clearAutosave();
      setSaveState("已打开 " + r.title);
      setSerialPaperTitle(r.title);
      paintSerialGauge((r.text || "").replace(/\s/g, "").length);
      paintWordCount();
      syncPaperEndNav();
      var desk = document.querySelector("#view-serial .paper-desk");
      if (desk) desk.scrollTop = 0;
      var paper = $("#serialPaper");
      if (paper && !ANIM.reduced()) {
        paper.style.opacity = "0.45";
        paper.style.transform = "translateY(4px)";
        requestAnimationFrame(function () {
          paper.style.transition = "opacity 140ms cubic-bezier(.16,1,.3,1), transform 140ms cubic-bezier(.16,1,.3,1)";
          paper.style.opacity = "1";
          paper.style.transform = "none";
          setTimeout(function () {
            paper.style.transition = "";
            paper.style.opacity = "";
            paper.style.transform = "";
          }, 160);
        });
      }
      if (window.__wsFocusPaperTitle) {
        window.__wsFocusPaperTitle = false;
        var pt = $("#paperTitle");
        if (pt) {
          pt.focus();
          try {
            var rg = document.createRange();
            rg.selectNodeContents(pt);
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(rg);
          } catch (_err) { /* 忽略 */ }
        }
      }
    }).catch(wsCatch("app"));
  }

  function projectCardHTML(p) {
    var pct = p.ch ? Math.round((p.done / p.ch) * 100) : 0;
    var inner = p.cover
      ? '<img class="cover-img" src="' + esc(p.cover) + '" alt="">' +
        '<i class="cv-progress" style="width:' + pct + '%"></i>' +
        '<span class="cvhover">继续写 →</span>'
      : '<i class="cv-art" aria-hidden="true"></i>' +
        '<span class="cv-wm" aria-hidden="true">' + esc(coverMark(p.title)) + '</span>' +
        '<span class="cv-top">' + esc(p.sub) + '</span>' +
        '<span class="cv-title">' + esc(p.title) + '</span>' +
        '<span class="cv-meta">已写 ' + p.done + ' / ' + p.ch + ' 章</span>' +
        '<i class="cv-progress" style="width:' + pct + '%"></i>' +
        '<span class="cvhover">继续写 →</span>';
    return '<button class="bookcard" data-id="' + esc(String(p.id)) + '" aria-label="打开项目 ' + esc(p.title) + '">' +
      '<span class="cover' + (p.cover ? " has-img" : "") + '"' +
        (p.cover ? "" : ' data-art="' + (p.art || 0) + '"') +
        ' style="--c1:' + p.c1 + ';--c2:' + p.c2 + ';--c3:' + (p.c3 || "#7f9cf5") + '">' +
        inner +
      '</span>' +
      '<span class="cardmeta"><b>' + esc(p.title) + '</b>' +
        '<span>连载 ' + pct + '% · ' + p.done + '/' + p.ch + ' 章 · ' + p.words + '字</span></span>' +
    '</button>';
  }

  function renderSerialLibrary(filter) {
    if (!serialGrid) return;
    var kw = (filter || "").trim();
    var list = projects.filter(function (p) {
      if (!kw) return true;
      if (window.wsNameMatch) return window.wsNameMatch((p.title || "") + " " + (p.sub || ""), kw);
      return p.title.indexOf(kw) >= 0 || p.sub.indexOf(kw) >= 0;
    });
    serialGrid.innerHTML = list.length
      ? list.map(projectCardHTML).join("")
      : window.emptyHTML({ icon: "pen", title: "还没有连载项目", desc: "建一部作品，分卷管理章节、大纲、设定集与每日字数", btnText: "＋ 新建项目", btnTarget: "#btnNewProj" });
    var cnt = $("#serialCount");
    if (cnt) cnt.textContent = list.length + " 个";
    $$(".bookcard", serialGrid).forEach(function (el) {
      el.addEventListener("click", function () { openSerialBook(el.dataset.id); });
    });
  }

  /* ---------- 项目卡右键：更换 / 恢复封面 ---------- */
  function projAction(proj, act) {
    if (act === "cover") {
      if (!(window.pywebview && window.pywebview.api && window.pywebview.api.pick_image)) {
        flashStatus("桌面版才能选择封面图片", "warn");
        return;
      }
      window.pywebview.api.pick_image().then(function (p) {
        if (!p) return null;
        return window.WSAPI.setProjectCover(proj.dir, p);
      }).then(function (r) {
        if (!r) return;
        if (!r.ok) throw new Error(r.error || "设置封面失败");
        proj.cover = r.cover
          ? "/api/project/cover?dir=" + encodeURIComponent(proj.dir) + "&v=" + encodeURIComponent(r.cover)
          : "";
        renderSerialLibrary($("#serialSearch").value);
        flashStatus("封面已更新", "ok");
      }).catch(function (err) {
        flashStatus("设置封面失败：" + err.message, "err");
      });
      return;
    }

    if (act === "cover-reset") {
      window.WSAPI.setProjectCover(proj.dir, "").then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "恢复默认封面失败");
        proj.cover = "";
        renderSerialLibrary($("#serialSearch").value);
        flashStatus("已恢复默认封面", "ok");
      }).catch(function (err) {
        flashStatus("恢复默认封面失败：" + err.message, "err");
      });
    }
  }

  /* 删掉整个项目（右键项目卡 → 删除项目）：后端 rmtree 整个项目文件夹，二次确认 */
  function removeProject(proj) {
    if (!proj || !proj.dir) return;
    askConfirm("删除项目「" + (proj.title || "未命名") + "」？",
      "整个项目文件夹都会被删掉：章节、回收站里的备份、封面记录一起没，找不回来。想留着的话请先导出",
      { danger: true, okLabel: "删除项目" }).then(function (ok) {
      if (!ok) return;
      window.WSAPI.projectRemove(proj.dir).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
        flashStatus("已删除项目：" + (proj.title || ""), "ok");
        loadProjects();
      }).catch(function (err) {
        flashStatus("删除项目失败：" + err.message, "err");
      });
    });
  }

  if (serialGrid) {
    serialGrid.addEventListener("contextmenu", function (e) {
      var card = e.target.closest(".bookcard");
      if (!card || !window.WSAPI || !window.WSAPI.available) return;
      var hit = null;
      projects.forEach(function (p) { if (String(p.id) === String(card.dataset.id)) hit = p; });
      if (!hit || !hit.real) return;
      e.preventDefault();
      openMenu([
        { label: "更换封面…", act: function () { projAction(hit, "cover"); } },
        { label: "恢复默认封面", act: function () { projAction(hit, "cover-reset"); } },
        { sep: true },
        { label: "删除项目…", danger: true, act: function () { removeProject(hit); } }
      ], { x: e.clientX, y: e.clientY });
    });
  }

  function openSerialBook(id, startIndex) {
    var p = null, i;
    for (i = 0; i < projects.length; i++) {
      if (String(projects[i].id) === String(id)) p = projects[i];
    }
    if (!p) return;
    var openSeq = ++serialOpenSeq;

    /* 真实项目：先拉 project.json 与最后一章正文（-1 = 最后一章） */
    if (p.real && p.dir && window.WSAPI && window.WSAPI.available) {
      var reqDir = p.dir;
      ensureSerialSaved().then(function (ok) {
        if (openSeq !== serialOpenSeq) return;
        if (!ok) { flashStatus("当前章保存失败，先没切换项目", "warn"); return; }
        return window.WSAPI.project(reqDir, startIndex).then(function (r) {
          if (openSeq !== serialOpenSeq) return;                 /* 过期响应：又点开了别的项目 */
          if (!r || !r.ok) {
            flashStatus("打不开项目：" + ((r && r.error) || "未知错误"), "err");
            return;
          }
          serialProject = p;
          serialProject.goal = (r.project && r.project.goal) || 3000;
          serialProject.loreWorkId = (r.project && r.project.loreWorkId) || p.loreWorkId || "";
          serialChapterFile = (r.files && r.files[r.index]) || "";
          renderSerialChapters(r.chapters, r.index, r.volumes || []);
          loadSerialChapter();
          showSerialEditor(p);
        });
      }).catch(function (e) {
        flashStatus("打不开项目：" + e.message, "err");
      });
      return;
    }

    serialProject = p;
    /* 演示项目也按标题重建章节列表，保证点击有选中态 */
    var demoTitles = [];
    $$("#serialList .citem").forEach(function (el) {
      var t = el.querySelector(".ct");
      demoTitles.push(t ? t.textContent : "");
    });
    if (demoTitles.length) renderSerialChapters(demoTitles, 0, []);
    showSerialEditor(p);
  }

  /* ---------- 每日字数统计：侧栏今日卡 + 连载仪表 + 7 天柱状图 ----------
     （只保留下面这一份 loadStats；以前这里还有一份同名函数，被后者覆盖成死代码） */

  /* 左栏书名 / 统计 / 进度条跟着当前项目走 */
  function paintSerialSide(p) {
    var pct = p.ch ? Math.round((p.done / p.ch) * 100) : 0;
    if ($("#serialBookTitle")) $("#serialBookTitle").textContent = p.title;
    if ($("#serialBookSub")) $("#serialBookSub").textContent = p.ch + " 章 · " + p.words + " 字";
    if ($("#serialBarFill")) $("#serialBarFill").style.width = pct + "%";
    if ($("#serialBarText")) $("#serialBarText").textContent = p.done + " / " + p.ch;
  }

  /* 仪表按当前章节字数实时算，不再用写死的演示数 */
  function paintSerialGauge(chars) {
    var goal = (serialProject && serialProject.goal) || 3000;
    var pct = goal ? Math.min(100, Math.round((chars / goal) * 100)) : 0;
    var bar = $("#gaugeBar");
    if (bar) bar.style.strokeDashoffset = String(Math.round(113 - (113 * pct) / 100));
    if ($("#gaugePct")) $("#gaugePct").textContent = pct + "%";
    /* 「今日已写」由 loadStats() 统一维护（全局统计），这里只更新本章相关 */
    if ($("#gaugeChapter")) {
      $("#gaugeChapter").textContent =
        chars.toLocaleString("zh-CN") + " / " + goal.toLocaleString("zh-CN");
    }
    if ($("#gaugeRemain")) {
      $("#gaugeRemain").textContent = Math.max(0, goal - chars).toLocaleString("zh-CN");
    }
    paintSpeed();
  }


  /* ================================================================
     连载发布页快捷跳转圆球：左键打开当前站点，右键配置多站点
     ================================================================ */
  var pubDraftSites = null;
  var pubDraftCurrentId = "";

  function pubNormalizeUrl(raw) {
    var u = String(raw || "").trim();
    if (!u) return "";
    if (!/^https?:\/\//i.test(u)) {
      if (/^[\w.-]+\.[a-z]{2,}(?:[/:?#].*)?$/i.test(u)) u = "https://" + u;
      else return "";
    }
    try {
      var parsed = new URL(u);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      return parsed.href;
    } catch (e) {
      return "";
    }
  }

  function pubActiveSite() {
    var hit = null;
    (publishSites || []).forEach(function (x) { if (x && x.id === publishActiveId) hit = x; });
    return hit;
  }

  function renderPubBall() {
    var ball = $("#serialPubBall");
    var btn = $("#btnPubPage");
    var active = pubActiveSite();
    var label = active
      ? ("发布页：" + (active.name || "发布页") + "（左键打开 / 右键设置）")
      : "发布页：还没设置，点一下就能配好";
    var aria = active ? ("打开发布页：" + (active.name || "发布页")) : "配置发布页";
    [ball, btn].forEach(function (el) {
      if (!el) return;
      el.title = label;
      el.setAttribute("aria-label", aria);
      el.classList.toggle("is-empty", !active);
    });
  }

  function openExternalUrl(url) {
    var clean = pubNormalizeUrl(url);
    if (!clean) { flashStatus("这个链接好像不太对，要带上 http:// 或 https:// 开头", "warn"); return false; }
    if (window.pywebview && window.pywebview.api && typeof window.pywebview.api.open_external === "function") {
      try {
        window.pywebview.api.open_external(clean).then(function (r) {
          if (r && r.ok === false) flashStatus("打开失败：" + (r.error || "未知错误"), "err");
        }).catch(function (e) { flashStatus("打开失败：" + ((e && e.message) || e), "err"); });
      } catch (e) {
        flashStatus("打开失败：" + ((e && e.message) || e), "err");
      }
    } else {
      try {
        window.open(clean, "_blank", "noopener,noreferrer");
      } catch (e) {
        flashStatus("打开失败：" + ((e && e.message) || e), "err");
        return false;
      }
    }
    return true;
  }

  function openPubBallLink() {
    var active = pubActiveSite();
    if (!active) {
      flashStatus("还没加过发布页链接，右键圆球就能添上", "warn");
      openPubLinkModal();
      return;
    }
    if (openExternalUrl(active.url)) flashStatus("已打开发布页：" + (active.name || "发布页"), "ok");
  }

  function pubDraftGet(id) {
    var hit = null;
    (pubDraftSites || []).forEach(function (x) { if (x && x.id === id) hit = x; });
    return hit;
  }

  function renderPubModal() {
    var sel = $("#pubSiteSelect");
    var nameInp = $("#pubSiteName");
    var urlInp = $("#pubSiteUrl");
    var hint = $("#pubSiteHint");
    if (!sel || !nameInp || !urlInp) return;
    pubDraftSites = pubDraftSites || [];
    if (!pubDraftSites.length) pubDraftCurrentId = "";
    var cur = pubDraftGet(pubDraftCurrentId);
    if (!cur && pubDraftSites.length) {
      pubDraftCurrentId = pubDraftSites[0].id;
      cur = pubDraftSites[0];
    }
    sel.innerHTML = pubDraftSites.length
      ? pubDraftSites.map(function (s) {
          return '<option value="' + esc(s.id) + '">' + esc(s.name || "未命名站点") + "</option>";
        }).join("")
      : '<option value="">还没有站点</option>';
    sel.value = pubDraftCurrentId;
    sel.disabled = !pubDraftSites.length;
    nameInp.value = cur ? (cur.name || "") : "";
    urlInp.value = cur ? (cur.url || "") : "";
    nameInp.disabled = !cur;
    urlInp.disabled = !cur;
    if ($("#pubSiteDelete")) $("#pubSiteDelete").disabled = !cur;
    if (hint) {
      hint.className = "pub-link-tip";
      hint.textContent = cur
        ? "记得带上 http:// 或 https:// 开头，左键点圆球就能打开当前站点"
        : "还没有发布页呢，点「＋ 新建站点」加上第一个吧";
    }
  }

  function openPubLinkModal() {
    var m = $("#pubLinkModal");
    if (!m) return;
    pubDraftSites = (publishSites || []).map(function (x) {
      return { id: String(x.id || ""), name: String(x.name || ""), url: String(x.url || "") };
    });
    pubDraftCurrentId = pubDraftSites.some(function (x) { return x.id === publishActiveId; })
      ? publishActiveId : (pubDraftSites[0] ? pubDraftSites[0].id : "");
    renderPubModal();
    m.hidden = false;
    setTimeout(function () {
      var cur = pubDraftGet(pubDraftCurrentId);
      var focusEl = cur ? $("#pubSiteName") : $("#pubSiteAdd");
      if (focusEl) { try { focusEl.focus(); } catch (e) { /* 忽略 */ } }
    }, 40);
  }

  function closePubLinkModal() {
    var m = $("#pubLinkModal");
    if (m) m.hidden = true;
    pubDraftSites = null;
    pubDraftCurrentId = "";
  }

  (function bindSerialPubBall() {
    var ball = $("#serialPubBall");
    if (ball) {
      ball.addEventListener("click", function (e) {
        e.preventDefault();
        openPubBallLink();
      });
      ball.addEventListener("contextmenu", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openPubLinkModal();
      });
    }
    /* 项目库顶部「发布页」按钮：左键打开发布页 / 右键设置（和旧悬浮球同一套行为） */
    var pubBtn = $("#btnPubPage");
    if (pubBtn) {
      pubBtn.addEventListener("click", function (e) {
        e.preventDefault();
        openPubBallLink();
      });
      pubBtn.addEventListener("contextmenu", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openPubLinkModal();
      });
    }
    var sel = $("#pubSiteSelect");
    if (sel) sel.addEventListener("change", function () {
      pubDraftCurrentId = this.value;
      var cur = pubDraftGet(this.value);
      if ($("#pubSiteName")) $("#pubSiteName").value = cur ? (cur.name || "") : "";
      if ($("#pubSiteUrl")) $("#pubSiteUrl").value = cur ? (cur.url || "") : "";
      if ($("#pubSiteDelete")) $("#pubSiteDelete").disabled = !cur;
    });
    function syncPubDraftField(field, value) {
      var cur = pubDraftGet(pubDraftCurrentId);
      if (!cur) return;
      cur[field] = value;
      if (field === "name" && sel && sel.options[sel.selectedIndex]) {
        sel.options[sel.selectedIndex].textContent = String(value || "").trim() || "未命名站点";
      }
    }
    if ($("#pubSiteName")) $("#pubSiteName").addEventListener("input", function () {
      syncPubDraftField("name", this.value);
    });
    if ($("#pubSiteUrl")) $("#pubSiteUrl").addEventListener("input", function () {
      syncPubDraftField("url", this.value);
      if ($("#pubSiteHint")) {
        $("#pubSiteHint").className = "pub-link-tip";
        $("#pubSiteHint").textContent = "记得带上 http:// 或 https:// 开头，左键点圆球就能打开当前站点";
      }
    });
    if ($("#pubSiteAdd")) $("#pubSiteAdd").addEventListener("click", function () {
      if (!Array.isArray(pubDraftSites)) pubDraftSites = [];
      var id = "p_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
      var item = { id: id, name: "我的发布页", url: "" };
      pubDraftSites.push(item);
      pubDraftCurrentId = id;
      renderPubModal();
      var nameEl = $("#pubSiteName");
      if (nameEl) { nameEl.focus(); nameEl.select(); }
    });
    if ($("#pubSiteDelete")) $("#pubSiteDelete").addEventListener("click", function () {
      if (!pubDraftSites || !pubDraftCurrentId) return;
      var idx = -1;
      pubDraftSites.forEach(function (x, i) { if (x.id === pubDraftCurrentId) idx = i; });
      if (idx < 0) return;
      pubDraftSites.splice(idx, 1);
      var next = pubDraftSites[Math.min(idx, pubDraftSites.length - 1)];
      pubDraftCurrentId = next ? next.id : "";
      renderPubModal();
    });
    if ($("#pubSiteCancel")) $("#pubSiteCancel").addEventListener("click", closePubLinkModal);
    var pubModalEl = $("#pubLinkModal");
    if (pubModalEl) pubModalEl.addEventListener("click", function (e) {
      if (e.target === pubModalEl) closePubLinkModal();
    });
    if ($("#pubSiteSave")) $("#pubSiteSave").addEventListener("click", function () {
      var list = pubDraftSites || [];
      var nextSites = [];
      for (var i = 0; i < list.length; i++) {
        var s = list[i] || {};
        var name = String(s.name || "").trim().slice(0, 24) || ("发布页 " + (i + 1));
        var raw = String(s.url || "").trim();
        var url = pubNormalizeUrl(raw);
        if (!url) {
          if ($("#pubSiteSelect")) $("#pubSiteSelect").value = s.id || "";
          pubDraftCurrentId = s.id || "";
          if ($("#pubSiteName")) $("#pubSiteName").value = name;
          if ($("#pubSiteUrl")) $("#pubSiteUrl").value = raw;
          if ($("#pubSiteHint")) {
            $("#pubSiteHint").className = "pub-link-tip err";
            $("#pubSiteHint").textContent = "「" + name + "」的链接好像不太对，要填 http:// 或 https:// 开头的网址";
          }
          return;
        }
        nextSites.push({ id: String(s.id || ("p_" + (i + 1))), name: name, url: url });
      }
      publishSites = nextSites;
      if (!publishSites.some(function (x) { return x.id === pubDraftCurrentId; })) {
        publishActiveId = publishSites.length ? publishSites[0].id : "";
      } else {
        publishActiveId = pubDraftCurrentId;
      }
      renderPubBall();
      closePubLinkModal();
      if (typeof saveSettings === "function") saveSettings();
      flashStatus(publishSites.length ? ("已保存发布页：" + (pubActiveSite() ? pubActiveSite().name : "发布页")) : "已清空发布页链接", "ok");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      var m = $("#pubLinkModal");
      if (!m || m.hidden) return;
      if (document.activeElement && document.activeElement.id && document.activeElement.id.indexOf("pubSite") === 0) {
        e.preventDefault();
        var sv = $("#pubSiteSave");
        if (sv) sv.click();
      } else if (document.activeElement && document.activeElement.id === "pubSiteAdd") {
        e.preventDefault();
        $("#pubSiteAdd").click();
      }
    });
    renderPubBall();
  })();

/* ===== src/app/11a-serial-export.js ===== */
  /* ---------- 打字速度：从本次会话第一次输入开始累计 ---------- */
  /* ---------- 打字速度：最近 60 秒滑动窗口，输入即刷新 ---------- */
  var speedLog = [];                 /* [{ t, n }] 每次输入的净增量 */
  var speedStart = 0;
  var SPEED_WINDOW = 60000;          /* 统计窗口：最近 60 秒 */
  var speedPaintTimer = 0;

  function trackTyping(u) {
    if (loadingDoc) return;          /* 打开文件 / 切章节不算打字 */
    var add = 0;
    u.changes.iterChanges(function (fromA, toA, fromB, toB, inserted) {
      add += inserted.length - (toA - fromA);
    });
    if (add <= 0) return;
    var now = Date.now();
    if (!speedStart) speedStart = now;
    speedLog.push({ t: now, n: add });
    if (speedLog.length > 800) speedLog.splice(0, speedLog.length - 800);
    /* 打字时立即刷新（防抖 400ms），不用等定时器 */
    clearTimeout(speedPaintTimer);
    speedPaintTimer = setTimeout(paintSpeed, 400);
  }

  function paintSpeed() {
    var el = $("#gaugeSpeed");
    if (!el) return;
    var now = Date.now();
    while (speedLog.length && now - speedLog[0].t > SPEED_WINDOW) speedLog.shift();

    var chars = 0;
    for (var i = 0; i < speedLog.length; i++) chars += speedLog[i].n;

    if (!speedStart || !chars) {
      el.textContent = (speedStart && now - speedStart < SPEED_WINDOW) ? "…" : "—";
      return;
    }
    /* 窗口内从最早一次输入算到现在；不足 1.5 秒按 1.5 秒算，避免刚敲两个字就爆表 */
    var firstT = speedLog.length ? speedLog[0].t : now;
    var dur = Math.max(1500, now - firstT);
    el.textContent = Math.round(chars / dur * 3600000).toLocaleString("zh-CN") + " 字/时";
  }
  setInterval(paintSpeed, 1000);

  /* 程序性整篇替换（打开文件 / 切标签 / 切章节）不算打字速度 */
  var loadingDoc = false;

  function setDocText(view, text) {
    if (!view) return;
    loadingDoc = true;
    try {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        selection: { anchor: 0 }
      });
    } finally {
      loadingDoc = false;
    }
    /* 整篇替换后直接以新文本为准，别沿用增量结果 */
    wordCounts.set(view, nonWsLen(text));
    /* 换文档后旧的匹配位置全部失效：查找栏开着就重算 */
    if (fbOpen && !isReadMode() && findQuery) refreshFind();
  }

  /* 每日统计：侧栏「今日」卡 + 仪表「今日已写」+ 近 7 天柱状图 */
  function paintStats(s) {
    if (!s) return;
    lastStats = s;
    if (!s) return;
    var today = Number(s.today) || 0;
    var goal = Math.max(100, Number(dailyGoal) || 12000);
    if ($("#todayGoalLabel")) $("#todayGoalLabel").textContent = "/ " + goal.toLocaleString("zh-CN") + " 字";
    if ($("#todayChars")) $("#todayChars").textContent = today.toLocaleString("zh-CN");
    var pct = Math.max(0, Math.min(1, today / goal));
    if ($("#todayBar")) {
      $("#todayBar").style.width = (pct * 100).toFixed(1) + "%";
    }
    if ($("#todayRing")) {
      $("#todayRing").style.strokeDashoffset = String((100 - pct * 100).toFixed(1));
    }
    if ($("#gaugeToday")) $("#gaugeToday").textContent = today.toLocaleString("zh-CN");
    if ($("#stToday")) $("#stToday").textContent = "今日 " + today.toLocaleString("zh-CN") + " / " + goal.toLocaleString("zh-CN");

    var rawDays = s.last7 || [];
    var days = rawDays.map(function (d) { return Number(d && d.chars) || 0; });
    var max = Math.max.apply(null, days.concat([1]));
    var bars = $("#sparkBars");
    if (bars) {
      bars.innerHTML = rawDays.map(function (d, i) {
        var v = Number(d && d.chars) || 0;
        var date = String((d && d.date) || "");
        var md = date.length >= 10 ? date.slice(5).replace("-", "/") : date;
        var barPct = Math.max(4, Math.round((v / max) * 100));
        var lbl = v >= 10000 ? ((v / 10000).toFixed(1).replace(/\.0$/, "") + "万")
          : (v >= 1000 ? ((v / 1000).toFixed(1).replace(/\.0$/, "") + "k") : String(v));
        return '<div class="spark-col' + (i === rawDays.length - 1 ? " today" : "") +
          '" title="' + esc(date + "：" + v.toLocaleString("zh-CN") + " 字") + '">' +
          '<span class="spark-val">' + esc(lbl) + "</span>" +
          '<div class="spark-track"><i style="height:' + barPct + '%"></i></div>' +
          '<span class="spark-date">' + esc(md) + "</span></div>";
      }).join("");
    }
    if ($("#streakText")) {
      $("#streakText").textContent = (s.streak || 0) > 0 ? ("连更 " + s.streak + " 天") : "今天还没动笔呢";
    }

    var raw84 = s.last84 || [];
    var grid = $("#heatGrid");
    if (grid && raw84.length) {
      var total84 = 0, active84 = 0, max84 = 0;
      raw84.forEach(function (d) {
        var v = Number(d && d.chars) || 0;
        total84 += v;
        if (v > 0) active84++;
        if (v > max84) max84 = v;
      });
      var scaleRef = Math.max(goal, max84, 1000);
      var weeks = ["日", "一", "二", "三", "四", "五", "六"];
      grid.innerHTML = raw84.map(function (d, i) {
        var v = Number(d && d.chars) || 0;
        var date = String((d && d.date) || "");
        var lv = v <= 0 ? 0 : (v >= scaleRef * 0.75 ? 4 : (v >= scaleRef * 0.4 ? 3 : (v >= scaleRef * 0.15 ? 2 : 1)));
        var wd = "";
        if (date.length === 10) {
          var dt = new Date(date + "T00:00:00");
          if (!isNaN(dt.getTime())) wd = "（周" + weeks[dt.getDay()] + "）";
        }
        var tip = date + wd + "：" + v.toLocaleString("zh-CN") + " 字";
        return '<button type="button" class="hm-cell lv-' + lv + (i === raw84.length - 1 ? " today on" : "") + '" data-tip="' + esc(tip) + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '"></button>';
      }).join("");
      if ($("#heatSum")) {
        var sumLbl = total84 >= 10000 ? ((total84 / 10000).toFixed(1).replace(/\.0$/, "") + " 万字") : (total84.toLocaleString("zh-CN") + " 字");
        $("#heatSum").textContent = active84 + " 天 · " + sumLbl;
      }
      var lastTip = grid.lastElementChild ? grid.lastElementChild.getAttribute("data-tip") : "";
      if ($("#heatDetail") && lastTip) $("#heatDetail").textContent = lastTip;
      if (!grid.dataset.bound) {
        grid.dataset.bound = "1";
        grid.addEventListener("mouseover", function (e) {
          var cell = e.target.closest(".hm-cell");
          if (!cell) return;
          if ($("#heatDetail")) $("#heatDetail").textContent = cell.getAttribute("data-tip") || "";
        });
        grid.addEventListener("click", function (e) {
          var cell = e.target.closest(".hm-cell");
          if (!cell) return;
          $$(".hm-cell.on", grid).forEach(function (x) { x.classList.remove("on"); });
          cell.classList.add("on");
          if ($("#heatDetail")) $("#heatDetail").textContent = cell.getAttribute("data-tip") || "";
        });
      }
    }
  }

  function loadStats() {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.stats().then(function (r) {
      if (r && r.ok) paintStats(r.stats);
    }).catch(wsCatch("app"));
  }

  function showSerialEditor(p) {
    $("#wbTitle").textContent = p.title;
    $("#wbMeta").textContent =
      "已写 " + p.done + "/" + p.ch + " 章 · " + p.words + " 字";
    if (typeof paintSerialPaperHead === "function") paintSerialPaperHead();
    paintSerialSide(p);
    paintSerialLore();
    $("#wintitle").textContent = "连载 · " + p.title;
    /* 项目库 ↔ 写作界面：和阅读器「书库 ↔ 阅读器」同一套 swapBlocks（旧页 120ms 淡出，新页 240ms 淡入上浮） */
    function reveal() {
      document.body.classList.add("writing-serial");   /* 底部工具条只在这里出现 */
      /* 进入项目默认：目录展开（进度在右侧辅助区按需打开） */
      serialCols.classList.remove("collapsed");
      $("#btnSerialSide").classList.add("on");            /* 目录展开着，按钮亮起 */
      $("#btnSerialSide").title = "收起目录（Ctrl+[）";
      if (typeof scrollSerialListToCurrent === "function") scrollSerialListToCurrent();
      ANIM.listIn($("#serialList"), ".citem");
    }
    if (typeof swapBlocks === "function") swapBlocks($("#serialLibrary"), $("#serialEditor"), reveal);
    else { $("#serialLibrary").hidden = true; $("#serialEditor").hidden = false; reveal(); }
  }

  function backToSerialLibrary() {
    function reveal() {
      document.body.classList.remove("writing-serial");
      $("#wintitle").textContent = "连载 · 项目库";
      /* 写作界面里字数/进度会变：回列表时重新拉一次项目，卡片才不会还停在旧数字 */
      if (typeof loadProjects === "function") loadProjects();
    }
    if (typeof swapBlocks === "function") swapBlocks($("#serialEditor"), $("#serialLibrary"), reveal);
    else { $("#serialEditor").hidden = true; $("#serialLibrary").hidden = false; reveal(); }
  }

  /* 连载底部「设定」按钮：
     左键 = 已绑定就直接跳到设定集对应作品 / 未绑定就弹提示去绑定；
     右键 = 弹出菜单更换绑定（含「前往设定集」「取消绑定」）。 */
  function serialLoreWorks() {
    if (!window.WSAPI || !window.WSAPI.lore) return Promise.resolve([]);
    return window.WSAPI.lore().then(function (r) {
      var ws = (r && r.lore && r.lore.works) || [];
      return Array.isArray(ws) ? ws : Object.keys(ws).map(function (k) { return ws[k]; });
    }).catch(function () { return []; });
  }

  function bindSerialLore(w) {
    if (!serialProject || !serialProject.dir || !w || !w.id) return;
    window.WSAPI.projectBind(serialProject.dir, w.id).then(function (rr) {
      if (!rr || !rr.ok) throw new Error((rr && rr.error) || "绑定失败");
      serialProject.loreWorkId = w.id; paintSerialLore(); renderSerialLoreLinks();
      flashStatus("已绑定设定作品：" + (w.name || "未命名作品") + "（点击「设定」可直达）", "ok");
    }).catch(function (err) { flashStatus("绑定失败：" + err.message, "err"); });
  }

  function openSerialLoreBindMenu(anchor) {
    if (!serialProject || !serialProject.dir) { flashStatus("先打开一个连载项目吧", "warn"); return; }
    serialLoreWorks().then(function (ws) {
      var cur = serialProject ? (serialProject.loreWorkId || "") : "";
      var items = ws.map(function (w) {
        return { label: (w.id === cur ? "✓ " : "") + (w.name || "未命名作品"), act: function () { bindSerialLore(w); } };
      });
      if (!items.length) items.push({ label: "还没有设定作品：先到设定模式新建一部", disabled: true });
      if (cur) {
        items.push({ sep: true });
        items.push({ label: "前往设定集", act: function () { if (window.WSJump) window.WSJump.openLore(cur, "characters", ""); } });
        items.push({ label: "取消绑定", act: function () {
          window.WSAPI.projectBind(serialProject.dir, "").then(function () {
            serialProject.loreWorkId = ""; paintSerialLore(); renderSerialLoreLinks(); flashStatus("已取消设定作品绑定", "ok");
          }).catch(wsCatch("app"));
        } });
      }
      openMenu(items, { anchor: anchor, placement: "up" });
    }).catch(wsCatch("app"));
  }

  if ($("#btnSerialLore")) {
    $("#btnSerialLore").addEventListener("click", function (e) {
      e.stopPropagation();
      if (!serialProject || !serialProject.dir) { flashStatus("先打开一个连载项目吧", "warn"); return; }
      if (!window.WSAPI || !window.WSAPI.lore) return;
      var dir = serialProject.dir;
      var wid = serialProject.loreWorkId || "";
      if (!wid) {
        /* 还没绑定：提示去绑定（右键按钮选作品） */
        flashStatus("还没绑定设定作品——右键「设定」按钮选一部作品绑定", "warn");
        if (window.osd) window.osd("还没绑定设定作品 · 右键「设定」按钮选一部绑定");
        return;
      }
      serialLoreWorks().then(function (ws) {
        if (!serialProject || serialProject.dir !== dir) return;
        var hit = null;
        ws.forEach(function (w) { if (w.id === wid) hit = w; });
        if (!hit) {
          serialProject.loreWorkId = ""; paintSerialLore(); renderSerialLoreLinks();
          flashStatus("之前绑定的设定作品不在了——右键「设定」按钮重新绑定", "warn");
          return;
        }
        if (window.WSJump) window.WSJump.openLore(wid, "characters", "");
      });
    });
    $("#btnSerialLore").addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
      /* 事件回调返回后 e.currentTarget 会变成 null：异步 openMenu 之前先接住按钮引用 */
      var anchor = e.currentTarget;
      openSerialLoreBindMenu(anchor);
    });
  }

  $("#btnSerialBack").addEventListener("click", backToSerialLibrary);

  /* 导入 TXT 拆章：一个或多个 txt/md → 每个按章拆成连载项目 */
  function importProjectsFromPaths(paths) {
    paths = (paths || []).filter(function (p) { return /\.(txt|md)$/i.test(String(p || "")); });
    if (!paths.length) { flashStatus("挑一个 .txt 或 .md 文件", "warn"); return; }
    var i = 0, okCount = 0, failCount = 0, firstErr = "";
    function step() {
      if (i >= paths.length) {
        if (window.WSAPI && window.WSAPI.available) loadProjects();
        flashStatus("已导入 " + okCount + " 个项目" + (failCount ? "，失败 " + failCount + "（" + firstErr + "）" : ""), failCount ? "warn" : "ok");
        return;
      }
      var p = paths[i++];
      flashStatus("正在导入 " + i + "/" + paths.length + " …", "warn");
      window.WSAPI.projectImport(p).then(function (r) {
        if (r && r.ok) okCount++; else { failCount++; if (!firstErr) firstErr = (r && r.error) || "导入失败"; }
      }).catch(function (e) {
        failCount++; if (!firstErr) firstErr = e.message || "导入失败";
      }).then(step);
    }
    step();
  }
  if ($("#btnImportProject")) {
    $("#btnImportProject").addEventListener("click", function () {
      if (window.WSAPI && window.WSAPI.available && window.pywebview && window.pywebview.api && window.pywebview.api.pick_files) {
        window.pywebview.api.pick_files().then(function (list) { if (list && list.length) importProjectsFromPaths(list); });
        return;
      }
      askText("导入 TXT 拆章（粘贴 .txt 或 .md 文件路径）", "", false).then(function (v) {
        if (v == null) return;
        importProjectsFromPaths([String(v).trim()]);
      });
    });
  }
  /* 项目库顶栏：打开导出文件夹 */
  var btnExportFolder = $("#btnExportFolder");
  if (btnExportFolder) {
    btnExportFolder.addEventListener("click", function () {
      if (!window.WSAPI || !window.WSAPI.openFolder) return;
      window.WSAPI.openFolder("exports").then(function (r) {
        if (r && r.ok) flashStatus("已打开导出文件夹", "ok");
      }).catch(wsCatch("app"));
    });
  }
  var serialSearch = $("#serialSearch");
  if (serialSearch) {
    serialSearch.addEventListener("input", function () { renderSerialLibrary(this.value); });
  }

  /* 新建项目 */
  var pd = $("#projectDialog");
  $("#btnNewProject").addEventListener("click", function () {
    $("#pdName").value = "未命名新书";
    pd.hidden = false;
    $("#pdName").focus();
    $("#pdName").select();
    if ($("#pdLore") && window.WSAPI && window.WSAPI.lore) {
      window.WSAPI.lore().then(function (r) {
        var ws = (r && r.lore && r.lore.works) || [];
        $("#pdLore").innerHTML = '<option value="">不绑定设定作品</option>' + ws.map(function (w) {
          return '<option value="' + esc(w.id || "") + '">' + esc(w.name || "未命名作品") + "</option>";
        }).join("");
      }).catch(wsCatch("app"));
    }
  });
  $("#pdCancel").addEventListener("click", function () { pd.hidden = true; });
  pd.addEventListener("click", function (e) { if (e.target === pd) pd.hidden = true; });

  $("#pdOk").addEventListener("click", function () {
    var name = ($("#pdName").value || "").trim() || "未命名新书";
    var goal = Number($("#pdGoal").value) || 3000;
    var loreWork = ($("#pdLore") && $("#pdLore").value) || "";

    /* 有本地服务：真的在磁盘上建项目目录 */
    if (window.WSAPI && window.WSAPI.available) {
      flashStatus("正在创建项目…", "warn");
      window.WSAPI.createProject(name, goal, loreWork).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "创建失败");
        pd.hidden = true;
        flashStatus("已创建项目：" + name, "ok");
        return window.WSAPI.projects();
      }).then(function (r2) {
        if (!r2 || !r2.ok) return;
        projects = r2.items.map(mapProject);
        renderSerialLibrary($("#serialSearch").value);
        var hit = projects.filter(function (x) { return x.title === name; })[0] || projects[0];
        if (hit) openSerialBook(hit.id);
      }).catch(function (e) {
        flashStatus("创建失败：" + e.message, "err");
      });
      return;
    }

    /* 浏览器演示：只建内存卡片 */
    var c = coverFor(name + Date.now());
    var p = {
      id: nextProjectId++, title: name, sub: "新项目",
      ch: 1, done: 0, words: "0", c1: c[0], c2: c[1], c3: c[2], art: c[3]
    };
    projects.unshift(p);
    renderSerialLibrary($("#serialSearch").value);
    pd.hidden = true;
    openSerialBook(p.id);
    flashStatus("已创建项目：" + name, "ok");
  });

  /* ---------- 通用确认弹层 ---------- */
  /* ---------- 通用输入弹层（新建 / 重命名章节）：askText 见 util.js ---------- */

  function currentChapterTitles() {
    var out = [];
    $$("#serialList .citem").forEach(function (x) {
      var n = x.querySelector(".cname");
      out.push(n ? (n.dataset.raw || n.textContent) : "");
    });
    return out;
  }

  /* ---------- 连载：新建 / 导出整本 ---------- */
  /* ---------- 新建：先选「新建卷 / 新建章节」 ---------- */
  function newChapterAction(asVolume) {
    if (!serialProject || !serialProject.dir) return;
    /* 新建章节：不再弹命名框，直接建一个「未命名章节」，标题到纸页第一行里改 */
    if (!asVolume) {
      var appendDir = serialProject.dir;
      ensureSerialSaved().then(function (ok) {
        if (!ok) { flashStatus("当前章保存失败，先没新建", "warn"); return; }
        return window.WSAPI.projectAppend(appendDir, "未命名章节").then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "新建失败");
          renderSerialChapters(r.chapters, r.index, r.volumes || []);
          window.__wsFocusPaperTitle = true;
          loadSerialChapter();
          flashStatus("已新建：未命名章节", "ok");
        });
      }).catch(function (e) {
        flashStatus("新建失败：" + e.message, "err");
      });
      return;
    }
    askText("新卷名称（例如：第七卷 青年期 「xxx篇」）", "", true).then(function (name) {
      if (name === null) return;          /* 只有「取消」才返回 null，留空会返回 "" */
      if (!name) {
        flashStatus("卷名不能为空", "warn");
        return;
      }
      /* 新建卷：卷名写进 volume，章节名固定「卷首」 */
      return ensureSerialSaved().then(function (ok) {
        if (!ok) throw new Error("当前章保存失败，先没新建");
        return window.WSAPI.projectAppend(serialProject.dir, "卷首", name).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "新建失败");
          renderSerialChapters(r.chapters, r.index, r.volumes || []);
          window.__wsFocusPaperTitle = true;
          loadSerialChapter();
          flashStatus("已新建卷：" + name, "ok");
        });
      });
    }).catch(function (e) {
      flashStatus("新建失败：" + e.message, "err");
    });
  }

  $("#btnNewChapter").addEventListener("click", function (e) {
    e.stopPropagation();
    if (!serialProject || !serialProject.dir) {
      flashStatus("先打开一个连载项目吧", "warn");
      return;
    }
    if (menuIsOpen()) { closeMenu(); return; }
    openMenu([
      { id: "chapter", label: "新建章节", act: function () { newChapterAction(false); } },
      { id: "volume", label: "新建卷", act: function () { newChapterAction(true); } }
    ], { anchor: e.currentTarget });
  });

  /* 「覆盖上次导出」：每个项目记住最近一次导出的路径与范围 */
  var EXPORT_KEY = "ws.lastExport";

  function readExportMap() {
    try {
      var m = JSON.parse(localStorage.getItem(EXPORT_KEY) || "{}");
      return m && typeof m === "object" ? m : {};
    } catch (e) {
      return {};
    }
  }

  function lastExport(dir) {
    return readExportMap()[String(dir || "")] || null;
  }

  function rememberExport(dir, index, path, fmt) {
    try {
      var m = readExportMap();
      m[String(dir || "")] = { path: path, index: (index === undefined ? null : index), format: fmt || "txt" };
      localStorage.setItem(EXPORT_KEY, JSON.stringify(m));
    } catch (e) { /* 隐私模式等场景静默 */ }
  }

  function shortExportName(p) {
    var s = String(p || "").split("\\").pop();
    return s.length > 22 ? s.slice(0, 20) + "…" : s;
  }

/* ===== src/app/11b-serial-export.js ===== */

  function exportMenuItems() {
    var rec = serialProject && serialProject.dir ? lastExport(serialProject.dir) : null;
    function withDir(fn) {
      return function () {
        if (!serialProject || !serialProject.dir) return;
        fn();
      };
    }
    function epubThen(index, opts) {
      return function () {
        window.WSAPI.exportEpub(serialProject.dir, index, opts).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "导出失败");
          flashStatus("已导出 EPUB（" + r.chapters + " 章" + (opts && opts.loreAppendix ? " · 含设定附录" : "") + "）：" + r.path, "ok");
        }).catch(function (err) {
          flashStatus("导出 EPUB 失败：" + err.message, "err");
        });
      };
    }
    return [
      { id: "book", label: "导出整本（TXT）", act: withDir(function () {
          runExport(undefined).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { id: "chapter", label: "导出当前章（TXT）", act: withDir(function () {
          runExport(serialChapter).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { id: "book-md", label: "导出整本（Markdown）", act: withDir(function () {
          runExport(undefined, { format: "md" }).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { id: "chapter-md", label: "导出当前章（Markdown）", act: withDir(function () {
          runExport(serialChapter, { format: "md" }).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { id: "book-docx", label: "导出整本（DOCX）", act: withDir(function () {
          runExport(undefined, { format: "docx" }).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { id: "chapter-docx", label: "导出当前章（DOCX）", act: withDir(function () {
          runExport(serialChapter, { format: "docx" }).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { sep: true },
      { id: "epub-book", label: "导出整本（EPUB）", act: withDir(epubThen(undefined)) },
      { id: "epub-chapter", label: "导出本章（EPUB）", act: withDir(epubThen(serialChapter)) },
      { id: "epub-lore", label: "导出整本（EPUB + 设定附录）", act: withDir(epubThen(undefined, { loreAppendix: true })) },
      { id: "image", label: "导出本章长图", act: withDir(exportChapterImage) },
      { sep: true },
      { id: "overwrite",
        label: rec && rec.path
          ? "覆盖上次导出（" + shortExportName(rec.path) + "）"
          : "覆盖上次导出",
        disabled: !rec || !rec.path,
        title: rec && rec.path ? rec.path : "这次打开还没导出过呢",
        act: withDir(function () {
          var r = lastExport(serialProject.dir);
          if (!r || !r.path) {
            flashStatus("还没导出过，先导一次再覆盖吧", "warn");
            return;
          }
          runExport(r.index === null ? undefined : r.index,
                    { mode: "overwrite", path: r.path, format: r.format || "txt" })
            .catch(function (err) { flashStatus("覆盖失败：" + err.message, "err"); });
        }) }
    ];
  }

  /* ---------- 导出本章长图：原生 canvas 排版，不引第三方库 ---------- */
  function wrapCanvasLines(ctx, text, maxWidth) {
    var lines = [];
    String(text || "").split(/\r?\n/).forEach(function (para) {
      var t = para.trim();
      if (!t) { lines.push(""); return; }
      var cur = "";
      for (var i = 0; i < t.length; i++) {
        var next = cur + t[i];
        if (cur && ctx.measureText(next).width > maxWidth) {
          lines.push(cur);
          cur = t[i];
        } else {
          cur = next;
        }
      }
      if (cur) lines.push(cur);
    });
    return lines;
  }

  function buildChapterImages(title, text) {
    var W = 1080, PAD = 72, FONT = 28, LH = 54, HEAD = 160;
    var font = FONT + 'px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    var measure = document.createElement("canvas").getContext("2d");
    measure.font = font;
    var lines = wrapCanvasLines(measure, text, W - PAD * 2);
    /* 单张 PNG 太高会撞浏览器画布上限，超过 16000px 自动接下一张 */
    var perPage = Math.max(20, Math.floor((16000 - HEAD - PAD) / LH));
    var total = Math.max(1, Math.ceil(lines.length / perPage));
    var pages = [];
    for (var p = 0; p < total; p++) {
      var chunk = lines.slice(p * perPage, (p + 1) * perPage);
      var h = HEAD + Math.max(1, chunk.length) * LH + PAD;
      var c = document.createElement("canvas");
      c.width = W;
      c.height = h;
      var g = c.getContext("2d");
      g.fillStyle = "#f5efe3";
      g.fillRect(0, 0, W, h);
      g.fillStyle = "#2a2118";
      g.font = '600 40px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
      g.fillText(title || "", PAD, 86);
      g.fillStyle = "#8a7c6a";
      g.font = '20px "Microsoft YaHei", sans-serif';
      g.fillText((workshopName || "物语工坊"), PAD, 126);
      g.fillStyle = "#4a3f33";
      g.font = font;
      chunk.forEach(function (line, i) {
        if (line) g.fillText(line, PAD, HEAD + i * LH);
      });
      g.fillStyle = "#8a7c6a";
      g.font = '18px "Microsoft YaHei", sans-serif';
      g.fillText((p + 1) + " / " + total, W - PAD - 44, h - 30);
      pages.push(c.toDataURL("image/png"));
    }
    return pages;
  }

  function exportChapterImage() {
    if (!serialProject || !serialProject.dir) {
      flashStatus("先打开一个连载项目吧", "warn");
      return;
    }
    if (!cmSerial) {
      flashStatus("编辑器还在准备，稍等一秒", "warn");
      return;
    }
    var text = cmSerial.state.doc.toString();
    if (!text.trim()) {
      flashStatus("这一章还没写内容呢", "warn");
      return;
    }
    var dv = String(typeof dividerStyle === "string" ? dividerStyle : "").trim() || "★   ★   ★";
    text = text.split("\n").map(function (ln) {
      return ln.trim() === dv ? "————————" + dv + "————————" : ln;
    }).join("\n");
    var title = ($("#wbTitle").textContent || serialProject.title || "导出").trim();
    flashStatus("正在生成长图…", "warn");
    var pages;
    try {
      pages = buildChapterImages(title, text);
    } catch (e) {
      flashStatus("生成长图失败：" + e.message, "err");
      return;
    }
    var base = (serialProject.title || "长图") + "_" + title;
    var chain = Promise.resolve();
    var saved = [];
    pages.forEach(function (dataUrl, i) {
      var name = pages.length > 1 ? base + "_" + (i + 1) : base;
      chain = chain.then(function () {
        return window.WSAPI.exportImage(name, dataUrl).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "保存失败");
          saved.push(r.path);
        });
      });
    });
    chain.then(function () {
      flashStatus("已导出长图" + (pages.length > 1 ? "（" + pages.length + " 张）" : "") +
        "：" + saved[0], "ok");
    }).catch(function (e) {
      flashStatus("导出长图失败：" + e.message, "err");
    });
  }

  function flashExportCheck() {
    var btn = $("#btnExportChapter");
    if (!btn) return;
    if (!btn.dataset.origSvg) btn.dataset.origSvg = btn.innerHTML;
    btn.classList.add("is-ok-done");
    btn.innerHTML = '<svg class="ico" viewBox="0 0 24 24"><path d="M5 13l4 4L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    clearTimeout(btn._okTimer);
    btn._okTimer = setTimeout(function () {
      btn.classList.remove("is-ok-done");
      if (btn.dataset.origSvg) btn.innerHTML = btn.dataset.origSvg;
    }, 1600);
  }

  function runExport(index, opts) {
    var fmt = (opts && opts.format) || "txt";
    var label = (fmt === "md" ? "Markdown " : (fmt === "docx" ? "DOCX " : "")) + (index === undefined ? "整本" : "本章");
    return window.WSAPI.exportBook(serialProject.dir, index, opts).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "导出失败");
      rememberExport(serialProject.dir, index, r.path, r.format || fmt);
      flashExportCheck();
      flashStatus((r.overwritten ? "已覆盖上次导出：" : "已导出" + label + "：") + r.path, "ok");
      return r;
    });
  }

  $("#btnExportChapter").addEventListener("click", function (e) {
    if (!serialProject || !serialProject.dir) {
      flashStatus("先打开一个连载项目吧", "warn");
      return;
    }
    e.stopPropagation();
    if (menuIsOpen()) { closeMenu(); return; }
    openMenu(exportMenuItems(), { anchor: e.currentTarget });
  });

  /* ---------- 连载回收站：列出 / 还原 / 彻底删除 ---------- */
  function loadTrashList() {
    var box = $("#trashList");
    if (!box || !serialProject || !serialProject.dir) return;
    box.innerHTML = '<div class="trash-empty">正在读取…</div>';
    window.WSAPI.projectTrash(serialProject.dir).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "读取失败");
      var items = r.items || [];
      if ($("#trashClearAll")) $("#trashClearAll").disabled = !items.length;
      if (!items.length) {
        box.innerHTML = '<div class="trash-empty">回收站是空的</div>';
        return;
      }
      box.innerHTML = items.map(function (it) {
        return '<div class="trash-item" data-file="' + esc(it.file) + '">' +
          '<div class="trash-meta"><b>' + esc(it.name) + '</b><span>' +
          esc(it.mtime) + " · " + Math.max(1, Math.round((it.size || 0) / 1024)) + " KB</span></div>" +
          '<div class="trash-ops">' +
          '<button class="btn ghost" data-trash-op="restore">还原</button>' +
          '<button class="btn ghost danger" data-trash-op="purge">彻底删除</button>' +
          "</div></div>";
      }).join("");
    }).catch(function (e) {
      box.innerHTML = '<div class="trash-empty">' + esc(e.message) + "</div>";
    });
  }

  if ($("#btnSerialTrash")) {
    $("#btnSerialTrash").addEventListener("click", function () {
      if (!serialProject || !serialProject.dir) {
        flashStatus("先打开一个连载项目吧", "warn");
        return;
      }
      if ($("#trashModal")) {
        $("#trashModal").hidden = false;
        loadTrashList();
      }
    });
  }
  if ($("#trashClose")) {
    $("#trashClose").addEventListener("click", function () {
      if ($("#trashModal")) $("#trashModal").hidden = true;
    });
  }
  if ($("#trashModal")) {
    $("#trashModal").addEventListener("click", function (e) {
      if (e.target === $("#trashModal")) $("#trashModal").hidden = true;
    });
  }
  if ($("#trashList")) {
    $("#trashList").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-trash-op]");
      if (!btn || !serialProject || !serialProject.dir) return;
      var row = btn.closest(".trash-item");
      var file = row && row.dataset.file;
      if (!file) return;
      if (btn.dataset.trashOp === "restore") {
        window.WSAPI.projectTrashRestore(serialProject.dir, file).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "还原失败");
          reloadSerialChapters(r.index);
          loadTrashList();
          flashStatus("已还原章节", "ok");
        }).catch(function (err) { flashStatus("还原失败：" + err.message, "err"); });
      } else if (btn.dataset.trashOp === "purge") {
        askConfirm("彻底删除？", "这份章节备份会被彻底删掉，删完就找不回了", { danger: true, hold: true, okLabel: "删除" })
          .then(function (ok) {
            if (!ok) return;
            return window.WSAPI.projectTrashPurge(serialProject.dir, file, false).then(function (r) {
              if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
              loadTrashList();
              flashStatus("已彻底删除", "ok");
            });
          }).catch(function (err) { flashStatus("删除失败：" + err.message, "err"); });
      }
    });
  }
  if ($("#trashClearAll")) {
    $("#trashClearAll").addEventListener("click", function () {
      if (!serialProject || !serialProject.dir) return;
      askConfirm("清空回收站？", "这个项目回收站里的章节备份都会彻底删掉，删完就找不回了", { danger: true, hold: true, okLabel: "清空" })
        .then(function (ok) {
          if (!ok) return;
          return window.WSAPI.projectTrashPurge(serialProject.dir, "", true).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "清空失败");
            loadTrashList();
            flashStatus("回收站已清空", "ok");
          });
        }).catch(function (err) { flashStatus("清空失败：" + err.message, "err"); });
    });
  }

  /* ---------- 章节右键菜单：上移 / 下移 / 重命名 / 放进回收站 / 导出本章 ---------- */
  var ctxIndex = 0;

  function chapterAction(act) {
    if (!serialProject || !serialProject.dir) return;
    var chapList = currentChapterTitles();

    if (act === "up" || act === "down") {
      var mvDir = serialProject.dir;
      var mvDelta = act === "up" ? -1 : 1;
      ensureSerialSaved().then(function (ok) {
        if (!ok) { flashStatus("当前章保存失败，先没移动", "warn"); return; }
        return window.WSAPI.projectMove(mvDir, ctxIndex, mvDelta).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "移动失败");
          renderSerialChapters(r.chapters, r.index, r.volumes || []);
          loadSerialChapter();
          flashStatus(act === "up" ? "已上移" : "已下移", "ok");
        });
      }).catch(function (err) {
        flashStatus("移动失败：" + err.message, "err");
      });
      return;
    }

    if (act === "rename") {
      askText("重命名章节", chapList[ctxIndex] || "").then(function (name) {
        if (!name) return;
        window.WSAPI.projectRename(serialProject.dir, ctxIndex, name).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "重命名失败");
          renderSerialChapters(r.chapters, serialChapter, r.volumes || []);
          if (ctxIndex === serialChapter) setSerialPaperTitle(name);
          flashStatus("已重命名为：" + name, "ok");
        }).catch(function (err) {
          flashStatus("重命名失败：" + err.message, "err");
        });
      });
      return;
    }

    if (act === "delete") {
      askConfirm("删除这一章？", "会先放进项目里的「回收」目录，不会真的删掉")
        .then(function (yes) {
          if (!yes) return;
          return ensureSerialSaved().then(function (ok) {
            if (!ok) throw new Error("当前章保存失败，先没删除");
            return window.WSAPI.projectDelete(serialProject.dir, ctxIndex).then(function (r) {
              if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
              renderSerialChapters(r.chapters, r.index, r.volumes || []);
              loadSerialChapter();
              flashStatus("已放进项目里的「回收」目录", "ok");
            });
          });
        }).catch(function (err) {
          flashStatus("删除失败：" + err.message, "err");
        });
      return;
    }

    if (act === "export") {
      runExport(ctxIndex).catch(function (err) {
        flashStatus("导出失败：" + err.message, "err");
      });
    }
  }

  $("#serialList").addEventListener("contextmenu", function (e) {
    var item = e.target.closest(".citem");
    if (!item || !serialProject) return;
    e.preventDefault();
    $$("#serialList .citem").forEach(function (x) { x.classList.remove("cur"); });
    ctxIndex = Number(item.dataset.i || 0);
    openMenu([
      { id: "up", label: "上移", act: function () { chapterAction("up"); } },
      { id: "down", label: "下移", act: function () { chapterAction("down"); } },
      { id: "rename", label: "重命名", act: function () { chapterAction("rename"); } },
      { id: "delete", label: "放进回收站", danger: true,
        act: function () { chapterAction("delete"); } },
      { id: "export", label: "导出本章", act: function () { chapterAction("export"); } }
    ], { x: e.clientX, y: e.clientY });
  });

/* ===== src/app/12-settings-persist.js ===== */
  /* ================================================================
     设置持久化：主题 / 字号 / 行宽 / 阅读底色 / 上次模式与打开的书
     ================================================================ */
  var SETTINGS_KEY = "ws.settings";
  var bootMode = "restore";

  /* ---------- 背景图 / 遮罩 / 背景模糊 ---------- */
  function applyBackground(silent) {
    var layer = $("#bgLayer"), tint = $("#bgTint");
    if (!layer || !tint) return;
    var has = !!bgImage;
    document.body.classList.toggle("has-bg", has);
    layer.style.backgroundImage = has ? 'url("' + bgImage + '")' : "";
    layer.style.filter = has && bgBlur > 0 ? "blur(" + bgBlur + "px)" : "";
    layer.style.transform = has && bgBlur > 0 ? "scale(1.06)" : "";
    var dark = document.body.classList.contains("dark");
    var rgb = dark ? "8, 10, 14" : "245, 247, 250";
    tint.style.background = has
      ? "rgba(" + rgb + ", " + (bgDim / 100).toFixed(2) + ")"
      : "transparent";
    var dimEl = $("#setBgDim"), blurEl = $("#setBgBlur");
    if (dimEl) dimEl.value = bgDim;
    if ($("#setBgDimVal")) $("#setBgDimVal").textContent = bgDim + "%";
    if (blurEl) blurEl.value = bgBlur;
    if ($("#setBgBlurVal")) $("#setBgBlurVal").textContent = bgBlur + "px";
  }

  /* ---------- 默认保存文件夹（设置页显示 / 提示弹窗读取） ---------- */
  function paintDefaultSaveDir() {
    var el = $("#setDefaultDirText");
    if (el) el.textContent = defaultSaveDir ? defaultSaveDir : "未设置（另存为后会询问）";
    var cb = $("#setNoDefaultDirTip");
    if (cb) cb.checked = !!noDefaultDirTip;
  }

  /* ---------- 工坊名称 / 笔名（首次启动命名 & 设置里可改） ---------- */
  function normWorkshopName(v) {
    var t = String(v || "").trim().slice(0, 12);
    return t || "物语工坊";
  }

  function paintWorkshopName(silent) {
    $$(".js-workshop-name").forEach(function (el) { el.textContent = workshopName; });
    document.title = workshopName + " / Monogatari Studio";
    var inp = $("#setWorkshopName");
    if (inp && document.activeElement !== inp) inp.value = workshopName;
    if (!silent && window.pywebview && window.pywebview.api && window.pywebview.api.set_title) {
      try { window.pywebview.api.set_title(workshopName + " / Monogatari Studio"); } catch (e) { wsLog("app", e); }
    }
  }

  function applyWorkshopName(name, silent) {
    workshopName = normWorkshopName(name);
    paintWorkshopName(silent);
  }

  function applyPenName(v) {
    penName = String(v || "").trim().slice(0, 16);
    var inp = $("#setPenName");
    if (inp && document.activeElement !== inp) inp.value = penName;
  }

  function closeOnboardingModal() {
    var m = $("#onboardModal");
    if (!m || m.hidden) return;
    if (ANIM.reduced && ANIM.reduced()) { m.hidden = true; return; }
    m.classList.add("out");
    setTimeout(function () { m.hidden = true; m.classList.remove("out"); }, 180);
  }

  function finishOnboarding(name, pen) {
    workshopName = normWorkshopName(name);
    penName = String(pen || "").trim().slice(0, 16);
    onboardingDone = true;
    onboardingPending = false;
    paintWorkshopName(false);
    applyPenName(penName);
    closeOnboardingModal();
    saveSettings();
    flashStatus("欢迎，" + workshopName + (penName ? " · 笔名 " + penName : ""), "ok");
    /* 命名完成 → 稍后弹出新手指引（guideDone 此时为 false，关闭/跳过后落盘 true） */
    setTimeout(function () { if (typeof openGuide === "function") openGuide(); }, 260);
  }

  function showOnboardingModal() {
    var m = $("#onboardModal");
    if (!m) return;
    var ws = $("#obWorkshop"), ob = $("#obPen");
    if (ws) ws.value = workshopName === "物语工坊" ? "" : workshopName;
    if (ob) ob.value = penName;
    m.hidden = false;
    m.classList.remove("out");
    setTimeout(function () { if (ws) ws.focus(); }, 60);
  }

  function readLocalSettings() {
    try {
      var v = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
      return (v && typeof v === "object" && Object.keys(v).length) ? v : null;
    } catch (e) { wsLog("app", e); return null; }
  }

  function adoptStoredSettings(s) {
    onboardingDone = true;
    onboardingPending = false;
    applySettings(s);
    applyWorkshopName(s.workshopName || "物语工坊", true);
    applyPenName(s.penName || "");
    maybeResumeGuide();
  }

  function startFresh() {
    applyWorkshopName("物语工坊", true);
    guideDone = false;
    onboardingPending = true;
    showOnboardingModal();
  }

  var PROLOGUE_NAMES = ["夜航书屋", "青瓷砚台", "白塔档案室", "松风手札", "纸墨余温", "星灯书斋", "山岚旧馆", "琥珀书坊"];
  var prologueDiceIdx = 0;

  (function bindWorkshopUI() {
    var m = $("#onboardModal");
    if (m) {
      $("#obOk").addEventListener("click", function () {
        finishOnboarding($("#obWorkshop").value, $("#obPen").value);
      });
      $("#obSkip").addEventListener("click", function () { finishOnboarding("", ""); });
      if ($("#obDice")) {
        $("#obDice").addEventListener("click", function () {
          var nm = PROLOGUE_NAMES[prologueDiceIdx % PROLOGUE_NAMES.length];
          prologueDiceIdx += 1;
          var ws = $("#obWorkshop");
          if (ws) { ws.value = nm; ws.focus(); ws.select(); }
        });
      }
      $$("[data-ob-theme]", m).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var t = btn.dataset.obTheme || "parchment";
          $$("[data-ob-theme]", m).forEach(function (x) { x.classList.toggle("on", x === btn); });
          if (typeof setTheme === "function") {
            setTheme(t);
          } else {
            document.body.dataset.theme = t;
            document.body.classList.toggle("dark", t !== "parchment" && t !== "celadon" && t !== "paper");
          }
        });
      });
      ["#obWorkshop", "#obPen"].forEach(function (sel) {
        var el = $(sel);
        if (!el) return;
        el.addEventListener("keydown", function (e) {
          if (e.key === "Enter") { e.preventDefault(); finishOnboarding($("#obWorkshop").value, $("#obPen").value); }
          else if (e.key === "Escape") { e.preventDefault(); finishOnboarding("", ""); }
        });
      });
      m.addEventListener("click", function (e) {
        if (e.target === m) finishOnboarding("", "");
      });
    }
    var wsInp = $("#setWorkshopName");
    if (wsInp) wsInp.addEventListener("input", function () {
      workshopName = normWorkshopName(this.value);
      paintWorkshopName(false);
    });
    var penInp = $("#setPenName");
    if (penInp) penInp.addEventListener("input", function () {
      penName = String(this.value || "").trim().slice(0, 16);
    });
    window.addEventListener("pywebviewready", function () { paintWorkshopName(false); });
  })();

  function collectSettings() {
    return {
      theme: document.body.dataset.theme || "parchment",
      fontSize: Number(($("#setFontSize") || {}).value) || 18,
      lineWidth: Number(($("#setLineWidth") || {}).value) || 43,
      readBg: $("#readerView") ? ($("#readerView").dataset.bg || "paper") : "paper",
      readPaged: readPaged,
      mode: document.body.dataset.mode || "daily",
      autosaveMs: AUTOSAVE_MS,
      boot: bootMode,
      dailyBlank: !!window.__dailyBlank,
      lastBook: (currentBook && currentBook.path) || "",
      lastProject: (serialProject && serialProject.dir) || "",
      uiZoom: Number(($("#setUiZoom") || {}).value) || 100,
      uiScaleVersion: 2,
      pageAnim: Number(($("#setPageAnim") || {}).value) || 480,
      lineHeight: Number(($("#readLineHeight") || {}).value) || 1.9,
      readFont: readFont,
      readFontSize: readFontSize,
      writeFont: writeFont,
      fontFavorites: fontFavorites.slice(),
      notebookLines: notebookLines,
      libCardSize: Number(($("#libCardSize") || {}).value) || 150,
      serialCardSize: Number(($("#serialCardSize") || {}).value) || 200,
      railWidth: Number(($("#setRailWidth") || {}).value) || 184,
      dailyGoal: dailyGoal,
      statsIncludeSerial: statsIncludeSerial,
      formatIndent: !!formatIndent,
      dividerStyle: dividerStyle,
      workshopName: workshopName,
      penName: penName,
      onboarded: onboardingDone,
      guideDone: guideDone,
      bgImage: bgImage,
      bgDim: bgDim,
      bgBlur: bgBlur,
      defaultSaveDir: defaultSaveDir,
      noDefaultDirTip: noDefaultDirTip,
      publishSites: publishSites,
      publishActiveId: publishActiveId,
      pubBallFloat: pubBallFloat,
      savedAt: new Date().toISOString()
    };
  }

  function applySettings(s) {
    if (!s || typeof s !== "object") return;
    if (typeof s.guideDone === "boolean") guideDone = s.guideDone;
    if (s.workshopName) applyWorkshopName(s.workshopName, true);
    if (typeof s.penName === "string") applyPenName(s.penName);
    bgImage = (typeof s.bgImage === "string") ? s.bgImage : "";
    bgDim = (typeof s.bgDim === "number" && isFinite(s.bgDim)) ? Math.max(0, Math.min(80, Math.round(s.bgDim))) : 40;
    bgBlur = (typeof s.bgBlur === "number" && isFinite(s.bgBlur)) ? Math.max(0, Math.min(24, Math.round(s.bgBlur))) : 0;
    applyBackground(true);
    defaultSaveDir = (typeof s.defaultSaveDir === "string") ? s.defaultSaveDir.trim() : "";
    noDefaultDirTip = !!s.noDefaultDirTip;
    pubBallFloat = !!s.pubBallFloat;
    document.body.classList.toggle("pub-ball-float", pubBallFloat);
    if ($("#setPubBallFloat")) $("#setPubBallFloat").checked = pubBallFloat;
    if (Array.isArray(s.publishSites)) {
      publishSites = s.publishSites.filter(function (x) {
        return x && typeof x === "object" && typeof x.url === "string";
      }).map(function (x, i) {
        return {
          id: String(x.id || ("p" + (i + 1))).slice(0, 40),
          name: String(x.name || "发布页").slice(0, 24),
          url: String(x.url || "").trim()
        };
      }).filter(function (x) { return x.id && x.url; });
    } else {
      publishSites = [];
    }
    publishActiveId = (typeof s.publishActiveId === "string") ? s.publishActiveId : "";
    if (!publishSites.some(function (x) { return x.id === publishActiveId; })) {
      publishActiveId = publishSites.length ? publishSites[0].id : "";
    }
    if (typeof renderPubBall === "function") renderPubBall();
    paintDefaultSaveDir();
    if (s.theme) applyTheme(s.theme === "dark" ? "clay" : s.theme);
    else applyTheme("parchment");

    if (s.fontSize) {
      $$(".editor").forEach(function (e) { e.style.fontSize = s.fontSize + "px"; });
      if ($("#setFontSize")) {
        $("#setFontSize").value = s.fontSize;
        $("#setFontSizeVal").textContent = s.fontSize;
      }
    }
    if (s.lineWidth) applyReadWidth(s.lineWidth, true);
    if (s.readBg && $("#readerView")) $("#readerView").dataset.bg = s.readBg;
    if (typeof s.readPaged === "boolean") setReadPaged(s.readPaged, true);

    /* 滑块类设置：退出后按上次的值恢复 */
    if (s.uiZoom) {
      var zv = Number(s.uiZoom) || 100;
      /* 旧版 uiZoom 语义迁移：旧版 120% 的观感变成新版 100%。
         旧值大于 100 时按基准折算一次，避免老用户升级后瞬间放大到 144%。 */
      if (s.uiScaleVersion !== 2 && zv > 100) {
        zv = Math.round((zv / UI_ZOOM_BASE) / 5) * 5;
      }
      zv = Math.max(80, Math.min(140, zv));
      if (typeof applyUiZoomValue === "function") {
        applyUiZoomValue(zv);
      } else {
        var uz = (zv / 100) * UI_ZOOM_BASE;
        document.body.style.zoom = String(uz);
        document.documentElement.style.setProperty("--ui-zoom", String(uz));
      }
      try { lsSet("ws.uiZoom", zv); } catch (e) { wsLog("app", e); }
      if ($("#setUiZoom")) {
        $("#setUiZoom").value = zv;
        $("#setUiZoomVal").textContent = zv + "%";
      }
    }
    if (s.pageAnim) {
      document.documentElement.style.setProperty("--t-page", s.pageAnim + "ms");
      if ($("#setPageAnim")) {
        $("#setPageAnim").value = s.pageAnim;
        $("#setPageAnimVal").textContent = s.pageAnim + "ms";
      }
    }
    if (s.lineHeight) {
      document.documentElement.style.setProperty("--read-line-height", String(s.lineHeight));
      if ($("#readLineHeight")) $("#readLineHeight").value = s.lineHeight;
      if ($("#readLineHeightVal")) $("#readLineHeightVal").textContent = s.lineHeight;
    }
    if (s.readFont) applyReadFont(s.readFont, true);
    if (typeof s.writeFont === "string") applyWriteFont(s.writeFont, true);
    if (Array.isArray(s.fontFavorites)) {
      fontFavorites = s.fontFavorites.filter(function (x) { return typeof x === "string" && x.length > 0; });
    }
    if (s.readFontSize) applyReadFontSize(s.readFontSize, true);
    if (typeof s.notebookLines === "boolean") applyNotebookLines(s.notebookLines, true);
    if (s.libCardSize && $("#thumbgrid")) {
      $("#thumbgrid").style.setProperty("--card-min", s.libCardSize + "px");
      if ($("#libCardSize")) $("#libCardSize").value = s.libCardSize;
    }
    if (s.serialCardSize && $("#serialGrid")) {
      $("#serialGrid").style.setProperty("--card-min", s.serialCardSize + "px");
      if ($("#serialCardSize")) $("#serialCardSize").value = s.serialCardSize;
    }
    if (s.railWidth) {
      document.documentElement.style.setProperty("--rail-w", s.railWidth + "px");
      if ($("#setRailWidth")) {
        $("#setRailWidth").value = s.railWidth;
        $("#setRailWidthVal").textContent = s.railWidth + "px";
      }
    }

    if (s.autosaveMs) {
      AUTOSAVE_MS = Math.max(500, Number(s.autosaveMs) || 1500);
      if ($("#setAutoSave")) {
        $("#setAutoSave").value = AUTOSAVE_MS / 1000;
        $("#setAutoSaveVal").textContent = (AUTOSAVE_MS / 1000) + "s";
      }
    }
    if (s.dailyGoal) {
      dailyGoal = Math.max(100, Math.min(200000, Number(s.dailyGoal) || 12000));
      if ($("#setGoal")) $("#setGoal").value = dailyGoal;
      if (lastStats) paintStats(lastStats);
    }
    if (typeof s.statsIncludeSerial === "boolean") statsIncludeSerial = s.statsIncludeSerial;
    if ($("#setStatsSerial")) $("#setStatsSerial").checked = statsIncludeSerial;
    if (typeof s.formatIndent === "boolean") formatIndent = s.formatIndent;
    if ($("#setFormatIndent")) $("#setFormatIndent").checked = formatIndent;
    if (typeof s.dividerStyle === "string" && s.dividerStyle.trim()) {
      dividerStyle = s.dividerStyle.trim();
      if ($("#setDividerStyle")) $("#setDividerStyle").value = dividerStyle;
    }
    if (s.boot) {
      bootMode = s.boot;
      $$("#segBoot .seg-btn").forEach(function (b) {
        b.classList.toggle("on", b.dataset.boot === bootMode);
      });
    }
    if (s.mode && bootMode !== "blank" && typeof setMode === "function") setMode(s.mode);
  }

  function markSettingsSaved(txt) {
    var el = $("#setSavedState");
    if (el) el.textContent = txt;
  }

  function saveSettings() {
    if (onboardingPending) return;
    var s = collectSettings();
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { wsLog("app", e); }
    if (window.WSAPI && window.WSAPI.available) {
      window.WSAPI.saveSettings(s).then(function () { markSettingsSaved("已保存"); })
        .catch(wsCatch("app"));
    } else {
      markSettingsSaved("已保存");
    }
  }

  function loadSettings() {
    /* 自定义主题要先读出来：设置里的 theme 可能就是 custom-xxx，否则 applyTheme 会回落到暗夜 */
    var ready = (typeof loadCustomThemes === "function") ? loadCustomThemes() : Promise.resolve();
    ready.catch(function () { /* 自定义主题读不到也不能挡住设置加载 */ }).then(function () {
      if (window.WSAPI && window.WSAPI.available) {
        window.WSAPI.settings().then(function (r) {
          var st = (r && r.ok && r.settings && typeof r.settings === "object") ? r.settings : {};
          if (Object.keys(st).length) { adoptStoredSettings(st); return; }
          var local = readLocalSettings();
          if (local) { adoptStoredSettings(local); return; }
          startFresh();
        }).catch(function () {
          var local = readLocalSettings();
          if (local) adoptStoredSettings(local); else startFresh();
        });
        return;
      }
      var local = readLocalSettings();
      if (local) adoptStoredSettings(local); else startFresh();
    });
  }

  var settingsTimer = 0;
  function scheduleSaveSettings() {
    clearTimeout(settingsTimer);
    markSettingsSaved("保存中…");
    settingsTimer = setTimeout(saveSettings, 900);
  }
  document.addEventListener("click", scheduleSaveSettings, true);
  document.addEventListener("input", scheduleSaveSettings, true);

  /* 关窗口时立刻落盘：避免 900ms 防抖还没执行就退出，导致设置丢失 */
  function saveSettingsNow() {
    if (onboardingPending) return;
    var s = collectSettings();
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { wsLog("app", e); }
    if (!(window.WSAPI && window.WSAPI.available)) return;
    try {
      if (window.fetch) {
        var m = document.querySelector('meta[name="ws-token"]');
        var tok = m ? (m.getAttribute("content") || "") : "";
        var hdr = { "Content-Type": "application/json; charset=utf-8" };
        if (tok) hdr["X-WS-Token"] = tok;
        /* 后端要求 {settings: {...}} 包装；keepalive 确保关窗时也能送达 */
        fetch("/api/settings", {
          method: "POST",
          keepalive: true,
          headers: hdr,
          body: JSON.stringify({ settings: s }),
        }).catch(function () {});
        return;
      }
    } catch (e) { /* 退回普通请求 */ }
    window.WSAPI.saveSettings(s).catch(wsCatch("app"));
  }
  window.addEventListener("beforeunload", saveSettingsNow);
  window.addEventListener("pagehide", saveSettingsNow);

  /* ---------- 5 步交互式聚光指引（点亮书桌：覆盖日常/阅读/连载/设定/速搜） ---------- */
  var GUIDE_STEPS = [
    {
      target: "#view-daily .editorwrap",
      title: "✎ 你的随手稿纸",
      body: "灵感来了直接开写，不用建项目也能记；底部有 🍅 番茄钟、打字音效与雨声氛围音陪你码字。"
    },
    {
      target: '.navitem[data-mode="read"]',
      title: "📖 书库与阅读器",
      body: "拖入或导入 TXT / MD / EPUB 自动分章，支持滚动与左右分栏翻页、全书进度圆环与插图原位放大。"
    },
    {
      target: '.navitem[data-mode="serial"]',
      title: "⚡ 连载长篇写作",
      body: "按卷和章管理长篇，纸页专注写作；右侧可随时呼出资料/灵感/进度/历史，写完一键导出 TXT / MD / EPUB / Word。"
    },
    {
      target: '.navitem[data-mode="lore"]',
      title: "❖ 人物星图与世界观",
      body: "角色关系、6 类专属设定与手绘世界地图都在这里；写连载时在正文里敲一个 @，就能把设定直接拉进正文。"
    },
    {
      target: "#btnGlobalSearch",
      title: "⌘K 全库瞬间传送",
      body: "以后稿子和词条多了，随时按 Ctrl+K 唤出控制台，像游戏瞬移一样直达任何章节或设定。"
    }
  ];

  var guideIdx = 0;

  function maybeResumeGuide() {
    if (onboardingDone && guideDone === false) {
      setTimeout(function () { if (typeof openGuide === "function") openGuide(); }, 700);
    }
  }

  function positionSpotlight() {
    var wrap = $("#wsSpotlight");
    var ring = $("#wsSpotRing");
    var card = $("#wsSpotCard");
    if (!wrap || wrap.hidden || !ring || !card) return;
    var st = GUIDE_STEPS[guideIdx];
    var target = st && document.querySelector(st.target);
    var z = 1;
    try { z = parseFloat(document.body.style.zoom) || 1; } catch (e) { z = 1; }
    if (!(z > 0.1)) z = 1;
    var vw = window.innerWidth / z;
    var vh = window.innerHeight / z;

    if (!target || !target.offsetWidth) {
      ring.style.opacity = "0";
      card.style.left = Math.max(16, (vw - 340) / 2) + "px";
      card.style.top = Math.max(60, (vh - 180) / 2) + "px";
      return;
    }
    var r = target.getBoundingClientRect();
    var pad = 6;
    var rx = Math.max(4, r.left / z - pad);
    var ry = Math.max(4, r.top / z - pad);
    var rw = Math.min(vw - rx - 4, r.width / z + pad * 2);
    var rh = Math.min(vh - ry - 4, r.height / z + pad * 2);
    ring.style.opacity = "1";
    ring.style.left = rx + "px";
    ring.style.top = ry + "px";
    ring.style.width = rw + "px";
    ring.style.height = rh + "px";

    var cw = 330;
    var ch = card.offsetHeight || 170;
    var cx = Math.min(vw - cw - 16, Math.max(16, rx + rw / 2 - cw / 2));
    var cy = (ry + rh + 14 + ch < vh - 16) ? (ry + rh + 14) : Math.max(16, ry - ch - 14);
    if (st.target === "#view-daily .editorwrap") {
      cx = Math.min(vw - cw - 24, rx + 36);
      cy = Math.min(vh - ch - 64, ry + 48);
    }
    card.style.left = cx + "px";
    card.style.top = cy + "px";
  }

  function renderGuideStep() {
    var box = $("#guideStep");
    if (!box) return;
    var st = GUIDE_STEPS[guideIdx];
    box.innerHTML = "<h3 style='margin:4px 0 6px;font-size:15px'>" + st.title + "</h3><div class='guide-body' style='font-size:12.5px;line-height:1.6;color:var(--sub)'>" + st.body + "</div>";
    var kicker = $("#guideKicker");
    if (kicker) kicker.textContent = "点亮书桌 · " + (guideIdx + 1) + " / " + GUIDE_STEPS.length;
    var dots = $("#guideDots");
    if (dots) {
      var html = "";
      for (var i = 0; i < GUIDE_STEPS.length; i++) {
        html += "<span class=\"guide-dot" + (i === guideIdx ? " on" : "") + "\"></span>";
      }
      dots.innerHTML = html;
    }
    var prev = $("#guidePrev");
    if (prev) prev.disabled = guideIdx === 0;
    var next = $("#guideNext");
    if (next) next.textContent = guideIdx === GUIDE_STEPS.length - 1 ? "点亮书桌 ✓" : "下一步 →";
    requestAnimationFrame(positionSpotlight);
  }

  function openGuide() {
    var m = $("#wsSpotlight");
    if (!m) return;
    if (typeof setMode === "function" && document.body.dataset.mode !== "daily") setMode("daily");
    guideIdx = 0;
    m.hidden = false;
    renderGuideStep();
  }

  function closeGuide(completed) {
    var m = $("#wsSpotlight");
    if (!m || m.hidden) return;
    guideDone = true;
    if (typeof saveSettings === "function") saveSettings();
    m.hidden = true;
    if (completed && typeof flashStatus === "function") {
      flashStatus("书桌已就绪，祝你在【" + workshopName + "】写得开心", "ok");
    }
  }

  (function bindGuideUI() {
    var m = $("#wsSpotlight");
    if (!m) return;
    $("#guideNext").addEventListener("click", function () {
      if (guideIdx < GUIDE_STEPS.length - 1) { guideIdx += 1; renderGuideStep(); }
      else closeGuide(true);
    });
    $("#guidePrev").addEventListener("click", function () {
      if (guideIdx > 0) { guideIdx -= 1; renderGuideStep(); }
    });
    $("#guideSkip").addEventListener("click", function () { closeGuide(false); });
    window.addEventListener("resize", positionSpotlight);
    document.addEventListener("keydown", function (e) {
      if (m.hidden) return;
      if (e.key === "Escape") closeGuide(false);
    });
    m.addEventListener("click", function (e) { if (e.target === m) closeGuide(false); });
  })();

  if ($("#helpGuide")) $("#helpGuide").addEventListener("click", function () {
    var hm = $("#helpModal");
    if (hm) hm.hidden = true;
    openGuide();
  });
  if ($("#helpPrologue")) {
    $("#helpPrologue").addEventListener("click", function () {
      if ($("#helpModal")) $("#helpModal").hidden = true;
      showOnboardingModal();
    });
  }

  /* ---------- 帮助 / 快捷键 ---------- */
  $("#btnHelp").addEventListener("click", function () {
    var box = $("#helpModal");
    if (!box) return;
    box.hidden = false;
    if (window.WSAPI && window.WSAPI.available) {
      window.WSAPI.health().then(function (h) {
        if (h && h.doc) $("#helpDoc").textContent = h.doc_exists ? h.doc : "未设置主稿";
      }).catch(wsCatch("app"));
    }
  });
  $("#helpClose").addEventListener("click", function () {
    $("#helpModal").hidden = true;
  });
  $("#helpModal").addEventListener("click", function (e) {
    if (e.target === $("#helpModal")) $("#helpModal").hidden = true;
  });

  renderSerialLibrary("");
  updateDailyEmpty();

/* ===== src/app/13-editor.js ===== */
﻿  /* ================================================================
     CodeMirror 6：日常与连载的真实编辑器（M0 技术验证）
     ================================================================ */
  var cmDaily = null;
  var cmSerial = null;

  function currentCM() {
    return document.body.dataset.mode === "serial" ? cmSerial : cmDaily;
  }

  /* 字数统计：缓存 + 增量。主稿有 2.9 MB，每次按键都对全文 toString()+正则
     会产生数 MB 临时字符串，是输入卡顿和渲染进程内存膨胀的主因。 */
  var wordCounts = new WeakMap();

  function nonWsLen(s) {
    return String(s || "").replace(/\s/g, "").length;
  }

  function cmCount(view) {
    if (!view) return 0;
    return nonWsLen(view.state.doc.toString());
  }

  function wordCountOf(view) {
    if (!view) return 0;
    var n = wordCounts.get(view);
    if (n == null) {
      n = cmCount(view);
      wordCounts.set(view, n);
    }
    return n;
  }

  function applyWordDelta(u) {
    var view = u.view;
    if (!view || !u.docChanged) return;
    var delta = 0;
    u.changes.iterChanges(function (fromA, toA, fromB, toB, inserted) {
      delta += nonWsLen(inserted.toString());
      if (toA > fromA) delta -= nonWsLen(u.startState.sliceDoc(fromA, toA));
    });
    wordCounts.set(view, Math.max(0, wordCountOf(view) + delta));
  }

  function paintWordCount() {
    var v = currentCM();
    var st = $("#stLeft");
    if (st && v) st.textContent = wordCountOf(v).toLocaleString("zh-CN") + " 字";
  }

  /* ================================================================
     文字样式（连载写作）：加粗 / 斜体 / 下划线 / 字体 / 颜色
     走 CM6 Decoration —— 正文仍是纯文本（txt），样式另存 project.json 的
     chapters[i].styles，不影响导出与外部打开。
     ================================================================ */
  var STYLE_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
  var STYLE_COLORS = [
    ["红", "#ff6b6b"], ["橙", "#ffa94d"], ["黄", "#ffd43b"], ["绿", "#51cf66"],
    ["青", "#22b8cf"], ["蓝", "#4dabf7"], ["紫", "#b197fc"], ["灰", "#adb5bd"]
  ];
  /* 文字高亮底色（借 Novel Studio 的高亮配色：暖金 / 薄荷 / 天青 / 淡绯 / 藤紫） */
  var STYLE_HIGHLIGHTS = [
    ["暖金", "#bd7929"], ["薄荷", "#2c9a8b"], ["天青", "#4f7fb9"],
    ["淡绯", "#bd6574"], ["藤紫", "#8865b4"]
  ];
  function hlCss(v) {
    var m = /^#([0-9a-fA-F]{6})$/.exec(String(v || ""));
    if (!m) return "background-color:rgba(255,212,59,.45);border-radius:3px";
    var r = parseInt(m[1].slice(0, 2), 16), g = parseInt(m[1].slice(2, 4), 16), b = parseInt(m[1].slice(4, 6), 16);
    return "background-color:rgba(" + r + "," + g + "," + b + ",.45);border-radius:3px";
  }
  var textStyle = (function () {
    var CM = window.CM6;
    if (!CM || !CM.StateField || !CM.StateEffect || !CM.Decoration) return null;
    var KINDS = ["b", "i", "u", "c", "f", "h", "q", "v", "l"];
    var FONTS = {
      song: '"SimSun", "Songti SC", "STSong", serif',
      hei: '"SimHei", "Heiti SC", "Microsoft YaHei", sans-serif',
      kai: '"KaiTi", "STKaiti", "Kaiti SC", serif',
      fang: '"FangSong", "STFangsong", serif',
      yahei: '"Microsoft YaHei", "PingFang SC", sans-serif'
    };
    var setEffect = CM.StateEffect.define();

    function blank() { return { b: [], i: [], u: [], c: [], f: [], h: [], q: [], v: [], l: [] }; }

    function mapVal(val, changes) {
      var out = blank();
      KINDS.forEach(function (k) {
        (val[k] || []).forEach(function (r) {
          var f = changes.mapPos(r[0], 1);
          var t = changes.mapPos(r[1], -1);
          if (t > f) out[k].push(r.length > 2 ? [f, t, r[2]] : [f, t]);
        });
      });
      return out;
    }

    var field = CM.StateField.define({
      create: function () { return blank(); },
      update: function (val, tr) {
        if (tr.docChanged) val = mapVal(val, tr.changes);
        for (var i = 0; i < tr.effects.length; i++) {
          if (tr.effects[i].is(setEffect)) val = tr.effects[i].value;
        }
        return val;
      }
    });

    var deco = CM.EditorView.decorations.compute([field], function (state) {
      var val = state.field(field);
      var len = state.doc.length;
      var ranges = [];
      function add(k, cssOf) {
        (val[k] || []).forEach(function (r) {
          var f = Math.max(0, Math.min(r[0], len));
          var t = Math.max(0, Math.min(r[1], len));
          if (t > f) ranges.push(CM.Decoration.mark({ attributes: { style: cssOf(r) } }).range(f, t));
        });
      }
      add("b", function () { return "font-weight:700"; });
      add("i", function () { return "font-style:italic"; });
      add("u", function () { return "text-decoration:underline"; });
      add("c", function (r) { return "color:" + (STYLE_COLOR_RE.test(String(r[2] || "")) ? r[2] : "#ff6b6b"); });
      add("f", function (r) { return "font-family:" + (FONTS[r[2]] || FONTS.song); });
      add("h", function (r) { return hlCss(r[2]); });
      /* 文字块（引文 / 诗词 / 书信文书）：按行加 class（仿 NS cm-block-*，首尾行带 first/last 圆角） */
      [["q", "ws-blk-quote"], ["v", "ws-blk-verse"], ["l", "ws-blk-letter"]].forEach(function (pair) {
        (val[pair[0]] || []).forEach(function (r) {
          var f = Math.max(0, Math.min(r[0], len));
          var t = Math.max(0, Math.min(r[1], len));
          var line = state.doc.lineAt(f);
          var lines = [];
          var guard = 0;
          for (;;) {
            lines.push(line);
            guard++;
            if (line.to >= t || line.to >= len || guard > 4000) break;
            line = state.doc.lineAt(line.to + 1);
          }
          lines.forEach(function (ln, idx) {
            var cls = pair[1]
              + (idx === 0 ? " ws-blk-first" : "")
              + (idx === lines.length - 1 ? " ws-blk-last" : "");
            ranges.push(CM.Decoration.line({ class: cls }).range(ln.from));
          });
        });
      });
      if (!ranges.length) return CM.Decoration.none;
      return CM.Decoration.set(ranges, true);
    });

    function cut(list, from, to) {
      var out = [];
      list.forEach(function (r) {
        var f = r[0], t = r[1];
        if (t <= from || f >= to) { out.push(r); return; }
        if (f < from) out.push(r.length > 2 ? [f, from, r[2]] : [f, from]);
        if (t > to) out.push(r.length > 2 ? [to, t, r[2]] : [to, t]);
      });
      return out;
    }

    function covered(list, from, to, want) {
      var segs = list.filter(function (r) { return r[1] > from && r[0] < to; })
        .slice().sort(function (a, b) { return a[0] - b[0]; });
      var pos = from;
      for (var i = 0; i < segs.length; i++) {
        var r = segs[i];
        if (r[0] > pos) return false;
        if (want !== undefined && (r.length < 3 || r[2] !== want)) return false;
        if (r[1] > pos) pos = r[1];
        if (pos >= to) return true;
      }
      return pos >= to;
    }

    function merge(list) {
      list.sort(function (a, b) { return a[0] - b[0]; });
      var out = [];
      list.forEach(function (r) {
        var last = out[out.length - 1];
        var rv = r.length > 2 ? r[2] : "";
        var lv = last && last.length > 2 ? last[2] : "";
        if (last && last[1] === r[0] && rv === lv) last[1] = r[1];
        else out.push(r.slice());
      });
      return out;
    }

    function apply(view, kind, value, from, to) {
      var cur = view.state.field(field);
      var list = cur[kind] || [];
      var has = value !== "" && covered(list, from, to, (kind === "c" || kind === "f" || kind === "h") ? value : undefined);
      var rest = cut(list, from, to);
      var next = { b: cur.b, i: cur.i, u: cur.u, c: cur.c, f: cur.f, h: cur.h, q: cur.q, v: cur.v, l: cur.l };
      if (value === "" || has) {
        next[kind] = merge(rest);
      } else {
        rest.push((kind === "c" || kind === "f" || kind === "h") ? [from, to, value] : [from, to]);
        next[kind] = merge(rest);
      }
      view.dispatch({ effects: setEffect.of(next) });
      return !has && value !== "";
    }

    function clearRange(view, from, to) {
      var cur = view.state.field(field);
      var next = {};
      KINDS.forEach(function (k) { next[k] = merge(cut(cur[k] || [], from, to)); });
      view.dispatch({ effects: setEffect.of(next) });
    }

    function clearBlocks(view, from, to) {
      var cur = view.state.field(field);
      var next = blank();
      KINDS.forEach(function (k) { next[k] = cur[k] || []; });
      ["q", "v", "l"].forEach(function (k) { next[k] = merge(cut(next[k], from, to)); });
      view.dispatch({ effects: setEffect.of(next) });
    }

    function serialize(view) {
      if (!view) return [];
      var val;
      try { val = view.state.field(field); } catch (e) { return []; }
      var out = [];
      KINDS.forEach(function (k) {
        (val[k] || []).forEach(function (r) {
          out.push({ f: r[0], t: r[1], k: k, v: r.length > 2 ? r[2] : 1 });
        });
      });
      return out;
    }

    function setAll(view, arr) {
      if (!view) return;
      var val = blank();
      (arr || []).forEach(function (x) {
        if (!x || typeof x !== "object") return;
        var k = String(x.k || "");
        if (KINDS.indexOf(k) < 0) return;
        var f = x.f | 0, t = x.t | 0;
        if (f < 0 || t <= f) return;
        if (k === "c" || k === "f" || k === "h") val[k].push([f, t, String(x.v || "")]);
        else val[k].push([f, t]);
      });
      view.dispatch({ effects: setEffect.of(val) });
    }

    /* 让样式改动可撤销（CM6 history 通过 invertedEffects 收集要回滚的 state effects） */
    var invert = CM.invertedEffects ? CM.invertedEffects.of(function (tr) {
      for (var i = 0; i < tr.effects.length; i++) {
        if (tr.effects[i].is(setEffect)) {
          return [setEffect.of(tr.startState.field(field))];
        }
      }
      return [];
    }) : [];

    return { field: field, deco: deco, invert: invert, apply: apply, clearRange: clearRange,
             clearBlocks: clearBlocks, serialize: serialize, setAll: setAll };
  })();

  function textStyleExt() { return textStyle ? [textStyle.field, textStyle.deco, textStyle.invert] : []; }

  /* ================================================================
     分割线：doc 里是一行 dividerStyle 文本（导出时后端转成 ————样式————），
     编辑器/纸页里用 Decoration.line 把它画成一条横线（不显示文字、上下留白）
     ================================================================ */
  var dividerDeco = (function () {
    var CM = window.CM6;
    if (!CM || !CM.StateField || !CM.StateEffect || !CM.EditorView || !CM.EditorView.decorations) return null;
    var refreshEffect = CM.StateEffect.define();
    var ANNO_RE = /【批注：([^】\n]*)】/g;
    function build(state) {
      var style = String(typeof dividerStyle === "string" ? dividerStyle : "").trim();
      var wrapped = style ? ("————————" + style + "————————") : "";
      var out = [];
      var doc = state.doc;
      for (var i = 1; i <= doc.lines; i++) {
        var line = doc.line(i);
        var tx = line.text.trim();
        if (style && (tx === style || tx === wrapped)) {
          out.push(CM.Decoration.line({ class: "ws-divider-line" }).range(line.from));
        } else if (tx) {
          out.push(CM.Decoration.line({ class: "ws-note-line" }).range(line.from));
        }
        if (line.text.indexOf("【批注：") >= 0) {
          ANNO_RE.lastIndex = 0;
          var am;
          while ((am = ANNO_RE.exec(line.text))) {
            var cls = "ws-anno" + (am[1].length > 10 ? " ws-anno-long" : "");
            out.push(CM.Decoration.mark({ class: cls })
              .range(line.from + am.index, line.from + am.index + am[0].length));
          }
        }
      }
      return out.length ? CM.Decoration.set(out, true) : CM.Decoration.none;
    }
    var field = CM.StateField.define({
      create: function (state) { return build(state); },
      update: function (val, tr) {
        if (tr.docChanged) return build(tr.state);
        for (var i = 0; i < tr.effects.length; i++) {
          if (tr.effects[i].is(refreshEffect)) return build(tr.state);
        }
        return val;
      }
    });
    return { field: field, refreshEffect: refreshEffect,
             ext: CM.EditorView.decorations.from(field) };
  })();

  function dividerDecoExt() { return dividerDeco ? [dividerDeco.field, dividerDeco.ext] : []; }
  function refreshDividerStyles() {
    if (!dividerDeco) return;
    [cmDaily, cmSerial].forEach(function (v) {
      if (!v) return;
      try { v.dispatch({ effects: dividerDeco.refreshEffect.of(null) }); } catch (e) { /* 忽略 */ }
    });
  }
  function serialStyleData() { return textStyle && cmSerial ? textStyle.serialize(cmSerial) : []; }
  function applySerialStyleData(arr) { if (textStyle && cmSerial) textStyle.setAll(cmSerial, arr || []); }

  function makeEditor(hostId, text) {
    var host = $("#" + hostId);
    if (!host || !window.CM6) return null;
    var CM = window.CM6;
    return new CM.EditorView({
      doc: text,
      extensions: [
        CM.basicSetup,
        CM.search({ top: true }),
        /* basicSetup 自带 Ctrl+F 的 searchKeymap，这里用最高优先级改开我们自己的查找栏 */
        CM.Prec.highest(CM.keymap.of([
          { key: "Mod-f", run: function () { openFind(); return true; } },
          { key: "F3", run: function () { stepFind(1); return true; } },
          { key: "Shift-F3", run: function () { stepFind(-1); return true; } },
          /* 分割线行：回车 / 退格 / Delete 都不逐字改它，整行一次删/另起一行 */
          { key: "Backspace", run: function (view) { return annoKeyDelete(view, "back") || dividerKeyDelete(view, "back"); } },
          { key: "Delete", run: function (view) { return annoKeyDelete(view, "fwd") || dividerKeyDelete(view, "fwd"); } },
          { key: "Enter", run: function (view) { return dividerKeyEnter(view); } },
          { key: "ArrowUp", run: function (view) {
            if (view !== cmSerial || document.body.dataset.mode !== "serial") return false;
            var sel = view.state.selection.main;
            if (!sel.empty || sel.head !== 0) return false;
            var pt = $("#paperTitle");
            if (!pt) return false;
            pt.focus();
            try {
              var rg = document.createRange();
              rg.selectNodeContents(pt);
              rg.collapse(false);
              var s = window.getSelection();
              s.removeAllRanges();
              s.addRange(rg);
            } catch (_err) { /* 忽略 */ }
            return true;
          } }
        ])),
        CM.EditorView.lineWrapping,
        CM.EditorView.updateListener.of(function (u) {
          if (u.docChanged) {
            applyWordDelta(u);
            trackTyping(u);
            if (u.view === cmDaily) scheduleDraftSave();
            paintWordCount();
            markDirty();
          }
          if (u.view === cmSerial && (u.selectionSet || u.docChanged) && typeof syncStyleToolbarActive === "function") {
            syncStyleToolbarActive(u.state);
          }
          if ((u.selectionSet || u.docChanged) && document.body.classList.contains("typewriter-on")) {
            centerTypewriterView(u.view);
          }
        })
      ].concat(textStyleExt(), dividerDecoExt()),
      parent: host
    });
  }

  function centerTypewriterView(view, focusFirst) {
    if (!view) return;
    if (focusFirst && typeof view.focus === "function") {
      try { view.focus(); } catch (_e) {}
    }
    requestAnimationFrame(function () {
      try {
        var head = view.state.selection.main.head;
        var coords = view.coordsAtPos(head);
        if (!coords) return;
        var scroller = (view.dom && view.dom.closest(".editorwrap")) || view.scrollDOM;
        if (!scroller) return;
        var sr = scroller.getBoundingClientRect();
        var targetTop = sr.top + sr.height * 0.42;
        var delta = coords.top - targetTop;
        if (Math.abs(delta) > 4) scroller.scrollTop += delta;
      } catch (_e) {}
    });
  }
  window.centerTypewriterActive = function (focusFirst) {
    var serial = document.body.dataset.mode === "serial" || document.body.classList.contains("writing-serial");
    centerTypewriterView(serial ? cmSerial : cmDaily, focusFirst);
  };

  var DAILY_TEXT = [
    "物语工坊",
    "",
    "今天想写点什么？从这里开始吧",
    "",
    "……（支持输入、撤销 / 重做、查找替换和自动保存）"
  ].join("\n");

  var SERIAL_TEXT = [
    "第一章 启程",
    "",
    "这一章的故事，从这里开始",
    "",
    "……（写作区 · 自动保存 · 每行字数可调）"
  ].join("\n");

  function restore(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  cmDaily = makeEditor("dailyEditor", restore("mn.doc.daily", DAILY_TEXT));
  cmSerial = makeEditor("serialEditorBody", restore("mn.doc.serial", SERIAL_TEXT));
  paintWordCount();

  /* ================================================================
     M1：连上本地服务就打开工作区主稿（工作区的 main.txt 或 WS_MAIN_DOC），否则用默认样例
     ================================================================ */
  var currentDoc = "";

  /* ---- 自动保存：默认停手 1.5 秒自动存一份（可在设置调整），状态栏显示保存状态 ---- */
  var AUTOSAVE_MS = 1500;
  var autosaveTimer = 0;
  var dirty = false;
  var editRev = 0;        /* 保存修订号：每次编辑 +1；保存回包只清它发出时那一版的 dirty */

  function setSaveState(text) {
    var sv = $("#stSave");
    if (sv) sv.textContent = text;
  }

  function markDirty() {
    editRev++;
    dirty = true;
    setSaveState("未保存");
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(function () {
      if (dirty) saveNow(true);
    }, AUTOSAVE_MS);
  }

  function clearAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = 0;
  }

  function shortName(p) {
    return p ? String(p).split(/[\\/]/).pop() : "";
  }

  function bootDoc() {
    if (!window.WSAPI) return;
    window.WSAPI.health().then(function () {
      window.WSAPI.available = true;
      document.body.classList.add("has-api");
      return window.WSAPI.settings();
    }).then(function (r) {
      var s = (r && r.ok && r.settings) ? r.settings : {};
      var blank = !!s.dailyBlank;
      window.__dailyBlank = blank;      /* 保存设置时保留这个开关 */

      loadLibrary();
      loadProjects();
      loadSettings();
      loadStats();
      if (window.WSMusic) window.WSMusic.load();
      if (window.WSLore) window.WSLore.load();

      if (blank) {
        /* 日常区留空：稿子以连载项目的形式保存 */
        if (cmDaily) {
          setDocText(cmDaily, "");
        }
        paintWordCount();
        dirty = false;
        clearAutosave();
        setSaveState("就绪");
        var restoredBlank = restoreDailyDrafts(false);
        if (restoredBlank) flashStatus("已恢复 " + restoredBlank + " 份未保存草稿", "ok");
        return null;
      }
      return window.WSAPI.doc();
    }).then(function (d) {
      if (!d) return;
      if (!d.ok || !cmDaily) return;
      currentDoc = d.path;
      var view = cmDaily;
      setDocText(view, d.text);
      paintWordCount();
      dirty = false;
      clearAutosave();
      $("#wintitle").textContent = "日常 · " + shortName(d.path);
      addTab(shortName(d.path), undefined, d.path);
      if (typeof noteRecentFile === "function") noteRecentFile(d.path, shortName(d.path));
      var restoredExtra = restoreDailyDrafts(true);
      if (restoredExtra) {
        var mainTab = $$("#view-daily .tab:not(.plus)").find(function (t) { return t.__path === d.path; });
        if (mainTab) selectTab(mainTab, true);
      }
      setSaveState("已加载 " + d.mtime);
      flashStatus(
        "已打开 " + shortName(d.path) + " · " + d.encoding.toUpperCase() +
        " · " + Math.round(d.size / 1024) + " KB", "ok");
    }).catch(function (e) {
      var msg = (e && e.message) || "未知错误";
      if (window.WSAPI && window.WSAPI.available && /找不到文件/.test(msg)) {
        /* 全新工作区还没有主稿：进入空白/欢迎态，而不是报错 */
        currentDoc = "";
        if (cmDaily) setDocText(cmDaily, "");
        paintWordCount();
        dirty = false;
        clearAutosave();
        setSaveState("空白草稿，还没有主稿");
        if ($("#wintitle")) $("#wintitle").textContent = titles.daily;
        if (typeof updateDailyEmpty === "function") updateDailyEmpty();
        flashStatus("欢迎使用" + workshopName + "：新建标签或打开文件就能开写", "ok");
        return;
      }
      var hint = (window.WSAPI && window.WSAPI.available)
        ? "主稿读取失败：" + msg
        : "浏览器模式：还没连上本地服务，先帮你暂存在浏览器里";
      flashStatus(hint, "warn");
    });
  }

  bootDoc();

  /* 调试钩子：压测脚本用它直接操作编辑器（不影响正常使用） */
  window.__WS_DEBUG__ = { daily: cmDaily, serial: cmSerial, CM6: window.CM6 };

  /* ================================================================
     关窗前的落盘握手
     窗口关闭事件（或自绘 ✕）先调 window.__wsFlushAll()：把未保存的正文、
     设置与草稿立刻落盘；后端最多等 3 秒（见 app.py 的 closing 处理）再关窗。
     ================================================================ */
  function wsFlushAll() {
    var jobs = [];
    try {
      if (dirty && window.WSAPI && window.WSAPI.available) {
        clearAutosave();
        jobs.push(saveNow(true));
      }
    } catch (e) { wsLog("app", e); }
    try { if (typeof saveSettingsNow === "function") saveSettingsNow(); } catch (e) { wsLog("app", e); }
    try { if (typeof saveDailyDrafts === "function") saveDailyDrafts(); } catch (e) { wsLog("app", e); }
    return Promise.all(jobs.map(function (p) {
      return Promise.resolve(p).catch(function () { return null; });
    }));
  }
  window.__wsFlushAll = wsFlushAll;

  /* pywebview 的关闭事件会调这个：落盘完成后回 flush_done，让后端真正关窗 */
  window.__wsBeforeClose = function () {
    wsFlushAll().then(function () {
      try {
        if (window.pywebview && window.pywebview.api && window.pywebview.api.flush_done) {
          window.pywebview.api.flush_done();
        }
      } catch (e) { /* 忽略 */ }
    });
    return true;
  };

  /* ================================================================
     桌面壳（pywebview）：自绘标题栏 → 最小化 / 最大化 / 关闭 / 拖动
     浏览器里打开时这些按钮不起作用（没有 pywebview.api），保持无害。
     ================================================================ */
  function initShell() {
    if (!window.pywebview || !window.pywebview.api) return;
    document.body.classList.add("app-mode");

    function api() { return window.pywebview.api; }

    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-win]");
      if (!b) return;
      e.preventDefault();
      var act = b.dataset.win;
      if (act === "min") {
        api().minimize();
      } else if (act === "max") {
        api().toggle_max().then(function (maxed) {
          document.body.classList.toggle("winmax", !!maxed);
        });
      } else if (act === "close") {
        /* 先落盘再关：最多等 2 秒；后端 closing 事件还有 3 秒兜底 */
        var doClose = function () { try { api().close(); } catch (err) { /* 忽略 */ } };
        if (typeof window.__wsFlushAll === "function") {
          var guard = setTimeout(doClose, 2000);
          Promise.resolve(window.__wsFlushAll()).then(function () {
            clearTimeout(guard);
            doClose();
          }, function () {
            clearTimeout(guard);
            doClose();
          });
        } else {
          doClose();
        }
      }
    });

    /* 窗口的移动/缩放统一在 15-layout.js 的 bindWindowResize 里走 window_rect + window_set_rect；
       这里只留「双击顶栏空白 = 最大化 / 还原」 */
    var DRAG_SKIP = "button, a, input, select, textarea, label, [contenteditable], [data-win]";
    var DRAG_ZONE = ".railhead, .tabs, .libhead, .readerbar, .writerbar, .lore-head, .lore-subbar, .set-top";

    /* 双击顶栏空白 = 最大化 / 还原 */
    document.addEventListener("dblclick", function (e) {
      if (!e.target.closest || e.target.closest(DRAG_SKIP)) return;
      if (!e.target.closest(DRAG_ZONE)) return;
      api().toggle_max().then(function (maxed) {
        document.body.classList.toggle("winmax", !!maxed);
      });
    });
  }

  if (window.pywebview && window.pywebview.api) {
    initShell();
  } else {
  /* 桌面壳里 Ctrl+C 偶尔不触发原生复制：有选区时手动复制一次 */
  document.addEventListener("keydown", function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    if ((e.key || "").toLowerCase() !== "c") return;
    var sel = window.getSelection();
    if (!sel || !sel.toString()) return;
    try { document.execCommand("copy"); } catch (err) { wsLog("app", err); }
  });

    window.addEventListener("pywebviewready", initShell, { once: true });
  }
  /* ---------- 阅读：右键复制（翻章走底部「上一章 / 下一章」） ---------- */

  /* ---------- 编辑区右键菜单：剪切 / 复制 / 粘贴 / 全选 ---------- */
  var editSel = { from: 0, to: 0, text: "" };

  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function writeClipboard(text) {
    if (window.pywebview && window.pywebview.api && window.pywebview.api.clipboard_set) {
      return window.pywebview.api.clipboard_set(text).catch(function () { return legacyCopy(text); });
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function readClipboard() {
    if (window.pywebview && window.pywebview.api && window.pywebview.api.clipboard_get) {
      return window.pywebview.api.clipboard_get().then(function (t) { return t || ""; });
    }
    if (navigator.clipboard && navigator.clipboard.readText) {
      return navigator.clipboard.readText();
    }
    return Promise.resolve("");
  }

  function editAction(act) {
    var v = currentCM();
    if (!v) return;

      if (act === "selectall") {
        v.focus();
        v.dispatch({ selection: { anchor: 0, head: v.state.doc.length } });
        return;
      }
      if (act === "copy") {
        if (!editSel.text) return;
        writeClipboard(editSel.text);
        flashStatus("已复制 " + editSel.text.length + " 字", "ok");
        v.focus();
        return;
      }
      if (act === "cut") {
        if (!editSel.text) return;
        writeClipboard(editSel.text);
        v.dispatch({ changes: { from: editSel.from, to: editSel.to, insert: "" } });
        v.focus();
        markDirty();
        flashStatus("已剪切 " + editSel.text.length + " 字", "ok");
        return;
      }
      if (act === "paste") {
        readClipboard().then(function (text) {
          if (!text) { flashStatus("剪贴板里空空的", "warn"); return; }
          v.focus();
          v.dispatch(v.state.replaceSelection(text));
          markDirty();
          flashStatus("已粘贴 " + text.length + " 字", "ok");
        }).catch(function () {
          flashStatus("没能读到剪贴板里的内容", "err");
        });
      }
  }

  ["#dailyEditor", "#serialEditorBody"].forEach(function (sel) {
    var host = $(sel);
    if (!host) return;
    host.addEventListener("contextmenu", function (e) {
      var v = currentCM();
      if (!v) return;
      e.preventDefault();
      /* 右键点在「插入的内容」上（批注 / 分割线 / 文字块）→ 弹专用菜单；其余走普通菜单 */
      var hitPos = null;
      try { hitPos = v.posAtCoords({ x: e.clientX, y: e.clientY }); } catch (err) { hitPos = null; }
      var insHit = insertHitAt(v, hitPos);
      closeInsertMenu();
      if (insHit) { openInsertMenuFor(insHit, v, e.clientX, e.clientY); return; }
      var s = v.state.selection.main;
      editSel = { from: s.from, to: s.to, text: v.state.sliceDoc(s.from, s.to) };
      var has = !!editSel.text;
      var items = [
        { label: "剪切", hint: "Ctrl+X", disabled: !has,
          act: function () { editAction("cut"); } },
        { label: "复制", hint: "Ctrl+C", disabled: !has,
          act: function () { editAction("copy"); } },
        { label: "粘贴", hint: "Ctrl+V", act: function () { editAction("paste"); } },
        { sep: true },
        { label: "全选", hint: "Ctrl+A", act: function () { editAction("selectall"); } }
      ];
      /* 连载写作：Word 风格右键菜单（格式化工具条 + 菜单项） */
      if (document.body.classList.contains("writing-serial") && v === cmSerial) {
        openWordMenu(e.clientX, e.clientY);
        return;
      }
      openMenu(items, { x: e.clientX, y: e.clientY });
    });
  });

  /* ---------- 阅读：右键复制（翻章走底部「上一章 / 下一章」） ---------- */
  $("#readerBody").addEventListener("contextmenu", function (e) {
    e.preventDefault();
    openMenu([
      { label: "复制选中", act: function () {
          var sel = window.getSelection();
          var txt = sel ? sel.toString() : "";
          if (!txt) { flashStatus("先选一下要复制的内容", "warn"); return; }
          try {
            document.execCommand("copy");
            flashStatus("已复制 " + txt.length + " 字", "ok");
          } catch (err) {
            flashStatus("复制失败", "err");
          }
        } },
      { label: "全选本章", act: function () {
          var sel = window.getSelection();
          var range = document.createRange();
          range.selectNodeContents($("#rtext"));
          sel.removeAllRanges();
          sel.addRange(range);
        } }
    ], { x: e.clientX, y: e.clientY });
  });

/* ===== src/app/13b-editor-menus.js ===== */
  /* ================================================================
     文字样式与浮动菜单：调色盘 / 右键格式菜单 / 插入内容菜单 / 分割线 / 批注 / 提示
     ================================================================ */
  function styleSelection() {
    var v = cmSerial;
    if (!v) return null;
    var s = v.state.selection.main;
    if (s.empty) { flashStatus("先在正文里选中一段文字", "warn"); return null; }
    return { view: v, from: s.from, to: s.to };
  }

  function applyStyleKind(kind, value, okMsg) {
    if (!textStyle) return;
    var sel = styleSelection();
    if (!sel) return;
    var on = textStyle.apply(sel.view, kind, value, sel.from, sel.to);
    try { sel.view.dispatch({ selection: { anchor: sel.from, head: sel.to } }); sel.view.focus(); } catch (e) { /* 忽略 */ }
    markDirty();
    flashStatus(on ? okMsg : "已取消该样式", "ok");
  }

  function clearStyleSelection() {
    if (!textStyle) return;
    var sel = styleSelection();
    if (!sel) return;
    textStyle.clearRange(sel.view, sel.from, sel.to);
    try { sel.view.dispatch({ selection: { anchor: sel.from, head: sel.to } }); sel.view.focus(); } catch (e) { /* 忽略 */ }
    markDirty();
    flashStatus("已清除选中文字的样式", "ok");
  }

  /* ---------- 通用浮层定位与点击外部 / Esc 自动关闭 ---------- */
  function popPlace(el, x, y, anchor) {
    /* 统一处理 body zoom 下的 fixed 定位（与 util.openMenu 同一套换算） */
    var zoom = 1;
    try { zoom = parseFloat(document.body.style.zoom) || 1; } catch (e) { zoom = 1; }
    if (!(zoom > 0.1)) zoom = 1;
    var vw = window.innerWidth / zoom;
    var vh = window.innerHeight / zoom;
    var edge = 8 / zoom;
    var w = el.offsetWidth || 220;
    var h = el.offsetHeight || 120;
    var px, py;
    if (anchor && anchor.getBoundingClientRect) {
      var r = anchor.getBoundingClientRect();
      px = r.left / zoom;
      py = r.top / zoom - h - 6 / zoom;
      if (py < edge) py = r.bottom / zoom + 6 / zoom;
    } else {
      px = x / zoom;
      py = y / zoom;
    }
    el.style.left = Math.max(edge, Math.min(px, vw - w - edge)) + "px";
    el.style.top = Math.max(edge, Math.min(py, vh - h - edge)) + "px";
  }

  var popovers = [];
  function registerPopover(selector, getEl) {
    popovers.push({ selector: selector, getEl: getEl });
  }
  function closePopover(el) { if (el) el.hidden = true; }

  document.addEventListener("click", function (e) {
    popovers.forEach(function (p) {
      var el = p.getEl();
      if (el && !el.hidden && !(e.target.closest && e.target.closest(p.selector))) {
        closePopover(el);
      }
    });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    popovers.forEach(function (p) { closePopover(p.getEl()); });
  });

  /* ---------- Word 风格横向色块调色盘（文字色 / 高亮色共用） ---------- */
  function swatchHTML(list, attr) {
    list = list || STYLE_COLORS;
    attr = attr || "data-c";
    return '<button class="cp-sw cp-auto" ' + attr + '="" title="默认" aria-label="默认"></button>' +
      list.map(function (c) {
        return '<button class="cp-sw" ' + attr + '="' + c[1] + '" style="background:' + c[1] +
          '" title="' + c[0] + '" aria-label="' + c[0] + '"></button>';
      }).join("");
  }

  function createSwatchPalette(opts) {
    var el = null;
    registerPopover("#" + opts.id, function () { return el; });
    return {
      open: function (anchor, x, y) {
        if (!el) {
          el = document.createElement("div");
          el.className = "colorpal";
          el.id = opts.id;
          el.hidden = true;
          el.innerHTML = swatchHTML(opts.list, opts.attr);
          document.body.appendChild(el);
          el.addEventListener("click", function (e) {
            var b = e.target.closest(".cp-sw");
            if (!b) return;
            e.stopPropagation();
            closePopover(el);
            var col = b.getAttribute(opts.attr) || "";
            applyStyleKind(opts.kind, col, col ? opts.onMsg : opts.offMsg);
          });
        }
        el.hidden = false;
        popPlace(el, x || 0, y || 0, anchor || null);
      }
    };
  }

  var colorPal = createSwatchPalette({
    id: "colorPal",
    list: STYLE_COLORS,
    attr: "data-c",
    kind: "c",
    onMsg: "文字颜色已改变",
    offMsg: "已恢复默认颜色"
  });
  var hlPal = createSwatchPalette({
    id: "hlPal",
    list: STYLE_HIGHLIGHTS,
    attr: "data-h",
    kind: "h",
    onMsg: "文字高亮已改变",
    offMsg: "已取消高亮"
  });
  function styleColorMenu(anchor, x, y) { colorPal.open(anchor, x, y); }
  function openHlPal(anchor, x, y) { hlPal.open(anchor, x, y); }

  /* ---------- Word 风格右键菜单：顶部格式化条 + 标准菜单项 ---------- */
  var wordMenuEl = null;
  registerPopover("#wordMenu", function () { return wordMenuEl; });
  function wordMenuNode() {
    if (wordMenuEl) return wordMenuEl;
    var el = document.createElement("div");
    wordMenuEl = el;
    el.className = "wordmenu";
    el.id = "wordMenu";
    el.hidden = true;
    el.innerHTML =
      '<div class="wm-tools">' +
        '<button class="wm-ic wm-b" data-wm="b" title="加粗">B</button>' +
        '<button class="wm-ic wm-i" data-wm="i" title="斜体">I</button>' +
        '<button class="wm-ic wm-u" data-wm="u" title="下划线">U</button>' +
      '</div>' +
      '<div class="wm-colors">' + swatchHTML(STYLE_COLORS, "data-c") + '</div>' +
      '<div class="wm-colors wm-hl">' + swatchHTML(STYLE_HIGHLIGHTS, "data-h") + '</div>' +
      '<div class="wm-div"></div>' +
      '<button class="wm-item" data-wm="cut"><span>剪切</span><em>Ctrl+X</em></button>' +
      '<button class="wm-item" data-wm="copy"><span>复制</span><em>Ctrl+C</em></button>' +
      '<button class="wm-item" data-wm="paste"><span>粘贴</span><em>Ctrl+V</em></button>' +
      '<div class="wm-div"></div>' +
      '<button class="wm-item" data-wm="selectall"><span>全选</span><em>Ctrl+A</em></button>' +
      '<button class="wm-item" data-wm="clear"><span>清除文字样式</span></button>';
    document.body.appendChild(el);
    el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-wm],[data-c],[data-h]");
      if (!b) return;
      e.stopPropagation();
      if (b.hasAttribute("data-h")) {
        var hcol = b.getAttribute("data-h") || "";
        closePopover(wordMenuEl);
        applyStyleKind("h", hcol, hcol ? "文字高亮已改变" : "已取消高亮");
        return;
      }
      if (b.hasAttribute("data-c")) {
        var col = b.getAttribute("data-c") || "";
        closePopover(wordMenuEl);
        applyStyleKind("c", col, col ? "文字颜色已改变" : "已恢复默认颜色");
        return;
      }
      var wm = b.getAttribute("data-wm");
      closePopover(wordMenuEl);
      if (wm === "b") applyStyleKind("b", 1, "已加粗选中文字");
      else if (wm === "i") applyStyleKind("i", 1, "已设为斜体");
      else if (wm === "u") applyStyleKind("u", 1, "已加下划线");
      else if (wm === "cut") editAction("cut");
      else if (wm === "copy") editAction("copy");
      else if (wm === "paste") editAction("paste");
      else if (wm === "selectall") editAction("selectall");
      else if (wm === "clear") clearStyleSelection();
    });
    return el;
  }
  function openWordMenu(x, y) {
    var el = wordMenuNode();
    el.hidden = false;
    popPlace(el, x, y, null);
  }

  /* ================================================================
     「插入内容」专用右键菜单（批注 / 分割线 / 文字块）
     跟普通菜单、Word 菜单都分开：右键点在插入的内容上才弹，删除只能走这里。
     ================================================================ */
  var insMenuEl = null;
  var insMenuActs = [];
  function closeInsertMenu() { closePopover(insMenuEl); }
  registerPopover("#insMenu", function () { return insMenuEl; });
  function insertMenuNode() {
    if (insMenuEl) return insMenuEl;
    var el = document.createElement("div");
    insMenuEl = el;
    el.className = "insmenu";
    el.id = "insMenu";
    el.hidden = true;
    document.body.appendChild(el);
    el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ii]");
      if (!b) return;
      e.stopPropagation();
      var fn = insMenuActs[Number(b.getAttribute("data-ii"))];
      closePopover(insMenuEl);
      if (fn) fn();
    });
    return el;
  }
  function openInsertMenu(title, items, x, y) {
    var el = insertMenuNode();
    insMenuActs = [];
    el.innerHTML = "";
    var hd = document.createElement("div");
    hd.className = "im-title";
    hd.textContent = title || "插入内容";
    el.appendChild(hd);
    (items || []).forEach(function (it, i) {
      var b = document.createElement("button");
      b.setAttribute("data-ii", String(i));
      if (it.danger) b.className = "danger";
      b.textContent = it.label;
      el.appendChild(b);
      insMenuActs.push(it.act);
    });
    el.hidden = false;
    el.classList.remove("open");
    void el.offsetHeight;
    el.classList.add("open");
    popPlace(el, x, y, null);
  }

  /* 右键位置落在哪段「插入内容」上：批注 / 分割线 / 文字块（引文·诗词·书信文书） */
  function insertHitAt(v, pos) {
    if (pos == null) return null;
    var line = v.state.doc.lineAt(pos);
    var text = line.text;
    var re = /【批注：([^】\n]*)】/g, m;
    while ((m = re.exec(text))) {
      var s0 = line.from + m.index;
      var e0 = s0 + m[0].length;
      if (pos >= s0 && pos <= e0) return { kind: "anno", from: s0, to: e0 };
    }
    if (isDividerLineText(text)) return { kind: "divider", lineFrom: line.from };
    if (textStyle) {
      var val;
      try { val = v.state.field(textStyle.field); } catch (err) { val = null; }
      if (val) {
        var kinds = [["q", "引文"], ["v", "诗词"], ["l", "书信文书"]];
        for (var i = 0; i < kinds.length; i++) {
          var list = val[kinds[i][0]] || [];
          for (var j = 0; j < list.length; j++) {
            if (pos >= list[j][0] && pos <= list[j][1]) {
              return { kind: "block", bk: kinds[i][0], label: kinds[i][1],
                       from: list[j][0], to: list[j][1] };
            }
          }
        }
      }
    }
    return null;
  }

  function openInsertMenuFor(hit, v, x, y) {
    if (hit.kind === "anno") {
      openInsertMenu("批注", [{
        label: "删除批注", danger: true,
        act: function () {
          v.dispatch({ changes: { from: hit.from, to: hit.to, insert: "" } });
          flashStatus("已删除批注", "ok");
          v.focus();
        }
      }], x, y);
      return;
    }
    if (hit.kind === "divider") {
      openInsertMenu("分割线", [{
        label: "删除分割线", danger: true,
        act: function () {
          var ln = v.state.doc.lineAt(hit.lineFrom);
          if (isDividerLineText(ln.text)) removeDividerLineAt(v, ln);
          flashStatus("已删除分割线", "ok");
          v.focus();
        }
      }], x, y);
      return;
    }
    if (hit.kind === "block") {
      openInsertMenu(hit.label || "文字块", [{
        label: "删除文字块（恢复正文）", danger: true,
        act: function () {
          textStyle.clearBlocks(v, hit.from, hit.to);
          markDirty();
          flashStatus("已恢复正文", "ok");
          v.focus();
        }
      }], x, y);
    }
  }

  function styleFontMenu(anchor) {
    openMenu([
      { label: "宋体", act: function () { applyStyleKind("f", "song", "字体：宋体"); } },
      { label: "黑体", act: function () { applyStyleKind("f", "hei", "字体：黑体"); } },
      { label: "楷体", act: function () { applyStyleKind("f", "kai", "字体：楷体"); } },
      { label: "仿宋", act: function () { applyStyleKind("f", "fang", "字体：仿宋"); } },
      { label: "微软雅黑", act: function () { applyStyleKind("f", "yahei", "字体：微软雅黑"); } },
      { sep: true },
      { label: "恢复默认字体", act: function () { applyStyleKind("f", "", "已恢复默认字体"); } }
    ], { anchor: anchor, placement: "up" });
  }

  function syncStyleToolbarActive(state) {
    if (!textStyle || !state) return;
    var val = null;
    try { val = state.field(textStyle.field); } catch (_err) { val = null; }
    var sel = state.selection.main;
    function hasKind(k) {
      if (!val || !val[k] || !val[k].length) return false;
      return val[k].some(function (r) {
        return sel.empty ? (r[0] <= sel.head && sel.head <= r[1]) : (sel.from < r[1] && sel.to > r[0]);
      });
    }
    var map = [
      ["#btnStyleBold", "b"],
      ["#btnStyleItalic", "i"],
      ["#btnStyleUnderline", "u"],
      ["#btnStyleColor", "c"],
      ["#btnStyleFont", "f"],
      ["#btnStyleHighlight", "h"]
    ];
    map.forEach(function (pair) {
      var btn = $(pair[0]);
      if (btn) btn.classList.toggle("on", hasKind(pair[1]));
    });
  }

  (function bindTextStyleUI() {
    function on(sel, fn) { var el = $(sel); if (el) el.addEventListener("click", fn); }
    on("#btnStyleBold", function () { applyStyleKind("b", 1, "已加粗选中文字"); });
    on("#btnStyleItalic", function () { applyStyleKind("i", 1, "已设为斜体"); });
    on("#btnStyleUnderline", function () { applyStyleKind("u", 1, "已加下划线"); });
    on("#btnStyleFont", function (e) { e.stopPropagation(); styleFontMenu(this); });
    on("#btnStyleColor", function (e) { e.stopPropagation(); styleColorMenu(this); });
    on("#btnStyleHighlight", function (e) { e.stopPropagation(); openHlPal(this); });
    on("#btnStyleClear", clearStyleSelection);
    var ind = $("#btnStyleIndent");
    function syncIndent() {
      if (!ind) return;
      var onNow = document.body.classList.contains("serial-indent");
      ind.classList.toggle("on", onNow);
      ind.title = onNow ? "关闭首行缩进两格" : "首行缩进两格（每段开头空两格）";
      ind.setAttribute("aria-pressed", onNow ? "true" : "false");
    }
    try {
      if (localStorage.getItem("ws.serialIndent") === "1") document.body.classList.add("serial-indent");
    } catch (e) { /* 忽略 */ }
    syncIndent();
    if (ind) ind.addEventListener("click", function () {
      var onNow = document.body.classList.toggle("serial-indent");
      try { localStorage.setItem("ws.serialIndent", onNow ? "1" : "0"); } catch (e) { /* 忽略 */ }
      syncIndent();
      flashStatus(onNow ? "已开启首行缩进两格" : "已关闭首行缩进", "ok");
    });

    /* 选中文字悬浮格式条（适配 Lucian #140） */
    var selBar = document.createElement("div");
    selBar.id = "selFormatBar";
    selBar.className = "sel-fmt-bar";
    selBar.hidden = true;
    selBar.innerHTML =
      '<button type="button" data-sfmt="b" title="加粗"><b>B</b></button>' +
      '<button type="button" data-sfmt="i" title="斜体"><i>I</i></button>' +
      '<button type="button" data-sfmt="u" title="下划线"><u>U</u></button>' +
      '<button type="button" data-sfmt="h" title="高亮标记">高亮</button>' +
      '<button type="button" data-sfmt="q" title="引文段落">❝ 引文</button>' +
      '<button type="button" data-sfmt="copy" title="复制选中文字">复制</button>';
    document.body.appendChild(selBar);

    selBar.addEventListener("mousedown", function (e) { e.preventDefault(); });
    selBar.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-sfmt]");
      if (!btn) return;
      var k = btn.dataset.sfmt;
      if (k === "b") applyStyleKind("b", 1, "已加粗选中文字");
      else if (k === "i") applyStyleKind("i", 1, "已设为斜体");
      else if (k === "u") applyStyleKind("u", 1, "已加下划线");
      else if (k === "h") applyStyleKind("h", "#f2c94c", "已高亮选中文字");
      else if (k === "q") applyBlockKind("q", "已设为引文");
      else if (k === "copy") {
        var v = currentCM();
        if (v && v.state) {
          var s = v.state.selection.main;
          var txt = v.state.sliceDoc(s.from, s.to);
          if (txt && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt).then(function () { flashStatus("已复制选中文字", "ok"); }).catch(function () {});
          }
        }
      }
      setTimeout(updateSelBar, 40);
    });

    var selTimer = 0;
    function hideSelBar() { selBar.hidden = true; }
    function updateSelBar() {
      var modeNow = document.body.dataset.mode;
      if ((modeNow !== "daily" && modeNow !== "serial") || document.body.classList.contains("settings-open") || document.body.classList.contains("trash-open")) {
        hideSelBar(); return;
      }
      var v = currentCM();
      if (!v || !v.hasFocus || !v.state || !v.coordsAtPos) { hideSelBar(); return; }
      var sel = v.state.selection.main;
      if (!sel || sel.empty || sel.to - sel.from < 1) { hideSelBar(); return; }
      var c1 = v.coordsAtPos(sel.from), c2 = v.coordsAtPos(sel.to);
      if (!c1 || !c2) { hideSelBar(); return; }
      var z = 1;
      try { z = parseFloat(document.body.style.zoom) || 1; } catch (err) { z = 1; }
      if (!(z > 0.1)) z = 1;
      selBar.hidden = false;
      var bw = selBar.offsetWidth || 240, bh = selBar.offsetHeight || 32;
      var midX = ((c1.left + c2.left) * 0.5) / z;
      var topY = (Math.min(c1.top, c2.top) / z) - bh - 8;
      if (topY < 48) topY = (Math.max(c1.bottom, c2.bottom) / z) + 8;
      var vw = window.innerWidth / z;
      var leftX = Math.max(10, Math.min(midX - bw * 0.5, vw - bw - 10));
      selBar.style.left = leftX.toFixed(1) + "px";
      selBar.style.top = topY.toFixed(1) + "px";
    }
    function schedSelBar() { clearTimeout(selTimer); selTimer = setTimeout(updateSelBar, 70); }
    document.addEventListener("mouseup", schedSelBar);
    document.addEventListener("keyup", schedSelBar);
    document.addEventListener("scroll", hideSelBar, true);
  })();


  /* ================================================================
     分割线快捷插入 / 文字块（引文 / 诗词 / 书信文书 / 恢复正文 / 插入批注）
     ================================================================ */
  function dividerText(style) {
    return "————————" + style + "————————";
  }

  function isDividerLineText(t) {
    var style = String(typeof dividerStyle === "string" ? dividerStyle : "").trim();
    var tx = String(t || "").trim();
    if (!style || !tx) return false;
    return tx === style || tx === ("————————" + style + "————————");
  }

  /* 整行删掉一条分割线（连带它后面那一个换行；最后一行带上前面的换行） */
  function removeDividerLineAt(view, line) {
    var doc = view.state.doc;
    var from = line.from, to = line.to;
    if (to < doc.length) to += 1;
    else if (from > 0) from -= 1;
    var newLen = doc.length - (to - from);
    view.dispatch({
      changes: { from: from, to: to, insert: "" },
      selection: { anchor: Math.min(from, newLen) }
    });
    return true;
  }

  function dividerKeyDelete(view, dir) {
    var st = view.state, sel = st.selection.main;
    if (!sel.empty) return false;
    var line = st.doc.lineAt(sel.head);
    /* 分割线是「插入的内容」：退格/Delete 都不动它（不拆成文本，也不整行删），
       删除走右键专用菜单 */
    if (isDividerLineText(line.text)) return true;
    if (dir === "back" && sel.head === line.from && line.number > 1) {
      var prev = st.doc.line(line.number - 1);
      if (isDividerLineText(prev.text)) return true;
    }
    if (dir === "fwd" && sel.head === line.to && line.number < st.doc.lines) {
      var next = st.doc.line(line.number + 1);
      if (isDividerLineText(next.text)) return true;
    }
    return false;
  }

  /* 行内批注【批注：…】：编辑内容（退格/删除）时不许把前缀或收尾的 】 拆掉，
     否则正则不再命中就会「退回成普通文本」。空批注按退格可整条删掉。 */
  function annoKeyDelete(view, dir) {
    var st = view.state, sel = st.selection.main;
    if (!sel.empty) return false;
    var line = st.doc.lineAt(sel.head);
    var text = line.text;
    if (text.indexOf("【批注：") < 0) return false;
    var re = /【批注：([^】\n]*)】/g, m;
    while ((m = re.exec(text))) {
      var s0 = line.from + m.index;
      var e0 = s0 + m[0].length;
      var cStart = s0 + 4;            /* 【批注： 之后的正文起点 */
      var cEnd = e0 - 1;              /* 】 的位置 */
      var pos = sel.head;
      if (pos < s0 || pos > e0) continue;
      if (dir === "back") {
        if (pos > s0 && pos <= cStart) return true;   /* 别删到【批注： 前缀 */
        if (pos === e0) {
          /* 光标紧跟 】 后：空批注什么都不做；非空则删正文最后一个字（不碰 】） */
          if (m[1].length > 0) {
            view.dispatch({ changes: { from: cEnd - 1, to: cEnd, insert: "" },
                            selection: { anchor: cEnd - 1 } });
          }
          return true;
        }
        return false;
      }
      /* Delete（向后删） */
      if (pos >= s0 && pos < cStart) return true;      /* 别删到前缀 */
      if (pos === cEnd) return true;                   /* 别删 】 */
      return false;
    }
    return false;
  }

  function dividerKeyEnter(view) {
    var st = view.state, sel = st.selection.main;
    if (!sel.empty) return false;
    var line = st.doc.lineAt(sel.head);
    if (!isDividerLineText(line.text)) return false;
    /* 回车不拆分割线：在它后面另起一行 */
    view.dispatch({
      changes: { from: line.to, to: line.to, insert: "\n" },
      selection: { anchor: line.to + 1 }
    });
    return true;
  }

  function insertDividerLine() {
    var v = writingEditor();
    if (!v) return;
    var style = String(typeof dividerStyle === "string" ? dividerStyle : "").trim() || "★   ★   ★";
    var full = dividerText(style);
    var sel = v.state.selection.main;
    var line = v.state.doc.lineAt(sel.from);
    if (!line.text.trim()) {
      v.dispatch({ changes: { from: line.from, to: line.to, insert: full },
                   selection: { anchor: line.from + full.length } });
    } else {
      var ins = "\n" + full;
      v.dispatch({ changes: { from: line.to, to: line.to, insert: ins },
                   selection: { anchor: line.to + ins.length } });
    }
    markDirty();
    flashStatus("已插入分割线：" + full, "ok");
    v.focus();
  }

  var BLOCK_PLACEHOLDER = { q: "引用的内容", v: "一行一句", l: "首行填写称谓，末行填写落款" };

  function applyBlockKind(kind, okMsg) {
    if (!textStyle) return;
    var v = writingEditor();
    if (!v) return;
    var sel = v.state.selection.main;
    var from = v.state.doc.lineAt(sel.from).from;
    var to = v.state.doc.lineAt(sel.to).to;
    /* 空行上点块：先塞一份占位文字（仿 NS placeholder），不然块样式套在 0 长范围上什么都不出现 */
    if (!v.state.sliceDoc(from, to).trim()) {
      var ph = BLOCK_PLACEHOLDER[kind] || "";
      if (ph) {
        v.dispatch({ changes: { from: from, to: to, insert: ph },
                     selection: { anchor: from, head: from + ph.length } });
        to = from + ph.length;
      }
    }
    var on = textStyle.apply(v, kind, 1, from, to);
    markDirty();
    flashStatus(on ? okMsg : "已恢复正文", "ok");
    v.focus();
  }

  function clearBlockKinds() {
    if (!textStyle) return;
    var v = writingEditor();
    if (!v) return;
    var sel = v.state.selection.main;
    var from = v.state.doc.lineAt(sel.from).from;
    var to = v.state.doc.lineAt(sel.to).to;
    textStyle.clearBlocks(v, from, to);
    markDirty();
    flashStatus("已恢复正文", "ok");
  }

  /* 选区所在的这一句在哪结束：往后找 。！？!?… 或换行，标点后面（含引号）就是“句子末尾” */
  function sentenceEndAfter(doc, pos) {
    var text = doc.toString();
    var i = pos;
    var stop = "。！？!?…\n";
    while (i < text.length && stop.indexOf(text[i]) < 0) i++;
    if (i < text.length && text[i] !== "\n") {
      i++;
      while (i < text.length && "”’」』）)]】".indexOf(text[i]) >= 0) i++;
    }
    return Math.max(pos, Math.min(i, text.length));
  }

  function insertAnnotation() {
    var v = writingEditor();
    if (!v) return;
    var sel = v.state.selection.main;
    var pos = sel.to;
    if (!sel.empty) pos = sentenceEndAfter(v.state.doc, sel.to);
    var body = "【批注：】";
    v.dispatch({
      changes: { from: pos, to: pos, insert: body },
      selection: { anchor: pos + 4 }     /* 光标落在 ：和 】 之间，直接打字写批注 */
    });
    markDirty();
    flashStatus("已插入批注标签：直接打字写批注，字多了会自动收成小标签", "ok");
    v.focus();
  }

  function openBlockMenu(anchor) {
    openMenu([
      { label: "引文", act: function () { applyBlockKind("q", "已设为引文"); } },
      { label: "诗词", act: function () { applyBlockKind("v", "已设为诗词"); } },
      { label: "书信文书", act: function () { applyBlockKind("l", "已设为书信文书"); } },
      { label: "恢复正文", act: clearBlockKinds },
      { sep: true },
      { label: "插入批注", act: insertAnnotation }
    ], { anchor: anchor, placement: "up" });
  }

  (function bindDividerAndBlocks() {
    var dv = $("#btnInsertDivider");
    if (dv) dv.addEventListener("click", insertDividerLine);
    var bm = $("#btnBlockMenu");
    if (bm) bm.addEventListener("click", function (e) { e.stopPropagation(); openBlockMenu(this); });
  })();

  /* ================================================================
     图标悬浮提示：自绘 tooltip，悬停立刻出现，带过渡（比系统 title 快）
     ================================================================ */
  (function initIconTips() {
    var tip = null;
    var cur = null;
    function ensureTip() {
      if (!tip) {
        tip = document.createElement("div");
        tip.className = "wstip";
        document.body.appendChild(tip);
      }
      return tip;
    }
    function hideTip() {
      if (tip) tip.classList.remove("on");
      cur = null;
    }
    function showTip(el) {
      var txt = el.getAttribute("data-tip") || el.getAttribute("title") || el.getAttribute("aria-label") || "";
      if (!txt) return;
      if (el.hasAttribute("title")) {
        /* 换成 data-tip，避免系统原生 title 再弹一份 */
        el.setAttribute("data-tip", txt);
        el.removeAttribute("title");
      }
      cur = el;
      var t = ensureTip();
      t.textContent = txt;
      t.classList.add("on");
      var zoom = 1;
      try { zoom = parseFloat(document.body.style.zoom) || 1; } catch (e) { zoom = 1; }
      if (!(zoom > 0.1)) zoom = 1;
      var r = el.getBoundingClientRect();
      var vw = window.innerWidth / zoom;
      var vh = window.innerHeight / zoom;
      var w = t.offsetWidth;
      var h = t.offsetHeight;
      var x = r.left / zoom + r.width / (2 * zoom) - w / 2;
      var y = r.top / zoom - h - 8 / zoom;
      if (y < 4) y = r.bottom / zoom + 8 / zoom;
      x = Math.max(4, Math.min(x, vw - w - 4));
      if (y > vh - h - 4) y = vh - h - 4;
      t.style.left = x + "px";
      t.style.top = y + "px";
    }
    document.addEventListener("mouseover", function (e) {
      var el = e.target && e.target.closest && e.target.closest(".bt-btn, .wm-ic, .winbtn, .sf-ic, .citem");
      if (!el) { if (cur) hideTip(); return; }
      if (el === cur) return;
      showTip(el);
    });
    document.addEventListener("mousedown", hideTip, true);
    document.addEventListener("scroll", hideTip, true);
    window.addEventListener("blur", hideTip);
  })();

  /* ================================================================
     「更多」菜单（A 方案）：低频工具收进这里，点了就触发原来隐藏的按钮
     ================================================================ */
  (function initMoreTools() {
    var btn = $("#btnMoreTools");
    if (!btn) return;
    function item(sel, label, hint, icon) {
      var el = $(sel);
      if (!el) return null;
      return { label: label, hint: hint || "", icon: icon || "", act: function () { el.click(); } };
    }
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (window.menuIsOpen && window.menuIsOpen()) { window.closeMenu(); return; }
      var serial = document.body.classList.contains("writing-serial");
      var items = [];
      if (serial) {
        items.push(item("#btnStyleFont", "更换选中文字的字体", "", "#i-type"));
        items.push(item("#btnStyleIndent",
          ($("#btnStyleIndent") && $("#btnStyleIndent").classList.contains("on"))
            ? "取消首行缩进两格" : "首行缩进两格", "", "#i-indent"));
        items.push(item("#btnStyleClear", "清除选中文字的样式", "", "#i-clearfmt"));
        items.push({ sep: true });
      }
      items.push(item("#btnTypoCheck", "错别字与标点检查", "", "#i-spell"));
      items.push(item("#btnFormatDoc", "一键排版", "Ctrl+Shift+L", "#i-format"));
      if (serial) items.push(item("#btnInsertQuote", "插入「」", "Ctrl+Shift+[", "#i-quote"));
      items.push({ sep: true });
      items.push(item("#btnQuickRef", "资料速查", "", "#i-quickref"));
      items.push(item("#btnIdeas", "灵感卡片", "", "#i-idea"));
      items.push({ sep: true });
      items.push(item("#btnFontCycle", "切换正文字号", "", "#i-fontsize"));
      if (!serial) items.push(item("#btnHistory", "历史版本", "", "#i-list"));
      items.push({
        label: "大纲速览小窗",
        hint: "Alt+O",
        icon: "#i-outline-win",
        checked: !!($("#outlineFloat") && $("#outlineFloat").classList.contains("is-open")),
        act: function () {
          var el = $("#btnOutlineFloat") || $("#stOutline");
          if (el) el.click();
        }
      });
      items.push({
        label: "打字机模式",
        hint: "居中聚焦",
        icon: "#i-typewriter",
        checked: document.body.classList.contains("typewriter-on"),
        act: function () {
          var el = $("#btnTypewriter") || $("#stTypewriter");
          if (el) el.click();
        }
      });
      items.push(item("#btnFocus", "专注模式", "F9", "#i-focus"));
      items.push({
        label: "快捷命令面板",
        hint: "Ctrl+P",
        icon: "#i-search",
        act: function () {
          if (typeof window.openCommandPalette === "function") window.openCommandPalette();
        }
      });
      items = items.filter(Boolean);
      if (!items.length) return;
      window.openMenu(items, { anchor: btn, placement: "up" });
    });
  })();

/* ===== src/app/14-interlink.js ===== */
  /* 功能联动：命令面板 + 全局搜索 / 跨模块跳转 / Ctrl+点击角色卡 */
  (function bindInterlinkUI() {
    var gsActIdx = 0;
    var gsLastRes = null;

    function buildCommands() {
      var cmds = [
        { title: "切换到：阅读模式", sub: "打开书库与阅读器", kw: "yuedu read 书库 阅读", act: function () { setMode("read"); } },
        { title: "切换到：日常写作", sub: "随笔与每日文档", kw: "richang daily 日常 写作", act: function () { setMode("daily"); } },
        { title: "切换到：连载写作", sub: "长篇项目与章节目录", kw: "lianzai serial 连载 小说", act: function () { setMode("serial"); } },
        { title: "设定：人物关系星图", sub: "角色卡与关系连线", kw: "sheding lore 星图 角色 人物", act: function () { setMode("lore"); if (window.WSLore && window.WSLore.switchTab) window.WSLore.switchTab("characters"); } },
        { title: "设定：世界观词条", sub: "力量体系 / 地理 / 势力设定", kw: "shijieguan entries 世界观 词条", act: function () { setMode("lore"); if (window.WSLore && window.WSLore.switchTab) window.WSLore.switchTab("entries"); } },
        { title: "设定：大纲与伏笔", sub: "总纲书写与伏笔追踪", kw: "dagang fubi outlines 大纲 伏笔", act: function () { setMode("lore"); if (window.WSLore && window.WSLore.switchTab) window.WSLore.switchTab("outlines"); } },
        { title: "设定：剧情时间线", sub: "纪年与时间点编排", kw: "shijianxian timeline 时间线", act: function () { setMode("lore"); if (window.WSLore && window.WSLore.switchTab) window.WSLore.switchTab("timeline"); } },
        { title: "设定：世界地图", sub: "手绘大陆、地标、势力疆域与图章", kw: "ditu map 世界地图 势力 国家", act: function () { setMode("lore"); if (window.WSLore && window.WSLore.switchTab) window.WSLore.switchTab("map"); } },
        { title: "打开 / 关闭悬浮番茄钟", sub: "25 分钟专注计时小窗", kw: "fanqie pomodoro 番茄钟 计时", act: function () { if ($("#btnPomodoro")) $("#btnPomodoro").click(); } },
        { title: "切换笔记本横线", sub: "日常 / 连载编辑区横线底纹", kw: "hengxian notebook 横线", act: function () { if ($("#btnNotebookLines")) $("#btnNotebookLines").click(); } },
        { title: "切换打字音效", sub: "开启或关闭键盘敲击音效", kw: "dazi yinxiao typing sound 打字 音效", act: function () { if ($("#btnTypeSound")) $("#btnTypeSound").click(); } },
        { title: "切换写作氛围音", sub: "雨声 / 壁炉 / 微风白噪音", kw: "fenwei ambient rain 雨声 氛围音", act: function () { if ($("#btnAmbientSound")) $("#btnAmbientSound").click(); } },
        { title: "切换专注模式", sub: "隐藏多余界面专心写作", kw: "zhuanzhu focus 专注", act: function () { if ($("#btnFocus") || $(".stfocus")) ($("#btnFocus") || $(".stfocus")).click(); } },
        { title: "打开设置", sub: "主题配色、字体、导出与备份", kw: "shezhi settings 设置 主题", act: function () { if ($("#btnTheme")) $("#btnTheme").click(); } },
        { title: "打开回收站", sub: "恢复已删除的文档或章节", kw: "huishouzhan trash 回收站", act: function () { if ($("#btnRecycle")) $("#btnRecycle").click(); } }
      ];
      [
        ["clay", "主题：暖炭陶土"],
        ["celadon", "主题：青瓷松绿"],
        ["night", "主题：夜阑诸色"],
        ["parchment", "主题：羊皮卷（默认）"]
      ].forEach(function (pair) {
        var chip = $('.theme-chip[data-theme="' + pair[0] + '"]');
        if (chip) {
          cmds.push({
            title: pair[1], sub: "一键切换界面配色", kw: "zhuti theme 主题 " + pair[0] + " " + pair[1],
            act: function () { chip.click(); }
          });
        }
      });
      return cmds;
    }

    function hlText(txt, kw) {
      var s = String(txt || "");
      if (!kw) return esc(s);
      var i = s.toLowerCase().indexOf(kw.toLowerCase());
      if (i < 0) return esc(s);
      return esc(s.slice(0, i)) + "<mark>" + esc(s.slice(i, i + kw.length)) + "</mark>" + esc(s.slice(i + kw.length));
    }

    function openGS(initial) {
      var m = $("#globalSearchModal"); if (!m) return;
      m.hidden = false;
      gsActIdx = 0;
      renderGS({ q: "" });
      setTimeout(function () {
        var i = $("#gsInput");
        if (i) {
          if (typeof initial === "string") i.value = initial;
          i.focus(); i.select();
        }
      }, 30);
    }
    function closeGS() { var m = $("#globalSearchModal"); if (m) m.hidden = true; }
    function hitLine(it) { return esc(it.before || "") + "<mark>" + esc(it.hit || "") + "</mark>" + esc(it.after || ""); }

    function setActiveHit(idx) {
      var box = $("#gsResults"); if (!box) return;
      var btns = $$(".gs-hit", box);
      if (!btns.length) { gsActIdx = 0; return; }
      gsActIdx = ((idx % btns.length) + btns.length) % btns.length;
      btns.forEach(function (b, i) { b.classList.toggle("on", i === gsActIdx); });
      if (btns[gsActIdx] && btns[gsActIdx].scrollIntoView) {
        btns[gsActIdx].scrollIntoView({ block: "nearest" });
      }
    }

    function renderGS(r) {
      gsLastRes = r;
      var box = $("#gsResults"); if (!box) return;
      var rawQ = ($("#gsInput") ? $("#gsInput").value : (r && r.q) || "").trim();
      var cmdOnly = rawQ.charAt(0) === ">";
      var cmdKw = (cmdOnly ? rawQ.slice(1) : rawQ).trim().toLowerCase();

      var allCmds = buildCommands();
      var matchedCmds = !cmdKw ? allCmds.slice(0, 8) : allCmds.filter(function (c) {
        return (c.title + " " + c.sub + " " + c.kw).toLowerCase().indexOf(cmdKw) >= 0;
      }).slice(0, 8);

      var store = { cmd: [], library: [], projects: [], daily: [], lore: [] };
      var html = "";
      if (matchedCmds.length) {
        html += '<div class="gs-group"><div class="gs-group-title">快捷命令 <span>' + matchedCmds.length + "</span></div>" +
          matchedCmds.map(function (c) {
            store.cmd.push(c);
            var idx = store.cmd.length - 1;
            return '<button type="button" class="gs-hit gs-cmd" data-g="cmd" data-i="' + idx + '"><b>' + hlText(c.title, cmdKw) + '</b><span>' + esc(c.sub) + "</span></button>";
          }).join("") + "</div>";
      }

      if (!cmdOnly && r && r.q) {
        function blk(title, key, titleFn) {
          var arr = r[key] || []; if (!arr.length) return "";
          return '<div class="gs-group"><div class="gs-group-title">' + title + ' <span>' + arr.length + "</span></div>" +
            arr.map(function (it) { store[key].push(it); var i = store[key].length - 1; return '<button type="button" class="gs-hit" data-g="' + key + '" data-i="' + i + '"><b>' + titleFn(it) + "</b><span>" + hitLine(it) + "</span></button>"; }).join("") + "</div>";
        }
        html += blk("书库", "library", function (it) { return esc(it.title) + " <em>" + esc(it.chapter || "") + "</em>"; }) +
          blk("连载", "projects", function (it) { return esc(it.projectTitle) + " <em>" + esc(it.chapter || "") + "</em>"; }) +
          blk("日常", "daily", function (it) { return esc(it.title) + " <em>" + esc(it.chapter || "") + "</em>"; }) +
          blk("设定", "lore", function (it) { return esc(it.label || "设定") + " · " + esc(it.title) + " <em>" + esc(it.workName || "") + "</em>"; });
      }

      box.innerHTML = html || '<div class="gs-empty">没有找到匹配的内容或命令</div>';
      $$(".gs-hit", box).forEach(function (btn, bi) {
        btn.addEventListener("mouseenter", function () { setActiveHit(bi); });
        btn.addEventListener("click", function () {
          var grp = btn.dataset.g;
          var it = store[grp][Number(btn.dataset.i)];
          if (!it) return;
          closeGS();
          if (grp === "cmd") { if (typeof it.act === "function") it.act(); return; }
          if (!window.WSJump) return;
          var J = window.WSJump;
          if (grp === "library") J.openLibraryBook(it.id, it.index);
          else if (grp === "projects") J.openSerialChapter(it.dir, it.chapterFile);
          else if (grp === "daily") J.openDaily(it.path);
          else J.openLore(it.workId, it.itemType === "character" ? "characters" : (it.itemType === "entry" ? "entries" : "outlines"), it.itemId);
        });
      });
      setActiveHit(0);
    }

    var gsT = 0, gsSeq = 0;
    if ($("#btnGlobalSearch")) $("#btnGlobalSearch").addEventListener("click", function () { openGS(); });
    if ($("#gsInput")) {
      $("#gsInput").addEventListener("input", function () {
        var q = this.value.trim(); clearTimeout(gsT);
        renderGS({ q: "" });
        if (!q || q.charAt(0) === ">") return;
        gsT = setTimeout(function () {
          var seq = ++gsSeq;
          if (window.WSAPI && window.WSAPI.globalSearch) {
            window.WSAPI.globalSearch(q).then(function (r) { if (seq === gsSeq) renderGS(r); }).catch(wsCatch("app"));
          }
        }, 200);
      });
      $("#gsInput").addEventListener("keydown", function (e) {
        var k = e.key || "";
        if (k === "ArrowDown") { e.preventDefault(); setActiveHit(gsActIdx + 1); }
        else if (k === "ArrowUp") { e.preventDefault(); setActiveHit(gsActIdx - 1); }
        else if (k === "Enter") {
          var btns = $$(".gs-hit", $("#gsResults"));
          if (btns[gsActIdx]) { e.preventDefault(); btns[gsActIdx].click(); }
        } else if (k === "Escape") { e.preventDefault(); closeGS(); }
      });
    }
    if ($("#gsClose")) $("#gsClose").addEventListener("click", closeGS);
    if ($("#globalSearchModal")) $("#globalSearchModal").addEventListener("click", function (e) { if (e.target === this) closeGS(); });
    document.addEventListener("keydown", function (e) {
      var k = (e.key || "").toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === "k" || (e.shiftKey && k === "f"))) {
        e.preventDefault();
        var m = $("#globalSearchModal");
        if (m && !m.hidden) closeGS(); else openGS();
      }
    }, true);

    window.WSJump = {
      openLibraryBook: function (id, chap) { setMode("read"); openBook(id, chap); },
      openSerialChapter: function (dir, target) {
        setMode("serial");
        function go() {
          var p = null; projects.forEach(function (x) { if (x.dir === dir) p = x; });
          if (!p) { flashStatus("没找到这个连载项目", "warn"); return; }
          if (typeof target === "string" && target) {
            window.WSAPI.project(dir).then(function (r) { var idx = ((r && r.files) || []).indexOf(target); openSerialBook(p.id, idx >= 0 ? idx : undefined); }).catch(wsCatch("app"));
          } else openSerialBook(p.id, typeof target === "number" ? target : undefined);
        }
        if (projects.some(function (x) { return x.dir === dir; })) go();
        else window.WSAPI.projects().then(function (r) { projects = (r.items || []).map(mapProject); go(); }).catch(wsCatch("app"));
      },
      openDaily: function (path) { setMode("daily"); if (typeof openDailyFile === "function") openDailyFile(path); },
      openLore: function (workId, tab, itemId) { setMode("lore"); if (window.WSLore && window.WSLore.openWork) window.WSLore.openWork(workId, tab || "characters", itemId || ""); }
    };

    function getSerialCtx(view) {
      if (view !== cmSerial) return null;
      return {
        chapters: (typeof serialChapTitles !== "undefined" && Array.isArray(serialChapTitles)) ? serialChapTitles : [],
        chapterIndex: (typeof serialChapter === "number") ? serialChapter : -1
      };
    }

    var card = $("#loreHoverCard");
    function hideCard() { if (card) card.hidden = true; }
    document.addEventListener("click", function (e) {
      if (card && !card.hidden && !(e.target.closest && e.target.closest("#loreHoverCard"))) hideCard();
      if (!(e.ctrlKey || e.metaKey)) return;
      var content = e.target.closest && e.target.closest("#dailyEditor .cm-content, #serialEditorBody .cm-content");
      if (!content) return;
      var view = content.closest("#dailyEditor") ? cmDaily : cmSerial;
      if (!view || !view.posAtCoords) return;
      var pos = view.posAtCoords({ x: e.clientX, y: e.clientY }); if (pos == null) return;
      var ctx = getSerialCtx(view);
      var hit = (window.WSLore && window.WSLore.matchLoreAt)
        ? window.WSLore.matchLoreAt(view.state.doc.toString(), pos, ctx)
        : ((window.WSLore && window.WSLore.matchCharacterAt) ? window.WSLore.matchCharacterAt(view.state.doc.toString(), pos) : null);
      if (!hit || !card) return;
      e.preventDefault(); e.stopPropagation();
      if (hit.kind === "entry") {
        var fHtml = (hit.fields || []).map(function (f) {
          return '<div class="lhc-sub"><b>' + esc(f.label) + '：</b>' + esc(f.val) + '</div>';
        }).join("");
        card.innerHTML = '<div class="lhc-head"><b>' + esc(hit.icon + " " + hit.name) + '</b><span style="color:' + esc(hit.color) + '">' + esc(hit.category) + '</span></div>' +
          fHtml +
          (hit.notes ? '<div class="lhc-note">' + esc(hit.notes) + '</div>' : '') +
          '<button type="button" class="btn ghost lhc-open" id="lhcOpen">打开词条详情</button>';
      } else {
        card.innerHTML = '<div class="lhc-head"><b>' + esc(hit.name) + "</b>" + (hit.role ? "<span>" + esc(hit.role) + "</span>" : "") + "</div>" +
          (hit.faction ? '<div class="lhc-sub">阵营：' + esc(hit.faction) + "</div>" : "") +
          (hit.traits ? '<div class="lhc-sub">' + esc(hit.traits) + "</div>" : "") +
          (hit.notes ? '<div class="lhc-note">' + esc(hit.notes) + "</div>" : "") +
          '<button type="button" class="btn ghost lhc-open" id="lhcOpen">打开角色卡</button>';
      }
      var zoom = 1; try { zoom = parseFloat(document.body.style.zoom) || 1; } catch (err) { zoom = 1; }
      card.style.left = Math.min(window.innerWidth / zoom - 270, Math.max(8, e.clientX / zoom + 14)) + "px";
      card.style.top = Math.min(window.innerHeight / zoom - 190, Math.max(8, e.clientY / zoom + 14)) + "px";
      card.hidden = false;
      var b = $("#lhcOpen"); if (b) b.addEventListener("click", function () { hideCard(); window.WSJump.openLore(hit.workId, hit.kind === "entry" ? "entries" : "characters", hit.id); });
    }, true);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") hideCard(); }, true);
  })();

  /* ================================================================
     资料速查抽屉：写作页右侧可拖宽，搜设定里的角色 / 词条 / 大纲，
     点条目把名字插到当前编辑器的光标处。
     ================================================================ */
  (function bindQuickRef() {
    var qrDrawer = $("#quickRefDrawer");
    if (!qrDrawer) return;
    var qrAll = [];                       /* 当前设定作品拍平后的条目 */

    function qrFlatten(lore) {
      var out = [];
      var works = (lore && lore.works) || [];
      var w = null;
      for (var i = 0; i < works.length; i++) if (works[i].id === lore.active) w = works[i];
      if (!w && works.length) w = works[0];
      if (!w) return out;
      (w.characters || []).forEach(function (c) {
        out.push({ kind: "角色", title: c.name || "未命名",
          sub: [c.role, c.faction, c.traits, c.catchphrase].filter(Boolean).join(" · "), insert: c.name || "" });
      });
      (w.entries || []).forEach(function (e) {
        var snippet = String(e.content || "").replace(/\s+/g, " ").trim().slice(0, 48);
        out.push({ kind: "词条", title: e.title || e.name || "未命名",
          sub: [e.category].concat(e.tags || []).concat(snippet ? [snippet] : []).filter(Boolean).join(" · "), insert: e.title || e.name || "" });
      });
      (w.outlines || []).forEach(function (o) {
        out.push({ kind: "大纲", title: o.title || "未命名",
          sub: [o.volume, o.foreshadow, o.notes].filter(Boolean).join(" · ").slice(0, 60), insert: o.title || "" });
      });
      return out;
    }

    function qrRender() {
      var box = $("#qrList");
      if (!box) return;
      if (!qrAll.length) {
        box.innerHTML = '<div class="qr-empty">还没有设定。先到「设定」里写角色、词条或大纲。</div>';
        return;
      }
      var q = (($("#qrSearch") || {}).value || "").trim();
      var hits = qrAll.filter(function (it) {
        if (!q) return true;
        var hay = it.title + " " + it.sub + " " + it.kind;
        return window.wsNameMatch ? window.wsNameMatch(hay, q) : hay.toLowerCase().indexOf(q.toLowerCase()) >= 0;
      });
      if (!hits.length) { box.innerHTML = '<div class="qr-empty">没有匹配的设定</div>'; return; }
      box.innerHTML = hits.slice(0, 80).map(function (it) {
        var idx = qrAll.indexOf(it);
        return '<button type="button" class="qr-item" data-qr-i="' + idx + '" title="点击插入到光标">' +
          '<span class="qr-kind">' + esc(it.kind) + "</span>" +
          "<b>" + esc(it.title) + "</b>" +
          (it.sub ? "<em>" + esc(it.sub) + "</em>" : "") +
          "</button>";
      }).join("");
    }

    function qrLoad() {
      if (!window.WSAPI || !window.WSAPI.available || !window.WSAPI.lore) { qrAll = []; qrRender(); return; }
      window.WSAPI.lore().then(function (r) {
        qrAll = qrFlatten((r && r.lore) || null);
        qrRender();
      }).catch(function () { qrAll = []; qrRender(); });
    }

    function qrClose() { assistClose(); }
    window.__assistOpenHook = window.__assistOpenHook || {};
    window.__assistOpenHook.ref = function () {
      qrRender();
      qrLoad();
      var inp = $("#qrSearch");
      if (inp) setTimeout(function () { try { inp.focus(); } catch (err) { /* 忽略 */ } }, 60);
    };

    function qrInsert(text) {
      if (!text) return false;
      var v = (typeof currentCM === "function") ? currentCM() : null;
      if (!v) return false;
      var sel = v.state.selection.main;
      v.dispatch({
        changes: { from: sel.from, to: sel.to, insert: text },
        selection: { anchor: sel.from + text.length },
        effects: window.CM6.EditorView.scrollIntoView(sel.from + text.length, { y: "center" })
      });
      v.focus();
      return true;
    }
    window.__wsInsertText = qrInsert;   /* 灵感卡片等也复用它插入到光标 */

    if ($("#btnQuickRef")) {
      $("#btnQuickRef").addEventListener("click", function () { assistToggle("ref"); });
    }
    if ($("#qrClose")) $("#qrClose").addEventListener("click", qrClose);
    if ($("#qrSearch")) $("#qrSearch").addEventListener("input", qrRender);
    if ($("#qrList")) {
      $("#qrList").addEventListener("click", function (e) {
        var item = e.target.closest("[data-qr-i]");
        if (!item) return;
        var it = qrAll[Number(item.dataset.qrI)];
        if (!it) return;
        if (qrInsert(it.insert)) flashStatus("已插入「" + it.insert + "」", "ok");
      });
    }
  })();

  /* ================================================================
     灵感卡片：随手记句子 / 画面 / 桥段，挂在当前设定作品（WSLore.ideas），
     可置顶、搜索、删除，点「插入」把内容放进正文光标处。
     ================================================================ */
  (function bindIdeas() {
    var ideasModal = $("#ideasModal");
    if (!ideasModal) return;

    function ideasApi() {
      return (window.WSLore && window.WSLore.ideas) ? window.WSLore.ideas : null;
    }

    function renderIdeas() {
      var box = $("#ideaList");
      if (!box) return;
      var A = ideasApi();
      if (!A) { box.innerHTML = '<div class="trash-empty">设定数据还没准备好</div>'; return; }
      if ($("#ideaWorkName")) $("#ideaWorkName").textContent = "· " + (A.workName ? (A.workName() || "未命名作品") : "");
      var q = (($("#ideaSearch") || {}).value || "").trim().toLowerCase();
      var list = A.list().slice();
      list.sort(function (a, b) {
        if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
        return String(b.created || "").localeCompare(String(a.created || ""));
      });
      if (q) list = list.filter(function (it) { return (it.text || "").toLowerCase().indexOf(q) >= 0; });
      if (!list.length) {
        box.innerHTML = '<div class="trash-empty">' + (q ? "没找到符合的灵感，换个词试试" : "还没记过灵感，抓到什么先写下来吧") + "</div>";
        return;
      }
      box.innerHTML = list.map(function (it) {
        return '<div class="trash-item" data-idea-id="' + esc(it.id) + '">' +
          '<div class="trash-meta"><div class="idea-text">' + esc(it.text || "") + "</div>" +
          "<span>" + esc(it.created || "") + (it.pinned ? " · 已置顶" : "") + "</span></div>" +
          '<div class="trash-ops">' +
          '<button class="btn ghost" data-idea-insert="1">插入</button>' +
          '<button class="btn ghost' + (it.pinned ? " idea-pin-on" : "") + '" data-idea-pin="1">' +
          (it.pinned ? "取消置顶" : "置顶") + "</button>" +
          '<button class="btn ghost danger" data-idea-del="1">删除</button>' +
          "</div></div>";
      }).join("");
    }

    function syncIdeaInput() {
      var inp = $("#ideaInput");
      if (!inp) return;
      inp.style.height = "auto";
      inp.style.height = Math.min(120, Math.max(32, inp.scrollHeight)) + "px";
      var arc = $("#ideaRingArc");
      if (arc) {
        var len = String(inp.value || "").length;
        var ratio = Math.min(1, len / 200);
        arc.style.strokeDashoffset = (56.5 * (1 - ratio)).toFixed(1);
        arc.style.stroke = len >= 200 ? "var(--danger)" : (len >= 150 ? "var(--warn)" : "var(--accent)");
      }
    }

    function addIdea() {
      var A = ideasApi();
      var inp = $("#ideaInput");
      if (!A || !inp) return;
      var t = String(inp.value || "").trim();
      if (!t) { flashStatus("先写点什么再加吧", "warn"); return; }
      A.add(t);
      inp.value = "";
      syncIdeaInput();
      renderIdeas();
      flashStatus("已记下一条灵感", "ok");
    }

    if ($("#btnIdeas")) {
      $("#btnIdeas").addEventListener("click", function () { assistToggle("idea"); });
    }
    window.__assistOpenHook = window.__assistOpenHook || {};
    window.__assistOpenHook.idea = function () {
      if ($("#ideaSearch")) $("#ideaSearch").value = "";
      renderIdeas();
      syncIdeaInput();
      var inp = $("#ideaInput");
      if (inp) setTimeout(function () { try { inp.focus(); } catch (e) { /* 忽略 */ } }, 60);
    };
    if ($("#ideasClose")) $("#ideasClose").addEventListener("click", function () { assistClose(); });
    if ($("#ideaAdd")) $("#ideaAdd").addEventListener("click", addIdea);
    if ($("#ideaInput")) {
      $("#ideaInput").addEventListener("input", syncIdeaInput);
      $("#ideaInput").addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addIdea(); }
      });
    }
    if ($("#ideaSearch")) $("#ideaSearch").addEventListener("input", renderIdeas);
    if ($("#ideaList")) {
      $("#ideaList").addEventListener("click", function (e) {
        var item = e.target.closest("[data-idea-id]");
        if (!item) return;
        var id = item.dataset.ideaId;
        var A = ideasApi();
        if (!A) return;
        var it = A.list().filter(function (x) { return x.id === id; })[0];
        if (!it) return;
        if (e.target.closest("[data-idea-pin]")) { A.togglePin(id); renderIdeas(); return; }
        if (e.target.closest("[data-idea-del]")) {
          A.remove(id);
          renderIdeas();
          flashStatus("已删除这条灵感", "ok");
          return;
        }
        if (e.target.closest("[data-idea-insert]")) {
          var mode = document.body.dataset.mode || "";
          var writing = mode === "daily" || mode === "serial";
          if (!writing && typeof setMode === "function") setMode("daily");
          setTimeout(function () {
            if (window.__wsInsertText && window.__wsInsertText(it.text)) {
              assistClose();
              flashStatus("灵感已经插进正文啦", "ok");
            }
          }, writing ? 0 : 140);
        }
      });
    }
  })();

  /* @ 设定提及补全（日常 / 连载正文输入 @ 触发，适配 Lucian #451） */
  (function initLoreMentions() {
    var box = document.createElement("div");
    box.id = "loreMentionMenu";
    box.className = "mention-pop";
    box.hidden = true;
    document.body.appendChild(box);

    var state = null; /* { view, from, to, items, idx } */

    function hide() {
      state = null;
      box.hidden = true;
      box.innerHTML = "";
    }

    function activeCMView() {
      var modeNow = document.body.dataset.mode;
      if (modeNow === "daily" && typeof cmDaily !== "undefined") return cmDaily;
      if (modeNow === "serial" && typeof cmSerial !== "undefined") return cmSerial;
      return null;
    }

    function pick(idx) {
      if (!state || !state.items.length) return;
      var n = state.items.length;
      state.idx = ((idx % n) + n) % n;
      $$(".mention-item", box).forEach(function (el, i) { el.classList.toggle("on", i === state.idx); });
    }

    function commit(i) {
      if (!state) return;
      var it = state.items[typeof i === "number" ? i : state.idx];
      if (!it || !state.view) { hide(); return; }
      state.view.dispatch({
        changes: { from: state.from, to: state.to, insert: it.name },
        selection: { anchor: state.from + it.name.length }
      });
      state.view.focus();
      hide();
    }

    function check() {
      var v = activeCMView();
      if (!v || !v.hasFocus || !v.state) { hide(); return; }
      if (!window.WSLore || typeof window.WSLore.listMentions !== "function") { hide(); return; }
      var sel = v.state.selection.main;
      if (!sel || !sel.empty) { hide(); return; }
      var line = v.state.doc.lineAt(sel.head);
      var before = line.text.slice(0, sel.head - line.from);
      var m = before.match(/@([^\s@]{0,18})$/);
      if (!m) { hide(); return; }
      var kw = m[1].toLowerCase();
      var mentionCtx = (v === cmSerial) ? {
        chapters: (typeof serialChapTitles !== "undefined" && Array.isArray(serialChapTitles)) ? serialChapTitles : [],
        chapterIndex: (typeof serialChapter === "number") ? serialChapter : -1
      } : null;
      var all = window.WSLore.listMentions(mentionCtx);
      var hits = !kw ? all.slice(0, 8) : all.filter(function (x) {
        var hay = (x.name + " " + x.sub).toLowerCase();
        return window.wsNameMatch ? window.wsNameMatch(hay, kw) : hay.indexOf(kw) >= 0;
      }).slice(0, 8);
      if (!hits.length) { hide(); return; }

      var atPos = sel.head - m[0].length;
      var coords = v.coordsAtPos ? v.coordsAtPos(sel.head) : null;
      if (!coords) { hide(); return; }
      var z = 1;
      try { z = parseFloat(document.body.style.zoom) || 1; } catch (err) { z = 1; }
      if (!(z > 0.1)) z = 1;

      state = { view: v, from: atPos, to: sel.head, items: hits, idx: 0 };
      box.innerHTML = hits.map(function (it, i) {
        return '<button type="button" class="mention-item' + (i === 0 ? " on" : "") + '" data-mi="' + i + '">' +
          '<span class="mi-kind">' + esc(it.kind) + '</span>' +
          '<b>' + esc(it.name) + '</b>' +
          (it.sub ? ('<em>' + esc(it.sub) + "</em>") : "") +
          "</button>";
      }).join("");
      box.hidden = false;
      var bw = box.offsetWidth || 230, bh = box.offsetHeight || 180;
      var x = Math.max(10, Math.min(coords.left / z, window.innerWidth / z - bw - 10));
      var y = (coords.bottom / z) + 6;
      if (y + bh > window.innerHeight / z - 12) y = (coords.top / z) - bh - 6;
      box.style.left = x.toFixed(1) + "px";
      box.style.top = y.toFixed(1) + "px";
    }

    box.addEventListener("mousedown", function (e) { e.preventDefault(); });
    box.addEventListener("click", function (e) {
      var btn = e.target.closest(".mention-item[data-mi]");
      if (btn) commit(parseInt(btn.dataset.mi, 10));
    });
    document.addEventListener("keydown", function (e) {
      if (!state || box.hidden) return;
      var k = e.key || "";
      if (k === "ArrowDown") { e.preventDefault(); e.stopPropagation(); pick(state.idx + 1); }
      else if (k === "ArrowUp") { e.preventDefault(); e.stopPropagation(); pick(state.idx - 1); }
      else if (k === "Enter" || k === "Tab") { e.preventDefault(); e.stopPropagation(); commit(); }
      else if (k === "Escape") { e.preventDefault(); e.stopPropagation(); hide(); }
    }, true);
    document.addEventListener("keyup", function (e) {
      var k = e.key || "";
      if (k === "ArrowDown" || k === "ArrowUp" || k === "Enter" || k === "Tab" || k === "Escape") return;
      setTimeout(check, 10);
    });
    document.addEventListener("click", function (e) {
      if (!box.hidden && !e.target.closest("#loreMentionMenu")) hide();
    });
  })();

/* ===== src/app/14b-theme-editor.js ===== */
/* ============================================================================
   app.js 源码分片 14b：配色编辑器 —— 自定义主题（新建 / 编辑 / 删除 / 实时预览）
   ----------------------------------------------------------------------------
   数据：GET/POST /api/themes（data/themes.json）；浏览器模式退化为 localStorage。
   自定义主题只保存「派生后的完整 CSS 变量表」，应用时写到 body 行内样式
   （盖过 01-base.css 的默认暗/亮变量），切回内置主题时清掉。
   编辑器只让用户改几个主色（底色 / 主文字 / 强调色 + 高级色），其余变量自动派生：
     accent-h / accent-soft / on-accent / line* / hover / face* / glass-tint / shadow*
     pub-ball-* / paper-* 全部按 seeds 计算。
   ============================================================================ */

  var CUSTOM_THEMES = {};              // { custom-xxx: { id, name, dark, base, seeds, vars, updatedAt } }
  var CUSTOM_THEMES_KEY = "ws.customThemes";
  var __themeInlineVars = [];          // 当前写在 body 行内样式上的变量名（切主题时清掉）

  var TE_MAX = 60;
  /* 编辑器里能调的色（前 3 个是主色，其余在「高级」里） */
  var TE_SEEDS = [
    { key: "bg", label: "底色", id: "teBg" },
    { key: "text", label: "主文字", id: "teText" },
    { key: "accent", label: "强调色", id: "teAccent" }
  ];
  var TE_ADV_SEEDS = [
    { key: "sub", label: "次要文字", id: "teSub" },
    { key: "ok", label: "正常（绿）", id: "teOk" },
    { key: "warn", label: "提醒（黄）", id: "teWarn" },
    { key: "danger", label: "危险（红）", id: "teDanger" },
    { key: "pubBall", label: "发布球", id: "tePubBall" },
    { key: "paperA", label: "纸页", id: "tePaperA" }
  ];
  var TE_ALL_SEEDS = TE_SEEDS.concat(TE_ADV_SEEDS);

  var teEdit = { id: "", base: "", seeds: {}, dark: false, vars: {}, prevTheme: "parchment", open: false };

  /* ---------- 颜色小工具（#rrggbb / rgb() 解析、混合、相对亮度、对比度） ---------- */
  function teHex2Rgb(v) {
    v = String(v || "").trim();
    if (/^#[0-9a-fA-F]{3}$/.test(v)) {
      v = "#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(v)) return null;
    return { r: parseInt(v.slice(1, 3), 16), g: parseInt(v.slice(3, 5), 16), b: parseInt(v.slice(5, 7), 16) };
  }

  function teRgb2Hex(r, g, b) {
    function h(x) {
      var n = Math.max(0, Math.min(255, Math.round(x)));
      return (n < 16 ? "0" : "") + n.toString(16);
    }
    return "#" + h(r) + h(g) + h(b);
  }

  function teNormHex(v) {
    var c = teHex2Rgb(v);
    return c ? teRgb2Hex(c.r, c.g, c.b) : "";
  }

  /* 任意 CSS 颜色（#hex 或 rgb()/rgba()）→ #rrggbb；用于从 computed style 读当前主题的色 */
  function teParseColor(v) {
    v = String(v || "").trim();
    if (v.charAt(0) === "#") return teNormHex(v);
    var m = v.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/);
    if (m) return teRgb2Hex(Math.round(Number(m[1])), Math.round(Number(m[2])), Math.round(Number(m[3])));
    return "";
  }

  function teMix(a, b, w) {
    var ca = teHex2Rgb(a) || { r: 0, g: 0, b: 0 };
    var cb = teHex2Rgb(b) || { r: 0, g: 0, b: 0 };
    return teRgb2Hex(ca.r + (cb.r - ca.r) * w, ca.g + (cb.g - ca.g) * w, ca.b + (cb.b - ca.b) * w);
  }

  function teRgba(hex, alpha) {
    var c = teHex2Rgb(hex) || { r: 0, g: 0, b: 0 };
    return "rgba(" + c.r + ", " + c.g + ", " + c.b + ", " + alpha + ")";
  }

  function teRelLum(hex) {
    var c = teHex2Rgb(hex) || { r: 0, g: 0, b: 0 };
    function ch(v) {
      v = v / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }

  function teContrast(a, b) {
    var la = teRelLum(a), lb = teRelLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /* ---------- 派生：seeds（9 个主色）→ 完整 CSS 变量表 ---------- */
  function teDeriveVars(seeds, dark) {
    seeds = seeds || {};
    var bg = teNormHex(seeds.bg) || (dark ? "#111318" : "#eef1f6");
    var text = teNormHex(seeds.text) || (dark ? "#eceff4" : "#12161c");
    var accent = teNormHex(seeds.accent) || (dark ? "#7aa2f7" : "#2f6fed");
    var sub = teNormHex(seeds.sub) || teMix(text, bg, 0.60);
    var ok = teNormHex(seeds.ok) || (dark ? "#5fd39a" : "#0e7a44");
    var warn = teNormHex(seeds.warn) || (dark ? "#e0b060" : "#a8620f");
    var danger = teNormHex(seeds.danger) || (dark ? "#f27a8a" : "#c2372a");

    var accentH = dark ? teMix(accent, "#ffffff", 0.16) : teMix(accent, "#000000", 0.14);
    var accentSoft = teRgba(accent, dark ? 0.15 : 0.12);
    var onAccent = teRelLum(accent) > 0.36 ? "#1a1400" : "#ffffff";

    var face, face2, face3;
    if (dark) {
      face = teRgba(teMix(bg, "#ffffff", 0.045), 0.70);
      face2 = teRgba(teMix(bg, "#ffffff", 0.065), 0.50);
      face3 = teRgba(teMix(bg, "#ffffff", 0.09), 0.94);
    } else {
      face = "rgba(255, 255, 255, 0.62)";
      face2 = "rgba(255, 255, 255, 0.42)";
      face3 = "rgba(255, 255, 255, 0.88)";
    }

    /* 发布球：暗色主题要亮球、亮色主题要深球（与 19 套内置主题的约定一致） */
    var pubBg = teNormHex(seeds.pubBall) || (dark ? teMix(accent, "#ffffff", 0.35) : teMix(accent, "#000000", 0.30));
    for (var gi = 0; gi < 14; gi++) {
      if (dark && teRelLum(pubBg) < 0.52) pubBg = teMix(pubBg, "#ffffff", 0.12);
      else if (!dark && teRelLum(pubBg) > 0.42) pubBg = teMix(pubBg, "#000000", 0.12);
      else break;
    }
    var pubInk = teRelLum(pubBg) > 0.42 ? "#1a1400" : "#ffffff";
    var pubGlow = teRgba(pubBg, dark ? 0.42 : 0.32);

    var paperA = teNormHex(seeds.paperA) || (dark ? teMix(bg, "#ffffff", 0.07) : teMix(bg, "#ffffff", 0.62));
    var paperB = dark ? teMix(paperA, bg, 0.42) : teMix(paperA, bg, 0.25);

    return {
      "--bg": bg,
      "--text": text,
      "--sub": sub,
      "--line": teRgba(text, 0.10),
      "--line-strong": teRgba(text, dark ? 0.19 : 0.18),
      "--hover": teRgba(text, dark ? 0.06 : 0.05),
      "--accent": accent,
      "--accent-h": accentH,
      "--accent-soft": accentSoft,
      "--on-accent": onAccent,
      "--ok": ok,
      "--warn": warn,
      "--danger": danger,
      "--face": face,
      "--face-2": face2,
      "--face-3": face3,
      "--glass-tint": (function () {
        var c = teHex2Rgb(bg) || { r: 0, g: 0, b: 0 };
        return c.r + ", " + c.g + ", " + c.b;
      })(),
      "--shadow": dark ? "0 8px 30px rgba(0, 0, 0, .58)" : "0 8px 30px rgba(23, 33, 48, .10)",
      "--shadow-sm": dark ? "0 1px 3px rgba(0, 0, 0, .36)" : "0 1px 3px rgba(23, 33, 48, .08)",
      "--pub-ball-bg": pubBg,
      "--pub-ball-ink": pubInk,
      "--pub-ball-glow": pubGlow,
      "--paper-a": paperA,
      "--paper-b": paperB,
      "--paper-glow": teRgba(accent, dark ? 0.08 : 0.05),
      "--paper-ink": text,
      "--paper-ink-sub": sub,
      "--paper-line": teRgba(text, 0.11),
      "--paper-border": teRgba(text, 0.11)
    };
  }

  /* ---------- 把变量实时写到 body（预览用；取消时 applyTheme 会清掉） ---------- */
  function tePreviewVars(vars, dark) {
    clearThemeInlineVars();
    Object.keys(vars).forEach(function (k) {
      if (!/^--[a-z0-9-]+$/.test(k)) return;
      document.body.style.setProperty(k, String(vars[k]));
      __themeInlineVars.push(k);
    });
    document.body.classList.toggle("dark", !!dark);
  }

  /* ---------- 本地缓存（浏览器模式 / 启动兜底） ---------- */
  function tePersistLocal() {
    try { localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(CUSTOM_THEMES)); } catch (e) { wsLog("app", e); }
  }

  function teLoadLocal() {
    try {
      var v = JSON.parse(localStorage.getItem(CUSTOM_THEMES_KEY) || "{}");
      if (v && typeof v === "object" && !Array.isArray(v)) CUSTOM_THEMES = v;
    } catch (e) { wsLog("app", e); }
  }

  /* 启动 / 设置加载前调用：从 /api/themes 取自定义主题并刷新色卡 */
  function loadCustomThemes() {
    teLoadLocal();
    if (!(window.WSAPI && window.WSAPI.available && window.WSAPI.themesGet)) {
      paintCustomThemeChips();
      return Promise.resolve(CUSTOM_THEMES);
    }
    return window.WSAPI.themesGet().then(function (r) {
      var got = (r && r.themes && typeof r.themes === "object") ? r.themes : {};
      CUSTOM_THEMES = got;
      tePersistLocal();
      paintCustomThemeChips();
      var cur = document.body.dataset.theme || "";
      if (cur && CUSTOM_THEMES[cur]) applyTheme(cur);   /* 若当前已是自定义主题，用最新变量重新套一遍 */
      return CUSTOM_THEMES;
    });
  }

  /* ---------- 「我的主题」色卡（设置 → 外观） ---------- */
  function paintCustomThemeChips() {
    var box = $("#themeGridCustom");
    if (!box) return;
    var ids = Object.keys(CUSTOM_THEMES).filter(function (id) {
      return CUSTOM_THEMES[id] && typeof CUSTOM_THEMES[id] === "object";
    });
    if (!ids.length) {
      box.innerHTML = '<div class="theme-custom-empty">还没有自定义主题。点「＋ 新建自定义主题」起一套吧。</div>';
      return;
    }
    var cur = document.body.dataset.theme || "";
    box.innerHTML = ids.map(function (id) {
      var t = CUSTOM_THEMES[id];
      var v = t.vars || {};
      var bg = esc(teNormHex(v["--bg"]) || "#111318");
      var ac = esc(teNormHex(v["--accent"]) || "#7aa2f7");
      var nm = esc(t.name || "自定义主题");
      return '<span class="theme-custom-item">' +
        '<button type="button" class="theme-chip' + (cur === id ? " on" : "") + '" data-theme="' + esc(id) + '" title="' + nm + '">' +
          '<i style="background:' + bg + ';border-color:' + ac + '"></i>' + nm + '</button>' +
        '<button type="button" class="theme-mini-btn" data-edit="' + esc(id) + '" title="编辑这套配色" aria-label="编辑配色">✎</button>' +
        '<button type="button" class="theme-mini-btn danger" data-del="' + esc(id) + '" title="删除这套配色" aria-label="删除配色">✕</button>' +
        '</span>';
    }).join("");
  }

  /* ---------- 编辑器：打开 / 填充 / 实时预览 ---------- */
  function teSeedsFromCurrent() {
    var cs = window.getComputedStyle(document.body);
    var out = {};
    var map = {
      bg: "--bg", text: "--text", sub: "--sub", accent: "--accent",
      ok: "--ok", warn: "--warn", danger: "--danger", pubBall: "--pub-ball-bg", paperA: "--paper-a"
    };
    Object.keys(map).forEach(function (k) {
      var hex = teParseColor(cs.getPropertyValue(map[k]));
      if (hex) out[k] = hex;
    });
    return out;
  }

  function teSeedsFromVars(vars) {
    var out = {};
    var map = {
      bg: "--bg", text: "--text", sub: "--sub", accent: "--accent",
      ok: "--ok", warn: "--warn", danger: "--danger", pubBall: "--pub-ball-bg", paperA: "--paper-a"
    };
    Object.keys(map).forEach(function (k) {
      var hex = teNormHex(vars && vars[map[k]]);
      if (hex) out[k] = hex;
    });
    return out;
  }

  function teFillInputs(seeds) {
    TE_ALL_SEEDS.forEach(function (d) {
      var v = teNormHex(seeds[d.key]) || "";
      var c = $("#" + d.id), h = $("#" + d.id + "Hex");
      if (c && v) c.value = v;
      if (h) h.value = v;
    });
  }

  function teReadSeeds() {
    var out = {};
    TE_ALL_SEEDS.forEach(function (d) {
      var h = $("#" + d.id + "Hex");
      var v = h ? teNormHex(h.value) : "";
      if (v) out[d.key] = v;
    });
    return out;
  }

  function teContrastRow(label, a, b) {
    var r = teContrast(a, b);
    var grade = r >= 7 ? "good" : (r >= 4.5 ? "ok" : "low");
    var word = r >= 7 ? "很好" : (r >= 4.5 ? "达标" : "偏低");
    return '<div class="te-check" data-g="' + grade + '"><span class="te-ck-name">' + esc(label) + '</span>' +
      '<b class="te-ck-ratio">' + r.toFixed(1) + ':1</b><em class="te-ck-word">' + word + '</em></div>';
  }

  function teDrawChecks(vars) {
    var box = $("#teChecks");
    if (!box) return;
    box.innerHTML =
      teContrastRow("正文 / 底色", vars["--text"], vars["--bg"]) +
      teContrastRow("次要文字 / 底色", vars["--sub"], vars["--bg"]) +
      teContrastRow("强调色 / 底色", vars["--accent"], vars["--bg"]) +
      teContrastRow("按钮文字 / 强调色", vars["--on-accent"], vars["--accent"]) +
      teContrastRow("纸页文字 / 纸页", vars["--paper-ink"], vars["--paper-a"]) +
      teContrastRow("状态色 / 底色", vars["--ok"], vars["--bg"]) +
      teContrastRow("发布球文字 / 球色", vars["--pub-ball-ink"], vars["--pub-ball-bg"]);
  }

  function teDrawMiniPreview(vars) {
    var box = $("#tePreview");
    if (!box) return;
    Object.keys(vars).forEach(function (k) { box.style.setProperty(k, String(vars[k])); });
  }

  function teRefreshPreview() {
    var seeds = teReadSeeds();
    var dark = !!($("#teDark") && $("#teDark").checked);
    var vars = teDeriveVars(seeds, dark);
    teEdit.seeds = seeds;
    teEdit.dark = dark;
    teEdit.vars = vars;
    tePreviewVars(vars, dark);
    teDrawChecks(vars);
    teDrawMiniPreview(vars);
  }

  function openThemeEditor(opts) {
    var m = $("#themeEditor");
    if (!m) return;
    opts = (opts && typeof opts === "object") ? opts : {};
    var seeds = null, name = "", dark = document.body.classList.contains("dark");
    teEdit.id = "";
    teEdit.base = "";
    teEdit.prevTheme = document.body.dataset.theme || "parchment";

    if (opts.id && CUSTOM_THEMES[opts.id]) {
      var ex = CUSTOM_THEMES[opts.id];
      teEdit.id = opts.id;
      teEdit.base = ex.base || "";
      name = ex.name || "";
      dark = !!ex.dark;
      seeds = (ex.seeds && Object.keys(ex.seeds).length) ? ex.seeds : teSeedsFromVars(ex.vars);
      if (!Object.keys(seeds).length) seeds = teSeedsFromCurrent();
    } else {
      seeds = teSeedsFromCurrent();
      name = "自定义 " + (Object.keys(CUSTOM_THEMES).length + 1);
    }
    if (!teEdit.base) teEdit.base = teEdit.prevTheme;
    teFillInputs(seeds);

    var nameEl = $("#teName"), darkEl = $("#teDark"), titleEl = $("#teTitle"), delBtn = $("#teDelete");
    if (nameEl) nameEl.value = name;
    if (darkEl) darkEl.checked = !!dark;
    if (titleEl) titleEl.textContent = teEdit.id ? "编辑自定义主题" : "新建自定义主题";
    if (delBtn) delBtn.hidden = !teEdit.id;

    m.hidden = false;
    teEdit.open = true;
    teRefreshPreview();
    if (nameEl) {
      setTimeout(function () {
        if (m.hidden) return;
        nameEl.focus();
        if (!teEdit.id) nameEl.select();
      }, 40);
    }
  }

  function teCloseEditor(keepPreview) {
    var m = $("#themeEditor");
    if (!m || m.hidden) return;
    m.hidden = true;
    teEdit.open = false;
    if (!keepPreview) applyTheme(teEdit.prevTheme || "parchment");
  }

  function teBuildTheme(themeId) {
    var seeds = teReadSeeds();
    var dark = !!($("#teDark") && $("#teDark").checked);
    var nameEl = $("#teName");
    var name = String((nameEl && nameEl.value) || "").trim().slice(0, 24) || "自定义主题";
    var t = {
      name: name,
      dark: dark,
      base: teEdit.base || "",
      seeds: seeds,
      vars: teDeriveVars(seeds, dark)
    };
    if (themeId) t.id = themeId;
    return t;
  }

  function teApplySaved(savedTheme, savedId) {
    CUSTOM_THEMES[savedId] = savedTheme;
    tePersistLocal();
    teCloseEditor(true);
    paintCustomThemeChips();
    applyTheme(savedId);
    if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
    flashStatus("自定义主题已保存：" + (savedTheme.name || "自定义主题"), "ok");
  }

  function teSaveClick() {
    var nameEl = $("#teName");
    var nm = String((nameEl && nameEl.value) || "").trim();
    if (!nm) {
      if (nameEl) nameEl.focus();
      flashStatus("先给这套配色起个名字", "warn");
      return;
    }
    var t = teBuildTheme(teEdit.id || "");
    if (!teEdit.id && Object.keys(CUSTOM_THEMES).length >= TE_MAX) {
      flashStatus("自定义主题最多 " + TE_MAX + " 套，先删掉几套吧", "warn");
      return;
    }
    if (window.WSAPI && window.WSAPI.available && window.WSAPI.themeSave) {
      window.WSAPI.themeSave(t).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "保存失败");
        var saved = r.theme || t;
        teApplySaved(saved, r.id || saved.id || t.id);
      }).catch(function (e) {
        flashStatus("保存失败：" + ((e && e.message) || ""), "err");
      });
      return;
    }
    /* 浏览器模式：只存 localStorage */
    var localId = teEdit.id || ("custom-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    t.id = localId;
    t.updatedAt = new Date().toISOString();
    teApplySaved(t, localId);
  }

  function teDeleteClick() {
    var id = teEdit.id;
    if (!id || !CUSTOM_THEMES[id]) return;
    var nm = CUSTOM_THEMES[id].name || "自定义主题";
    askConfirm("删除自定义主题", "「" + nm + "」会被删掉，正在用它的话会回到「暖炭陶土」。", { danger: true, okLabel: "删除" }).then(function (yes) {
      if (!yes) return;
      function done() {
        delete CUSTOM_THEMES[id];
        tePersistLocal();
        teCloseEditor(true);
        if ((document.body.dataset.theme || "") === id) applyTheme("parchment");
        paintCustomThemeChips();
        if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
        flashStatus("已删除自定义主题：" + nm, "ok");
      }
      if (window.WSAPI && window.WSAPI.available && window.WSAPI.themeDelete) {
        window.WSAPI.themeDelete(id).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
          done();
        }).catch(function (e) { flashStatus("删除失败：" + ((e && e.message) || ""), "err"); });
      } else {
        done();
      }
    });
  }

  /* ---------- 事件绑定 ---------- */
  (function bindThemeEditor() {
    function bindColor(id) {
      var c = $("#" + id), h = $("#" + id + "Hex");
      if (!c || !h) return;
      c.addEventListener("input", function () { h.value = c.value; teRefreshPreview(); });
      c.addEventListener("change", function () { h.value = c.value; teRefreshPreview(); });
      h.addEventListener("input", function () {
        var n = teNormHex(h.value);
        if (n) { c.value = n; teRefreshPreview(); }
      });
      h.addEventListener("change", function () {
        var n = teNormHex(h.value);
        if (n) { h.value = n; c.value = n; teRefreshPreview(); }
      });
    }
    TE_ALL_SEEDS.forEach(function (d) { bindColor(d.id); });

    var darkEl = $("#teDark");
    if (darkEl) darkEl.addEventListener("change", teRefreshPreview);

    var saveBtn = $("#teSave"), cancelBtn = $("#teCancel"), delBtn = $("#teDelete");
    if (saveBtn) saveBtn.addEventListener("click", teSaveClick);
    if (cancelBtn) cancelBtn.addEventListener("click", function () { teCloseEditor(false); });
    if (delBtn) delBtn.addEventListener("click", teDeleteClick);

    var m = $("#themeEditor");
    if (m) m.addEventListener("click", function (e) { if (e.target === m) teCloseEditor(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && m && !m.hidden) { e.preventDefault(); teCloseEditor(false); }
    });

    var newBtn = $("#btnThemeNew");
    if (newBtn) newBtn.addEventListener("click", function () { openThemeEditor({}); });

    var box = $("#themeGridCustom");
    if (box) {
      box.addEventListener("click", function (e) {
        var editBtn = e.target.closest ? e.target.closest("[data-edit]") : null;
        if (editBtn) { openThemeEditor({ id: editBtn.getAttribute("data-edit") }); return; }
        var delBtn2 = e.target.closest ? e.target.closest("[data-del]") : null;
        if (delBtn2) { teDeleteById(delBtn2.getAttribute("data-del")); return; }
        var chip = e.target.closest ? e.target.closest(".theme-chip") : null;
        if (!chip) return;
        var cid = chip.getAttribute("data-theme");
        if (!CUSTOM_THEMES[cid]) return;
        applyTheme(cid);
        if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
        flashStatus("配色：" + (CUSTOM_THEMES[cid].name || "自定义主题"), "ok");
      });
    }

    /* 启动：先把本地缓存里的自定义主题画出来（真实数据在 loadSettings 里异步再拉一次） */
    teLoadLocal();
    paintCustomThemeChips();
  })();

  /* 色卡上的 ✕ 直接删（与编辑器里的删除按钮走同一套确认流程） */
  function teDeleteById(id) {
    var t = CUSTOM_THEMES[id];
    if (!t) return;
    var nm = t.name || "自定义主题";
    askConfirm("删除自定义主题", "「" + nm + "」会被删掉，正在用它的话会回到「暖炭陶土」。", { danger: true, okLabel: "删除" }).then(function (yes) {
      if (!yes) return;
      function done() {
        delete CUSTOM_THEMES[id];
        tePersistLocal();
        if ((document.body.dataset.theme || "") === id) applyTheme("parchment");
        paintCustomThemeChips();
        if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
        flashStatus("已删除自定义主题：" + nm, "ok");
      }
      if (window.WSAPI && window.WSAPI.available && window.WSAPI.themeDelete) {
        window.WSAPI.themeDelete(id).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
          done();
        }).catch(function (e) { flashStatus("删除失败：" + ((e && e.message) || ""), "err"); });
      } else {
        done();
      }
    });
  }

/* ===== src/app/15-layout.js ===== */
  /* ================================================================
     滑块：界面缩放 / 翻页时长 / 行距 / 书卡大小 / 自动保存
     值存 localStorage，重启后保留
     ================================================================ */
  function bindRange(sel, labelSel, fmt, onValue, key, def) {
    var el = $(sel);
    if (!el) return;
    var v = Number(lsGet(key, def));
    if (!isFinite(v)) v = def;
    el.value = v;
    if (labelSel && $(labelSel)) $(labelSel).textContent = fmt(v);
    onValue(v);
    el.addEventListener("input", function () {
      var n = Number(this.value);
      if (labelSel && $(labelSel)) $(labelSel).textContent = fmt(n);
      onValue(n);
      lsSet(key, n);
    });
  }

  /* 界面缩放：100% 基准已按旧版 120% 的舒适字号放大（UI_ZOOM_BASE） */
  function applyUiZoomValue(v) {
    v = Math.max(80, Math.min(140, Number(v) || 100));
    var z = (v / 100) * UI_ZOOM_BASE;
    document.body.style.zoom = String(z);
    document.documentElement.style.setProperty("--ui-zoom", String(z));
    requestAnimationFrame(function () { if (typeof paginate === "function") paginate(); });
  }
  bindRange("#setUiZoom", "#setUiZoomVal", function (v) { return v + "%"; },
    applyUiZoomValue, "ws.uiZoom", 100);

  /* 翻页动画时长 */
  bindRange("#setPageAnim", "#setPageAnimVal", function (v) { return v + "ms"; },
    function (v) { document.documentElement.style.setProperty("--t-page", v + "ms"); },
    "ws.pageAnim", 480);

  /* 阅读行距（翻页模式下重新分栏） */
  bindRange("#readLineHeight", "#readLineHeightVal", function (v) { return String(v); },
    function (v) {
      document.documentElement.style.setProperty("--read-line-height", String(v));
      requestAnimationFrame(function () {
        if (typeof paginate === "function") paginate();
      });
    }, "ws.lineHeight", 1.9);

  /* 书库 / 项目库卡片尺寸（各自独立） */
  [["#libCardSize", "#thumbgrid", "ws.libCardSize", 150],
   ["#serialCardSize", "#serialGrid", "ws.serialCardSize", 200]].forEach(function (cfg) {
    var el = $(cfg[0]);
    var host = $(cfg[1]);
    if (!el || !host) return;
    var v = Number(lsGet(cfg[2], cfg[3])) || cfg[3];
    el.value = v;
    host.style.setProperty("--card-min", v + "px");
    el.addEventListener("input", function () {
      host.style.setProperty("--card-min", this.value + "px");
      lsSet(cfg[2], this.value);
    });
  });

  /* 自动保存间隔 */
  bindRange("#setAutoSave", "#setAutoSaveVal", function (v) { return v + "s"; },
    function (v) { AUTOSAVE_MS = Math.max(1, v) * 1000; }, "ws.autosaveSec", 1.5);

  function applyReadFont(key, silent) {
    /* 四档预设（default/serif/sans/kai），或 "font:<系统字体名>"（设置里的系统字体） */
    if (typeof key === "string" && key.indexOf("font:") === 0 && key.length > 5) {
      var nm = key.slice(5).replace(/"/g, "");
      readFont = "font:" + nm;
      document.documentElement.style.setProperty("--read-font",
        '"' + nm + '", "Source Han Serif SC", "Noto Serif SC", "SimSun", serif');
      if ($("#readFontSelect")) $("#readFontSelect").value = "default";
    } else {
      readFont = READ_FONTS[key] ? key : "default";
      document.documentElement.style.setProperty("--read-font", READ_FONTS[readFont]);
      if ($("#readFontSelect")) $("#readFontSelect").value = readFont;
    }
    if ($("#setReadFontBtn")) {
      $("#setReadFontBtn").textContent = (readFont.indexOf("font:") === 0) ? readFont.slice(5) : "默认（四档预设）";
    }
    requestAnimationFrame(function () { paginate(); });
    if (!silent) scheduleSaveSettings();
  }
  if ($("#readFontSelect")) {
    $("#readFontSelect").addEventListener("change", function () {
      applyReadFont(this.value, false);
    });
  }

  /* ---------- 写作字体（系统字体）与字体选择器 ---------- */
  function applyWriteFont(name, silent) {
    writeFont = String(name || "").trim();
    if (writeFont) {
      document.documentElement.style.setProperty("--write-font",
        '"' + writeFont.replace(/"/g, "") + '", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif');
    } else {
      document.documentElement.style.removeProperty("--write-font");
    }
    if ($("#setWriteFontBtn")) $("#setWriteFontBtn").textContent = writeFont || "跟随界面字体";
    if (!silent) scheduleSaveSettings();
  }

  var fontSystemList = null;       /* 系统字体（本次会话缓存；null = 还没扫描过） */
  var fontPickerTarget = "write";  /* 正在选「写作」还是「阅读」字体 */

  function fontFavToggle(name) {
    var i = fontFavorites.indexOf(name);
    if (i >= 0) fontFavorites.splice(i, 1);
    else fontFavorites.push(name);
    try { localStorage.setItem("ws.fontFavorites", JSON.stringify(fontFavorites)); } catch (e) { /* 忽略 */ }
    if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
  }

  function fontSortedList() {
    var all = (fontSystemList || []).slice();
    var rest = all.filter(function (n) { return fontFavorites.indexOf(n) < 0; });
    return fontFavorites.concat(rest);
  }

  function renderFontPickerList() {
    var box = $("#fontPickerList");
    if (!box) return;
    if (fontSystemList === null) {
      box.innerHTML = '<div class="trash-empty">正在扫描本机字体…</div>';
      return;
    }
    var q = (($("#fontPickerSearch") || {}).value || "").trim().toLowerCase();
    var list = fontSortedList().filter(function (n) { return !q || n.toLowerCase().indexOf(q) >= 0; });
    if (!list.length) {
      box.innerHTML = '<div class="trash-empty">没有找到匹配的字体</div>';
      return;
    }
    box.innerHTML = list.map(function (nm) {
      var fav = fontFavorites.indexOf(nm) >= 0;
      return '<div class="trash-item" data-font-pick="' + esc(nm) + '">' +
        '<div class="trash-meta" style="cursor:pointer">' +
        '<b style="font-family:\'' + esc(nm) + '\', sans-serif">' + esc(nm) + '</b>' +
        (fav ? "<span>已收藏</span>" : "") +
        '</div>' +
        '<div class="trash-ops">' +
        '<button class="btn ghost" data-font-fav="' + esc(nm) + '" title="收藏 / 取消收藏">' + (fav ? "★" : "☆") + '</button>' +
        '</div></div>';
    }).join("");
  }

  function loadFontsIntoPicker(force) {
    if (!window.WSAPI || !window.WSAPI.available || !window.WSAPI.listFonts) {
      fontSystemList = [];
      renderFontPickerList();
      return;
    }
    window.WSAPI.listFonts(!!force).then(function (r) {
      fontSystemList = (r && Array.isArray(r.fonts)) ? r.fonts : [];
      renderFontPickerList();
    }).catch(function () {
      fontSystemList = [];
      renderFontPickerList();
    });
  }

  function openFontPicker(target) {
    fontPickerTarget = target === "read" ? "read" : "write";
    var m = $("#fontPickerModal");
    if (!m) return;
    if ($("#fontPickerTitle")) {
      $("#fontPickerTitle").textContent = fontPickerTarget === "read" ? "选择阅读字体" : "选择写作字体";
    }
    if ($("#fontPickerSearch")) $("#fontPickerSearch").value = "";
    m.hidden = false;
    renderFontPickerList();
    if (fontSystemList === null) loadFontsIntoPicker(false);
  }

  function closeFontPicker() {
    var m = $("#fontPickerModal");
    if (m) m.hidden = true;
  }

  if ($("#setWriteFontBtn")) $("#setWriteFontBtn").addEventListener("click", function () { openFontPicker("write"); });
  if ($("#setReadFontBtn")) $("#setReadFontBtn").addEventListener("click", function () { openFontPicker("read"); });
  if ($("#fontPickerClose")) $("#fontPickerClose").addEventListener("click", closeFontPicker);
  if ($("#fontPickerModal")) {
    $("#fontPickerModal").addEventListener("click", function (e) { if (e.target === this) closeFontPicker(); });
  }
  if ($("#fontPickerSearch")) $("#fontPickerSearch").addEventListener("input", renderFontPickerList);
  if ($("#fontPickerScan")) {
    $("#fontPickerScan").addEventListener("click", function () { loadFontsIntoPicker(true); });
  }
  if ($("#fontPickerDefault")) {
    $("#fontPickerDefault").addEventListener("click", function () {
      if (fontPickerTarget === "read") applyReadFont("default", false);
      else applyWriteFont("", false);
      closeFontPicker();
    });
  }
  if ($("#fontPickerList")) {
    $("#fontPickerList").addEventListener("click", function (e) {
      var favBtn = e.target.closest("[data-font-fav]");
      if (favBtn) {
        fontFavToggle(favBtn.dataset.fontFav);
        renderFontPickerList();
        return;
      }
      var item = e.target.closest("[data-font-pick]");
      if (!item) return;
      var nm = item.dataset.fontPick;
      if (fontPickerTarget === "read") applyReadFont("font:" + nm, false);
      else applyWriteFont(nm, false);
      closeFontPicker();
    });
  }

  function applyNotebookLines(on, silent) {
    notebookLines = on !== false;
    document.body.classList.toggle("notebook-lines", notebookLines);
    if ($("#setNotebookLines")) $("#setNotebookLines").checked = notebookLines;
    if ($("#readNotebookLines")) $("#readNotebookLines").checked = notebookLines;
    if ($("#btnNotebookLines")) $("#btnNotebookLines").classList.toggle("on", notebookLines);
    if (!silent && typeof scheduleSaveSettings === "function") scheduleSaveSettings();
  }
  if ($("#setNotebookLines")) {
    $("#setNotebookLines").addEventListener("change", function () { applyNotebookLines(this.checked, false); });
  }
  if ($("#readNotebookLines")) {
    $("#readNotebookLines").addEventListener("change", function () { applyNotebookLines(this.checked, false); });
  }
  if ($("#btnNotebookLines")) {
    $("#btnNotebookLines").addEventListener("click", function () { applyNotebookLines(!notebookLines, false); });
  }

  /* 侧栏宽度（收起态仍用 --rail-c） */
  bindRange("#setRailWidth", "#setRailWidthVal", function (v) { return v + "px"; },
    function (v) { document.documentElement.style.setProperty("--rail-w", v + "px"); },
    "ws.railWidth", 184);

  /* 今日目标字数 */
  if ($("#setGoal")) {
    $("#setGoal").addEventListener("change", function () {
      var v = Math.max(100, Math.min(200000, Math.round(Number(this.value) || 12000)));
      this.value = v;
      dailyGoal = v;
      if (lastStats) paintStats(lastStats);
      else if ($("#todayGoalLabel")) $("#todayGoalLabel").textContent = "/ " + v.toLocaleString("zh-CN") + " 字";
      scheduleSaveSettings();
    });
  }
  window.addEventListener("beforeunload", saveDailyDrafts);

  /* ================================================================
     无边框窗口：四边拖拽缩放
     窗口是 frameless 的，没有系统边框可拉，这里在页面四边做热区。
     位移用屏幕坐标算（不受窗口自身移动影响），每帧只发一次原子调用，
     拖动期间给 body 加 .win-resizing 关掉过渡动画，避免卡片忽大忽小。
     ================================================================ */
  (function bindWindowResize() {
    function api() {
      return (window.pywebview && window.pywebview.api) || null;
    }
    function ready() {
      var a = api();
      return !!(a && a.window_set_rect && a.window_rect);
    }

    var EDGE = 6;
    var MIN_W = 1180;
    var MIN_H = 700;
    var dragging = "";
    var start = null;
    var winRect = null;
    var pending = null;
    var raf = 0;

    function refreshRect() {
      var a = api();
      if (!a || !a.window_rect) return;
      a.window_rect().then(function (r) {
        if (r && r.ok) winRect = r;
      }).catch(wsCatch("app"));
    }
    refreshRect();
    window.addEventListener("pywebviewready", refreshRect);

    function edgeAt(x, y) {
      var w = window.innerWidth;
      var h = window.innerHeight;
      var dir = "";
      if (y <= EDGE) dir += "n";
      else if (y >= h - EDGE) dir += "s";
      if (x <= EDGE) dir += "w";
      else if (x >= w - EDGE) dir += "e";
      return dir;
    }

    function cursorFor(dir) {
      if (dir === "n" || dir === "s") return "ns-resize";
      if (dir === "e" || dir === "w") return "ew-resize";
      if (dir === "nw" || dir === "se") return "nwse-resize";
      if (dir === "ne" || dir === "sw") return "nesw-resize";
      return "";
    }

    function flush() {
      raf = 0;
      if (!pending) return;
      var p = pending;
      pending = null;
      var a = api();
      if (!a) return;
      a.window_set_rect(p.x, p.y, p.width, p.height).catch(wsCatch("app"));
      winRect = p;
    }

    document.addEventListener("mousemove", function (e) {
      if (!ready()) return;
      if (!dragging) {
        document.body.style.cursor = cursorFor(edgeAt(e.clientX, e.clientY));
        return;
      }
      if (!start) return;

      var dx = e.screenX - start.sx;
      var dy = e.screenY - start.sy;
      var r = start.rect;
      var x = r.x, y = r.y, w = r.width, h = r.height;

      if (dragging === "move") {
        /* 拖顶栏移动窗口：尺寸不变，只挪位置（和缩放同一套 window_rect/window_set_rect） */
        x = r.x + dx;
        y = r.y + dy;
      } else {
        if (dragging.indexOf("e") >= 0) w = r.width + dx;
        if (dragging.indexOf("s") >= 0) h = r.height + dy;
        if (dragging.indexOf("w") >= 0) { w = r.width - dx; x = r.x + dx; }
        if (dragging.indexOf("n") >= 0) { h = r.height - dy; y = r.y + dy; }

        if (w < MIN_W) {
          if (dragging.indexOf("w") >= 0) x = r.x + (r.width - MIN_W);
          w = MIN_W;
        }
        if (h < MIN_H) {
          if (dragging.indexOf("n") >= 0) y = r.y + (r.height - MIN_H);
          h = MIN_H;
        }
      }

      pending = {
        x: Math.round(x), y: Math.round(y),
        width: Math.round(w), height: Math.round(h)
      };
      if (!raf) raf = requestAnimationFrame(flush);
    });

    /* 窗口四边 6px = 缩放；顶栏空白 = 拖窗口移动。
       两者都走 window_rect + window_set_rect（自己这套窗口逻辑，不用 pywebview 的 move）。 */
    var HEADER_ZONE = ".rail, .railhead, .tabs, .libhead, .readerbar, .writerbar, .lore-head, .lore-subbar, .set-top";
    var DRAG_SKIP = "button, a, input, select, textarea, label, [contenteditable], [data-win]";

    document.addEventListener("mousedown", function (e) {
      if (!ready() || e.button !== 0) return;
      /* 右侧「进度」抽屉把手贴着窗口右缘，点它要能开合抽屉，不能被缩放热区截走 */
      if (e.target && e.target.closest && e.target.closest(".gauge-handle")) return;
      var mode = edgeAt(e.clientX, e.clientY);
      if (!mode) {
        /* 不在边缘：只有顶栏空白（不是按钮/输入框）才是拖窗口的把手 */
        if (!e.target || !e.target.closest) return;
        if (e.target.closest(DRAG_SKIP)) return;
        if (!e.target.closest(HEADER_ZONE)) return;
        mode = "move";
      }
      e.preventDefault();
      e.stopPropagation();     /* 拖动/缩放归这里管，别的 mousedown 不用再来一遍 */
      var sx = e.screenX, sy = e.screenY;
      /* 每次都拿新的窗口矩形：拖过窗口 / 最大化后缓存会过期，旧坐标会让窗口一下跳回去 */
      var a = api();
      a.window_rect().then(function (r) {
        if (!r || !r.ok) return;
        winRect = r;
        dragging = mode;
        start = {
          sx: sx,
          sy: sy,
          rect: { x: r.x, y: r.y, width: r.width, height: r.height }
        };
        document.body.classList.add(mode === "move" ? "win-moving" : "win-resizing");
        document.body.style.cursor = mode === "move" ? "move" : cursorFor(mode);
      }).catch(wsCatch("app"));
    }, true);

    document.addEventListener("mouseup", function () {
      if (!dragging) return;
      dragging = "";
      start = null;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      flush();
      document.body.classList.remove("win-resizing");
      document.body.classList.remove("win-moving");
      document.body.style.cursor = "";
      setTimeout(refreshRect, 120);
    }, true);

    document.addEventListener("mouseleave", function () {
      if (!dragging) document.body.style.cursor = "";
    });
  })();

  /* ---------- 启动遮罩：初始化完成信号后 350ms 淡出 ---------- */
  (function bootVeil() {
    var veil = document.getElementById("bootVeil");
    if (!veil) return;
    var started = Date.now();
    function leave() {
      if (veil.dataset.phase === "out") return;
      veil.dataset.phase = "out";
      if (window.ANIM && ANIM.reduced && ANIM.reduced()) { veil.hidden = true; return; }
      setTimeout(function () { veil.hidden = true; }, 380);
    }
    function reveal() {
      setTimeout(leave, Math.max(0, 220 - (Date.now() - started)));
    }
    if (document.readyState === "complete") reveal();
    else window.addEventListener("load", reveal, { once: true });
    setTimeout(leave, 2500);   /* 兜底：最多挡 2.5 秒 */
  })();

  /* ---------- 拖放导入：把 .txt / .md 拖进窗口 → 日常模式新标签打开 ---------- */
  (function initDropImport() {
    var hint = $("#dropHint");
    var depth = 0;
    function hasFiles(e) {
      if (!e.dataTransfer) return false;
      var types = e.dataTransfer.types || [];
      for (var i = 0; i < types.length; i++) if (types[i] === "Files") return true;
      if (e.dataTransfer.files && e.dataTransfer.files.length) return true;
      var items = e.dataTransfer.items || [];
      for (var j = 0; j < items.length; j++) if (items[j] && items[j].kind === "file") return true;
      return false;
    }
    function show(on) {
      if (!hint) return;
      hint.classList.toggle("show", !!on);
    }
    window.addEventListener("dragenter", function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth += 1;
      show(true);
    });
    window.addEventListener("dragover", function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    });
    window.addEventListener("dragleave", function (e) {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) show(false);
    });
    window.addEventListener("drop", function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      show(false);
      var files = e.dataTransfer && e.dataTransfer.files
        ? Array.prototype.slice.call(e.dataTransfer.files) : [];
      var accepted = 0;
      files.slice(0, 8).forEach(function (file) {
        var lname = String(file.name || "").toLowerCase();
        var okExt = (lname.length > 4 && lname.slice(-4) === ".txt")
          || (lname.length > 3 && lname.slice(-3) === ".md")
          || (lname.length > 9 && lname.slice(-9) === ".markdown");
        if (!okExt) return;
        accepted += 1;
        var reader = new FileReader();
        reader.onload = function () {
          var text = String(reader.result || "");
          if (typeof setMode === "function" && document.body.dataset.mode !== "daily") setMode("daily");
          if (typeof addTab === "function") addTab(file.name || "导入的文件.txt", text);
          flashStatus("已导入 " + (file.name || "文件") + " 为新标签", "ok");
        };
        reader.readAsText(file, "utf-8");
      });
      if (!accepted) flashStatus("只支持拖入 .txt / .md 文稿", "warn");
    });
  })();


  /* ================================================================
     右侧统一辅助区（S2 · A 布局）：资料 / 进度 / 历史 / 灵感 四页签
     旧浮层（速查抽屉 / 历史抽屉 / 灵感弹层 / 连载仪表）收进同一列，
     宽度可拖（240–380），页签与宽度记在 localStorage。
     ================================================================ */
  var ASSIST_TABS = ["ref", "prog", "hist", "idea"];
  var ASSIST_W_KEY = "ws.assistWidth";
  var assistCur = "";

  function assistPane() { return $("#assistPane"); }
  function assistClamp(w) { return Math.max(240, Math.min(380, w)); }
  function assistApplyWidth(w) {
    var pane = assistPane();
    var px = assistClamp(Math.round(Number(w) || 252));
    if (pane) pane.style.flexBasis = px + "px";
    return px;
  }
  function assistSyncButtons() {
    var open = !!assistCur;
    var map = [["#btnQuickRef", "ref"], ["#btnIdeas", "idea"], ["#btnHistory", "hist"]];
    map.forEach(function (pair) {
      var b = $(pair[0]);
      if (b) b.classList.toggle("on", open && assistCur === pair[1]);
    });
    if ($("#btnSerialGauge")) {
      $("#btnSerialGauge").classList.toggle("on", open);
      $("#btnSerialGauge").title = (open ? "收起右侧栏" : "展开进度") + " (Ctrl+])";
    }
    $$("#assistPane .assist-tab").forEach(function (t) {
      var on = open && t.dataset.atab === assistCur;
      t.classList.toggle("on", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
  }
  function assistOpen(tab) {
    tab = ASSIST_TABS.indexOf(tab) >= 0 ? tab : "ref";
    var pane = assistPane();
    if (!pane) return;
    pane.classList.remove("assist-off");   /* 去掉收起态 → width / opacity 过渡展开（和目录同款） */
    assistCur = tab;
    $$("#assistPane .assist-pane").forEach(function (p) { p.classList.toggle("on", p.dataset.atab === tab); });
    assistSyncButtons();
    try { localStorage.setItem("ws.assistTab", tab); } catch (e) { /* 忽略 */ }
    var hooks = window.__assistOpenHook || {};
    if (typeof hooks[tab] === "function") {
      try { hooks[tab](); } catch (e2) { wsLog("app", e2); }
    }
  }
  function assistClose() {
    var pane = assistPane();
    assistCur = "";
    assistSyncButtons();
    if (pane) pane.classList.add("assist-off");   /* 加收起态 → 过渡收成宽 0，内容留在里面不重建 */
  }
  function assistIsOpen() { var pane = assistPane(); return !!(pane && !pane.classList.contains("assist-off") && assistCur); }
  function assistToggle(tab) {
    if (assistIsOpen() && assistCur === tab) assistClose(); else assistOpen(tab);
  }
  function assistToggleHandle() {
    if (assistIsOpen()) assistClose(); else assistOpen("prog");
  }
  (function bindAssist() {
    try { assistApplyWidth(Number(localStorage.getItem(ASSIST_W_KEY)) || 288); } catch (e) { assistApplyWidth(288); }
    $$("#assistPane .assist-tab").forEach(function (t) {
      t.addEventListener("click", function () { assistToggle(t.dataset.atab); });
    });
    if ($("#assistClose")) $("#assistClose").addEventListener("click", assistClose);
    var grip = $("#assistGrip");
    if (grip) {
      grip.addEventListener("mousedown", function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        var startX = e.clientX;
        var startW = parseFloat(assistPane().style.flexBasis) || 288;
        var z = parseFloat(document.body.style.zoom) || 1;
        function onMove(ev) {
          assistPane().style.flexBasis = assistClamp(Math.round(startW + (startX - ev.clientX) / z)) + "px";
        }
        function onUp() {
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          try { localStorage.setItem(ASSIST_W_KEY, String(Math.round(assistPane().offsetWidth))); } catch (e2) { /* 忽略 */ }
        }
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      });
      grip.addEventListener("dblclick", function () {
        assistApplyWidth(288);
        try { localStorage.setItem(ASSIST_W_KEY, "288"); } catch (e2) { /* 忽略 */ }
      });
    }
  })();


  /* ================================================================
     日常左区：近期文件（S2 · A 布局「日常取消章卷目录，左区可设为近期文件」）
     最近保存 / 打开过的稿子路径记在 localStorage（只存路径，不存正文），
     点条目就切到那个标签或重新读盘打开；默认显示，可点「近期」收起。
     ================================================================ */
  var RECENT_KEY = "ws.recentFiles";
  var RECENT_MAX = 14;
  var recentShown = true;

  function recentLoad() {
    try {
      var raw = localStorage.getItem(RECENT_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter(function (x) { return x && x.path; }) : [];
    } catch (e) { return []; }
  }
  function recentSave(list) {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch (e) { /* 忽略 */ }
  }
  function recentBase(path) { return String(path || "").split(/[\\/]/).pop() || "未命名.txt"; }
  function noteRecentFile(path, name) {
    if (!path) return;
    var list = recentLoad().filter(function (x) { return x.path !== path; });
    list.unshift({ path: path, name: name || recentBase(path), time: Date.now() });
    recentSave(list);
    renderDailyRecent();
  }
  function renderDailyRecent() {
    var box = $("#recentList");
    if (!box) return;
    var list = recentLoad();
    if (!list.length) {
      box.innerHTML = '<div class="recent-empty">保存过或打开过的稿子会出现在这里</div>';
      return;
    }
    box.innerHTML = list.map(function (it, i) {
      return '<button class="recent-item" data-recent-i="' + i + '" title="' + esc(it.path) + '">' +
        "<b>" + esc(it.name || recentBase(it.path)) + "</b>" +
        "<span>" + esc(it.path) + "</span></button>";
    }).join("");
  }
  function openRecentPath(path) {
    if (!path) return;
    var hit = null;
    $$("#view-daily .tab:not(.plus)").forEach(function (t) { if (t.__path === path) hit = t; });
    if (hit) {
      if (document.body.dataset.mode !== "daily") setMode("daily");
      selectTab(hit);
      flashStatus("已切回「" + recentBase(path) + "」", "ok");
      return;
    }
    if (!window.WSAPI || !window.WSAPI.available) { flashStatus("没连上本地服务，读不到这个文件", "warn"); return; }
    window.WSAPI.doc(path).then(function (d) {
      if (!d || !d.ok) throw new Error((d && d.error) || "读不到文件");
      if (document.body.dataset.mode !== "daily") setMode("daily");
      var label = (typeof shortName === "function") ? shortName(d.path) : recentBase(d.path);
      addTab(label, d.text, d.path);
      noteRecentFile(d.path, label);
      flashStatus("已打开 " + recentBase(d.path), "ok");
    }).catch(function (e) {
      flashStatus("打开失败：" + ((e && e.message) || "文件可能已经不在原处"), "err");
    });
  }
  (function bindDailyRecent() {
    var pane = $("#dailyRecent"), btn = $("#btnDailyRecent");
    if (!pane) return;
    try { recentShown = localStorage.getItem("ws.dailyRecentShow") !== "0"; } catch (e) { /* 忽略 */ }
    var recentTimer = 0;
    function apply(animate) {
      if (btn) {
        btn.classList.toggle("on", recentShown);
        btn.setAttribute("aria-pressed", recentShown ? "true" : "false");
      }
      clearTimeout(recentTimer);
      var noAnim = !animate || (window.ANIM && ANIM.reduced && ANIM.reduced());
      if (recentShown) {
        if (pane.hidden && !noAnim) {
          pane.classList.add("recent-off");
          pane.hidden = false;
          void pane.offsetWidth;
          requestAnimationFrame(function () { pane.classList.remove("recent-off"); });
        } else {
          pane.hidden = false;
          pane.classList.remove("recent-off");
        }
        return;
      }
      if (noAnim) {
        pane.hidden = true;
        pane.classList.remove("recent-off");
        return;
      }
      pane.classList.add("recent-off");
      recentTimer = setTimeout(function () {
        if (!recentShown) pane.hidden = true;
      }, 240);
    }
    function remember() {
      try { localStorage.setItem("ws.dailyRecentShow", recentShown ? "1" : "0"); } catch (e) { /* 忽略 */ }
    }
    apply(false);
    renderDailyRecent();
    if (btn) btn.addEventListener("click", function () {
      recentShown = !recentShown;
      remember();
      apply(true);
    });
    if ($("#dailyRecentClose")) $("#dailyRecentClose").addEventListener("click", function () {
      recentShown = false;
      remember();
      apply(true);
    });
    if ($("#recentClear")) $("#recentClear").addEventListener("click", function () {
      recentSave([]);
      renderDailyRecent();
      flashStatus("近期文件记录已清空", "ok");
    });
    if ($("#recentList")) $("#recentList").addEventListener("click", function (e) {
      var it = e.target.closest("[data-recent-i]");
      if (!it) return;
      var cur = recentLoad()[Number(it.dataset.recentI)];
      if (cur) openRecentPath(cur.path);
    });
  })();

  /* 连载目录右侧拖动调宽（190–380px，记在 localStorage） */
  (function bindSerialSideGrip() {
    var grip = $("#serialSideGrip");
    var side = document.querySelector("#view-serial .side");
    var cols = document.querySelector("#view-serial .cols");
    if (!grip || !side || !cols) return;
    var KEY = "ws.serialSideWidth";
    function clamp(w) { return Math.max(190, Math.min(380, Math.round(w))); }
    function apply(w) {
      if (!cols.classList.contains("collapsed")) side.style.flexBasis = clamp(w) + "px";
    }
    try {
      var saved = parseInt(localStorage.getItem(KEY) || "", 10);
      if (saved >= 190 && saved <= 380) side.style.flexBasis = saved + "px";
    } catch (_e) { /* 忽略 */ }
    grip.addEventListener("mousedown", function (e) {
      if (e.button !== 0 || cols.classList.contains("collapsed")) return;
      e.preventDefault();
      var sx = e.clientX, sw = side.getBoundingClientRect().width;
      side.style.transition = "none";
      document.body.style.cursor = "col-resize";
      function onMove(ev) {
        var nw = clamp(sw + (ev.clientX - sx));
        apply(nw);
      }
      function onUp(ev) {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        side.style.transition = "";
        document.body.style.cursor = "";
        var nw = clamp(sw + (ev.clientX - sx));
        try { localStorage.setItem(KEY, String(nw)); } catch (_e2) { /* 忽略 */ }
      }
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });
  })();

  /* 响应式：窗口 < 1200 或进入连载写作时，自动把侧栏收成 56px 图标轨道；离开且宽回来时，只展开自动收起的 */
  (function bindResponsiveShell() {
    var sh = $("#shell");
    if (!sh) return;
    function sync() {
      var w = window.innerWidth || 0;
      document.body.dataset.bp = w >= 1440 ? "xl" : (w >= 1200 ? "lg" : (w >= 960 ? "md" : (w >= 720 ? "sm" : "xs")));
      if (sh.classList.contains("compact")) {
        sh.classList.remove("compact");
        delete sh.dataset.autoCompact;
        document.body.classList.remove("rail-compact");
      }
    }
    window.addEventListener("resize", sync);
    sync();
  })();

})();
