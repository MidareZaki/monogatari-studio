  /* ---------- 错别字 / 重复词 / 标点检查 ---------- */
  var TYPO_PAIRS = [
    ["即然", "既然"], ["必竟", "毕竟"], ["一如即往", "一如既往"], ["迫不急待", "迫不及待"],
    ["莫明其妙", "莫名其妙"], ["按步就班", "按部就班"], ["再接再励", "再接再厉"], ["不可思意", "不可思议"],
    ["无精打彩", "无精打采"], ["走头无路", "走投无路"], ["穿流不息", "川流不息"], ["甘败下风", "甘拜下风"],
    ["名符其实", "名副其实"], ["金榜提名", "金榜题名"], ["阴谋鬼计", "阴谋诡计"], ["一愁莫展", "一筹莫展"],
    ["悬梁刺骨", "悬梁刺股"], ["不径而走", "不胫而走"], ["世外桃园", "世外桃源"], ["针贬时弊", "针砭时弊"],
    ["布署", "部署"], ["震憾", "震撼"]
  ];
  var EN_TO_ZH_PUNCT = { ",": "，", ".": "。", "!": "！", "?": "？", ":": "：", ";": "；" };
  var typoHits = [];

  function writingEditor() {
    return current === "serial" ? cmSerial : cmDaily;
  }

  function scanTextIssues(text) {
    var hits = [];
    var MAX = 200;
    function pushHit(kind, pos, len, msg, fix) {
      if (hits.length >= MAX) return;
      var lineStart = text.lastIndexOf("\n", Math.max(0, pos - 1)) + 1;
      var lineEnd = text.indexOf("\n", pos);
      if (lineEnd < 0) lineEnd = text.length;
      var lineNo = text.slice(0, lineStart).split("\n").length;
      var preview = text.slice(Math.max(lineStart, pos - 12), Math.min(lineEnd, pos + len + 12));
      hits.push({ kind: kind, pos: pos, len: len, msg: msg, fix: fix || "", lineNo: lineNo, preview: preview });
    }

    /* 1. 常见错别字 */
    TYPO_PAIRS.forEach(function (pair) {
      var idx = 0;
      while (hits.length < MAX) {
        idx = text.indexOf(pair[0], idx);
        if (idx < 0) break;
        pushHit("错别字", idx, pair[0].length, "疑似错别字「" + pair[0] + "」→「" + pair[1] + "」", pair[1]);
        idx += pair[0].length;
      }
    });

    /* 2. 助词/代词误叠 */
    var reDup = /([的是在了我你他她它着过把被从向往和与跟])\1/g;
    var m;
    while ((m = reDup.exec(text)) && hits.length < MAX) {
      pushHit("重复词", m.index, 2, "疑似误叠「" + m[0] + "」→「" + m[1] + "」", m[1]);
    }

    /* 3. 中英文标点混用（中文后紧跟英文标点） */
    var rePunct = /([\u4e00-\u9fa5])([,\.!?:;])/g;
    while ((m = rePunct.exec(text)) && hits.length < MAX) {
      var zhP = EN_TO_ZH_PUNCT[m[2]] || m[2];
      pushHit("标点混用", m.index + 1, 1, "中文后使用了英文「" + m[2] + "」→「" + zhP + "」", zhP);
    }

    /* 4. 引号未成对（「」与 “”） */
    [["「", "」"], ["“", "”"]].forEach(function (qp) {
      var stack = [];
      for (var i = 0; i < text.length && hits.length < MAX; i++) {
        var ch = text[i];
        if (ch === qp[0]) stack.push(i);
        else if (ch === qp[1]) {
          if (stack.length) stack.pop();
          else pushHit("引号", i, 1, "多余的右引号 " + qp[1], "");
        }
      }
      stack.forEach(function (p) {
        pushHit("引号", p, 1, "未闭合的左引号 " + qp[0], "");
      });
    });

    hits.sort(function (a, b) { return a.pos - b.pos; });
    return hits;
  }

  function runTypoCheck() {
    var ed = writingEditor();
    var box = $("#typoList");
    if (!ed || !box) return;
    var text = ed.state.doc.toString();
    typoHits = scanTextIssues(text);
    if ($("#typoSummary")) {
      $("#typoSummary").textContent = typoHits.length
        ? ("共发现 " + typoHits.length + " 处疑似问题（最多显示 200 处），点击可跳转定位。")
        : "未发现常见错别字、误叠词或标点问题。";
    }
    if (!typoHits.length) {
      box.innerHTML = '<div class="trash-empty">检查完成，未发现问题</div>';
      return;
    }
    box.innerHTML = typoHits.map(function (h, i) {
      return '<div class="trash-item" data-typo-i="' + i + '">' +
        '<div class="trash-meta" style="cursor:pointer" data-typo-jump="' + i + '">' +
        '<b>第 ' + h.lineNo + ' 行 · [' + esc(h.kind) + '] ' + esc(h.msg) + '</b>' +
        '<span>…' + esc(h.preview) + '…</span></div>' +
        '<div class="trash-ops">' +
        (h.fix ? ('<button class="btn ghost" data-typo-fix="' + i + '">替换为「' + esc(h.fix) + '」</button>') : '') +
        '<button class="btn ghost" data-typo-jump="' + i + '">定位</button>' +
        '</div></div>';
    }).join("");
  }

  if ($("#btnTypoCheck")) {
    $("#btnTypoCheck").addEventListener("click", function () {
      if (current === "read") { flashStatus("请在日常或连载写作模式下使用校对", "warn"); return; }
      if ($("#typoModal")) {
        $("#typoModal").hidden = false;
        runTypoCheck();
      }
    });
  }
  if ($("#typoRescan")) $("#typoRescan").addEventListener("click", runTypoCheck);
  if ($("#typoClose")) {
    $("#typoClose").addEventListener("click", function () {
      if ($("#typoModal")) $("#typoModal").hidden = true;
    });
  }
  if ($("#typoModal")) {
    $("#typoModal").addEventListener("click", function (e) {
      if (e.target === $("#typoModal")) $("#typoModal").hidden = true;
    });
  }
  if ($("#typoList")) {
    $("#typoList").addEventListener("click", function (e) {
      var ed = writingEditor();
      if (!ed) return;
      var fixBtn = e.target.closest("[data-typo-fix]");
      if (fixBtn) {
        var fi = Number(fixBtn.dataset.typoFix);
        var fh = typoHits[fi];
        if (!fh || !fh.fix) return;
        ed.dispatch({
          changes: { from: fh.pos, to: fh.pos + fh.len, insert: fh.fix },
          selection: { anchor: fh.pos, head: fh.pos + fh.fix.length },
          effects: window.CM6.EditorView.scrollIntoView(fh.pos, { y: "center" })
        });
        runTypoCheck();
        flashStatus("已替换为「" + fh.fix + "」", "ok");
        return;
      }
      var jumpBtn = e.target.closest("[data-typo-jump]");
      if (jumpBtn) {
        var ji = Number(jumpBtn.dataset.typoJump);
        var jh = typoHits[ji];
        if (!jh) return;
        if ($("#typoModal")) $("#typoModal").hidden = true;
        ed.dispatch({
          selection: { anchor: jh.pos, head: jh.pos + jh.len },
          effects: window.CM6.EditorView.scrollIntoView(jh.pos, { y: "center" })
        });
        ed.focus();
      }
    });
  }

  $("#btnFontCycle").addEventListener("click", function () {
    fontIdx = (fontIdx + 1) % fontSizes.length;
    var v = fontSizes[fontIdx];
    $$(".editor").forEach(function (e) { e.style.fontSize = v + "px"; });
    var slider = $("#setFontSize");
    if (slider) {
      slider.value = v;
      $("#setFontSizeVal").textContent = v;
    }
    flashStatus("正文字号 " + v + "px", "ok");
    if (window.osd) window.osd("正文字号 " + v + "px");
  });

