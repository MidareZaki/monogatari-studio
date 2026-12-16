  /* ---------- 设置 / 历史抽屉（共用遮罩） ---------- */
  var panelMask = $("#panelMask");
  var openDrawerEl = null;

  function openSideDrawer(el) {
    if (!el || openDrawerEl === el) return;
    if (openDrawerEl) closeSideDrawer();
    openDrawerEl = el;
    el.hidden = false;
    panelMask.hidden = false;
    requestAnimationFrame(function () {
      el.classList.add("open");
      panelMask.classList.add("show");
    });
  }
  function closeSideDrawer() {
    if (!openDrawerEl) return;
    var el = openDrawerEl;
    openDrawerEl = null;
    el.classList.remove("open");
    panelMask.classList.remove("show");
    setTimeout(function () {
      if (!openDrawerEl) {
        el.hidden = true;
        panelMask.hidden = true;
      }
    }, 300);
  }

  $("#btnTheme").addEventListener("click", function () { openSettings(); });
  $("#btnHistory").addEventListener("click", function () {
    openSideDrawer($("#historyDrawer"));
    loadHistory();
  });
  $$(".sd-close").forEach(function (b) { b.addEventListener("click", closeSideDrawer); });
  panelMask.addEventListener("click", closeSideDrawer);

  /* 设置：配色主题（暗夜 / 墨青 / 暖褐 / 亮白 / 米黄） */
  var THEMES = {
    night: { name: "暗夜", dark: true },
    ink: { name: "墨青", dark: true },
    ember: { name: "暖褐", dark: true },
    violet: { name: "墨紫", dark: true },
    teal: { name: "深青", dark: true },
    slate: { name: "石墨", dark: true },
    mist: { name: "雾灰", dark: true },
    sage: { name: "青灰", dark: true },
    dusk: { name: "暮紫", dark: true },
    light: { name: "亮白", dark: false },
    paper: { name: "米黄", dark: false },
    parchment: { name: "羊皮", dark: false }
  };

  function applyTheme(name) {
    if (!THEMES[name]) name = "night";
    document.body.dataset.theme = name;
    document.body.classList.toggle("dark", !!THEMES[name].dark);
    $$("#themeGrid .theme-chip").forEach(function (b) {
      b.classList.toggle("on", b.dataset.theme === name);
    });
    if (typeof applyBackground === "function") applyBackground(true);
  }

  $$("#themeGrid .theme-chip").forEach(function (b) {
    b.addEventListener("click", function () {
      applyTheme(b.dataset.theme);
      flashStatus("配色：" + THEMES[b.dataset.theme].name, "ok");
    });
  });

  /* 设置：自动保存间隔（滑块绑定在文件末尾统一处理） */

  /* 设置：启动行为 */
  $$("#segBoot .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#segBoot .seg-btn").forEach(function (x) { x.classList.toggle("on", x === b); });
      bootMode = b.dataset.boot || "restore";
      flashStatus(bootMode === "restore" ? "启动时恢复上次内容" : "启动时打开空白", "ok");
    });
  });

  /* 设置：字号 / 行宽（直接作用到日常与连载的正文区） */
  $("#setFontSize").addEventListener("input", function () {
    var v = this.value;
    $("#setFontSizeVal").textContent = v;
    $$(".editor").forEach(function (e) { e.style.fontSize = v + "px"; });
  });
  /* 每行字数：设置抽屉与阅读器顶栏共用同一个值 */
  function applyReadWidth(chars, silent) {
    chars = Math.max(24, Math.min(60, Number(chars) || 43));
    readLineWidthChars = chars;
    document.documentElement.style.setProperty("--read-width", Math.round(chars * readFontSize + 52) + "px");
    $$(".editor").forEach(function (e) { e.style.maxWidth = (chars * 18) + "px"; });
    if ($("#setLineWidth")) {
      $("#setLineWidth").value = chars;
      $("#setLineWidthVal").textContent = chars;
    }
    if ($("#readLineWidth")) $("#readLineWidth").value = chars;
    if ($("#readLineWidthVal")) $("#readLineWidthVal").textContent = chars;
    if ($("#serialLineWidth")) $("#serialLineWidth").value = chars;
    try { localStorage.setItem("ws.lineWidth", String(chars)); } catch (e) { wsLog("app", e); }
    requestAnimationFrame(function () { if (typeof paginate === "function") paginate(); });
    if (!silent && typeof scheduleSaveSettings === "function") scheduleSaveSettings();
  }
  function applyReadFontSize(px, silent) {
    px = Math.max(14, Math.min(28, Number(px) || 20));
    readFontSize = px;
    document.documentElement.style.setProperty("--read-font-size", px + "px");
    if ($("#readFontSize")) $("#readFontSize").value = px;
    if ($("#readFontSizeVal")) $("#readFontSizeVal").textContent = px;
    applyReadWidth(readLineWidthChars, true);
    if (!silent && typeof scheduleSaveSettings === "function") scheduleSaveSettings();
  }
  if ($("#readFontSize")) {
    $("#readFontSize").addEventListener("input", function () { applyReadFontSize(this.value, false); });
  }
  if ($("#btnReadTypo") && $("#readTypoPop")) {
    $("#btnReadTypo").addEventListener("click", function (e) {
      e.stopPropagation();
      $("#readTypoPop").hidden = !$("#readTypoPop").hidden;
    });
    $("#readTypoPop").addEventListener("click", function (e) { e.stopPropagation(); });
    document.addEventListener("click", function () {
      if ($("#readTypoPop") && !$("#readTypoPop").hidden) $("#readTypoPop").hidden = true;
    });
  }
  $("#setLineWidth").addEventListener("input", function () { applyReadWidth(this.value); });
  if ($("#readLineWidth")) {
    $("#readLineWidth").addEventListener("input", function () { applyReadWidth(this.value); });
  }
  if ($("#serialLineWidth")) {
    $("#serialLineWidth").addEventListener("input", function () { applyReadWidth(this.value); });
  }

  /* 设置：阅读底色（与阅读器顶部三档联动） */
  $$("#segReadBg .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#segReadBg .seg-btn").forEach(function (x) { x.classList.toggle("on", x === b); });
      $("#readerView").dataset.bg = b.dataset.readbg;
      $$(".tbtn").forEach(function (x) { x.classList.toggle("on", x.dataset.bg === b.dataset.readbg); });
    });
  });

  /* 历史：接 /api/history 的真实快照（保存前的自动备份） */
  var histSel = null;

  function renderHistory(items) {
    var box = $("#histList");
    if (!box) return;
    if (!items || !items.length) {
      box.innerHTML = '<div class="hist-empty">还没有快照。保存一次后这里会出现历史版本。</div>';
      histSel = null;
      return;
    }
    box.innerHTML = items.map(function (it, i) {
      return '<button class="hist-item' + (i === 0 ? " on" : "") + '" data-name="' + it.name + '">' +
        "<b>" + it.mtime + "</b><span>" + (it.size / 1024).toFixed(1) + " KB</span></button>";
    }).join("");
    histSel = items[0].name;
  }

  function loadHistory() {
    var box = $("#histList");
    if (!window.WSAPI || !window.WSAPI.available) {
      if (box) box.innerHTML = '<div class="hist-empty">未连接本地服务，读不到历史版本。</div>';
      return;
    }
    if (box) box.innerHTML = '<div class="hist-empty">正在读取…</div>';
    window.WSAPI.history().then(function (r) {
      renderHistory(r && r.items);
    }).catch(function (e) {
      if (box) box.innerHTML = '<div class="hist-empty">读取失败：' + e.message + "</div>";
    });
  }

  $("#histList").addEventListener("click", function (e) {
    var b = e.target.closest(".hist-item");
    if (!b) return;
    $$(".hist-item").forEach(function (x) { x.classList.toggle("on", x === b); });
    histSel = b.dataset.name;
  });

  /* ---------- 行级 Diff：前缀/后缀裁剪 + 有界 LCS ---------- */
  function computeLineDiff(oldText, newText) {
    var a = String(oldText || "").split(/\r?\n/);
    var b = String(newText || "").split(/\r?\n/);
    var pre = 0;
    while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
    var suf = 0;
    while (suf < (a.length - pre) && suf < (b.length - pre) &&
           a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;

    var out = [];
    for (var i = 0; i < pre; i++) out.push({ t: "eq", oldNo: i + 1, newNo: i + 1, text: a[i] });

    var ma = a.slice(pre, a.length - suf);
    var mb = b.slice(pre, b.length - suf);
    var m = ma.length, n = mb.length;

    if (m * n <= 250000) {
      var dp = new Array(m + 1);
      for (var r = 0; r <= m; r++) dp[r] = new Int32Array(n + 1);
      for (var r2 = m - 1; r2 >= 0; r2--) {
        for (var c = n - 1; c >= 0; c--) {
          dp[r2][c] = ma[r2] === mb[c]
            ? dp[r2 + 1][c + 1] + 1
            : Math.max(dp[r2 + 1][c], dp[r2][c + 1]);
        }
      }
      var x = 0, y = 0;
      while (x < m && y < n) {
        if (ma[x] === mb[y]) {
          out.push({ t: "eq", oldNo: pre + x + 1, newNo: pre + y + 1, text: ma[x] });
          x++; y++;
        } else if (dp[x + 1][y] >= dp[x][y + 1]) {
          out.push({ t: "del", oldNo: pre + x + 1, newNo: 0, text: ma[x] });
          x++;
        } else {
          out.push({ t: "add", oldNo: 0, newNo: pre + y + 1, text: mb[y] });
          y++;
        }
      }
      while (x < m) { out.push({ t: "del", oldNo: pre + x + 1, newNo: 0, text: ma[x] }); x++; }
      while (y < n) { out.push({ t: "add", oldNo: 0, newNo: pre + y + 1, text: mb[y] }); y++; }
    } else {
      for (var k = 0; k < m; k++) out.push({ t: "del", oldNo: pre + k + 1, newNo: 0, text: ma[k] });
      for (var l = 0; l < n; l++) out.push({ t: "add", oldNo: 0, newNo: pre + l + 1, text: mb[l] });
    }

    for (var s = 0; s < suf; s++) {
      var oi = a.length - suf + s;
      var ni = b.length - suf + s;
      out.push({ t: "eq", oldNo: oi + 1, newNo: ni + 1, text: a[oi] });
    }
    return out;
  }

  var diffLastRows = null;

  function renderDiffRows() {
    var body = $("#diffBody");
    if (!body || !diffLastRows) return;
    var only = $("#diffOnlyChanges") ? $("#diffOnlyChanges").checked : true;
    var rows = diffLastRows;
    var adds = 0, dels = 0;
    rows.forEach(function (r) { if (r.t === "add") adds++; else if (r.t === "del") dels++; });
    if ($("#diffStats")) {
      $("#diffStats").textContent = (!adds && !dels)
        ? "与当前编辑器内容完全一致"
        : ("+" + adds + " 行新增 · -" + dels + " 行删除");
    }
    if (!adds && !dels && only) {
      body.innerHTML = '<div class="trash-empty">两个版本内容完全一致</div>';
      return;
    }

    var keep = new Array(rows.length);
    if (!only) {
      for (var i = 0; i < rows.length; i++) keep[i] = true;
    } else {
      for (var j = 0; j < rows.length; j++) {
        if (rows[j].t !== "eq") {
          for (var d = Math.max(0, j - 2); d <= Math.min(rows.length - 1, j + 2); d++) keep[d] = true;
        }
      }
    }

    var html = [];
    var skipped = false;
    for (var idx = 0; idx < rows.length; idx++) {
      if (!keep[idx]) {
        if (!skipped) {
          html.push('<div class="diff-sep">…… 相同内容已折叠 ……</div>');
          skipped = true;
        }
        continue;
      }
      skipped = false;
      var r = rows[idx];
      var sig = r.t === "add" ? "+" : (r.t === "del" ? "-" : " ");
      var no = r.t === "add" ? r.newNo : r.oldNo;
      html.push('<div class="diff-line ' + r.t + '">' +
        '<span class="dn">' + (no || "") + '</span>' +
        '<span class="ds">' + sig + '</span>' +
        '<span class="dt">' + esc(r.text || " ") + '</span></div>');
      if (html.length >= 2500) {
        html.push('<div class="diff-sep">…… 差异过多，仅显示前 2500 行 ……</div>');
        break;
      }
    }
    body.innerHTML = html.join("");
  }

  if ($("#histDiffBtn")) {
    $("#histDiffBtn").addEventListener("click", function () {
      if (!histSel) { flashStatus("先选一个历史版本", "warn"); return; }
      if (!window.WSAPI || !window.WSAPI.available) {
        flashStatus("未连接本地服务，无法对比", "err");
        return;
      }
      window.WSAPI.historyContent(histSel).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "读取失败");
        var ed = cmDaily;
        var curText = ed ? ed.state.doc.toString() : "";
        diffLastRows = computeLineDiff(r.text, curText);
        if ($("#diffTitle")) $("#diffTitle").textContent = "版本对比 · " + histSel + " → 当前";
        renderDiffRows();
        if ($("#diffModal")) $("#diffModal").hidden = false;
      }).catch(function (e) { flashStatus("对比失败：" + e.message, "err"); });
    });
  }
  if ($("#diffOnlyChanges")) $("#diffOnlyChanges").addEventListener("change", renderDiffRows);
  if ($("#diffClose")) {
    $("#diffClose").addEventListener("click", function () {
      if ($("#diffModal")) $("#diffModal").hidden = true;
    });
  }
  if ($("#diffModal")) {
    $("#diffModal").addEventListener("click", function (e) {
      if (e.target === $("#diffModal")) $("#diffModal").hidden = true;
    });
  }
  if ($("#diffApply")) {
    $("#diffApply").addEventListener("click", function () {
      if ($("#diffModal")) $("#diffModal").hidden = true;
      if ($("#histRestore")) $("#histRestore").click();
    });
  }

  $("#histRestore").addEventListener("click", function () {
    if (!histSel) {
      flashStatus("先选一个历史版本", "warn");
      return;
    }
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("未连接本地服务，无法恢复", "err");
      return;
    }
    window.WSAPI.historyContent(histSel).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "读取失败");
      if (!cmDaily) return;
      setDocText(cmDaily, r.text);
      paintWordCount();
      markDirty();
      flashStatus("已恢复到编辑器 · " + r.chars.toLocaleString("zh-CN") + " 字 · 保存后生效", "ok");
      closeSideDrawer();
    }).catch(function (e) {
      flashStatus("恢复失败：" + e.message, "err");
    });
  });

  /* ---------- 专注模式 ---------- */
  function toggleFocus() {
    document.body.classList.toggle("focus");
    $("#btnFocus").classList.toggle("on", document.body.classList.contains("focus"));
  }
  $("#btnFocus").addEventListener("click", toggleFocus);
  $("#focusExit").addEventListener("click", toggleFocus);

  /* ---------- 快捷键补全 ---------- */
  document.addEventListener("keydown", function (e) {
    if (e.key === "F9") { e.preventDefault(); toggleFocus(); return; }
    if (e.ctrlKey && !e.shiftKey && (e.key === "f" || e.key === "F")) {
      e.preventDefault(); openFind(); return;
    }
    if (e.key === "Escape") {
      if (fbOpen) closeFind();
      if (openDrawerEl) closeSideDrawer();
      closeMenu();
    }
  });

  /* ================================================================
     独立设置页（侧栏齿轮进入）：分类导航 / 搜索 / 恢复默认 / 自检
     保留原设置控件的 id，所有绑定照旧；这里只管页面切换与附加操作。
     ================================================================ */
  var settingsSection = "look";
  var settingsPrevTitle = "";
  var SETTING_DEFAULTS = {
    uiZoom: 100, railWidth: 184, theme: "night", fontSize: 18, lineWidth: 43,
    readBg: "night", notebookLines: true, pageAnim: 480,
    dailyGoal: 12000, boot: "restore", workshopName: "物语工坊", penName: "", autoSave: 1.5, statsIncludeSerial: true,
    bgImage: "", bgDim: 40, bgBlur: 0,
    defaultSaveDir: "", noDefaultDirTip: false
  };

  function settingsSectionEls() { return $$("#setContent .set-sec"); }

  function settingsGo(sec, silent) {
    var page = $("#view-settings");
    if (!page) return;
    var exists = settingsSectionEls().some(function (s) { return s.dataset.sec === sec; });
    if (!exists) sec = "look";
    settingsSection = sec;
    $$("#setNav .set-nav-item").forEach(function (b) {
      b.classList.toggle("on", b.dataset.sec === sec);
    });
    settingsSectionEls().forEach(function (s) {
      var on = s.dataset.sec === sec;
      s.hidden = false;
      s.classList.remove("active");
      if (on) {
        if (!silent) void s.offsetWidth;
        s.classList.add("active");
      }
    });
  }

  function openSettings() {
    var page = $("#view-settings");
    if (!page || settingsOpen) return;
    if (openDrawerEl) closeSideDrawer();
    if (typeof closeFind === "function") closeFind();
    settingsOpen = true;
    settingsPrevTitle = $("#wintitle") ? $("#wintitle").textContent : "";
    document.body.classList.add("settings-open");
    var from = (views && views[current]) || null;
    if (window.ANIM && ANIM.switchView) ANIM.switchView(from, page);
    else { if (from) from.classList.remove("on"); page.classList.add("on"); }
    $$(".modeitem").forEach(function (b) { b.classList.remove("on"); });
    if ($("#btnTheme")) $("#btnTheme").classList.add("on");
    if ($("#wintitle")) $("#wintitle").textContent = "设置";
    var sr = $("#setSearch");
    if (sr && sr.value) { sr.value = ""; applySettingsSearch(""); }
    settingsGo(settingsSection, true);
    refreshSettingsInfo();
    runSelfcheck();
  }

  function closeSettings() {
    if (!settingsOpen) return;
    var page = $("#view-settings");
    settingsOpen = false;
    document.body.classList.remove("settings-open");
    if ($("#btnTheme")) $("#btnTheme").classList.remove("on");
    var to = (views && views[current]) || null;
    if (page && to && window.ANIM && ANIM.switchView) ANIM.switchView(page, to);
    else { if (page) page.classList.remove("on"); if (to) to.classList.add("on"); }
    $$(".modeitem").forEach(function (b) { b.classList.toggle("on", b.dataset.mode === current); });
    if ($("#wintitle")) {
      $("#wintitle").textContent = (settingsPrevTitle && settingsPrevTitle !== "设置")
        ? settingsPrevTitle : (titles[current] || "");
    }
  }

  function applySettingsSearch(q) {
    var content = $("#setContent");
    if (!content) return;
    var query = String(q || "").trim().toLowerCase();
    content.classList.toggle("searching", !!query);
    var any = false;
    settingsSectionEls().forEach(function (sec) {
      var rows = $$(".set-row", sec);
      var secHit = false;
      rows.forEach(function (row) {
        var hay = ((row.dataset.keywords || "") + " " + row.textContent).toLowerCase();
        var hit = !query || hay.indexOf(query) >= 0;
        row.hidden = !hit;
        if (hit && query) secHit = true;
      });
      if (query) {
        sec.hidden = !secHit;
        if (secHit) any = true;
      } else {
        sec.hidden = false;
      }
    });
    if ($("#setNoResult")) $("#setNoResult").hidden = !query || any;
  }

  function setRangeValue(id, val) {
    var el = $(id);
    if (!el) return;
    el.value = val;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function resetSetting(key) {
    switch (key) {
      case "uiZoom": setRangeValue("#setUiZoom", SETTING_DEFAULTS.uiZoom); break;
      case "railWidth": setRangeValue("#setRailWidth", SETTING_DEFAULTS.railWidth); break;
      case "theme": {
        var tb = $('#themeGrid .theme-chip[data-theme="night"]');
        if (tb) tb.click();
        break;
      }
      case "fontSize": setRangeValue("#setFontSize", SETTING_DEFAULTS.fontSize); break;
      case "lineWidth": setRangeValue("#setLineWidth", SETTING_DEFAULTS.lineWidth); break;
      case "readBg": {
        var rb = $('#segReadBg .seg-btn[data-readbg="night"]');
        if (rb) rb.click();
        break;
      }
      case "notebookLines": {
        var nb = $("#setNotebookLines");
        if (nb) { nb.checked = true; nb.dispatchEvent(new Event("change", { bubbles: true })); }
        break;
      }
      case "pageAnim": setRangeValue("#setPageAnim", SETTING_DEFAULTS.pageAnim); break;
      case "autoSave": setRangeValue("#setAutoSave", SETTING_DEFAULTS.autoSave); break;
      case "dailyGoal": {
        var g = $("#setGoal");
        if (g) { g.value = String(SETTING_DEFAULTS.dailyGoal); g.dispatchEvent(new Event("change", { bubbles: true })); }
        break;
      }
      case "statsIncludeSerial": {
        statsIncludeSerial = true;
        var ss = $("#setStatsSerial");
        if (ss) ss.checked = true;
        break;
      }
      case "boot": {
        var bb = $('#segBoot .seg-btn[data-boot="restore"]');
        if (bb) bb.click();
        break;
      }
      case "workshopName": {
        var w = $("#setWorkshopName");
        if (w) { w.value = SETTING_DEFAULTS.workshopName; w.dispatchEvent(new Event("input", { bubbles: true })); }
        break;
      }
      case "penName": {
        var pn = $("#setPenName");
        if (pn) { pn.value = ""; pn.dispatchEvent(new Event("input", { bubbles: true })); }
        break;
      }
      case "bgImage": {
        bgImage = "";
        applyBackground(true);
        break;
      }
      case "bgDim": setRangeValue("#setBgDim", SETTING_DEFAULTS.bgDim); break;
      case "bgBlur": setRangeValue("#setBgBlur", SETTING_DEFAULTS.bgBlur); break;
      case "defaultSaveDir": {
        defaultSaveDir = "";
        if (typeof paintDefaultSaveDir === "function") paintDefaultSaveDir();
        break;
      }
      case "noDefaultDirTip": {
        noDefaultDirTip = false;
        if (typeof paintDefaultSaveDir === "function") paintDefaultSaveDir();
        break;
      }
    }
    scheduleSaveSettings();
  }

  function resetAllSettings() {
    Object.keys(SETTING_DEFAULTS).forEach(function (k) { resetSetting(k); });
    if ($("#setSearch") && $("#setSearch").value) { $("#setSearch").value = ""; applySettingsSearch(""); }
  }

  function refreshSettingsInfo() {
    if (!window.WSAPI || !window.WSAPI.available) {
      if ($("#setDataDir")) $("#setDataDir").textContent = "浏览器模式：未连接本地服务";
      if ($("#setWorkspaceDir")) $("#setWorkspaceDir").textContent = "浏览器模式：未连接本地服务";
      return;
    }
    window.WSAPI.health().then(function (h) {
      if (!h) return;
      if ($("#setDataDir")) $("#setDataDir").textContent = h.data_dir || "未知";
      if ($("#setWorkspaceDir")) {
        $("#setWorkspaceDir").textContent = h.workspace
          ? (h.workspace + (h.doc_exists ? "" : "（还没有主稿，可直接新建标签开始写）"))
          : "未知";
      }
    }).catch(wsCatch("app"));
  }

  function runSelfcheck() {
    var box = $("#selfcheckList");
    if (!box) return;
    if (!window.WSAPI || !window.WSAPI.available || !window.WSAPI.selfcheck) {
      box.innerHTML = '<div class="sc-empty">浏览器模式：未连接本地服务，无法自检。</div>';
      return;
    }
    box.innerHTML = '<div class="sc-row" data-s="run"><span class="sc-dot"></span>' +
      '<span class="sc-name">检查中</span><span class="sc-body">正在读取环境信息…</span></div>';
    window.WSAPI.selfcheck().then(function (r) {
      var items = (r && r.items) || [];
      if (!items.length) { box.innerHTML = '<div class="sc-empty">没有可检查的项目</div>'; return; }
      box.innerHTML = items.map(function (it) {
        var st = it.status === "ok" ? "ok" : (it.status === "bad" ? "bad" : "skip");
        return '<div class="sc-row" data-s="' + st + '"><span class="sc-dot"></span>' +
          '<span class="sc-name">' + esc(it.label || "") + '</span>' +
          '<span class="sc-body"><b class="sc-label">' +
          (st === "ok" ? "正常" : (st === "bad" ? "异常" : "提示")) + '</b>' +
          '<span class="sc-detail">' + esc(it.detail || "") + '</span></span></div>';
      }).join("");
    }).catch(function (e) {
      box.innerHTML = '<div class="sc-empty">自检失败：' + esc((e && e.message) || "") + '</div>';
    });
  }

  (function bindSettingsPage() {
    var closeBtn = $("#settingsClose");
    if (closeBtn) closeBtn.addEventListener("click", closeSettings);

    $$("#setNav .set-nav-item").forEach(function (b) {
      b.addEventListener("click", function () {
        var sr = $("#setSearch");
        if (sr && sr.value) { sr.value = ""; applySettingsSearch(""); }
        settingsGo(b.dataset.sec, false);
      });
    });

    var sr = $("#setSearch");
    if (sr) {
      sr.addEventListener("input", function () { applySettingsSearch(this.value); });
      sr.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          e.preventDefault();
          if (this.value) { this.value = ""; applySettingsSearch(""); }
          else closeSettings();
        }
      });
    }

    $$(".set-reset[data-reset-btn]").forEach(function (b) {
      b.addEventListener("click", function () {
        resetSetting(b.dataset.resetBtn);
        b.classList.remove("flash");
        void b.offsetWidth;
        b.classList.add("flash");
        flashStatus("已恢复默认", "ok");
      });
    });

    var resetAll = $("#settingsResetAll");
    if (resetAll) resetAll.addEventListener("click", function () {
      askConfirm("恢复全部默认设置", "配色、字号、字数、自动保存、工坊名和笔名等都会回到默认值；文稿与设定不受影响。")
        .then(function (yes) { if (yes) { resetAllSettings(); flashStatus("已恢复全部默认设置", "ok"); } });
    });

    var pickBg = $("#btnPickBg");
    if (pickBg) pickBg.addEventListener("click", function () {
      var f = $("#setBgFile");
      if (f) { f.value = ""; f.click(); }
    });
    var bgFile = $("#setBgFile");
    if (bgFile) bgFile.addEventListener("change", function () {
      var file = this.files && this.files[0];
      if (!file) return;
      var input = this;
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var maxW = 1600;
          var scale = Math.min(1, maxW / Math.max(1, img.width));
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          var c = document.createElement("canvas");
          c.width = w; c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          var data = "";
          try { data = c.toDataURL("image/jpeg", 0.82); } catch (e) { wsLog("app", e); }
          if (!data) { flashStatus("图片处理失败", "warn"); return; }
          bgImage = data;
          applyBackground(false);
          scheduleSaveSettings();
          flashStatus("已设置背景图", "ok");
        };
        img.onerror = function () { flashStatus("图片格式不支持", "warn"); };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
      input.value = "";
    });
    var clearBg = $("#btnClearBg");
    if (clearBg) clearBg.addEventListener("click", function () {
      bgImage = "";
      applyBackground(false);
      scheduleSaveSettings();
      flashStatus("已清除背景图", "ok");
    });
    var bgDimEl = $("#setBgDim");
    if (bgDimEl) bgDimEl.addEventListener("input", function () {
      bgDim = Math.max(0, Math.min(80, Math.round(Number(this.value) || 0)));
      if ($("#setBgDimVal")) $("#setBgDimVal").textContent = bgDim + "%";
      applyBackground(true);
      scheduleSaveSettings();
    });
    var bgBlurEl = $("#setBgBlur");
    if (bgBlurEl) bgBlurEl.addEventListener("input", function () {
      bgBlur = Math.max(0, Math.min(24, Math.round(Number(this.value) || 0)));
      if ($("#setBgBlurVal")) $("#setBgBlurVal").textContent = bgBlur + "px";
      applyBackground(true);
      scheduleSaveSettings();
    });

    function applyDefaultDirPick(dir) {
      defaultSaveDir = String(dir || "").trim();
      if (typeof paintDefaultSaveDir === "function") paintDefaultSaveDir();
      scheduleSaveSettings();
      flashStatus(defaultSaveDir ? ("默认保存文件夹：" + defaultSaveDir) : "已清除默认保存文件夹", "ok");
    }
    function pickDefaultDirByInput() {
      askText("默认保存文件夹（完整路径）", defaultSaveDir || "", true).then(function (v) {
        if (v === null) return;
        applyDefaultDirPick(v);
      });
    }
    var pickDefDir = $("#btnPickDefaultDir");
    if (pickDefDir) pickDefDir.addEventListener("click", function () {
      if (window.pywebview && window.pywebview.api && window.pywebview.api.pick_folder) {
        window.pywebview.api.pick_folder().then(function (d) {
          if (d) applyDefaultDirPick(d);
        }).catch(function () { pickDefaultDirByInput(); });
      } else {
        pickDefaultDirByInput();
      }
    });
    var clearDefDir = $("#btnClearDefaultDir");
    if (clearDefDir) clearDefDir.addEventListener("click", function () { applyDefaultDirPick(""); });
    var tipCb = $("#setNoDefaultDirTip");
    if (tipCb) tipCb.addEventListener("change", function () {
      noDefaultDirTip = !!this.checked;
      scheduleSaveSettings();
      flashStatus(noDefaultDirTip ? "已关闭默认文件夹询问" : "会继续询问默认文件夹", "ok");
    });

    var statsCb = $("#setStatsSerial");
    if (statsCb) statsCb.addEventListener("change", function () {
      statsIncludeSerial = !!this.checked;
      scheduleSaveSettings();
      flashStatus(statsIncludeSerial ? "每日字数已计入连载章节" : "每日字数只统计日常", "ok");
    });

    var sc = $("#btnSelfcheck");
    if (sc) sc.addEventListener("click", runSelfcheck);
    var od = $("#btnOpenDataFolder");
    if (od) od.addEventListener("click", function () {
      if (window.WSAPI && window.WSAPI.openFolder) {
        window.WSAPI.openFolder("data").catch(wsCatch("app"));
      } else flashStatus("未连接本地服务", "warn");
    });
    var ow = $("#btnOpenWorkspaceFolder");
    if (ow) ow.addEventListener("click", function () {
      if (window.WSAPI && window.WSAPI.openFolder) {
        window.WSAPI.openFolder("workspace").catch(wsCatch("app"));
      } else flashStatus("未连接本地服务", "warn");
    });
  })();
