# -*- coding: utf-8 -*-
"""连载项目（卷/章/回收站/绑定）+ 导出 —— ProjectRoutes（路由 mixin，从 app.py 按域拆出）。

方法体里直接引用 app.py 的模块级名字（常量 / 辅助函数 / 导入的模块）。
app.py 在导入这些路由模块后会调用 _inject_route_globals() 把这些名字注入本模块 globals，
所以这里不需要（也不能）import app —— app.py 通常是作为 __main__ 运行的。
"""

from store import WRITE_LOCK, load_json_fallback, safe_win_name, write_locked


def _export_divider_style():
    """读设置里的分割线样式（导出纯文本时把这一行变成 ——————样式————————）。"""
    try:
        p = os.path.join(app_dir(), "data", "settings.json")
        data, _ = load_json_fallback(p, "settings.json", lambda d: isinstance(d, dict))
        style = str((data or {}).get("dividerStyle") or "").strip()
        return style or "★   ★   ★"
    except Exception:
        return "★   ★   ★"


def _export_divider_text(text):
    style = _export_divider_style()
    if not style:
        return text
    changed = False
    out = []
    for line in text.split("\n"):
        if line.strip() == style:
            out.append("————————" + style + "————————")
            changed = True
        else:
            out.append(line)
    return "\n".join(out) if changed else text


class ProjectRoutes:
    """连载项目（卷/章/回收站/绑定）+ 导出"""

    def _api_project_cover(self):
        """返回连载项目封面图；没有就 404，前端回落到文字封面。"""
        qs = parse_qs(urlparse(self.path).query)
        d = (qs.get("dir") or [""])[0]
        if not d:
            self._json({"ok": False, "error": "缺少项目目录"}, 400)
            return
        try:
            meta, _ = self._project_meta(d)
        except Exception:
            meta = None
        name = (meta or {}).get("cover") or ""
        if not name or "/" in name or "\\" in name or ".." in name:
            self._json({"ok": False, "error": "没有封面"}, 404)
            return
        p = os.path.join(covers_dir(), name)
        if not os.path.isfile(p):
            self._json({"ok": False, "error": "没有封面"}, 404)
            return
        ctype = {
            ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
            ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif",
        }
        try:
            with open(p, "rb") as f:
                data = f.read()
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self.send_response(200)
        self.send_header("Content-Type", ctype.get(os.path.splitext(name)[1].lower(),
                                                   "application/octet-stream"))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    @write_locked
    def _api_project_cover_set(self):
        """设置 / 清除连载项目封面：src 为空表示恢复默认文字封面。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        src = (payload.get("src") or "").strip().strip('"')
        meta, pj = None, None
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            base = project_cover_name(d)
            for ext in COVER_EXTS:
                old = os.path.join(covers_dir(), base + ext)
                if os.path.isfile(old):
                    try:
                        os.remove(old)
                    except OSError:
                        pass
            if not src:
                meta.pop("cover", None)
                self._save_meta(meta, pj)
                self._json({"ok": True, "cover": ""})
                return
            if not os.path.isfile(src):
                self._json({"ok": False, "error": "找不到图片：%s" % src}, 404)
                return
            ext = os.path.splitext(src)[1].lower()
            if ext not in COVER_EXTS:
                self._json({"ok": False, "error": "只支持 jpg / png / webp / gif"}, 400)
                return
            dst = os.path.join(covers_dir(), base + ext)
            shutil.copy2(src, dst)
            meta["cover"] = os.path.basename(dst)
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "cover": meta["cover"]})

    def _api_projects(self):
        root = PROJECTS_ROOT
        items = []
        try:
            os.makedirs(root, exist_ok=True)
            for name in sorted(os.listdir(root)):
                d = os.path.join(root, name)
                pj = os.path.join(d, "project.json")
                if not os.path.isdir(d) or not os.path.isfile(pj):
                    continue
                try:
                    with open(pj, "r", encoding="utf-8") as f:
                        meta = json.load(f)
                except Exception:
                    meta = {}
                chaps = meta.get("chapters") or []
                items.append({
                    "dir": d,
                    "title": meta.get("title") or name,
                    "chapters": len(chaps),
                    "done": sum(1 for c in chaps if int(c.get("chars") or 0) > 0),
                    "chars": sum(int(c.get("chars") or 0) for c in chaps),
                    "cover": meta.get("cover") or "",
                    "loreWorkId": meta.get("loreWorkId") or "",
                    "updated": meta.get("updated") or meta.get("created") or "",
                })
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "root": root, "items": items})

    @write_locked
    def _api_project_create(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        title = (payload.get("title") or "").strip() or "未命名新书"
        raw_goal = payload.get("goal")
        try:
            goal = 3000 if raw_goal is None or raw_goal == "" else int(raw_goal)
        except (TypeError, ValueError):
            goal = 3000
        safe = safe_win_name(re.sub(r"\s+", "_", title), "新项目", 40)
        d = os.path.join(PROJECTS_ROOT, safe)
        n = 2
        while os.path.exists(d):
            d = os.path.join(PROJECTS_ROOT, "%s_%d" % (safe, n))
            n += 1
        try:
            os.makedirs(os.path.join(d, "章节"), exist_ok=True)
            meta = {
                "title": title,
                "created": time.strftime("%Y-%m-%d %H:%M:%S"),
                "updated": time.strftime("%Y-%m-%d %H:%M:%S"),
                "goal": goal,
                "loreWorkId": str(payload.get("loreWorkId") or ""),
                "chapters": [{"name": "第一章", "file": "001 第一章.txt", "chars": 0}],
            }
            with open(os.path.join(d, "project.json"), "w", encoding="utf-8") as f:
                json.dump(meta, f, ensure_ascii=False, indent=2)
            atomic_write(os.path.join(d, "章节", "001 第一章.txt"), "", "utf-8-sig", "\r\n")
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "dir": d, "project": meta})

    def _api_project(self):
        qs = parse_qs(urlparse(self.path).query)
        d = self._validate_project_dir((qs.get("dir") or [""])[0])
        pj = os.path.join(d, "project.json") if d else ""
        if not d or not os.path.isfile(pj):
            self._json({"ok": False, "error": "不是项目目录"}, 404)
            return
        try:
            with open(pj, "r", encoding="utf-8") as f:
                meta = json.load(f)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        chaps = meta.get("chapters") or []
        raw_i = (qs.get("i") or [""])[0]
        last = meta.get("lastIndex")
        try:
            i = int(raw_i) if raw_i != "" else (int(last) if last is not None else -1)
        except (TypeError, ValueError):
            i = -1
        text, title = "", ""
        if chaps:
            if i < 0:
                i = len(chaps) - 1          # 负数表示「最后一章」
            i = max(0, min(i, len(chaps) - 1))
            title = chaps[i]["name"]
            fp = os.path.join(d, "章节", chaps[i]["file"])
            if os.path.isfile(fp):
                text, _, _ = read_text(fp)
        self._json({
            "ok": True, "dir": d, "project": meta, "index": i,
            "title": title, "text": text,
            "chapters": [c["name"] for c in chaps],
            "volumes": [c.get("volume") or "" for c in chaps],
            "files": [c.get("file") or "" for c in chaps],
            "styles": (chaps[i].get("styles") or []) if chaps else [],
        })

    @write_locked
    def _api_project_bind(self):
        """把连载项目绑定到一部设定作品（loreWorkId 空串 = 解除绑定）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        meta, pj = self._project_meta(d)
        if meta is None:
            self._json({"ok": False, "error": "不是项目目录"}, 404)
            return
        meta["loreWorkId"] = str(payload.get("loreWorkId") or "").strip()[:80]
        try:
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "loreWorkId": meta["loreWorkId"]})

    def _api_project_chapter(self):
        with WRITE_LOCK:
            return self._api_project_chapter_impl()

    def _api_project_chapter_impl(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        text = payload.get("text")
        if text is None:
            self._json({"ok": False, "error": "缺少 text"}, 400)
            return
        pj = os.path.join(d, "project.json") if d else ""
        if not d or not os.path.isfile(pj):
            self._json({"ok": False, "error": "不是项目目录"}, 404)
            return
        try:
            with open(pj, "r", encoding="utf-8") as f:
                meta = json.load(f)
            chaps = meta.get("chapters") or []
            if not chaps:
                self._json({"ok": False, "error": "这个项目里还没有章节"}, 400)
                return
            i = max(0, min(int(payload.get("index") or 0), len(chaps) - 1))
            fp = os.path.join(d, "章节", chaps[i]["file"])
            prev_chars = int(chaps[i].get("chars") or 0)
            atomic_write(fp, text, "utf-8-sig", "\r\n")
            chaps[i]["chars"] = count_chars(text)
            if "styles" in payload and isinstance(payload.get("styles"), list):
                clean = []
                for it in payload.get("styles")[:4000]:
                    if not isinstance(it, dict):
                        continue
                    k = str(it.get("k") or "")
                    if k not in ("b", "i", "u", "c", "f", "h", "q", "v", "l"):
                        continue
                    try:
                        f = int(it.get("f"))
                        t = int(it.get("t"))
                    except (TypeError, ValueError):
                        continue
                    if f < 0 or t <= f:
                        continue
                    v = str(it.get("v") or "")[:60] if k in ("c", "f", "h") else 1
                    clean.append({"f": f, "t": t, "k": k, "v": v})
                chaps[i]["styles"] = clean
            if _stats_include_serial():
                # 统计 key 用稳定的章节文件名（按下标，删章/调序后当日字数会错位）
                stats_add(d + "#" + chaps[i]["file"], chaps[i]["chars"], prev_chars)
            meta["chapters"] = chaps
            meta["lastIndex"] = i            # 记住最后编辑的章节
            meta["updated"] = time.strftime("%Y-%m-%d %H:%M:%S")
            tmp = pj + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(meta, f, ensure_ascii=False, indent=2)
            os.replace(tmp, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "chars": chaps[i]["chars"], "time": time.strftime("%H:%M:%S")})

    def _validate_project_dir(self, d):
        """校验项目目录必须位于 PROJECTS_ROOT 之下，防止路径越界。"""
        d = (d or "").strip()
        if not d:
            return None
        root = os.path.normcase(os.path.abspath(PROJECTS_ROOT))
        target = os.path.normcase(os.path.abspath(d))
        if target == root or not target.startswith(root + os.sep):
            return None
        return os.path.abspath(d)

    def _project_meta(self, d):
        safe_d = self._validate_project_dir(d)
        pj = os.path.join(safe_d, "project.json") if safe_d else ""
        if not safe_d or not os.path.isfile(pj):
            return None, None
        with open(pj, "r", encoding="utf-8") as f:
            return json.load(f), pj

    def _save_meta(self, meta, pj):
        meta["updated"] = time.strftime("%Y-%m-%d %H:%M:%S")
        tmp = pj + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(meta, f, ensure_ascii=False, indent=2)
        os.replace(tmp, pj)

    @write_locked
    def _api_project_append(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        name = (payload.get("name") or "").strip()
        explicit_volume = "volume" in payload     # 显式传 "" 才是「未分卷」
        volume = (payload.get("volume") or "").strip()
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            # 没指定卷时，并进「最后一个有名字的卷」：
            # 跳过未分卷的章节（项目里历史遗留的未分卷不该把新章节也拖进去）
            if not explicit_volume and chaps:
                volume = ""
                for c in reversed(chaps):
                    v = (c.get("volume") or "").strip()
                    if v:
                        volume = v
                        break
            n = len(chaps) + 1
            title = name or ("第%d章" % n)
            fn = "%03d %s.txt" % (n, safe_win_name(title, "未命名章节", 60))
            os.makedirs(os.path.join(d, "章节"), exist_ok=True)
            atomic_write(os.path.join(d, "章节", fn), "", "utf-8-sig", "\r\n")
            chaps.append({"name": title, "volume": volume, "file": fn, "chars": 0})
            meta["chapters"] = chaps
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "index": len(chaps) - 1, "title": title,
                    "chapters": [c["name"] for c in chaps],
                    "volumes": [c.get("volume") or "" for c in chaps]})

    @write_locked
    def _api_project_rename(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        name = (payload.get("name") or "").strip()
        if not name:
            self._json({"ok": False, "error": "名称不能为空"}, 400)
            return
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            i = max(0, min(int(payload.get("index") or 0), len(chaps) - 1))
            chaps[i]["name"] = name          # 只改显示名，文件名保持不变
            meta["chapters"] = chaps
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "index": i, "title": name,
                    "chapters": [c["name"] for c in chaps],
                    "volumes": [c.get("volume") or "" for c in chaps]})

    @write_locked
    def _api_project_delete(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            if not chaps:
                self._json({"ok": False, "error": "这个项目里还没有章节"}, 400)
                return
            i = max(0, min(int(payload.get("index") or 0), len(chaps) - 1))
            src = os.path.join(d, "章节", chaps[i]["file"])
            recycle = os.path.join(d, "回收")
            os.makedirs(recycle, exist_ok=True)
            if os.path.isfile(src):
                stamp = time.strftime("%Y%m%d-%H%M%S")
                shutil.move(src, os.path.join(recycle, "%s_%s" % (stamp, chaps[i]["file"])))
            chaps.pop(i)
            meta["chapters"] = chaps
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "index": min(i, max(0, len(chaps) - 1)),
                    "chapters": [c["name"] for c in chaps],
                    "volumes": [c.get("volume") or "" for c in chaps]})

    @write_locked
    def _api_project_remove(self):
        """删掉整个连载项目（项目卡右键 → 删除项目）。只允许删项目库根目录下的项目。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = (payload.get("dir") or "").strip()
        try:
            if not d:
                self._json({"ok": False, "error": "缺少项目目录"}, 400)
                return
            root = os.path.normcase(os.path.abspath(PROJECTS_ROOT))
            target = os.path.normcase(os.path.abspath(d))
            if target == root or not target.startswith(root + os.sep):
                self._json({"ok": False, "error": "只能删除项目库里的项目"}, 400)
                return
            meta, _pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            shutil.rmtree(d)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True})

    def _api_project_trash(self):
        qs = parse_qs(urlparse(self.path).query)
        d = (qs.get("dir") or [""])[0]
        try:
            meta, _pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            recycle = os.path.join(d, "回收")
            items = []
            if os.path.isdir(recycle):
                for fn in sorted(os.listdir(recycle), reverse=True):
                    fp = os.path.join(recycle, fn)
                    if not os.path.isfile(fp):
                        continue
                    st = os.stat(fp)
                    stem = re.sub(r"^\d{8}-\d{6}_", "", fn)
                    stem = os.path.splitext(stem)[0]
                    title = re.sub(r"^\d{3}\s+", "", stem).strip() or stem or fn
                    items.append({
                        "file": fn,
                        "name": title,
                        "size": st.st_size,
                        "mtime": time.strftime("%Y-%m-%d %H:%M", time.localtime(st.st_mtime)),
                    })
            self._json({"ok": True, "items": items})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    @write_locked
    def _api_project_trash_restore(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        fn = payload.get("file") or ""
        if not fn or os.path.basename(fn) != fn or fn in (".", ".."):
            self._json({"ok": False, "error": "非法文件名"}, 400)
            return
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            src = os.path.join(d, "回收", fn)
            if not os.path.isfile(src):
                self._json({"ok": False, "error": "回收站里没找到这个文件"}, 404)
                return
            chaps = meta.get("chapters") or []
            volume = ""
            for c in reversed(chaps):
                v = (c.get("volume") or "").strip()
                if v:
                    volume = v
                    break
            stem = re.sub(r"^\d{8}-\d{6}_", "", fn)
            stem = os.path.splitext(stem)[0]
            title = re.sub(r"^\d{3}\s+", "", stem).strip() or stem or "恢复章节"
            ch_dir = os.path.join(d, "章节")
            os.makedirs(ch_dir, exist_ok=True)
            n = len(chaps) + 1
            safe_title = safe_win_name(title, "未命名章节", 60)
            new_fn = "%03d %s.txt" % (n, safe_title)
            dst = os.path.join(ch_dir, new_fn)
            dup = 2
            while os.path.exists(dst):
                new_fn = "%03d %s_%d.txt" % (n, safe_title, dup)
                dst = os.path.join(ch_dir, new_fn)
                dup += 1
            text, _enc, _nl = read_text(src)
            chars = len(re.sub(r"\s+", "", text))
            shutil.move(src, dst)
            chaps.append({"name": title, "volume": volume, "file": new_fn, "chars": chars})
            meta["chapters"] = chaps
            self._save_meta(meta, pj)
            self._json({"ok": True, "index": len(chaps) - 1,
                        "chapters": [c["name"] for c in chaps],
                        "volumes": [c.get("volume") or "" for c in chaps]})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    @write_locked
    def _api_project_trash_purge(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        fn = payload.get("file") or ""
        clear_all = bool(payload.get("all"))
        try:
            meta, _pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            recycle = os.path.join(d, "回收")
            if clear_all:
                if os.path.isdir(recycle):
                    for name in os.listdir(recycle):
                        fp = os.path.join(recycle, name)
                        if os.path.isfile(fp):
                            os.remove(fp)
            else:
                if not fn or os.path.basename(fn) != fn or fn in (".", ".."):
                    self._json({"ok": False, "error": "非法文件名"}, 400)
                    return
                fp = os.path.join(recycle, fn)
                if os.path.isfile(fp):
                    os.remove(fp)
            self._json({"ok": True})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    @write_locked
    def _api_project_move(self):
        """章节排序：delta 是相邻上下移，to 是拖拽后的绝对位置（先取出再插入）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            n = len(chaps)
            if not n:
                self._json({"ok": False, "error": "这个项目里还没有章节"}, 400)
                return
            i = int(payload.get("from") if payload.get("from") is not None
                    else payload.get("index") or 0)
            if not (0 <= i < n):
                self._json({"ok": False, "error": "章节序号越界"}, 400)
                return
            if payload.get("to") is not None:
                j = max(0, min(int(payload.get("to")), n - 1))
                if j != i:
                    chaps.insert(j, chaps.pop(i))
            else:
                delta = -1 if int(payload.get("delta") or -1) < 0 else 1
                j = i + delta
                if not (0 <= j < n):
                    self._json({"ok": False, "error": "已经在最边上了，挪不动啦"}, 400)
                    return
                chaps[i], chaps[j] = chaps[j], chaps[i]
            meta["chapters"] = chaps
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True, "index": j,
            "chapters": [c["name"] for c in chaps],
            "volumes": [c.get("volume") or "" for c in chaps],
        })

    @write_locked
    def _api_project_import(self):
        """把一个 txt 按章导入成项目：建目录、逐章落盘，原文件不改。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        path = payload.get("path") or ""
        ok, msg = import_path_ok(path)
        if not ok:
            self._json({"ok": False, "error": msg}, 400)
            return
        title = (payload.get("title") or "").strip() or \
            os.path.splitext(os.path.basename(path))[0]
        try:
            text, _enc, _nl = read_text(path)
            chaps_raw = split_chapters(text)          # 含「第X卷」标题
            safe = re.sub(r'[\\/:*?"<>|\s]+', "_", title)[:40] or "导入项目"
            d = os.path.join(PROJECTS_ROOT, safe)
            n = 2
            while os.path.exists(d):
                d = os.path.join(PROJECTS_ROOT, "%s_%d" % (safe, n))
                n += 1
            os.makedirs(os.path.join(d, "章节"), exist_ok=True)
            meta_chaps = []
            idx = 0
            cur_vol = ""
            for c in chaps_raw:
                body = text[c["start"]:c["end"]].strip()
                vol, name = split_title_vol(c["title"])
                if vol:
                    cur_vol = vol
                if not name:
                    # 纯卷标题行：去掉标题行后剩下的当「卷首」
                    lines = body.splitlines()
                    if lines and lines[0].strip() == c["title"]:
                        body = "\n".join(lines[1:]).strip()
                    if not body:
                        continue
                    name = "卷首"
                if not body:
                    continue
                idx += 1
                base = (cur_vol[:8] + " " + name) if cur_vol else name
                fn = "%03d %s.txt" % (idx, safe_win_name(base, "未命名章节", 60))
                atomic_write(os.path.join(d, "章节", fn), body + "\r\n", "utf-8-sig", "\r\n")
                meta_chaps.append({
                    "name": name,
                    "volume": cur_vol,
                    "file": fn,
                    "chars": count_chars(body),
                })
            meta = {
                "title": title,
                "source": path,
                "created": time.strftime("%Y-%m-%d %H:%M:%S"),
                "updated": time.strftime("%Y-%m-%d %H:%M:%S"),
                "goal": 3000,
                "chapters": meta_chaps,
            }
            tmp = os.path.join(d, "project.json.tmp")
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(meta, f, ensure_ascii=False, indent=2)
            os.replace(tmp, os.path.join(d, "project.json"))
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True,
            "dir": d,
            "title": title,
            "chapters": len(meta_chaps),
            "chars": sum(c["chars"] for c in meta_chaps),
        })

    def _api_export(self):
        """把项目（整本或某章）导出成 txt，落在 EXPORTS_ROOT。

        mode=overwrite 时写回调用方给的上次路径——必须仍是 EXPORTS_ROOT 内的
        .txt，避免这个接口被当成任意文件写入。
        """
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        one = payload.get("index")
        fmt = str(payload.get("format") or "txt").lower()
        if fmt not in ("txt", "md", "docx"):
            self._json({"ok": False, "error": "目前只支持导出 TXT / MD / DOCX"}, 400)
            return
        try:
            meta, _ = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            if not chaps:
                self._json({"ok": False, "error": "这个项目里还没有章节"}, 400)
                return
            if one is None:
                picked = list(enumerate(chaps))
                suffix = "全书"
            else:
                i = int(one)
                if i < 0:                       # -1 表示最后一章（与其他接口一致）
                    i = len(chaps) - 1
                else:
                    i = max(0, min(i, len(chaps) - 1))
                picked = [(i, chaps[i])]
                suffix = chaps[i]["name"]
            chaps = []
            for _, c in picked:
                fp = os.path.join(d, "章节", c["file"])
                text = ""
                if os.path.isfile(fp):
                    text, _, _ = read_text(fp)
                text = _export_divider_text(text)
                if text.strip():
                    chaps.append((c["name"], text))
            if not chaps:
                self._json({"ok": False, "error": "选中的章节还没写内容呢"}, 400)
                return
            body = ""
            if fmt == "md":
                parts = ["# " + (meta.get("title") or "未命名")]
                for name, text in chaps:
                    parts.append("## " + name + "\n\n" + text.strip())
                body = "\n\n".join(parts)
            elif fmt == "txt":
                parts = []
                for name, text in chaps:
                    parts.append(name + "\r\n\r\n" + text.strip())
                body = "\r\n\r\n\r\n".join(parts)
            os.makedirs(EXPORTS_ROOT, exist_ok=True)
            ext = ".docx" if fmt == "docx" else (".md" if fmt == "md" else ".txt")
            out = ""
            if payload.get("mode") == "overwrite":
                cand = (payload.get("path") or "").strip()
                if cand:
                    cand = os.path.abspath(cand)
                    root = os.path.normcase(os.path.abspath(EXPORTS_ROOT))
                    norm = os.path.normcase(cand)
                    if (norm.startswith(root + os.sep)
                            and cand.lower().endswith(ext)
                            and os.path.isdir(os.path.dirname(cand))):
                        out = cand
            overwritten = bool(out)
            if not out:
                safe = re.sub(r'[\\/:*?"<>|]+', "_", meta.get("title") or "导出")
                fn = "%s_%s_%s%s" % (safe, suffix, time.strftime("%Y%m%d-%H%M%S"), ext)
                out = os.path.join(EXPORTS_ROOT, re.sub(r'[\\/:*?"<>|]+', "_", fn))
            if fmt == "docx":
                write_docx(out, meta.get("title") or "未命名", chaps)
                chars = sum(count_chars(t) for _, t in chaps)
            elif fmt == "md":
                atomic_write(out, body, "utf-8", "\n")
                chars = count_chars(body)
            else:
                atomic_write(out, body, "utf-8-sig", "\r\n")
                chars = count_chars(body)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "path": out, "chars": chars,
                    "format": fmt, "overwritten": overwritten})

    def _api_export_epub(self):
        """把项目（整本或某章）导出成 EPUB，落在 EXPORTS_ROOT。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        one = payload.get("index")
        try:
            meta, _ = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            if not chaps:
                self._json({"ok": False, "error": "这个项目里还没有章节"}, 400)
                return
            if one is None:
                picked = list(enumerate(chaps))
                suffix = "全书"
            else:
                i = int(one)
                if i < 0:                       # -1 表示最后一章（与其他接口一致）
                    i = len(chaps) - 1
                else:
                    i = max(0, min(i, len(chaps) - 1))
                picked = [(i, chaps[i])]
                suffix = chaps[i]["name"]
            chapters = []
            for _, c in picked:
                fp = os.path.join(d, "章节", c["file"])
                text = ""
                if os.path.isfile(fp):
                    text, _, _ = read_text(fp)
                text = _export_divider_text(text)
                if text.strip():
                    chapters.append((c["name"], text))
            if not chapters:
                self._json({"ok": False, "error": "选中的章节还没写内容呢"}, 400)
                return
            if payload.get("loreAppendix"):
                try:
                    doc = _load_lore_doc()
                    wid = meta.get("loreWorkId") or doc.get("active") or ""
                    works = doc.get("works") or []
                    work = None
                    for w in works:
                        if w.get("id") == wid:
                            work = w
                            break
                    if work is None and works:
                        work = works[0]
                    if work:
                        lines = ["作品：" + str(work.get("name") or "未命名作品"), ""]
                        chars = work.get("characters") or []
                        if chars:
                            lines.append("【角色表】")
                            for c in chars:
                                bits = [str(c.get("name") or "未命名")]
                                for k, lab in (("role", "定位"), ("faction", "阵营"), ("alias", "别名")):
                                    if c.get(k):
                                        bits.append("%s：%s" % (lab, c.get(k)))
                                if c.get("traits"):
                                    bits.append("特点：" + str(c.get("traits"))[:80])
                                lines.append(" · ".join(bits))
                            lines.append("")
                        ents = work.get("entries") or []
                        if ents:
                            lines.append("【世界观设定】")
                            for e in ents:
                                lines.append("〔%s〕%s：%s" % (
                                    e.get("category") or "设定", e.get("title") or "未命名",
                                    str(e.get("content") or "")[:300].replace("\n", " ")))
                            lines.append("")
                        if len(lines) > 2:
                            chapters.append(("设定附录", "\n".join(lines)))
                except Exception as exc:
                    _swallow("_api_export_epub", exc)
            title = meta.get("title") or os.path.basename(os.path.abspath(d)) or "导出"
            author = meta.get("author") or default_author()
            safe = re.sub(r'[\\/:*?"<>|]+', "_", "%s_%s_%s"
                          % (title, suffix, time.strftime("%Y%m%d-%H%M%S")))[:110]
            os.makedirs(EXPORTS_ROOT, exist_ok=True)
            out = os.path.join(EXPORTS_ROOT, safe + ".epub")
            write_epub(out, title, author, chapters)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "path": out, "chapters": len(chapters),
                    "size": os.path.getsize(out)})

    def _api_export_image(self):
        """前端 canvas 画好的 PNG（dataURL）落盘，供「导出本章长图」。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        name = (payload.get("name") or "长图").strip() or "长图"
        data = payload.get("data") or ""
        head = "data:image/png;base64,"
        if not isinstance(data, str) or not data.startswith(head):
            self._json({"ok": False, "error": "只接受 PNG dataURL"}, 400)
            return
        try:
            raw = base64.b64decode(data[len(head):], validate=True)
        except Exception:
            self._json({"ok": False, "error": "dataURL 解码失败"}, 400)
            return
        if len(raw) > 48 * 1024 * 1024:
            self._json({"ok": False, "error": "图片太大了，上限是 48 MB"}, 400)
            return
        if raw[:8] != b"\x89PNG\r\n\x1a\n":
            self._json({"ok": False, "error": "内容不是 PNG"}, 400)
            return
        try:
            os.makedirs(EXPORTS_ROOT, exist_ok=True)
            safe = re.sub(r'[\\/:*?"<>|]+', "_", name)[:100]
            out = os.path.join(EXPORTS_ROOT, "%s_%s.png"
                               % (safe, time.strftime("%Y%m%d-%H%M%S")))
            n = 1
            while os.path.exists(out):
                out = os.path.join(EXPORTS_ROOT, "%s_%s-%d.png"
                                   % (safe, time.strftime("%Y%m%d-%H%M%S"), n))
                n += 1
            with open(out, "wb") as f:
                f.write(raw)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "path": out, "bytes": len(raw)})
