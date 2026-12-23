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
          { key: "Shift-F3", run: function () { stepFind(-1); return true; } }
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
        })
      ],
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

    /* 没有标题栏：可拖窗口的把手 = 侧栏顶部品牌区 + 各视图顶栏的空白处
       （顶栏里的按钮 / 输入框 / 滑块 / 标签页都不算把手，照常点） */
    var DRAG_SKIP = "button, a, input, select, textarea, label, [contenteditable], [data-win]";
    var DRAG_ZONE = ".railhead, .tabs, .libhead, .readerbar, .writerbar, .lore-head, .lore-subbar, .set-top";

    var drag = null;
    var pending = null;
    var raf = 0;

    document.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      if (!e.target.closest || e.target.closest(DRAG_SKIP)) return;
      if (!e.target.closest(DRAG_ZONE)) return;
      api().pos().then(function (p) {
        drag = { px: e.screenX, py: e.screenY, wx: p.x, wy: p.y };
        document.body.classList.add("dragging");
      });
      e.preventDefault();
    });

    window.addEventListener("mousemove", function (e) {
      if (!drag) return;
      pending = { x: drag.wx + (e.screenX - drag.px), y: drag.wy + (e.screenY - drag.py) };
      if (!raf) {
        raf = requestAnimationFrame(function () {
          raf = 0;
          if (pending) api().move(pending.x, pending.y);
          pending = null;
        });
      }
    });

    window.addEventListener("mouseup", function () {
      if (!drag) return;
      drag = null;
      document.body.classList.remove("dragging");
    });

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
      var s = v.state.selection.main;
      editSel = { from: s.from, to: s.to, text: v.state.sliceDoc(s.from, s.to) };
      var has = !!editSel.text;
      openMenu([
        { label: "剪切", hint: "Ctrl+X", disabled: !has,
          act: function () { editAction("cut"); } },
        { label: "复制", hint: "Ctrl+C", disabled: !has,
          act: function () { editAction("copy"); } },
        { label: "粘贴", hint: "Ctrl+V", act: function () { editAction("paste"); } },
        { sep: true },
        { label: "全选", hint: "Ctrl+A", act: function () { editAction("selectall"); } }
      ], { x: e.clientX, y: e.clientY });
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

