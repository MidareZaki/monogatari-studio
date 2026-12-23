# -*- coding: utf-8 -*-
"""自定义配色主题接口：读取 / 保存 / 删除 / 导入 —— ThemeRoutes（路由 mixin，从 app.py 按域拆出）。

方法体里直接引用 app.py 的模块级名字（常量 / 辅助函数 / 导入的模块）。
app.py 在导入这些路由模块后会调用 _inject_route_globals() 把这些名字注入本模块 globals，
所以这里不需要（也不能）import app —— app.py 通常是作为 __main__ 运行的。

数据文件：data/themes.json —— {"version": 1, "themes": {"custom-xxx": {...}}}
每条自定义主题：{ id, name, dark, base, seeds, vars, updatedAt }
  vars 是前端派生的完整 CSS 变量表（白名单键 + 安全值校验后才落盘）。
"""

import json
import os
import re
import time

from store import write_locked

THEMES_MAX = 60            # 自定义主题数量上限
THEME_NAME_MAX = 24        # 主题名称最大字数

# 允许写入的 CSS 变量（与 web/css/01-base.css 的主题变量一一对应）
THEME_VAR_KEYS = {
    "--bg", "--text", "--sub", "--line", "--line-strong", "--hover",
    "--accent", "--accent-h", "--accent-soft", "--on-accent", "--ok", "--warn", "--danger",
    "--face", "--face-2", "--face-3", "--glass-tint", "--shadow", "--shadow-sm",
    "--pub-ball-bg", "--pub-ball-ink", "--pub-ball-glow",
    "--paper-a", "--paper-b", "--paper-glow", "--paper-ink", "--paper-ink-sub",
    "--paper-line", "--paper-border",
}

_THEME_ID_RX = re.compile(r"^custom-[a-z0-9][a-z0-9_-]{0,55}$")
_THEME_BASE_RX = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
_THEME_VAL_RX = re.compile(r"^[#(),.%A-Za-z0-9\s\-]{1,96}$")
_THEME_COLOR_RX = re.compile(r"^#[0-9a-fA-F]{6}$")
_THEME_SEED_KEYS = ("bg", "text", "sub", "accent", "ok", "warn", "danger", "pubBall", "paperA")


def _themes_path():
    return os.path.join(app_dir(), "data", "themes.json")


def _themes_doc():
    """读 data/themes.json；损坏时回退 .bak。返回规范化的 {version, themes}。"""
    p = _themes_path()
    doc, _ = store.load_json_fallback(p, "themes.json", lambda d: isinstance(d, dict))
    themes = doc.get("themes") if isinstance(doc, dict) and isinstance(doc.get("themes"), dict) else {}
    return {"version": 1, "themes": dict(themes)}


def _themes_write(doc):
    p = _themes_path()
    os.makedirs(os.path.dirname(p), exist_ok=True)
    if os.path.exists(p):
        make_backup(p)            # 写前留一份 .bak，损坏时可回退
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=2)
    os.replace(tmp, p)


def _clean_theme_vars(vars_obj):
    """只保留白名单里的 CSS 变量，值也做安全字符校验（防注入 / 防样式逃逸）。"""
    out = {}
    if not isinstance(vars_obj, dict):
        return out
    for k, v in vars_obj.items():
        if not isinstance(k, str) or k not in THEME_VAR_KEYS or not isinstance(v, str):
            continue
        v = v.strip()
        if not v or not _THEME_VAL_RX.match(v):
            continue
        out[k] = v
    return out


def _clean_theme_seeds(seeds):
    out = {}
    if not isinstance(seeds, dict):
        return out
    for k in _THEME_SEED_KEYS:
        v = seeds.get(k)
        if isinstance(v, str) and _THEME_COLOR_RX.match(v.strip()):
            out[k] = v.strip().lower()
    return out


def _new_theme_id(themes):
    """生成不与现有主题冲突的 custom-<毫秒36进制>。"""
    base = "custom-" + format(int(time.time() * 1000), "x")
    tid = base
    n = 1
    while tid in themes:
        n += 1
        tid = "%s-%d" % (base, n)
    return tid


def _theme_record(src, tid, name, dark, base, seeds, vars_):
    return {
        "id": tid,
        "name": name,
        "dark": dark,
        "base": base,
        "seeds": _clean_theme_seeds(seeds),
        "vars": vars_,
        "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }


class ThemeRoutes:
    """自定义配色主题：读写 data/themes.json"""

    def _api_themes_get(self):
        self._json({"ok": True, "themes": _themes_doc()["themes"]})

    @write_locked
    def _api_themes_set(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        if not isinstance(payload, dict):
            self._json({"ok": False, "error": "请求体必须是对象"}, 400)
            return
        src = payload.get("theme") if isinstance(payload.get("theme"), dict) else payload
        name = str(src.get("name") or "").strip()[:THEME_NAME_MAX] or "自定义主题"
        dark = bool(src.get("dark", True))
        base = str(src.get("base") or "").strip()
        if base and not _THEME_BASE_RX.match(base):
            base = ""
        tid = str(src.get("id") or "").strip()
        if tid and not _THEME_ID_RX.match(tid):
            self._json({"ok": False, "error": "主题 id 不合法"}, 400)
            return

        vars_ = _clean_theme_vars(src.get("vars"))
        missing = [k for k in ("--bg", "--text", "--accent") if k not in vars_]
        if missing:
            self._json({"ok": False, "error": "配色缺少基础颜色：" + "、".join(missing)}, 400)
            return

        doc = _themes_doc()
        themes = doc["themes"]
        if tid:
            # 只允许覆盖已有的自定义主题（不能拿 id 去动内置主题）
            if tid not in themes:
                self._json({"ok": False, "error": "没有这套自定义主题（请用新建）"}, 404)
                return
        else:
            if len(themes) >= THEMES_MAX:
                self._json({"ok": False, "error": "自定义主题最多 %d 套，先删掉几套吧" % THEMES_MAX}, 400)
                return
            tid = _new_theme_id(themes)

        themes[tid] = _theme_record(src, tid, name, dark, base, src.get("seeds"), vars_)
        try:
            _themes_write(doc)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "id": tid, "theme": themes[tid]})

    @write_locked
    def _api_themes_delete(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        tid = str((payload if isinstance(payload, dict) else {}).get("id") or "").strip()
        if not _THEME_ID_RX.match(tid):
            self._json({"ok": False, "error": "主题 id 不合法"}, 400)
            return
        doc = _themes_doc()
        themes = doc["themes"]
        if tid not in themes:
            self._json({"ok": False, "error": "这套主题已经不存在了"}, 404)
            return
        del themes[tid]
        try:
            _themes_write(doc)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "id": tid})

    @write_locked
    def _api_themes_import(self):
        """导入自定义主题（{"themes": {id: {...}}} 或 {"theme": {...}}），逐条校验后合并。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        if not isinstance(payload, dict):
            self._json({"ok": False, "error": "请求体必须是对象"}, 400)
            return
        incoming = payload.get("themes")
        if not isinstance(incoming, dict):
            single = payload.get("theme")
            incoming = ({str(single.get("id") or "x"): single} if isinstance(single, dict) else {})
        doc = _themes_doc()
        themes = doc["themes"]
        added = 0
        skipped = 0
        for key, src in incoming.items():
            if not isinstance(src, dict):
                skipped += 1
                continue
            vars_ = _clean_theme_vars(src.get("vars"))
            if any(k not in vars_ for k in ("--bg", "--text", "--accent")):
                skipped += 1
                continue
            raw_id = str(src.get("id") or key or "").strip()
            tid = raw_id if _THEME_ID_RX.match(raw_id) and raw_id in themes else ""
            if not tid:
                # 新增（含带了新 id 的）都受 60 条上限约束
                if len(themes) >= THEMES_MAX:
                    skipped += 1
                    continue
                tid = raw_id if _THEME_ID_RX.match(raw_id) else _new_theme_id(themes)
            name = str(src.get("name") or "").strip()[:THEME_NAME_MAX] or "自定义主题"
            base = str(src.get("base") or "").strip()
            if base and not _THEME_BASE_RX.match(base):
                base = ""
            themes[tid] = _theme_record(src, tid, name, bool(src.get("dark", True)), base, src.get("seeds"), vars_)
            added += 1
        try:
            _themes_write(doc)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "added": added, "skipped": skipped, "themes": themes})
