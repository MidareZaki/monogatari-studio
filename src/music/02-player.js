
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
