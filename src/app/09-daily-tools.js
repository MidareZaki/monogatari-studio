  /* ---------- 错别字 / 重复词 / 标点检查 ---------- */
  /* 常见错别字词典：[错, 对]。
     只收「几乎不会写对」的固定搭配和同音/形近词，避免把正常写法误报。 */
  var TYPO_PAIRS = [
    /* 成语 / 固定搭配 */
    ["一愁莫展", "一筹莫展"], ["迫不急待", "迫不及待"], ["甘败下风", "甘拜下风"], ["走头无路", "走投无路"],
    ["无精打彩", "无精打采"], ["自抱自弃", "自暴自弃"], ["按步就班", "按部就班"], ["穿流不息", "川流不息"],
    ["再接再励", "再接再厉"], ["金榜提名", "金榜题名"], ["名符其实", "名副其实"], ["阴谋鬼计", "阴谋诡计"],
    ["悬梁刺骨", "悬梁刺股"], ["不径而走", "不胫而走"], ["世外桃园", "世外桃源"], ["针贬时弊", "针砭时弊"],
    ["一如即往", "一如既往"], ["莫明其妙", "莫名其妙"], ["不可思意", "不可思议"], ["美仑美奂", "美轮美奂"],
    ["谈笑风声", "谈笑风生"], ["出奇不意", "出其不意"], ["出类拔粹", "出类拔萃"], ["一诺千斤", "一诺千金"],
    ["再所不惜", "在所不惜"], ["迫在眉捷", "迫在眉睫"], ["相形见拙", "相形见绌"], ["重蹈复辙", "重蹈覆辙"],
    ["饮鸠止渴", "饮鸩止渴"], ["趋之若骛", "趋之若鹜"], ["金壁辉煌", "金碧辉煌"], ["沤心沥血", "呕心沥血"],
    ["鬼鬼崇崇", "鬼鬼祟祟"], ["默守成规", "墨守成规"], ["破斧沉舟", "破釜沉舟"], ["人才倍出", "人才辈出"],
    ["前扑后继", "前仆后继"], ["病入膏盲", "病入膏肓"], ["草管人命", "草菅人命"], ["娇揉造作", "矫揉造作"],
    ["竭泽而鱼", "竭泽而渔"], ["滥芋充数", "滥竽充数"], ["黄梁美梦", "黄粱美梦"], ["流言霏语", "流言蜚语"],
    ["声名狼籍", "声名狼藉"], ["滔滔不决", "滔滔不绝"], ["天翻地复", "天翻地覆"], ["甜言密语", "甜言蜜语"],
    ["熙熙嚷嚷", "熙熙攘攘"], ["忧心冲冲", "忧心忡忡"], ["有持无恐", "有恃无恐"], ["仗义直言", "仗义执言"],
    ["指手划脚", "指手画脚"], ["专心至志", "专心致志"], ["星罗其布", "星罗棋布"], ["毛骨耸然", "毛骨悚然"],
    ["兴高彩烈", "兴高采烈"], ["不能自己", "不能自已"], ["白璧微暇", "白璧微瑕"], ["抱撼终身", "抱憾终身"],
    ["不记其数", "不计其数"], ["不落巢臼", "不落窠臼"], ["惨绝人圜", "惨绝人寰"], ["苍海桑田", "沧海桑田"],
    ["层峦叠障", "层峦叠嶂"], ["蝉连冠军", "蝉联冠军"], ["成群结对", "成群结队"], ["唇枪舌箭", "唇枪舌剑"],
    ["人才挤挤", "人才济济"], ["虎视耽耽", "虎视眈眈"], ["心无旁鹜", "心无旁骛"], ["独挡一面", "独当一面"],
    ["两全奇美", "两全其美"], ["破镜重园", "破镜重圆"], ["蓬壁生辉", "蓬荜生辉"], ["慢不经心", "漫不经心"],
    ["急言厉色", "疾言厉色"], ["望而怯步", "望而却步"], ["一劳永役", "一劳永逸"], ["心浮气燥", "心浮气躁"],
    ["好高鹜远", "好高骛远"], ["哀声叹气", "唉声叹气"], ["安份守己", "安分守己"], ["汗流夹背", "汗流浃背"],
    ["应接不瑕", "应接不暇"], ["名不符实", "名不副实"], ["以逸代劳", "以逸待劳"], ["提纲契领", "提纲挈领"],
    ["明察秋豪", "明察秋毫"], ["集思广议", "集思广益"], ["群策群利", "群策群力"], ["同心胁力", "同心协力"],
    ["以诚相代", "以诚相待"], ["融汇贯通", "融会贯通"], ["各行其事", "各行其是"], ["雷历风行", "雷厉风行"],
    ["励精图志", "励精图治"], ["厉兵抹马", "厉兵秣马"], ["胜卷在握", "胜券在握"], ["手屈一指", "首屈一指"],
    ["轻歌慢舞", "轻歌曼舞"], ["迫不得以", "迫不得已"], ["沽名钩誉", "沽名钓誉"], ["振耳欲聋", "震耳欲聋"],
    ["毋庸质疑", "毋庸置疑"], ["既往不究", "既往不咎"], ["老奸巨滑", "老奸巨猾"], ["有条不素", "有条不紊"],
    ["脍灸人口", "脍炙人口"], ["阵阵有词", "振振有词"], ["心恢意冷", "心灰意冷"], ["无济于是", "无济于事"],
    ["变本加利", "变本加厉"], ["扑天盖地", "铺天盖地"], ["山青水秀", "山清水秀"], ["一张一驰", "一张一弛"],

    /* 常用词 / 形近字 */
    ["即然", "既然"], ["必竟", "毕竟"], ["布署", "部署"], ["震憾", "震撼"], ["婉惜", "惋惜"], ["装璜", "装潢"],
    ["侯车", "候车"], ["稍侯", "稍候"], ["帐户", "账户"], ["帐号", "账号"], ["帐本", "账本"], ["记帐", "记账"],
    ["欣尝", "欣赏"], ["品偿", "品尝"], ["观尝", "观赏"], ["尝还", "偿还"], ["赔尝", "赔偿"], ["补尝", "补偿"],
    ["抵毁", "诋毁"], ["欧打", "殴打"], ["汇萃", "荟萃"], ["精采", "精彩"], ["色采", "色彩"], ["喝采", "喝彩"],
    ["记裁", "记载"], ["记念", "纪念"], ["纪载", "记载"], ["联续", "连续"], ["连系", "联系"], ["连络", "联络"],
    ["复盖", "覆盖"], ["幅射", "辐射"], ["膨涨", "膨胀"], ["痉孪", "痉挛"], ["部置", "布置"], ["按排", "安排"],
    ["按装", "安装"], ["安照", "按照"], ["按耐不住", "按捺不住"], ["按奈不住", "按捺不住"], ["原故", "缘故"],
    ["精典", "经典"], ["胜名", "盛名"], ["名信片", "明信片"], ["震奋", "振奋"], ["振撼", "震撼"], ["振灾", "赈灾"],
    ["坐位", "座位"], ["请座", "请坐"], ["做为", "作为"], ["过份", "过分"], ["份内", "分内"], ["养份", "养分"],
    ["成份", "成分"], ["缘份", "缘分"], ["辈份", "辈分"], ["松驰", "松弛"], ["急燥", "急躁"], ["干躁", "干燥"],
    ["烦燥", "烦躁"], ["暴燥", "暴躁"], ["脉膊", "脉搏"], ["气慨", "气概"], ["安祥", "安详"], ["凑和", "凑合"],
    ["狼籍", "狼藉"], ["沉缅", "沉湎"], ["重迭", "重叠"], ["防碍", "妨碍"], ["陨命", "殒命"], ["取谛", "取缔"],
    ["通辑", "通缉"], ["编缉", "编辑"], ["迫在眉稍", "迫在眉睫"], ["一劳永易", "一劳永逸"],
    ["形像", "形象"], ["偶而", "偶尔"], ["既使", "即使"], ["以经", "已经"], ["已前", "以前"], ["已后", "以后"],
    ["辩别", "辨别"], ["辩认", "辨认"], ["分辩", "分辨"], ["既将", "即将"], ["因该", "应该"]
  ];
  var EN_TO_ZH_PUNCT = { ",": "，", ".": "。", "!": "！", "?": "？", ":": "：", ";": "；" };
  var typoHits = [];
  var typoIgnored = {};      /* 本次会话里点过「忽略」的条目：kind + "|" + msg */

  function typoKey(h) {
    return h.kind + "|" + h.msg;
  }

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
    var rawHits = scanTextIssues(text);
    typoHits = rawHits.filter(function (h) { return !typoIgnored[typoKey(h)]; });
    var ignoredCount = rawHits.length - typoHits.length;
    if ($("#typoClearIgnore")) $("#typoClearIgnore").hidden = ignoredCount === 0;
    if ($("#typoSummary")) {
      if (typoHits.length) {
        $("#typoSummary").textContent = "共发现 " + typoHits.length + " 处疑似问题（最多显示 200 处），点击可跳转定位。" +
          (ignoredCount ? "已忽略 " + ignoredCount + " 处。" : "");
      } else {
        $("#typoSummary").textContent = ignoredCount
          ? "没有待处理的问题（本次已忽略 " + ignoredCount + " 处，可点「恢复已忽略」）。"
          : "没扫出常见错别字、误叠词或标点问题，写得很顺";
      }
    }
    if (!typoHits.length) {
      box.innerHTML = '<div class="trash-empty">检查完成，未发现问题</div>';
      return;
    }
    box.innerHTML = typoHits.map(function (h, i) {
      var sameCount = h.fix ? typoHits.filter(function (x) {
        return x.kind === h.kind && x.fix === h.fix;
      }).length : 0;
      return '<div class="trash-item" data-typo-i="' + i + '">' +
        '<div class="trash-meta" style="cursor:pointer" data-typo-jump="' + i + '">' +
        '<b>第 ' + h.lineNo + ' 行 · [' + esc(h.kind) + '] ' + esc(h.msg) + '</b>' +
        '<span>…' + esc(h.preview) + '…</span></div>' +
        '<div class="trash-ops">' +
        (h.fix ? ('<button class="btn ghost" data-typo-fix="' + i + '">替换为「' + esc(h.fix) + '」</button>') : '') +
        (sameCount > 1 ? ('<button class="btn ghost" data-typo-fixall="' + i + '">全部替换（' + sameCount + '）</button>') : '') +
        '<button class="btn ghost" data-typo-ignore="' + i + '">忽略</button>' +
        '<button class="btn ghost" data-typo-jump="' + i + '">定位</button>' +
        '</div></div>';
    }).join("");
  }

  if ($("#btnTypoCheck")) {
    $("#btnTypoCheck").addEventListener("click", function () {
      if (current === "read") { flashStatus("切到日常或连载模式就能用校对了", "warn"); return; }
      if ($("#typoModal")) {
        $("#typoModal").hidden = false;
        runTypoCheck();
      }
    });
  }
  if ($("#typoRescan")) $("#typoRescan").addEventListener("click", runTypoCheck);
  if ($("#typoClearIgnore")) {
    $("#typoClearIgnore").addEventListener("click", function () {
      typoIgnored = {};
      runTypoCheck();
    });
  }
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
      var allBtn = e.target.closest("[data-typo-fixall]");
      if (allBtn) {
        var ai = Number(allBtn.dataset.typoFixall);
        var ah = typoHits[ai];
        if (!ah || !ah.fix) return;
        var same = typoHits.filter(function (x) { return x.kind === ah.kind && x.fix === ah.fix; });
        if (!same.length) return;
        /* 一次事务里全部替换（按文档顺序），可一次 Ctrl+Z 撤销 */
        var changes = same.slice().sort(function (a, b) { return a.pos - b.pos; })
          .map(function (x) { return { from: x.pos, to: x.pos + x.len, insert: x.fix }; });
        ed.dispatch({
          changes: changes,
          selection: { anchor: same[0].pos, head: same[0].pos + (ah.fix || "").length },
          effects: window.CM6.EditorView.scrollIntoView(same[0].pos, { y: "center" })
        });
        runTypoCheck();
        flashStatus("已全部替换为「" + ah.fix + "」（" + same.length + " 处）", "ok");
        return;
      }
      var ignBtn = e.target.closest("[data-typo-ignore]");
      if (ignBtn) {
        var ni = Number(ignBtn.dataset.typoIgnore);
        var nh = typoHits[ni];
        if (!nh) return;
        typoIgnored[typoKey(nh)] = 1;
        runTypoCheck();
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

  /* ---------- 一键排版（Ctrl+Shift+L）----------
     1) 去行尾空白   2) 连续空行压成一行   3) 中文标点规范化（英文标点 / 中文间空格）
     4) 可选每段首行缩进两个全角空格（设置 → 写作「排版时首行缩进两格」）
     全部按行生成 CM6 changes 一次 dispatch —— 一次 Ctrl+Z 即可整体撤销。 */
  function fixChinesePunctInLine(s) {
    /* 省略号 / 破折号 / 重复标点 / 全角字母数字（借 Novel Studio 的排版规则） */
    var out = String(s).replace(/\.{3,}|\u3002{3,}/g, "\u2026\u2026");
    out = out.replace(/-{2,}/g, "\u2014\u2014");
    out = out.replace(/([\uff01\uff1f])\1+/g, "$1");
    out = out.replace(/[\uff21-\uff3a\uff41-\uff5a\uff10-\uff19]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xfee0);
    });
    out = out.replace(/([\u4e00-\u9fa5])([,\.!?:;])/g, function (m, ch, p) {
      return ch + (EN_TO_ZH_PUNCT[p] || p);
    });
    out = out.replace(/([\u4e00-\u9fa5])[ \t]+(?=[\u4e00-\u9fa5])/g, "$1");   /* 中文 中文 → 中文中文 */
    out = out.replace(/([，。！？：；、”」）])[ \t]+/g, "$1");                    /* 标点后的空格 */
    out = out.replace(/[ \t]+([，。！？：；、“「（])/g, "$1");                    /* 标点前的空格 */
    return out;
  }

  function computeFormatChanges(text) {
    var changes = [];
    var lines = text.split("\n");
    var pos = 0;
    var blankRun = 0;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var start = pos;
      pos += line.length + 1;
      var fixed = fixChinesePunctInLine(line.replace(/[ \t]+$/, ""));
      if (!fixed.trim()) {
        blankRun++;
        if (blankRun > 1) {
          var end = start + line.length;
          if (end < text.length) end += 1;                 /* 连带删掉这一行的换行 */
          if (end > start) changes.push({ from: start, to: end, insert: "" });
          continue;
        }
        if (fixed !== line) changes.push({ from: start, to: start + line.length, insert: fixed });
        continue;
      }
      blankRun = 0;
      if (formatIndent) {
        fixed = "\u3000\u3000" + fixed.replace(/^[ \t\u3000]+/, "");
      }
      if (fixed !== line) changes.push({ from: start, to: start + line.length, insert: fixed });
    }
    return changes;
  }

  function formatCurrentDoc() {
    if (current === "read") { flashStatus("切到日常或连载模式就能用排版了", "warn"); return; }
    var ed = writingEditor();
    if (!ed) return;
    var text = ed.state.doc.toString();
    var changes = computeFormatChanges(text);
    if (!changes.length) {
      flashStatus("已经很整齐了，不用再排", "ok");
      return;
    }
    ed.dispatch({ changes: changes });
    flashStatus("已排版：" + changes.length + " 处小调整，不顺眼的话按 Ctrl+Z 就能撤销", "ok");
  }
  window.__wsFormatDoc = formatCurrentDoc;
  if ($("#btnFormatDoc")) $("#btnFormatDoc").addEventListener("click", formatCurrentDoc);
  document.addEventListener("keydown", function (e) {
    if (!(e.ctrlKey && e.shiftKey)) return;
    if ((e.key || "").toLowerCase() !== "l") return;
    e.preventDefault();
    formatCurrentDoc();
  });

