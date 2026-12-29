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

