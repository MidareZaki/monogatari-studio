  /* ================================================================
     设置持久化：主题 / 字号 / 行宽 / 阅读底色 / 上次模式与打开的书
     ================================================================ */
  var SETTINGS_KEY = "ws.settings";
  var bootMode = "restore";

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
      savedAt: new Date().toISOString()
    };
  }

  function applySettings(s) {
    if (!s || typeof s !== "object") return;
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
      AUTOSAVE_MS = Number(s.autosaveMs) || 30000;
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

  function saveSettings() {
    var s = collectSettings();
    if (window.WSAPI && window.WSAPI.available) {
      window.WSAPI.saveSettings(s).catch(wsCatch("app"));
    }
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { wsLog("app", e); }
  }

  function loadSettings() {
    function applyLocal() {
      try { applySettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null")); } catch (e) { wsLog("app", e); }
    }
    if (window.WSAPI && window.WSAPI.available) {
      window.WSAPI.settings().then(function (r) {
        if (r && r.ok && r.settings && Object.keys(r.settings).length) applySettings(r.settings);
        else applyLocal();
      }).catch(applyLocal);
      return;
    }
    applyLocal();
  }

  var settingsTimer = 0;
  function scheduleSaveSettings() {
    clearTimeout(settingsTimer);
    settingsTimer = setTimeout(saveSettings, 900);
  }
  document.addEventListener("click", scheduleSaveSettings, true);
  document.addEventListener("input", scheduleSaveSettings, true);

  /* 关窗口时立刻落盘：避免 900ms 防抖还没执行就退出，导致设置丢失 */
  function saveSettingsNow() {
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
        if (h && h.doc) $("#helpDoc").textContent = h.doc;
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

