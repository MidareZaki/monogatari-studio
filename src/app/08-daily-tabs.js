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

