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
      theme: document.body.dataset.theme || "prism",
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
    if (s.theme) applyTheme(s.theme === "dark" ? "prism" : s.theme);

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

  /* ---------- 新手指引（首次启动命名后出现；帮助里可重看） ---------- */
  var GUIDE_STEPS = [
    {
      title: "这是什么软件？",
      body: "<p>是专门为你的故事打造的工坊。</p>" +
        "<p>这里不联网，也不上传数据。<br>你的稿件、设定与藏书，都只保存在本地磁盘中。</p>" +
        "<p>左侧切换四个模式：</p>" +
        "<ul>" +
        "<li><b>阅读</b>：导入 TXT、MD 与 EPUB，自动分章。支持翻页与滚动、全文搜索、书签和插图放大。</li>" +
        "<li><b>日常</b>：多标签撰写草稿与片段，内置错别字校对、一键排版与实时字数统计。</li>" +
        "<li><b>连载</b>：按卷与章管理长篇，支持拖拽排序、今日目标与近 7 天字数统计。</li>" +
        "<li><b>设定</b>：收齐角色卡、世界观、关系星图与大纲伏笔。每部作品相互独立，互不干扰。</li>" +
        "</ul>"
    },
    {
      title: "如何避免丢稿与误改？",
      body: "<p>你不必频繁手动保存。<br>停笔 1.5 秒后，软件会自动将内容写入本地。</p>" +
        "<p><b>日常</b>与<b>连载</b>每次保存前，都会留存历史版本（每个文件最多保留 20 份）。<br>如需回看或还原，在侧栏「历史」中对比并恢复即可。</p>" +
        "<p><b>设定</b>中可随时保存命名的「里程碑快照」。<br>误删的角色、词条与连线，也会先保留在回收站里。</p>" +
        "<p>自动保存间隔可在「设置 → 写作」中调整。<br>默认保存文件夹可在「设置 → 数据与备份」中指定。</p>"
    },
    {
      title: "如何接续旧稿与查阅设定？",
      body: "<p>已有的 <code>.txt</code> 或 <code>.md</code> 文稿，直接拖入窗口即可打开。<br>长篇 TXT 也可在<b>连载</b>中导入，软件会按「第 X 章」自动拆分为章节。</p>" +
        "<p>写作时若需核对设定，可展开右侧「速查」抽屉，搜索角色、词条或大纲。<br>点击结果，即可将内容插入光标处。</p>" +
        "<p>按住 <kbd>Ctrl</kbd> 点击正文中的角色名，也能直接打开对应的角色卡。<br>临时想到的句子或画面，可先存入「灵感卡片」备用。</p>" +
        "<p>常规的新建、打开、保存与另存为，都在底部工具栏右侧的「文件」菜单里。</p>"
    },
    {
      title: "常用快捷键与发布导出",
      body: "<p>无需刻意记住全部快捷键，日常最常用的是这几组：</p>" +
        "<ul>" +
        "<li><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>：搜索整个工坊</li>" +
        "<li><kbd>Ctrl</kbd>+<kbd>F</kbd>：在当前页查找与替换</li>" +
        "<li><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd>：一键整理格式</li>" +
        "<li><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>[</kbd>：插入「」</li>" +
        "<li><kbd>F9</kbd> 专注模式 · <kbd>F11</kbd> 全屏阅读 · <kbd>Ctrl</kbd>+<kbd>B</kbd> 收起侧栏</li>" +
        "</ul>" +
        "<p>连载完成后，点击「导出」可生成 TXT、MD、EPUB（可选附带设定附录）、DOCX 或长图。</p>" +
        "<p>连载页右下角的发布页圆球，左键直达当前站点，右键可管理多个常用站点。</p>"
    },
    {
      title: "调整环境与数据备份",
      body: "<p>打开左下角「设置」，你可以按习惯挑选 19 套主题、调整界面缩放、开启笔记本横线或自定义背景图。<br>字体也可以直接从本机已安装的字体中选用。</p>" +
        "<p>侧栏自带本地音乐播放器。<br>需要节省空间时，可收起为悬浮球，双击即可放回侧栏。</p>" +
        "<p>如需更换电脑或重装系统，可在「设置 → 数据与备份」中将全部数据打包为 ZIP 备份，并随时恢复。<br>若遇运行异常，也可通过那里的「一键自检」排查环境状态。</p>" +
        "<p>这份指引不必一次记住，之后随时可从左下角「帮助」中重新打开。</p>" +
        "<p><b>现在，可以开始写你的故事了。</b></p>"
    }
  ];

  var guideIdx = 0;

  function maybeResumeGuide() {
    if (onboardingDone && guideDone === false) {
      setTimeout(function () { if (typeof openGuide === "function") openGuide(); }, 700);
    }
  }

  function renderGuideStep() {
    var box = $("#guideStep");
    if (!box) return;
    var st = GUIDE_STEPS[guideIdx];
    box.innerHTML = "<h3>" + st.title + "</h3><div class=\"guide-body\">" + st.body + "</div>" +
      (st.hint ? "<div class=\"guide-hint\">" + st.hint + "</div>" : "");
    var kicker = $("#guideKicker");
    if (kicker) kicker.textContent = "新手指引 · " + (guideIdx + 1) + " / " + GUIDE_STEPS.length;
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
    if (next) next.textContent = guideIdx === GUIDE_STEPS.length - 1 ? "开始写作" : "下一步";
    box.classList.remove("in");
    void box.offsetWidth;
    box.classList.add("in");
  }

  function openGuide() {
    var m = $("#guideModal");
    if (!m) return;
    guideIdx = 0;
    renderGuideStep();
    m.hidden = false;
    m.classList.remove("out");
  }

  function closeGuide() {
    var m = $("#guideModal");
    if (!m || m.hidden) return;
    guideDone = true;
    if (typeof saveSettings === "function") saveSettings();
    if (typeof ANIM !== "undefined" && ANIM.reduced && ANIM.reduced()) {
      m.hidden = true;
      m.classList.remove("out");
      return;
    }
    m.classList.add("out");
    setTimeout(function () { m.hidden = true; m.classList.remove("out"); }, 180);
  }

  (function bindGuideUI() {
    var m = $("#guideModal");
    if (!m) return;
    $("#guideNext").addEventListener("click", function () {
      if (guideIdx < GUIDE_STEPS.length - 1) { guideIdx += 1; renderGuideStep(); }
      else closeGuide();
    });
    $("#guidePrev").addEventListener("click", function () {
      if (guideIdx > 0) { guideIdx -= 1; renderGuideStep(); }
    });
    $("#guideSkip").addEventListener("click", closeGuide);
    $("#guideClose").addEventListener("click", closeGuide);
    m.addEventListener("click", function (e) { if (e.target === this) closeGuide(); });
    if ($("#helpGuide")) $("#helpGuide").addEventListener("click", function () {
      var hm = $("#helpModal");
      if (hm) hm.hidden = true;
      openGuide();
    });
  })();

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

