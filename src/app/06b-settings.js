
  /* ================================================================
     独立设置页（侧栏齿轮进入）：分类导航 / 搜索 / 恢复默认 / 自检
     保留原设置控件的 id，所有绑定照旧；这里只管页面切换与附加操作。
     ================================================================ */
  var settingsSection = "look";
  var settingsPrevTitle = "";
  var SETTING_DEFAULTS = {
    uiZoom: 100, railWidth: 184, theme: "parchment", fontSize: 18, lineWidth: 43,
    readBg: "night", notebookLines: true, pageAnim: 480,
    writeFont: "", readFont: "default",
    formatIndent: false, dividerStyle: "★   ★   ★",
    dailyGoal: 12000, boot: "restore", workshopName: "物语工坊", penName: "", autoSave: 1.5, statsIncludeSerial: true,
    bgImage: "", bgDim: 40, bgBlur: 0,
    defaultSaveDir: "", noDefaultDirTip: false,
    pubBallFloat: false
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
    if (trashPageOpen) hideTrashPageSilently();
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
        var tb = $('#themeGrid .theme-chip[data-theme="parchment"]');
        if (tb) tb.click();
        break;
      }
      case "fontSize": setRangeValue("#setFontSize", SETTING_DEFAULTS.fontSize); break;
      case "writeFont": applyWriteFont("", false); break;
      case "readFont": applyReadFont("default", false); break;
      case "formatIndent": {
        formatIndent = false;
        var fi = $("#setFormatIndent");
        if (fi) fi.checked = false;
        break;
      }
      case "dividerStyle": {
        dividerStyle = SETTING_DEFAULTS.dividerStyle;
        if ($("#setDividerStyle")) $("#setDividerStyle").value = dividerStyle;
        if (typeof refreshDividerStyles === "function") refreshDividerStyles();
        break;
      }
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
      case "pubBallFloat": {
        pubBallFloat = false;
        document.body.classList.remove("pub-ball-float");
        var pb = $("#setPubBallFloat");
        if (pb) pb.checked = false;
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
      if ($("#setDataDir")) $("#setDataDir").textContent = "浏览器模式：还没连上本地服务";
      if ($("#setWorkspaceDir")) $("#setWorkspaceDir").textContent = "浏览器模式：还没连上本地服务";
      return;
    }
    window.WSAPI.health().then(function (h) {
      if (!h) return;
      if ($("#setDataDir")) $("#setDataDir").textContent = h.data_dir || "未知";
      if ($("#setWorkspaceDir")) {
        $("#setWorkspaceDir").textContent = h.workspace
          ? (h.workspace + (h.doc_exists ? "" : "（还没有主稿，新建个标签就能开写）"))
          : "未知";
      }
    }).catch(wsCatch("app"));
  }

  function runSelfcheck() {
    var box = $("#selfcheckList");
    if (!box) return;
    if (!window.WSAPI || !window.WSAPI.available || !window.WSAPI.selfcheck) {
      box.innerHTML = '<div class="sc-empty">当前是浏览器预览模式，连上桌面端后就能自检了。</div>';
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
      askConfirm("恢复全部默认设置", "配色、字号、字数、自动保存、工坊名和笔名都会还原回默认，不过你的稿子和设定完全不受影响")
        .then(function (yes) { if (yes) { resetAllSettings(); flashStatus("所有设置都还原回默认了", "ok"); } });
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
        img.onerror = function () { flashStatus("这张图片的格式暂时不支持", "warn"); };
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

    var pubBallCb = $("#setPubBallFloat");
    if (pubBallCb) pubBallCb.addEventListener("change", function () {
      pubBallFloat = !!this.checked;
      document.body.classList.toggle("pub-ball-float", pubBallFloat);
      scheduleSaveSettings();
      flashStatus(pubBallFloat ? "发布页悬浮球已打开（连载项目库右下角）" : "发布页悬浮球已收起（用项目库顶部「发布页」）", "ok");
    });

    var dvInp = $("#setDividerStyle");
    if (dvInp) dvInp.addEventListener("input", function () {
      dividerStyle = String(this.value || "").trim() || SETTING_DEFAULTS.dividerStyle;
      if (typeof refreshDividerStyles === "function") refreshDividerStyles();
    });
    var fmtIndentCb = $("#setFormatIndent");
    if (fmtIndentCb) fmtIndentCb.addEventListener("change", function () {
      formatIndent = !!this.checked;
      scheduleSaveSettings();
      flashStatus(formatIndent ? "排版会加首行缩进两格" : "排版不加首行缩进", "ok");
    });

    var sc = $("#btnSelfcheck");
    if (sc) sc.addEventListener("click", runSelfcheck);
    var od = $("#btnOpenDataFolder");
    if (od) od.addEventListener("click", function () {
      if (window.WSAPI && window.WSAPI.openFolder) {
        window.WSAPI.openFolder("data").catch(wsCatch("app"));
      } else flashStatus("还没连上桌面服务", "warn");
    });
    var ow = $("#btnOpenWorkspaceFolder");
    if (ow) ow.addEventListener("click", function () {
      if (window.WSAPI && window.WSAPI.openFolder) {
        window.WSAPI.openFolder("workspace").catch(wsCatch("app"));
      } else flashStatus("还没连上桌面服务", "warn");
    });

    var ba = $("#btnBackupAll");
    if (ba) ba.addEventListener("click", function () {
      if (!window.WSAPI || !window.WSAPI.backupAll) { flashStatus("还没连上桌面服务", "warn"); return; }
      flashStatus("正在备份全部数据…", "warn");
      window.WSAPI.backupAll().then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "备份失败");
        var info = "已备份 " + r.files + " 个文件（" + Math.max(1, Math.round((r.bytes || 0) / 1024)) + " KB）：" + r.path;
        if ($("#backupInfo")) $("#backupInfo").textContent = info;
        flashStatus("已备份全部数据：" + r.path, "ok");
      }).catch(function (e) { flashStatus("备份失败：" + e.message, "err"); });
    });

    var br = $("#btnRestoreAll");
    if (br) br.addEventListener("click", function () {
      if (!window.WSAPI || !window.WSAPI.backupRestore) { flashStatus("还没连上桌面服务", "warn"); return; }
      function go(path) {
        if (!path) return;
        askConfirm("从备份恢复？", "这会用备份覆盖现在的设置、书库、设定、稿子和音乐偏好；别担心，动手前会先帮你备份一份当前的", { danger: true, okLabel: "恢复" }).then(function (ok) {
          if (!ok) return;
          flashStatus("正在恢复备份…", "warn");
          window.WSAPI.backupRestore(path).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "恢复失败");
            flashStatus("已恢复 " + (r.restored || []).length + " 项，页面即将重新载入…", "ok");
            setTimeout(function () { location.reload(); }, 900);
          }).catch(function (e) { flashStatus("恢复失败：" + e.message, "err"); });
        });
      }
      if (window.pywebview && window.pywebview.api && window.pywebview.api.pick_backup) {
        window.pywebview.api.pick_backup().then(go);
      } else {
        askText("贴一下备份 ZIP 的路径", "", false).then(function (v) { if (v) go(String(v).trim()); });
      }
    });
  })();

  /* 关于页 · 反馈邮箱：点一下把邮箱复制走 */
  var copyMailBtn = $("#btnCopyMail");
  if (copyMailBtn) copyMailBtn.addEventListener("click", function () {
    var mail = ($("#aboutMail") || {}).textContent || "";
    var done = function () { flashStatus("邮箱已复制：" + mail, "ok"); };
    var fallbackCopy = function () {
      var ta = document.createElement("textarea");
      ta.value = mail;
      ta.style.cssText = "position:fixed;left:-9999px;top:0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { flashStatus("没能自动复制，直接选中邮箱就行", "warn"); }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(mail).then(done).catch(fallbackCopy);
    } else fallbackCopy();
  });

  /* 关于页 · 赞赏码：默认模糊，点一下看清，再点一下糊回去 */
  $$("#aboutDonate .donate-card").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var on = btn.classList.toggle("clear");
      var hint = btn.querySelector(".donate-hint");
      if (hint) hint.textContent = on ? "点一下糊回去" : "点一下看清";
    });
  });

  /* ================================================================
     回收站页（侧栏「设置」下面）：只收连载章节
     项目里删掉的章节先待在项目自己的「回收」目录，这里集中列出来，
     可以还原、彻底删除，或清空某个项目的回收站。
     ================================================================ */
  var trashPageOpen = false;
  var trashPageData = [];

  function hideTrashPageSilently() {
    if (!trashPageOpen) return;
    trashPageOpen = false;
    document.body.classList.remove("trash-open");
    if ($("#btnRecycle")) $("#btnRecycle").classList.remove("on");
    var tp = $("#view-trash");
    if (tp) tp.classList.remove("on");
  }

  function hideSettingsSilently() {
    if (!settingsOpen) return;
    settingsOpen = false;
    document.body.classList.remove("settings-open");
    if ($("#btnTheme")) $("#btnTheme").classList.remove("on");
    var sp = $("#view-settings");
    if (sp) sp.classList.remove("on");
  }

  function trashPageRender() {
    var box = $("#trashPageBody");
    if (!box) return;
    var groups = [];
    trashPageData.forEach(function (g) { if (g.items && g.items.length) groups.push(g); });
    var total = 0;
    groups.forEach(function (g) { total += g.items.length; });
    var info = $("#trashPageInfo");
    if (info) info.textContent = total ? "共 " + total + " 个已删章节" : "回收站是空的";
    if (!total) {
      box.innerHTML =
        '<div class="trash-empty">还没有删掉的章节。<br>在连载里删章时会先放进项目自己的「回收」目录，随时能来这里找回。</div>';
      return;
    }
    var html = "";
    groups.forEach(function (g) {
      html += '<div class="trash-group">' +
        '<div class="trash-group-head">' +
        '<b>' + esc(g.title || "未命名项目") + '</b>' +
        '<span class="trash-group-n">' + g.items.length + ' 个已删章节</span>' +
        '<button class="btn ghost danger" data-tclear="' + esc(g.dir) + '">清空这个项目的回收站</button>' +
        '</div>' +
        '<div class="trash-list">';
      g.items.forEach(function (it) {
        var kb = Math.max(1, Math.round((Number(it.size) || 0) / 1024));
        html += '<div class="trash-item" data-tdir="' + esc(g.dir) + '" data-tfile="' + esc(it.file) + '">' +
          '<div class="trash-meta"><b>' + esc(it.name || it.file) + '</b>' +
          '<span>' + esc(it.mtime || "") + ' · ' + kb + ' KB</span></div>' +
          '<div class="trash-ops">' +
          '<button class="btn ghost" data-tact="restore">还原</button>' +
          '<button class="btn ghost danger" data-tact="purge">彻底删除</button>' +
          '</div></div>';
      });
      html += '</div></div>';
    });
    box.innerHTML = html;
  }

  var trashLoadSeq = 0;   /* 回收站页加载序号：晚到的旧响应一律丢弃 */
  function loadTrashPage() {
    var box = $("#trashPageBody");
    if (!box) return;
    if (!window.WSAPI || !window.WSAPI.available) {
      box.innerHTML = '<div class="trash-empty">浏览器模式读不到本地项目，回收站看不到内容</div>';
      if ($("#trashPageInfo")) $("#trashPageInfo").textContent = "";
      return;
    }
    var seq = ++trashLoadSeq;
    box.innerHTML = '<div class="trash-empty">正在读取回收站…</div>';
    window.WSAPI.projects().then(function (r) {
      if (seq !== trashLoadSeq) return;
      var list = (r && r.items) || [];
      if (!list.length) { trashPageData = []; trashPageRender(); return; }
      return Promise.all(list.map(function (p) {
        return window.WSAPI.projectTrash(p.dir).then(function (t) {
          return { dir: p.dir, title: p.title || "", items: (t && t.items) || [] };
        }).catch(function () {
          return { dir: p.dir, title: p.title || "", items: [] };
        });
      })).then(function (groups) {
        if (seq !== trashLoadSeq) return;
        trashPageData = groups;
        trashPageRender();
      });
    }).catch(function (e) {
      if (seq !== trashLoadSeq) return;
      box.innerHTML = '<div class="trash-empty">读取失败：' + esc((e && e.message) || "") + '</div>';
    });
  }

  function openTrashPage() {
    var page = $("#view-trash");
    if (!page || trashPageOpen) return;
    if (settingsOpen) hideSettingsSilently();
    if (openDrawerEl) closeSideDrawer();
    if (typeof closeFind === "function") closeFind();
    var from = (views && views[current]) || null;
    trashPageOpen = true;
    document.body.classList.add("trash-open");
    if (window.ANIM && ANIM.switchView) ANIM.switchView(from, page);
    else { if (from) from.classList.remove("on"); page.classList.add("on"); }
    $$(".modeitem").forEach(function (b) { b.classList.remove("on"); });
    if ($("#btnRecycle")) $("#btnRecycle").classList.add("on");
    if ($("#wintitle")) $("#wintitle").textContent = "回收站";
    loadTrashPage();
  }

  function closeTrashPage() {
    if (!trashPageOpen) return;
    var page = $("#view-trash");
    trashPageOpen = false;
    document.body.classList.remove("trash-open");
    if ($("#btnRecycle")) $("#btnRecycle").classList.remove("on");
    var to = (views && views[current]) || null;
    if (page && to && window.ANIM && ANIM.switchView) ANIM.switchView(page, to);
    else { if (page) page.classList.remove("on"); if (to) to.classList.add("on"); }
    $$(".modeitem").forEach(function (b) { b.classList.toggle("on", b.dataset.mode === current); });
    if ($("#wintitle")) $("#wintitle").textContent = titles[current] || "";
  }

  (function () {
    var btn = $("#btnRecycle");
    if (btn) btn.addEventListener("click", function () {
      if (trashPageOpen) closeTrashPage(); else openTrashPage();
    });
    var closeBtn = $("#trashPageClose");
    if (closeBtn) closeBtn.addEventListener("click", closeTrashPage);
    var reloadBtn = $("#trashReload");
    if (reloadBtn) reloadBtn.addEventListener("click", function () { loadTrashPage(); });
    var box = $("#trashPageBody");
    if (box) box.addEventListener("click", function (e) {
      var clearBtn = e.target.closest("[data-tclear]");
      if (clearBtn) {
        var cd = clearBtn.getAttribute("data-tclear");
        askConfirm("清空这个项目的回收站？", "里面这些已删章节都会被彻底删掉，以后找不回了", { danger: true, hold: true, okLabel: "清空" }).then(function (ok) {
          if (!ok) return;
          window.WSAPI.projectTrashPurge(cd, "", true).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "清空失败");
            flashStatus("回收站已清空", "ok");
            loadTrashPage();
          }).catch(function (err) { flashStatus("清空失败：" + err.message, "err"); });
        });
        return;
      }
      var actBtn = e.target.closest("[data-tact]");
      if (!actBtn) return;
      var item = actBtn.closest(".trash-item");
      if (!item) return;
      var dir = item.getAttribute("data-tdir");
      var file = item.getAttribute("data-tfile");
      if (actBtn.getAttribute("data-tact") === "restore") {
        window.WSAPI.projectTrashRestore(dir, file).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "还原失败");
          flashStatus("已还原到项目章节末尾", "ok");
          /* 还原的正好是当前开着的项目：把连载里的章节列表也刷新一下 */
          if (typeof reloadSerialChapters === "function" && serialProject && serialProject.dir === dir) {
            reloadSerialChapters(serialChapter || 0);
          }
          loadTrashPage();
        }).catch(function (err) { flashStatus("还原失败：" + err.message, "err"); });
      } else {
        askConfirm("彻底删除这份章节备份？", "删完就找不回来了", { danger: true, hold: true, okLabel: "删除" }).then(function (ok) {
          if (!ok) return;
          window.WSAPI.projectTrashPurge(dir, file).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "彻底删除失败");
            flashStatus("已彻底删除", "ok");
            loadTrashPage();
          }).catch(function (err) { flashStatus("彻底删除失败：" + err.message, "err"); });
        });
      }
    });
  })();
