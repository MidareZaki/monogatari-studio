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
  window.__assistOpenHook = window.__assistOpenHook || {};
  window.__assistOpenHook.hist = function () { loadHistory(); };
  $("#btnHistory").addEventListener("click", function () {
    if (typeof assistToggle === "function") assistToggle("hist");
    else { openSideDrawer($("#historyDrawer")); loadHistory(); }
  });
  $$(".sd-close").forEach(function (b) {
    b.addEventListener("click", function () {
      if (typeof assistClose === "function") assistClose();
      closeSideDrawer();
    });
  });
  panelMask.addEventListener("click", closeSideDrawer);

  /* 设置：配色主题（15 套精选主题 + 旧版主题名兼容映射） */
  var THEME_ALIAS = { teapaper: "paper", teal: "ink", beacon: "ink", slate: "night", ember: "clay" };
  var THEMES = {
    night: { name: "暗夜", dark: true },
    ink: { name: "墨青", dark: true },
    violet: { name: "墨紫", dark: true },
    voyage: { name: "夜航", dark: true },
    clay: { name: "暖炭陶土", dark: true },
    velvet: { name: "酒红鎏金", dark: true },
    neon: { name: "霓虹酸橙", dark: true },
    prism: { name: "夜阑诸色", dark: true },
    mist: { name: "雾灰", dark: true },
    sage: { name: "青灰", dark: true },
    dusk: { name: "暮紫", dark: true },
    light: { name: "亮白", dark: false },
    paper: { name: "米黄", dark: false },
    parchment: { name: "羊皮", dark: false },
    celadon: { name: "青瓷松绿", dark: false }
  };

  function themeInfo(name) {
    if (THEMES[name]) return THEMES[name];
    if (typeof CUSTOM_THEMES === "object" && CUSTOM_THEMES && CUSTOM_THEMES[name]) return CUSTOM_THEMES[name];
    return null;
  }

  function clearThemeInlineVars() {
    if (typeof __themeInlineVars === "undefined" || !__themeInlineVars || !__themeInlineVars.length) return;
    __themeInlineVars.forEach(function (k) { document.body.style.removeProperty(k); });
    __themeInlineVars.length = 0;
  }

  function applyTheme(name) {
    if (THEME_ALIAS[name]) name = THEME_ALIAS[name];
    var info = themeInfo(name);
    if (!info) { name = "parchment"; info = THEMES[name]; }
    clearThemeInlineVars();
    if (!THEMES[name] && info.vars && typeof info.vars === "object") {
      /* 自定义主题：把派生好的变量写到 body 行内样式，盖过 01-base.css 默认的暗/亮变量 */
      Object.keys(info.vars).forEach(function (k) {
        if (!/^--[a-z0-9-]+$/.test(k)) return;
        document.body.style.setProperty(k, String(info.vars[k]));
        __themeInlineVars.push(k);
      });
    }
    document.body.dataset.theme = name;
    document.body.classList.toggle("dark", !!info.dark);
    $$("#themeGrid .theme-chip, #themeGridCustom .theme-chip").forEach(function (b) {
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
    /* 连载纸页宽度跟「每行字数」一起变（纸宽 = 文字列 + 左右页边距） */
    document.documentElement.style.setProperty("--paper-editor-w", (chars * 18) + "px");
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
      if (box) box.innerHTML = '<div class="hist-empty">还没连上桌面服务，暂时读不到历史版本</div>';
      return;
    }
    if (box) box.innerHTML = '<div class="hist-empty">正在读取…</div>';
    window.WSAPI.history().then(function (r) {
      renderHistory(r && r.items);
    }).catch(function (e) {
      if (box) box.innerHTML = '<div class="hist-empty">读取失败：' + esc((e && e.message) || "") + "</div>";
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
        ? "和你现在写的内容一模一样"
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

    function inlinePairHtml(oldStr, newStr) {
      var a = String(oldStr || ""), b = String(newStr || "");
      var pre = 0, minL = Math.min(a.length, b.length);
      while (pre < minL && a.charAt(pre) === b.charAt(pre)) pre++;
      var suf = 0;
      while (suf < minL - pre && a.charAt(a.length - 1 - suf) === b.charAt(b.length - 1 - suf)) suf++;
      var aMid = a.slice(pre, a.length - suf), bMid = b.slice(pre, b.length - suf);
      return {
        delHtml: esc(a.slice(0, pre)) + (aMid ? '<mark class="diff-char-del">' + esc(aMid) + "</mark>" : "") + esc(a.slice(a.length - suf)),
        addHtml: esc(b.slice(0, pre)) + (bMid ? '<mark class="diff-char-add">' + esc(bMid) + "</mark>" : "") + esc(b.slice(b.length - suf))
      };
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
      var nextR = (idx + 1 < rows.length) ? rows[idx + 1] : null;
      if (r.t === "del" && nextR && nextR.t === "add" && keep[idx + 1]) {
        var pair = inlinePairHtml(r.text, nextR.text);
        html.push('<div class="diff-line del"><span class="dn">' + (r.oldNo || "") + '</span><span class="ds">-</span><span class="dt">' + pair.delHtml + "</span></div>");
        html.push('<div class="diff-line add"><span class="dn">' + (nextR.newNo || "") + '</span><span class="ds">+</span><span class="dt">' + pair.addHtml + "</span></div>");
        idx++;
        continue;
      }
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
      if (!histSel) { flashStatus("先点选一份历史版本吧", "warn"); return; }
      if (!window.WSAPI || !window.WSAPI.available) {
        flashStatus("还没连上桌面服务，暂时没法对比", "err");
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
      flashStatus("先点选一份历史版本吧", "warn");
      return;
    }
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("还没连上桌面服务，暂时没法恢复", "err");
      return;
    }
    window.WSAPI.historyContent(histSel).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "读取失败");
      if (!cmDaily) return;
      setDocText(cmDaily, r.text);
      paintWordCount();
      markDirty();
      flashStatus("已恢复到编辑器 · " + r.chars.toLocaleString("zh-CN") + " 字 · 保存后生效", "ok");
      if (typeof assistClose === "function") assistClose();
      closeSideDrawer();
    }).catch(function (e) {
      flashStatus("恢复失败：" + e.message, "err");
    });
  });

  /* ---------- 专注模式 ---------- */
  function toggleFocus() {
    document.body.classList.toggle("focus");
    var on = document.body.classList.contains("focus");
    if ($("#btnFocus")) $("#btnFocus").classList.toggle("on", on);
    if ($("#stFocus")) $("#stFocus").classList.toggle("on", on);
  }
  $("#btnFocus").addEventListener("click", toggleFocus);
  if ($("#stFocus")) $("#stFocus").addEventListener("click", toggleFocus);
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
