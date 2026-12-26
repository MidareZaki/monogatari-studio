# -*- coding: utf-8 -*-
"""store.py —— 数据层。

只负责「数据存在哪、怎么读写」，不关心 HTTP、窗口、MCI。
app.py 启动时把日志函数注入进来（set_logger），这里是纯数据逻辑。

包含：
- 路径：程序目录、data、backups、covers
- 书库：library.json 的读写、迁移、标签、书 id
- 分章：章节/卷标题的切分
- 统计：stats.json 的读写与当日净增
- 文件：编码探测、原子写、正文缓存
- 备份：快照生成与轮转
"""
import functools
import hashlib
import json
import os
import re
import shutil
import sys
import threading
import time

ENCODINGS = ("utf-8-sig", "utf-8", "gb18030")
LIB_VERSION = 2          # library.json 的结构版本；改动结构时加 1 并写迁移

_WIN_RESERVED = frozenset(
    ["con", "prn", "aux", "nul"]
    + ["com%d" % i for i in range(1, 10)]
    + ["lpt%d" % i for i in range(1, 10)]
)


def safe_win_name(text, fallback="未命名", maxlen=60):
    """用户输入 → Windows 上安全的文件名片段（去非法字符/控制符、尾随点空格、保留设备名）。"""
    name = re.sub(r'[\\/:*?"<>|\x00-\x1f\x7f]+', "_", str(text or "")).strip()
    name = name.rstrip(". ").strip()
    if not name:
        name = fallback
    if name.split(".")[0].lower() in _WIN_RESERVED:
        name = "_" + name
    return name[:maxlen] or fallback

# 章节标题：第X章/节/回/卷、序章、楔子、尾声、后记
CHAPTER_RE = re.compile(
    r"^[ \t]*(第[0-9零一二三四五六七八九十百千万两]{1,9}[章节回卷][^\n]{0,40}"
    r"|序章[^\n]{0,40}|楔子[^\n]{0,40}|尾声[^\n]{0,40}|后记[^\n]{0,40})[ \t]*$",
    re.M,
)

# 卷标题（项目导入时先按卷切，再在卷内按章切）
VOLUME_RE = re.compile(
    r"^[ \t]*(第[0-9零一二三四五六七八九十百千万两]{1,9}卷[^\n]{0,40})[ \t]*$",
    re.M,
)

# 卷内分章：不含「卷」，避免把卷标题又当成一章
CHAPTER_RE_NOVOL = re.compile(
    r"^[ \t]*(第[0-9零一二三四五六七八九十百千万两]{1,9}[章节回][^\n]{0,40}"
    r"|序章[^\n]{0,40}|楔子[^\n]{0,40}|尾声[^\n]{0,40}|后记[^\n]{0,40}"
    r"|间章[^\n]{0,40})[ \t]*$",
    re.M,
)

CHAPTER_IN_LINE = re.compile(
    r"(第[0-9零一二三四五六七八九十百千万两]{1,9}[章节回][^\n]{0,40}"
    r"|序章[^\n]{0,40}|楔子[^\n]{0,40}|尾声[^\n]{0,40}|后记[^\n]{0,40}|间章[^\n]{0,40})"
)

BACKUP_KEEP_PER_FILE = 20      # 同一个文件只留最近 20 份
BACKUP_KEEP_TOTAL = 300        # 整个 backups 目录的总上限

# 日志函数：默认吞掉；app.py 启动时用 set_logger 换成 _boot_log
_log = lambda _msg: None  # noqa: E731


def set_logger(fn):
    global _log
    _log = fn


# --------------------------------------------------------------------------- #
# 路径
# --------------------------------------------------------------------------- #
def app_dir():
    """程序目录（打包后是 exe 所在目录，源码运行时是脚本目录）。"""
    if getattr(sys, "frozen", False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


def backup_dir():
    d = os.path.join(app_dir(), "data", "backups")
    os.makedirs(d, exist_ok=True)
    return d


def lib_file():
    """书库登记文件（导入过的 txt 列表 + 阅读进度 + 书签）。"""
    return os.path.join(app_dir(), "data", "library.json")


def covers_dir():
    """书卡自定义封面：按书目 id 命名，一张书一个文件。"""
    d = os.path.join(app_dir(), "data", "covers")
    os.makedirs(d, exist_ok=True)
    return d


def project_cover_name(d):
    """连载项目封面的文件名前缀（按项目目录路径取短哈希）。"""
    h = hashlib.sha1(os.path.normcase(os.path.abspath(d)).encode("utf-8")).hexdigest()[:12]
    return "proj-" + h


# --------------------------------------------------------------------------- #
# 书库
# --------------------------------------------------------------------------- #
def book_id(path):
    return hashlib.sha1(os.path.abspath(path).lower().encode("utf-8")).hexdigest()[:10]


def book_tags(b):
    """一本书的标签列表；旧数据里的 favorite 视为「喜欢」标签。"""
    tags = b.get("tags")
    out = []
    if isinstance(tags, list):
        for t in tags:
            s = str(t).strip()
            if s and s not in out:
                out.append(s)
    if b.get("favorite") and "喜欢" not in out:
        out.insert(0, "喜欢")
    return out


def save_library(lib):
    p = lib_file()
    os.makedirs(os.path.dirname(p), exist_ok=True)
    if os.path.exists(p):
        make_backup(p)            # 写前留一份 .bak，损坏时可回退
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(lib, f, ensure_ascii=False, indent=2)
    os.replace(tmp, p)


def migrate_library(data):
    """把 library.json 升级到当前版本，需要时原地写回。

    v1：只有 books；「喜欢」用 favorite 布尔字段
    v2：加顶层 v 字段；喜欢同步进 tags（favorite 保留兼容，读取时由 book_tags 合并）
    """
    if not isinstance(data, dict):
        return {"v": LIB_VERSION, "books": []}
    if not isinstance(data.get("books"), list):
        data["books"] = []

    raw = data.get("v")
    try:
        v = int(raw) if raw is not None else 1
    except (TypeError, ValueError):
        v = 1

    changed = False
    if v < 2:
        # v1 → v2：把 favorite 迁移成「喜欢」标签
        for b in data["books"]:
            if not isinstance(b, dict):
                continue
            if b.get("favorite") and "喜欢" not in (b.get("tags") or []):
                tags = list(b.get("tags") or [])
                tags.insert(0, "喜欢")
                b["tags"] = tags
                changed = True
        v = 2
        changed = True

    data["v"] = v
    if changed:
        try:
            save_library(data)
            _log("library.json 已升级到 v%d" % v)
        except Exception as exc:
            _log("library.json 升级写回失败: %s" % exc)
    return data


def load_library():
    data, _ = load_json_fallback(
        lib_file(), "library.json",
        lambda d: isinstance(d, dict) and isinstance(d.get("books"), list))
    if isinstance(data, dict) and isinstance(data.get("books"), list):
        return migrate_library(data)
    return {"v": LIB_VERSION, "books": [], "readHistory": []}


def book_registered(path):
    """该路径是否是书库里登记过的书。

    导入允许任意位置的 txt（不在写入白名单内），所以读章节时不能只认白名单，
    否则导入到别处的书就读不出来；但也不能完全不校验，否则等于开放任意文件读取。
    """
    try:
        target = os.path.normcase(os.path.abspath(path))
        lib = load_library()
    except Exception:
        return False
    for b in lib.get("books") or []:
        p = b.get("path") or ""
        if p and os.path.normcase(os.path.abspath(p)) == target:
            return True
    return False


# --------------------------------------------------------------------------- #
# 分章
# --------------------------------------------------------------------------- #
def split_chapters(text, rx=None):
    """按章节标题切分；没有标题就当成一整章。"""
    marks = list((rx or CHAPTER_RE).finditer(text))
    if not marks:
        return [{"title": "全文", "start": 0, "end": len(text)}]
    out = []
    if marks[0].start() > 0 and text[:marks[0].start()].strip():
        out.append({"title": "（开头）", "start": 0, "end": marks[0].start()})
    for i, m in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        out.append({"title": m.group(1).strip(), "start": m.start(), "end": end})
    return out


def book_chapters(text):
    """阅读模式：沿用原来的分章规则，不再自己拆卷。"""
    return split_chapters(text)


def split_volumes(text):
    """按「第X卷」切分；没有卷标题就整篇算一个无卷区。"""
    marks = list(VOLUME_RE.finditer(text))
    if not marks:
        return [{"volume": "", "start": 0, "end": len(text)}]
    out = []
    if marks[0].start() > 0 and text[:marks[0].start()].strip():
        out.append({"volume": "", "start": 0, "end": marks[0].start()})
    for i, m in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        out.append({"volume": m.group(1).strip(), "start": m.start(), "end": end})
    return out


def split_title_vol(title):
    """把「第一卷 幼年期 序章 在那之后」拆成 (卷名, 章名)。

    原稿常常把卷名和章名写在同一行，这里按章标记切一刀：
    前半是卷名，后半是章名；只有卷名时章名为空（表示卷首）。
    """
    t = (title or "").strip()
    if not t:
        return "", ""
    m = re.match(
        r"^(第[0-9零一二三四五六七八九十百千万两]{1,9}卷[^\n]*?)"
        r"(?=[ \t]*(?:第[0-9零一二三四五六七八九十百千万两]{1,9}[章节回]|序章|楔子|尾声|后记|间章))",
        t,
    )
    if m:
        return m.group(1).strip(), t[m.end():].strip()
    if re.match(r"^第[0-9零一二三四五六七八九十百千万两]{1,9}卷", t):
        return t, ""
    return "", t


def count_chars(text):
    """与编辑器一致的口径：去掉空白后的字符数。"""
    return len(re.sub(r"\s", "", text))


# --------------------------------------------------------------------------- #
# 每日字数统计：按文档记基线，只累加净增
# --------------------------------------------------------------------------- #
def stats_file():
    return os.path.join(app_dir(), "data", "stats.json")


_stats_lock = threading.Lock()      # stats.json 是读-改-写，多请求线程下必须串行


def load_stats():
    data, _ = load_json_fallback(stats_file(), "stats.json", lambda d: isinstance(d, dict))
    if isinstance(data, dict):
        data.setdefault("days", {})
        data.setdefault("baseline", {})
        return data
    return {"days": {}, "baseline": {}}


def save_stats(st):
    p = stats_file()
    os.makedirs(os.path.dirname(p), exist_ok=True)
    if os.path.exists(p):
        make_backup(p)            # 写前留一份 .bak，损坏时可回退
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False, indent=2)
    os.replace(tmp, p)


def stats_add(key, chars, prev=None):
    """按文档累计当日净增字数（只记增加，删字不倒扣）。

    ThreadingHTTPServer 每个请求一个线程：保存章节与保存主稿可能同时命中，
    读-改-写必须串行，否则两次 stats_add 会互相覆盖。
    prev: 本次保存前的旧字数；当 baseline 里还没有这个 key 时用它兜底，
          这样新章节/新文件第一次保存也能把今天写的字数算进去。
    """
    with _stats_lock:
        st = load_stats()
        base = st["baseline"].get(key)
        if base is None and prev is not None:
            base = prev
        today = time.strftime("%Y-%m-%d")
        if base is not None and chars > base:
            day = st["days"].setdefault(today, {"chars": 0})
            day["chars"] = int(day.get("chars") or 0) + (chars - base)
        st["baseline"][key] = chars
        save_stats(st)


def compute_stats():
    import datetime
    st = load_stats()
    days = st.get("days", {})
    today = datetime.date.today()
    today_chars = int((days.get(today.strftime("%Y-%m-%d")) or {}).get("chars", 0))
    streak = 0
    d = today
    while int((days.get(d.strftime("%Y-%m-%d")) or {}).get("chars", 0)) > 0:
        streak += 1
        d -= datetime.timedelta(days=1)
    last7 = []
    for i in range(6, -1, -1):
        k = (today - datetime.timedelta(days=i)).strftime("%Y-%m-%d")
        last7.append({"date": k, "chars": int((days.get(k) or {}).get("chars", 0))})
    last84 = []
    for i in range(83, -1, -1):
        k = (today - datetime.timedelta(days=i)).strftime("%Y-%m-%d")
        last84.append({"date": k, "chars": int((days.get(k) or {}).get("chars", 0))})
    return {"today": today_chars, "streak": streak, "last7": last7, "last84": last84}


# --------------------------------------------------------------------------- #
# 文件读写
# --------------------------------------------------------------------------- #
def detect_newline(raw):
    """探测原文件换行风格，保存时原样还原（否则 CRLF 会被写成 LF）。"""
    if b"\r\n" in raw:
        return "\r\n"
    if b"\r" in raw:
        return "\r"
    return "\n"


def read_text(path):
    """读文件：返回 (统一为 \\n 的文本, 编码, 原换行风格)。

    编码按 utf-8-sig → utf-8 → gb18030 依次尝试；
    文本里的 CRLF/CR 统一换成 \\n 交给编辑器，保存时再换回去。
    """
    with open(path, "rb") as f:
        raw = f.read()
    newline = detect_newline(raw)
    if raw.startswith(b"\xef\xbb\xbf"):
        # 只有真的带 BOM 才按 utf-8-sig 读（否则普通 UTF-8 会被"记住 BOM"再写回时强加 BOM）
        try:
            text = raw.decode("utf-8-sig")
            return text.replace("\r\n", "\n").replace("\r", "\n"), "utf-8-sig", newline
        except UnicodeDecodeError:
            pass
    for enc in ("utf-8", "gb18030"):
        try:
            text = raw.decode(enc)
            return text.replace("\r\n", "\n").replace("\r", "\n"), enc, newline
        except UnicodeDecodeError:
            continue
    return (raw.decode("utf-8", "replace").replace("\r\n", "\n").replace("\r", "\n"),
            "utf-8", newline)


def atomic_write(path, text, enc, newline="\r\n"):
    """原子写：先写临时文件再替换，避免写一半断电把稿子弄坏。

    text 是规范化过的（\\n）；这里按 newline 还原成原文件的换行风格。
    """
    if newline != "\n":
        text = text.replace("\r\n", "\n").replace("\n", newline)
    tmp = path + ".writing.tmp"
    with open(tmp, "w", encoding=enc, newline="") as f:
        f.write(text)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


# --------------------------------------------------------------------------- #
# 正文缓存：阅读器每翻一章都要「读全文 + 正则分章 + 数字数」，
# 主稿 2.9 MB 时一次就是几十上百毫秒。按 (mtime, size) 缓存最近几本即可，
# 文件一改签名就变，自动失效，不会读到旧内容。
# --------------------------------------------------------------------------- #
_BOOK_CACHE = {}
_BOOK_CACHE_LOCK = threading.Lock()
_BOOK_CACHE_MAX = 6


def load_book_cached(path):
    """返回一本书的 {text, chaps, chars, enc}；文件变了自动重读。"""
    st = os.stat(path)
    key = os.path.normcase(os.path.abspath(path))
    sig = (st.st_mtime_ns, st.st_size)
    with _BOOK_CACHE_LOCK:
        hit = _BOOK_CACHE.pop(key, None)
        if hit is not None and hit["sig"] == sig:
            _BOOK_CACHE[key] = hit          # 命中后移到末尾（LRU）
            return hit
    text, enc, _ = read_text(path)
    entry = {
        "sig": sig,
        "text": text,
        "chaps": split_chapters(text),
        "chars": count_chars(text),
        "enc": enc,
    }
    with _BOOK_CACHE_LOCK:
        _BOOK_CACHE[key] = entry
        while len(_BOOK_CACHE) > _BOOK_CACHE_MAX:
            _BOOK_CACHE.pop(next(iter(_BOOK_CACHE)))
    return entry


# --------------------------------------------------------------------------- #
# 备份
# --------------------------------------------------------------------------- #
def prune_backups(keep_per_file=None, keep_total=None):
    """限制备份占用：同名文件留最近若干份，总数再兜一次底。

    主稿近 3 MB，长期写作时「每次保存留一份」会无限膨胀；写完新备份顺手清理。
    清理失败绝不能影响保存本身，所以整体吞异常并返回删除数。
    """
    try:
        d = backup_dir()
        names = [fn for fn in os.listdir(d) if fn.endswith(".bak")]
        if not names:
            return 0
        per_file = BACKUP_KEEP_PER_FILE if keep_per_file is None else int(keep_per_file)
        total = BACKUP_KEEP_TOTAL if keep_total is None else int(keep_total)
        groups = {}
        for fn in names:
            try:
                mtime = os.stat(os.path.join(d, fn)).st_mtime_ns
            except OSError:
                continue
            # 文件名是 "<原名>.<时间戳>.bak"，去掉最后两段还原原名
            base = fn.rsplit(".", 2)[0] if fn.count(".") >= 2 else fn
            groups.setdefault(base, []).append((mtime, fn))
        removed = 0
        survivors = []
        for items in groups.values():
            items.sort(reverse=True)          # 新的在前
            survivors.extend(items[:per_file])
            for _, fn in items[per_file:]:
                try:
                    os.remove(os.path.join(d, fn))
                    removed += 1
                except OSError:
                    pass
        if len(survivors) > total:
            survivors.sort(reverse=True)
            for _, fn in survivors[total:]:
                try:
                    os.remove(os.path.join(d, fn))
                    removed += 1
                except OSError:
                    pass
        return removed
    except Exception:
        return 0


def make_backup(path):
    """保存前留一份带时间戳的副本（同目录 data/backups）。"""
    try:
        name = os.path.basename(path)
        # 带上微秒：同一秒内连续保存两次也不会互相覆盖（以前会丢一份快照）
        stamp = time.strftime("%Y%m%d-%H%M%S") + "-%06d" % (time.time_ns() % 1000000)
        base = "%s.%s" % (name, stamp)
        dst = os.path.join(backup_dir(), base + ".bak")
        n = 1
        while os.path.exists(dst):
            dst = os.path.join(backup_dir(), "%s-%d.bak" % (base, n))
            n += 1
        # 优先硬链接：保存走的是「写新文件 + os.replace」，旧 inode 的内容不会被改，
        # 所以快照是安全的，而且不额外占空间、不复制 2.9 MB。
        # 跨卷 / FAT / 无权限时退回普通拷贝。
        try:
            os.link(path, dst)
        except (OSError, AttributeError, NotImplementedError):
            shutil.copy2(path, dst)
        prune_backups()
        return dst
    except Exception:
        return None


# --------------------------------------------------------------------------- #
# 数据 JSON 容错读：主文件解析失败时回退 data/backups 里最新的 .bak
# --------------------------------------------------------------------------- #
FALLBACK_NOTES = []              # 本次进程里哪些数据文件发生了回退（自检页展示）
_FALLBACK_LOCK = threading.Lock()


def backups_for(name):
    """data/backups 里与 <name> 对应的 .bak，按文件修改时间新的在前。"""
    d = backup_dir()
    prefix = name + "."
    found = []
    try:
        for fn in os.listdir(d):
            if fn.startswith(prefix) and fn.endswith(".bak"):
                found.append(os.path.join(d, fn))
    except OSError:
        return []
    def _mtime(p):
        try:
            return os.stat(p).st_mtime_ns
        except OSError:
            return 0
    # 按 mtime 排（文件名里的时间戳与写入顺序在极端情况下可能不一致）
    found.sort(key=_mtime, reverse=True)
    return found


def load_json_fallback(path, name=None, expect=None):
    """读 json 数据：主文件读不出来（损坏 / 半截）时回退 data/backups 的 .bak。

    备份按新→旧逐个试，遇到也损坏的就继续往前找；命中后记进 FALLBACK_NOTES。
    返回 (doc, used_backup)；都不可用返回 (None, False)。
    """
    name = name or os.path.basename(path)
    try:
        with open(path, "r", encoding="utf-8") as f:
            doc = json.load(f)
        if expect is None or expect(doc):
            return doc, False
    except Exception:
        pass
    for bak in backups_for(name):
        try:
            with open(bak, "r", encoding="utf-8") as f:
                doc = json.load(f)
        except Exception:
            continue
        if expect is not None and not expect(doc):
            continue
        note = "data/%s 读取失败，已回退备份 %s" % (name, os.path.basename(bak))
        with _FALLBACK_LOCK:
            if note not in FALLBACK_NOTES:
                FALLBACK_NOTES.append(note)
        _log(note)
        return doc, True
    return None, False


# --------------------------------------------------------------------------- #
# 跨库搜索（全局搜索 / 角色出场反查）
# --------------------------------------------------------------------------- #
def load_lore_doc():
    doc, _ = load_json_fallback(
        os.path.join(app_dir(), "data", "lore.json"), "lore.json",
        lambda d: isinstance(d, dict))
    return doc if isinstance(doc, dict) else {}


def search_sources(q, with_lore=True, projects_root="", main_doc=""):
    """跨书库 / 连载项目 / 日常主稿 / 设定搜索（全局搜索与出场反查共用）。"""
    import epub as epub_lib
    needle = (q or "").strip()
    out = {"q": needle, "library": [], "projects": [], "daily": [], "lore": []}
    if not needle:
        return out
    low = needle.lower()
    qlen = len(needle)
    per = 12
    deadline = time.monotonic() + 3.0

    def ctx(text, pos):
        before = re.sub(r"\s+", " ", text[max(0, pos - 28):pos]).strip()
        after = re.sub(r"\s+", " ", text[pos + qlen:pos + qlen + 28]).strip()
        return before, text[pos:pos + qlen], after

    # 1) 书库
    try:
        for b in load_library().get("books", []):
            if len(out["library"]) >= 40 or time.monotonic() > deadline:
                break
            p = b.get("path") or ""
            if not p or not os.path.isfile(p):
                continue
            bid = b.get("id") or book_id(p)
            btitle = b.get("title") or os.path.basename(p)
            try:
                if p.lower().endswith(".epub"):
                    ed = epub_lib.load_epub(p)
                    chaps = [(c["title"], c["text"]) for c in ed["chapters"]]
                else:
                    bk = load_book_cached(p)
                    chaps = [(c["title"], bk["text"][c["start"]:c["end"]]) for c in bk["chaps"]]
            except Exception:
                continue
            got = 0
            for ci, (ctitle, ctext) in enumerate(chaps):
                if got >= per or time.monotonic() > deadline:
                    break
                clow = ctext.lower()
                pos = clow.find(low)
                while pos >= 0 and got < per and len(out["library"]) < 40:
                    before, hit, after = ctx(ctext, pos)
                    out["library"].append({
                        "kind": "library", "id": bid, "path": p, "title": btitle,
                        "chapter": ctitle, "index": ci,
                        "before": before, "hit": hit, "after": after,
                    })
                    got += 1
                    pos = clow.find(low, pos + max(1, qlen))
    except Exception:
        pass

    # 2) 连载项目
    try:
        root = projects_root
        if os.path.isdir(root):
            for name in sorted(os.listdir(root)):
                if len(out["projects"]) >= 40 or time.monotonic() > deadline:
                    break
                d = os.path.join(root, name)
                pj = os.path.join(d, "project.json")
                if not os.path.isfile(pj):
                    continue
                try:
                    with open(pj, "r", encoding="utf-8") as f:
                        meta = json.load(f)
                except Exception:
                    continue
                ptitle = meta.get("title") or name
                got = 0
                for ci, c in enumerate(meta.get("chapters") or []):
                    if got >= per or time.monotonic() > deadline:
                        break
                    fp = os.path.join(d, "章节", c.get("file") or "")
                    if not os.path.isfile(fp):
                        continue
                    try:
                        text, _, _ = read_text(fp)
                    except Exception:
                        continue
                    tlow = text.lower()
                    pos = tlow.find(low)
                    while pos >= 0 and got < per and len(out["projects"]) < 40:
                        before, hit, after = ctx(text, pos)
                        out["projects"].append({
                            "kind": "serial", "dir": d, "projectTitle": ptitle,
                            "title": c.get("name") or "", "chapter": c.get("name") or "",
                            "chapterFile": c.get("file") or "", "index": ci,
                            "before": before, "hit": hit, "after": after,
                        })
                        got += 1
                        pos = tlow.find(low, pos + max(1, qlen))
    except Exception:
        pass

    # 3) 日常主稿
    try:
        if os.path.isfile(main_doc):
            bk = load_book_cached(main_doc)
            got = 0
            for ci, c in enumerate(bk["chaps"]):
                ctext = bk["text"][c["start"]:c["end"]]
                pos = ctext.lower().find(low)
                while pos >= 0 and got < per:
                    before, hit, after = ctx(ctext, pos)
                    out["daily"].append({
                        "kind": "daily", "path": main_doc, "title": "主稿",
                        "chapter": c["title"], "index": ci,
                        "before": before, "hit": hit, "after": after,
                    })
                    got += 1
                    pos = ctext.lower().find(low, pos + max(1, qlen))
            if got >= per:
                pass
    except Exception:
        pass

    # 4) 设定（角色 / 词条 / 大纲，全部作品）
    if with_lore:
        try:
            doc = load_lore_doc()
            works = doc.get("works") or []
            for w in works:
                if len(out["lore"]) >= 40:
                    break
                wid = w.get("id") or ""
                wname = w.get("name") or "未命名作品"
                groups = (
                    ("character", w.get("characters") or [], "name",
                     ("alias", "role", "faction", "traits", "notes", "hiddenNotes"), "角色"),
                    ("entry", w.get("entries") or [], "title",
                     ("content", "category"), "词条"),
                    ("outline", w.get("outlines") or [], "title",
                     ("notes", "foreshadow", "volume"), "大纲"),
                )
                for itype, arr, main_field, extra_fields, label in groups:
                    for it in arr:
                        if len(out["lore"]) >= 40:
                            break
                        title = str(it.get(main_field) or "未命名")
                        hay = " ".join([title] + [str(it.get(k) or "") for k in extra_fields])
                        pos = hay.lower().find(low)
                        if pos < 0:
                            continue
                        before, hit, after = ctx(hay, pos)
                        out["lore"].append({
                            "kind": "lore", "workId": wid, "workName": wname,
                            "itemType": itype, "itemId": it.get("id") or "",
                            "label": label, "title": title,
                            "before": before, "hit": hit, "after": after,
                        })
        except Exception:
            pass
    return out


# --------------------------------------------------------------------------- #
# 整库备份 / 恢复（data 目录核心用户数据 → zip）
# --------------------------------------------------------------------------- #
BACKUP_SKIP_DIRS = {"webview", "exports", "backups", "music_cache"}
BACKUP_SKIP_FILES = {"startup.log", "window.json", "fonts-cache.json"}
BACKUP_ALLOWED_FILES = {"settings.json", "library.json", "lore.json", "stats.json", "music_prefs.json", "themes.json"}
BACKUP_ALLOWED_DIRS = {"covers", "workspace", "projects", "music"}


def data_backup(dest_dir):
    """把 data 下核心用户数据打成 zip（不含缓存 / 历史备份 / 导出）。"""
    import zipfile
    base = os.path.join(app_dir(), "data")
    os.makedirs(dest_dir, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    out = os.path.join(dest_dir, "物语工坊-数据备份-" + stamp + ".zip")
    n = 2
    while os.path.exists(out):
        out = os.path.join(dest_dir, "物语工坊-数据备份-%s_%d.zip" % (stamp, n))
        n += 1
    count = 0
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        if os.path.isdir(base):
            for root, dirs, fnames in os.walk(base):
                dirs[:] = sorted(d for d in dirs if d not in BACKUP_SKIP_DIRS)
                for fn in fnames:
                    rel_root = os.path.relpath(root, base)
                    if rel_root == "." and fn in BACKUP_SKIP_FILES:
                        continue
                    fp = os.path.join(root, fn)
                    if not os.path.isfile(fp):
                        continue
                    arc = os.path.relpath(fp, base).replace(os.sep, "/")
                    zf.write(fp, arc)
                    count += 1
    return out, count, os.path.getsize(out)


def data_restore(zip_path, safety_dir):
    """从备份 zip 恢复 data 核心数据；恢复前自动备份当前数据。"""
    import shutil
    import tempfile
    import zipfile
    zip_path = (zip_path or "").strip()
    if not zip_path or not os.path.isfile(zip_path):
        return False, "没找到这个备份文件"
    if not zip_path.lower().endswith(".zip"):
        return False, "备份文件得是 .zip 格式"
    try:
        with zipfile.ZipFile(zip_path) as zf:
            infos = zf.infolist()
            if len(infos) > 20000:
                return False, "备份包里的文件有点太多了"
            plan = []
            total = 0
            for inf in infos:
                if inf.is_dir():
                    continue
                name = inf.filename.replace("\\", "/")
                if name.startswith("data/"):
                    name = name[5:]
                if not name:
                    continue
                parts = name.split("/")
                if name.startswith("/") or ":" in parts[0] or any(p in ("..", "") for p in parts):
                    return False, "备份文件包含不安全路径"
                if len(parts) == 1:
                    if parts[0] not in BACKUP_ALLOWED_FILES:
                        continue
                elif parts[0] not in BACKUP_ALLOWED_DIRS:
                    continue
                total += int(inf.file_size or 0)
                if total > 512 * 1024 * 1024:
                    return False, "备份文件过大（超过 512 MB）"
                plan.append((inf, "/".join(parts)))
            if not plan:
                return False, "备份包里没找到能恢复的数据"
            base = os.path.join(app_dir(), "data")
            os.makedirs(base, exist_ok=True)
            tmp = tempfile.mkdtemp(prefix="ws-restore-")
            max_bytes = 512 * 1024 * 1024
            actual_total = 0
            try:
                root_abs = os.path.abspath(tmp) + os.sep
                for inf, rel in plan:
                    dest = os.path.abspath(os.path.join(tmp, rel.replace("/", os.sep)))
                    if not dest.startswith(root_abs):
                        return False, "备份文件包含不安全路径"
                    os.makedirs(os.path.dirname(dest), exist_ok=True)
                    with zf.open(inf) as src, open(dest, "wb") as dst:
                        while True:
                            buf = src.read(1024 * 256)
                            if not buf:
                                break
                            actual_total += len(buf)
                            if actual_total > max_bytes:
                                return False, "备份文件实际解压内容过大（超过 512 MB）"
                            dst.write(buf)
                try:
                    safety, _, _ = data_backup(safety_dir)
                except Exception as exc:
                    return False, "恢复前的安全备份失败，已中止恢复：%s" % exc
                try:                      # 先松开可能被 MCI 占着的音频，避免覆盖失败
                    import app as _app
                    _app.music_close()
                except Exception:
                    pass
                restored = []
                for fn in BACKUP_ALLOWED_FILES:
                    src = os.path.join(tmp, fn)
                    if os.path.isfile(src):
                        shutil.copy2(src, os.path.join(base, fn))
                        restored.append(fn)
                for dn in BACKUP_ALLOWED_DIRS:
                    src = os.path.join(tmp, dn)
                    if os.path.isdir(src):
                        dst = os.path.join(base, dn)
                        if os.path.isdir(dst):
                            shutil.rmtree(dst)
                        elif os.path.exists(dst):
                            os.remove(dst)
                        shutil.copytree(src, dst)
                        restored.append(dn + "/")
                try:                      # 恢复后旧缓存全失效
                    _BOOK_CACHE.clear()
                    import epub as _epub
                    _epub._CACHE.clear()
                except Exception:
                    pass
                return True, {"restored": restored, "safety_backup": safety, "source": os.path.basename(zip_path)}
            finally:
                shutil.rmtree(tmp, ignore_errors=True)
    except zipfile.BadZipFile:
        return False, "这好像不是有效的 ZIP 备份文件"
    except Exception as exc:
        return False, "恢复失败：%s" % exc


# --------------------------------------------------------------------------- #
# 接口层「读-改-写」串行化：app.py 与 routes_*.py 共用的全局锁 + 装饰器。
# 放在 store.py 是因为 routes_*.py 在类定义时就要对 @write_locked 求值，
# 而 app.py 的模块级名字是 import 之后才注入到路由分文件里的。
# --------------------------------------------------------------------------- #
WRITE_LOCK = threading.Lock()


def write_locked(fn):
    """串行化「读-改-写」类接口：同一时刻只允许一个写请求落地。

    注意：WRITE_LOCK 是 threading.Lock（不可重入）。已经在自己体内 `with WRITE_LOCK`
    的三个接口（_api_save / _api_saveas / _api_project_chapter）不要再叠这个装饰器。
    """
    @functools.wraps(fn)
    def wrapper(self, *args, **kwargs):
        with WRITE_LOCK:
            return fn(self, *args, **kwargs)
    return wrapper
