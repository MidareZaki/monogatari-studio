# -*- coding: utf-8 -*-
"""其余接口：健康检查 / 统计 / 自检 / 字体 / 设置读 / 音乐 / 偏好 —— MiscRoutes（路由 mixin，从 app.py 按域拆出）。

方法体里直接引用 app.py 的模块级名字（常量 / 辅助函数 / 导入的模块）。
app.py 在导入这些路由模块后会调用 _inject_route_globals() 把这些名字注入本模块 globals，
所以这里不需要（也不能）import app —— app.py 通常是作为 __main__ 运行的。
"""

from store import write_locked


class MiscRoutes:
    """其余接口：健康检查 / 统计 / 自检 / 字体 / 设置读 / 音乐 / 偏好"""

    def _api_health(self):
        self._json({
            "ok": True,
            "app": "WritingStudio",
            "doc": MAIN_DOC,
            "doc_exists": os.path.isfile(MAIN_DOC),
            "workspace": WORKSPACE_ROOT,
            "data_dir": os.path.join(app_dir(), "data"),
            "time": time.strftime("%H:%M:%S"),
        })

    def _api_stats(self):
        self._json({"ok": True, "stats": compute_stats()})

    def _api_music_get(self):
        d, items = music_list()
        self._json({"ok": True, "dir": d, "rel": music_display_dir(), "items": items,
                    "state": music_state()})

    def _api_music_state(self):
        self._json({"ok": True, "state": music_state()})

    def _api_openfolder(self):
        """打开数据/工作区/导出/音乐目录（Windows 专属，失败静默）。POST {} 默认音乐目录。"""
        what = "music"
        try:
            payload, _err = self._body()
            if isinstance(payload, dict) and payload.get("what"):
                what = str(payload.get("what"))
        except Exception as exc:
            _swallow("_api_openfolder", exc)
        if what == "data":
            d = os.path.join(app_dir(), "data")
        elif what == "workspace":
            d = WORKSPACE_ROOT
        elif what == "exports":
            d = EXPORTS_ROOT
        else:
            d = music_dir()
        try:
            os.makedirs(d, exist_ok=True)
            os.startfile(d)
            self._json({"ok": True, "dir": d, "what": what})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    def _api_selfcheck(self):
        """一键自检：目录可写、主稿/项目/导出/备份/音乐目录、WebView2 存储。"""
        items = []

        def add(key, label, status, detail):
            items.append({"key": key, "label": label, "status": status, "detail": str(detail)})

        def writable(d):
            try:
                os.makedirs(d, exist_ok=True)
                probe = os.path.join(d, ".ws_probe_%d" % os.getpid())
                with open(probe, "w", encoding="utf-8") as f:
                    f.write("ok")
                os.remove(probe)
                return True, ""
            except Exception as exc:
                return False, str(exc)

        data_dir = os.path.join(app_dir(), "data")
        ok, err = writable(data_dir)
        add("data_dir", "数据目录可写", "ok" if ok else "bad", data_dir if ok else (data_dir + "：" + err))

        ok, err = writable(WORKSPACE_ROOT)
        add("workspace", "工作区目录可写", "ok" if ok else "bad",
            WORKSPACE_ROOT if ok else (WORKSPACE_ROOT + "：" + err))

        if os.path.isfile(MAIN_DOC):
            add("doc", "主稿文件", "ok", MAIN_DOC)
        else:
            add("doc", "主稿文件", "skip", "还没有主稿（新建标签或打开文件开始写作）：" + MAIN_DOC)

        for key, label, d in (
            ("projects", "连载项目目录", PROJECTS_ROOT),
            ("exports", "导出目录", EXPORTS_ROOT),
            ("backup", "备份目录", backup_dir()),
            ("music", "音乐目录", music_dir()),
        ):
            ok, err = writable(d)
            add(key, label, "ok" if ok else "bad", d if ok else (d + "：" + err))

        wv = os.path.join(data_dir, "webview")
        if os.path.isdir(wv):
            add("webview", "WebView2 存储", "ok", wv)
        else:
            add("webview", "WebView2 存储", "skip", "首次保存设置后自动创建")

        if DEFAULT_SAVE_DIR:
            ok, err = writable(DEFAULT_SAVE_DIR)
            add("default_save", "默认保存文件夹", "ok" if ok else "bad",
                DEFAULT_SAVE_DIR if ok else (DEFAULT_SAVE_DIR + "：" + err))
        else:
            add("default_save", "默认保存文件夹", "skip", "还没设置，可以在「设置 → 数据与备份」里配好")

        # 本次运行里有数据文件读失败、已从 .bak 回退：在自检里亮出来
        for note in list(store.FALLBACK_NOTES):
            add("fallback", "数据回退", "bad", note)

        self._json({"ok": True, "items": items})

    def _api_fonts(self):
        """本机已安装字体列表（设置里挑写作 / 阅读字体用）；结果缓存 7 天。"""
        cache_p = os.path.join(app_dir(), "data", "fonts-cache.json")
        try:
            with open(cache_p, "r", encoding="utf-8") as f:
                c = json.load(f)
            if (isinstance(c, dict) and isinstance(c.get("fonts"), list) and c["fonts"]
                    and time.time() - float(c.get("at") or 0) < 7 * 24 * 3600):
                self._json({"ok": True, "fonts": c["fonts"],
                            "scanned": bool(c.get("scanned")), "cached": True})
                return
        except Exception as exc:
            _swallow("_api_fonts", exc)
        fonts, scanned = _scan_system_fonts()
        try:
            os.makedirs(os.path.dirname(cache_p), exist_ok=True)
            with open(cache_p, "w", encoding="utf-8") as f:
                json.dump({"at": time.time(), "fonts": fonts, "scanned": scanned},
                          f, ensure_ascii=False)
        except Exception as exc:
            _swallow("_api_fonts", exc)
        self._json({"ok": True, "fonts": fonts, "scanned": scanned, "cached": False})

    def _api_settings_get(self):
        p = os.path.join(app_dir(), "data", "settings.json")
        data, _ = store.load_json_fallback(p, "settings.json", lambda d: isinstance(d, dict))
        self._json({"ok": True, "settings": data if isinstance(data, dict) else {}})

    def _api_audio(self):
        """把音乐目录里的音频流式返回给前端 <audio>。

        MCI 播不了 flac / ogg，这两类交给 WebView2（Chromium）自带的解码，
        需要支持 Range 请求，否则 <audio> 拖进度条会失效。
        """
        qs = parse_qs(urlparse(self.path).query)
        path = (qs.get("path") or [""])[0]
        if not path or not os.path.isfile(path):
            self._json({"ok": False, "error": "找不到音频文件"}, 404)
            return

        root = os.path.normcase(os.path.abspath(music_dir()))
        target = os.path.normcase(os.path.abspath(path))
        if not target.startswith(root):
            self._json({"ok": False, "error": "只能播放放在音乐目录里的音频哦"}, 403)
            return

        ext = os.path.splitext(path)[1].lower()
        if ext not in MUSIC_EXTS:
            self._json({"ok": False, "error": "这个音频格式暂时不支持"}, 400)
            return

        ctype = {
            ".mp3": "audio/mpeg", ".wav": "audio/wav", ".flac": "audio/flac",
            ".ogg": "audio/ogg", ".wma": "audio/x-ms-wma",
            ".mid": "audio/midi", ".midi": "audio/midi",
        }.get(ext, "application/octet-stream")

        try:
            size = os.path.getsize(path)
        except Exception:
            self._json({"ok": False, "error": "没能读到文件大小"}, 500)
            return

        start, end, partial = 0, size - 1, False
        rng = self.headers.get("Range") or ""
        m = re.match(r"bytes=(\d*)-(\d*)$", rng.strip())
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                start = int(m.group(1))
                if m.group(2):
                    end = min(int(m.group(2)), size - 1)
            else:                                   # bytes=-N：取末尾 N 字节
                start = max(0, size - int(m.group(2)))
            if start > end or start >= size:
                self.send_response(416)
                self.send_header("Content-Range", "bytes */%d" % size)
                self.end_headers()
                return
            partial = True

        length = end - start + 1
        self.send_response(206 if partial else 200)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        if partial:
            self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
        self.end_headers()
        try:
            with open(path, "rb") as f:
                f.seek(start)
                left = length
                while left > 0:
                    chunk = f.read(min(65536, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except Exception:
            pass                                  # 客户端断开是常态，不吵

    def _api_music_prefs_get(self):
        """音乐播放偏好（上次听到哪首 / 模式 / 音量 / 位置）。

        独立存 data/music_prefs.json：不依赖 WebView2 的 localStorage
        （private_mode 或换机器都不会丢），也方便排查。
        """
        p = os.path.join(app_dir(), "data", "music_prefs.json")
        data = {}
        try:
            with open(p, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            data = {}
        self._json({"ok": True, "prefs": data if isinstance(data, dict) else {}})

    @write_locked
    def _api_music_prefs_set(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        prefs = payload.get("prefs")
        if not isinstance(prefs, dict):
            self._json({"ok": False, "error": "prefs 必须是对象"}, 400)
            return
        try:
            p = os.path.join(app_dir(), "data", "music_prefs.json")
            os.makedirs(os.path.dirname(p), exist_ok=True)
            tmp = p + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(prefs, f, ensure_ascii=False, indent=2)
            os.replace(tmp, p)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "prefs": prefs})
