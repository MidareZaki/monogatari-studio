  /* ================================================================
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
        })
      ].concat(textStyleExt(), dividerDecoExt()),
      parent: host
    });
  }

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
        setSaveState("日常区已清空");
        var restoredBlank = restoreDailyDrafts(false);
        flashStatus(restoredBlank ? ("已恢复 " + restoredBlank + " 份未保存草稿") : "日常区已经清空，长篇稿子都在连载项目里", "ok");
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

  /* ================================================================
     文字样式：底部工具条按钮 + 「首行缩进」开关（只属于连载写作）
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

  /* ---------- Word 风格横向色块调色盘（无文字，色块横排） ---------- */
  function swatchHTML(list, attr) {
    list = list || STYLE_COLORS;
    attr = attr || "data-c";
    return '<button class="cp-sw cp-auto" ' + attr + '="" title="默认" aria-label="默认"></button>' +
      list.map(function (c) {
        return '<button class="cp-sw" ' + attr + '="' + c[1] + '" style="background:' + c[1] +
          '" title="' + c[0] + '" aria-label="' + c[0] + '"></button>';
      }).join("");
  }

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

  var colorPalEl = null;
  function closeColorPal() { if (colorPalEl) colorPalEl.hidden = true; }
  function openColorPal(anchor, x, y) {
    if (!colorPalEl) {
      colorPalEl = document.createElement("div");
      colorPalEl.className = "colorpal";
      colorPalEl.id = "colorPal";
      colorPalEl.hidden = true;
      colorPalEl.innerHTML = swatchHTML();
      document.body.appendChild(colorPalEl);
      colorPalEl.addEventListener("click", function (e) {
        var b = e.target.closest(".cp-sw");
        if (!b) return;
        e.stopPropagation();
        closeColorPal();
        var col = b.getAttribute("data-c") || "";
        applyStyleKind("c", col, col ? "文字颜色已改变" : "已恢复默认颜色");
      });
    }
    colorPalEl.hidden = false;
    popPlace(colorPalEl, x || 0, y || 0, anchor || null);
  }
  function styleColorMenu(anchor, x, y) { openColorPal(anchor, x, y); }

  var hlPalEl = null;
  function closeHlPal() { if (hlPalEl) hlPalEl.hidden = true; }
  function openHlPal(anchor, x, y) {
    if (!hlPalEl) {
      hlPalEl = document.createElement("div");
      hlPalEl.className = "colorpal";
      hlPalEl.id = "hlPal";
      hlPalEl.hidden = true;
      hlPalEl.innerHTML = swatchHTML(STYLE_HIGHLIGHTS, "data-h");
      document.body.appendChild(hlPalEl);
      hlPalEl.addEventListener("click", function (e) {
        var b = e.target.closest(".cp-sw");
        if (!b) return;
        e.stopPropagation();
        closeHlPal();
        var col = b.getAttribute("data-h") || "";
        applyStyleKind("h", col, col ? "文字高亮已改变" : "已取消高亮");
      });
    }
    hlPalEl.hidden = false;
    popPlace(hlPalEl, x || 0, y || 0, anchor || null);
  }

  /* ---------- Word 风格右键菜单：顶部格式化条 + 标准菜单项 ---------- */
  var wordMenuEl = null;
  function closeWordMenu() { if (wordMenuEl) wordMenuEl.hidden = true; }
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
        closeWordMenu();
        applyStyleKind("h", hcol, hcol ? "文字高亮已改变" : "已取消高亮");
        return;
      }
      if (b.hasAttribute("data-c")) {
        var col = b.getAttribute("data-c") || "";
        closeWordMenu();
        applyStyleKind("c", col, col ? "文字颜色已改变" : "已恢复默认颜色");
        return;
      }
      var wm = b.getAttribute("data-wm");
      closeWordMenu();
      if (wm === "b") applyStyleKind("b", 1, "已加粗选中文字");
      else if (wm === "i") applyStyleKind("i", 1, "已设为斜体");
      else if (wm === "u") applyStyleKind("u", 1, "已加下划线");
      else if (wm === "cut") editAction("cut");
      else if (wm === "copy") editAction("copy");
      else if (wm === "paste") editAction("paste");
      else if (wm === "selectall") editAction("selectall");
      else if (wm === "clear") clearStyleSelection();
    });
    document.addEventListener("click", function (e) {
      if (!el.hidden && !(e.target.closest && e.target.closest("#wordMenu"))) closeWordMenu();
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
  function closeInsertMenu() { if (insMenuEl) insMenuEl.hidden = true; }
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
      closeInsertMenu();
      if (fn) fn();
    });
    document.addEventListener("click", function (e) {
      if (!el.hidden && !(e.target.closest && e.target.closest("#insMenu"))) closeInsertMenu();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeInsertMenu();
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

  document.addEventListener("click", function (e) {
    if (colorPalEl && !colorPalEl.hidden && !(e.target.closest && e.target.closest("#colorPal"))) closeColorPal();
    if (hlPalEl && !hlPalEl.hidden && !(e.target.closest && e.target.closest("#hlPal"))) closeHlPal();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    closeColorPal();
    closeHlPal();
    closeWordMenu();
  });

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
    function item(sel, label, hint) {
      var el = $(sel);
      if (!el) return null;
      return { label: label, hint: hint || "", act: function () { el.click(); } };
    }
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (window.menuIsOpen && window.menuIsOpen()) { window.closeMenu(); return; }
      var serial = document.body.classList.contains("writing-serial");
      var items = [];
      if (serial) {
        items.push(item("#btnStyleFont", "更换选中文字的字体"));
        items.push(item("#btnStyleIndent",
          ($("#btnStyleIndent") && $("#btnStyleIndent").classList.contains("on"))
            ? "取消首行缩进两格" : "首行缩进两格"));
        items.push(item("#btnStyleClear", "清除选中文字的样式"));
        items.push({ sep: true });
      }
      items.push(item("#btnTypoCheck", "错别字与标点检查"));
      items.push(item("#btnFormatDoc", "一键排版", "Ctrl+Shift+L"));
      if (serial) items.push(item("#btnInsertQuote", "插入「」", "Ctrl+Shift+["));
      items.push({ sep: true });
      items.push(item("#btnQuickRef", "资料速查"));
      items.push(item("#btnIdeas", "灵感卡片"));
      items.push({ sep: true });
      items.push(item("#btnFontCycle", "切换正文字号"));
      if (!serial) {
        items.push(item("#btnHistory", "历史版本"));
        items.push(item("#btnFocus", "专注模式", "F9"));
      }
      items = items.filter(Boolean);
      if (!items.length) return;
      window.openMenu(items, { anchor: btn, placement: "up" });
    });
  })();
