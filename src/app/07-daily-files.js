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
      openMenu(fileMenuItems(), { anchor: b });
    });
  });

  /* 状态栏反馈 */
  var stSave = $("#stSave");
  function saveNow(auto) {
    if (!auto) flashStatus("保存中…", "warn");

    /* 连载模式：写当前项目的章节文件 */
    if (document.body.dataset.mode === "serial" && serialProject && serialProject.dir &&
        cmSerial && window.WSAPI && window.WSAPI.available) {
      var stext = cmSerial.state.doc.toString();
      window.WSAPI.saveChapter(serialProject.dir, serialChapter, stext).then(function (r) {
        if (r && r.ok) {
          dirty = false;
          clearAutosave();
          setSaveState("已保存 " + r.time);
          loadStats();
          flashStatus(
            (auto ? "自动保存 · " : "已保存 · ") + r.time +
            " · " + r.chars.toLocaleString("zh-CN") + " 字", "ok");
        } else {
          setSaveState("保存失败");
          flashStatus("保存失败：" + ((r && r.error) || "未知错误"), "err");
        }
      }).catch(function (e) {
        setSaveState("保存失败");
        flashStatus("保存失败：" + e.message, "err");
      });
      return;
    }

    var text = cmDaily ? cmDaily.state.doc.toString() : "";

    /* 新建的空白标签还没有对应文件：直接提示另存为，别把内容写进别的稿子 */
    if (window.WSAPI && window.WSAPI.available && !currentDoc) {
      setSaveState("未保存");
      if (!auto) flashStatus("这个标签还没有文件，请用「文件 → 另存为」", "warn");
      return;
    }

    /* 有本地服务就写回真实文件（原子写 + 自动备份） */
    if (window.WSAPI && window.WSAPI.available && currentDoc) {
      window.WSAPI.save(currentDoc, text).then(function (r) {
        if (r && r.ok) {
          dirty = false;
          clearAutosave();
          if (r.skipped) {
            setSaveState("已保存（无变化）");
            if (!auto) flashStatus("内容没有变化，未写盘", "ok");
            return;
          }
          setSaveState("已保存 " + r.time);
          $("#stRight").textContent = r.time;
          loadStats();               /* 今日字数实时刷新 */
          flashStatus(
            (auto ? "自动保存 · " : "已保存 · ") + r.time +
            " · " + r.chars.toLocaleString("zh-CN") + " 字", "ok");
        } else {
          setSaveState("保存失败");
          flashStatus("保存失败：" + ((r && r.error) || "未知错误"), "err");
        }
      }).catch(function (e) {
        setSaveState("保存失败");
        flashStatus("保存失败：" + e.message, "err");
      });
      return;
    }

    /* 浏览器模式：退回 localStorage */
    setTimeout(function () {
      try {
        if (cmDaily) localStorage.setItem("mn.doc.daily", text);
        if (cmSerial) localStorage.setItem("mn.doc.serial", cmSerial.state.doc.toString());
      } catch (e) { /* 隐私模式等场景静默 */ }
      dirty = false;
      clearAutosave();
      setSaveState("已保存（本地）");
      if (!auto) flashStatus("已保存（浏览器本地）", "ok");
    }, 300);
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
    b.addEventListener("click", saveNow);
  });

  /* 另存为：桌面壳走原生保存对话框，浏览器 / --serve-only 退回手输路径 */
  var fd = $("#fileDialog");
  var fdMode = "open";

  function currentTabName() {
    var cur = $("#view-daily .tab.on");
    return cur ? cur.textContent.replace("×", "").trim() : "";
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
      flashStatus("已另存为 " + r.path, "ok");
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
      window.pywebview.api.pick_save(suggested).then(function (p) {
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
    $("#fdName").value = mode === "saveas"
      ? (currentDoc || "D:\\aiwriting\\" + (currentTabName() || "未命名.txt"))
      : "Re：无职转生 作者：乱崎 .txt";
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
    /* 另存为：没写盘符就落在主稿目录 */
    var path = name;
    if (!/^[a-zA-Z]:[\\/]/.test(path) && !/^[\\/]{2}/.test(path)) {
      path = "D:\\aiwriting\\" + path;
    }
    if (!/\.[a-z0-9]+$/i.test(path)) path += ".txt";
    doSaveAs(path);
  });

