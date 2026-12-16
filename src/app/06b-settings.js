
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

    var ba = $("#btnBackupAll");
    if (ba) ba.addEventListener("click", function () {
      if (!window.WSAPI || !window.WSAPI.backupAll) { flashStatus("未连接本地服务", "warn"); return; }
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
      if (!window.WSAPI || !window.WSAPI.backupRestore) { flashStatus("未连接本地服务", "warn"); return; }
      function go(path) {
        if (!path) return;
        askConfirm("从备份恢复？", "会覆盖当前设置、书库、设定、稿件与音乐偏好（恢复前会自动备份当前数据）。").then(function (ok) {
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
        askText("输入备份 zip 路径", "", false).then(function (v) { if (v) go(String(v).trim()); });
      }
    });
  })();
