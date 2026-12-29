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
