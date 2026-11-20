# -*- coding: utf-8 -*-
"""乱崎的无职工作台 · Web 版外壳 + 本地文件服务（M1）

绿色目录运行：
    python app.py                    源码运行（开发）
    WritingStudio.exe                 PyInstaller 打包后

重要：pywebview 的 edgechromium 后端依赖 pythonnet / .NET Framework，
      程序目录必须是纯 ASCII 路径（含中文会导致 CLR 加载失败）。
"""
import ctypes
import datetime
import functools
import hashlib
import json
import os
import queue
import re
import shutil
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

# --windowed 打包后 sys.stdout / sys.stderr 是 None：任何 print 或未捕获异常的
# 回显都会直接让进程静默退出。这里兜底到 data/startup.log，既保命也方便排查。
# 放在 import webview 之前，保证导入阶段崩溃也能留下痕迹。
def _bind_std_streams():
    """打包版一律把 stdout/stderr 落到 data/startup.log。

    --windowed 下它们可能是 None 或无效句柄，任何写入都会让进程静默退出。
    """
    if not getattr(sys, "frozen", False):
        return
    try:
        base = os.path.dirname(sys.executable)
        d = os.path.join(base, "data")
        os.makedirs(d, exist_ok=True)
        f = open(os.path.join(d, "startup.log"), "a", encoding="utf-8", buffering=1)
        sys.stdout = f
        sys.stderr = f
    except Exception:
        pass


_bind_std_streams()

import webview


def _boot_log(msg):
    try:
        base = (os.path.dirname(sys.executable) if getattr(sys, "frozen", False)
                else os.path.dirname(os.path.abspath(__file__)))
        d = os.path.join(base, "data")
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "startup.log"), "a", encoding="utf-8") as f:
            f.write("[%s] %s\n" % (time.strftime("%H:%M:%S"), msg))
    except Exception:
        pass

APP_ID = "Luanqi.WritingStudio"
MUTEX_NAME = "Local\\LuanqiWritingStudio"

# 主稿：用户确认过继续放在 D:\aiwriting；可用环境变量 WS_MAIN_DOC 临时指向别的稿子（测试用）
MAIN_DOC = os.environ.get("WS_MAIN_DOC") or r"D:\aiwriting\Re：无职转生 作者：乱崎 .txt"

# 只允许在这几个目录里读写，避免误伤别的文件
ALLOW_ROOTS = [
    r"D:\aiwriting",
    r"D:\Mushoku Tensei Relife",
]

# 「另存为」写过的文件：用户已经用系统对话框明确选过位置，本次运行内放行后续保存
EXTRA_ALLOWED = set()

# WS_MAIN_DOC 指定的主稿可能不在上面的白名单里（临时换稿 / 隔离测试），显式放行它
if os.environ.get("WS_MAIN_DOC"):
    EXTRA_ALLOWED.add(os.path.normcase(os.path.abspath(MAIN_DOC)))

ENCODINGS = ("utf-8-sig", "utf-8", "gb18030")

# 项目根（连载）：可用环境变量 WS_PROJECTS 覆盖
PROJECTS_ROOT = os.environ.get("WS_PROJECTS") or r"D:\aiwriting\_projects"

# 导出目录
EXPORTS_ROOT = os.environ.get("WS_EXPORTS") or r"D:\aiwriting\_exports"

# 音乐目录（MCI 只支持 mp3 / wav / wma / mid；flac / ogg 走前端 <audio> 播放）
MUSIC_EXTS = (".mp3", ".wav", ".wma", ".mid", ".midi", ".flac", ".ogg")

# 这两类 MCI 播不了，交给 WebView2（Chromium）自带解码
BROWSER_AUDIO_EXTS = (".flac", ".ogg")

# 书卡自定义封面支持的图片格式
COVER_EXTS = (".jpg", ".jpeg", ".png", ".webp", ".gif")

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


# --------------------------------------------------------------------------- #
# 文件工具
# --------------------------------------------------------------------------- #
def app_dir():
    """程序目录（打包后是 exe 所在目录，源码运行时是脚本目录）。"""
    if getattr(sys, "frozen", False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


def web_root():
    """web 目录：打包前在 ./web，PyInstaller 后在 _MEIPASS/web。"""
    if getattr(sys, "frozen", False):
        base = getattr(sys, "_MEIPASS", os.path.dirname(sys.executable))
    else:
        base = os.path.dirname(os.path.abspath(__file__))
    return os.path.join(base, "web")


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
# 「用写作工作台打开 txt」：启动参数接收文件；已有实例时落盘转交
# --------------------------------------------------------------------------- #
PENDING_OPEN = ""          # 本次启动带进来的文件，前端第一次轮询时取走


def pick_open_arg(argv):
    """从命令行里挑出要打开的文本文件（跳过 --serve-only 这类开关）。"""
    for a in argv[1:]:
        if not a or a.startswith("-"):
            continue
        try:
            if os.path.isfile(a) and os.path.splitext(a)[1].lower() in (".txt", ".md", ".markdown"):
                return os.path.abspath(a)
        except Exception:
            continue
    return ""


def open_request_file():
    return os.path.join(app_dir(), "data", "open_request.json")


def queue_open_request(path):
    """已有实例在跑时，把「打开这个文件」的请求写到 data/ 供它取走。"""
    try:
        p = open_request_file()
        os.makedirs(os.path.dirname(p), exist_ok=True)
        tmp = p + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"path": path, "ts": time.time()}, f, ensure_ascii=False)
        os.replace(tmp, p)
    except Exception:
        pass


def take_open_request():
    """取走待处理的打开请求（读后即删）。"""
    p = open_request_file()
    try:
        with open(p, "r", encoding="utf-8") as f:
            data = json.load(f)
        os.remove(p)
        path = (data or {}).get("path") or ""
        if path and os.path.isfile(path):
            return path
    except Exception:
        pass
    return ""


LIB_VERSION = 2          # library.json 的结构版本；改动结构时加 1 并写迁移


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
            _boot_log("library.json 已升级到 v%d" % v)
        except Exception as exc:
            _boot_log("library.json 升级写回失败: %s" % exc)
    return {"v": v, "books": data["books"]}


def load_library():
    try:
        with open(lib_file(), "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict) and isinstance(data.get("books"), list):
            return migrate_library(data)
    except Exception:
        pass
    return {"v": LIB_VERSION, "books": []}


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
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(lib, f, ensure_ascii=False, indent=2)
    os.replace(tmp, p)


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


CHAPTER_IN_LINE = re.compile(
    r"(第[0-9零一二三四五六七八九十百千万两]{1,9}[章节回][^\n]{0,40}"
    r"|序章[^\n]{0,40}|楔子[^\n]{0,40}|尾声[^\n]{0,40}|后记[^\n]{0,40}|间章[^\n]{0,40})"
)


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


def book_id(path):
    return hashlib.sha1(os.path.abspath(path).lower().encode("utf-8")).hexdigest()[:10]


def count_chars(text):
    """与编辑器一致的口径：去掉空白后的字符数。"""
    return len(re.sub(r"\s", "", text))


# --------------------------------------------------------------------------- #
# 每日字数统计：按文档记基线，只累加净增
# --------------------------------------------------------------------------- #
def stats_file():
    return os.path.join(app_dir(), "data", "stats.json")


def load_stats():
    try:
        with open(stats_file(), "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict):
            data.setdefault("days", {})
            data.setdefault("baseline", {})
            return data
    except Exception:
        pass
    return {"days": {}, "baseline": {}}


def save_stats(st):
    p = stats_file()
    os.makedirs(os.path.dirname(p), exist_ok=True)
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False, indent=2)
    os.replace(tmp, p)


def stats_add(key, chars):
    """按文档累计当日净增字数（只记增加，删字不倒扣）。"""
    st = load_stats()
    base = st["baseline"].get(key)
    today = time.strftime("%Y-%m-%d")
    if base is not None and chars > base:
        day = st["days"].setdefault(today, {"chars": 0})
        day["chars"] = int(day.get("chars") or 0) + (chars - base)
    st["baseline"][key] = chars
    save_stats(st)


def compute_stats():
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
    return {"today": today_chars, "streak": streak, "last7": last7}


# --------------------------------------------------------------------------- #
# 剪贴板：WebView2 里 document.execCommand("paste") 基本被禁，右键菜单走这里
# --------------------------------------------------------------------------- #
CF_UNICODETEXT = 13
GMEM_MOVEABLE = 0x0002


def _clip_handles():
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    user32.OpenClipboard.argtypes = [ctypes.c_void_p]
    user32.GetClipboardData.restype = ctypes.c_void_p
    user32.SetClipboardData.argtypes = [ctypes.c_uint, ctypes.c_void_p]
    kernel32.GlobalAlloc.restype = ctypes.c_void_p
    kernel32.GlobalAlloc.argtypes = [ctypes.c_uint, ctypes.c_size_t]
    kernel32.GlobalLock.restype = ctypes.c_void_p
    kernel32.GlobalLock.argtypes = [ctypes.c_void_p]
    kernel32.GlobalUnlock.argtypes = [ctypes.c_void_p]
    return user32, kernel32


def _clipboard_get():
    try:
        user32, kernel32 = _clip_handles()
        if not user32.OpenClipboard(None):
            return ""
        try:
            h = user32.GetClipboardData(CF_UNICODETEXT)
            if not h:
                return ""
            p = kernel32.GlobalLock(h)
            if not p:
                return ""
            try:
                return ctypes.wstring_at(p)
            finally:
                kernel32.GlobalUnlock(h)
        finally:
            user32.CloseClipboard()
    except Exception:
        return ""


def _clipboard_set(text):
    try:
        user32, kernel32 = _clip_handles()
        data = (text or "").encode("utf-16-le") + b"\x00\x00"
        if not user32.OpenClipboard(None):
            return False
        try:
            user32.EmptyClipboard()
            h = kernel32.GlobalAlloc(GMEM_MOVEABLE, len(data))
            if not h:
                return False
            p = kernel32.GlobalLock(h)
            if not p:
                return False
            ctypes.memmove(p, data, len(data))
            kernel32.GlobalUnlock(h)
            return bool(user32.SetClipboardData(CF_UNICODETEXT, h))
        finally:
            user32.CloseClipboard()
    except Exception:
        return False


# --------------------------------------------------------------------------- #
# 音乐：用 Windows MCI 播放本地音频（无额外依赖）
# --------------------------------------------------------------------------- #
def music_dir():
    return os.environ.get("WS_MUSIC") or os.path.join(app_dir(), "data", "music")


def mci(cmd):
    try:
        buf = ctypes.create_unicode_buffer(512)
        code = ctypes.windll.winmm.mciSendStringW(cmd, buf, 512, None)
        return code, buf.value
    except Exception:
        return -1, ""


# MCI 设备归属于「打开它的线程」：ThreadingHTTPServer 每个请求一个新线程，
# 直接在请求线程里 open/play 的话，请求一返回设备就被回收（表现为只响一声、
# 之后 status 全是 0）。所以所有 MCI 命令统一投递到这个常驻线程里执行。
_music_q = queue.Queue()
_music_worker = None
_music_worker_lock = threading.Lock()


def _music_loop():
    while True:
        fn, box, ev = _music_q.get()
        try:
            box["value"] = fn()
        except Exception as exc:                 # 单条命令失败不能拖垮线程
            box["error"] = str(exc)
        finally:
            ev.set()


def _mci_run(fn, timeout=5.0):
    """在常驻音乐线程里执行一组 MCI 操作，等它返回结果。"""
    global _music_worker
    with _music_worker_lock:
        if _music_worker is None or not _music_worker.is_alive():
            _music_worker = threading.Thread(
                target=_music_loop, name="ws-mci", daemon=True)
            _music_worker.start()
    box = {}
    ev = threading.Event()
    _music_q.put((fn, box, ev))
    if not ev.wait(timeout):
        raise RuntimeError("音乐线程没有响应")
    if "error" in box:
        raise RuntimeError(box["error"])
    return box.get("value")


def music_stop():
    try:
        _mci_run(lambda: (mci("stop ws_music"), mci("seek ws_music to start")))
    except Exception:
        pass


def music_close():
    try:
        _mci_run(lambda: mci("close ws_music"))
    except Exception:
        pass


def music_play(path):
    """打开并播放一个音频文件；返回 (ok, error)。"""
    ext = os.path.splitext(path)[1].lower()
    if ext not in MUSIC_EXTS:
        return False, "MCI 不支持 %s，请用 mp3 / wav / wma / mid" % (ext or "该格式")

    def job():
        mci("close ws_music")
        code, _ = mci('open "%s" type mpegvideo alias ws_music' % path)
        if code != 0:
            code, _ = mci('open "%s" alias ws_music' % path)
        if code != 0:
            return False, "打不开这个音频文件（可能损坏或格式不支持）"
        mci("set ws_music time format milliseconds")
        # 音量是「设备级」的：close + open 之后会回到满音量，
        # 所以每次开新文件都要把用户设的音量重新套上去（否则点下一首会突然很大声）
        mci("setaudio ws_music volume to %d" % _music_volume)
        mci("play ws_music")
        return True, ""

    try:
        return _mci_run(job)
    except Exception as exc:
        return False, str(exc)


# 用户设定的 MCI 音量（0-1000）。设备级状态，open 之后要重新应用。
_music_volume = 800


def music_state():
    def job():
        _, mode = mci("status ws_music mode")
        _, pos = mci("status ws_music position")
        _, length = mci("status ws_music length")
        _, vol = mci("status ws_music volume")
        return {
            "playing": mode.strip() == "playing",
            "paused": mode.strip() == "paused",
            "position": int(pos) if pos.strip().isdigit() else 0,
            "length": int(length) if length.strip().isdigit() else 0,
            "volume": int(vol) if vol.strip().isdigit() else 0,
        }

    try:
        return _mci_run(job)
    except Exception:
        return {"playing": False, "paused": False, "position": 0, "length": 0}


def music_list():
    d = music_dir()
    items = []
    try:
        os.makedirs(d, exist_ok=True)
        for name in sorted(os.listdir(d)):
            if os.path.splitext(name)[1].lower() not in MUSIC_EXTS:
                continue
            p = os.path.join(d, name)
            if os.path.isfile(p):
                st = os.stat(p)
                items.append({
                    "name": os.path.splitext(name)[0],
                    "file": name,
                    "path": p,
                    "size": st.st_size,
                    "mtime": st.st_mtime,      # 歌单可以按修改时间排序
                })
    except Exception:
        pass
    return d, items


# 可导入的文本文件
TEXT_EXTS = (".txt", ".md", ".markdown")


def import_path_ok(path):
    """导入用的路径校验：只读源文件，不受 ALLOW_ROOTS 限制。"""
    try:
        if not path or not os.path.isfile(path):
            return False, "找不到文件：%s" % path
        if os.path.splitext(path)[1].lower() not in TEXT_EXTS:
            return False, "只支持导入 .txt / .md"
        size = os.path.getsize(path)
        if size > 64 * 1024 * 1024:
            return False, "文件超过 64 MB（%.1f MB），请先拆分" % (size / 1048576.0)
        return True, ""
    except OSError as exc:
        return False, str(exc)


def path_allowed(path):
    """限制只能读写允许目录内的文件（跨盘比较不能直接用 commonpath）。"""
    try:
        p = os.path.normcase(os.path.abspath(path))
    except Exception:
        return False
    if p in EXTRA_ALLOWED:          # 「另存为」本次运行内放行的具体文件
        return True
    for root in ALLOW_ROOTS:
        try:
            r = os.path.normcase(os.path.abspath(root))
        except Exception:
            continue
        if p == r or p.startswith(r + os.sep):
            return True
    return False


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
    for enc in ENCODINGS:
        try:
            text = raw.decode(enc)
            return text.replace("\r\n", "\n").replace("\r", "\n"), enc, newline
        except UnicodeDecodeError:
            continue
    return (raw.decode("utf-8", "replace").replace("\r\n", "\n"),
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


def make_backup(path):
    """保存前留一份带时间戳的副本（同目录 data/backups）。"""
    try:
        name = os.path.basename(path)
        stamp = time.strftime("%Y%m%d-%H%M%S")
        dst = os.path.join(backup_dir(), "%s.%s.bak" % (name, stamp))
        shutil.copy2(path, dst)
        return dst
    except Exception:
        return None


# --------------------------------------------------------------------------- #
# HTTP 服务：静态文件 + /api
# --------------------------------------------------------------------------- #
class QuietHandler(SimpleHTTPRequestHandler):
    """静态文件服务：不打印每条请求，避免控制台噪声。"""

    def log_message(self, *args):  # noqa: D401 - 故意静默
        pass


class AppHandler(QuietHandler):
    """在静态服务旁边挂三个只服务本机的 API。"""

    server_version = "WritingStudio/1.0"

    # ---------- 工具 ----------
    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        """读请求体；解析失败返回 (None, 错误信息)。"""
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return None, "请求体为空"
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8") or "{}")
        except Exception:
            return None, "请求体不是合法 JSON"
        if not isinstance(data, dict):
            return None, "请求体必须是 JSON 对象"
        return data, None

    # ---------- 路由 ----------
    def do_GET(self):
        route = urlparse(self.path).path
        if route == "/api/health":
            self._json({
                "ok": True,
                "app": "WritingStudio",
                "doc": MAIN_DOC,
                "doc_exists": os.path.isfile(MAIN_DOC),
                "time": time.strftime("%H:%M:%S"),
            })
            return
        if route == "/api/doc":
            self._api_doc()
            return
        if route == "/api/history":
            self._api_history()
            return
        if route == "/api/history/content":
            self._api_history_content()
            return
        if route == "/api/library":
            self._api_library()
            return
        if route == "/api/cover":
            self._api_cover()
            return
        if route == "/api/openfile":
            self._api_openfile()
            return
        if route == "/api/project/cover":
            self._api_project_cover()
            return
        if route == "/api/book":
            self._api_book()
            return
        if route == "/api/projects":
            self._api_projects()
            return
        if route == "/api/project":
            self._api_project()
            return
        if route == "/api/settings":
            self._api_settings_get()
            return
        if route == "/api/stats":
            self._json({"ok": True, "stats": compute_stats()})
            return
        if route == "/api/audio":
            self._api_audio()
            return
        if route == "/api/music":
            d, items = music_list()
            self._json({"ok": True, "dir": d, "items": items,
                        "state": music_state()})
            return
        if route == "/api/music/prefs":
            self._api_music_prefs_get()
            return
        if route == "/api/music/state":
            self._json({"ok": True, "state": music_state()})
            return
        super().do_GET()

    def do_POST(self):
        route = urlparse(self.path).path
        if route == "/api/save":
            self._api_save()
            return
        if route == "/api/import":
            self._api_import()
            return
        if route == "/api/book/progress":
            self._api_progress()
            return
        if route == "/api/library/rename":
            self._api_library_rename()
            return
        if route == "/api/library/delete":
            self._api_library_delete()
            return
        if route == "/api/library/cover":
            self._api_library_cover()
            return
        if route == "/api/library/favorite":
            self._api_library_favorite()
            return
        if route == "/api/library/tags":
            self._api_library_tags()
            return
        if route == "/api/library/note":
            self._api_library_note()
            return
        if route == "/api/saveas":
            self._api_saveas()
            return
        if route == "/api/projects":
            self._api_project_create()
            return
        if route == "/api/project/chapter":
            self._api_project_chapter()
            return
        if route == "/api/project/append":
            self._api_project_append()
            return
        if route == "/api/project/rename":
            self._api_project_rename()
            return
        if route == "/api/project/delete":
            self._api_project_delete()
            return
        if route == "/api/project/move":
            self._api_project_move()
            return
        if route == "/api/project/import":
            self._api_project_import()
            return
        if route == "/api/project/cover":
            self._api_project_cover_set()
            return
        if route == "/api/export":
            self._api_export()
            return
        if route == "/api/openfolder":
            self._api_openfolder()
            return
        if route == "/api/settings":
            self._api_settings_set()
            return
        if route == "/api/music/prefs":
            self._api_music_prefs_set()
            return
        if route == "/api/music":
            self._api_music()
            return        self._json({"ok": False, "error": "未知接口"}, 404)

    # ---------- 具体接口 ----------
    def _api_openfolder(self):
        """在资源管理器里打开音乐目录（Windows 专属，失败静默）"""
        d = music_dir()
        try:
            os.makedirs(d, exist_ok=True)
            os.startfile(d)
            self._json({"ok": True, "dir": d})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    def _api_doc(self):
        qs = parse_qs(urlparse(self.path).query)
        path = (qs.get("path") or [MAIN_DOC])[0]
        if not path:
            self._json({"ok": False, "error": "缺少 path"}, 400)
            return
        # 先校验白名单再看文件在不在，避免通过 404/403 的差异探测任意路径是否存在
        if not path_allowed(path):
            self._json({"ok": False, "error": "路径不在允许范围内"}, 403)
            return
        if not os.path.isfile(path):
            self._json({"ok": False, "error": "找不到文件：%s" % path}, 404)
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
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        path = payload.get("path") or MAIN_DOC
        text = payload.get("text")
        if text is None:
            self._json({"ok": False, "error": "缺少 text"}, 400)
            return
        if not path_allowed(path):
            self._json({"ok": False, "error": "路径不在允许范围内：%s" % path}, 403)
            return
        try:
            enc = "utf-8-sig"
            newline = "\r\n"
            if os.path.isfile(path):
                cur, enc, newline = read_text(path)
                # 内容没变就不写：避免无意义地改 mtime、刷备份、动换行
                if cur == text:
                    st = os.stat(path)
                    stats_add(path, count_chars(text))   # 内容没变也要记基线，否则下次增加算不进去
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
            stats_add(path, count_chars(text))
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
            self._json({"ok": False, "error": "缺少保存路径"}, 400)
            return
        if text is None:
            self._json({"ok": False, "error": "缺少 text"}, 400)
            return
        path = os.path.abspath(os.path.expanduser(raw))
        if os.path.splitext(path)[1].lower() not in (".txt", ".md", ".markdown"):
            self._json({"ok": False, "error": "只能另存为 .txt / .md"}, 400)
            return
        parent = os.path.dirname(path)
        if not os.path.isdir(parent):
            self._json({"ok": False, "error": "目录不存在：%s" % parent}, 400)
            return
        if os.path.isdir(path):
            self._json({"ok": False, "error": "目标是文件夹，不能覆盖"}, 400)
            return
        try:
            if os.path.isfile(path):
                make_backup(path)
            atomic_write(path, text, "utf-8-sig", "\r\n")
            EXTRA_ALLOWED.add(os.path.normcase(path))
            stats_add(path, count_chars(text))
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
        """列出快照：data/backups 下的 .bak，按文件名（含时间戳）倒序。"""
        try:
            d = backup_dir()
            items = []
            for fn in os.listdir(d):
                if not fn.endswith(".bak"):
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

    # ---------- 书库：导入 / 列表 / 读章节 / 进度 ----------
    def _api_library(self):
        lib = load_library()
        books = []
        for b in lib["books"]:
            p = b.get("path", "")
            books.append({
                "id": b.get("id") or book_id(p),
                "path": p,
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
                lib["books"][i] = entry
                break
        else:
            lib["books"].insert(0, entry)
        save_library(lib)
        self._json({"ok": True, "book": entry, "titles": [c["title"] for c in chaps]})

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
        try:
            text, enc, _ = read_text(path)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        chaps = book_chapters(text)
        try:
            i = int((qs.get("i") or ["0"])[0])
        except ValueError:
            i = 0
        i = max(0, min(i, len(chaps) - 1))
        c = chaps[i]
        self._json({
            "ok": True,
            "path": path,
            "encoding": enc,
            "titles": [x["title"] for x in chaps],
            "index": i,
            "title": c["title"],
            "chars": count_chars(text),
            "text": text[c["start"]:c["end"]],
        })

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
        self._json({"ok": False, "error": "书库里没有这本"}, 404)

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
            self._json({"ok": False, "error": "书库里没有这本书"}, 404)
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

    def _api_library_delete(self):
        """把书移出书库列表。只删登记项，磁盘上的 txt 原样保留。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没有这本书"}, 404)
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

    def _api_openfile(self):
        """取走待打开的文本（启动参数或另一个实例转交），前端拿到后切日常打开。"""
        global PENDING_OPEN
        path = PENDING_OPEN
        PENDING_OPEN = ""
        if not path:
            path = take_open_request()
        if path:
            EXTRA_ALLOWED.add(os.path.normcase(path))
        self._json({"ok": True, "path": path})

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
            self._json({"ok": False, "error": "书库里没有这本书"}, 404)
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

    def _api_library_note(self):
        """保存一本书的批注（空字符串表示清除）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没有这本书"}, 404)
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

    def _api_library_favorite(self):
        """喜欢 / 取消喜欢一本书（只写书库登记，不动文件）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没有这本书"}, 404)
            return
        fav = bool(payload.get("favorite"))
        if fav:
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
            "favorite": fav,
        })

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
            self._json({"ok": False, "error": "书库里没有这本书"}, 404)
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

    # ---------- 连载项目 ----------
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
                    "updated": meta.get("updated") or meta.get("created") or "",
                })
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "root": root, "items": items})

    def _api_project_create(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        title = (payload.get("title") or "").strip() or "未命名新书"
        try:
            goal = int(payload.get("goal") or 3000)
        except (TypeError, ValueError):
            goal = 3000
        safe = re.sub(r'[\\/:*?"<>|\s]+', "_", title)[:40] or "新项目"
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
                "chapters": [{"name": "001 第一章", "file": "001 第一章.txt", "chars": 0}],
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
        d = (qs.get("dir") or [""])[0]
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
        })

    def _api_project_chapter(self):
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
                self._json({"ok": False, "error": "项目里没有章节"}, 400)
                return
            i = max(0, min(int(payload.get("index") or 0), len(chaps) - 1))
            fp = os.path.join(d, "章节", chaps[i]["file"])
            atomic_write(fp, text, "utf-8-sig", "\r\n")
            chaps[i]["chars"] = count_chars(text)
            stats_add(d + "#" + str(i), chaps[i]["chars"])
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

    # ---------- 项目章节增删改 ----------
    def _project_meta(self, d):
        pj = os.path.join(d, "project.json") if d else ""
        if not d or not os.path.isfile(pj):
            return None, None
        with open(pj, "r", encoding="utf-8") as f:
            return json.load(f), pj

    def _save_meta(self, meta, pj):
        meta["updated"] = time.strftime("%Y-%m-%d %H:%M:%S")
        tmp = pj + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(meta, f, ensure_ascii=False, indent=2)
        os.replace(tmp, pj)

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
            fn = "%03d %s.txt" % (n, re.sub(r'[\\/:*?"<>|]+', "_", title))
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
                self._json({"ok": False, "error": "项目里没有章节"}, 400)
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

    # ---------- 导出 ----------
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
                self._json({"ok": False, "error": "项目里没有章节"}, 400)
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
                    self._json({"ok": False, "error": "已经到头了"}, 400)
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
                fn = "%03d %s.txt" % (idx, re.sub(r'[\\/:*?"<>|]+', "_", base)[:60])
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
        try:
            meta, _ = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            if not chaps:
                self._json({"ok": False, "error": "项目里没有章节"}, 400)
                return
            if one is None:
                picked = list(enumerate(chaps))
                suffix = "全书"
            else:
                i = max(0, min(int(one), len(chaps) - 1))
                picked = [(i, chaps[i])]
                suffix = chaps[i]["name"]
            parts = []
            for _, c in picked:
                fp = os.path.join(d, "章节", c["file"])
                text = ""
                if os.path.isfile(fp):
                    text, _, _ = read_text(fp)
                if not text.strip():
                    continue
                parts.append(c["name"] + "\r\n\r\n" + text.strip())
            body = "\r\n\r\n\r\n".join(parts)
            if not body:
                self._json({"ok": False, "error": "所选章节都是空的"}, 400)
                return
            os.makedirs(EXPORTS_ROOT, exist_ok=True)
            out = ""
            if payload.get("mode") == "overwrite":
                cand = (payload.get("path") or "").strip()
                if cand:
                    cand = os.path.abspath(cand)
                    root = os.path.normcase(os.path.abspath(EXPORTS_ROOT))
                    norm = os.path.normcase(cand)
                    if (norm.startswith(root + os.sep)
                            and cand.lower().endswith(".txt")
                            and os.path.isdir(os.path.dirname(cand))):
                        out = cand
            overwritten = bool(out)
            if not out:
                safe = re.sub(r'[\\/:*?"<>|]+', "_", meta.get("title") or "导出")
                fn = "%s_%s_%s.txt" % (safe, suffix, time.strftime("%Y%m%d-%H%M%S"))
                out = os.path.join(EXPORTS_ROOT, re.sub(r'[\\/:*?"<>|]+', "_", fn))
            atomic_write(out, body, "utf-8-sig", "\r\n")
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "path": out, "chars": count_chars(body),
                    "overwritten": overwritten})

    # ---------- 设置 ----------
    def _api_settings_get(self):
        p = os.path.join(app_dir(), "data", "settings.json")
        data = {}
        try:
            with open(p, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            data = {}
        self._json({"ok": True, "settings": data if isinstance(data, dict) else {}})

    def _api_settings_set(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        settings = payload.get("settings")
        if not isinstance(settings, dict):
            self._json({"ok": False, "error": "settings 必须是对象"}, 400)
            return
        try:
            p = os.path.join(app_dir(), "data", "settings.json")
            os.makedirs(os.path.dirname(p), exist_ok=True)
            tmp = p + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(settings, f, ensure_ascii=False, indent=2)
            os.replace(tmp, p)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True})

    # ---------- 音乐 ----------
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
            self._json({"ok": False, "error": "只能播放音乐目录里的文件"}, 403)
            return

        ext = os.path.splitext(path)[1].lower()
        if ext not in MUSIC_EXTS:
            self._json({"ok": False, "error": "不支持的音频格式"}, 400)
            return

        ctype = {
            ".mp3": "audio/mpeg", ".wav": "audio/wav", ".flac": "audio/flac",
            ".ogg": "audio/ogg", ".wma": "audio/x-ms-wma",
            ".mid": "audio/midi", ".midi": "audio/midi",
        }.get(ext, "application/octet-stream")

        try:
            size = os.path.getsize(path)
        except Exception:
            self._json({"ok": False, "error": "读不到文件大小"}, 500)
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

    def _api_music(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        action = (payload.get("action") or "").strip()

        if action == "play":
            path = payload.get("path") or ""
            if not path or not os.path.isfile(path):
                self._json({"ok": False, "error": "找不到音频文件"}, 404)
                return
            ok, msg = music_play(path)
            self._json({"ok": ok, "error": msg or None, "state": music_state()})
            return
        if action == "pause":
            _mci_run(lambda: mci("pause ws_music"))
            self._json({"ok": True, "state": music_state()})
            return
        if action == "resume":
            def resume_job():
                _, mode = mci("status ws_music mode")
                # seek 之后设备会停在 stopped，这时 resume 无效，直接重新 play
                if mode.strip() == "stopped":
                    mci("play ws_music")
                else:
                    mci("resume ws_music")
            _mci_run(resume_job)
            self._json({"ok": True, "state": music_state()})
            return
        if action == "stop":
            music_stop()
            self._json({"ok": True, "state": music_state()})
            return
        if action == "volume":
            try:
                v = max(0, min(100, int(payload.get("volume") or 75)))
            except (TypeError, ValueError):
                v = 75
            global _music_volume
            _music_volume = max(0, min(1000, v * 10))
            _mci_run(lambda: mci("setaudio ws_music volume to %d" % _music_volume))
            self._json({"ok": True, "volume": v})
            return
        if action == "seek":
            try:
                ms = max(0, int(payload.get("position") or 0))
            except (TypeError, ValueError):
                ms = 0

            def seek_job():
                _, before = mci("status ws_music mode")
                mci("seek ws_music to %d" % ms)
                # seek 会把设备停到 stopped：原来在播就接着播，别让用户再点一次
                if before.strip() == "playing":
                    mci("play ws_music")
            _mci_run(seek_job)
            self._json({"ok": True, "state": music_state()})
            return
        self._json({"ok": False, "error": "未知操作"}, 400)


# --------------------------------------------------------------------------- #
# 外壳
# --------------------------------------------------------------------------- #
def start_server(root):
    handler = functools.partial(AppHandler, directory=root)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def set_app_id():
    """让任务栏用我们自己的图标/分组，而不是 python.exe。"""
    try:
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(APP_ID)
    except Exception:
        pass


def single_instance():
    """命名互斥体：已经有一个实例在跑就返回 False。"""
    try:
        handle = ctypes.windll.kernel32.CreateMutexW(None, False, MUTEX_NAME)
        if not handle:
            return True
        return ctypes.windll.kernel32.GetLastError() != 183  # ERROR_ALREADY_EXISTS
    except Exception:
        return True


def work_area():
    """屏幕工作区（考虑任务栏），返回 (w, h)。"""
    try:
        user32 = ctypes.windll.user32
        return user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)
    except Exception:
        return 1280, 800


def window_state_file():
    return os.path.join(app_dir(), "data", "window.json")


def load_window_state():
    """上次关闭时的窗口几何（没有就返回空字典）。"""
    try:
        with open(window_state_file(), "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_window_state(w):
    try:
        p = window_state_file()
        os.makedirs(os.path.dirname(p), exist_ok=True)
        data = {
            "x": int(w.x), "y": int(w.y),
            "width": int(w.width), "height": int(w.height),
        }
        tmp = p + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        os.replace(tmp, p)
    except Exception:
        pass


class Api:
    """暴露给前端的窗口控制（自绘标题栏用）。"""

    def __init__(self):
        self.maxed = False

    def _win(self):
        return webview.windows[0] if webview.windows else None

    def minimize(self):
        w = self._win()
        if w:
            w.minimize()

    def toggle_max(self):
        w = self._win()
        if not w:
            return False
        if self.maxed:
            w.restore()
        else:
            w.maximize()
        self.maxed = not self.maxed
        return self.maxed

    def window_rect(self):
        """当前窗口的位置与尺寸（无边框窗口自绘缩放的起点）。"""
        w = self._win()
        if not w:
            return {"ok": False, "error": "窗口不可用"}
        try:
            return {"ok": True, "x": w.x, "y": w.y,
                    "width": w.width, "height": w.height}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def window_resize(self, width, height):
        """无边框窗口的边缘拖拽缩放：四周都能拉。"""
        w = self._win()
        if not w:
            return {"ok": False, "error": "窗口不可用"}
        try:
            w.resize(max(900, int(width)), max(600, int(height)))
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def window_move(self, x, y):
        """拖左右/上下边缘时窗口本身也要跟着移动。"""
        w = self._win()
        if not w:
            return {"ok": False, "error": "窗口不可用"}
        try:
            w.move(int(x), int(y))
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def window_set_rect(self, x, y, width, height):
        """一次设置位置与尺寸：拖边缘只调这一个，避免 resize+move 的中间态抖动。"""
        w = self._win()
        if not w:
            return {"ok": False, "error": "窗口不可用"}
        try:
            width = max(900, int(width))
            height = max(600, int(height))
            x = int(x)
            y = int(y)
            w.resize(width, height)
            w.move(x, y)
            return {"ok": True, "x": x, "y": y, "width": width, "height": height}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def close(self):
        w = self._win()
        if w:
            save_window_state(w)      # 关窗前记住位置与尺寸
            w.destroy()

    def pick_file(self):
        """原生「打开文件」对话框；取消返回空串（浏览器模式下前端会降级为手输路径）。"""
        w = self._win()
        if not w:
            return ""
        try:
            res = w.create_file_dialog(
                webview.OPEN_DIALOG,
                directory=os.path.dirname(MAIN_DOC),
                allow_multiple=False,
                file_types=("文本文件 (*.txt)", "所有文件 (*.*)"),
            )
        except Exception:
            return ""
        return res[0] if res else ""

    def pick_files(self):
        """原生「打开文件」对话框，允许多选（批量导入 txt）。"""
        w = self._win()
        if not w:
            return []
        try:
            res = w.create_file_dialog(
                webview.OPEN_DIALOG,
                directory=os.path.dirname(MAIN_DOC),
                allow_multiple=True,
                file_types=("文本文件 (*.txt)", "所有文件 (*.*)"),
            )
        except Exception:
            return []
        if not res:
            return []
        if isinstance(res, str):
            return [res]
        return list(res)

    def pick_save(self, default_name):
        """原生「另存为」对话框；取消返回空串。"""
        w = self._win()
        if not w:
            return ""
        try:
            res = w.create_file_dialog(
                webview.SAVE_DIALOG,
                directory=os.path.dirname(MAIN_DOC),
                save_filename=default_name or "未命名.txt",
                file_types=("文本文件 (*.txt)", "所有文件 (*.*)"),
            )
        except Exception:
            return ""
        if not res:
            return ""
        return res if isinstance(res, str) else res[0]

    def pick_image(self):
        """原生「选择图片」对话框（书卡封面用）；取消返回空串。"""
        w = self._win()
        if not w:
            return ""
        try:
            res = w.create_file_dialog(
                webview.OPEN_DIALOG,
                directory=covers_dir(),
                allow_multiple=False,
                file_types=("图片 (*.jpg;*.jpeg;*.png;*.webp;*.gif)", "所有文件 (*.*)"),
            )
        except Exception:
            return ""
        if not res:
            return ""
        return res if isinstance(res, str) else res[0]

    def clipboard_get(self):
        """读系统剪贴板（右键「粘贴」用）。"""
        return _clipboard_get()

    def clipboard_set(self, text):
        """写系统剪贴板（右键「复制 / 剪切」用）。"""
        return _clipboard_set(text)

    def pos(self):
        w = self._win()
        return {"x": w.x, "y": w.y} if w else {"x": 0, "y": 0}

    def move(self, x, y):
        w = self._win()
        if w:
            w.move(int(x), int(y))
        return True


def _strip_caption(window):
    """去掉系统标题栏，同时保留四周可拖拽缩放。

    要点：只在 Win32 层去掉 WS_CAPTION 是没用的——WinForms 在窗口激活/resize 时
    会按 FormBorderStyle 把标题栏加回来（用户看到的就是「上面多了条系统标题栏」）。
    所以先用 pythonnet 把窗体的 FormBorderStyle 设成 None，再由 Win32 补回
    WS_THICKFRAME，让 Windows 负责边缘拖拽缩放。
    """
    try:
        from ctypes import wintypes

        user32 = ctypes.windll.user32
        user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
        user32.GetWindowLongW.restype = ctypes.c_long
        user32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_long]
        user32.SetWindowLongW.restype = ctypes.c_long
        user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int,
                                        ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                        ctypes.c_uint]
        user32.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
        user32.FindWindowW.restype = wintypes.HWND

        hwnd = 0
        # 1) 首选：WinForms 层把边框设成 None（框架层去掉标题栏，不会被还原）
        try:
            import clr  # noqa: F401  pythonnet 由 pywebview 一起打包

            clr.AddReference("System.Windows.Forms")
            from System.Windows.Forms import Application, FormBorderStyle

            forms = list(Application.OpenForms)
            if forms:
                form = forms[0]
                form.FormBorderStyle = getattr(FormBorderStyle, "None")
                hwnd = int(form.Handle)
                _boot_log("strip_caption: 窗体 %r 已设为无边框" % form.Text)
            else:
                _boot_log("strip_caption: Application.OpenForms 为空")
        except Exception as exc:
            _boot_log("strip_caption: pythonnet 路径失败 %s" % exc)

        # 2) 兜底：按窗口标题找
        if not hwnd:
            try:
                hwnd = int(user32.FindWindowW(None, "乱崎的无职工作台") or 0)
            except Exception:
                hwnd = 0
        if not hwnd:
            _boot_log("strip_caption: 拿不到窗口句柄")
            return

        GWL_STYLE = -16
        WS_CAPTION = 0x00C00000
        WS_THICKFRAME = 0x00040000
        WS_MINIMIZEBOX = 0x00020000
        WS_MAXIMIZEBOX = 0x00010000
        WS_SYSMENU = 0x00080000

        style = user32.GetWindowLongW(hwnd, GWL_STYLE)
        style = (style | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU) & ~WS_CAPTION
        user32.SetWindowLongW(hwnd, GWL_STYLE, style)

        SWP_NOSIZE = 0x0001
        SWP_NOMOVE = 0x0002
        SWP_NOZORDER = 0x0004
        SWP_FRAMECHANGED = 0x0020
        user32.SetWindowPos(hwnd, 0, 0, 0, 0, 0,
                            SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_FRAMECHANGED)

        after = user32.GetWindowLongW(hwnd, GWL_STYLE)
        _boot_log("strip_caption: style=0x%08X caption=%s thick=%s" % (
            after, bool(after & WS_CAPTION), bool(after & WS_THICKFRAME)))
    except Exception as exc:
        _boot_log("strip_caption 失败: %s" % exc)


def _watch_caption(window):
    """后台线程：持续保证窗口没有系统标题栏。

    WinForms 会在窗口激活 / 尺寸变化时按 FormBorderStyle 把 WS_CAPTION 加回来，
    所以这里轮询校正（开销只有两次 Get/SetWindowLong），不阻塞 GUI 线程。
    """
    def loop():
        try:
            user32 = ctypes.windll.user32
            user32.FindWindowW.argtypes = [ctypes.c_wchar_p, ctypes.c_wchar_p]
            user32.FindWindowW.restype = ctypes.c_void_p
            GWL_STYLE = -16
            WS_CAPTION = 0x00C00000
            WS_THICKFRAME = 0x00040000
            WS_MINIMIZEBOX = 0x00020000
            WS_MAXIMIZEBOX = 0x00010000
            WS_SYSMENU = 0x00080000
            SWP = 0x1 | 0x2 | 0x4 | 0x20        # NOSIZE | NOMOVE | NOZORDER | FRAMECHANGED

            hwnd = 0
            for _ in range(150):                 # 最多等 15 秒窗口出现
                hwnd = int(user32.FindWindowW(None, "乱崎的无职工作台") or 0)
                if hwnd:
                    break
                time.sleep(0.1)
            if not hwnd:
                _boot_log("watch_caption: 找不到窗口")
                return
            _boot_log("watch_caption: hwnd=%d" % hwnd)

            fixed = 0
            while True:
                try:
                    style = user32.GetWindowLongW(hwnd, GWL_STYLE)
                    if style & WS_CAPTION:
                        new = (style | WS_THICKFRAME | WS_MINIMIZEBOX |
                               WS_MAXIMIZEBOX | WS_SYSMENU) & ~WS_CAPTION
                        user32.SetWindowLongW(hwnd, GWL_STYLE, new)
                        user32.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP)
                        fixed += 1
                        if fixed <= 5:
                            _boot_log("watch_caption: 去掉标题栏 0x%08X -> 0x%08X" % (style, new))
                except Exception:
                    pass
                time.sleep(0.5)
        except Exception as exc:
            _boot_log("watch_caption 失败: %s" % exc)

    threading.Thread(target=loop, name="ws-caption", daemon=True).start()


def main():
    global PENDING_OPEN
    _boot_log("main enter, argv=%r" % (sys.argv,))
    set_app_id()
    serve_only = "--serve-only" in sys.argv

    # 「打开方式」把 txt 作为参数传进来时，放行该文件并记下待打开
    open_path = pick_open_arg(sys.argv)
    if open_path:
        EXTRA_ALLOWED.add(os.path.normcase(open_path))
        PENDING_OPEN = open_path

    # 只跑 HTTP 服务时不受单实例限制（调试 / 自动化测试用）
    if not serve_only and not single_instance():
        # 已经有实例在跑：把这次要打开的文件转交给它，自己退出
        if open_path:
            queue_open_request(open_path)
        print("乱崎的无职工作台已经在运行了。")
        return 0

    root = web_root()
    if not os.path.isdir(root):
        print("找不到 web 目录：", root)
        return 1

    httpd, port = start_server(root)
    url = "http://127.0.0.1:%d/index.html" % port

    # 只跑 HTTP 服务、不开窗口（调试 API / 自动化测试用）
    if "--serve-only" in sys.argv:
        print("http://127.0.0.1:%d/" % port, flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
        return 0

    framed = "--framed" in sys.argv          # 调试时用系统边框，便于移动窗口
    sw, sh = work_area()
    st = load_window_state()
    width = int(st.get("width") or min(1560, int(sw * 0.72)))
    height = int(st.get("height") or min(1040, int(sh * 0.80)))
    x = int(st.get("x", max(0, (sw - width) // 2)))
    y = int(st.get("y", max(0, (sh - height) // 2)))
    # 上次的位置可能来自别的显示器：落到屏幕外就回到居中
    if x < -width + 240 or x > sw - 240:
        x = max(0, (sw - width) // 2)
    if y < 0 or y > sh - 160:
        y = max(0, (sh - height) // 2)

    window = webview.create_window(
        "乱崎的无职工作台",
        url,
        width=width,
        height=height,
        x=x,
        y=y,
        min_size=(980, 640),
        frameless=not framed,
        easy_drag=False,                      # 自己实现标题栏拖动，避免干扰正文选择
        background_color="#12161c",
        js_api=Api(),
    )
    window  # noqa: B018 - 持有引用，防止被回收

    try:
        # private_mode 默认 True 会让 localStorage 每次启动都清空（音乐状态、滑块值全丢），
        # 这里改成持久化，并把 WebView2 的存储目录放进 data/，保持绿色目录自包含。
        storage = os.path.join(app_dir(), "data", "webview")
        try:
            os.makedirs(storage, exist_ok=True)
        except Exception:
            storage = None
        webview.start(
            debug=bool(os.environ.get("WS_DEBUG")),
            private_mode=False,
            storage_path=storage,
        )
    finally:
        httpd.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
