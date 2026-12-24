# -*- coding: utf-8 -*-
"""书库 / 阅读 / 书内搜索 / 全局搜索 / 封面 —— LibraryRoutes（路由 mixin，从 app.py 按域拆出）。

方法体里直接引用 app.py 的模块级名字（常量 / 辅助函数 / 导入的模块）。
app.py 在导入这些路由模块后会调用 _inject_route_globals() 把这些名字注入本模块 globals，
所以这里不需要（也不能）import app —— app.py 通常是作为 __main__ 运行的。
"""

from store import write_locked


class LibraryRoutes:
    """书库 / 阅读 / 书内搜索 / 全局搜索 / 封面"""

    def _api_library(self):
        lib = load_library()
        books = []
        for b in lib["books"]:
            p = b.get("path", "")
            is_epub = (b.get("format") == "epub") or p.lower().endswith(".epub")
            books.append({
                "id": b.get("id") or book_id(p),
                "path": p,
                "format": "epub" if is_epub else "txt",
                "author": b.get("author") or "",
                "epub_cover": b.get("epub_cover") or "",
                "title": b.get("title") or os.path.basename(p),
                "chapters": b.get("chapters", 0),
                "chars": b.get("chars", 0),
                "exists": os.path.isfile(p),
                "mtime": int(os.path.getmtime(p)) if os.path.isfile(p) else 0,
                "favorite": bool(b.get("favorite")) or ("喜欢" in book_tags(b)),
                "tags": book_tags(b),
                "note": b.get("note") or "",
                "cover": b.get("cover") or "",
                "progress": b.get("progress") or {"chap": 0, "ratio": 0},
                "bookmarks": b.get("bookmarks") or [],
            })
        self._json({"ok": True, "books": books})

    def _api_library_search(self):
        """书库正文搜索：返回上下文与所属章节。

        只读 library.json 里登记过的书。书多时不可能一次扫完，所以：
        - 当前正在读的书最先扫，命中排在最前（一组）；其余按文件修改时间从新到旧（另一组）；
        - limit 是每组上限：当前书最多 limit 条，其他书合计最多 limit 条，合并后当前书在前；
        - 单次最多 2 秒 / 192 MB / 5000 条命中（当前书总会扫完，超时只挡住后面的书）；
        - 返回 scanned / books（前端据此告诉用户「还有多少本没扫」）和 curTotal / otherTotal（两组各自命中数）。
        """
        qs = parse_qs(urlparse(self.path).query)
        q = (qs.get("q") or [""])[0].strip()
        if not q:
            self._json({"ok": True, "q": "", "total": 0, "truncated": False,
                        "books": 0, "scanned": 0, "items": []})
            return
        try:
            limit = max(1, min(200, int((qs.get("limit") or ["60"])[0])))
        except ValueError:
            limit = 60
        raw_cur = (qs.get("current") or [""])[0].strip()
        cur_key = os.path.normcase(os.path.abspath(raw_cur)) if raw_cur else ""

        entries = []
        for b in load_library()["books"]:
            p = b.get("path") or ""
            if not p or not os.path.isfile(p):
                continue
            try:
                st = os.stat(p)
            except OSError:
                continue
            key = os.path.normcase(os.path.abspath(p))
            entries.append({
                "book": b,
                "path": p,
                "size": st.st_size,
                "mtime": st.st_mtime_ns,
                "cur": bool(cur_key) and key == cur_key,
            })
        # 当前书优先；其余最近修改的优先，保证「刚读过的」一定被覆盖到
        entries.sort(key=lambda e: (0 if e["cur"] else 1, -e["mtime"]))

        needle = q.lower()
        qlen = len(q)
        cur_items = []
        other_items = []                    # 当前书一组在前，其他书一组在后，每组最多 limit 条
        cur_total = 0
        other_total = 0
        scanned = 0
        truncated = False
        scan_budget = 192 * 1024 * 1024
        deadline = time.time() + 2.0

        def emit(e, it):
            nonlocal cur_total, other_total
            if e["cur"]:
                cur_total += 1
                if len(cur_items) < limit:
                    cur_items.append(it)
            else:
                other_total += 1
                if len(other_items) < limit:
                    other_items.append(it)

        for e in entries:
            if scan_budget <= 0 or (cur_total + other_total) >= 5000:
                truncated = True
                break
            # 2 秒预算只限制「其他书」：正在读的那本再大也要扫完
            if not e["cur"] and time.time() > deadline:
                truncated = True
                break
            p = e["path"]
            if p.lower().endswith(".epub"):
                scan_budget -= e["size"]
                try:
                    edata = epub_lib.load_epub(p)
                except Exception:
                    continue
                scanned += 1
                bmeta = e["book"]
                for ci, ch in enumerate(edata["chapters"]):
                    ctext = ch["text"]
                    low = ctext.lower()
                    pos = low.find(needle)
                    while pos >= 0:
                        pre = re.sub(r"\s+", " ", ctext[max(0, pos - 34):pos]).strip()
                        post = re.sub(r"\s+", " ", ctext[pos + qlen:pos + qlen + 34]).strip()
                        emit(e, {
                            "id": bmeta.get("id") or book_id(p),
                            "path": p,
                            "title": bmeta.get("title") or os.path.basename(p),
                            "index": ci,
                            "chapter": ch["title"],
                            "before": pre,
                            "hit": ctext[pos:pos + qlen],
                            "after": post,
                            "cur": e["cur"],
                        })
                        if cur_total + other_total >= 5000:
                            truncated = True
                            break
                        pos = low.find(needle, pos + max(1, qlen))
                    if cur_total + other_total >= 5000:
                        break
                continue
            try:
                if e["cur"]:
                    book = load_book_cached(p)      # 正在读的那本直接吃缓存
                    text, chaps = book["text"], book["chaps"]
                else:
                    text, _, _ = read_text(p)
                    chaps = book_chapters(text)
            except Exception:
                continue
            scan_budget -= e["size"]
            scanned += 1
            low = text.lower()
            starts = [c["start"] for c in chaps]
            pos = low.find(needle)
            while pos >= 0:
                # 二分找命中所在章（chaps 按 start 升序）
                lo, hi = 0, len(starts) - 1
                ci = 0
                while lo <= hi:
                    mid = (lo + hi) // 2
                    if starts[mid] <= pos:
                        ci = mid
                        lo = mid + 1
                    else:
                        hi = mid - 1
                pre = re.sub(r"\s+", " ", text[max(0, pos - 34):pos]).strip()
                post = re.sub(r"\s+", " ", text[pos + qlen:pos + qlen + 34]).strip()
                b = e["book"]
                emit(e, {
                    "id": b.get("id") or book_id(p),
                    "path": p,
                    "title": b.get("title") or os.path.basename(p),
                    "index": ci,
                    "chapter": chaps[ci]["title"] if chaps else "",
                    "before": pre,
                    "hit": text[pos:pos + qlen],
                    "after": post,
                    "cur": e["cur"],
                })
                if cur_total + other_total >= 5000:
                    truncated = True
                    break
                pos = low.find(needle, pos + max(1, qlen))
        self._json({"ok": True, "q": q, "total": cur_total + other_total, "truncated": truncated,
                    "books": len(entries), "scanned": scanned,
                    "curTotal": cur_total, "otherTotal": other_total,
                    "items": cur_items + other_items})

    @write_locked
    def _api_import(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        path = payload.get("path") or ""
        ok, msg = import_path_ok(path)
        if not ok:
            self._json({"ok": False, "error": msg}, 400)
            return
        ext = os.path.splitext(path)[1].lower()
        if ext in EPUB_EXTS:
            try:
                edata = epub_lib.load_epub(path)
            except epub_lib.EpubError as exc:
                self._json({"ok": False, "error": str(exc)}, 400)
                return
            except Exception as exc:
                self._json({"ok": False, "error": "解析 EPUB 失败：%s" % exc}, 500)
                return
            bid = book_id(path)
            lib = load_library()
            entry = {
                "id": bid,
                "path": path,
                "title": edata["title"] or os.path.splitext(os.path.basename(path))[0],
                "author": edata["author"],
                "format": "epub",
                "encoding": "",
                "newline": "",
                "chapters": len(edata["chapters"]),
                "chars": edata["chars"],
                "epub_cover": edata.get("cover_href") or "",
                "progress": {"chap": 0, "ratio": 0},
                "bookmarks": [],
            }
            for i, b in enumerate(lib["books"]):
                if b.get("id") == bid or b.get("path") == path:
                    entry["progress"] = b.get("progress") or entry["progress"]
                    entry["bookmarks"] = b.get("bookmarks") or []
                    if b.get("favorite"):
                        entry["favorite"] = True
                    if b.get("cover"):
                        entry["cover"] = b["cover"]
                    if b.get("tags"):
                        entry["tags"] = b["tags"]
                    if b.get("note"):
                        entry["note"] = b["note"]
                    lib["books"][i] = entry
                    break
            else:
                lib["books"].insert(0, entry)
            save_library(lib)
            self._json({"ok": True, "book": entry,
                        "titles": [c["title"] for c in edata["chapters"]]})
            return
        try:
            text, enc, newline = read_text(path)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        chaps = book_chapters(text)
        bid = book_id(path)
        lib = load_library()
        entry = {
            "id": bid,
            "path": path,
            "title": os.path.splitext(os.path.basename(path))[0],
            "encoding": enc,
            "newline": "CRLF" if newline == "\r\n" else ("CR" if newline == "\r" else "LF"),
            "chapters": len(chaps),
            "chars": count_chars(text),
            "progress": {"chap": 0, "ratio": 0},
            "bookmarks": [],
        }
        for i, b in enumerate(lib["books"]):
            if b.get("id") == bid or b.get("path") == path:
                entry["progress"] = b.get("progress") or entry["progress"]
                entry["bookmarks"] = b.get("bookmarks") or []
                if b.get("favorite"):
                    entry["favorite"] = True
                if b.get("cover"):
                    entry["cover"] = b["cover"]
                if b.get("tags"):
                    entry["tags"] = b["tags"]
                if b.get("note"):
                    entry["note"] = b["note"]
                lib["books"][i] = entry
                break
        else:
            lib["books"].insert(0, entry)
        save_library(lib)
        self._json({"ok": True, "book": entry, "titles": [c["title"] for c in chaps]})

    def _scan_all_sources(self, q, with_lore=True):
        return search_sources(q, with_lore, PROJECTS_ROOT, MAIN_DOC)

    def _api_globalsearch(self):
        qs = parse_qs(urlparse(self.path).query)
        q = (qs.get("q") or [""])[0].strip()
        res = self._scan_all_sources(q, with_lore=True)
        total = sum(len(res[k]) for k in ("library", "projects", "daily", "lore"))
        self._json({"ok": True, "q": q, "total": total,
                    "library": res["library"], "projects": res["projects"],
                    "daily": res["daily"], "lore": res["lore"]})

    def _api_epub(self):
        """EPUB 阅读：返回书籍元数据、目录、全部章节标题与指定章节的净化 HTML。"""
        qs = parse_qs(urlparse(self.path).query)
        path = (qs.get("path") or [""])[0]
        if not path or not os.path.isfile(path):
            self._json({"ok": False, "error": "找不到文件"}, 404)
            return
        if not path_allowed(path) and not book_registered(path):
            self._json({"ok": False, "error": "路径不在允许范围内"}, 403)
            return
        try:
            edata = epub_lib.load_epub(path)
        except epub_lib.EpubError as exc:
            self._json({"ok": False, "error": str(exc)}, 400)
            return
        except Exception as exc:
            self._json({"ok": False, "error": "解析 EPUB 失败：%s" % exc}, 500)
            return
        try:
            i = int((qs.get("i") or ["0"])[0])
        except ValueError:
            i = 0
        ch = epub_lib.chapter(edata, i)
        cover_url = ""
        if edata.get("cover_href"):
            cover_url = ("/api/epub/asset?path=" + quote(path, safe="") +
                         "&href=" + quote(edata["cover_href"], safe=""))
        self._json({
            "ok": True,
            "path": path,
            "format": "epub",
            "book_title": edata["title"],
            "author": edata["author"],
            "language": edata["language"],
            "publisher": edata["publisher"],
            "description": edata["description"],
            "cover": cover_url,
            "toc": edata["toc"],
            "titles": [c["title"] for c in edata["chapters"]],
            "chapters": len(edata["chapters"]),
            "chars": edata["chars"],
            "index": ch["index"],
            "title": ch["title"],
            "chapter_title": ch["title"],
            "chapter_html": ch["html"],
            "chapter_text": ch["text"],
            "chapter_chars": ch["chars"],
            "text": ch["text"],
        })

    def _api_epub_asset(self):
        """返回 EPUB 内的图片/封面字节（只允许图片扩展名，防路径穿越）。"""
        qs = parse_qs(urlparse(self.path).query)
        path = (qs.get("path") or [""])[0]
        href = (qs.get("href") or [""])[0]
        if not path or not os.path.isfile(path):
            self._json({"ok": False, "error": "找不到文件"}, 404)
            return
        if not path_allowed(path) and not book_registered(path):
            self._json({"ok": False, "error": "路径不在允许范围内"}, 403)
            return
        try:
            data, ctype = epub_lib.get_asset(path, href)
        except epub_lib.EpubError as exc:
            self._json({"ok": False, "error": str(exc)}, 404)
            return
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "max-age=3600")
        self.end_headers()
        self.wfile.write(data)

    def _api_book(self):
        qs = parse_qs(urlparse(self.path).query)
        path = (qs.get("path") or [""])[0]
        if not path or not os.path.isfile(path):
            self._json({"ok": False, "error": "找不到文件"}, 404)
            return
        # 白名单内的文件，或者书库里登记过的书（导入允许任意位置）
        if not path_allowed(path) and not book_registered(path):
            self._json({"ok": False, "error": "路径不在允许范围内"}, 403)
            return
        if path.lower().endswith(".epub"):
            try:
                edata = epub_lib.load_epub(path)
            except epub_lib.EpubError as exc:
                self._json({"ok": False, "error": str(exc)}, 400)
                return
            try:
                ei = int((qs.get("i") or ["0"])[0])
            except ValueError:
                ei = 0
            ech = epub_lib.chapter(edata, ei)
            self._json({
                "ok": True, "path": path, "encoding": "utf-8",
                "titles": [c["title"] for c in edata["chapters"]],
                "index": ech["index"], "title": ech["title"],
                "chars": edata["chars"], "chapter_chars": ech["chars"],
                "text": ech["text"], "html": ech["html"],
            })
            return
        try:
            book = load_book_cached(path)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        text = book["text"]
        chaps = book["chaps"]
        try:
            i = int((qs.get("i") or ["0"])[0])
        except ValueError:
            i = 0
        i = max(0, min(i, len(chaps) - 1))
        c = chaps[i]
        self._json({
            "ok": True,
            "path": path,
            "encoding": book["enc"],
            "titles": [x["title"] for x in chaps],
            "index": i,
            "title": c["title"],
            "chars": book["chars"],
            "text": text[c["start"]:c["end"]],
        })


    def _api_readhistory(self):
        """阅读历史：最近读过的 30 本（存在 library.json 的 readHistory 里）。"""
        lib = load_library()
        items = []
        for it in (lib.get("readHistory") or []):
            if isinstance(it, dict) and it.get("path"):
                items.append(it)
        self._json({"ok": True, "items": items[:30]})

    @write_locked
    def _api_readhistory_post(self):
        """记一笔阅读历史：同一本书只在最前面保留一条，最多 30 条。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        if payload.get("clear"):
            try:
                lib = load_library()
                lib["readHistory"] = []
                save_library(lib)
            except Exception as exc:
                self._json({"ok": False, "error": str(exc)}, 500)
                return
            self._json({"ok": True})
            return
        path = str(payload.get("path") or "")
        if not path:
            self._json({"ok": False, "error": "缺少 path"}, 400)
            return
        try:
            lib = load_library()
            hist = [x for x in (lib.get("readHistory") or [])
                    if isinstance(x, dict) and x.get("path") != path]
            hist.insert(0, {
                "path": path,
                "id": str(payload.get("id") or ""),
                "title": str(payload.get("title") or "")[:200],
                "chap": max(0, int(payload.get("chap") or 0)),
                "chapName": str(payload.get("chapName") or "")[:200],
                "chaps": max(0, int(payload.get("chaps") or 0)),
                "ratio": max(0.0, min(1.0, float(payload.get("ratio") or 0))),
                "time": int(payload.get("time") or 0) or int(time.time() * 1000),
            })
            lib["readHistory"] = hist[:30]
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True})

    @write_locked
    def _api_progress(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        path = payload.get("path") or ""
        lib = load_library()
        for b in lib["books"]:
            if b.get("path") == path:
                if "chap" in payload:
                    b["progress"] = {
                        "chap": int(payload.get("chap") or 0),
                        "ratio": float(payload.get("ratio") or 0),
                    }
                if "bookmarks" in payload and isinstance(payload["bookmarks"], list):
                    b["bookmarks"] = [str(x) for x in payload["bookmarks"]][:200]
                save_library(lib)
                self._json({"ok": True})
                return
        self._json({"ok": False, "error": "书库里没找到这本书"}, 404)

    def _library_hit(self, lib, payload):
        """按 id 找书；id 缺失时按 path 兜底。"""
        ident = str(payload.get("id") or "")
        path = payload.get("path") or ""
        for b in lib["books"]:
            bid = b.get("id") or book_id(b.get("path", ""))
            if ident and bid == ident:
                return b
            if path and b.get("path") == path:
                return b
        return None

    @write_locked
    def _api_library_rename(self):
        """改书库里的显示名；不重命名磁盘上的 txt（原文件保持原样）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        title = (payload.get("title") or "").strip()
        if not title:
            self._json({"ok": False, "error": "书名不能为空"}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        hit["title"] = title[:80]
        try:
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True,
            "id": hit.get("id") or book_id(hit.get("path", "")),
            "title": hit["title"],
            "path": hit.get("path", ""),
        })

    @write_locked
    def _api_library_delete(self):
        """把书移出书库列表。只删登记项，磁盘上的 txt 原样保留。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        lib["books"] = [b for b in lib["books"] if b is not hit]
        try:
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True,
            "title": hit.get("title") or os.path.basename(hit.get("path", "")),
            "path": hit.get("path", ""),
            "left": len(lib["books"]),
        })

    def _api_cover(self):
        """返回书卡封面图片；没有就 404，前端回落到文字封面。"""
        qs = parse_qs(urlparse(self.path).query)
        bid = (qs.get("id") or [""])[0]
        if not bid or "/" in bid or "\\" in bid or ".." in bid:
            self._json({"ok": False, "error": "非法书目"}, 400)
            return
        ctype = {
            ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
            ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif",
        }
        d = covers_dir()
        for ext in COVER_EXTS:
            p = os.path.join(d, bid + ext)
            if not os.path.isfile(p):
                continue
            try:
                with open(p, "rb") as f:
                    data = f.read()
            except Exception:
                break
            self.send_response(200)
            self.send_header("Content-Type", ctype.get(ext, "application/octet-stream"))
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
            return
        self._json({"ok": False, "error": "没有封面"}, 404)

    @write_locked
    def _api_library_tags(self):
        """覆盖一本书的标签；含「喜欢」时同步维护 favorite 字段（兼容旧数据）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        raw = payload.get("tags")
        if not isinstance(raw, list):
            self._json({"ok": False, "error": "tags 必须是数组"}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        clean = []
        for t in raw:
            s = str(t).strip()[:16]
            if s and s not in clean:
                clean.append(s)
        clean = clean[:8]
        hit["tags"] = clean
        if "喜欢" in clean:
            hit["favorite"] = True
        else:
            hit.pop("favorite", None)
        try:
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True,
            "id": hit.get("id") or book_id(hit.get("path", "")),
            "title": hit.get("title") or os.path.basename(hit.get("path", "")),
            "tags": clean,
        })

    @write_locked
    def _api_library_note(self):
        """保存一本书的批注（空字符串表示清除）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        note = str(payload.get("note") or "").strip()[:1000]
        if note:
            hit["note"] = note
        else:
            hit.pop("note", None)
        try:
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "note": note})

    @write_locked
    def _api_library_favorite(self):
        """喜欢 / 取消喜欢一本书（只写书库登记，不动文件）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        fav = bool(payload.get("favorite"))
        if fav:
            hit["favorite"] = True
        else:
            hit.pop("favorite", None)
            # 书库按 tags 里的「喜欢」分组/标 ♥：取消收藏要一起摘掉，否则界面还挂着喜欢
            if isinstance(hit.get("tags"), list) and "喜欢" in hit["tags"]:
                hit["tags"] = [t for t in hit["tags"] if t != "喜欢"]
        try:
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True,
            "id": hit.get("id") or book_id(hit.get("path", "")),
            "title": hit.get("title") or os.path.basename(hit.get("path", "")),
            "favorite": fav,
        })

    @write_locked
    def _api_library_cover(self):
        """设置 / 清除书卡封面：src 为空表示恢复默认文字封面。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        src = (payload.get("src") or "").strip().strip('"')
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        bid = hit.get("id") or book_id(hit.get("path", ""))
        d = covers_dir()

        def clear_old():
            for ext in COVER_EXTS:
                p = os.path.join(d, bid + ext)
                if os.path.isfile(p):
                    try:
                        os.remove(p)
                    except OSError:
                        pass

        try:
            if not src:
                clear_old()
                hit.pop("cover", None)
                save_library(lib)
                self._json({"ok": True, "cover": ""})
                return
            if not os.path.isfile(src):
                self._json({"ok": False, "error": "找不到图片：%s" % src}, 404)
                return
            ext = os.path.splitext(src)[1].lower()
            if ext not in COVER_EXTS:
                self._json({"ok": False, "error": "只支持 jpg / png / webp / gif"}, 400)
                return
            clear_old()
            dst = os.path.join(d, bid + ext)
            shutil.copy2(src, dst)
            hit["cover"] = os.path.basename(dst)
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "cover": hit["cover"]})
