  $("#mpClose").addEventListener("click", closePanel);

  /* 点面板外的空白区域也收起（面板内与音乐胶囊本身不算）。
     注意：按下时先在面板内记一笔 —— 播完自动切歌会重建 #mpList，
     click 阶段的 e.target 可能已经脱离文档树，用它判断会把「点歌」误判成「点外面」，
     表现为听歌时面板莫名自己关掉。 */
  var downInPanel = false;
  document.addEventListener("mousedown", function (e) {
    downInPanel = !!(e.target && e.target.closest &&
      (e.target.closest("#musicPanel") || e.target.closest("#musicBlock") || e.target.closest("#textPrompt, #confirmPrompt, #menu")));
  }, true);
  document.addEventListener("click", function (e) {
    if (!panel || panel.hidden) return;
    if (downInPanel) return;
    var t = e.target;
    if (t && t.closest && (t.closest("#musicPanel") || t.closest("#musicBlock") || t.closest("#textPrompt, #confirmPrompt, #menu"))) return;
    closePanel();
  });

  panel.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]");
    if (btn) {
      var act = btn.dataset.act;
      if (act === "play") setPlaying(!playing);
      else if (act === "next") {
        /* 随机模式下「下一首」也要走洗牌袋，否则看起来永远按顺序 */
        if (modeIdx === 2 && tracks.length > 1) playIdx(nextShuffleIndex());
        else if (modeIdx === 1) playIdx(trackIdx);
        else playIdx(trackIdx + 1);
      } else if (act === "prev") {
        if (modeIdx === 2 && tracks.length > 1) playIdx(rnd(tracks.length));
        else playIdx(trackIdx - 1);
      } else if (act === "mode") cycleMode();
      return;
    }
    var favBtn = e.target.closest("[data-fav-i]");
    if (favBtn) {
      e.stopPropagation();
      toggleFav(Number(favBtn.dataset.favI));
      return;
    }
    var item = e.target.closest(".mp-item");
    if (item) playIdx(Number(item.dataset.i));
  });

  function renderPlaylists() {
    var box = $("#mpPlaylists");
    if (!box) return;
    var favCount = Object.keys(favorites).filter(function (k) { return favorites[k]; }).length;
    var html = '<button class="mp-pl-tab' + (activePlaylist === "all" ? " on" : "") + '" data-pl="all">全部</button>' +
      '<button class="mp-pl-tab' + (activePlaylist === "fav" ? " on" : "") + '" data-pl="fav">★ 收藏' + (favCount ? " " + favCount : "") + "</button>";
    Object.keys(playlists).forEach(function (name) {
      html += '<button class="mp-pl-tab' + (activePlaylist === name ? " on" : "") + '" data-pl="' + esc(name) + '">' +
        esc(name) + "</button>";
    });
    html += '<button class="mp-pl-tab" id="mpAddPlaylist" title="新建歌单">＋</button>';
    box.innerHTML = html;
  }

  function toggleFav(idx) {
    var t = tracks[idx];
    if (!t) return;
    var k = trackKey(t);
    if (!k) return;
    if (favorites[k]) delete favorites[k];
    else favorites[k] = true;
    saveMusicState();
    renderMusic();
  }

  if ($("#mpList")) {
    $("#mpList").addEventListener("contextmenu", function (e) {
      var item = e.target.closest(".mp-item");
      if (!item || typeof openMenu !== "function") return;
      e.preventDefault();
      e.stopPropagation();
      var idx = Number(item.dataset.i);
      var t = tracks[idx];
      if (!t) return;
      var k = trackKey(t);
      var menuItems = [
        {
          id: "fav",
          label: favorites[k] ? "取消收藏" : "★ 加入收藏",
          act: function () { toggleFav(idx); }
        }
      ];
      var plNames = Object.keys(playlists);
      if (plNames.length) menuItems.push({ sep: true });
      plNames.forEach(function (pl) {
        var list = playlists[pl] || [];
        var has = list.indexOf(k) >= 0;
        menuItems.push({
          id: "pl-" + pl,
          label: has ? ("从「" + pl + "」移出") : ("加入「" + pl + "」"),
          act: function () {
            if (has) playlists[pl] = list.filter(function (x) { return x !== k; });
            else { list.push(k); playlists[pl] = list; }
            saveMusicState();
            renderMusic();
          }
        });
      });
      openMenu(menuItems, { x: e.clientX, y: e.clientY });
    });
  }

  if ($("#mpPlaylists")) {
    $("#mpPlaylists").addEventListener("click", function (e) {
      e.stopPropagation();
      var addBtn = e.target.closest("#mpAddPlaylist");
      if (addBtn) {
        if (typeof askText !== "function") return;
        askText("新建歌单", "给歌单起个名字", "").then(function (name) {
          if (!name) return;
          name = name.trim();
          if (!name || name === "all" || name === "fav") return;
          if (!playlists[name]) playlists[name] = [];
          activePlaylist = name;
          saveMusicState();
          renderMusic();
        });
        return;
      }
      var tab = e.target.closest("[data-pl]");
      if (tab) {
        activePlaylist = tab.dataset.pl;
        saveMusicState();
        renderMusic();
      }
    });
    $("#mpPlaylists").addEventListener("contextmenu", function (e) {
      var tab = e.target.closest("[data-pl]");
      if (!tab || typeof openMenu !== "function") return;
      var pl = tab.dataset.pl;
      if (!pl || pl === "all" || pl === "fav") return;
      e.preventDefault();
      e.stopPropagation();
      openMenu([
        {
          id: "rename-pl",
          label: "重命名歌单",
          act: function () {
            askText("重命名歌单", "给歌单换个新名字", pl).then(function (nn) {
              if (!nn) return;
              nn = nn.trim();
              if (!nn || nn === pl || nn === "all" || nn === "fav") return;
              playlists[nn] = playlists[pl] || [];
              delete playlists[pl];
              if (activePlaylist === pl) activePlaylist = nn;
              saveMusicState();
              renderMusic();
            });
          }
        },
        {
          id: "del-pl",
          label: "删除歌单",
          danger: true,
          act: function () {
            delete playlists[pl];
            if (activePlaylist === pl) activePlaylist = "all";
            saveMusicState();
            renderMusic();
          }
        }
      ], { x: e.clientX, y: e.clientY });
    });
  }

  /* 点进度条跳转（真实播放时同步 seek 到后端） */
  $("#mpSeek").addEventListener("click", function (e) {
    var r = this.getBoundingClientRect();
    prog = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
    renderMusic();
    if (musicReal && window.WSAPI) {
      var t = tracks[trackIdx];
      /* flac / ogg：直接改 <audio> 的播放位置 */
      if (t && isBrowserAudio(t.path) && audio && isFinite(audio.duration)) {
        audio.currentTime = (prog / 100) * audio.duration;
        return;
      }
      if (t && t.sec > 0) {
        musicAction({ action: "seek", position: Math.round((prog / 100) * t.sec * 1000) })
          .catch(wsCatch("music"));
      }
    }
  });

  $("#mpVol").addEventListener("input", function () {
    volume = Number(this.value);
    $("#mpVolNum").textContent = volume;
    if (audio) audio.volume = volume / 100;      /* flac / ogg 用的是 <audio> */
    if (musicReal) musicAction({ action: "volume", volume: volume });
    if (window.osd) window.osd("音量 " + volume + "%");
    saveMusicState();
  });

  $("#mpFolder").addEventListener("click", function (e) {
    e.stopPropagation();
    if (!window.WSAPI || !window.WSAPI.openFolder) {
      flashStatus("浏览器里打不开资源管理器，桌面版才可以", "warn");
      return;
    }
    window.WSAPI.openFolder().then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "打不开文件夹");
      flashStatus("音乐目录打开了，放好歌回来点「刷新」就行", "ok");
      /* 从资源管理器回来通常已经放了新文件，稍等一拍自动重扫 */
      setTimeout(function () { loadMusic(true); }, 1500);
    }).catch(function () {
      flashStatus("打不开文件夹", "err");
    });
  });

  /* ---------- 歌单搜索：只过滤显示，不改变播放顺序 ---------- */
  function syncSearchClear() {
    var b = $("#mpSearchClear");
    if (b) b.hidden = !musicFilter;
  }

  var mpSearch = $("#mpSearch");
  if (mpSearch) {
    mpSearch.addEventListener("input", function () {
      musicFilter = this.value.trim();
      syncSearchClear();
      renderMusic();
    });
    mpSearch.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && musicFilter) {
        e.preventDefault();
        e.stopPropagation();
        this.value = "";
        musicFilter = "";
        syncSearchClear();
        renderMusic();
      }
    });
  }

  var mpSearchClear = $("#mpSearchClear");
  if (mpSearchClear) {
    mpSearchClear.addEventListener("click", function (e) {
      e.stopPropagation();
      if (mpSearch) mpSearch.value = "";
      musicFilter = "";
      syncSearchClear();
      renderMusic();
      if (mpSearch) mpSearch.focus();
    });
  }

  var mpSort = $("#mpSort");
  if (mpSort) {
    mpSort.addEventListener("click", function (e) {
      e.stopPropagation();
      if (!tracksRaw.length) {
        flashStatus("音乐目录里还没有音频", "warn");
        return;
      }
      var cur = (tracks[trackIdx] || {}).path;
      sortMode = (sortMode + 1) % SORTS.length;
      applySort(cur);
      renderMusic();
      saveMusicState();
      flashStatus("歌单排序：" + SORTS[sortMode], "ok");
    });
  }

  var mpRefresh = $("#mpRefresh");
  if (mpRefresh) {
    mpRefresh.addEventListener("click", function (e) {
      e.stopPropagation();
      loadMusic(true);
    });
  }

  /* ---------- 音乐面板入口（阅读模式也用同一个面板） ---------- */

  renderMusic();

  /* ================================================================
     UI 补全：查找栏 / 设置抽屉 / 历史抽屉 / 章节右键菜单 / 专注模式 / 音乐胶囊
     这一阶段只做界面与状态，不做真实读写。
     ================================================================ */

  /* 关窗口 / 切页时补记一次，保证「最后听到哪」不丢 */
  window.addEventListener("pagehide", saveMusicState);
  window.addEventListener("beforeunload", saveMusicState);

  /* 启动时按上次的形态应用：上次是球就还原成球 */
  applyPlayerMode();

  /* ---------------- 对外接口 ---------------- */
  window.WSMusic = {
    load: function (show) { loadMusic(show); },
    open: openPanel,
    close: closePanel
  };
})();
