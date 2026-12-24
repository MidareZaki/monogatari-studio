
  function trySwap(d) {
    var now = Date.now();
    if (now < d.swapLockUntil) return;
    var listEl = $("#loreList");
    var listRect = listEl.getBoundingClientRect();
    var cards = $$(".lore-card", listEl);
    var over = null;
    for (var i = 0; i < cards.length; i++) {
      if (cards[i] === d.el) continue;
      /* 只用不含 transform 的布局坐标判定，FLIP 动画中不会反跳 */
      var bl = listRect.left + cards[i].offsetLeft - listEl.scrollLeft;
      var bt = listRect.top + cards[i].offsetTop - listEl.scrollTop;
      var bw = cards[i].offsetWidth;
      var bh = cards[i].offsetHeight;
      var padX = bw * 0.18;
      var padY = bh * 0.18;
      if (d.px >= bl + padX && d.px <= bl + bw - padX && d.py >= bt + padY && d.py <= bt + bh - padY) {
        over = cards[i];
        break;
      }
    }
    if (!over) return;

    var arr = currentList();
    var fromIdx = arr.findIndex(function (x) { return x.id === d.lid; });
    var toIdx = arr.findIndex(function (x) { return x.id === over.dataset.lid; });
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;

    /* FIRST：用真实视觉位置，兼容上一次 FLIP 动画尚未结束 */
    var before = cards.map(function (c) {
      var r = c.getBoundingClientRect();
      return { el: c, x: r.left, y: r.top };
    });
    var moved = arr.splice(fromIdx, 1)[0];
    arr.splice(toIdx, 0, moved);
    if (fromIdx < toIdx) listEl.insertBefore(d.el, over.nextSibling);
    else listEl.insertBefore(d.el, over);

    /* INVERT：先清掉旧过渡再测量，避免把进行中的位移重复计入 */
    before.forEach(function (it) {
      it.el.style.transition = "none";
      it.el.style.transform = "";
    });
    void listEl.offsetHeight;
    var play = [];
    before.forEach(function (it) {
      var nr = it.el.getBoundingClientRect();
      var ddx = it.x - nr.left;
      var ddy = it.y - nr.top;
      if (Math.abs(ddx) < 0.5 && Math.abs(ddy) < 0.5) return;
      it.el.style.transform = "translate3d(" + ddx.toFixed(1) + "px," + ddy.toFixed(1) + "px,0)";
      play.push(it.el);
    });
    void listEl.offsetHeight;
    /* PLAY */
    play.forEach(function (el) {
      el.style.transition = "transform 320ms cubic-bezier(.22, 1, .36, 1)";
      el.style.transform = "";
    });
    d.swapLockUntil = now + 120;
  }

  if ($("#loreList")) {
    $("#loreList").addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || e.target.closest("[data-lop]")) return;
      if (activeFilter !== "all" || searchQuery.trim()) return;
      if (dragState) return;
      var card = e.target.closest(".lore-card");
      if (!card) return;
      cardDrag = {
        el: card,
        lid: card.dataset.lid,
        sx: e.clientX,
        sy: e.clientY,
        px: e.clientX,
        py: e.clientY,
        startRect: null,
        ghost: null,
        swapLockUntil: 0,
        active: false
      };
    });

    document.addEventListener("pointermove", function (e) {
      if (!cardDrag) return;
      cardDrag.px = e.clientX;
      cardDrag.py = e.clientY;
      if (cardDrag.active) return;
      if (Math.abs(e.clientX - cardDrag.sx) < 5 && Math.abs(e.clientY - cardDrag.sy) < 5) return;

      /* 激活：以「按下点」为锚点创建克隆体，起始位移为 0，
         随后由 lerp 平滑追上指针，不会在第一帧突跳 */
      cardDrag.active = true;
      var el = cardDrag.el;
      /* 克隆体必须与原卡片「眼下看到的位置」严格重合（含悬停上浮），否则起手会跳 */
      var sr = el.getBoundingClientRect();
      cardDrag.startRect = sr;
      var ghost = el.cloneNode(true);
      ghost.className = el.className.replace(/\bon\b/, "") + " lore-drag-ghost";
      ghost.style.left = sr.left + "px";
      ghost.style.top = sr.top + "px";
      ghost.style.width = sr.width + "px";
      ghost.style.height = sr.height + "px";
      ghost.style.translate = "0px 0px";
      document.body.appendChild(ghost);
      cardDrag.ghost = ghost;
      el.classList.add("drag-placeholder");
      document.body.classList.add("lore-dragging");
      /* 下一帧再放大：scale 走 CSS transition，形成「被拎起」的弹性手感 */
      requestAnimationFrame(function () { ghost.classList.add("lifted"); });

      dragState = { drag: cardDrag, cx: 0, cy: 0, dropping: false };
      if (!dragLoopId) dragLoopId = requestAnimationFrame(dragLoop);
    });

    function endDrag() {
      if (!cardDrag) return;
      var drag = cardDrag;
      cardDrag = null;
      if (!drag.active) return;

      suppressCardClick = true;
      setTimeout(function () { suppressCardClick = false; }, 60);

      if (dragState && dragState.drag === drag) {
        dragState.dropping = true;
        if (drag.ghost) drag.ghost.classList.remove("lifted");   /* scale 平滑回到 1 */
        if (!dragLoopId) dragLoopId = requestAnimationFrame(dragLoop);
      } else {
        drag.el.classList.remove("drag-placeholder");
      }
      if (activeTab === "outlines") renderTimelineStrip(filteredItems());
      persistSoon();
    }
    document.addEventListener("pointerup", endDrag);
    document.addEventListener("pointercancel", endDrag);

    $("#loreList").addEventListener("click", function (e) {
      if (suppressCardClick) return;
      var op = e.target.closest("[data-lop]");
      if (op) {
        e.stopPropagation();
        var lid = op.dataset.lid;
        var lop = op.dataset.lop;
        if (lop === "pin") {
          var ent = data.entries.find(function (x) { return x.id === lid; });
          if (ent) { ent.pinned = !ent.pinned; renderList(false); persistSoon(); }
          return;
        }
        if (lop === "copy") {
          var ent2 = data.entries.find(function (x) { return x.id === lid; });
          if (ent2) {
            var txt = "【" + (ent2.title || "") + "】" + (ent2.content ? ("\n" + ent2.content) : "");
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(txt).catch(wsCatch("lore.copy"));
            }
            flashStatus("已复制「" + (ent2.title || "词条") + "」到剪贴板", "ok");
          }
          return;
        }
        var list = data.outlines;
        var idx = list.findIndex(function (x) { return x.id === lid; });
        if (idx < 0) return;
        if (lop === "toggle") {
          list[idx].resolved = !list[idx].resolved;
          list[idx].updated = nowStr();
        } else if (lop === "up" && idx > 0) {
          var tmp1 = list[idx - 1]; list[idx - 1] = list[idx]; list[idx] = tmp1;
        } else if (lop === "down" && idx < list.length - 1) {
          var tmp2 = list[idx + 1]; list[idx + 1] = list[idx]; list[idx] = tmp2;
        }
        renderList(false);
        if (selectedId === lid) renderEditor();
        persistSoon();
        return;
      }
      var card = e.target.closest(".lore-card");
      if (!card) return;
      selectedId = card.dataset.lid || "";
      $$(".lore-card", $("#loreList")).forEach(function (x) { x.classList.toggle("on", x === card); });
      renderEditor();
    });
  }


  /* ================================================================
     多作品（一本设定集 = 一个作品）：v2 文档 { v, active, works: [...] }
     全局 data 始终指向当前作品对象（works 里的同一引用），其余逻辑不变。
     ================================================================ */
  function normalizeLoreDoc(raw) {
    if (!raw || typeof raw !== "object") return null;
    var doc = null;
    if (Array.isArray(raw.works)) {
      var list = [];
      raw.works.forEach(function (w) {
        if (!w || typeof w !== "object") return;
        w = ensureArrays(w);
        if (!w.id) w.id = uid("w");
        w.name = String(w.name || "未命名作品").slice(0, 60) || "未命名作品";
        list.push(w);
      });
      if (!list.length) return null;
      var active = String(raw.active || "");
      var found = list.some(function (w) { return w.id === active; });
      doc = { v: 2, active: found ? active : list[0].id, updated: raw.updated || "", works: list };
    } else if (Array.isArray(raw.characters)) {
      /* v1 旧本地缓存 / 旧文件：自动迁移成第一本作品 */
      var legacy = ensureArrays(raw);
      legacy.id = legacy.id || "w_default";
      legacy.name = legacy.name || "我的第一部作品";
      doc = { v: 2, active: legacy.id, updated: raw.updated || "", works: [legacy] };
    }
    return doc;
  }

  function adoptLoreDoc(raw) {
    var doc = normalizeLoreDoc(raw);
    if (!doc) return false;
    works = doc.works;
    activeWorkId = doc.active;
    data = works[0];
    works.forEach(function (w) { if (w.id === activeWorkId) data = w; });
    return true;
  }

  function renderWorkButton() {
    var el = $("#loreWorkName");
    if (el) el.textContent = (data && data.name) || "未命名作品";
    var btn = $("#loreWorkSwitch");
    if (btn) btn.title = "当前设定作品：" + ((data && data.name) || "未命名作品") + "（点击切换 / 管理）";
  }

  function afterWorkChange(animate) {
    selectedId = "";
    activeFilter = "all";
    renderWorkButton();
    renderList(animate !== false);
    renderEditor();
  }

  function switchWork(id) {
    if (!id || id === activeWorkId) return;
    var w = null;
    works.forEach(function (x) { if (x.id === id) w = x; });
    if (!w) return;
    activeWorkId = w.id;
    data = w;
    saveLocal();
    afterWorkChange(true);
    setStatus("已切换到「" + (w.name || "未命名作品") + "」");
    persistSoon();
    flashStatus("已切换到作品「" + (w.name || "未命名作品") + "」", "ok");
  }

  function newWorkAction() {
    askText("新建设定作品", "", true).then(function (v) {
      if (v === null) return;
      var name = String(v || "").trim().slice(0, 60) || ("新作品 " + (works.length + 1));
      var w = { id: uid("w"), name: name, updated: nowStr(), characters: [], entries: [], outlines: [], relations: [], ideas: [] };
      works.push(w);
      activeWorkId = w.id;
      data = w;
      saveLocal();
      afterWorkChange(true);
      persistSoon();
      flashStatus("已新建作品「" + name + "」", "ok");
    });
  }

  function renameWorkAction() {
    askText("重命名当前作品", (data && data.name) || "", false).then(function (v) {
      if (v === null) return;
      var name = String(v).trim().slice(0, 60);
      if (!name) return;
      data.name = name;
      data.updated = nowStr();
      renderWorkButton();
      saveLocal();
      persistSoon();
      flashStatus("已重命名为「" + name + "」", "ok");
    });
  }

  function cloneWork(src) {
    var copy = JSON.parse(JSON.stringify(src));
    copy.id = uid("w");
    copy.name = String((src && src.name) || "未命名作品") + " · 副本";
    copy.updated = nowStr();
    var idMap = {};
    ["characters", "entries", "outlines"].forEach(function (k) {
      (copy[k] || []).forEach(function (it) {
        if (!it || typeof it !== "object") return;
        var old = it.id || "";
        it.id = uid(k.charAt(0));
        if (old) idMap[old] = it.id;
      });
    });
    (copy.relations || []).forEach(function (r) {
      if (!r || typeof r !== "object") return;
      if (idMap[r.from]) r.from = idMap[r.from];
      if (idMap[r.to]) r.to = idMap[r.to];
    });
    if (copy.chronicle) copy.chronicle.points.forEach(function (p) { p.id = uid("mark"); });
    return ensureArrays(copy);
  }

  function duplicateWorkAction() {
    var copy = cloneWork(data);
    works.push(copy);
    activeWorkId = copy.id;
    data = copy;
    saveLocal();
    afterWorkChange(true);
    persistSoon();
    flashStatus("已复制为「" + copy.name + "」", "ok");
  }

  function deleteWorkAction() {
    if (works.length <= 1) {
      flashStatus("至少得留一本设定作品哦", "warn");
      return;
    }
    var cur = data;
    askConfirm("删除作品「" + (cur.name || "未命名作品") + "」？",
      "这本作品的全部角色卡、世界观设定、大纲和关系都会删掉，以后找不回了",
      { danger: true, okLabel: "删除作品" }).then(function (ok) {
      if (!ok) return;
      var idx = works.indexOf(cur);
      if (idx < 0) return;
      works.splice(idx, 1);
      var next = works[Math.min(idx, works.length - 1)];
      activeWorkId = next.id;
      data = next;
      saveLocal();
      afterWorkChange(true);
      persistSoon();
      flashStatus("已删除作品", "ok");
    });
  }

  function openWorkMenu(anchor) {
    if (typeof openMenu !== "function") return;
    var items = works.map(function (w) {
      var cur = w.id === activeWorkId;
      return {
        label: (cur ? "✓ " : "") + (w.name || "未命名作品"),
        hint: (w.characters || []).length + " 角色 · " + (w.entries || []).length + " 词条",
        act: function () { switchWork(w.id); }
      };
    });
    items.push({ sep: true });
    items.push({ label: "＋ 新建作品…", act: newWorkAction });
    items.push({ label: "重命名当前作品…", act: renameWorkAction });
    items.push({ label: "复制当前作品", act: duplicateWorkAction });
    items.push({ sep: true });
    items.push({ label: "删除当前作品…", danger: true, act: deleteWorkAction });
    openMenu(items, { anchor: anchor });
  }


  /* ================================================================
     设定回收站 + 里程碑快照
     ================================================================ */
  function trashKindLabel(kind) {
    if (kind === "story-mark") return "独立时间点";
    return kind === "character" ? "角色" : kind === "entry" ? "词条" : kind === "outline" ? "大纲" : kind === "relation" ? "关系" : "条目";
  }
  function trashItemTitle(rec) {
    var it = (rec && rec.item) || {};
    if (rec && rec.kind === "story-mark") return it.title || dateText(it, 0);
    if (rec && rec.kind === "relation") {
      var from = null, to = null;
      (data.characters || []).forEach(function (c) { if (c.id === it.from) from = c; if (c.id === it.to) to = c; });
      return (from && from.name ? from.name : "角色") + " → " + (to && to.name ? to.name : "角色") + (it.label ? " · " + it.label : "");
    }
    return it.name || it.title || it.label || "未命名";
  }
  function pushTrashRecord(kind, item, relations) {
    if (!Array.isArray(data.trash)) data.trash = [];
    var rec = { id: uid("t"), kind: kind, deletedAt: nowStr(), item: JSON.parse(JSON.stringify(item || {})) };
    if (relations && relations.length) rec.relations = JSON.parse(JSON.stringify(relations));
    data.trash.unshift(rec);
    if (data.trash.length > 300) data.trash.length = 300;
    data.updated = nowStr();
    return rec;
  }
  function restoreTrashRecord(rec) {
    if (rec.kind === "story-mark") {
      var marks = chron().points;
      if (!validDate(rec.item.at, chron().calendar)) {
        flashStatus("当前历法没有这个日期，请先恢复原月长再试", "warn");
        return false;
      }
      if (!marks.some(function (o) { return o.id === rec.item.id; })) marks.push(rec.item);
      data.trash = (data.trash || []).filter(function (x) { return x.id !== rec.id; });
      data.updated = nowStr();
      return;
    }
    var key = rec.kind === "character" ? "characters" : rec.kind === "entry" ? "entries" : rec.kind === "outline" ? "outlines" : "relations";
    if (!Array.isArray(data[key])) data[key] = [];
    var it = rec.item || {};
    if (!it.id || !data[key].some(function (x) { return x.id === it.id; })) data[key].push(it);
    (rec.relations || []).forEach(function (r) {
      if (!Array.isArray(data.relations)) data.relations = [];
      if (!data.relations.some(function (x) { return x.id === r.id; })) data.relations.push(r);
    });
    data.trash = (data.trash || []).filter(function (x) { return x.id !== rec.id; });
    data.updated = nowStr();
  }
  function renderLoreTrash() {
    var box = $("#loreTrashList");
    if (!box) return;
    var list = data.trash || [];
    if (!list.length) { box.innerHTML = '<div class="lore-bin-empty">回收站是空的</div>'; return; }
    box.innerHTML = list.map(function (rec) {
      return '<div class="lore-bin-item" data-tid="' + esc(rec.id || "") + '">' +
        '<div class="lore-bin-main"><b>' + esc(trashItemTitle(rec)) + '</b>' +
        '<span>' + esc(trashKindLabel(rec.kind)) + (rec.deletedAt ? " · " + esc(rec.deletedAt) : "") + '</span></div>' +
        '<div class="lore-bin-acts">' +
        '<button type="button" class="btn ghost" data-bin-act="restore">恢复</button>' +
        '<button type="button" class="btn ghost danger" data-bin-act="purge">彻底删除</button>' +
        '</div></div>';
    }).join("");
  }
  function openLoreTrashModal() {
    renderLoreTrash();
    var m = $("#loreTrashModal");
    if (m) m.hidden = false;
  }
  function snapshotCounts(sn) {
    var d = (sn && sn.data) || {};
    return "角色 " + ((d.characters || []).length) + " · 词条 " + ((d.entries || []).length) + " · 大纲 " + ((d.outlines || []).length) + (d.chronicle ? " · 时间点 " + d.chronicle.points.length : "");
  }
  function renderLoreSnaps() {
    var box = $("#loreSnapList");
    if (!box) return;
    var list = data.snapshots || [];
    if (!list.length) { box.innerHTML = '<div class="lore-bin-empty">还没有快照</div>'; return; }
    box.innerHTML = list.map(function (sn) {
      return '<div class="lore-bin-item" data-sid="' + esc(sn.id || "") + '">' +
        '<div class="lore-bin-main"><b>' + esc(sn.name || "未命名快照") + '</b>' +
        '<span>' + esc(sn.time || "") + " · " + esc(snapshotCounts(sn)) + '</span></div>' +
        '<div class="lore-bin-acts">' +
        '<button type="button" class="btn ghost" data-snap-act="restore">恢复</button>' +
        '<button type="button" class="btn ghost danger" data-snap-act="del">删除</button>' +
        '</div></div>';
    }).join("");
  }
  function createLoreSnapshot() {
    var inp = $("#loreSnapName");
    var raw = inp ? String(inp.value || "").trim() : "";
    if (!Array.isArray(data.snapshots)) data.snapshots = [];
    var name = raw.slice(0, 40) || ("里程碑 " + (data.snapshots.length + 1));
    var sn = {
      id: uid("sn"), name: name, time: nowStr(),
      data: JSON.parse(JSON.stringify({
        characters: data.characters || [], entries: data.entries || [],
        outlines: data.outlines || [], relations: data.relations || [], chronicle: chron()
      }))
    };
    data.snapshots.unshift(sn);
    if (data.snapshots.length > 30) data.snapshots.length = 30;
    if (inp) inp.value = "";
    data.updated = nowStr();
    persistSoon();
    renderLoreSnaps();
    flashStatus("已保存快照「" + name + "」", "ok");
  }
  function restoreLoreSnapshot(sn) {
    askConfirm("恢复快照「" + (sn.name || "") + "」？", sn.data && sn.data.chronicle ? "将恢复角色、词条、大纲、关系、独立时间点和纪年设置。" : "此旧快照仅恢复角色、词条、大纲和关系，保留独立时间点与纪年设置。", { danger: true, okLabel: "恢复" }).then(function (ok) {
      if (!ok) return;
      var d = sn.data || {};
      data.characters = JSON.parse(JSON.stringify(d.characters || []));
      data.entries = JSON.parse(JSON.stringify(d.entries || []));
      data.outlines = JSON.parse(JSON.stringify(d.outlines || []));
      data.relations = JSON.parse(JSON.stringify(d.relations || []));
      if (d.chronicle) data.chronicle = JSON.parse(JSON.stringify(d.chronicle));
      selectedId = "";
      activeFilter = "all";
      data.updated = nowStr();
      renderList(true);
      renderEditor();
      persistSoon();
      renderLoreSnaps();
      flashStatus("已恢复到快照「" + (sn.name || "") + "」", "ok");
    });
  }
  function deleteLoreSnapshot(sn) {
    data.snapshots = (data.snapshots || []).filter(function (x) { return x.id !== sn.id; });
    data.updated = nowStr();
    persistSoon();
    renderLoreSnaps();
  }

  var loreLoadSeq = 0;
  function loadLore() {
    try {
      var raw = localStorage.getItem(LORE_LS_KEY) || localStorage.getItem(LORE_LS_OLD);
      if (raw) {
        if (adoptLoreDoc(JSON.parse(raw))) renderWorkButton();
      }
    } catch (e) { wsLog("lore.ls", e); }

    if (window.WSAPI && window.WSAPI.available && window.WSAPI.lore) {
      var loadSeq = ++loreLoadSeq;
      window.WSAPI.lore().then(function (r) {
        if (loadSeq !== loreLoadSeq) return;          /* 过期响应：又触发过一次加载 */
        if (r && r.ok && r.lore) {
          if (adoptLoreDoc(r.lore)) {
            saveLocal();
            selectedId = "";
            renderWorkButton();
            renderList(false);
            renderEditor();
            setStatus(data.updated ? ("已同步 · " + data.updated.slice(5, 16)) : "本地就绪");
          }
        }
      }).catch(wsCatch("lore"));
    } else {
      renderWorkButton();
      renderList(false);
      renderEditor();
    }
  }

  function linkedOutlines(dir, file) {
    var out = [];
    (works || []).forEach(function (w) {
      (w.outlines || []).forEach(function (o) {
        if (o.projectDir === dir && o.chapterFile === file) {
          var copy = {};
          for (var k in o) copy[k] = o[k];
          copy.workId = w.id; copy.workName = w.name || "";
          out.push(copy);
        }
      });
    });
    return out;
  }
  function openWork(workId, tab, itemId) {
    if (workId && workId !== activeWorkId) switchWork(workId);
    if (tab) {
      timelineOpen = tab === "timeline";
      activeTab = timelineOpen ? "outlines" : tab;
      activeFilter = "all";
      $$(".lore-tab", $("#loreTabs")).forEach(function (x) { x.classList.toggle("on", x.dataset.ltab === tab); });
    }
    selectedId = itemId || "";
    renderList(true);
    renderEditor();
  }
  function matchCharacterAt(text, offset) {
    var hit = null;
    (data.characters || []).forEach(function (c) {
      var nm = String(c.name || "").trim();
      if (nm.length < 2) return;
      var idx = text.indexOf(nm);
      while (idx >= 0) {
        if (offset >= idx && offset <= idx + nm.length && (!hit || nm.length > hit.name.length)) {
          hit = { id: c.id, workId: activeWorkId, name: nm, role: c.role || "", faction: c.faction || "", traits: c.traits || "", notes: String(c.notes || "").slice(0, 80) };
        }
        idx = text.indexOf(nm, idx + 1);
      }
    });
    return hit;
  }
  window.WSLore = {
    load: loadLore,
    refresh: function () { renderList(true); renderEditor(); },
    closeRelDialog: closeRelDialog,
    linkedOutlines: linkedOutlines,
    openWork: openWork,
    matchCharacterAt: matchCharacterAt,
    /* 灵感卡片：挂在当前设定作品的 ideas 数组里（随作品切换 / 备份 / 同步包走） */
    ideas: {
      list: function () {
        return (data.ideas || []).map(function (it) {
          return { id: it.id, text: it.text || "", pinned: !!it.pinned, created: it.created || "" };
        });
      },
      add: function (text) {
        var t = String(text || "").trim();
        if (!t) return null;
        var it = {
          id: "id_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          text: t.slice(0, 2000), pinned: false, created: nowStr()
        };
        if (!Array.isArray(data.ideas)) data.ideas = [];
        data.ideas.unshift(it);
        data.updated = nowStr();
        persistSoon();
        return it;
      },
      togglePin: function (id) {
        (data.ideas || []).forEach(function (it) { if (it.id === id) it.pinned = !it.pinned; });
        data.updated = nowStr();
        persistSoon();
      },
      remove: function (id) {
        data.ideas = (data.ideas || []).filter(function (it) { return it.id !== id; });
        data.updated = nowStr();
        persistSoon();
      },
      workName: function () { return (data && data.name) || ""; }
    }
  };
  window.addEventListener("resize", function () {
    if (activeTab === "characters" && charView === "graph") renderGraph();
  });

  if ($("#loreWorkSwitch")) {
    $("#loreWorkSwitch").addEventListener("click", function (e) {
      e.stopPropagation();
      openWorkMenu(this);
    });
  }
  renderWorkButton();

  (function bindLoreBinAndSnaps() {
    var trashBtn = $("#btnLoreTrash");
    if (trashBtn) trashBtn.addEventListener("click", openLoreTrashModal);
    var trashClose = $("#loreTrashClose");
    if (trashClose) trashClose.addEventListener("click", function () { var m = $("#loreTrashModal"); if (m) m.hidden = true; });
    var trashModal = $("#loreTrashModal");
    if (trashModal) trashModal.addEventListener("click", function (e) { if (e.target === trashModal) trashModal.hidden = true; });
    var trashClear = $("#loreTrashClear");
    if (trashClear) trashClear.addEventListener("click", function () {
      if (!(data.trash || []).length) return;
      askConfirm("清空回收站？", "回收站里的内容都会被彻底删掉，以后找不回了", { danger: true, okLabel: "清空" }).then(function (ok) {
        if (!ok) return;
        data.trash = [];
        persistSoon();
        renderLoreTrash();
        flashStatus("已清空回收站", "ok");
      });
    });
    var trashList = $("#loreTrashList");
    if (trashList) trashList.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-bin-act]") : null;
      if (!btn) return;
      var row = btn.closest ? btn.closest(".lore-bin-item") : null;
      if (!row) return;
      var rec = null;
      (data.trash || []).forEach(function (x) { if (x.id === row.dataset.tid) rec = x; });
      if (!rec) return;
      if (btn.dataset.binAct === "purge") {
        data.trash = (data.trash || []).filter(function (x) { return x.id !== rec.id; });
        persistSoon();
        renderLoreTrash();
        return;
      }
      if (restoreTrashRecord(rec) === false) return;
      renderLoreTrash();
      renderList(false);
      renderEditor();
      persistSoon();
      flashStatus("已恢复" + trashKindLabel(rec.kind), "ok");
    });
    var snapBtn = $("#btnLoreSnap");
    if (snapBtn) snapBtn.addEventListener("click", function () {
      renderLoreSnaps();
      var m = $("#loreSnapModal");
      if (m) m.hidden = false;
    });
    var snapClose = $("#loreSnapClose");
    if (snapClose) snapClose.addEventListener("click", function () { var m = $("#loreSnapModal"); if (m) m.hidden = true; });
    var snapModal = $("#loreSnapModal");
    if (snapModal) snapModal.addEventListener("click", function (e) { if (e.target === snapModal) snapModal.hidden = true; });
    var snapSave = $("#loreSnapSave");
    if (snapSave) snapSave.addEventListener("click", createLoreSnapshot);
    var snapName = $("#loreSnapName");
    if (snapName) snapName.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); createLoreSnapshot(); } });
    var snapList = $("#loreSnapList");
    if (snapList) snapList.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-snap-act]") : null;
      if (!btn) return;
      var row = btn.closest ? btn.closest(".lore-bin-item") : null;
      if (!row) return;
      var sn = null;
      (data.snapshots || []).forEach(function (x) { if (x.id === row.dataset.sid) sn = x; });
      if (!sn) return;
      if (btn.dataset.snapAct === "del") {
        askConfirm("删除快照「" + (sn.name || "") + "」？", "删掉就找不回来了", { danger: true, okLabel: "删除" }).then(function (ok) {
          if (!ok) return;
          deleteLoreSnapshot(sn);
          flashStatus("已删除快照", "ok");
        });
        return;
      }
      restoreLoreSnapshot(sn);
    });
  })();

