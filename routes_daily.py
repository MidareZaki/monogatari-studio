# -*- coding: utf-8 -*-
"""日常稿子：读 / 保存 / 另存为 / 历史 —— DailyRoutes（路由 mixin，从 app.py 按域拆出）。

方法体里直接引用 app.py 的模块级名字（常量 / 辅助函数 / 导入的模块）。
app.py 在导入这些路由模块后会调用 _inject_route_globals() 把这些名字注入本模块 globals，
所以这里不需要（也不能）import app —— app.py 通常是作为 __main__ 运行的。
"""

from store import WRITE_LOCK


class DailyRoutes:
    """日常稿子：读 / 保存 / 另存为 / 历史"""

    def _api_doc(self):
        qs = parse_qs(urlparse(self.path).query)
        path = (qs.get("path") or [MAIN_DOC])[0]
        if not path:
            self._json({"ok": False, "error": "还没指定要打开的文件"}, 400)
            return
        # 先校验白名单再看文件在不在，避免通过 404/403 的差异探测任意路径是否存在
        if not path_allowed(path):
            self._json({"ok": False, "error": "路径不在允许范围内"}, 403)
            return
        if not os.path.isfile(path):
            self._json({"ok": False, "error": "没找到这个文件：%s" % path}, 404)
            return
        try:
            text, enc, newline = read_text(path)
            st = os.stat(path)
            self._json({
                "ok": True,
                "path": path,
                "name": os.path.basename(path),
                "encoding": enc,
                "newline": "CRLF" if newline == "\r\n" else ("CR" if newline == "\r" else "LF"),
                "size": st.st_size,
                "mtime": time.strftime("%H:%M:%S", time.localtime(st.st_mtime)),
                "chars": len(text),
                "text": text,
            })
        except Exception as exc:                      # pragma: no cover - 兜底
            self._json({"ok": False, "error": str(exc)}, 500)

    def _api_save(self):
        with WRITE_LOCK:
            return self._api_save_impl()

    def _api_save_impl(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        path = payload.get("path") or MAIN_DOC
        text = payload.get("text")
        if text is None:
            self._json({"ok": False, "error": "没有收到要保存的正文内容"}, 400)
            return
        if not path_allowed(path):
            self._json({"ok": False, "error": "路径不在允许范围内：%s" % path}, 403)
            return
        try:
            enc = "utf-8-sig"
            newline = "\r\n"
            prev_chars = 0
            if os.path.isfile(path):
                cur, enc, newline = read_text(path)
                prev_chars = count_chars(cur)
                # 内容没变就不写：避免无意义地改 mtime、刷备份、动换行
                if cur == text:
                    st = os.stat(path)
                    stats_add(path, count_chars(text), prev_chars)   # 内容没变也要记基线，否则下次增加算不进去
                    self._json({
                        "ok": True,
                        "skipped": True,
                        "path": path,
                        "encoding": enc,
                        "size": st.st_size,
                        "chars": len(text),
                        "time": time.strftime("%H:%M:%S"),
                    })
                    return
                make_backup(path)
            atomic_write(path, text, enc, newline)
            stats_add(path, count_chars(text), prev_chars)
            st = os.stat(path)
            self._json({
                "ok": True,
                "path": path,
                "encoding": enc,
                "size": st.st_size,
                "chars": len(text),
                "time": time.strftime("%H:%M:%S"),
            })
        except Exception as exc:                      # pragma: no cover - 兜底
            self._json({"ok": False, "error": str(exc)}, 500)

    def _api_saveas(self):
        with WRITE_LOCK:
            return self._api_saveas_impl()

    def _api_saveas_impl(self):
        """另存为：写到用户选定的绝对路径。

        与 /api/save 的区别：这里不受 ALLOW_ROOTS 限制（位置由系统保存对话框
        确认过），但仍要求绝对路径、父目录已存在、扩展名是文本，且只放行这一个
        文件——写成功后它才进入本次运行的放行集合，后续 Ctrl+S 才能写回。
        """
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        raw = (payload.get("path") or "").strip().strip('"')
        text = payload.get("text")
        if not raw:
            self._json({"ok": False, "error": "请先选一个保存路径"}, 400)
            return
        if text is None:
            self._json({"ok": False, "error": "没有收到要保存的正文内容"}, 400)
            return
        path = os.path.abspath(os.path.expanduser(raw))
        if os.path.splitext(path)[1].lower() not in (".txt", ".md", ".markdown"):
            self._json({"ok": False, "error": "只能另存为 .txt 或 .md 文件"}, 400)
            return
        parent = os.path.dirname(path)
        if not os.path.isdir(parent):
            self._json({"ok": False, "error": "目录不存在：%s" % parent}, 400)
            return
        if os.path.isdir(path):
            self._json({"ok": False, "error": "这个位置是文件夹，不能直接覆盖"}, 400)
            return
        try:
            prev_chars = count_chars(read_text(path)[0]) if os.path.isfile(path) else 0
            if os.path.isfile(path):
                make_backup(path)
            atomic_write(path, text, "utf-8-sig", "\r\n")
            EXTRA_ALLOWED.add(os.path.normcase(path))
            stats_add(path, count_chars(text), prev_chars)
            st = os.stat(path)
            self._json({
                "ok": True,
                "path": path,
                "name": os.path.basename(path),
                "size": st.st_size,
                "chars": len(text),
                "time": time.strftime("%H:%M:%S"),
            })
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    def _api_history(self):
        """列出快照：data/backups 下的 .bak，按文件名（含时间戳）倒序。

        数据 JSON（settings / library / lore / stats 等）的容错备份也放在
        data/backups（名字形如 <file>.json.<stamp>.bak），它们不是稿件历史，
        这里要排除掉，否则历史列表会被设置/设定的备份挤满。
        """
        try:
            d = backup_dir()
            items = []
            for fn in os.listdir(d):
                if not fn.endswith(".bak"):
                    continue
                if any(fn.startswith(pfx) for pfx in DATA_JSON_BACKUP_PREFIXES):
                    continue
                p = os.path.join(d, fn)
                try:
                    st = os.stat(p)
                except OSError:
                    continue
                items.append({
                    "name": fn,
                    "size": st.st_size,
                    "mtime": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(st.st_mtime)),
                })
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        items.sort(key=lambda it: it["name"], reverse=True)
        self._json({"ok": True, "dir": d, "total": len(items), "items": items[:100]})

    def _api_history_content(self):
        """按文件名读一份快照（只允许 data/backups 里的 .bak，挡路径穿越）。"""
        qs = parse_qs(urlparse(self.path).query)
        name = (qs.get("name") or [""])[0]
        if (not name or not name.endswith(".bak")
                or "/" in name or "\\" in name or ".." in name):
            self._json({"ok": False, "error": "非法快照名"}, 400)
            return
        p = os.path.join(backup_dir(), name)
        if not os.path.isfile(p):
            self._json({"ok": False, "error": "找不到快照"}, 404)
            return
        try:
            text, enc, _ = read_text(p)
            self._json({
                "ok": True, "name": name, "encoding": enc,
                "chars": len(text), "text": text,
            })
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
