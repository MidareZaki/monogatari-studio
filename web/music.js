/* 自动生成：源码在 src/music/，改完运行 npm run build:bundles */
/* ===== src/music/01-state.js ===== */
/* ============================================================================
   music.js —— 音乐模块（侧栏胶囊 + 大面板 + 歌单 + MCI 播放控制）
   状态与 UI 全部自包含；对 app.js 只通过 window.WSMusic 暴露入口。
   ============================================================================ */
(function () {
  "use strict";

  /* ================================================================
     音乐（原型：状态模拟，不接真实音频）
     三处 UI 共用一份状态：侧栏音乐块、大面板（歌单）、阅读模式的悬浮球。
     真实实现时把 playing / prog 换成 player.py 的 MCI 状态，走本地 API。
     ================================================================ */
  var tracks = [
    { name: "示例曲目 · 夜航", artist: "工坊", sec: 204 },
    { name: "示例曲目 · 晨雾", artist: "工坊", sec: 252 },
    { name: "示例曲目 · 归途", artist: "工坊", sec: 178 }
  ];
  var trackIdx = 0;
  var playing = false;
  var modeIdx = 0;
  var modes = ["列表", "单曲", "随机"];
  var musicFilter = "";      /* 歌单搜索词：只影响渲染，不动 tracks 顺序与当前曲 */

  /* ---------- 随机播放：洗牌袋 ----------
     每轮把所有曲目洗一遍再依次播完，因此一轮里不会重复，
     每轮顺序都不同；播完当前曲目时也只取袋子里的下一首，
     不会像 Math.random 那样反复撞到同一首。 */
  var shuffleBag = [];        /* 本轮待播的曲目下标 */
  var switching = false;      /* 播完判断每秒都会命中，用这个防连跳 */

  function rnd(n) {
    if (n <= 1) return 0;
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        var buf = new Uint32Array(1);
        window.crypto.getRandomValues(buf);
        return buf[0] % n;
      }
    } catch (e) { wsLog("music", e); }
    return Math.floor(Math.random() * n);
  }

  function reshuffle() {
    shuffleBag = [];
    var i;
    /* 不把当前正在播的这首放进袋子：一轮里每首只出现一次，也不会立刻重播 */
    for (i = 0; i < tracks.length; i++) {
      if (i !== trackIdx) shuffleBag.push(i);
    }
    /* Fisher-Yates */
    for (i = shuffleBag.length - 1; i > 0; i--) {
      var k = rnd(i + 1);
      var tmp = shuffleBag[i];
      shuffleBag[i] = shuffleBag[k];
      shuffleBag[k] = tmp;
    }
  }

  function nextShuffleIndex() {
    if (!tracks.length) return 0;
    if (!shuffleBag.length) reshuffle();
    var next = shuffleBag.pop();
    if (next == null) next = rnd(tracks.length);
    return next;
  }
  var musicTimer = null;
  var prog = 35;      /* 本章进度：百分比 */
  var volume = 75;

  /* ---------------- 记住上次听到哪一首、用什么循环模式、多大音量 ----------------
     只存在 localStorage（纯界面偏好），不占用 settings.json。 */
  var MUSIC_STATE_KEY = "ws.musicState";
  var lastPath = "";       /* 上次听的曲目路径 */
  var resumeAt = 0;        /* 上次听到第几秒，下次播放接着放 */
  var resumePath = "";     /* resumeAt 属于哪一首歌：只对这首生效，别的歌一律从头 */
  /* 侧栏 / 音乐球 形态与球位置：必须在文件顶部声明，
     否则下面的 applyMusicState()（顶部 IIFE）赋的值会被中部的 var 初始化覆盖回默认值 */
  var playerMode = "inline";       /* inline | ball */
  var ballPos = null;              /* { left, top } */
  var favorites = {};              /* key -> true */
  var playlists = {};              /* name -> [key, ...] */
  var activePlaylist = "all";      /* "all" | "fav" | playlistName */

  function trackKey(t) {
    return (t && (t.path || t.name)) || "";
  }

  /* 歌单排序：0 文件名（后端顺序）/ 1 歌名 / 2 修改时间 / 3 时长 / 4 倒序 */
  var SORTS = ["文件名", "歌名", "修改时间", "时长", "倒序"];
  var sortMode = 0;
  var tracksRaw = [];      /* 后端给的原始顺序，切换排序时从它重新排 */

  function applySort(keepPath) {
    if (!tracksRaw.length) return;   /* 还没有真实歌单（浏览器演示模式）就别动 */
    tracks = tracksRaw.slice();
    if (sortMode === 1) {
      tracks.sort(function (a, b) {
        return String(a.name).localeCompare(String(b.name), "zh-Hans-CN");
      });
    } else if (sortMode === 2) {
      /* 修改时间：最近改动的排前面 */
      tracks.sort(function (a, b) { return (b.mtime || 0) - (a.mtime || 0); });
    } else if (sortMode === 3) {
      /* 时长：播过的才有 sec，未知的按 0 排到最后 */
      tracks.sort(function (a, b) { return (b.sec || 0) - (a.sec || 0); });
    } else if (sortMode === 4) {
      tracks.reverse();
    }
    var el = document.querySelector("#mpSort");
    if (el) el.textContent = SORTS[sortMode];
    if (keepPath) {
      for (var i = 0; i < tracks.length; i++) {
        if (tracks[i].path === keepPath) { trackIdx = i; break; }
      }
    }
  }

  function saveMusicState() {
    var t = tracks[trackIdx];
    var state = {
      path: t ? t.path : "",
      mode: modeIdx,
      volume: volume,
      sort: sortMode,
      playerMode: playerMode,      /* inline | ball：关窗口时是哪种形态 */
      ballPos: ballPos,            /* 球的位置 */
      favorites: favorites,
      playlists: playlists,
      activePlaylist: activePlaylist,
      /* 没有当前曲目时 curSec() 会抛错，这里要挡住 */
      position: t ? Math.max(0, Math.round(curSec() || 0)) : 0
    };
    try { lsSet(MUSIC_STATE_KEY, JSON.stringify(state)); } catch (e) { wsLog("music", e); }
    /* 同时写后端一份：WebView2 的 localStorage 不一定保得住（private_mode / 换机器） */
    if (window.WSAPI && window.WSAPI.available && window.WSAPI.saveMusicPrefs) {
      window.WSAPI.saveMusicPrefs(state).catch(wsCatch("music"));
    }
  }

  /* 播放中每 5 秒记一次进度：只在选曲时保存的话，关窗口时记下的永远是 0 */
  var progressTimer = 0;
  function startProgressSaver() {
    if (progressTimer) return;
    progressTimer = setInterval(function () {
      if (playing) saveMusicState();
    }, 5000);
  }

  /* 歌单就绪后，用后端那份状态再校准一次（localStorage 可能被 WebView2 清掉） */
  function syncPrefsFromServer() {
    if (!(window.WSAPI && window.WSAPI.available && window.WSAPI.musicPrefs)) return;
    window.WSAPI.musicPrefs().then(function (r) {
      if (!r || !r.ok || !r.prefs || !r.prefs.path) return;
      applyMusicState(r.prefs);
      var k = -1;
      tracks.forEach(function (t, i) { if (t.path === lastPath) k = i; });
      if (k >= 0) {
        trackIdx = k;
        prog = 0;
        renderMusic();
      }
      if (typeof r.prefs.position === "number" && r.prefs.position > 0) {
        resumeAt = r.prefs.position;
        resumePath = r.prefs.path || "";
      }
    }).catch(wsCatch("music"));
  }

  function loadMusicState() {
    try {
      var raw = lsGet(MUSIC_STATE_KEY, "");
      if (!raw) return null;
      var s = JSON.parse(raw);
      return (s && typeof s === "object") ? s : null;
    } catch (e) {
      return null;
    }
  }

  function applyMusicState(s) {
    if (!s || typeof s !== "object") return;
    if (typeof s.mode === "number" && s.mode >= 0 && s.mode < modes.length) {
      modeIdx = s.mode;
    }
    if (typeof s.volume === "number" && isFinite(s.volume)) {
      volume = Math.max(0, Math.min(100, Math.round(s.volume)));
    }
    if (typeof s.sort === "number" && s.sort >= 0 && s.sort < SORTS.length) {
      sortMode = s.sort;
      var sEl = document.querySelector("#mpSort");
      if (sEl) sEl.textContent = SORTS[sortMode];
    }
    /* 侧栏 / 音乐球 形态与球的位置（具体切换在 applyPlayerMode 里做） */
    if (s.playerMode === "ball" || s.playerMode === "inline") playerMode = s.playerMode;
    if (s.ballPos && typeof s.ballPos.left === "number" && typeof s.ballPos.top === "number") {
      ballPos = { left: s.ballPos.left, top: s.ballPos.top };
    }
    if (s.favorites && typeof s.favorites === "object") favorites = s.favorites;
    if (s.playlists && typeof s.playlists === "object") playlists = s.playlists;
    if (typeof s.activePlaylist === "string") {
      if (s.activePlaylist === "all" || s.activePlaylist === "fav" || playlists[s.activePlaylist]) {
        activePlaylist = s.activePlaylist;
      } else {
        activePlaylist = "all";
      }
    }
    if (typeof s.position === "number" && isFinite(s.position)) {
      resumeAt = Math.max(0, s.position);
    }
    if (s.path) { lastPath = s.path; resumePath = s.path; }
    var vEl = document.querySelector("#mpVol");
    if (vEl) vEl.value = volume;
    var nEl = document.querySelector("#mpVolNum");
    if (nEl) nEl.textContent = volume;
  }

  /* 启动恢复：先用 localStorage（同步、立刻生效），后端那份到了再覆盖（更可靠） */
  (function restoreMusicPrefs() {
    applyMusicState(loadMusicState());
    if (window.WSAPI && window.WSAPI.available && window.WSAPI.musicPrefs) {
      window.WSAPI.musicPrefs().then(function (r) {
        if (r && r.ok && r.prefs && r.prefs.path) applyMusicState(r.prefs);
      }).catch(wsCatch("music"));
    }
  })();

  /* 有 /api/music 时接管成真实播放；没有就保持演示 */
  var musicFiles = [];
  var musicDir = "";
  var musicRel = "";
  var musicReal = false;
  var musicPoll = 0;

  /* 重扫音乐目录：面板打开、点「刷新」、从资源管理器回来后都会走这里。
     showMsg=true 时用状态栏反馈结果（手动刷新用），自动重扫保持安静。 */
  function loadMusic(showMsg) {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.music().then(function (r) {
      if (!r || !r.ok) return;
      musicDir = r.dir || "";
      musicRel = r.rel || "";
      musicFiles = r.items || [];
      musicReal = musicFiles.length > 0;
      if (!musicReal) {
        tracks = [];
        tracksRaw = [];
        trackIdx = 0;
        prog = 0;
        playing = false;
        renderMusic();
        if (showMsg) flashStatus("音乐目录里还没有音频：" + (musicRel || musicDir), "warn");
        return;
      }
      var oldPath = (tracks[trackIdx] || {}).path || lastPath;
      tracksRaw = musicFiles.map(function (f) {
        return {
          name: f.name,
          artist: "本地",
          sec: 0,
          path: f.path,
          mtime: f.mtime || 0,      /* 供「修改时间」排序用 */
        };
      });
      applySort(oldPath);            /* 按当前排序模式重建 tracks，并保持正在播的那首 */
      var keep = -1;
      tracks.forEach(function (t, i) { if (t.path === oldPath) keep = i; });
      trackIdx = keep >= 0 ? keep : Math.min(trackIdx, tracks.length - 1);
      if (keep < 0) prog = 0;              /* 换了歌单才回到开头 */
      renderMusic();
      if (showMsg) flashStatus("已读取 " + tracks.length + " 首：" + (musicRel || musicDir), "ok");
      /* 歌单就绪后，用后端那份状态再校准一次（localStorage 可能被 WebView2 清掉） */
      syncPrefsFromServer();
    }).catch(function (e) {
      if (showMsg) flashStatus("读取音乐失败：" + e.message, "err");
    });
  }

  function musicAction(body) {
    if (!window.WSAPI) return Promise.resolve(null);
    return window.WSAPI.musicControl(body);
  }

  /* ---------- flac / ogg：MCI 播不了，用 WebView2 自带的解码 ---------- */
  var audio = null;              /* 惰性创建的 <audio>，只服务 flac / ogg */

  function isBrowserAudio(path) {
    return /\.(flac|ogg)$/i.test(path || "");
  }

  function ensureAudio() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = "auto";

    /* 进度：由 <audio> 自己推进，不依赖后端轮询 */
    audio.addEventListener("timeupdate", function () {
      if (!audio.duration || !isFinite(audio.duration)) return;
      prog = Math.min(100, (audio.currentTime / audio.duration) * 100);
      var t = tracks[trackIdx];
      if (t) t.sec = audio.duration;
      paintMusicProgress();
    });

    /* 放完：与 MCI 分支同一套循环规则 */
    audio.addEventListener("ended", function () {
      if (switching) return;
      switching = true;
      setTimeout(function () { switching = false; }, 800);
      if (modeIdx === 1) {
        playIdx(trackIdx, { auto: true });
      } else if (modeIdx === 2 && tracks.length > 1) {
        playIdx(nextShuffleIndex(), { auto: true });
      } else {
        playIdx(trackIdx + 1, { auto: true });
      }
    });

    audio.addEventListener("error", function () {
      flashStatus("这个音频放不出来，可能是编码不太支持", "err");
      playing = false;
      renderMusic();
    });

    return audio;
  }

/* ===== src/music/02-player.js ===== */

  function stopAudio() {
    if (!audio) return;
    try { audio.pause(); } catch (e) { wsLog("music", e); }
    audio.removeAttribute("src");
    try { audio.load(); } catch (e) { wsLog("music", e); }
  }

  /* 每秒轮询只刷新「状态 + 进度 + 当前项高亮」，不重建歌单。
     歌单可能有上千首，逐秒重建 innerHTML 会持续吃 CPU 和内存。 */
  function paintMusicProgress() {
    var t = tracks[trackIdx];
    if (!t) return;
    $("#mpPlay").textContent = playing ? "" : "▶";
    $("#mpPlay").dataset.playing = playing ? "1" : "0";
    document.body.classList.toggle("music-playing", !!playing);
    $("#mpCur").textContent = fmt(curSec());
    $("#mpSeekFill").style.width = prog.toFixed(2) + "%";
    $("#mpDur").textContent = fmt(t.sec);
    $("#mpSub").textContent = t.artist + " · " + fmt(t.sec);
    $("#mpTitle").textContent = t.name;
    $("#musicTitle").textContent = "♪ " + t.name;
    $("#musicState").textContent = modes[modeIdx] + (playing ? " · 播放中" : " · 已暂停");
    $$("#mpList .mp-item").forEach(function (el) {
      var ti = Number(el.dataset.i);          /* 歌单/搜索过滤后看到的顺序 != 原曲目下标 */
      el.classList.toggle("on", ti === trackIdx);
      var idxEl = el.querySelector(".mp-idx");
      if (idxEl) idxEl.textContent = (ti === trackIdx && playing) ? "●" : String(ti + 1);
    });
    paintBall();          /* 球的图标与进度环跟着走 */
  }

  function startMusicPoll() {
    if (musicPoll) return;
    musicPoll = setInterval(function () {
      if (!musicReal || !window.WSAPI) return;
      /* flac / ogg 由 <audio> 自己推进进度，别让 MCI 的空状态把它盖掉 */
      var cur = tracks[trackIdx];
      if (cur && isBrowserAudio(cur.path)) return;
      window.WSAPI.musicState().then(function (r) {
        if (!r || !r.ok) return;
        var st = r.state || {};
        var t = tracks[trackIdx];
        if (t && st.length > 0) t.sec = st.length / 1000;      /* 真实时长 */
        playing = !!st.playing;
        if (st.length > 0) prog = Math.min(100, (st.position / st.length) * 100);
        /* 这首放完了：按循环模式接下一首。
           注意这里不能要求 playing=true —— MCI 播完后 mode 会变成 stopped，
           playing 变 false、position 停在 length（实测 5574 / 5573），
           带上那个条件就永远不命中（旧 bug：一首放完就停在那儿不动） */
        var ended = st.length > 0 && st.position >= st.length - 400;
        if (ended) {
          if (switching) return;
          switching = true;
          setTimeout(function () { switching = false; }, 1500);
          if (modeIdx === 1) {
            playIdx(trackIdx, { auto: true });                  /* 单曲 */
          } else if (modeIdx === 2 && tracks.length > 1) {
            playIdx(nextShuffleIndex(), { auto: true });        /* 随机（洗牌袋） */
          } else {
            playIdx(trackIdx + 1, { auto: true });              /* 列表 */
          }
          return;
        }
        paintMusicProgress();
      }).catch(wsCatch("music"));
    }, 1000);
  }

  function curSec() { return (prog / 100) * tracks[trackIdx].sec; }

  function renderMusic() {
    /* 目录里没有音频：明确显示空态，不再用演示曲目冒充在播放 */
    if (!tracks.length) {
      var dirText = musicRel || "data\\music";
      $("#musicTitle").textContent = "♪ 没有音频";
      $("#musicState").textContent = "音乐目录里还没有歌";
      $("#mpTitle").textContent = "音乐目录里还没有歌";
      $("#mpSub").textContent = dirText;
      $("#mpPlay").textContent = "▶";
      $("#mpPlay").dataset.playing = "0";
      $("#mpMode").textContent = modes[modeIdx];
      $("#mpDur").textContent = "00:00";
      $("#mpCur").textContent = "00:00";
      $("#mpSeekFill").style.width = "0%";
      $("#mpCount").textContent = "0";
      $("#mpList").innerHTML = '<div class="mp-empty">把 mp3 / wav / wma / mid 放进<br>' +
        '<b>' + esc(dirText) + '</b><br>然后点「刷新」</div>';
      return;
    }

    var t = tracks[trackIdx];
    var durText = fmt(t.sec);

    /* 侧栏音乐块 */
    $("#musicTitle").textContent = "♪ " + t.name;
    $("#musicState").textContent = modes[modeIdx] + (playing ? " · 播放中" : " · 已暂停");

    /* 大面板 */
    $("#mpTitle").textContent = t.name;
    $("#mpSub").textContent = t.artist + " · " + durText;
    $("#mpPlay").textContent = playing ? "" : "▶";
    $("#mpPlay").dataset.playing = playing ? "1" : "0";
    $("#mpMode").textContent = modes[modeIdx];
    $("#mpDur").textContent = durText;
    $("#mpCur").textContent = fmt(curSec());
    $("#mpSeekFill").style.width = prog.toFixed(2) + "%";
    /* 歌单：按搜索词过滤。data-i 永远是原 tracks 下标，点歌不会串 */
    renderPlaylists();
    var kw = musicFilter.toLowerCase();
    var plSet = null;
    if (activePlaylist !== "all" && activePlaylist !== "fav") {
      plSet = {};
      (playlists[activePlaylist] || []).forEach(function (k) { plSet[k] = true; });
    }
    var shown = [];
    tracks.forEach(function (x, i) {
      var k = trackKey(x);
      if (activePlaylist === "fav" && !favorites[k]) return;
      if (plSet && !plSet[k]) return;
      if (!kw || (window.wsNameMatch
        ? window.wsNameMatch(String(x.name || "") + " " + String(x.artist || ""), kw)
        : String(x.name || "").toLowerCase().indexOf(kw) >= 0)) shown.push(i);
    });
    $("#mpCount").textContent = (kw || activePlaylist !== "all") ? (shown.length + "/" + tracks.length) : tracks.length;
    $("#mpList").innerHTML = shown.length
      ? shown.map(function (i) {
          var x = tracks[i];
          var isFav = !!favorites[trackKey(x)];
          return '<button class="mp-item' + (i === trackIdx ? " on" : "") + '" data-i="' + i + '">' +
            '<span class="mp-idx">' + (i === trackIdx && playing ? "●" : String(i + 1)) + '</span>' +
            '<span class="mp-name">' + esc(x.name) + '</span>' +
            '<span class="mp-fav' + (isFav ? " on" : "") + '" data-fav-i="' + i + '" title="收藏/取消收藏">' + (isFav ? "★" : "☆") + '</span>' +
            '<span class="mp-dur">' + fmt(x.sec) + '</span></button>';
        }).join("")
      : '<div class="mp-empty">' + (kw ? ('没有匹配「' + esc(musicFilter) + '」的歌曲') : '这个歌单还空着，右键喜欢的歌就能加进来') + '</div>';
  }

  function setPlaying(v) {
    if (!tracks.length) {
      flashStatus("音乐目录里还没歌呢，点「打开文件夹」放几首陪你写稿吧", "warn");
      return;
    }
    playing = !!v;
    if (!playing) saveMusicState();     /* 暂停时把当前进度记下来 */

    /* 真实播放：交给后端 MCI */
    if (musicReal && window.WSAPI) {
      var cur = tracks[trackIdx];
      /* flac / ogg：直接控制 <audio> */
      if (cur && isBrowserAudio(cur.path)) {
        var au = ensureAudio();
        if (playing) {
          au.play().catch(wsCatch("music"));
        } else {
          try { au.pause(); } catch (e) { wsLog("music", e); }
        }
        renderMusic();
        return;
      }
      if (playing) {
        var t = tracks[trackIdx];
        if (t && t.path && prog === 0) {
          musicAction({ action: "play", path: t.path });
        } else {
          musicAction({ action: "resume" });
        }
        startMusicPoll();
      } else {
        musicAction({ action: "pause" });
      }
      renderMusic();
      return;
    }

    if (playing) {
      if (!musicTimer) {
        musicTimer = setInterval(function () {
          prog += 0.25;
          if (prog >= 100) {
            if (modeIdx === 1) {
              prog = 0;                                     /* 单曲循环 */
            } else if (modeIdx === 2 && tracks.length > 1) {
              trackIdx = nextShuffleIndex();                 /* 随机（洗牌袋） */
              prog = 0;
            } else {
              trackIdx = (trackIdx + 1) % tracks.length;     /* 列表 */
              prog = 0;
            }
          }
          renderMusic();
        }, 400);
      }
    } else {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    renderMusic();
  }

  function playIdx(i, opts) {
    if (!tracks.length) {
      flashStatus("音乐目录里还没歌呢，点「打开文件夹」放几首陪你写稿吧", "warn");
      return;
    }
    trackIdx = (i + tracks.length) % tracks.length;
    prog = 0;
    saveMusicState();          /* 记住这次选的是哪首 */
    /* 放完自动续播（opts.auto）且面板没收起时不弹歌名提示；手动切歌照旧提示 */
    var panelOpen = panel && panel.classList.contains("open");
    if (window.osd && tracks[trackIdx] && !(opts && opts.auto && !panelOpen))
      window.osd("♪ " + tracks[trackIdx].name);

    if (musicReal && window.WSAPI) {
      var t = tracks[trackIdx];
      renderMusic();

      /* flac / ogg：MCI 播不了，交给 <audio>；先停掉 MCI 免得两个一起响 */
      if (isBrowserAudio(t.path)) {
        musicAction({ action: "stop" });
        var a = ensureAudio();
        a.volume = volume / 100;
        a.src = "/api/audio?path=" + encodeURIComponent(t.path);
        /* flac/ogg 也要能接着上次的位置放 */
        a.addEventListener("loadedmetadata", function once() {
          a.removeEventListener("loadedmetadata", once);
          /* 只有「上次那首」才续播，其余一律从头 */
          if (resumeAt > 0 && t.path === resumePath) {
            try { a.currentTime = resumeAt; } catch (e) { wsLog("music", e); }
          }
          resumeAt = 0;
          resumePath = "";
        });
        a.play().then(function () {
          playing = true;
          startProgressSaver();
          renderMusic();
        }).catch(function (e) {
          flashStatus("播放失败：" + ((e && e.message) || e), "err");
          playing = false;
          renderMusic();
        });
        return;
      }

      stopAudio();                    /* 换回 MCI 时把 audio 停掉 */
      musicAction({ action: "play", path: t.path }).then(function (r) {
        if (r && r.ok) {
          playing = true;
          startMusicPoll();
          startProgressSaver();
          /* 上次听到一半的，接着放 */
          /* 只有「上次那首」才续播，其余一律从头（拉进度条到末尾切歌也该从头） */
          if (resumeAt > 0 && t.path === resumePath) {
            musicAction({ action: "seek", position: Math.round(resumeAt * 1000) });
          }
          resumeAt = 0;
          resumePath = "";
        } else if (r && r.error) {
          flashStatus(r.error, "err");
        }
        renderMusic();
      }).catch(function (e) {
        flashStatus("播放失败：" + e.message, "err");
      });
      return;
    }

    renderMusic();
    if (!playing) setPlaying(true);
  }

  function cycleMode() {
    modeIdx = (modeIdx + 1) % modes.length;
    if (modeIdx === 2) shuffleBag = [];     /* 每次切进随机模式都重新洗牌 */
    saveMusicState();
    renderMusic();
  }

  /* ---------- 大面板（侧栏音乐块展开） ---------- */
  var panel = $("#musicPanel");

  function openPanel() {
    panel.hidden = false;
    /* 强制先应用初始状态（opacity:0 / translateY），
       否则「hidden 移除」和「加 .open」可能被浏览器合并成一帧，过渡不触发、看着就是硬切 */
    void panel.offsetHeight;
    panel.classList.add("open");
    /* 歌单刷新放到下一帧，别在过渡进行时重建 DOM */
    requestAnimationFrame(function () { loadMusic(false); });
  }

/* ===== src/music/03-panel.js ===== */
  function closePanel() {
    /* 只摘掉 .open：CSS 里 visibility 带 140ms 延迟隐藏，
       收起动画才播得完；不能再靠 hidden/display 硬切。 */
    panel.classList.remove("open");
  }

  /* ================================================================
     音乐球（对齐 Qt 版 BallPlayer）
     侧栏音乐块右上角「◯」→ 球化；球可拖动 / 悬停展开 / 双击回侧栏
     ================================================================ */
  var ballEl = document.querySelector("#musicBall");
  var toBallBtn = document.querySelector("#btnToBall");
  var musicWrap = document.querySelector(".musicwrap");
  var mbIcon = document.querySelector("#mbIcon");
  var mbProg = document.querySelector("#mbProg");
  var RING_LEN = 182.2;            /* 2πr，r=29 */

  /* 界面缩放（body zoom）下，fixed 元素的 left/top 也会被缩放；
     统一换成「逻辑像素」再计算，避免音乐球被推到视口外点不到。 */
  function zoomFactor() {
    var z = parseFloat(document.body.style.zoom || "1");
    return isFinite(z) && z > 0 ? z : 1;
  }
  function viewSize() {
    var z = zoomFactor();
    return { w: window.innerWidth / z, h: window.innerHeight / z };
  }

  function placeBall(left, top) {
    if (!ballEl) return;
    var v = viewSize();
    var w = 64, h = 64;
    left = Math.max(4, Math.min(left, v.w - w - 4));
    top = Math.max(4, Math.min(top, v.h - h - 4));
    ballEl.style.left = left + "px";
    ballEl.style.top = top + "px";
    ballEl.style.right = "auto";
    ballEl.style.bottom = "auto";
    ballPos = { left: Math.round(left), top: Math.round(top) };
  }

  /* 松手后吸附到最近的屏幕边缘（Qt 版 snap()） */
  function snapBall() {
    if (!ballEl || !ballPos) return;
    var v = viewSize();
    var m = 16, w = 64, h = 64;
    var d = [
      ballPos.left - m,
      v.w - ballPos.left - w - m,
      ballPos.top - m,
      v.h - ballPos.top - h - m
    ].map(function (x) { return Math.abs(x); });
    var i = d.indexOf(Math.min.apply(null, d));
    var left = ballPos.left, top = ballPos.top;
    if (i === 0) left = m;
    else if (i === 1) left = v.w - w - m;
    else if (i === 2) top = m;
    else top = v.h - h - m;
    placeBall(left, top);
  }

  /* 球的图标与进度环 */
  function paintBall() {
    if (!ballEl || ballEl.hidden) return;
    if (mbIcon) mbIcon.textContent = playing ? "❚❚" : "▶";
    if (mbProg) {
      var frac = Math.max(0, Math.min(100, prog)) / 100;
      mbProg.style.strokeDashoffset = (RING_LEN * (1 - frac)).toFixed(1);
    }
  }

  /* 展开面板：贴在球的左侧，放不下就放右侧（Qt 版 expand()） */
  function openBallPanel() {
    if (!ballEl || ballEl.hidden) return;
    var z = zoomFactor();
    var v = viewSize();
    var r = ballEl.getBoundingClientRect();
    panel.hidden = false;
    panel.classList.add("open");
    loadMusic(false);
    var pw = panel.offsetWidth || 300;
    var ph = panel.offsetHeight || 320;
    var bl = r.left / z, br = r.right / z, bt = r.top / z;
    var left = bl - pw - 10;
    if (left < 8) left = br + 10;
    if (left + pw > v.w - 8) left = v.w - pw - 8;
    var top = Math.max(8, Math.min(bt, v.h - ph - 8));
    panel.style.left = left + "px";
    panel.style.top = top + "px";
    panel.style.right = "auto";
    panel.style.bottom = "auto";
  }

  function clearPanelAnchor() {
    panel.style.left = "";
    panel.style.top = "";
    panel.style.right = "";
    panel.style.bottom = "";
  }

  function toBall(silent) {
    if (!ballEl || !musicWrap) return;
    var block = document.querySelector("#musicBlock");
    if (block) block.hidden = true;   /* 只隐藏音乐条：球化按钮留着，再点一次能回侧栏 */
    if (toBallBtn) {
      toBallBtn.textContent = "▣";
      toBallBtn.title = "回到侧栏模式";
    }
    ballEl.hidden = false;
    if (ballPos) placeBall(ballPos.left, ballPos.top);
    else {
      var v = viewSize();
      placeBall(v.w - 88, v.h - 200);
    }
    playerMode = "ball";
    closePanel();
    clearPanelAnchor();
    paintBall();
    if (!silent) saveMusicState();
  }

  function toInline(silent) {
    if (!ballEl || !musicWrap) return;
    ballEl.hidden = true;
    var block = document.querySelector("#musicBlock");
    if (block) block.hidden = false;
    if (toBallBtn) {
      toBallBtn.textContent = "◯";
      toBallBtn.title = "收成悬浮音乐球";
    }
    playerMode = "inline";
    closePanel();
    clearPanelAnchor();
    if (!silent) saveMusicState();
  }

  function applyPlayerMode() {
    if (playerMode === "ball") toBall(true);
    else toInline(true);
  }

  /* ---- 球交互：拖动移动 / 单击播放暂停 / 双击回侧栏 / 右键菜单 ---- */
  var ballDown = null;
  var ballMoved = false;
  var hoverIn = 0;
  var hoverOut = 0;

  function cancelHover() {
    if (hoverIn) { clearTimeout(hoverIn); hoverIn = 0; }
    if (hoverOut) { clearTimeout(hoverOut); hoverOut = 0; }
  }

  /* 焦点还在面板里的输入框（比如搜索歌名）时，不要因为 hover 抖动把面板收起 */
  function focusInPanel() {
    var ae = document.activeElement;
    return !!(ae && panel && panel.contains(ae) &&
      (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable));
  }

  if (ballEl) {
    ballEl.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      cancelHover();
      closePanel();
      /* getBoundingClientRect / clientX 是界面缩放（body zoom）后的视觉像素，
         而球的 left/top 是逻辑像素 —— 一律先除以 zoom 再算，拖动才跟手 */
      var z = zoomFactor();
      var r = ballEl.getBoundingClientRect();
      ballDown = {
        x: (e.clientX - r.left) / z, y: (e.clientY - r.top) / z,
        ox: r.left / z, oy: r.top / z
      };
      ballMoved = false;
      ballEl.classList.add("dragging");
      try { ballEl.setPointerCapture(e.pointerId); } catch (err) { wsLog("music", err); }
      e.preventDefault();
    });

    ballEl.addEventListener("pointermove", function (e) {
      if (!ballDown) return;
      var z = zoomFactor();
      var left = e.clientX / z - ballDown.x;
      var top = e.clientY / z - ballDown.y;
      if (!ballMoved &&
          (Math.abs(left - ballDown.ox) > 3 || Math.abs(top - ballDown.oy) > 3)) {
        ballMoved = true;
      }
      placeBall(left, top);
    });

    ballEl.addEventListener("pointerup", function (e) {
      if (!ballDown) return;
      ballDown = null;
      ballEl.classList.remove("dragging");
      try { ballEl.releasePointerCapture(e.pointerId); } catch (err) { wsLog("music", err); }
      if (ballMoved) {
        snapBall();
        saveMusicState();             /* 记住球的位置 */
      } else {
        setPlaying(!playing);         /* 没拖动就是单击：播放 / 暂停 */
        paintBall();
      }
    });

    ballEl.addEventListener("dblclick", function (e) {
      e.stopPropagation();
      toInline();
      flashStatus("已放回侧栏", "ok");
    });

    ballEl.addEventListener("mouseenter", function () {
      if (ballDown) return;
      cancelHover();
      hoverIn = setTimeout(function () { hoverIn = 0; openBallPanel(); }, 280);
    });

    ballEl.addEventListener("mouseleave", function () {
      if (hoverIn) { clearTimeout(hoverIn); hoverIn = 0; }
      if (panel && !panel.hidden) {
        hoverOut = setTimeout(function () {
          hoverOut = 0;
          if (focusInPanel()) return;
          closePanel();
        }, 650);
      }
    });

    ballEl.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
      openBallMenu(e.clientX, e.clientY);
    });
  }

  /* 鼠标移到面板上时不要收起 */
  if (panel) {
    panel.addEventListener("mouseenter", function () {
      if (hoverOut) { clearTimeout(hoverOut); hoverOut = 0; }
    });
    panel.addEventListener("mouseleave", function () {
      if (playerMode === "ball" && !panel.hidden) {
        hoverOut = setTimeout(function () {
          hoverOut = 0;
          if (focusInPanel()) return;
          closePanel();
        }, 650);
      }
    });
  }

  if (toBallBtn) {
    toBallBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      e.preventDefault();
      /* 同一个按钮切换两种形态：球化 ↔ 回侧栏 */
      if (playerMode === "ball") {
        toInline();
        flashStatus("已放回侧栏", "ok");
      } else {
        toBall();
        flashStatus("变成悬浮音乐球了，双击就能放回侧栏", "ok");
      }
    });
  }

  /* 球的右键菜单（Qt 版四项：展开面板 / 播放暂停 / 下一首 / 放回侧栏） */
  var ballMenu = null;

  function closeBallMenu() {
    if (ballMenu) { ballMenu.remove(); ballMenu = null; }
  }

  function openBallMenu(x, y) {
    closeBallMenu();
    ballMenu = document.createElement("div");
    ballMenu.className = "ctxmenu open";
    ballMenu.innerHTML =
      '<button data-b="expand">展开面板</button>' +
      '<button data-b="toggle">播放 / 暂停</button>' +
      '<button data-b="next">下一首</button>' +
      '<button data-b="inline">放回侧栏</button>';
    document.body.appendChild(ballMenu);
    var w = 136, h = 4 * 30 + 8;
    ballMenu.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 8)) + "px";
    ballMenu.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 8)) + "px";
    ballMenu.addEventListener("click", function (e) {
      var b = e.target.closest("[data-b]");
      if (!b) return;
      e.stopPropagation();
      var act = b.dataset.b;
      closeBallMenu();
      if (act === "expand") openBallPanel();
      else if (act === "toggle") { setPlaying(!playing); paintBall(); }
      else if (act === "next") { playIdx(trackIdx + 1); }
      else if (act === "inline") toInline();
    });
  }

  document.addEventListener("click", closeBallMenu);

  $("#musicBlock").addEventListener("click", function () {
    /* 显隐现在由 visibility/.open 控制，panel.hidden 不再变化，
       所以这里必须看 .open 类，否则第一次点开之后再点就永远走「关闭」分支（点了没反应） */
    if (panel.classList.contains("open")) closePanel();
    else openPanel();
  });

/* ===== src/music/04-ui.js ===== */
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
        askText("新建歌单", "").then(function (name) {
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
            askText("重命名歌单", pl).then(function (nn) {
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
