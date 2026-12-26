# -*- coding: utf-8 -*-
"""设定（多作品 / 角色 / 词条 / 大纲 / 导出导入） —— LoreRoutes（路由 mixin，从 app.py 按域拆出）。

方法体里直接引用 app.py 的模块级名字（常量 / 辅助函数 / 导入的模块）。
app.py 在导入这些路由模块后会调用 _inject_route_globals() 把这些名字注入本模块 globals，
所以这里不需要（也不能）import app —— app.py 通常是作为 __main__ 运行的。
"""

import uuid

from store import safe_win_name, write_locked


class LoreRoutes:
    """设定（多作品 / 角色 / 词条 / 大纲 / 导出导入）"""

    def _api_lore_appearances(self):
        qs = parse_qs(urlparse(self.path).query)
        q = (qs.get("name") or [""])[0].strip()
        res = self._scan_all_sources(q, with_lore=False)
        total = sum(len(res[k]) for k in ("library", "projects", "daily"))
        self._json({"ok": True, "q": q, "total": total,
                    "library": res["library"], "projects": res["projects"], "daily": res["daily"]})

    def _lore_path(self):
        return os.path.join(app_dir(), "data", "lore.json")

    def _lore_work(self, src=None, wid=None, name=None):
        """规范化一本作品的数据结构（兼容缺字段/旧结构）。"""
        w = src if isinstance(src, dict) else {}
        out = {
            "id": str(w.get("id") or wid or ("w_" + uuid.uuid4().hex[:10])),
            "name": str(w.get("name") or name or "未命名作品")[:60],
            "updated": str(w.get("updated") or ""),
            "outlineText": str(w.get("outlineText") or ""),
        }
        for k in ("characters", "entries", "outlines", "relations", "trash", "snapshots", "ideas"):
            out[k] = w.get(k) if isinstance(w.get(k), list) else []
        if isinstance(w.get("chronicle"), dict):
            out["chronicle"] = w["chronicle"]          # 剧情时间线（纪年 + 独立时间点），整体透传
        if isinstance(w.get("worldMaps"), list):
            out["worldMaps"] = w["worldMaps"]          # 世界地图（多图、地标、路线、势力、图章），整体透传
        return out

    def _lore_default(self):
        w = self._lore_work(wid="w_default", name="我的第一部作品")
        return {"v": 2, "active": w["id"], "updated": "", "works": [w]}

    def _lore_load(self):
        p = self._lore_path()
        if not os.path.isfile(p):
            return self._lore_default()
        try:
            # 主文件损坏（半截 / 非法 JSON）时回退 data/backups 最新 .bak
            data, _ = store.load_json_fallback(p, "lore.json", lambda d: isinstance(d, dict))
            if not isinstance(data, dict):
                return self._lore_default()
            if isinstance(data.get("works"), list):
                works = [self._lore_work(w) for w in data["works"] if isinstance(w, dict)]
                if not works:
                    return self._lore_default()
                ids = [w["id"] for w in works]
                active = str(data.get("active") or "")
                if active not in ids:
                    active = ids[0]
                return {"v": 2, "active": active, "updated": str(data.get("updated") or ""),
                        "works": works}
            # v1 旧单本数据：自动迁移成第一本作品（不丢内容，下次保存写回 v2）
            if any(isinstance(data.get(k), list) for k in ("characters", "entries", "outlines", "relations")):
                w = self._lore_work(data, wid="w_default", name="我的第一部作品")
                return {"v": 2, "active": w["id"], "updated": str(data.get("updated") or ""),
                        "works": [w]}
            return self._lore_default()
        except Exception:
            return self._lore_default()

    def _lore_save(self, data):
        p = self._lore_path()
        os.makedirs(os.path.dirname(p), exist_ok=True)
        if os.path.exists(p):
            make_backup(p)                # 写前留一份 .bak，损坏时可回退
        works = []
        if isinstance(data, dict) and isinstance(data.get("works"), list):
            for w in data["works"]:
                if isinstance(w, dict):
                    works.append(self._lore_work(w))
        elif isinstance(data, dict) and any(isinstance(data.get(k), list)
                                            for k in ("characters", "entries", "outlines", "relations")):
            works.append(self._lore_work(data))
        if not works:
            works = [self._lore_work(wid="w_default", name="我的第一部作品")]
        # 作品 id 去重（复制 / 导入撞 id 时重新分配）
        seen = set()
        for w in works:
            if w["id"] in seen:
                w["id"] = "w_" + uuid.uuid4().hex[:10]
            seen.add(w["id"])
        ids = [w["id"] for w in works]
        active = str(data.get("active") or "") if isinstance(data, dict) else ""
        if active not in ids:
            active = ids[0]
        now = time.strftime("%Y-%m-%d %H:%M:%S")
        for w in works:
            w["updated"] = now
        out = {"v": 2, "active": active, "updated": now, "works": works}
        tmp = p + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=2)
        os.replace(tmp, p)
        return out

    def _api_lore_get(self):
        self._json({"ok": True, "lore": self._lore_load()})

    @write_locked
    def _api_lore_set(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        try:
            lore = payload.get("lore") if isinstance(payload.get("lore"), dict) else payload
            saved = self._lore_save(lore)
            self._json({"ok": True, "lore": saved})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    def _api_lore_export(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        fmt = (payload.get("format") or "json").lower()
        doc = self._lore_load()
        work = None
        for w in doc["works"]:
            if w["id"] == doc["active"]:
                work = w
                break
        if work is None:
            work = doc["works"][0]
        stamp = time.strftime("%Y%m%d-%H%M%S")
        safe_name = safe_win_name(work.get("name") or "设定", "设定", 40)
        try:
            os.makedirs(EXPORTS_ROOT, exist_ok=True)
            if fmt == "md":
                fn = "%s_设定集大纲合集_%s.md" % (safe_name, stamp)
                dst = os.path.join(EXPORTS_ROOT, fn)
                lines = ["# %s · 设定集 · 角色卡 · 大纲合集" % (work.get("name") or "未命名作品"), "",
                         "> 导出时间：%s" % time.strftime("%Y-%m-%d %H:%M:%S"), ""]
                lines.append("## 一、角色卡（%d）" % len(work["characters"]))
                lines.append("")
                for c in work["characters"]:
                    name = c.get("name") or "未命名角色"
                    alias = ("（别名：%s）" % c.get("alias")) if c.get("alias") else ""
                    lines.append("### %s%s" % (name, alias))
                    meta = [x for x in [c.get("role"), c.get("faction")] if x]
                    if meta:
                        lines.append("- **身份 / 阵营**：%s" % " · ".join(meta))
                    if c.get("tags"):
                        tags = c["tags"] if isinstance(c["tags"], list) else [str(c["tags"])]
                        lines.append("- **标签**：%s" % "、".join(tags))
                    if c.get("traits"):
                        lines.append("- **萌点 / 特征**：%s" % c["traits"])
                    if c.get("catchphrase"):
                        lines.append("- **口癖 / 台词**：%s" % c["catchphrase"])
                    if c.get("summary"):
                        lines.append("- **简介**：%s" % c["summary"])
                    if c.get("relations"):
                        lines.append("- **人际关系**：%s" % c["relations"])
                    if c.get("notes"):
                        lines.append("")
                        lines.append(str(c["notes"]))
                    if c.get("hiddenNotes"):
                        lines.append("")
                        lines.append("**隐藏设定**：%s" % str(c["hiddenNotes"]))
                    lines.append("")
                lines.append("## 二、世界观设定（%d）" % len(work["entries"]))
                lines.append("")
                for e in work["entries"]:
                    cat = ("[%s] " % e.get("category")) if e.get("category") else ""
                    src = "私设" if e.get("sourceType") == "fanon" else "原作考据"
                    lines.append("### %s%s（%s）" % (cat, e.get("title") or "未命名设定", src))
                    if e.get("tags"):
                        tags = e["tags"] if isinstance(e["tags"], list) else [str(e["tags"])]
                        lines.append("- **标签**：%s" % "、".join(tags))
                    if e.get("content"):
                        lines.append("")
                        lines.append(str(e["content"]))
                    lines.append("")
                if work.get("outlineText"):
                    lines.append("## 三、总纲正文")
                    lines.append("")
                    lines.append(str(work["outlineText"]))
                    lines.append("")
                lines.append("## 大纲与伏笔备忘（%d）" % len(work["outlines"]))
                lines.append("")
                for o in work["outlines"]:
                    vol = ("%s · " % o.get("volume")) if o.get("volume") else ""
                    lines.append("### %s%s" % (vol, o.get("title") or "未命名节点"))
                    if o.get("foreshadow"):
                        mark = "已回收" if o.get("resolved") else "未回收"
                        lines.append("- **伏笔（%s）**：%s" % (mark, o["foreshadow"]))
                    if o.get("notes"):
                        lines.append("")
                        lines.append(str(o["notes"]))
                    lines.append("")
                atomic_write(dst, "\n".join(lines), "utf-8-sig", "\r\n")
            else:
                fn = "%s_设定同步包_%s.json" % (safe_name, stamp)
                dst = os.path.join(EXPORTS_ROOT, fn)
                bundle = {
                    "type": "wuyu-lore-work-pack",
                    "v": 2,
                    "exportedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
                    "work": work,
                }
                atomic_write(dst, json.dumps(bundle, ensure_ascii=False, indent=2), "utf-8", "\n")
            self._json({"ok": True, "path": dst, "name": fn})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    @write_locked
    def _api_lore_import(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        mode = (payload.get("mode") or "merge").lower()
        raw = payload.get("data")
        if isinstance(raw, str):
            try:
                raw = json.loads(raw)
            except Exception:
                self._json({"ok": False, "error": "同步包不是合法 JSON"}, 400)
                return
        if not isinstance(raw, dict):
            self._json({"ok": False, "error": "这个同步包的格式不太对，没法导入"}, 400)
            return
        work_in = raw.get("work") if isinstance(raw.get("work"), dict) else raw
        if isinstance(work_in.get("works"), list):
            # 整份 v2 文档：取 active 或第一本
            wl = work_in["works"]
            pick = None
            for w in wl:
                if isinstance(w, dict) and w.get("id") == work_in.get("active"):
                    pick = w
                    break
            if pick is None and wl and isinstance(wl[0], dict):
                pick = wl[0]
            work_in = pick or {}
        if isinstance(raw.get("lore"), dict) and not isinstance(work_in.get("characters"), list):
            work_in = raw["lore"]
        try:
            doc = self._lore_load()
            cur = None
            for w in doc["works"]:
                if w["id"] == doc["active"]:
                    cur = w
                    break
            if cur is None:
                cur = doc["works"][0]
                doc["active"] = cur["id"]
            if mode == "new":
                name = str(work_in.get("name") or "导入的作品").strip()[:60] or "导入的作品"
                nw = self._lore_work(work_in, wid="w_" + uuid.uuid4().hex[:10], name=name)
                nw["id"] = "w_" + uuid.uuid4().hex[:10]
                nw["updated"] = ""
                doc["works"].append(nw)
                doc["active"] = nw["id"]
                saved = self._lore_save(doc)
            elif mode == "replace":
                incoming = self._lore_work(work_in, wid=cur["id"], name=cur.get("name") or "未命名作品")
                incoming["id"] = cur["id"]
                if work_in.get("name"):
                    incoming["name"] = str(work_in.get("name"))[:60]
                for i, w in enumerate(doc["works"]):
                    if w["id"] == cur["id"]:
                        doc["works"][i] = incoming
                        break
                saved = self._lore_save(doc)
            else:
                for k in ("characters", "entries", "outlines", "relations"):
                    inc_list = work_in.get(k)
                    if not isinstance(inc_list, list):
                        continue
                    by_id = {}
                    order = []
                    for item in cur[k]:
                        if isinstance(item, dict) and item.get("id"):
                            by_id[item["id"]] = item
                            order.append(item["id"])
                    for item in inc_list:
                        if not isinstance(item, dict):
                            continue
                        iid = item.get("id") or ("%s_%s" % (k[0], uuid.uuid4().hex[:10]))
                        item["id"] = iid
                        if iid not in by_id:
                            order.append(iid)
                        by_id[iid] = item
                    cur[k] = [by_id[i] for i in order]
                saved = self._lore_save(doc)
            self._json({"ok": True, "lore": saved})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
