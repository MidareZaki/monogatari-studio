
  /* 专注编辑弹窗 */
  /* P0：设定异步拉取序号 —— 晚到的旧响应一律丢弃（切换词条 / 再次查找时） */
  var loreAsyncSeq = 0;    /* 每次 renderEditor 递增：关联项目 / 章节下拉的拉取 */
  var loreAppearSeq = 0;   /* 「查找出场」请求序号 */
  var loreLinkSeq = 0;     /* 关联章节下拉的请求序号 */
  function openFocusEditor(item, field, label, onSync) {
    var modal = $("#loreFocusModal");
    var ta = $("#loreFocusInput");
    if (!modal || !ta) return;
    focusTarget = { item: item, field: field, label: label, onSync: onSync };
    if ($("#loreFocusTitle")) $("#loreFocusTitle").textContent = label || "专注编辑";
    ta.value = String(item[field] || "");
    if ($("#loreFocusChars")) $("#loreFocusChars").textContent = ta.value.replace(/\s+/g, "").length + " 字";
    modal.hidden = false;
    ta.focus();
  }

  function closeFocusEditor() {
    var modal = $("#loreFocusModal");
    if (modal) modal.hidden = true;
    focusTarget = null;
  }

  if ($("#loreFocusInput")) {
    $("#loreFocusInput").addEventListener("input", function () {
      if ($("#loreFocusChars")) $("#loreFocusChars").textContent = this.value.replace(/\s+/g, "").length + " 字";
      if (!focusTarget) return;
      focusTarget.item[focusTarget.field] = this.value;
      focusTarget.item.updated = nowStr();
      if (typeof focusTarget.onSync === "function") focusTarget.onSync(this.value);
      renderList(false);
      persistSoon();
    });
  }
  if ($("#loreFocusDone")) $("#loreFocusDone").addEventListener("click", closeFocusEditor);
  if ($("#loreFocusModal")) {
    $("#loreFocusModal").addEventListener("click", function (e) {
      if (e.target === $("#loreFocusModal")) closeFocusEditor();
    });
  }

  function resizeAvatarFile(file, cb) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement("canvas");
        c.width = 160; c.height = 160;
        var ctx = c.getContext("2d");
        var side = Math.min(img.width, img.height);
        var sx = (img.width - side) / 2;
        var sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, 160, 160);
        cb(c.toDataURL("image/jpeg", 0.85));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  }

  function renderEditor() {
    var mySeq = ++loreAsyncSeq;
    var edCol = $("#loreEditorCol");
    var form = $("#loreEditorForm");
    if (!edCol || !form) return;
    syncModeContainers();
    var list = currentList();
    var item = list.find(function (x) { return x.id === selectedId; });
    if (!item) {
      edCol.classList.remove("open");
      form.hidden = true;
      form.innerHTML = "";
      return;
    }
    edCol.classList.add("open");
    form.hidden = false;
    if (timelineOpen && hasPoint(item)) {
      timeline.pointEditor(item, form);
      return;
    }

    if (activeTab === "characters") {
      var swatches = COLORS.map(function (col) {
        return '<button type="button" class="lf-swatch' + ((item.color || COLORS[0]) === col ? " on" : "") + '" data-lcol="' + col + '" style="background:' + col + '" aria-label="星球颜色"></button>';
      }).join("");
      var otherChars = data.characters.filter(function (c) { return c.id !== item.id; });
      var targetOpts = otherChars.map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc(c.name || "未命名") + "</option>";
      }).join("");
      var myRels = (data.relations || []).filter(function (r) {
        return r.from === item.id || r.to === item.id;
      });
      var byId = {};
      data.characters.forEach(function (c) { byId[c.id] = c; });
      var relChips = myRels.map(function (r) {
        var isOut = r.from === item.id;
        var other = byId[isOut ? r.to : r.from];
        var arrow = r.dir === "both" ? " ↔ " : (isOut ? " → " : " ← ");
        var txt = (isOut ? "我" : (other ? other.name : "未知")) + arrow + (isOut ? (other ? other.name : "未知") : "我") + (r.label ? (" · " + r.label) : "");
        return '<span class="lf-rel-chip">' + esc(txt) + '<button type="button" data-del-rel="' + esc(r.id) + '" title="移除关系">✕</button></span>';
      }).join("");
      var avaHtml = item.avatar ? ('<img src="' + esc(item.avatar) + '" alt="">') : esc((item.name || "?").trim().slice(0, 1));

      form.innerHTML =
        '<div class="lf-head"><div><div class="lore-kicker">CHARACTER INSPECTOR</div><h3>角色卡详情</h3></div><div class="lf-head-ops"><button type="button" class="lf-close" id="btnLoreCloseEditor" title="收起详情">✕</button></div></div>' +
        '<div class="lf-ava-row">' +
          '<div class="lf-ava-preview" id="lfAvaPreview" style="background:' + esc(item.color || COLORS[0]) + '">' + avaHtml + "</div>" +
          '<div style="flex:1;display:flex;flex-direction:column;gap:6px">' +
            '<div class="lf-colors">' + swatches + "</div>" +
            '<div style="display:flex;gap:6px"><button type="button" class="btn ghost" id="btnLfPickAva" style="height:26px;padding:0 10px;font-size:12px">换头像</button>' +
            (item.avatar ? '<button type="button" class="btn ghost" id="btnLfClearAva" style="height:26px;padding:0 8px;font-size:12px">清除</button>' : "") +
            '<input type="file" id="lfAvaFile" accept="image/*" hidden></div>' +
          "</div>" +
        "</div>" +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>姓名</label><input id="lfName" value="' + esc(item.name || "") + '" placeholder="角色名"></div>' +
          '<div class="lf-field"><label>别名 / 称号</label><input id="lfAlias" value="' + esc(item.alias || "") + '" placeholder="外号、昵称"></div>' +
        "</div>" +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>定位 / 身份</label><input id="lfRole" value="' + esc(item.role || "") + '" placeholder="主角 / 配角 / 反派"></div>' +
          '<div class="lf-field"><label>阵营 / 所属</label><input id="lfFaction" value="' + esc(item.faction || "") + '" placeholder="家族、学院、势力"></div>' +
        "</div>" +
        '<div class="lf-field"><label>外貌萌点 / 雷点</label><input id="lfTraits" value="' + esc(item.traits || "") + '" placeholder="银发红瞳、嘴硬心软、怕黑…"></div>' +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>口癖 / 名台词</label><input id="lfCatch" value="' + esc(item.catchphrase || "") + '" placeholder="常挂嘴边的话"></div>' +
          '<div class="lf-field"><label>标签（空格分隔）</label><input id="lfTags" value="' + esc((item.tags || []).join(" ")) + '" placeholder="魔法 剑术"></div>' +
        "</div>" +
        '<div class="lf-field"><label>建立有向关系（同步到关系星图）</label><div class="lf-rel-box">' +
          (otherChars.length
            ? ('<div class="lf-rel-row"><select id="lfRelTarget">' + targetOpts + '</select><select id="lfRelDir" style="max-width:78px"><option value="oneway">单向 →</option><option value="both">双向 ↔</option></select></div>' +
               '<div class="lf-rel-row"><select id="lfRelType" style="max-width:110px"><option value="bond">羁绊/CP</option><option value="mentor">师徒/家族</option><option value="rival">敌对/发刀</option><option value="secret">暗线/执念</option></select><input id="lfRelLabel" placeholder="关系词（如：单向暗恋）"><button type="button" class="btn ghost" id="btnRelAdd" style="height:30px;padding:0 10px">连线</button></div>')
            : '<span class="lore-status">再新建一位角色后即可建立关系连线</span>') +
          (relChips ? ('<div class="lf-rel-list">' + relChips + "</div>") : "") +
        "</div></div>" +
        '<div class="lf-field"><div class="lf-label-row"><label>背景故事与人物弧光</label><button type="button" class="lf-expand-btn" data-focus-field="notes">专注编辑</button></div><textarea id="lfNotes" placeholder="人物经历、性格反差、关键成长节点…">' + esc(item.notes || "") + "</textarea></div>" +
        '<div class="lf-field"><div class="lf-label-row"><label>隐藏设定（暗线 / 未揭晓秘密）</label><button type="button" class="lf-expand-btn" data-focus-field="hiddenNotes">专注编辑</button></div><textarea id="lfHiddenNotes" style="min-height:80px" placeholder="读者暂不知晓的秘密、真实目的、后期反转…">' + esc(item.hiddenNotes || "") + "</textarea></div>" +
        '<div class="lf-field lf-appear" id="lfAppearBox"><div class="lf-label-row"><label>出场位置（反查章节）</label><button type="button" class="lf-expand-btn" id="btnLoreAppear">查找出场</button></div><div class="lf-appear-list" id="lfAppearList"></div></div>' +
        '<div class="lf-foot"><span class="lore-status">更新于 ' + esc(item.updated || nowStr()) + '</span><button class="btn ghost danger" id="btnLoreDel">删除角色</button></div>';

      function bindChar(id, field, isTags) {
        var el = $(id);
        if (!el) return;
        el.addEventListener("input", function () {
          item[field] = isTags ? parseTags(this.value) : this.value;
          item.updated = nowStr();
          renderList(false);
          persistSoon();
        });
      }
      bindChar("#lfName", "name");
      bindChar("#lfAlias", "alias");
      bindChar("#lfRole", "role");
      bindChar("#lfFaction", "faction");
      bindChar("#lfTraits", "traits");
      bindChar("#lfCatch", "catchphrase");
      bindChar("#lfTags", "tags", true);
      bindChar("#lfNotes", "notes");
      bindChar("#lfHiddenNotes", "hiddenNotes");

      if ($("#btnLfPickAva") && $("#lfAvaFile")) {
        $("#btnLfPickAva").addEventListener("click", function () { $("#lfAvaFile").click(); });
        $("#lfAvaFile").addEventListener("change", function () {
          if (this.files && this.files[0]) {
            resizeAvatarFile(this.files[0], function (url) {
              item.avatar = url;
              item.updated = nowStr();
              renderList(false);
              renderEditor();
              persistSoon();
            });
          }
        });
      }
      if ($("#btnLfClearAva")) {
        $("#btnLfClearAva").addEventListener("click", function () {
          item.avatar = "";
          item.updated = nowStr();
          renderList(false);
          renderEditor();
          persistSoon();
        });
      }

      $$(".lf-swatch", form).forEach(function (sw) {
        sw.addEventListener("click", function () {
          item.color = sw.dataset.lcol;
          item.updated = nowStr();
          $$(".lf-swatch", form).forEach(function (x) { x.classList.toggle("on", x === sw); });
          if ($("#lfAvaPreview")) $("#lfAvaPreview").style.background = item.color;
          renderList(false);
          persistSoon();
        });
      });

      if ($("#btnRelAdd")) {
        $("#btnRelAdd").addEventListener("click", function () {
          var targetId = $("#lfRelTarget") && $("#lfRelTarget").value;
          var dir = ($("#lfRelDir") && $("#lfRelDir").value) || "oneway";
          var rtype = ($("#lfRelType") && $("#lfRelType").value) || "bond";
          var label = ($("#lfRelLabel") && $("#lfRelLabel").value || "").trim();
          if (!targetId) return;
          data.relations.push({ id: uid("r"), from: item.id, to: targetId, dir: dir, type: rtype, label: label });
          renderList(false);
          renderEditor();
          persistSoon();
        });
      }
      $$("[data-del-rel]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var rid = btn.dataset.delRel;
          data.relations = (data.relations || []).filter(function (r) { return r.id !== rid; });
          renderList(false);
          renderEditor();
          persistSoon();
        });
      });
      $$("[data-focus-field]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var f = btn.dataset.focusField;
          var ta = f === "hiddenNotes" ? $("#lfHiddenNotes") : $("#lfNotes");
          openFocusEditor(item, f, (item.name || "角色") + " · " + (f === "hiddenNotes" ? "隐藏设定" : "背景故事"), function (val) {
            if (ta) ta.value = val;
          });
        });
      });
    } else if (activeTab === "entries") {
      var opts = ENTRY_CATS.map(function (c) {
        return '<option value="' + esc(c) + '"' + ((item.category || ENTRY_CATS[0]) === c ? " selected" : "") + ">" + esc(c) + "</option>";
      }).join("");
      form.innerHTML =
        '<div class="lf-head"><div><div class="lore-kicker">WORLDBUILDING INSPECTOR</div><h3>世界观词条</h3></div><div class="lf-head-ops"><button type="button" class="lf-close" id="btnLoreCloseEditor" title="收起详情">✕</button></div></div>' +
        '<div class="lf-field"><label>词条名称</label><input id="lfTitle" value="' + esc(item.title || "") + '" placeholder="设定标题"></div>' +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>分类</label><select id="lfCat">' + opts + "</select></div>" +
          '<div class="lf-field"><label>性质</label><select id="lfSource"><option value="canon"' + (item.sourceType !== "fanon" ? " selected" : "") + '>原作考据</option><option value="fanon"' + (item.sourceType === "fanon" ? " selected" : "") + ">本篇私设</option></select></div>" +
        "</div>" +
        '<div class="lf-field"><label>标签（空格分隔）</label><input id="lfTags" value="' + esc((item.tags || []).join(" ")) + '" placeholder="关键词"></div>' +
        '<label class="lf-check"><input type="checkbox" id="lfPinned"' + (item.pinned ? " checked" : "") + "> ★ 置顶为常用设定</label>" +
        '<div class="lf-field"><div class="lf-label-row"><label>设定正文</label><button type="button" class="lf-expand-btn" data-focus-field="content">专注编辑</button></div><textarea id="lfContent" style="min-height:220px" placeholder="记录规则、地理风貌、组织架构或专有名词…">' + esc(item.content || "") + "</textarea></div>" +
        '<div class="lf-field lf-appear" id="lfAppearBox"><div class="lf-label-row"><label>出场位置（反查章节）</label><button type="button" class="lf-expand-btn" id="btnLoreAppear">查找出场</button></div><div class="lf-appear-list" id="lfAppearList"></div></div>' +
        '<div class="lf-foot"><span class="lore-status">更新于 ' + esc(item.updated || nowStr()) + '</span><button class="btn ghost danger" id="btnLoreDel">删除词条</button></div>';

      $("#lfTitle").addEventListener("input", function () { item.title = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfCat").addEventListener("change", function () { item.category = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfSource").addEventListener("change", function () { item.sourceType = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfTags").addEventListener("input", function () { item.tags = parseTags(this.value); item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfPinned").addEventListener("change", function () { item.pinned = this.checked; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfContent").addEventListener("input", function () { item.content = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $$("[data-focus-field]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          openFocusEditor(item, "content", (item.title || "设定词条") + " · 设定正文", function (val) {
            if ($("#lfContent")) $("#lfContent").value = val;
          });
        });
      });
    } else {
      var toneOpts = Object.keys(TONE_TYPES).map(function (tk) {
        return '<option value="' + tk + '"' + ((item.tone || "setup") === tk ? " selected" : "") + ">" + esc(TONE_TYPES[tk]) + "</option>";
      }).join("");
      form.innerHTML =
        '<div class="lf-head"><div><div class="lore-kicker">TIMELINE INSPECTOR</div><h3>大纲与伏笔节点</h3></div><div class="lf-head-ops"><button type="button" class="lf-close" id="btnLoreCloseEditor" title="收起详情">✕</button></div></div>' +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>所属卷 / 时间点</label><input id="lfVol" value="' + esc(item.volume || "") + '" placeholder="如：第一卷 · 幼年期"></div>' +
          '<div class="lf-field"><label>糖刀情绪</label><select id="lfTone">' + toneOpts + "</select></div>" +
        "</div>" +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>节点标题</label><input id="lfTitle" value="' + esc(item.title || "") + '" placeholder="核心事件"></div>' +
          '<div class="lf-field"><label>进度状态</label><select id="lfStatus"><option value="idea"' + (item.status === "idea" ? " selected" : "") + '>构思中</option><option value="writing"' + (item.status === "writing" ? " selected" : "") + '>写作中</option><option value="done"' + (item.status === "done" ? " selected" : "") + ">已完成</option></select></div>" +
        "</div>" +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>关联连载项目</label><select id="lfLinkProject"><option value="">不关联</option></select></div>' +
          '<div class="lf-field"><label>关联章节</label><select id="lfLinkChapter"><option value="">选择章节…</option></select></div>' +
        '</div>' +
        '<div class="lf-field"><button type="button" class="btn ghost" id="btnLoreJumpChapter" style="height:30px;padding:0 10px">打开关联章节</button> <span class="lore-status" id="lfLinkState"></span></div>' +
        '<div class="lf-field"><label>埋设伏笔（选填）</label><input id="lfFore" value="' + esc(item.foreshadow || "") + '" placeholder="要在这里埋下或呼应的伏笔"></div>' +
        '<label class="lf-check"><input type="checkbox" id="lfResolved"' + (item.resolved ? " checked" : "") + "> 该伏笔已回收</label>" +
        '<div class="lf-field"><div class="lf-label-row"><label>分场大纲与剧情备忘</label><button type="button" class="lf-expand-btn" data-focus-field="notes">专注编辑</button></div><textarea id="lfNotes" style="min-height:190px" placeholder="起承转合、出场人物、节奏提醒…">' + esc(item.notes || "") + "</textarea></div>" +
        '<div class="lf-foot"><span class="lore-status">更新于 ' + esc(item.updated || nowStr()) + '</span><button class="btn ghost danger" id="btnLoreDel">删除节点</button></div>';

      if (timelineOpen) timeline.editor(item, form);
      $("#lfVol").addEventListener("input", function () { item.volume = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfTone").addEventListener("change", function () { item.tone = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfStatus").addEventListener("change", function () { item.status = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfTitle").addEventListener("input", function () { item.title = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfFore").addEventListener("input", function () { item.foreshadow = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfResolved").addEventListener("change", function () { item.resolved = this.checked; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfNotes").addEventListener("input", function () { item.notes = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $$("[data-focus-field]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          openFocusEditor(item, "notes", (item.title || "大纲节点") + " · 分场备忘", function (val) {
            if ($("#lfNotes")) $("#lfNotes").value = val;
          });
        });
      });
    }

    if ($("#btnLoreAppear")) {
      $("#btnLoreAppear").addEventListener("click", function () {
        var q = activeTab === "characters" ? (item.name || "") : (item.title || "");
        var listEl = $("#lfAppearList");
        if (!q.trim()) { if (listEl) listEl.innerHTML = '<span class="lore-status">先填写名字/标题</span>'; return; }
        if (!window.WSAPI || !window.WSAPI.loreAppearances) return;
        if (listEl) listEl.innerHTML = '<span class="lore-status">正在查找…</span>';
        var askSeq = ++loreAppearSeq;
        window.WSAPI.loreAppearances(q).then(function (r) {
          if (askSeq !== loreAppearSeq) return;          /* 过期响应：又点了一次查找 */
          if (!listEl) return;
          var rows = [];
          (r.library || []).forEach(function (h) { rows.push({ kind: "library", id: h.id, index: h.index, text: "书库 · " + h.title + " · " + h.chapter, sub: "…" + h.before + "【" + h.hit + "】" + h.after + "…" }); });
          (r.projects || []).forEach(function (h) { rows.push({ kind: "serial", dir: h.dir, file: h.chapterFile, index: h.index, text: "连载 · " + h.projectTitle + " · " + h.chapter, sub: "…" + h.before + "【" + h.hit + "】" + h.after + "…" }); });
          (r.daily || []).forEach(function (h) { rows.push({ kind: "daily", path: h.path, text: "日常 · " + h.chapter, sub: "…" + h.before + "【" + h.hit + "】" + h.after + "…" }); });
          if (!rows.length) { listEl.innerHTML = '<span class="lore-status">没有找到「' + esc(q) + '」的出场记录</span>'; return; }
          listEl.innerHTML = rows.map(function (x, i) {
            return '<button type="button" class="lf-appear-hit" data-i="' + i + '"><b>' + esc(x.text) + '</b><span>' + esc(x.sub) + '</span></button>';
          }).join("");
          $$(".lf-appear-hit", listEl).forEach(function (btn) {
            btn.addEventListener("click", function () {
              var x = rows[Number(btn.dataset.i)];
              if (!x || !window.WSJump) return;
              if (x.kind === "library") window.WSJump.openLibraryBook(x.id, x.index);
              else if (x.kind === "serial") window.WSJump.openSerialChapter(x.dir, x.file);
              else window.WSJump.openDaily(x.path);
            });
          });
        }).catch(function () { if (listEl) listEl.innerHTML = '<span class="lore-status">查找失败</span>'; });
      });
    }
    if ($("#lfLinkProject")) {
      var selP = $("#lfLinkProject"), selC = $("#lfLinkChapter");
      if (window.WSAPI && window.WSAPI.projects) window.WSAPI.projects().then(function (r) {
        if (mySeq !== loreAsyncSeq) return;            /* 已经切到别的词条：丢弃过期响应 */
        var items = (r && r.items) || [];
        selP.innerHTML = '<option value="">不关联</option>' + items.map(function (p) {
          return '<option value="' + esc(p.dir) + '">' + esc(p.title || p.dir) + '</option>';
        }).join("");
        selP.value = item.projectDir || "";
        function loadChaps(dir, wantFile) {
          if (!dir) { selC.innerHTML = '<option value="">选择章节…</option>'; return; }
          var lseq = ++loreLinkSeq;
          window.WSAPI.project(dir).then(function (pr) {
            if (lseq !== loreLinkSeq) return;          /* 过期响应：又换了项目 */
            var files = pr.files || [], names = pr.chapters || [];
            selC.innerHTML = '<option value="">选择章节…</option>' + files.map(function (f, i) {
              return '<option value="' + esc(f) + '">' + esc(names[i] || f) + '</option>';
            }).join("");
            selC.value = wantFile || item.chapterFile || "";
          }).catch(wsCatch("lore"));
        }
        loadChaps(item.projectDir, item.chapterFile);
        selP.addEventListener("change", function () { item.projectDir = selP.value; item.chapterFile = ""; item.chapterName = ""; item.updated = nowStr(); loadChaps(item.projectDir, ""); if (timelineOpen) renderList(false); persistSoon(); });
        selC.addEventListener("change", function () {
          item.chapterFile = selC.value;
          item.chapterName = selC.options[selC.selectedIndex] ? selC.options[selC.selectedIndex].textContent : "";
          item.updated = nowStr(); if (timelineOpen) renderList(false); persistSoon();
        });
        if ($("#btnLoreJumpChapter")) $("#btnLoreJumpChapter").addEventListener("click", function () {
          if (item.projectDir && item.chapterFile && window.WSJump) window.WSJump.openSerialChapter(item.projectDir, item.chapterFile);
          else flashStatus("先选一下关联的项目和章节", "warn");
        });
      }).catch(wsCatch("lore"));
    }
    if ($("#btnLoreCloseEditor")) {
      $("#btnLoreCloseEditor").addEventListener("click", function () {
        selectedId = "";
        renderList(false);
        renderEditor();
      });
    }

    var delBtn = $("#btnLoreDel");
    if (delBtn) {
      delBtn.addEventListener("click", function () {
        askConfirm("移到回收站？", activeTab === "outlines" ? "时间线和大纲共用此节点。删除后两处都会移除，可在设定回收站恢复。" : "删掉后会先在回收站歇着，随时能在顶部「回收站」找回").then(function (ok) {
          if (!ok) return;
          var rels = activeTab === "characters"
            ? (data.relations || []).filter(function (r) { return r.from === item.id || r.to === item.id; })
            : [];
          var kind = activeTab === "characters" ? "character" : (activeTab === "entries" ? "entry" : "outline");
          pushTrashRecord(kind, item, rels);
          data[activeTab] = data[activeTab].filter(function (x) { return x.id !== item.id; });
          if (activeTab === "characters") {
            data.relations = (data.relations || []).filter(function (r) { return r.from !== item.id && r.to !== item.id; });
          }
          selectedId = "";
          renderList(false);
          renderEditor();
          persistSoon();
          flashStatus("已移到回收站", "ok");
        });
      });
    }
  }

  function createItem(placement) {
    if (timelineOpen && !(placement && placement.outline)) {
      timeline.newPoint(placement);
      return;
    }
    var item;
    if (activeTab === "characters") {
      item = {
        id: uid("c"),
        name: "新角色 " + (data.characters.length + 1),
        alias: "", role: "重要角色", faction: "", traits: "", catchphrase: "",
        tags: [], notes: "", hiddenNotes: "", avatar: "",
        color: COLORS[data.characters.length % COLORS.length],
        gx: 24 + ((data.characters.length * 19) % 54),
        gy: 24 + ((data.characters.length * 23) % 50),
        updated: nowStr()
      };
      data.characters.unshift(item);
    } else if (activeTab === "entries") {
      var cat = ENTRY_CATS.indexOf(activeFilter) >= 0 ? activeFilter : ENTRY_CATS[0];
      item = {
        id: uid("e"),
        title: "新设定词条 " + (data.entries.length + 1),
        category: cat, sourceType: activeFilter === "__fanon" ? "fanon" : "canon",
        pinned: false, tags: [], content: "", updated: nowStr()
      };
      data.entries.unshift(item);
    } else {
      item = {
        id: uid("o"),
        volume: "第一卷",
        title: "大纲节点 " + (data.outlines.length + 1),
        status: "idea", tone: "setup", foreshadow: "", resolved: false, notes: "", updated: nowStr()
      };
      if (timelineOpen) {
        if (activeFilter.indexOf("tone:") === 0) item.tone = activeFilter.slice(5);
        activeFilter = "all";
        searchQuery = "";
        $("#loreSearch").value = "";
        timeline.place(item, placement);
      }
      data.outlines.push(item);
    }
    selectedId = item.id;
    renderList(false);
    renderEditor();
    persistSoon();
    if (timelineOpen) timeline.locate(item.id, false);
    var firstInput = timelineOpen ? $("#lfTitle") : $("#loreEditorForm input:not([type=file])");
    if (firstInput) { firstInput.focus(); firstInput.select(); }
  }

  function doExport(fmt) {
    if (window.WSAPI && window.WSAPI.available && window.WSAPI.exportLore) {
      window.WSAPI.saveLore(loreDoc()).then(function () {
        return window.WSAPI.exportLore(fmt);
      }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "导出失败");
        flashStatus("已导出：" + r.path, "ok");
      }).catch(function (e) {
        flashStatus("导出失败：" + e.message, "err");
      });
    } else {
      var blob = new Blob([JSON.stringify({ type: "wuyu-lore-work-pack", v: 2, exportedAt: nowStr(), work: data }, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (data.name || "设定") + "_设定同步包.json";
      a.click();
      flashStatus("已下载同步包", "ok");
    }
  }
