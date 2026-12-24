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

