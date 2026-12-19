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
