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
      theme: document.body.dataset.theme || "clay",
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
    if (s.theme) applyTheme(s.theme === "dark" ? "clay" : s.theme);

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
      if (window.fetch) {
        var m = document.querySelector('meta[name="ws-token"]');
        var tok = m ? (m.getAttribute("content") || "") : "";
        var hdr = { "Content-Type": "application/json; charset=utf-8" };
        if (tok) hdr["X-WS-Token"] = tok;
        /* 后端要求 {settings: {...}} 包装；keepalive 确保关窗时也能送达 */
        fetch("/api/settings", {
          method: "POST",
          keepalive: true,
          headers: hdr,
          body: JSON.stringify({ settings: s }),
        }).catch(function () {});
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
      title: "这里是你的写作书桌",
      body: "<p>一间只属于你自己的本地写作工坊。</p>" +
        "<p>软件不联网，也不上传任何东西。<br>你的草稿、设定集和参考书，都安安静静保存在自己的硬盘里。</p>" +
        "<p>左侧切换四个地方：</p>" +
        "<ul>" +
        "<li><b>阅读</b>：导入 TXT、MD、EPUB 自动分章，支持翻页与滚动、全文搜索、书签和插图放大。</li>" +
        "<li><b>日常</b>：多标签写短篇、随笔或片段，带错别字校对、一键排版与实时字数统计。</li>" +
        "<li><b>连载</b>：按卷和章管理长篇，支持纸页写作、样式排版、拖拽排序、今日目标与近 7 天字数柱状图。</li>" +
        "<li><b>设定</b>：整理角色卡、世界观、关系星图、大纲伏笔与剧情时间线，每部作品彼此独立。</li>" +
        "</ul>"
    },
    {
      title: "写着写着就帮你存好了",
      body: "<p>不用老惦记着按保存。<br>停手 1.5 秒，写下的字就会自动落盘。</p>" +
        "<p><b>日常</b>和<b>连载</b>每次保存前都会留一份历史快照（每个文件最多留 20 份）。<br>写岔了想回头，点右侧「历史」对比一下就能还原。</p>" +
        "<p><b>设定</b>里可以随时存一份「里程碑快照」。<br>误删的章节、角色、词条或连线，也都会先去回收站歇着，不会直接消失。</p>" +
        "<p>自动保存间隔可在「设置 → 写作」里调；默认保存位置可在「设置 → 数据与备份」里指定。</p>"
    },
    {
      title: "旧稿、设定与灵感随时接上",
      body: "<p>手头已有的 <code>.txt</code> 或 <code>.md</code> 稿子，直接拖进窗口就能打开。<br>整本长篇 TXT 也可以在<b>连载</b>里导入，按「第 X 章」自动拆好。</p>" +
        "<p>写到一半想查设定，展开右侧「资料」抽屉就能搜角色、词条或大纲，点一下直接插进光标处。</p>" +
        "<p>按住 <kbd>Ctrl</kbd> 点正文里的角色名，能直接弹出角色卡。<br>突然冒出来的句子或画面，先丢进「灵感」卡片存着。</p>" +
        "<p>新建、打开、保存和另存为，都在底部工具栏的「文件」菜单里。</p>"
    },
    {
      title: "顺手的快捷键与导出",
      body: "<p>不用死记硬背，平时最顺手的就这几组：</p>" +
        "<ul>" +
        "<li><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>：搜遍整个工坊</li>" +
        "<li><kbd>Ctrl</kbd>+<kbd>F</kbd>：在当前页查找与替换</li>" +
        "<li><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd>：一键整理排版</li>" +
        "<li><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>[</kbd>：插入「」</li>" +
        "<li><kbd>F9</kbd> 专注模式 · <kbd>F11</kbd> 全屏阅读 · <kbd>Ctrl</kbd>+<kbd>B</kbd> 收起侧栏</li>" +
        "</ul>" +
        "<p>连载写完一章或整本，点「导出」可以生成 TXT、MD、EPUB（可附带设定附录）、DOCX 或长图。</p>" +
        "<p>连载项目库顶栏有「发布页」按钮，左键直达常去的发布站点，右键可以管理多个站点。</p>"
    },
    {
      title: "把工坊调成顺眼的样子",
      body: "<p>点左下角「设置」，19 套内置主题和自定义配色编辑器任你挑，界面缩放、笔记本横线、背景图都能调。<br>写作和阅读字体也可以直接选用你电脑里装好的字体。</p>" +
        "<p>侧栏自带本地音乐播放器；想省点地方时可以收成悬浮球，双击再放回去。</p>" +
        "<p>换电脑或重装系统前，在「设置 → 数据与备份」里一键打包成 ZIP 就能带走；遇到环境异常也可以在那里点「一键自检」。</p>" +
        "<p>这份指引随时能在左下角「帮助」里重看。</p>" +
        "<p><b>好了，现在可以开始写你的故事了。</b></p>"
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

