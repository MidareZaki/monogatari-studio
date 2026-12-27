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

  var PROLOGUE_NAMES = ["夜航书屋", "青瓷砚台", "白塔档案室", "松风手札", "纸墨余温", "星灯书斋", "山岚旧馆", "琥珀书坊"];
  var prologueDiceIdx = 0;

  (function bindWorkshopUI() {
    var m = $("#onboardModal");
    if (m) {
      $("#obOk").addEventListener("click", function () {
        finishOnboarding($("#obWorkshop").value, $("#obPen").value);
      });
      $("#obSkip").addEventListener("click", function () { finishOnboarding("", ""); });
      if ($("#obDice")) {
        $("#obDice").addEventListener("click", function () {
          var nm = PROLOGUE_NAMES[prologueDiceIdx % PROLOGUE_NAMES.length];
          prologueDiceIdx += 1;
          var ws = $("#obWorkshop");
          if (ws) { ws.value = nm; ws.focus(); ws.select(); }
        });
      }
      $$("[data-ob-theme]", m).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var t = btn.dataset.obTheme || "parchment";
          $$("[data-ob-theme]", m).forEach(function (x) { x.classList.toggle("on", x === btn); });
          if (typeof setTheme === "function") {
            setTheme(t);
          } else {
            document.body.dataset.theme = t;
            document.body.classList.toggle("dark", t !== "parchment" && t !== "celadon" && t !== "paper");
          }
        });
      });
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
      theme: document.body.dataset.theme || "parchment",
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
    else applyTheme("parchment");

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

  /* ---------- 5 步交互式聚光指引（点亮书桌：覆盖日常/阅读/连载/设定/速搜） ---------- */
  var GUIDE_STEPS = [
    {
      target: "#view-daily .editorwrap",
      title: "✎ 你的随手稿纸",
      body: "灵感来了直接开写，不用建项目也能记；底部有 🍅 番茄钟、打字音效与雨声氛围音陪你码字。"
    },
    {
      target: '.navitem[data-mode="read"]',
      title: "📖 书库与阅读器",
      body: "拖入或导入 TXT / MD / EPUB 自动分章，支持滚动与左右分栏翻页、全书进度圆环与插图原位放大。"
    },
    {
      target: '.navitem[data-mode="serial"]',
      title: "⚡ 连载长篇写作",
      body: "按卷和章管理长篇，纸页专注写作；右侧可随时呼出资料/灵感/进度/历史，写完一键导出 TXT / MD / EPUB / Word。"
    },
    {
      target: '.navitem[data-mode="lore"]',
      title: "❖ 人物星图与世界观",
      body: "角色关系、6 类专属设定与手绘世界地图都在这里；写连载时在正文里敲一个 @，就能把设定直接拉进正文。"
    },
    {
      target: "#btnGlobalSearch",
      title: "⌘K 全库瞬间传送",
      body: "以后稿子和词条多了，随时按 Ctrl+K 唤出控制台，像游戏瞬移一样直达任何章节或设定。"
    }
  ];

  var guideIdx = 0;

  function maybeResumeGuide() {
    if (onboardingDone && guideDone === false) {
      setTimeout(function () { if (typeof openGuide === "function") openGuide(); }, 700);
    }
  }

  function positionSpotlight() {
    var wrap = $("#wsSpotlight");
    var ring = $("#wsSpotRing");
    var card = $("#wsSpotCard");
    if (!wrap || wrap.hidden || !ring || !card) return;
    var st = GUIDE_STEPS[guideIdx];
    var target = st && document.querySelector(st.target);
    var z = 1;
    try { z = parseFloat(document.body.style.zoom) || 1; } catch (e) { z = 1; }
    if (!(z > 0.1)) z = 1;
    var vw = window.innerWidth / z;
    var vh = window.innerHeight / z;

    if (!target || !target.offsetWidth) {
      ring.style.opacity = "0";
      card.style.left = Math.max(16, (vw - 340) / 2) + "px";
      card.style.top = Math.max(60, (vh - 180) / 2) + "px";
      return;
    }
    var r = target.getBoundingClientRect();
    var pad = 6;
    var rx = Math.max(4, r.left / z - pad);
    var ry = Math.max(4, r.top / z - pad);
    var rw = Math.min(vw - rx - 4, r.width / z + pad * 2);
    var rh = Math.min(vh - ry - 4, r.height / z + pad * 2);
    ring.style.opacity = "1";
    ring.style.left = rx + "px";
    ring.style.top = ry + "px";
    ring.style.width = rw + "px";
    ring.style.height = rh + "px";

    var cw = 330;
    var ch = card.offsetHeight || 170;
    var cx = Math.min(vw - cw - 16, Math.max(16, rx + rw / 2 - cw / 2));
    var cy = (ry + rh + 14 + ch < vh - 16) ? (ry + rh + 14) : Math.max(16, ry - ch - 14);
    if (st.target === "#view-daily .editorwrap") {
      cx = Math.min(vw - cw - 24, rx + 36);
      cy = Math.min(vh - ch - 64, ry + 48);
    }
    card.style.left = cx + "px";
    card.style.top = cy + "px";
  }

  function renderGuideStep() {
    var box = $("#guideStep");
    if (!box) return;
    var st = GUIDE_STEPS[guideIdx];
    box.innerHTML = "<h3 style='margin:4px 0 6px;font-size:15px'>" + st.title + "</h3><div class='guide-body' style='font-size:12.5px;line-height:1.6;color:var(--sub)'>" + st.body + "</div>";
    var kicker = $("#guideKicker");
    if (kicker) kicker.textContent = "点亮书桌 · " + (guideIdx + 1) + " / " + GUIDE_STEPS.length;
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
    if (next) next.textContent = guideIdx === GUIDE_STEPS.length - 1 ? "点亮书桌 ✓" : "下一步 →";
    requestAnimationFrame(positionSpotlight);
  }

  function openGuide() {
    var m = $("#wsSpotlight");
    if (!m) return;
    if (typeof setMode === "function" && document.body.dataset.mode !== "daily") setMode("daily");
    guideIdx = 0;
    m.hidden = false;
    renderGuideStep();
  }

  function closeGuide(completed) {
    var m = $("#wsSpotlight");
    if (!m || m.hidden) return;
    guideDone = true;
    if (typeof saveSettings === "function") saveSettings();
    m.hidden = true;
    if (completed && typeof flashStatus === "function") {
      flashStatus("书桌已就绪，祝你在【" + workshopName + "】写得开心", "ok");
    }
  }

  (function bindGuideUI() {
    var m = $("#wsSpotlight");
    if (!m) return;
    $("#guideNext").addEventListener("click", function () {
      if (guideIdx < GUIDE_STEPS.length - 1) { guideIdx += 1; renderGuideStep(); }
      else closeGuide(true);
    });
    $("#guidePrev").addEventListener("click", function () {
      if (guideIdx > 0) { guideIdx -= 1; renderGuideStep(); }
    });
    $("#guideSkip").addEventListener("click", function () { closeGuide(false); });
    window.addEventListener("resize", positionSpotlight);
    document.addEventListener("keydown", function (e) {
      if (m.hidden) return;
      if (e.key === "Escape") closeGuide(false);
    });
    m.addEventListener("click", function (e) { if (e.target === m) closeGuide(false); });
  })();

  if ($("#helpGuide")) $("#helpGuide").addEventListener("click", function () {
    var hm = $("#helpModal");
    if (hm) hm.hidden = true;
    openGuide();
  });
  if ($("#helpPrologue")) {
    $("#helpPrologue").addEventListener("click", function () {
      if ($("#helpModal")) $("#helpModal").hidden = true;
      showOnboardingModal();
    });
  }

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

