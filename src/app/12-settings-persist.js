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
    document.title = workshopName;
    var inp = $("#setWorkshopName");
    if (inp && document.activeElement !== inp) inp.value = workshopName;
    if (!silent && window.pywebview && window.pywebview.api && window.pywebview.api.set_title) {
      try { window.pywebview.api.set_title(workshopName); } catch (e) { wsLog("app", e); }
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
  }

  function startFresh() {
    applyWorkshopName("物语工坊", true);
    onboardingPending = true;
    showOnboardingModal();
  }

  (function bindWorkshopUI() {
    var m = $("#onboardModal");
    if (m) {
      $("#obOk").addEventListener("click", function () {
        finishOnboarding($("#obWorkshop").value, $("#obPen").value);
      });
      $("#obSkip").addEventListener("click", function () { finishOnboarding("", ""); });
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
      theme: document.body.dataset.theme || "night",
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
      pageAnim: Number(($("#setPageAnim") || {}).value) || 480,
      lineHeight: Number(($("#readLineHeight") || {}).value) || 1.9,
      readFont: readFont,
      readFontSize: readFontSize,
      notebookLines: notebookLines,
      libCardSize: Number(($("#libCardSize") || {}).value) || 150,
      serialCardSize: Number(($("#serialCardSize") || {}).value) || 150,
      railWidth: Number(($("#setRailWidth") || {}).value) || 184,
      dailyGoal: dailyGoal,
      workshopName: workshopName,
      penName: penName,
      onboarded: onboardingDone,
      bgImage: bgImage,
      bgDim: bgDim,
      bgBlur: bgBlur,
      defaultSaveDir: defaultSaveDir,
      noDefaultDirTip: noDefaultDirTip,
      savedAt: new Date().toISOString()
    };
  }

  function applySettings(s) {
    if (!s || typeof s !== "object") return;
    if (s.workshopName) applyWorkshopName(s.workshopName, true);
    if (typeof s.penName === "string") applyPenName(s.penName);
    bgImage = (typeof s.bgImage === "string") ? s.bgImage : "";
    bgDim = (typeof s.bgDim === "number" && isFinite(s.bgDim)) ? Math.max(0, Math.min(80, Math.round(s.bgDim))) : 40;
    bgBlur = (typeof s.bgBlur === "number" && isFinite(s.bgBlur)) ? Math.max(0, Math.min(24, Math.round(s.bgBlur))) : 0;
    applyBackground(true);
    defaultSaveDir = (typeof s.defaultSaveDir === "string") ? s.defaultSaveDir.trim() : "";
    noDefaultDirTip = !!s.noDefaultDirTip;
    paintDefaultSaveDir();
    if (s.theme) applyTheme(s.theme === "dark" ? "night" : s.theme);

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
      document.body.style.zoom = String(s.uiZoom / 100);
      document.documentElement.style.setProperty("--ui-zoom", String(s.uiZoom / 100));
      if ($("#setUiZoom")) {
        $("#setUiZoom").value = s.uiZoom;
        $("#setUiZoomVal").textContent = s.uiZoom + "%";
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
      if (navigator.sendBeacon) {
        /* 后端要求 {settings: {...}} 包装；直接发裸对象会被 400 拒绝 */
        navigator.sendBeacon("/api/settings",
          new Blob([JSON.stringify({ settings: s })], { type: "application/json; charset=utf-8" }));
        return;
      }
    } catch (e) { /* 退回普通请求 */ }
    window.WSAPI.saveSettings(s).catch(wsCatch("app"));
  }
  window.addEventListener("beforeunload", saveSettingsNow);
  window.addEventListener("pagehide", saveSettingsNow);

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

