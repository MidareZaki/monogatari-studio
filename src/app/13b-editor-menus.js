  /* ================================================================
     文字样式与浮动菜单：调色盘 / 右键格式菜单 / 插入内容菜单 / 分割线 / 批注 / 提示
     ================================================================ */
  function styleSelection() {
    var v = cmSerial;
    if (!v) return null;
    var s = v.state.selection.main;
    if (s.empty) { flashStatus("先在正文里选中一段文字", "warn"); return null; }
    return { view: v, from: s.from, to: s.to };
  }

  function applyStyleKind(kind, value, okMsg) {
    if (!textStyle) return;
    var sel = styleSelection();
    if (!sel) return;
    var on = textStyle.apply(sel.view, kind, value, sel.from, sel.to);
    try { sel.view.dispatch({ selection: { anchor: sel.from, head: sel.to } }); sel.view.focus(); } catch (e) { /* 忽略 */ }
    markDirty();
    flashStatus(on ? okMsg : "已取消该样式", "ok");
  }

  function clearStyleSelection() {
    if (!textStyle) return;
    var sel = styleSelection();
    if (!sel) return;
    textStyle.clearRange(sel.view, sel.from, sel.to);
    try { sel.view.dispatch({ selection: { anchor: sel.from, head: sel.to } }); sel.view.focus(); } catch (e) { /* 忽略 */ }
    markDirty();
    flashStatus("已清除选中文字的样式", "ok");
  }

  /* ---------- 通用浮层定位与点击外部 / Esc 自动关闭 ---------- */
  function popPlace(el, x, y, anchor) {
    /* 统一处理 body zoom 下的 fixed 定位（与 util.openMenu 同一套换算） */
    var zoom = 1;
    try { zoom = parseFloat(document.body.style.zoom) || 1; } catch (e) { zoom = 1; }
    if (!(zoom > 0.1)) zoom = 1;
    var vw = window.innerWidth / zoom;
    var vh = window.innerHeight / zoom;
    var edge = 8 / zoom;
    var w = el.offsetWidth || 220;
    var h = el.offsetHeight || 120;
    var px, py;
    if (anchor && anchor.getBoundingClientRect) {
      var r = anchor.getBoundingClientRect();
      px = r.left / zoom;
      py = r.top / zoom - h - 6 / zoom;
      if (py < edge) py = r.bottom / zoom + 6 / zoom;
    } else {
      px = x / zoom;
      py = y / zoom;
    }
    el.style.left = Math.max(edge, Math.min(px, vw - w - edge)) + "px";
    el.style.top = Math.max(edge, Math.min(py, vh - h - edge)) + "px";
  }

  var popovers = [];
  function registerPopover(selector, getEl) {
    popovers.push({ selector: selector, getEl: getEl });
  }
  function closePopover(el) { if (el) el.hidden = true; }

  document.addEventListener("click", function (e) {
    popovers.forEach(function (p) {
      var el = p.getEl();
      if (el && !el.hidden && !(e.target.closest && e.target.closest(p.selector))) {
        closePopover(el);
      }
    });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    popovers.forEach(function (p) { closePopover(p.getEl()); });
  });

  /* ---------- Word 风格横向色块调色盘（文字色 / 高亮色共用） ---------- */
  function swatchHTML(list, attr) {
    list = list || STYLE_COLORS;
    attr = attr || "data-c";
    return '<button class="cp-sw cp-auto" ' + attr + '="" title="默认" aria-label="默认"></button>' +
      list.map(function (c) {
        return '<button class="cp-sw" ' + attr + '="' + c[1] + '" style="background:' + c[1] +
          '" title="' + c[0] + '" aria-label="' + c[0] + '"></button>';
      }).join("");
  }

  function createSwatchPalette(opts) {
    var el = null;
    registerPopover("#" + opts.id, function () { return el; });
    return {
      open: function (anchor, x, y) {
        if (!el) {
          el = document.createElement("div");
          el.className = "colorpal";
          el.id = opts.id;
          el.hidden = true;
          el.innerHTML = swatchHTML(opts.list, opts.attr);
          document.body.appendChild(el);
          el.addEventListener("click", function (e) {
            var b = e.target.closest(".cp-sw");
            if (!b) return;
            e.stopPropagation();
            closePopover(el);
            var col = b.getAttribute(opts.attr) || "";
            applyStyleKind(opts.kind, col, col ? opts.onMsg : opts.offMsg);
          });
        }
        el.hidden = false;
        popPlace(el, x || 0, y || 0, anchor || null);
      }
    };
  }

  var colorPal = createSwatchPalette({
    id: "colorPal",
    list: STYLE_COLORS,
    attr: "data-c",
    kind: "c",
    onMsg: "文字颜色已改变",
    offMsg: "已恢复默认颜色"
  });
  var hlPal = createSwatchPalette({
    id: "hlPal",
    list: STYLE_HIGHLIGHTS,
    attr: "data-h",
    kind: "h",
    onMsg: "文字高亮已改变",
    offMsg: "已取消高亮"
  });
  function styleColorMenu(anchor, x, y) { colorPal.open(anchor, x, y); }
  function openHlPal(anchor, x, y) { hlPal.open(anchor, x, y); }

  /* ---------- Word 风格右键菜单：顶部格式化条 + 标准菜单项 ---------- */
  var wordMenuEl = null;
  registerPopover("#wordMenu", function () { return wordMenuEl; });
  function wordMenuNode() {
    if (wordMenuEl) return wordMenuEl;
    var el = document.createElement("div");
    wordMenuEl = el;
    el.className = "wordmenu";
    el.id = "wordMenu";
    el.hidden = true;
    el.innerHTML =
      '<div class="wm-tools">' +
        '<button class="wm-ic wm-b" data-wm="b" title="加粗">B</button>' +
        '<button class="wm-ic wm-i" data-wm="i" title="斜体">I</button>' +
        '<button class="wm-ic wm-u" data-wm="u" title="下划线">U</button>' +
      '</div>' +
      '<div class="wm-colors">' + swatchHTML(STYLE_COLORS, "data-c") + '</div>' +
      '<div class="wm-colors wm-hl">' + swatchHTML(STYLE_HIGHLIGHTS, "data-h") + '</div>' +
      '<div class="wm-div"></div>' +
      '<button class="wm-item" data-wm="cut"><span>剪切</span><em>Ctrl+X</em></button>' +
      '<button class="wm-item" data-wm="copy"><span>复制</span><em>Ctrl+C</em></button>' +
      '<button class="wm-item" data-wm="paste"><span>粘贴</span><em>Ctrl+V</em></button>' +
      '<div class="wm-div"></div>' +
      '<button class="wm-item" data-wm="selectall"><span>全选</span><em>Ctrl+A</em></button>' +
      '<button class="wm-item" data-wm="clear"><span>清除文字样式</span></button>';
    document.body.appendChild(el);
    el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-wm],[data-c],[data-h]");
      if (!b) return;
      e.stopPropagation();
      if (b.hasAttribute("data-h")) {
        var hcol = b.getAttribute("data-h") || "";
        closePopover(wordMenuEl);
        applyStyleKind("h", hcol, hcol ? "文字高亮已改变" : "已取消高亮");
        return;
      }
      if (b.hasAttribute("data-c")) {
        var col = b.getAttribute("data-c") || "";
        closePopover(wordMenuEl);
        applyStyleKind("c", col, col ? "文字颜色已改变" : "已恢复默认颜色");
        return;
      }
      var wm = b.getAttribute("data-wm");
      closePopover(wordMenuEl);
      if (wm === "b") applyStyleKind("b", 1, "已加粗选中文字");
      else if (wm === "i") applyStyleKind("i", 1, "已设为斜体");
      else if (wm === "u") applyStyleKind("u", 1, "已加下划线");
      else if (wm === "cut") editAction("cut");
      else if (wm === "copy") editAction("copy");
      else if (wm === "paste") editAction("paste");
      else if (wm === "selectall") editAction("selectall");
      else if (wm === "clear") clearStyleSelection();
    });
    return el;
  }
  function openWordMenu(x, y) {
    var el = wordMenuNode();
    el.hidden = false;
    popPlace(el, x, y, null);
  }

  /* ================================================================
     「插入内容」专用右键菜单（批注 / 分割线 / 文字块）
     跟普通菜单、Word 菜单都分开：右键点在插入的内容上才弹，删除只能走这里。
     ================================================================ */
  var insMenuEl = null;
  var insMenuActs = [];
  function closeInsertMenu() { closePopover(insMenuEl); }
  registerPopover("#insMenu", function () { return insMenuEl; });
  function insertMenuNode() {
    if (insMenuEl) return insMenuEl;
    var el = document.createElement("div");
    insMenuEl = el;
    el.className = "insmenu";
    el.id = "insMenu";
    el.hidden = true;
    document.body.appendChild(el);
    el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ii]");
      if (!b) return;
      e.stopPropagation();
      var fn = insMenuActs[Number(b.getAttribute("data-ii"))];
      closePopover(insMenuEl);
      if (fn) fn();
    });
    return el;
  }
  function openInsertMenu(title, items, x, y) {
    var el = insertMenuNode();
    insMenuActs = [];
    el.innerHTML = "";
    var hd = document.createElement("div");
    hd.className = "im-title";
    hd.textContent = title || "插入内容";
    el.appendChild(hd);
    (items || []).forEach(function (it, i) {
      var b = document.createElement("button");
      b.setAttribute("data-ii", String(i));
      if (it.danger) b.className = "danger";
      b.textContent = it.label;
      el.appendChild(b);
      insMenuActs.push(it.act);
    });
    el.hidden = false;
    el.classList.remove("open");
    void el.offsetHeight;
    el.classList.add("open");
    popPlace(el, x, y, null);
  }

  /* 右键位置落在哪段「插入内容」上：批注 / 分割线 / 文字块（引文·诗词·书信文书） */
  function insertHitAt(v, pos) {
    if (pos == null) return null;
    var line = v.state.doc.lineAt(pos);
    var text = line.text;
    var re = /【批注：([^】\n]*)】/g, m;
    while ((m = re.exec(text))) {
      var s0 = line.from + m.index;
      var e0 = s0 + m[0].length;
      if (pos >= s0 && pos <= e0) return { kind: "anno", from: s0, to: e0 };
    }
    if (isDividerLineText(text)) return { kind: "divider", lineFrom: line.from };
    if (textStyle) {
      var val;
      try { val = v.state.field(textStyle.field); } catch (err) { val = null; }
      if (val) {
        var kinds = [["q", "引文"], ["v", "诗词"], ["l", "书信文书"]];
        for (var i = 0; i < kinds.length; i++) {
          var list = val[kinds[i][0]] || [];
          for (var j = 0; j < list.length; j++) {
            if (pos >= list[j][0] && pos <= list[j][1]) {
              return { kind: "block", bk: kinds[i][0], label: kinds[i][1],
                       from: list[j][0], to: list[j][1] };
            }
          }
        }
      }
    }
    return null;
  }

  function openInsertMenuFor(hit, v, x, y) {
    if (hit.kind === "anno") {
      openInsertMenu("批注", [{
        label: "删除批注", danger: true,
        act: function () {
          v.dispatch({ changes: { from: hit.from, to: hit.to, insert: "" } });
          flashStatus("已删除批注", "ok");
          v.focus();
        }
      }], x, y);
      return;
    }
    if (hit.kind === "divider") {
      openInsertMenu("分割线", [{
        label: "删除分割线", danger: true,
        act: function () {
          var ln = v.state.doc.lineAt(hit.lineFrom);
          if (isDividerLineText(ln.text)) removeDividerLineAt(v, ln);
          flashStatus("已删除分割线", "ok");
          v.focus();
        }
      }], x, y);
      return;
    }
    if (hit.kind === "block") {
      openInsertMenu(hit.label || "文字块", [{
        label: "删除文字块（恢复正文）", danger: true,
        act: function () {
          textStyle.clearBlocks(v, hit.from, hit.to);
          markDirty();
          flashStatus("已恢复正文", "ok");
          v.focus();
        }
      }], x, y);
    }
  }

  function styleFontMenu(anchor) {
    openMenu([
      { label: "宋体", act: function () { applyStyleKind("f", "song", "字体：宋体"); } },
      { label: "黑体", act: function () { applyStyleKind("f", "hei", "字体：黑体"); } },
      { label: "楷体", act: function () { applyStyleKind("f", "kai", "字体：楷体"); } },
      { label: "仿宋", act: function () { applyStyleKind("f", "fang", "字体：仿宋"); } },
      { label: "微软雅黑", act: function () { applyStyleKind("f", "yahei", "字体：微软雅黑"); } },
      { sep: true },
      { label: "恢复默认字体", act: function () { applyStyleKind("f", "", "已恢复默认字体"); } }
    ], { anchor: anchor, placement: "up" });
  }

  function syncStyleToolbarActive(state) {
    if (!textStyle || !state) return;
    var val = null;
    try { val = state.field(textStyle.field); } catch (_err) { val = null; }
    var sel = state.selection.main;
    function hasKind(k) {
      if (!val || !val[k] || !val[k].length) return false;
      return val[k].some(function (r) {
        return sel.empty ? (r[0] <= sel.head && sel.head <= r[1]) : (sel.from < r[1] && sel.to > r[0]);
      });
    }
    var map = [
      ["#btnStyleBold", "b"],
      ["#btnStyleItalic", "i"],
      ["#btnStyleUnderline", "u"],
      ["#btnStyleColor", "c"],
      ["#btnStyleFont", "f"],
      ["#btnStyleHighlight", "h"]
    ];
    map.forEach(function (pair) {
      var btn = $(pair[0]);
      if (btn) btn.classList.toggle("on", hasKind(pair[1]));
    });
  }

  (function bindTextStyleUI() {
    function on(sel, fn) { var el = $(sel); if (el) el.addEventListener("click", fn); }
    on("#btnStyleBold", function () { applyStyleKind("b", 1, "已加粗选中文字"); });
    on("#btnStyleItalic", function () { applyStyleKind("i", 1, "已设为斜体"); });
    on("#btnStyleUnderline", function () { applyStyleKind("u", 1, "已加下划线"); });
    on("#btnStyleFont", function (e) { e.stopPropagation(); styleFontMenu(this); });
    on("#btnStyleColor", function (e) { e.stopPropagation(); styleColorMenu(this); });
    on("#btnStyleHighlight", function (e) { e.stopPropagation(); openHlPal(this); });
    on("#btnStyleClear", clearStyleSelection);
    var ind = $("#btnStyleIndent");
    function syncIndent() {
      if (!ind) return;
      var onNow = document.body.classList.contains("serial-indent");
      ind.classList.toggle("on", onNow);
      ind.title = onNow ? "关闭首行缩进两格" : "首行缩进两格（每段开头空两格）";
      ind.setAttribute("aria-pressed", onNow ? "true" : "false");
    }
    try {
      if (localStorage.getItem("ws.serialIndent") === "1") document.body.classList.add("serial-indent");
    } catch (e) { /* 忽略 */ }
    syncIndent();
    if (ind) ind.addEventListener("click", function () {
      var onNow = document.body.classList.toggle("serial-indent");
      try { localStorage.setItem("ws.serialIndent", onNow ? "1" : "0"); } catch (e) { /* 忽略 */ }
      syncIndent();
      flashStatus(onNow ? "已开启首行缩进两格" : "已关闭首行缩进", "ok");
    });

    /* 选中文字悬浮格式条（适配 Lucian #140） */
    var selBar = document.createElement("div");
    selBar.id = "selFormatBar";
    selBar.className = "sel-fmt-bar";
    selBar.hidden = true;
    selBar.innerHTML =
      '<button type="button" data-sfmt="b" title="加粗"><b>B</b></button>' +
      '<button type="button" data-sfmt="i" title="斜体"><i>I</i></button>' +
      '<button type="button" data-sfmt="u" title="下划线"><u>U</u></button>' +
      '<button type="button" data-sfmt="h" title="高亮标记">高亮</button>' +
      '<button type="button" data-sfmt="q" title="引文段落">❝ 引文</button>' +
      '<button type="button" data-sfmt="copy" title="复制选中文字">复制</button>';
    document.body.appendChild(selBar);

    selBar.addEventListener("mousedown", function (e) { e.preventDefault(); });
    selBar.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-sfmt]");
      if (!btn) return;
      var k = btn.dataset.sfmt;
      if (k === "b") applyStyleKind("b", 1, "已加粗选中文字");
      else if (k === "i") applyStyleKind("i", 1, "已设为斜体");
      else if (k === "u") applyStyleKind("u", 1, "已加下划线");
      else if (k === "h") applyStyleKind("h", "#f2c94c", "已高亮选中文字");
      else if (k === "q") applyBlockKind("q", "已设为引文");
      else if (k === "copy") {
        var v = currentCM();
        if (v && v.state) {
          var s = v.state.selection.main;
          var txt = v.state.sliceDoc(s.from, s.to);
          if (txt && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt).then(function () { flashStatus("已复制选中文字", "ok"); }).catch(function () {});
          }
        }
      }
      setTimeout(updateSelBar, 40);
    });

    var selTimer = 0;
    function hideSelBar() { selBar.hidden = true; }
    function updateSelBar() {
      var modeNow = document.body.dataset.mode;
      if ((modeNow !== "daily" && modeNow !== "serial") || document.body.classList.contains("settings-open") || document.body.classList.contains("trash-open")) {
        hideSelBar(); return;
      }
      var v = currentCM();
      if (!v || !v.hasFocus || !v.state || !v.coordsAtPos) { hideSelBar(); return; }
      var sel = v.state.selection.main;
      if (!sel || sel.empty || sel.to - sel.from < 1) { hideSelBar(); return; }
      var c1 = v.coordsAtPos(sel.from), c2 = v.coordsAtPos(sel.to);
      if (!c1 || !c2) { hideSelBar(); return; }
      var z = 1;
      try { z = parseFloat(document.body.style.zoom) || 1; } catch (err) { z = 1; }
      if (!(z > 0.1)) z = 1;
      selBar.hidden = false;
      var bw = selBar.offsetWidth || 240, bh = selBar.offsetHeight || 32;
      var midX = ((c1.left + c2.left) * 0.5) / z;
      var topY = (Math.min(c1.top, c2.top) / z) - bh - 8;
      if (topY < 48) topY = (Math.max(c1.bottom, c2.bottom) / z) + 8;
      var vw = window.innerWidth / z;
      var leftX = Math.max(10, Math.min(midX - bw * 0.5, vw - bw - 10));
      selBar.style.left = leftX.toFixed(1) + "px";
      selBar.style.top = topY.toFixed(1) + "px";
    }
    function schedSelBar() { clearTimeout(selTimer); selTimer = setTimeout(updateSelBar, 70); }
    document.addEventListener("mouseup", schedSelBar);
    document.addEventListener("keyup", schedSelBar);
    document.addEventListener("scroll", hideSelBar, true);
  })();


  /* ================================================================
     分割线快捷插入 / 文字块（引文 / 诗词 / 书信文书 / 恢复正文 / 插入批注）
     ================================================================ */
  function dividerText(style) {
    return "————————" + style + "————————";
  }

  function isDividerLineText(t) {
    var style = String(typeof dividerStyle === "string" ? dividerStyle : "").trim();
    var tx = String(t || "").trim();
    if (!style || !tx) return false;
    return tx === style || tx === ("————————" + style + "————————");
  }

  /* 整行删掉一条分割线（连带它后面那一个换行；最后一行带上前面的换行） */
  function removeDividerLineAt(view, line) {
    var doc = view.state.doc;
    var from = line.from, to = line.to;
    if (to < doc.length) to += 1;
    else if (from > 0) from -= 1;
    var newLen = doc.length - (to - from);
    view.dispatch({
      changes: { from: from, to: to, insert: "" },
      selection: { anchor: Math.min(from, newLen) }
    });
    return true;
  }

  function dividerKeyDelete(view, dir) {
    var st = view.state, sel = st.selection.main;
    if (!sel.empty) return false;
    var line = st.doc.lineAt(sel.head);
    /* 分割线是「插入的内容」：退格/Delete 都不动它（不拆成文本，也不整行删），
       删除走右键专用菜单 */
    if (isDividerLineText(line.text)) return true;
    if (dir === "back" && sel.head === line.from && line.number > 1) {
      var prev = st.doc.line(line.number - 1);
      if (isDividerLineText(prev.text)) return true;
    }
    if (dir === "fwd" && sel.head === line.to && line.number < st.doc.lines) {
      var next = st.doc.line(line.number + 1);
      if (isDividerLineText(next.text)) return true;
    }
    return false;
  }

  /* 行内批注【批注：…】：编辑内容（退格/删除）时不许把前缀或收尾的 】 拆掉，
     否则正则不再命中就会「退回成普通文本」。空批注按退格可整条删掉。 */
  function annoKeyDelete(view, dir) {
    var st = view.state, sel = st.selection.main;
    if (!sel.empty) return false;
    var line = st.doc.lineAt(sel.head);
    var text = line.text;
    if (text.indexOf("【批注：") < 0) return false;
    var re = /【批注：([^】\n]*)】/g, m;
    while ((m = re.exec(text))) {
      var s0 = line.from + m.index;
      var e0 = s0 + m[0].length;
      var cStart = s0 + 4;            /* 【批注： 之后的正文起点 */
      var cEnd = e0 - 1;              /* 】 的位置 */
      var pos = sel.head;
      if (pos < s0 || pos > e0) continue;
      if (dir === "back") {
        if (pos > s0 && pos <= cStart) return true;   /* 别删到【批注： 前缀 */
        if (pos === e0) {
          /* 光标紧跟 】 后：空批注什么都不做；非空则删正文最后一个字（不碰 】） */
          if (m[1].length > 0) {
            view.dispatch({ changes: { from: cEnd - 1, to: cEnd, insert: "" },
                            selection: { anchor: cEnd - 1 } });
          }
          return true;
        }
        return false;
      }
      /* Delete（向后删） */
      if (pos >= s0 && pos < cStart) return true;      /* 别删到前缀 */
      if (pos === cEnd) return true;                   /* 别删 】 */
      return false;
    }
    return false;
  }

  function dividerKeyEnter(view) {
    var st = view.state, sel = st.selection.main;
    if (!sel.empty) return false;
    var line = st.doc.lineAt(sel.head);
    if (!isDividerLineText(line.text)) return false;
    /* 回车不拆分割线：在它后面另起一行 */
    view.dispatch({
      changes: { from: line.to, to: line.to, insert: "\n" },
      selection: { anchor: line.to + 1 }
    });
    return true;
  }

  function insertDividerLine() {
    var v = writingEditor();
    if (!v) return;
    var style = String(typeof dividerStyle === "string" ? dividerStyle : "").trim() || "★   ★   ★";
    var full = dividerText(style);
    var sel = v.state.selection.main;
    var line = v.state.doc.lineAt(sel.from);
    if (!line.text.trim()) {
      v.dispatch({ changes: { from: line.from, to: line.to, insert: full },
                   selection: { anchor: line.from + full.length } });
    } else {
      var ins = "\n" + full;
      v.dispatch({ changes: { from: line.to, to: line.to, insert: ins },
                   selection: { anchor: line.to + ins.length } });
    }
    markDirty();
    flashStatus("已插入分割线：" + full, "ok");
    v.focus();
  }

  var BLOCK_PLACEHOLDER = { q: "引用的内容", v: "一行一句", l: "首行填写称谓，末行填写落款" };

  function applyBlockKind(kind, okMsg) {
    if (!textStyle) return;
    var v = writingEditor();
    if (!v) return;
    var sel = v.state.selection.main;
    var from = v.state.doc.lineAt(sel.from).from;
    var to = v.state.doc.lineAt(sel.to).to;
    /* 空行上点块：先塞一份占位文字（仿 NS placeholder），不然块样式套在 0 长范围上什么都不出现 */
    if (!v.state.sliceDoc(from, to).trim()) {
      var ph = BLOCK_PLACEHOLDER[kind] || "";
      if (ph) {
        v.dispatch({ changes: { from: from, to: to, insert: ph },
                     selection: { anchor: from, head: from + ph.length } });
        to = from + ph.length;
      }
    }
    var on = textStyle.apply(v, kind, 1, from, to);
    markDirty();
    flashStatus(on ? okMsg : "已恢复正文", "ok");
    v.focus();
  }

  function clearBlockKinds() {
    if (!textStyle) return;
    var v = writingEditor();
    if (!v) return;
    var sel = v.state.selection.main;
    var from = v.state.doc.lineAt(sel.from).from;
    var to = v.state.doc.lineAt(sel.to).to;
    textStyle.clearBlocks(v, from, to);
    markDirty();
    flashStatus("已恢复正文", "ok");
  }

  /* 选区所在的这一句在哪结束：往后找 。！？!?… 或换行，标点后面（含引号）就是“句子末尾” */
  function sentenceEndAfter(doc, pos) {
    var text = doc.toString();
    var i = pos;
    var stop = "。！？!?…\n";
    while (i < text.length && stop.indexOf(text[i]) < 0) i++;
    if (i < text.length && text[i] !== "\n") {
      i++;
      while (i < text.length && "”’」』）)]】".indexOf(text[i]) >= 0) i++;
    }
    return Math.max(pos, Math.min(i, text.length));
  }

  function insertAnnotation() {
    var v = writingEditor();
    if (!v) return;
    var sel = v.state.selection.main;
    var pos = sel.to;
    if (!sel.empty) pos = sentenceEndAfter(v.state.doc, sel.to);
    var body = "【批注：】";
    v.dispatch({
      changes: { from: pos, to: pos, insert: body },
      selection: { anchor: pos + 4 }     /* 光标落在 ：和 】 之间，直接打字写批注 */
    });
    markDirty();
    flashStatus("已插入批注标签：直接打字写批注，字多了会自动收成小标签", "ok");
    v.focus();
  }

  function openBlockMenu(anchor) {
    openMenu([
      { label: "引文", act: function () { applyBlockKind("q", "已设为引文"); } },
      { label: "诗词", act: function () { applyBlockKind("v", "已设为诗词"); } },
      { label: "书信文书", act: function () { applyBlockKind("l", "已设为书信文书"); } },
      { label: "恢复正文", act: clearBlockKinds },
      { sep: true },
      { label: "插入批注", act: insertAnnotation }
    ], { anchor: anchor, placement: "up" });
  }

  (function bindDividerAndBlocks() {
    var dv = $("#btnInsertDivider");
    if (dv) dv.addEventListener("click", insertDividerLine);
    var bm = $("#btnBlockMenu");
    if (bm) bm.addEventListener("click", function (e) { e.stopPropagation(); openBlockMenu(this); });
  })();

  /* ================================================================
     图标悬浮提示：自绘 tooltip，悬停立刻出现，带过渡（比系统 title 快）
     ================================================================ */
  (function initIconTips() {
    var tip = null;
    var cur = null;
    function ensureTip() {
      if (!tip) {
        tip = document.createElement("div");
        tip.className = "wstip";
        document.body.appendChild(tip);
      }
      return tip;
    }
    function hideTip() {
      if (tip) tip.classList.remove("on");
      cur = null;
    }
    function showTip(el) {
      var txt = el.getAttribute("data-tip") || el.getAttribute("title") || el.getAttribute("aria-label") || "";
      if (!txt) return;
      if (el.hasAttribute("title")) {
        /* 换成 data-tip，避免系统原生 title 再弹一份 */
        el.setAttribute("data-tip", txt);
        el.removeAttribute("title");
      }
      cur = el;
      var t = ensureTip();
      t.textContent = txt;
      t.classList.add("on");
      var zoom = 1;
      try { zoom = parseFloat(document.body.style.zoom) || 1; } catch (e) { zoom = 1; }
      if (!(zoom > 0.1)) zoom = 1;
      var r = el.getBoundingClientRect();
      var vw = window.innerWidth / zoom;
      var vh = window.innerHeight / zoom;
      var w = t.offsetWidth;
      var h = t.offsetHeight;
      var x = r.left / zoom + r.width / (2 * zoom) - w / 2;
      var y = r.top / zoom - h - 8 / zoom;
      if (y < 4) y = r.bottom / zoom + 8 / zoom;
      x = Math.max(4, Math.min(x, vw - w - 4));
      if (y > vh - h - 4) y = vh - h - 4;
      t.style.left = x + "px";
      t.style.top = y + "px";
    }
    document.addEventListener("mouseover", function (e) {
      var el = e.target && e.target.closest && e.target.closest(".bt-btn, .wm-ic, .winbtn, .sf-ic, .citem");
      if (!el) { if (cur) hideTip(); return; }
      if (el === cur) return;
      showTip(el);
    });
    document.addEventListener("mousedown", hideTip, true);
    document.addEventListener("scroll", hideTip, true);
    window.addEventListener("blur", hideTip);
  })();

  /* ================================================================
     「更多」菜单（A 方案）：低频工具收进这里，点了就触发原来隐藏的按钮
     ================================================================ */
  (function initMoreTools() {
    var btn = $("#btnMoreTools");
    if (!btn) return;
    function item(sel, label, hint, icon) {
      var el = $(sel);
      if (!el) return null;
      return { label: label, hint: hint || "", icon: icon || "", act: function () { el.click(); } };
    }
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (window.menuIsOpen && window.menuIsOpen()) { window.closeMenu(); return; }
      var serial = document.body.classList.contains("writing-serial");
      var items = [];
      if (serial) {
        items.push(item("#btnStyleFont", "更换选中文字的字体", "", "#i-type"));
        items.push(item("#btnStyleIndent",
          ($("#btnStyleIndent") && $("#btnStyleIndent").classList.contains("on"))
            ? "取消首行缩进两格" : "首行缩进两格", "", "#i-indent"));
        items.push(item("#btnStyleClear", "清除选中文字的样式", "", "#i-clearfmt"));
        items.push({ sep: true });
      }
      items.push(item("#btnTypoCheck", "错别字与标点检查", "", "#i-spell"));
      items.push(item("#btnFormatDoc", "一键排版", "Ctrl+Shift+L", "#i-format"));
      if (serial) items.push(item("#btnInsertQuote", "插入「」", "Ctrl+Shift+[", "#i-quote"));
      items.push({ sep: true });
      items.push(item("#btnQuickRef", "资料速查", "", "#i-quickref"));
      items.push(item("#btnIdeas", "灵感卡片", "", "#i-idea"));
      items.push({ sep: true });
      items.push(item("#btnFontCycle", "切换正文字号", "", "#i-fontsize"));
      if (!serial) items.push(item("#btnHistory", "历史版本", "", "#i-list"));
      items.push({
        label: "大纲速览小窗",
        hint: "Alt+O",
        icon: "#i-outline-win",
        checked: !!($("#outlineFloat") && $("#outlineFloat").classList.contains("is-open")),
        act: function () {
          var el = $("#btnOutlineFloat") || $("#stOutline");
          if (el) el.click();
        }
      });
      items.push({
        label: "打字机模式",
        hint: "居中聚焦",
        icon: "#i-typewriter",
        checked: document.body.classList.contains("typewriter-on"),
        act: function () {
          var el = $("#btnTypewriter") || $("#stTypewriter");
          if (el) el.click();
        }
      });
      items.push(item("#btnFocus", "专注模式", "F9", "#i-focus"));
      items.push({
        label: "快捷命令面板",
        hint: "Ctrl+P",
        icon: "#i-search",
        act: function () {
          if (typeof window.openCommandPalette === "function") window.openCommandPalette();
        }
      });
      items = items.filter(Boolean);
      if (!items.length) return;
      window.openMenu(items, { anchor: btn, placement: "up" });
    });
  })();
