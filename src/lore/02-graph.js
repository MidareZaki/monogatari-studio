
  var tierCmpA = 0;
  var tierCmpB = 1;

  function renderPowerTiersStage(item) {
    var extra = item.extra || {};
    var tiers = Array.isArray(extra.tiers) ? extra.tiers : [];
    var hasRaw = !!(extra.powerTiers && extra.powerTiers.trim());
    var html = '<div class="lf-stage-sec">' +
      '<div class="lf-label-row"><label>⚡ 可视化境界阶梯（' + tiers.length + ' 阶）</label><div style="display:flex;gap:6px">' +
      (tiers.length >= 2 ? '<button type="button" class="lf-expand-btn' + (tierCompareOn ? " on" : "") + '" id="btnTierCompare">' + (tierCompareOn ? "收起对比" : "并列对比") + '</button>' : '') +
      (tiers.length === 0 && hasRaw ? '<button type="button" class="lf-expand-btn" id="btnTierImport">从文本导入</button>' : '') +
      '<button type="button" class="lf-expand-btn" id="btnTierAdd">＋ 下一阶</button>' +
      '</div></div>';

    if (tierCompareOn && tiers.length >= 2) {
      var idxA = Math.min(tierCmpA, tiers.length - 1);
      var idxB = Math.min(tierCmpB, tiers.length - 1);
      if (idxA === idxB && tiers.length > 1) idxB = idxA === 0 ? 1 : 0;
      var tA = tiers[idxA], tB = tiers[idxB];
      var optList = function (selIdx) {
        return tiers.map(function (t, idx) {
          return '<option value="' + idx + '"' + (idx === selIdx ? ' selected' : '') + '>' + (idx + 1) + '. ' + esc(t.name || ("第" + (idx + 1) + "阶")) + '</option>';
        }).join("");
      };
      var cmpRow = function (lab, key) {
        return '<div class="lf-cmp-row"><b>' + lab + '</b><span>' + esc((tA && tA[key]) || "—") + '</span><span>' + esc((tB && tB[key]) || "—") + '</span></div>';
      };
      html += '<div class="lf-tier-cmp">' +
        '<div class="lf-cmp-head"><span>维度</span><select id="lfTierCmpA">' + optList(idxA) + '</select><select id="lfTierCmpB">' + optList(idxB) + '</select></div>' +
        cmpRow("寿元", "life") + cmpRow("外在表现", "look") + cmpRow("战力参照", "power") + cmpRow("突破代价", "cost") +
        '</div>';
    }

    if (!tiers.length) {
      html += '<div class="lore-status">尚未建立阶梯，点右上角「＋ 下一阶」开始构建境界体系</div>';
    } else {
      html += '<div class="lf-tier-list">' + tiers.map(function (t, i) {
        return '<div class="lf-tier-card" data-tier-i="' + i + '">' +
          '<div class="lf-tier-top">' +
            '<span class="lf-tier-num">' + (i + 1) + '</span>' +
            '<input class="lf-tier-name" data-tk="name" data-ti="' + i + '" value="' + esc(t.name || "") + '" placeholder="境界名称（如：一阶·启灵）">' +
            '<div class="lf-tier-ops">' +
              (i > 0 ? '<button type="button" data-tact="up" data-ti="' + i + '" title="上移">↑</button>' : '') +
              (i < tiers.length - 1 ? '<button type="button" data-tact="down" data-ti="' + i + '" title="下移">↓</button>' : '') +
              '<button type="button" data-tact="del" data-ti="' + i + '" title="删除此阶">✕</button>' +
            '</div>' +
          '</div>' +
          '<div class="lf-tier-grid">' +
            '<input data-tk="life" data-ti="' + i + '" value="' + esc(t.life || "") + '" placeholder="寿元（如：两百载）">' +
            '<input data-tk="power" data-ti="' + i + '" value="' + esc(t.power || "") + '" placeholder="战力参照（如：可敌百人）">' +
            '<input data-tk="look" data-ti="' + i + '" value="' + esc(t.look || "") + '" placeholder="外在表现（如：瞳生金纹）">' +
            '<input data-tk="cost" data-ti="' + i + '" value="' + esc(t.cost || "") + '" placeholder="突破代价 / 失控风险">' +
          '</div>' +
        '</div>';
      }).join("") + '</div>';
    }
    return html + '</div>';
  }

  function renderOrgStage(item) {
    var extra = item.extra || {};
    var curEmblem = extra.orgEmblem || "";
    var manualIds = Array.isArray(extra.orgMembers) ? extra.orgMembers : [];
    var titleTrim = (item.title || "").trim();
    var allChars = data.characters || [];
    var members = [];
    var memberSet = {};
    allChars.forEach(function (c) {
      var byFaction = titleTrim && (c.faction || "").trim() === titleTrim;
      var byManual = manualIds.indexOf(c.id) >= 0;
      if (byFaction || byManual) {
        memberSet[c.id] = true;
        members.push({ ch: c, auto: byFaction && !byManual });
      }
    });
    var candChars = allChars.filter(function (c) { return !memberSet[c.id]; });
    var emblemHtml = ORG_EMBLEMS.map(function (em) {
      return '<button type="button" class="lf-emblem-btn' + (curEmblem === em ? " on" : "") + '" data-emblem="' + em + '" title="设为势力徽章">' + em + '</button>';
    }).join("") + (curEmblem ? '<button type="button" class="lf-emblem-btn clear" data-emblem="" title="清除徽章">✕</button>' : '');

    var memberHtml = members.length
      ? '<div class="lf-member-wall">' + members.map(function (m) {
          var c = m.ch;
          var ava = c.avatar ? ('<img src="' + esc(c.avatar) + '" alt="">') : esc((c.name || "?").trim().slice(0, 1));
          return '<span class="lf-member-chip">' +
            '<button type="button" class="lf-member-go" data-jump-char="' + esc(c.id) + '" title="跳转到角色卡">' +
              '<span class="lf-member-ava" style="background:' + esc(c.color || COLORS[0]) + '">' + ava + '</span>' +
              '<span>' + esc(c.name || "未命名") + (c.role ? ' <em>' + esc(c.role) + '</em>' : '') + '</span>' +
            '</button>' +
            (m.auto ? '' : '<button type="button" class="lf-link-del" data-rm-member="' + esc(c.id) + '" title="移出成员">✕</button>') +
          '</span>';
        }).join("") + '</div>'
      : '<div class="lore-status">暂无成员；角色卡「所属阵营」填「' + esc(titleTrim || "本势力名称") + '」也会自动归入</div>';

    var candOpts = '<option value="">＋ 从角色卡添加成员…</option>' + candChars.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.name || "未命名") + (c.role ? " · " + esc(c.role) : "") + '</option>';
    }).join("");

    return '<div class="lf-stage-sec">' +
      '<div class="lf-label-row"><label>⚑ 势力徽章</label></div>' +
      '<div class="lf-emblem-row">' + emblemHtml + '</div>' +
      '<div class="lf-label-row" style="margin-top:10px"><label>👥 势力成员（' + members.length + ' 人）</label></div>' +
      memberHtml +
      (candChars.length ? '<div class="lf-link-add-row" style="margin-top:6px"><select id="lfOrgAddMember">' + candOpts + '</select></div>' : '') +
      '</div>';
  }

  function renderChronicleStage(item) {
    var extra = item.extra || {};
    var tlId = extra.timelineId || "";
    var out = tlId ? (data.outlines || []).find(function (o) { return o.id === tlId; }) : null;
    var html = '<div class="lf-stage-sec"><div class="lf-label-row"><label>⏳ 故事时间线联动</label></div>';
    if (out) {
      var dt = (out.storyTime && out.storyTime.label) || out.volume || "时间线节点";
      html += '<div class="lf-link-chips">' +
        '<span class="lf-link-chip" style="--chip-accent:#7aa2f7">' +
          '<button type="button" class="lf-link-go" id="btnEraJumpTl" title="在时间线画布中定位">📅 ' + esc(out.title || "未命名节点") + ' · ' + esc(dt) + '</button>' +
          '<button type="button" class="lf-link-del" id="btnEraUnlinkTl" title="取消时间线关联">✕</button>' +
        '</span>' +
      '</div>';
    } else {
      var tlOpts = '<option value="">关联已有时间线节点…</option>' + (data.outlines || []).map(function (o) {
        return '<option value="' + esc(o.id) + '">' + esc(o.title || "未命名节点") + (o.volume ? " (" + esc(o.volume) + ")" : "") + '</option>';
      }).join("");
      html += '<div style="display:flex;gap:6px;align-items:center">' +
        '<select id="lfEraLinkTl" style="flex:1">' + tlOpts + '</select>' +
        '<button type="button" class="lf-expand-btn" id="btnEraPushTl" title="直接在故事时间线新建并关联">＋ 推送到时间线</button>' +
      '</div>';
    }
    return html + '</div>';
  }

  function renderEntryTypeFields(item, schema) {
    var extra = item.extra || {};
    var fields = schema.fields || [];
    var rows = [];
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      var next = fields[i + 1];
      var fieldHtml = function (fld) {
        var val = String(extra[fld.key] || "");
        if (fld.type === "textarea") {
          return '<div class="lf-field"><label>' + esc(fld.label) + '</label>' +
            '<textarea data-extra-key="' + esc(fld.key) + '" rows="' + (fld.rows || 2) + '" placeholder="' + esc(fld.placeholder || "") + '">' + esc(val) + '</textarea></div>';
        }
        if (fld.type === "select") {
          var optsHtml = (fld.options || []).map(function (opt) {
            return '<option value="' + esc(opt) + '"' + (val === opt ? ' selected' : '') + '>' + esc(opt || "未指定") + '</option>';
          }).join("");
          return '<div class="lf-field"><label>' + esc(fld.label) + '</label>' +
            '<select data-extra-key="' + esc(fld.key) + '">' + optsHtml + '</select></div>';
        }
        return '<div class="lf-field"><label>' + esc(fld.label) + '</label>' +
          '<input data-extra-key="' + esc(fld.key) + '" value="' + esc(val) + '" placeholder="' + esc(fld.placeholder || "") + '"></div>';
      };
      if (f.half && next && next.half) {
        rows.push('<div class="lf-grid">' + fieldHtml(f) + fieldHtml(next) + '</div>');
        i++;
      } else {
        rows.push(fieldHtml(f));
      }
    }
    var cat = item.category || ENTRY_CATS[0];
    var stageHtml = "";
    if (cat === "力量体系") stageHtml = renderPowerTiersStage(item);
    else if (cat === "势力组织") stageHtml = renderOrgStage(item);
    else if (cat === "历史年表") stageHtml = renderChronicleStage(item);
    var mgrHtml = fieldMgrOpen ? renderFieldManager(cat, schema) : "";
    return '<div class="lf-type-box" style="--type-accent:' + esc(schema.color) + '">' +
      '<div class="lf-type-head"><span>' + schema.icon + ' ' + esc(cat) + '</span><div style="display:flex;align-items:center;gap:6px"><em>' + esc(schema.sub) + '</em><button type="button" class="lf-expand-btn' + (fieldMgrOpen ? ' on' : '') + '" id="btnManageCatFields" title="自定义此分类的字段">⚙ 字段</button></div></div>' +
      mgrHtml + rows.join("") + stageHtml +
      '</div>';
  }

  var fieldMgrOpen = false;
  var CUSTOM_CAT_ICONS = ["🧬", "🐾", "🧪", "📜", "💎", "🏰", "🗡", "🌌", "🔮", "🌿"];

  function renderFieldManager(cat, schema) {
    var builtins = schema.builtinFields || [];
    var hiddenList = schema.hiddenFields || [];
    var extraList = schema.extraFields || [];
    var bHtml = builtins.map(function (f) {
      var isHid = hiddenList.indexOf(f.key) >= 0;
      return '<button type="button" class="lf-fm-pill' + (isHid ? ' is-hid' : '') + '" data-toggle-builtin="' + esc(f.key) + '" title="' + (isHid ? '点击恢复显示' : '点击隐藏（保留已填内容）') + '">' +
        (isHid ? '👁‍🗨 ' : '✓ ') + esc(f.label) + '</button>';
    }).join("");
    var eHtml = extraList.map(function (f, i) {
      return '<div class="lf-fm-row">' +
        '<span>' + esc(f.label) + ' <em>(' + (f.type === "textarea" ? "多行" : "单行") + ')</em></span>' +
        '<div class="lf-tier-ops">' +
          (i > 0 ? '<button type="button" data-cf-act="up" data-cf-i="' + i + '" title="上移">↑</button>' : '') +
          (i < extraList.length - 1 ? '<button type="button" data-cf-act="down" data-cf-i="' + i + '" title="下移">↓</button>' : '') +
          '<button type="button" data-cf-act="del" data-cf-i="' + i + '" title="删除自定义字段">✕</button>' +
        '</div>' +
      '</div>';
    }).join("");
    return '<div class="lf-field-mgr">' +
      (builtins.length ? '<div class="lf-fm-sec"><span class="lf-link-lab">内置字段（点击隐藏/恢复，隐藏不丢数据）</span><div class="lf-fm-pills">' + bHtml + '</div></div>' : '') +
      (extraList.length ? '<div class="lf-fm-sec"><span class="lf-link-lab">自定义字段</span>' + eHtml + '</div>' : '') +
      '<div class="lf-fm-add">' +
        '<input id="cfNewLabel" placeholder="新字段名称（如：弱点 / 产地）" maxlength="18">' +
        '<select id="cfNewType"><option value="text">单行</option><option value="textarea">多行</option></select>' +
        '<button type="button" class="lf-expand-btn" id="btnCfAdd">＋ 添加</button>' +
      '</div>' +
    '</div>';
  }

  function openCustomCatModal() {
    var modal = $("#loreCustomCatModal");
    if (!modal) return;
    var chosenIcon = CUSTOM_CAT_ICONS[0];
    var chosenColor = COLORS[0];
    if ($("#ccName")) $("#ccName").value = "";
    if ($("#ccSub")) $("#ccSub").value = "";
    if ($("#ccFields")) $("#ccFields").value = "核心特征 关联来源 备注";
    var iconsBox = $("#ccIcons");
    if (iconsBox) {
      iconsBox.innerHTML = CUSTOM_CAT_ICONS.map(function (ic, i) {
        return '<button type="button" class="lf-emblem-btn' + (i === 0 ? ' on' : '') + '" data-cc-icon="' + ic + '">' + ic + '</button>';
      }).join("");
      $$("[data-cc-icon]", iconsBox).forEach(function (b) {
        b.addEventListener("click", function () {
          chosenIcon = b.dataset.ccIcon;
          $$("[data-cc-icon]", iconsBox).forEach(function (x) { x.classList.toggle("on", x === b); });
        });
      });
    }
    var colsBox = $("#ccColors");
    if (colsBox) {
      colsBox.innerHTML = COLORS.map(function (c, i) {
        return '<button type="button" class="lf-swatch' + (i === 0 ? ' on' : '') + '" data-cc-col="' + c + '" style="background:' + c + '"></button>';
      }).join("");
      $$("[data-cc-col]", colsBox).forEach(function (b) {
        b.addEventListener("click", function () {
          chosenColor = b.dataset.ccCol;
          $$("[data-cc-col]", colsBox).forEach(function (x) { x.classList.toggle("on", x === b); });
        });
      });
    }
    modal.dataset.icon = chosenIcon;
    modal.dataset.color = chosenColor;
    if (iconsBox) iconsBox.onclick = function (e) {
      var b = e.target.closest("[data-cc-icon]");
      if (b) modal.dataset.icon = b.dataset.ccIcon;
    };
    if (colsBox) colsBox.onclick = function (e) {
      var b = e.target.closest("[data-cc-col]");
      if (b) modal.dataset.color = b.dataset.ccCol;
    };
    modal.hidden = false;
    if ($("#ccName")) $("#ccName").focus();
  }

  if ($("#ccCancel")) $("#ccCancel").addEventListener("click", function () {
    if ($("#loreCustomCatModal")) $("#loreCustomCatModal").hidden = true;
  });
  if ($("#loreCustomCatModal")) $("#loreCustomCatModal").addEventListener("click", function (e) {
    if (e.target === $("#loreCustomCatModal")) $("#loreCustomCatModal").hidden = true;
  });
  if ($("#ccCreate")) $("#ccCreate").addEventListener("click", function () {
    var modal = $("#loreCustomCatModal");
    var name = ($("#ccName") && $("#ccName").value || "").trim();
    if (!name) { flashStatus("请填写分类名称", "err"); if ($("#ccName")) $("#ccName").focus(); return; }
    if (allEntryCats().indexOf(name) >= 0) { flashStatus("分类「" + name + "」已存在", "err"); return; }
    var sub = ($("#ccSub") && $("#ccSub").value || "").trim() || "自定义词条档案";
    var rawFields = ($("#ccFields") && $("#ccFields").value || "").split(/[\s,，、]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!rawFields.length) rawFields = ["核心特征", "备注"];
    var fields = rawFields.map(function (lbl, idx) {
      return { key: "cf_" + Date.now().toString(36) + "_" + idx, label: lbl, type: idx === rawFields.length - 1 ? "textarea" : "text", rows: 2, placeholder: "填写" + lbl + "…" };
    });
    var cfg = ensureEntryConfig();
    cfg.customCats.push({
      name: name,
      icon: (modal && modal.dataset.icon) || "🧬",
      color: (modal && modal.dataset.color) || COLORS[0],
      sub: sub,
      fields: fields
    });
    if (modal) modal.hidden = true;
    activeFilter = name;
    persistSoon();
    renderList(false);
    flashStatus("已创建自定义分类「" + name + "」", "ok");
  });

  var entryJumpHistory = [];

  function entryFullText(ent) {
    var parts = [ent.content || ""];
    if (ent.extra && typeof ent.extra === "object") {
      Object.keys(ent.extra).forEach(function (k) { parts.push(ent.extra[k] || ""); });
    }
    return parts.join("\n");
  }

  function computeEntryRelations(item) {
    var all = data.entries || [];
    var byId = {};
    all.forEach(function (e) { byId[e.id] = e; });

    var linked = [];
    var linkedSet = {};
    (item.links || []).forEach(function (id) {
      if (id !== item.id && byId[id] && !linkedSet[id]) {
        linkedSet[id] = true;
        linked.push(byId[id]);
      }
    });

    var selfText = entryFullText(item);
    var mentioned = [];
    all.forEach(function (other) {
      if (other.id === item.id || linkedSet[other.id]) return;
      var t = (other.title || "").trim();
      if (!t || t.length < 2) return;
      if (selfText.indexOf("@" + t) >= 0 || selfText.indexOf("【" + t + "】") >= 0) {
        mentioned.push(other);
      }
    });

    var backlinks = [];
    var myTitle = (item.title || "").trim();
    all.forEach(function (other) {
      if (other.id === item.id) return;
      var direct = Array.isArray(other.links) && other.links.indexOf(item.id) >= 0;
      var txt = entryFullText(other);
      var ref = myTitle.length >= 2 && (txt.indexOf("@" + myTitle) >= 0 || txt.indexOf("【" + myTitle + "】") >= 0);
      if (direct || ref) {
        backlinks.push({ entry: other, direct: direct, ref: ref });
      }
    });

    var candidates = all.filter(function (other) {
      return other.id !== item.id && !linkedSet[other.id];
    });

    return { linked: linked, mentioned: mentioned, backlinks: backlinks, candidates: candidates };
  }

  function jumpToEntry(targetId, fromId) {
    var target = (data.entries || []).find(function (e) { return e.id === targetId; });
    if (!target) return;
    if (fromId && fromId !== targetId) {
      entryJumpHistory.push(fromId);
      if (entryJumpHistory.length > 20) entryJumpHistory.shift();
    }
    if (activeTab !== "entries") {
      if (typeof window.__wsLoreSwitchSub === "function") window.__wsLoreSwitchSub("entries");
    }
    if (activeFilter !== "all" && (target.category || "") !== activeFilter) {
      activeFilter = "all";
    }
    if (searchQuery.trim()) {
      searchQuery = "";
      if ($("#loreSearch")) $("#loreSearch").value = "";
    }
    selectedId = targetId;
    if (fromId && typeof pinEntryTab === "function") pinEntryTab(fromId);
    if (typeof openEntryTab === "function") openEntryTab(targetId, false);
    renderList(false);
    renderEditor();
    if ($("#loreEditorCol")) $("#loreEditorCol").scrollTop = 0;
  }

  function getEntryTemplate(cat) {
    return ENTRY_TEMPLATES[cat] || ENTRY_TEMPLATES["名词解释"];
  }

  function applyEntryTemplate(item, onSync) {
    if (!item) return;
    var cat = item.category || ENTRY_CATS[0];
    var tpl = ENTRY_TEMPLATES[cat];
    if (!tpl) {
      var sch = getEntrySchema(cat);
      tpl = (sch.fields || []).map(function (f) { return "【" + f.label + "】\n"; }).join("\n") || ENTRY_TEMPLATES["名词解释"];
    }
    var cur = String(item.content || "").trim();
    if (!cur) {
      item.content = tpl;
      item.updated = nowStr();
      if (typeof onSync === "function") onSync(item.content);
      renderList(false);
      persistSoon();
      flashStatus("已套用「" + cat + "」设定模板", "ok");
      return;
    }
    item.content = cur + "\n\n" + tpl;
    item.updated = nowStr();
    if (typeof onSync === "function") onSync(item.content);
    renderList(false);
    persistSoon();
    flashStatus("已在末尾追加「" + cat + "」设定模板", "ok");
  }

  function findMapLinkForEntry(entryId) {
    if (!entryId || !Array.isArray(data.worldMaps)) return null;
    for (var i = 0; i < data.worldMaps.length; i++) {
      var m = data.worldMaps[i];
      var lms = m.landmarks || [];
      for (var j = 0; j < lms.length; j++) {
        if (lms[j].entryId === entryId) return { mapId: m.id, kind: "landmark", id: lms[j].id, label: lms[j].name || m.name || "地图地标" };
      }
      var regs = m.regions || [];
      for (var k = 0; k < regs.length; k++) {
        if (regs[k].entryId === entryId) return { mapId: m.id, kind: "region", id: regs[k].id, label: regs[k].name || m.name || "地图势力" };
      }
    }
    return null;
  }

  function jumpToMapLink(link) {
    if (!link) return;
    if (link.mapId) data.activeMapId = link.mapId;
    if (typeof window.__wsLoreSwitchSub === "function") {
      window.__wsLoreSwitchSub("map");
    }
    if (typeof worldMap !== "undefined" && worldMap && typeof worldMap.focusItem === "function") {
      requestAnimationFrame(function () { worldMap.focusItem(link.kind, link.id); });
    }
  }

  function deleteLoreItem(item, tabOverride) {
    if (!item) return;
    var listKey = tabOverride || activeTab;
    askConfirm("移到回收站？", listKey === "outlines" ? "时间线和大纲共用此节点。删除后两处都会移除，可在设定回收站恢复。" : "删掉后会先在回收站歇着，随时能在顶部「回收站」找回").then(function (ok) {
      if (!ok) return;
      var rels = listKey === "characters"
        ? (data.relations || []).filter(function (r) { return r.from === item.id || r.to === item.id; })
        : [];
      var kind = listKey === "characters" ? "character" : (listKey === "entries" ? "entry" : "outline");
      var recItem = Object.assign({}, item);
      pushTrashRecord(kind, item, rels);
      var tid = data.trash[0] && data.trash[0].id;
      data[listKey] = (data[listKey] || []).filter(function (x) { return x.id !== item.id; });
      if (listKey === "characters") {
        data.relations = (data.relations || []).filter(function (r) { return r.from !== item.id && r.to !== item.id; });
      }
      if (selectedId === item.id) selectedId = "";
      renderList(false);
      renderEditor();
      persistSoon();
      flashStatus("已移到回收站", "ok");
      if (typeof showUndoBar === "function" && tid) {
        showUndoBar("已移入设定回收站", function () {
          data.trash = (data.trash || []).filter(function (t) { return t.id !== tid; });
          data[listKey].push(recItem);
          if (rels.length) data.relations = (data.relations || []).concat(rels);
          selectedId = recItem.id;
          renderList(false); renderEditor(); persistSoon();
          flashStatus("已撤销删除", "ok");
        });
      }
    });
  }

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
    if (mapOpen) {
      if (typeof worldMap !== "undefined" && worldMap) worldMap.renderEditor(form, edCol);
      return;
    }
    var list = currentList();
    var item = list.find(function (x) { return x.id === selectedId; });
    if (!item) {
      edCol.classList.remove("open");
      edCol.dataset.lastOpenId = "";
      form.hidden = true;
      form.innerHTML = "";
      return;
    }
    var isNewItem = edCol.dataset.lastOpenId !== (item.id || "");
    edCol.dataset.lastOpenId = item.id || "";
    edCol.classList.add("open");
    form.hidden = false;
    if (isNewItem) {
      edCol.scrollTop = 0;
      requestAnimationFrame(function () { edCol.scrollTop = 0; });
    }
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
      var hiColor = item.highlightColor || item.color || COLORS[0];
      var hiSwatches = COLORS.map(function (col) {
        return '<button type="button" class="lf-swatch lf-hi-swatch' + (hiColor === col ? " on" : "") + '" data-hicol="' + col + '" style="background:' + col + '" aria-label="高亮颜色"></button>';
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
        '<div class="lf-hi-box">' +
          '<div class="lf-hi-row"><span>高亮角色球</span><label class="lf-check lf-hi-switch"><input type="checkbox" id="lfHighlight"' + (item.highlight ? " checked" : "") + '></label></div>' +
          '<div class="lf-hi-colors' + (item.highlight ? "" : " is-dim") + '" id="lfHiColors">' +
            hiSwatches +
            '<input type="color" id="lfHiColorPick" class="lf-hi-pick" value="' + esc(hiColor) + '" title="自定义高亮颜色">' +
          '</div>' +
        '</div>' +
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

      if ($("#lfHighlight")) {
        $("#lfHighlight").addEventListener("change", function () {
          item.highlight = !!this.checked;
          if (!item.highlightColor) item.highlightColor = item.color || COLORS[0];
          item.updated = nowStr();
          if ($("#lfHiColors")) $("#lfHiColors").classList.toggle("is-dim", !item.highlight);
          renderList(false);
          persistSoon();
        });
      }
      $$(".lf-hi-swatch", form).forEach(function (sw) {
        sw.addEventListener("click", function () {
          item.highlightColor = sw.dataset.hicol;
          item.highlight = true;
          item.updated = nowStr();
          if ($("#lfHighlight")) $("#lfHighlight").checked = true;
          if ($("#lfHiColors")) $("#lfHiColors").classList.remove("is-dim");
          if ($("#lfHiColorPick")) $("#lfHiColorPick").value = item.highlightColor;
          $$(".lf-hi-swatch", form).forEach(function (x) { x.classList.toggle("on", x === sw); });
          renderList(false);
          persistSoon();
        });
      });
      if ($("#lfHiColorPick")) {
        $("#lfHiColorPick").addEventListener("input", function () {
          item.highlightColor = this.value;
          item.highlight = true;
          item.updated = nowStr();
          if ($("#lfHighlight")) $("#lfHighlight").checked = true;
          if ($("#lfHiColors")) $("#lfHiColors").classList.remove("is-dim");
          $$(".lf-hi-swatch", form).forEach(function (x) { x.classList.toggle("on", x.dataset.hicol === this.value); }.bind(this));
          renderList(false);
          persistSoon();
        });
      }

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
      var curCat = item.category || ENTRY_CATS[0];
      var schema = getEntrySchema(curCat);
      var opts = allEntryCats().map(function (c) {
        return '<option value="' + esc(c) + '"' + (curCat === c ? " selected" : "") + ">" + esc(c) + "</option>";
      }).join("");
      var mapLink = findMapLinkForEntry(item.id);
      var relInfo = computeEntryRelations(item);
      var prevJumpId = entryJumpHistory.length ? entryJumpHistory[entryJumpHistory.length - 1] : "";
      var prevJumpItem = prevJumpId ? (data.entries || []).find(function (e) { return e.id === prevJumpId; }) : null;
      var chipForEntry = function (ent, prefix) {
        var c = ent.category || ENTRY_CATS[0];
        var s = getEntrySchema(c);
        return '<span class="lf-link-chip" style="--chip-accent:' + esc(s.color) + '">' +
          '<button type="button" class="lf-link-go" data-jump-entry="' + esc(ent.id) + '" title="跳转到「' + esc(ent.title || "未命名") + '」">' +
          (prefix ? '<span class="lf-link-pre">' + esc(prefix) + '</span>' : '') + s.icon + ' ' + esc(ent.title || "未命名设定") +
          '</button>' +
          (prefix ? '' : '<button type="button" class="lf-link-del" data-unlink-entry="' + esc(ent.id) + '" title="取消关联">✕</button>') +
          '</span>';
      };
      var candOpts = '<option value="">＋ 选择要关联的其他词条…</option>' + relInfo.candidates.map(function (cEnt) {
        return '<option value="' + esc(cEnt.id) + '">[' + esc(cEnt.category || ENTRY_CATS[0]) + '] ' + esc(cEnt.title || "未命名设定") + '</option>';
      }).join("");
      form.innerHTML =
        '<div class="lf-head"><div><div class="lore-kicker">' + esc(schema.kicker) + '</div><h3>' + schema.icon + ' ' + esc(curCat) + ' · 词条</h3></div><div class="lf-head-ops">' +
        (prevJumpItem ? '<button type="button" class="lf-expand-btn" id="btnEntryBack" title="返回上一个词条">← ' + esc((prevJumpItem.title || "上一词条").slice(0, 8)) + '</button>' : '') +
        (mapLink ? '<button type="button" class="lf-expand-btn" id="btnEntryMapJump" title="跳转到世界地图对应位置">🗺 地图定位</button>' : '') +
        '<button type="button" class="lf-close" id="btnLoreCloseEditor" title="收起详情">✕</button></div></div>' +
        '<div class="lf-field"><label>词条名称</label><input id="lfTitle" value="' + esc(item.title || "") + '" placeholder="设定标题"></div>' +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>分类（切换改变下方专属菜单）</label><select id="lfCat">' + opts + "</select></div>" +
          '<div class="lf-field"><label>性质</label><select id="lfSource"><option value="canon"' + (item.sourceType !== "fanon" ? " selected" : "") + '>原作考据</option><option value="fanon"' + (item.sourceType === "fanon" ? " selected" : "") + ">本篇私设</option></select></div>" +
        "</div>" +
        renderEntryTypeFields(item, schema) +
        '<div class="lf-link-box">' +
          '<div class="lf-label-row"><label>🔗 词条联动与反向引用</label><span class="lore-status">支持 @词条名 自动识别</span></div>' +
          '<div class="lf-link-add-row"><select id="lfEntryLinkAdd">' + candOpts + '</select></div>' +
          (relInfo.linked.length ? '<div class="lf-link-group"><span class="lf-link-lab">主动关联</span><div class="lf-link-chips">' + relInfo.linked.map(function (x) { return chipForEntry(x, ""); }).join("") + '</div></div>' : '') +
          (relInfo.mentioned.length ? '<div class="lf-link-group"><span class="lf-link-lab">正文提及</span><div class="lf-link-chips">' + relInfo.mentioned.map(function (x) { return chipForEntry(x, "@"); }).join("") + '</div></div>' : '') +
          (relInfo.backlinks.length ? '<div class="lf-link-group"><span class="lf-link-lab">反向引用（被以下词条提及）</span><div class="lf-link-chips">' + relInfo.backlinks.map(function (b) { return chipForEntry(b.entry, "←"); }).join("") + '</div></div>' : '') +
          ((!relInfo.linked.length && !relInfo.mentioned.length && !relInfo.backlinks.length) ? '<div class="lore-status" style="margin-top:4px">暂未与其他词条联动，可在上方下拉选择，或在正文里写 @词条名</div>' : '') +
        '</div>' +
        '<div class="lf-field"><label>标签（空格分隔）</label><input id="lfTags" value="' + esc((item.tags || []).join(" ")) + '" placeholder="关键词"></div>' +
        '<div class="lf-grid">' +
          '<label class="lf-check"><input type="checkbox" id="lfPinned"' + (item.pinned ? " checked" : "") + '> ★ 置顶为常用设定</label>' +
          '<label class="lf-check"><input type="checkbox" id="lfHighlightInText"' + (item.highlightInText !== false ? " checked" : "") + '> ✨ 连载正文标出名称</label>' +
        '</div>' +
        '<div class="lf-field"><label>退场章节（选填，该章之后不再于正文标出与提及）</label><input id="lfRetireChapter" value="' + esc(item.retireChapter || "") + '" placeholder="如：第 24 章 或 章节标题关键词"></div>' +
        '<div class="lf-field"><div class="lf-label-row"><label>详细补充 / 正文</label><div style="display:flex;gap:6px"><button type="button" class="lf-expand-btn" id="btnEntryTpl">套用「' + esc(curCat) + '」模板</button><button type="button" class="lf-expand-btn" data-focus-field="content">专注编辑</button></div></div><textarea id="lfContent" style="min-height:170px" placeholder="记录更细致的设定细节、剧情关联或备忘…支持写 @词条名 自动联动">' + esc(item.content || "") + "</textarea></div>" +
        '<div class="lf-field lf-appear" id="lfAppearBox"><div class="lf-label-row"><label>出场位置（反查章节）</label><button type="button" class="lf-expand-btn" id="btnLoreAppear">查找出场</button></div><div class="lf-appear-list" id="lfAppearList"></div></div>' +
        '<div class="lf-foot"><span class="lore-status">更新于 ' + esc(item.updated || nowStr()) + '</span><button class="btn ghost danger" id="btnLoreDel">删除词条</button></div>';

      if ($("#btnEntryBack") && prevJumpItem) {
        $("#btnEntryBack").addEventListener("click", function () {
          var backId = entryJumpHistory.pop();
          if (backId) jumpToEntry(backId, "");
        });
      }
      if ($("#btnEntryMapJump") && mapLink) {
        $("#btnEntryMapJump").addEventListener("click", function () { jumpToMapLink(mapLink); });
      }
      if ($("#lfEntryLinkAdd")) {
        $("#lfEntryLinkAdd").addEventListener("change", function () {
          var targetId = this.value;
          if (!targetId) return;
          if (!Array.isArray(item.links)) item.links = [];
          if (item.links.indexOf(targetId) < 0) item.links.push(targetId);
          item.updated = nowStr();
          renderList(false);
          renderEditor();
          persistSoon();
        });
      }
      $$("[data-jump-entry]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          jumpToEntry(btn.dataset.jumpEntry, item.id);
        });
      });
      $$("[data-unlink-entry]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var rm = btn.dataset.unlinkEntry;
          item.links = (item.links || []).filter(function (id) { return id !== rm; });
          item.updated = nowStr();
          renderList(false);
          renderEditor();
          persistSoon();
        });
      });
      if ($("#btnEntryTpl")) {
        $("#btnEntryTpl").addEventListener("click", function () {
          applyEntryTemplate(item, function (val) {
            if ($("#lfContent")) $("#lfContent").value = val;
          });
        });
      }
      $$("[data-extra-key]", form).forEach(function (inp) {
        var evt = inp.tagName === "SELECT" ? "change" : "input";
        inp.addEventListener(evt, function () {
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          item.extra[inp.dataset.extraKey] = inp.value;
          item.updated = nowStr();
          if (typeof pinEntryTab === "function") pinEntryTab(item.id);
          renderList(false);
          persistSoon();
        });
      });

      /* 自定义字段管理绑定 */
      if ($("#btnManageCatFields")) {
        $("#btnManageCatFields").addEventListener("click", function () {
          fieldMgrOpen = !fieldMgrOpen;
          renderEditor();
        });
      }
      $$("[data-toggle-builtin]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var cfg = ensureEntryConfig();
          var arr = cfg.hiddenFields[curCat] || [];
          var k = btn.dataset.toggleBuiltin;
          var idx = arr.indexOf(k);
          if (idx >= 0) arr.splice(idx, 1); else arr.push(k);
          cfg.hiddenFields[curCat] = arr;
          persistSoon();
          renderEditor();
        });
      });
      $$("[data-cf-act][data-cf-i]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var cfg = ensureEntryConfig();
          var arr = cfg.customFields[curCat] || [];
          var i = Number(btn.dataset.cfI);
          var act = btn.dataset.cfAct;
          if (!arr[i]) return;
          if (act === "up" && i > 0) { var x1 = arr[i - 1]; arr[i - 1] = arr[i]; arr[i] = x1; }
          else if (act === "down" && i < arr.length - 1) { var x2 = arr[i + 1]; arr[i + 1] = arr[i]; arr[i] = x2; }
          else if (act === "del") { arr.splice(i, 1); }
          cfg.customFields[curCat] = arr;
          persistSoon();
          renderEditor();
        });
      });
      if ($("#btnCfAdd")) {
        $("#btnCfAdd").addEventListener("click", function () {
          var lbl = ($("#cfNewLabel") && $("#cfNewLabel").value || "").trim();
          if (!lbl) { if ($("#cfNewLabel")) $("#cfNewLabel").focus(); return; }
          var tp = ($("#cfNewType") && $("#cfNewType").value) || "text";
          var cfg = ensureEntryConfig();
          if (!Array.isArray(cfg.customFields[curCat])) cfg.customFields[curCat] = [];
          cfg.customFields[curCat].push({
            key: "cf_" + Date.now().toString(36),
            label: lbl,
            type: tp,
            rows: 2,
            placeholder: "填写" + lbl + "…"
          });
          persistSoon();
          renderEditor();
        });
      }

      /* 力量体系：境界阶梯绑定 */
      if ($("#btnTierAdd")) {
        $("#btnTierAdd").addEventListener("click", function () {
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          if (!Array.isArray(item.extra.tiers)) item.extra.tiers = [];
          item.extra.tiers.push({ name: "第" + (item.extra.tiers.length + 1) + "阶", life: "", look: "", power: "", cost: "" });
          item.updated = nowStr();
          renderList(false); renderEditor(); persistSoon();
        });
      }
      if ($("#btnTierImport")) {
        $("#btnTierImport").addEventListener("click", function () {
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          var raw = String(item.extra.powerTiers || "");
          var parts = raw.split(/\n|→|->|、|,|，/).map(function (s) { return s.trim(); }).filter(Boolean);
          if (!parts.length) return;
          item.extra.tiers = parts.map(function (nm) { return { name: nm, life: "", look: "", power: "", cost: "" }; });
          item.updated = nowStr();
          renderList(false); renderEditor(); persistSoon();
        });
      }
      if ($("#btnTierCompare")) {
        $("#btnTierCompare").addEventListener("click", function () {
          tierCompareOn = !tierCompareOn;
          renderEditor();
        });
      }
      if ($("#lfTierCmpA")) $("#lfTierCmpA").addEventListener("change", function () { tierCmpA = Number(this.value) || 0; renderEditor(); });
      if ($("#lfTierCmpB")) $("#lfTierCmpB").addEventListener("change", function () { tierCmpB = Number(this.value) || 0; renderEditor(); });
      $$("[data-tk][data-ti]", form).forEach(function (inp) {
        inp.addEventListener("input", function () {
          var ti = Number(inp.dataset.ti);
          var tk = inp.dataset.tk;
          if (!item.extra || !Array.isArray(item.extra.tiers) || !item.extra.tiers[ti]) return;
          item.extra.tiers[ti][tk] = inp.value;
          item.updated = nowStr();
          if (tk === "name") renderList(false);
          persistSoon();
        });
      });
      $$("[data-tact][data-ti]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var ti = Number(btn.dataset.ti);
          var act = btn.dataset.tact;
          var arr = item.extra && item.extra.tiers;
          if (!Array.isArray(arr) || !arr[ti]) return;
          if (act === "up" && ti > 0) { var t1 = arr[ti - 1]; arr[ti - 1] = arr[ti]; arr[ti] = t1; }
          else if (act === "down" && ti < arr.length - 1) { var t2 = arr[ti + 1]; arr[ti + 1] = arr[ti]; arr[ti] = t2; }
          else if (act === "del") { arr.splice(ti, 1); }
          item.updated = nowStr();
          renderList(false); renderEditor(); persistSoon();
        });
      });

      /* 势力组织：徽章与成员联动绑定 */
      $$("[data-emblem]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          item.extra.orgEmblem = btn.dataset.emblem || "";
          item.updated = nowStr();
          renderList(false); renderEditor(); persistSoon();
        });
      });
      if ($("#lfOrgAddMember")) {
        $("#lfOrgAddMember").addEventListener("change", function () {
          var cid = this.value;
          if (!cid) return;
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          if (!Array.isArray(item.extra.orgMembers)) item.extra.orgMembers = [];
          if (item.extra.orgMembers.indexOf(cid) < 0) item.extra.orgMembers.push(cid);
          item.updated = nowStr();
          renderEditor(); persistSoon();
        });
      }
      $$("[data-rm-member]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var cid = btn.dataset.rmMember;
          if (!item.extra || !Array.isArray(item.extra.orgMembers)) return;
          item.extra.orgMembers = item.extra.orgMembers.filter(function (x) { return x !== cid; });
          item.updated = nowStr();
          renderEditor(); persistSoon();
        });
      });
      $$("[data-jump-char]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var cid = btn.dataset.jumpChar;
          if (!cid) return;
          if (typeof window.__wsLoreSwitchSub === "function") window.__wsLoreSwitchSub("chars");
          selectedId = cid;
          renderList(false); renderEditor();
        });
      });

      /* 历史年表：故事时间线双向打通 */
      if ($("#lfEraLinkTl")) {
        $("#lfEraLinkTl").addEventListener("change", function () {
          if (!this.value) return;
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          item.extra.timelineId = this.value;
          item.updated = nowStr();
          renderEditor(); persistSoon();
        });
      }
      if ($("#btnEraPushTl")) {
        $("#btnEraPushTl").addEventListener("click", function () {
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          var node = {
            id: uid("o"),
            volume: item.extra.eraTime || "历史年表",
            title: item.title || "历史事件",
            status: "idea",
            tone: "setup",
            foreshadow: "",
            resolved: false,
            notes: [item.extra.eraActors ? ("涉事方：" + item.extra.eraActors) : "", item.extra.eraImpact || "", item.content || ""].filter(Boolean).join("\n\n"),
            updated: nowStr()
          };
          if (typeof timeline !== "undefined" && timeline && typeof timeline.place === "function") {
            timeline.place(node);
          }
          data.outlines.push(node);
          item.extra.timelineId = node.id;
          item.updated = nowStr();
          renderEditor(); persistSoon();
          flashStatus("已推送至故事时间线", "ok");
        });
      }
      if ($("#btnEraUnlinkTl")) {
        $("#btnEraUnlinkTl").addEventListener("click", function () {
          if (item.extra) delete item.extra.timelineId;
          item.updated = nowStr();
          renderEditor(); persistSoon();
        });
      }
      if ($("#btnEraJumpTl")) {
        $("#btnEraJumpTl").addEventListener("click", function () {
          var tlId = item.extra && item.extra.timelineId;
          if (!tlId) return;
          if (typeof window.__wsLoreSwitchSub === "function") window.__wsLoreSwitchSub("timeline");
          selectedId = tlId;
          if (typeof timeline !== "undefined" && timeline && typeof timeline.locate === "function") {
            requestAnimationFrame(function () { timeline.locate(tlId, true); });
          }
          renderList(false); renderEditor();
        });
      }
      $("#lfTitle").addEventListener("input", function () { item.title = this.value; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); renderList(false); persistSoon(); });
      $("#lfCat").addEventListener("change", function () {
        item.category = this.value;
        item.updated = nowStr();
        if (typeof pinEntryTab === "function") pinEntryTab(item.id);
        renderList(false);
        renderEditor();
        persistSoon();
      });
      $("#lfSource").addEventListener("change", function () { item.sourceType = this.value; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); renderList(false); persistSoon(); });
      $("#lfTags").addEventListener("input", function () { item.tags = parseTags(this.value); item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); renderList(false); persistSoon(); });
      $("#lfPinned").addEventListener("change", function () { item.pinned = this.checked; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); renderList(false); persistSoon(); });
      if ($("#lfHighlightInText")) $("#lfHighlightInText").addEventListener("change", function () { item.highlightInText = this.checked; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); persistSoon(); });
      if ($("#lfRetireChapter")) $("#lfRetireChapter").addEventListener("input", function () { item.retireChapter = this.value; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); persistSoon(); });
      $("#lfContent").addEventListener("input", function () { item.content = this.value; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); renderList(false); persistSoon(); });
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
        if (listEl) listEl.innerHTML = '<div class="ws-skel"><i class="ws-skel-line" style="width:76%"></i><i class="ws-skel-line" style="width:92%"></i><i class="ws-skel-line" style="width:64%"></i></div>';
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
        deleteLoreItem(item, activeTab);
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
      var catsAll = allEntryCats();
      var reqCat = placement && placement.category && catsAll.indexOf(placement.category) >= 0 ? placement.category : "";
      var cat = reqCat || (catsAll.indexOf(activeFilter) >= 0 ? activeFilter : catsAll[0]);
      item = {
        id: uid("e"),
        title: "新" + cat + " " + (data.entries.length + 1),
        category: cat, sourceType: activeFilter === "__fanon" ? "fanon" : "canon",
        pinned: activeFilter === "__pinned", tags: [], content: "", updated: nowStr()
      };
      data.entries.unshift(item);
    } else {
      var initFore = activeFilter === "unresolved" ? "待补充伏笔" : (activeFilter === "resolved" ? "已回收伏笔" : "");
      var initResolved = activeFilter === "resolved";
      var initTone = activeFilter.indexOf("tone:") === 0 ? activeFilter.slice(5) : "setup";
      item = {
        id: uid("o"),
        volume: "第一卷",
        title: "大纲节点 " + (data.outlines.length + 1),
        status: "idea", tone: initTone, foreshadow: initFore, resolved: initResolved, notes: "", updated: nowStr()
      };
      if (!timelineOpen && activeFilter === "__draft") {
        activeFilter = "all";
      }
      if (timelineOpen) {
        activeFilter = "all";
        searchQuery = "";
        $("#loreSearch").value = "";
        timeline.place(item, placement);
      }
      data.outlines.push(item);
    }
    selectedId = item.id;
    if (activeTab === "entries" && typeof openEntryTab === "function") openEntryTab(item.id, true);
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
