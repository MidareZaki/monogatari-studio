/* ============================================================================
   app.js 源码分片 14b：配色编辑器 —— 自定义主题（新建 / 编辑 / 删除 / 实时预览）
   ----------------------------------------------------------------------------
   数据：GET/POST /api/themes（data/themes.json）；浏览器模式退化为 localStorage。
   自定义主题只保存「派生后的完整 CSS 变量表」，应用时写到 body 行内样式
   （盖过 01-base.css 的默认暗/亮变量），切回内置主题时清掉。
   编辑器只让用户改几个主色（底色 / 主文字 / 强调色 + 高级色），其余变量自动派生：
     accent-h / accent-soft / on-accent / line* / hover / face* / glass-tint / shadow*
     pub-ball-* / paper-* 全部按 seeds 计算。
   ============================================================================ */

  var CUSTOM_THEMES = {};              // { custom-xxx: { id, name, dark, base, seeds, vars, updatedAt } }
  var CUSTOM_THEMES_KEY = "ws.customThemes";
  var __themeInlineVars = [];          // 当前写在 body 行内样式上的变量名（切主题时清掉）

  var TE_MAX = 60;
  /* 编辑器里能调的色（前 3 个是主色，其余在「高级」里） */
  var TE_SEEDS = [
    { key: "bg", label: "底色", id: "teBg" },
    { key: "text", label: "主文字", id: "teText" },
    { key: "accent", label: "强调色", id: "teAccent" }
  ];
  var TE_ADV_SEEDS = [
    { key: "sub", label: "次要文字", id: "teSub" },
    { key: "ok", label: "正常（绿）", id: "teOk" },
    { key: "warn", label: "提醒（黄）", id: "teWarn" },
    { key: "danger", label: "危险（红）", id: "teDanger" },
    { key: "pubBall", label: "发布球", id: "tePubBall" },
    { key: "paperA", label: "纸页", id: "tePaperA" }
  ];
  var TE_ALL_SEEDS = TE_SEEDS.concat(TE_ADV_SEEDS);

  var teEdit = { id: "", base: "", seeds: {}, dark: false, vars: {}, prevTheme: "parchment", open: false };

  /* ---------- 颜色小工具（#rrggbb / rgb() 解析、混合、相对亮度、对比度） ---------- */
  function teHex2Rgb(v) {
    v = String(v || "").trim();
    if (/^#[0-9a-fA-F]{3}$/.test(v)) {
      v = "#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(v)) return null;
    return { r: parseInt(v.slice(1, 3), 16), g: parseInt(v.slice(3, 5), 16), b: parseInt(v.slice(5, 7), 16) };
  }

  function teRgb2Hex(r, g, b) {
    function h(x) {
      var n = Math.max(0, Math.min(255, Math.round(x)));
      return (n < 16 ? "0" : "") + n.toString(16);
    }
    return "#" + h(r) + h(g) + h(b);
  }

  function teNormHex(v) {
    var c = teHex2Rgb(v);
    return c ? teRgb2Hex(c.r, c.g, c.b) : "";
  }

  /* 任意 CSS 颜色（#hex 或 rgb()/rgba()）→ #rrggbb；用于从 computed style 读当前主题的色 */
  function teParseColor(v) {
    v = String(v || "").trim();
    if (v.charAt(0) === "#") return teNormHex(v);
    var m = v.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/);
    if (m) return teRgb2Hex(Math.round(Number(m[1])), Math.round(Number(m[2])), Math.round(Number(m[3])));
    return "";
  }

  function teMix(a, b, w) {
    var ca = teHex2Rgb(a) || { r: 0, g: 0, b: 0 };
    var cb = teHex2Rgb(b) || { r: 0, g: 0, b: 0 };
    return teRgb2Hex(ca.r + (cb.r - ca.r) * w, ca.g + (cb.g - ca.g) * w, ca.b + (cb.b - ca.b) * w);
  }

  function teRgba(hex, alpha) {
    var c = teHex2Rgb(hex) || { r: 0, g: 0, b: 0 };
    return "rgba(" + c.r + ", " + c.g + ", " + c.b + ", " + alpha + ")";
  }

  function teRelLum(hex) {
    var c = teHex2Rgb(hex) || { r: 0, g: 0, b: 0 };
    function ch(v) {
      v = v / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }

  function teContrast(a, b) {
    var la = teRelLum(a), lb = teRelLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /* ---------- 派生：seeds（9 个主色）→ 完整 CSS 变量表 ---------- */
  function teDeriveVars(seeds, dark) {
    seeds = seeds || {};
    var bg = teNormHex(seeds.bg) || (dark ? "#111318" : "#eef1f6");
    var text = teNormHex(seeds.text) || (dark ? "#eceff4" : "#12161c");
    var accent = teNormHex(seeds.accent) || (dark ? "#7aa2f7" : "#2f6fed");
    var sub = teNormHex(seeds.sub) || teMix(text, bg, 0.60);
    var ok = teNormHex(seeds.ok) || (dark ? "#5fd39a" : "#0e7a44");
    var warn = teNormHex(seeds.warn) || (dark ? "#e0b060" : "#a8620f");
    var danger = teNormHex(seeds.danger) || (dark ? "#f27a8a" : "#c2372a");

    var accentH = dark ? teMix(accent, "#ffffff", 0.16) : teMix(accent, "#000000", 0.14);
    var accentSoft = teRgba(accent, dark ? 0.15 : 0.12);
    var onAccent = teRelLum(accent) > 0.36 ? "#1a1400" : "#ffffff";

    var face, face2, face3;
    if (dark) {
      face = teRgba(teMix(bg, "#ffffff", 0.045), 0.70);
      face2 = teRgba(teMix(bg, "#ffffff", 0.065), 0.50);
      face3 = teRgba(teMix(bg, "#ffffff", 0.09), 0.94);
    } else {
      face = "rgba(255, 255, 255, 0.62)";
      face2 = "rgba(255, 255, 255, 0.42)";
      face3 = "rgba(255, 255, 255, 0.88)";
    }

    /* 发布球：暗色主题要亮球、亮色主题要深球（与 19 套内置主题的约定一致） */
    var pubBg = teNormHex(seeds.pubBall) || (dark ? teMix(accent, "#ffffff", 0.35) : teMix(accent, "#000000", 0.30));
    for (var gi = 0; gi < 14; gi++) {
      if (dark && teRelLum(pubBg) < 0.52) pubBg = teMix(pubBg, "#ffffff", 0.12);
      else if (!dark && teRelLum(pubBg) > 0.42) pubBg = teMix(pubBg, "#000000", 0.12);
      else break;
    }
    var pubInk = teRelLum(pubBg) > 0.42 ? "#1a1400" : "#ffffff";
    var pubGlow = teRgba(pubBg, dark ? 0.42 : 0.32);

    var paperA = teNormHex(seeds.paperA) || (dark ? teMix(bg, "#ffffff", 0.07) : teMix(bg, "#ffffff", 0.62));
    var paperB = dark ? teMix(paperA, bg, 0.42) : teMix(paperA, bg, 0.25);

    return {
      "--bg": bg,
      "--text": text,
      "--sub": sub,
      "--line": teRgba(text, 0.10),
      "--line-strong": teRgba(text, dark ? 0.19 : 0.18),
      "--hover": teRgba(text, dark ? 0.06 : 0.05),
      "--accent": accent,
      "--accent-h": accentH,
      "--accent-soft": accentSoft,
      "--on-accent": onAccent,
      "--ok": ok,
      "--warn": warn,
      "--danger": danger,
      "--face": face,
      "--face-2": face2,
      "--face-3": face3,
      "--glass-tint": (function () {
        var c = teHex2Rgb(bg) || { r: 0, g: 0, b: 0 };
        return c.r + ", " + c.g + ", " + c.b;
      })(),
      "--shadow": dark ? "0 8px 30px rgba(0, 0, 0, .58)" : "0 8px 30px rgba(23, 33, 48, .10)",
      "--shadow-sm": dark ? "0 1px 3px rgba(0, 0, 0, .36)" : "0 1px 3px rgba(23, 33, 48, .08)",
      "--pub-ball-bg": pubBg,
      "--pub-ball-ink": pubInk,
      "--pub-ball-glow": pubGlow,
      "--paper-a": paperA,
      "--paper-b": paperB,
      "--paper-glow": teRgba(accent, dark ? 0.08 : 0.05),
      "--paper-ink": text,
      "--paper-ink-sub": sub,
      "--paper-line": teRgba(text, 0.11),
      "--paper-border": teRgba(text, 0.11)
    };
  }

  /* ---------- 把变量实时写到 body（预览用；取消时 applyTheme 会清掉） ---------- */
  function tePreviewVars(vars, dark) {
    clearThemeInlineVars();
    Object.keys(vars).forEach(function (k) {
      if (!/^--[a-z0-9-]+$/.test(k)) return;
      document.body.style.setProperty(k, String(vars[k]));
      __themeInlineVars.push(k);
    });
    document.body.classList.toggle("dark", !!dark);
  }

  /* ---------- 本地缓存（浏览器模式 / 启动兜底） ---------- */
  function tePersistLocal() {
    try { localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(CUSTOM_THEMES)); } catch (e) { wsLog("app", e); }
  }

  function teLoadLocal() {
    try {
      var v = JSON.parse(localStorage.getItem(CUSTOM_THEMES_KEY) || "{}");
      if (v && typeof v === "object" && !Array.isArray(v)) CUSTOM_THEMES = v;
    } catch (e) { wsLog("app", e); }
  }

  /* 启动 / 设置加载前调用：从 /api/themes 取自定义主题并刷新色卡 */
  function loadCustomThemes() {
    teLoadLocal();
    if (!(window.WSAPI && window.WSAPI.available && window.WSAPI.themesGet)) {
      paintCustomThemeChips();
      return Promise.resolve(CUSTOM_THEMES);
    }
    return window.WSAPI.themesGet().then(function (r) {
      var got = (r && r.themes && typeof r.themes === "object") ? r.themes : {};
      CUSTOM_THEMES = got;
      tePersistLocal();
      paintCustomThemeChips();
      var cur = document.body.dataset.theme || "";
      if (cur && CUSTOM_THEMES[cur]) applyTheme(cur);   /* 若当前已是自定义主题，用最新变量重新套一遍 */
      return CUSTOM_THEMES;
    });
  }

  /* ---------- 「我的主题」色卡（设置 → 外观） ---------- */
  function paintCustomThemeChips() {
    var box = $("#themeGridCustom");
    if (!box) return;
    var ids = Object.keys(CUSTOM_THEMES).filter(function (id) {
      return CUSTOM_THEMES[id] && typeof CUSTOM_THEMES[id] === "object";
    });
    if (!ids.length) {
      box.innerHTML = '<div class="theme-custom-empty">还没有自定义主题。点「＋ 新建自定义主题」起一套吧。</div>';
      return;
    }
    var cur = document.body.dataset.theme || "";
    box.innerHTML = ids.map(function (id) {
      var t = CUSTOM_THEMES[id];
      var v = t.vars || {};
      var bg = esc(teNormHex(v["--bg"]) || "#111318");
      var ac = esc(teNormHex(v["--accent"]) || "#7aa2f7");
      var nm = esc(t.name || "自定义主题");
      return '<span class="theme-custom-item">' +
        '<button type="button" class="theme-chip' + (cur === id ? " on" : "") + '" data-theme="' + esc(id) + '" title="' + nm + '">' +
          '<i style="background:' + bg + ';border-color:' + ac + '"></i>' + nm + '</button>' +
        '<button type="button" class="theme-mini-btn" data-edit="' + esc(id) + '" title="编辑这套配色" aria-label="编辑配色">✎</button>' +
        '<button type="button" class="theme-mini-btn danger" data-del="' + esc(id) + '" title="删除这套配色" aria-label="删除配色">✕</button>' +
        '</span>';
    }).join("");
  }

  /* ---------- 编辑器：打开 / 填充 / 实时预览 ---------- */
  function teSeedsFromCurrent() {
    var cs = window.getComputedStyle(document.body);
    var out = {};
    var map = {
      bg: "--bg", text: "--text", sub: "--sub", accent: "--accent",
      ok: "--ok", warn: "--warn", danger: "--danger", pubBall: "--pub-ball-bg", paperA: "--paper-a"
    };
    Object.keys(map).forEach(function (k) {
      var hex = teParseColor(cs.getPropertyValue(map[k]));
      if (hex) out[k] = hex;
    });
    return out;
  }

  function teSeedsFromVars(vars) {
    var out = {};
    var map = {
      bg: "--bg", text: "--text", sub: "--sub", accent: "--accent",
      ok: "--ok", warn: "--warn", danger: "--danger", pubBall: "--pub-ball-bg", paperA: "--paper-a"
    };
    Object.keys(map).forEach(function (k) {
      var hex = teNormHex(vars && vars[map[k]]);
      if (hex) out[k] = hex;
    });
    return out;
  }

  function teFillInputs(seeds) {
    TE_ALL_SEEDS.forEach(function (d) {
      var v = teNormHex(seeds[d.key]) || "";
      var c = $("#" + d.id), h = $("#" + d.id + "Hex");
      if (c && v) c.value = v;
      if (h) h.value = v;
    });
  }

  function teReadSeeds() {
    var out = {};
    TE_ALL_SEEDS.forEach(function (d) {
      var h = $("#" + d.id + "Hex");
      var v = h ? teNormHex(h.value) : "";
      if (v) out[d.key] = v;
    });
    return out;
  }

  function teContrastRow(label, a, b) {
    var r = teContrast(a, b);
    var grade = r >= 7 ? "good" : (r >= 4.5 ? "ok" : "low");
    var word = r >= 7 ? "很好" : (r >= 4.5 ? "达标" : "偏低");
    return '<div class="te-check" data-g="' + grade + '"><span class="te-ck-name">' + esc(label) + '</span>' +
      '<b class="te-ck-ratio">' + r.toFixed(1) + ':1</b><em class="te-ck-word">' + word + '</em></div>';
  }

  function teDrawChecks(vars) {
    var box = $("#teChecks");
    if (!box) return;
    box.innerHTML =
      teContrastRow("正文 / 底色", vars["--text"], vars["--bg"]) +
      teContrastRow("次要文字 / 底色", vars["--sub"], vars["--bg"]) +
      teContrastRow("强调色 / 底色", vars["--accent"], vars["--bg"]) +
      teContrastRow("按钮文字 / 强调色", vars["--on-accent"], vars["--accent"]) +
      teContrastRow("纸页文字 / 纸页", vars["--paper-ink"], vars["--paper-a"]) +
      teContrastRow("状态色 / 底色", vars["--ok"], vars["--bg"]) +
      teContrastRow("发布球文字 / 球色", vars["--pub-ball-ink"], vars["--pub-ball-bg"]);
  }

  function teDrawMiniPreview(vars) {
    var box = $("#tePreview");
    if (!box) return;
    Object.keys(vars).forEach(function (k) { box.style.setProperty(k, String(vars[k])); });
  }

  function teRefreshPreview() {
    var seeds = teReadSeeds();
    var dark = !!($("#teDark") && $("#teDark").checked);
    var vars = teDeriveVars(seeds, dark);
    teEdit.seeds = seeds;
    teEdit.dark = dark;
    teEdit.vars = vars;
    tePreviewVars(vars, dark);
    teDrawChecks(vars);
    teDrawMiniPreview(vars);
  }

  function openThemeEditor(opts) {
    var m = $("#themeEditor");
    if (!m) return;
    opts = (opts && typeof opts === "object") ? opts : {};
    var seeds = null, name = "", dark = document.body.classList.contains("dark");
    teEdit.id = "";
    teEdit.base = "";
    teEdit.prevTheme = document.body.dataset.theme || "parchment";

    if (opts.id && CUSTOM_THEMES[opts.id]) {
      var ex = CUSTOM_THEMES[opts.id];
      teEdit.id = opts.id;
      teEdit.base = ex.base || "";
      name = ex.name || "";
      dark = !!ex.dark;
      seeds = (ex.seeds && Object.keys(ex.seeds).length) ? ex.seeds : teSeedsFromVars(ex.vars);
      if (!Object.keys(seeds).length) seeds = teSeedsFromCurrent();
    } else {
      seeds = teSeedsFromCurrent();
      name = "自定义 " + (Object.keys(CUSTOM_THEMES).length + 1);
    }
    if (!teEdit.base) teEdit.base = teEdit.prevTheme;
    teFillInputs(seeds);

    var nameEl = $("#teName"), darkEl = $("#teDark"), titleEl = $("#teTitle"), delBtn = $("#teDelete");
    if (nameEl) nameEl.value = name;
    if (darkEl) darkEl.checked = !!dark;
    if (titleEl) titleEl.textContent = teEdit.id ? "编辑自定义主题" : "新建自定义主题";
    if (delBtn) delBtn.hidden = !teEdit.id;

    m.hidden = false;
    teEdit.open = true;
    teRefreshPreview();
    if (nameEl) {
      setTimeout(function () {
        if (m.hidden) return;
        nameEl.focus();
        if (!teEdit.id) nameEl.select();
      }, 40);
    }
  }

  function teCloseEditor(keepPreview) {
    var m = $("#themeEditor");
    if (!m || m.hidden) return;
    m.hidden = true;
    teEdit.open = false;
    if (!keepPreview) applyTheme(teEdit.prevTheme || "parchment");
  }

  function teBuildTheme(themeId) {
    var seeds = teReadSeeds();
    var dark = !!($("#teDark") && $("#teDark").checked);
    var nameEl = $("#teName");
    var name = String((nameEl && nameEl.value) || "").trim().slice(0, 24) || "自定义主题";
    var t = {
      name: name,
      dark: dark,
      base: teEdit.base || "",
      seeds: seeds,
      vars: teDeriveVars(seeds, dark)
    };
    if (themeId) t.id = themeId;
    return t;
  }

  function teApplySaved(savedTheme, savedId) {
    CUSTOM_THEMES[savedId] = savedTheme;
    tePersistLocal();
    teCloseEditor(true);
    paintCustomThemeChips();
    applyTheme(savedId);
    if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
    flashStatus("自定义主题已保存：" + (savedTheme.name || "自定义主题"), "ok");
  }

  function teSaveClick() {
    var nameEl = $("#teName");
    var nm = String((nameEl && nameEl.value) || "").trim();
    if (!nm) {
      if (nameEl) nameEl.focus();
      flashStatus("先给这套配色起个名字", "warn");
      return;
    }
    var t = teBuildTheme(teEdit.id || "");
    if (!teEdit.id && Object.keys(CUSTOM_THEMES).length >= TE_MAX) {
      flashStatus("自定义主题最多 " + TE_MAX + " 套，先删掉几套吧", "warn");
      return;
    }
    if (window.WSAPI && window.WSAPI.available && window.WSAPI.themeSave) {
      window.WSAPI.themeSave(t).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "保存失败");
        var saved = r.theme || t;
        teApplySaved(saved, r.id || saved.id || t.id);
      }).catch(function (e) {
        flashStatus("保存失败：" + ((e && e.message) || ""), "err");
      });
      return;
    }
    /* 浏览器模式：只存 localStorage */
    var localId = teEdit.id || ("custom-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    t.id = localId;
    t.updatedAt = new Date().toISOString();
    teApplySaved(t, localId);
  }

  function teDeleteClick() {
    var id = teEdit.id;
    if (!id || !CUSTOM_THEMES[id]) return;
    var nm = CUSTOM_THEMES[id].name || "自定义主题";
    askConfirm("删除自定义主题", "「" + nm + "」会被删掉，正在用它的话会回到「暖炭陶土」。", { danger: true, okLabel: "删除" }).then(function (yes) {
      if (!yes) return;
      function done() {
        delete CUSTOM_THEMES[id];
        tePersistLocal();
        teCloseEditor(true);
        if ((document.body.dataset.theme || "") === id) applyTheme("parchment");
        paintCustomThemeChips();
        if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
        flashStatus("已删除自定义主题：" + nm, "ok");
      }
      if (window.WSAPI && window.WSAPI.available && window.WSAPI.themeDelete) {
        window.WSAPI.themeDelete(id).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
          done();
        }).catch(function (e) { flashStatus("删除失败：" + ((e && e.message) || ""), "err"); });
      } else {
        done();
      }
    });
  }

  /* ---------- 事件绑定 ---------- */
  (function bindThemeEditor() {
    function bindColor(id) {
      var c = $("#" + id), h = $("#" + id + "Hex");
      if (!c || !h) return;
      c.addEventListener("input", function () { h.value = c.value; teRefreshPreview(); });
      c.addEventListener("change", function () { h.value = c.value; teRefreshPreview(); });
      h.addEventListener("input", function () {
        var n = teNormHex(h.value);
        if (n) { c.value = n; teRefreshPreview(); }
      });
      h.addEventListener("change", function () {
        var n = teNormHex(h.value);
        if (n) { h.value = n; c.value = n; teRefreshPreview(); }
      });
    }
    TE_ALL_SEEDS.forEach(function (d) { bindColor(d.id); });

    var darkEl = $("#teDark");
    if (darkEl) darkEl.addEventListener("change", teRefreshPreview);

    var saveBtn = $("#teSave"), cancelBtn = $("#teCancel"), delBtn = $("#teDelete");
    if (saveBtn) saveBtn.addEventListener("click", teSaveClick);
    if (cancelBtn) cancelBtn.addEventListener("click", function () { teCloseEditor(false); });
    if (delBtn) delBtn.addEventListener("click", teDeleteClick);

    var m = $("#themeEditor");
    if (m) m.addEventListener("click", function (e) { if (e.target === m) teCloseEditor(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && m && !m.hidden) { e.preventDefault(); teCloseEditor(false); }
    });

    var newBtn = $("#btnThemeNew");
    if (newBtn) newBtn.addEventListener("click", function () { openThemeEditor({}); });

    var box = $("#themeGridCustom");
    if (box) {
      box.addEventListener("click", function (e) {
        var editBtn = e.target.closest ? e.target.closest("[data-edit]") : null;
        if (editBtn) { openThemeEditor({ id: editBtn.getAttribute("data-edit") }); return; }
        var delBtn2 = e.target.closest ? e.target.closest("[data-del]") : null;
        if (delBtn2) { teDeleteById(delBtn2.getAttribute("data-del")); return; }
        var chip = e.target.closest ? e.target.closest(".theme-chip") : null;
        if (!chip) return;
        var cid = chip.getAttribute("data-theme");
        if (!CUSTOM_THEMES[cid]) return;
        applyTheme(cid);
        if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
        flashStatus("配色：" + (CUSTOM_THEMES[cid].name || "自定义主题"), "ok");
      });
    }

    /* 启动：先把本地缓存里的自定义主题画出来（真实数据在 loadSettings 里异步再拉一次） */
    teLoadLocal();
    paintCustomThemeChips();
  })();

  /* 色卡上的 ✕ 直接删（与编辑器里的删除按钮走同一套确认流程） */
  function teDeleteById(id) {
    var t = CUSTOM_THEMES[id];
    if (!t) return;
    var nm = t.name || "自定义主题";
    askConfirm("删除自定义主题", "「" + nm + "」会被删掉，正在用它的话会回到「暖炭陶土」。", { danger: true, okLabel: "删除" }).then(function (yes) {
      if (!yes) return;
      function done() {
        delete CUSTOM_THEMES[id];
        tePersistLocal();
        if ((document.body.dataset.theme || "") === id) applyTheme("parchment");
        paintCustomThemeChips();
        if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
        flashStatus("已删除自定义主题：" + nm, "ok");
      }
      if (window.WSAPI && window.WSAPI.available && window.WSAPI.themeDelete) {
        window.WSAPI.themeDelete(id).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
          done();
        }).catch(function (e) { flashStatus("删除失败：" + ((e && e.message) || ""), "err"); });
      } else {
        done();
      }
    });
  }
