# -*- coding: utf-8 -*-
"""epub.py —— EPUB 阅读解析（纯标准库，无第三方依赖）。

做三件事：
1. 读取 EPUB 的元数据、目录（EPUB3 nav / EPUB2 ncx）、章节与封面信息；
2. 把章节 XHTML 清洗成安全的白名单 HTML（去掉脚本/事件/外链，图片改写为
   /api/epub/asset 地址，书内跳转改为 data-chapter，脚注锚点保留）；
3. 按需从 zip 里取图片/封面字节（只允许图片扩展名，防路径穿越）。

注意：新增顶层 Python 模块时，所有「把 app.py 复制到临时目录」的地方都要一起复制：
tests/smoke_test.py、tests/ui.daily.mjs / ui.read.mjs / ui.serial.mjs / ui.app.mjs / ui.lore.mjs、
tests/music.memory.mjs、tests/onboarding.mjs、
tests/saveflow.mjs、tests/epub.mjs、scripts/build.mjs。
"""
import html
import os
import posixpath
import re
import threading
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile
from html.parser import HTMLParser


class EpubError(Exception):
    """解析/读取 EPUB 失败（带可直接展示给用户的中文原因）。"""


MAX_ZIP_ENTRIES = 4000
MAX_TOTAL_UNCOMPRESSED = 256 * 1024 * 1024
MAX_ENTRY_SIZE = 64 * 1024 * 1024

IMG_TYPES = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
    ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp",
}

# 保留的标签白名单（其余标签去掉标签本身，保留内部文字）
ALLOWED_TAGS = {
    "p", "br", "hr", "div", "span", "h1", "h2", "h3", "h4", "h5", "h6",
    "blockquote", "ul", "ol", "li", "dl", "dt", "dd",
    "em", "strong", "b", "i", "u", "s", "sub", "sup", "small", "mark",
    "a", "img", "figure", "figcaption",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
    "ruby", "rt", "rp", "code", "pre", "section", "article", "aside",
    "header", "footer", "cite", "q", "abbr", "del", "ins",
}
VOID_TAGS = {"br", "hr", "img"}
SKIP_TAGS = {
    "script", "style", "iframe", "object", "embed", "math",
    "form", "input", "button", "select", "textarea", "link", "meta",
    "base", "noscript", "template", "canvas", "audio", "video", "source",
    "head", "title",
}
# 这些「跳过」标签是 HTML5 里没有结束标签的空元素：遇到它们不能把 skip 加 1，
# 否则后面的内容全被当成 skip 内层吞掉（整章/整目录消失）
SKIP_VOID = {"meta", "link", "base", "input", "embed", "source"}
# SVG 里只认 <image>（EPUB 常用 <svg><image xlink:href=.../></svg> 包插图），其余图形标签忽略
SVG_IGNORE_TAGS = {
    "svg", "g", "defs", "path", "circle", "ellipse", "rect", "line",
    "polyline", "polygon", "text", "tspan", "use", "symbol", "clippath",
    "mask", "lineargradient", "radialgradient", "stop", "pattern", "marker",
    "filter", "desc", "image",
}
ALLOWED_ATTRS = {"id", "title", "lang", "dir", "alt", "colspan", "rowspan", "scope", "abbr"}
SAFE_ID_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_.:-]{0,80}$")


def _local(tag):
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def _norm_zip_name(name):
    n = str(name or "").replace("\\", "/")
    while n.startswith("./"):
        n = n[2:]
    n = posixpath.normpath(n)
    if not n or n in (".", "..") or n.startswith("../") or n.startswith("/") or ":" in n.split("/")[0]:
        return None
    return n


def _strip_tags(s):
    s = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", s or "")
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def _clean_title(s):
    t = _strip_tags(s)
    return t[:120] if t else ""


# --------------------------------------------------------------------------- #
# zip 安全检查
# --------------------------------------------------------------------------- #
class _SafeZip:
    def __init__(self, path):
        try:
            self.z = zipfile.ZipFile(path, "r")
        except (zipfile.BadZipFile, OSError) as exc:
            raise EpubError("不是有效的 EPUB 文件（%s）" % exc.__class__.__name__) from exc
        infos = self.z.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            self.close()
            raise EpubError("EPUB 文件条目过多，无法打开")
        total = 0
        self.names = set()
        self.sizes = {}
        self.infos = {}
        self.total_read = 0
        for info in infos:
            if info.flag_bits & 0x1:
                self.close()
                raise EpubError("暂时还打不开加密的 EPUB")
            name = _norm_zip_name(info.filename)
            if name is None:
                self.close()
                raise EpubError("EPUB 内含非法路径，已拒绝打开")
            total += int(info.file_size or 0)
            if total > MAX_TOTAL_UNCOMPRESSED or int(info.file_size or 0) > MAX_ENTRY_SIZE:
                self.close()
                raise EpubError("EPUB 解压后过大，无法打开")
            self.names.add(name)
            self.sizes[name] = int(info.file_size or 0)
            self.infos[name] = info

    def has(self, name):
        return name in self.names

    def read(self, name):
        n = _norm_zip_name(name)
        if not n or n not in self.names:
            raise EpubError("EPUB 内缺少文件：%s" % name)
        chunks = []
        entry_len = 0
        with self.z.open(self.infos[n]) as src:
            while True:
                buf = src.read(256 * 1024)
                if not buf:
                    break
                entry_len += len(buf)
                if entry_len > MAX_ENTRY_SIZE:
                    raise EpubError("EPUB 内文件过大：%s" % name)
                self.total_read += len(buf)
                if self.total_read > MAX_TOTAL_UNCOMPRESSED:
                    raise EpubError("EPUB 解压后过大，无法打开")
                chunks.append(buf)
        return b"".join(chunks)

    def read_text(self, name):
        return self.read(name).decode("utf-8", "replace")

    def close(self):
        try:
            self.z.close()
        except Exception:
            pass


def _resolve(base_dir, href):
    """把 EPUB 内的相对 href 解析成 zip 内规范化路径；越界/为空返回 None。"""
    if not href:
        return None
    raw = str(href).strip()
    # 去掉 fragment / query
    raw = raw.split("#", 1)[0].split("?", 1)[0]
    if not raw:
        return None
    if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", raw):
        return None                # http: / mailto: 等外链
    raw = urllib.parse.unquote(raw)
    joined = posixpath.join(base_dir or "", raw)
    return _norm_zip_name(joined)


# --------------------------------------------------------------------------- #
# 目录解析
# --------------------------------------------------------------------------- #
class _NavParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.nav_depth = 0
        self.nav_count = 0
        self.toc_nav = -1
        self.depth = 0
        self.in_toc = False
        self.cur = None
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if tag in SKIP_TAGS:
            if tag not in SKIP_VOID:
                self.skip += 1
            return
        if self.skip:
            return
        a = dict(attrs)
        if tag == "nav":
            self.nav_depth += 1
            if self.nav_depth == 1:
                self.nav_count += 1
                typ = (a.get("epub:type") or a.get("type") or "").lower()
                if "toc" in typ or self.toc_nav < 0:
                    if self.toc_nav < 0 or "toc" in typ:
                        self.toc_nav = self.nav_count
                self.in_toc = (self.nav_count == self.toc_nav)
            return
        if not self.in_toc:
            return
        if tag in ("ol", "ul"):
            self.depth += 1
        elif tag == "a":
            self.cur = {"href": a.get("href") or "", "text": "", "level": max(1, self.depth)}

    def handle_startendtag(self, tag, attrs):
        tag = tag.lower()
        if tag in ("br", "hr", "img", "meta", "link", "input"):
            return
        self.handle_starttag(tag, attrs)
        if tag not in SKIP_TAGS:
            self.handle_endtag(tag)

    def handle_data(self, data):
        if self.skip or not self.cur:
            return
        self.cur["text"] += data

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag in SKIP_TAGS:
            if tag not in SKIP_VOID:
                self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        if not self.in_toc:
            return
        if tag == "a" and self.cur is not None:
            if self.cur["href"]:
                self.links.append(self.cur)
            self.cur = None
        elif tag in ("ol", "ul"):
            self.depth = max(0, self.depth - 1)
        elif tag == "nav":
            self.nav_depth = max(0, self.nav_depth - 1)
            self.in_toc = False


def _parse_nav(text):
    p = _NavParser()
    try:
        p.feed(text or "")
        p.close()
    except Exception:
        pass
    return p.links


def _parse_ncx(text):
    out = []
    try:
        root = ET.fromstring(text.encode("utf-8", "replace"))
    except Exception:
        return out

    def walk(el, level):
        for ch in list(el):
            if _local(ch.tag) == "navPoint":
                label = ""
                src = ""
                for sub in list(ch):
                    lt = _local(sub.tag)
                    if lt == "navLabel":
                        for t in sub.iter():
                            if _local(t.tag) == "text" and t.text:
                                label += t.text
                    elif lt == "content":
                        src = sub.get("src") or ""
                if src:
                    out.append({"href": src, "text": label, "level": level})
                walk(ch, level + 1)

    for nm in root.iter():
        if _local(nm.tag) == "navMap":
            walk(nm, 1)
            break
    return out


# --------------------------------------------------------------------------- #
# 章节 HTML 净化
# --------------------------------------------------------------------------- #
class _Sanitizer(HTMLParser):
    def __init__(self, book_path, base_dir, zip_names, spine_index, chapter_index):
        super().__init__(convert_charrefs=True)
        self.book_path = book_path
        self.base_dir = base_dir
        self.zip_names = zip_names
        self.spine_index = spine_index
        self.chapter_index = chapter_index
        self.out = []
        self.text = []
        self.skip = 0
        self.stack = []

    def _asset_url(self, href):
        return ("/api/epub/asset?path=" + urllib.parse.quote(self.book_path, safe="") +
                "&href=" + urllib.parse.quote(href, safe=""))

    def _attr(self, k, v):
        if k == "id" and v and SAFE_ID_RE.match(v):
            return ' id="%s"' % html.escape(v, quote=True)
        if k in ALLOWED_ATTRS and v is not None:
            return ' %s="%s"' % (k, html.escape(str(v)[:400], quote=True))
        return ""

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if tag in SKIP_TAGS:
            if tag not in SKIP_VOID:
                self.skip += 1
            return
        if self.skip:
            return
        a = dict(attrs)
        if tag in ("html", "body"):
            return
        if tag in SVG_IGNORE_TAGS:
            if tag != "image":
                return
            src = _resolve(self.base_dir, a.get("xlink:href") or a.get("href") or a.get("src") or "")
            if not src or src not in self.zip_names:
                return
            if os.path.splitext(src)[1].lower() not in IMG_TYPES:
                return
            self.out.append('<img src="%s">' % html.escape(self._asset_url(src), quote=True))
            return
        if tag not in ALLOWED_TAGS:
            return
        if tag == "img":
            src = _resolve(self.base_dir, a.get("src") or "")
            if not src or src not in self.zip_names:
                return
            ext = os.path.splitext(src)[1].lower()
            if ext not in IMG_TYPES:
                return
            attrs_html = ' src="%s"' % html.escape(self._asset_url(src), quote=True)
            if a.get("alt") is not None:
                attrs_html += ' alt="%s"' % html.escape(str(a.get("alt"))[:200], quote=True)
            self.out.append("<img%s>" % attrs_html)
            return
        if tag == "a":
            href = (a.get("href") or "").strip()
            if href.startswith("#") and len(href) > 1:
                self.out.append('<a class="epub-anchor-link" href="%s">' % html.escape(href[:200], quote=True))
                self.stack.append("a")
            else:
                target = _resolve(self.base_dir, href)
                idx = self.spine_index.get(os.path.normcase(target)) if target else None
                if idx is not None:
                    cls = "epub-jump"
                    extra = ' data-chapter="%d"' % idx
                    self.out.append('<a class="%s" href="%s"%s>' % (
                        cls, "#", extra))
                    self.stack.append("a")
                else:
                    # 外链/无法解析：保留文字，不保留可点击链接
                    self.out.append("<span>")
                    self.stack.append("span")
            return
        attrs_html = ""
        if tag in ("td", "th"):
            for k in ("colspan", "rowspan"):
                if a.get(k):
                    attrs_html += ' %s="%s"' % (k, html.escape(str(a.get(k))[:4], quote=True))
            if a.get("scope"):
                attrs_html += ' scope="%s"' % html.escape(str(a.get("scope"))[:10], quote=True)
        if a.get("id") and SAFE_ID_RE.match(a.get("id")):
            attrs_html += ' id="%s"' % html.escape(a.get("id"), quote=True)
        if a.get("title"):
            attrs_html += ' title="%s"' % html.escape(str(a.get("title"))[:200], quote=True)
        if tag in VOID_TAGS:
            self.out.append("<%s%s>" % (tag, attrs_html))
        else:
            self.out.append("<%s%s>" % (tag, attrs_html))
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        tag = tag.lower()
        if tag in ("br", "hr", "img"):
            self.handle_starttag(tag, attrs)
            return
        if tag in SKIP_TAGS:
            return
        depth = len(self.stack)
        self.handle_starttag(tag, attrs)
        if len(self.stack) > depth:
            self.handle_endtag(self.stack[-1])     # 关掉真正入栈的那个（外链 <a> 会换成 span）

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag in SKIP_TAGS:
            if tag not in SKIP_VOID:
                self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        if tag in VOID_TAGS or tag in ("html", "body"):
            return
        if tag in self.stack:
            while self.stack:
                t = self.stack.pop()
                self.out.append("</%s>" % t)
                if t == tag:
                    break

    def handle_data(self, data):
        if self.skip:
            return
        self.text.append(data)
        self.out.append(html.escape(data, quote=False))

    def handle_comment(self, data):
        pass

    def handle_decl(self, decl):
        pass

    def handle_pi(self, data):
        pass

    def entityref(self, name):
        pass


def _sanitize_chapter(book_path, base_dir, zip_names, spine_index, chapter_index, xhtml):
    p = _Sanitizer(book_path, base_dir, zip_names, spine_index, chapter_index)
    try:
        p.feed(xhtml or "")
        p.close()
    except Exception:
        # 宽松 HTML 兜底：尽可能保留已解析内容
        pass
    while p.stack:
        p.out.append("</%s>" % p.stack.pop())
    html_out = "".join(p.out).strip()
    text = re.sub(r"\s+", " ", "".join(p.text)).strip()
    return html_out, text


def _strip_dup_title(html_out, title):
    """章节正文开头（可带一层或多层开头 div）若自带的 h1/h2 与章节标题相同，去掉重复标题。"""
    if not html_out or not title:
        return html_out
    m = re.match(r'^(\s*(?:<(?:div|header|section|article|main)[^>]*>\s*)*)<h([1-3])[^>]*>(.*?)</h\2>\s*', html_out, re.S)
    if not m:
        return html_out
    inner = re.sub(r"(?s)<[^>]+>", "", m.group(3))
    if re.sub(r"\s+", "", html.unescape(inner)) == re.sub(r"\s+", "", title):
        return m.group(1) + html_out[m.end():]
    return html_out


def _first_heading(raw):
    m = re.search(r"(?is)<h([1-3])[^>]*>(.*?)</h\1>", raw or "")
    return _clean_title(m.group(2)) if m else ""


def _doc_title(raw):
    m = re.search(r"(?is)<title[^>]*>(.*?)</title>", raw or "")
    return _clean_title(m.group(1)) if m else ""


# --------------------------------------------------------------------------- #
# 解析主入口
# --------------------------------------------------------------------------- #
_CACHE = {}
_CACHE_LOCK = threading.Lock()
_CACHE_MAX = 3


def _parse(path):
    z = _SafeZip(path)
    try:
        if not z.has("META-INF/container.xml"):
            raise EpubError("不是有效的 EPUB：缺少 META-INF/container.xml")
        container = z.read_text("META-INF/container.xml")
        m = re.search(r'full-path\s*=\s*"([^"]+)"', container)
        if not m:
            m = re.search(r"full-path\s*=\s*'([^']+)'", container)
        if not m:
            raise EpubError("不是有效的 EPUB：找不到 OPF 文件")
        opf_path = _norm_zip_name(urllib.parse.unquote(m.group(1)))
        if not opf_path or not z.has(opf_path):
            raise EpubError("不是有效的 EPUB：找不到 OPF 文件")
        opf_base = posixpath.dirname(opf_path)

        try:
            root = ET.fromstring(z.read(opf_path))
        except Exception as exc:
            raise EpubError("EPUB 的 OPF 无法解析：%s" % exc.__class__.__name__) from exc

        meta = {"title": "", "author": "", "language": "", "publisher": "", "description": ""}
        manifest = {}
        spine_ids = []
        cover_id = ""
        ncx_id = ""
        nav_href = ""
        for el in root.iter():
            tag = _local(el.tag)
            if tag == "title" and el.text and not meta["title"]:
                meta["title"] = _clean_title(el.text)
            elif tag == "creator" and el.text:
                meta["author"] = (meta["author"] + " / " if meta["author"] else "") + _clean_title(el.text)
            elif tag == "language" and el.text and not meta["language"]:
                meta["language"] = _clean_title(el.text)
            elif tag == "publisher" and el.text and not meta["publisher"]:
                meta["publisher"] = _clean_title(el.text)
            elif tag == "description" and el.text and not meta["description"]:
                meta["description"] = _strip_tags(el.text)[:500]
            elif tag == "meta" and (el.get("name") or "").lower() == "cover":
                cover_id = el.get("content") or ""
            elif tag == "item":
                iid = el.get("id") or ""
                href = el.get("href") or ""
                props = (el.get("properties") or "").lower()
                resolved = _resolve(opf_base, href)
                manifest[iid] = {
                    "href": resolved or "",
                    "type": el.get("media-type") or "",
                    "props": props,
                }
                if "nav" in props.split() and resolved:
                    nav_href = resolved
                if iid and (el.get("media-type") or "") == "application/x-dtbncx+xml":
                    ncx_id = iid
            elif tag == "spine":
                toc = el.get("toc") or ""
                if toc:
                    ncx_id = ncx_id or toc
            elif tag == "itemref":
                idref = el.get("idref") or ""
                if idref:
                    spine_ids.append(idref)

        if not spine_ids:
            raise EpubError("这本 EPUB 里没找到能读的章节（spine 为空）")
        if not nav_href:
            for it in manifest.values():
                if "nav" in (it.get("props") or "").split():
                    nav_href = it.get("href") or ""
                    break
        cover_href = ""
        if cover_id and cover_id in manifest:
            cover_href = manifest[cover_id]["href"]
        if not cover_href:
            for it in manifest.values():
                if "cover-image" in (it.get("props") or "").split():
                    cover_href = it.get("href") or ""
                    break
        if cover_href and (not z.has(cover_href) or
                           os.path.splitext(cover_href)[1].lower() not in IMG_TYPES):
            cover_href = ""

        # 阅读顺序里的 xhtml 文件
        spine_paths = []
        for sid in spine_ids:
            it = manifest.get(sid)
            if not it or not it["href"]:
                continue
            p = it["href"]
            t = (it.get("type") or "").lower()
            if t and "html" not in t:
                continue
            if z.has(p):
                spine_paths.append(p)
        if not spine_paths:
            raise EpubError("这本 EPUB 里没找到能读的章节")
        spine_index = {os.path.normcase(p): i for i, p in enumerate(spine_paths)}

        # 目录标题：EPUB3 nav 优先，回退 EPUB2 ncx
        toc_raw = []
        if nav_href and z.has(nav_href):
            toc_raw = _parse_nav(z.read_text(nav_href))
            nav_base = posixpath.dirname(nav_href)
        else:
            nav_base = opf_base
        if not toc_raw and ncx_id and ncx_id in manifest and manifest[ncx_id]["href"] and z.has(manifest[ncx_id]["href"]):
            toc_raw = _parse_ncx(z.read_text(manifest[ncx_id]["href"]))
            nav_base = posixpath.dirname(manifest[ncx_id]["href"])
        toc_titles = {}
        for it in toc_raw:
            target = _resolve(nav_base, it.get("href") or "")
            if not target:
                continue
            idx = spine_index.get(os.path.normcase(target))
            if idx is None:
                continue
            title = _clean_title(it.get("text") or "")
            if title and idx not in toc_titles:
                toc_titles[idx] = title

        chapters = []
        title_fallback = []
        kept_old_to_new = {}
        for old_i, sp in enumerate(spine_paths):
            raw = z.read_text(sp)
            html_out, text = _sanitize_chapter(
                path, posixpath.dirname(sp), z.names, spine_index, old_i, raw)
            if not text and "<img" not in html_out:
                continue
            title = toc_titles.get(old_i) or _first_heading(raw)
            fallback = False
            if not title:
                title = _doc_title(raw)
                fallback = True
            if not title:
                title = "第 %d 章" % (len(chapters) + 1)
            html_out = _strip_dup_title(html_out, title)
            chapters.append({
                "title": title,
                "html": html_out or "<p>（本章为空）</p>",
                "text": text,
                "chars": len(re.sub(r"\s", "", text)),
                "source": sp,
            })
            title_fallback.append(fallback)
            kept_old_to_new[old_i] = len(chapters) - 1

        if not chapters:
            raise EpubError("这本 EPUB 里没找到能读的章节")

        # 真实 EPUB 里常见：多章共用同一个 <title>（例如 Project Gutenberg 中文书）
        # 这种回退出来的同名标题没有辨识度，改成「第 N 章」；目录/首标题给出的名字保持不动。
        from collections import Counter
        title_counts = Counter(c["title"] for c in chapters)
        for ci, c in enumerate(chapters):
            if title_counts[c["title"]] > 1 and title_fallback[ci]:
                new_title = "第 %d 章" % (ci + 1)
                bump = 2
                while any(x["title"] == new_title for x in chapters):
                    new_title = "第 %d 章 (%d)" % (ci + 1, bump)
                    bump += 1
                c["title"] = new_title
        # 目录如果只覆盖极少数章节（比如只剩版权页链接），把没覆盖的章节按阅读顺序补进去
        sparse_toc = any(title_fallback)

        toc = []
        seen = set()
        for it in toc_raw:
            target = _resolve(nav_base, it.get("href") or "")
            if not target:
                continue
            old_idx = spine_index.get(os.path.normcase(target))
            if old_idx is None or old_idx not in kept_old_to_new:
                continue
            ci = kept_old_to_new[old_idx]
            title = _clean_title(it.get("text") or "")
            if not title:
                continue
            key = (ci, title)
            if key in seen:
                continue
            seen.add(key)
            toc.append({"title": title, "chapter": ci, "level": max(1, min(4, int(it.get("level") or 1)))})
        if not toc:
            toc = [{"title": c["title"], "chapter": i, "level": 1} for i, c in enumerate(chapters)]
        elif sparse_toc:
            have = {t["chapter"] for t in toc}
            if len(have) < len(chapters):
                for ci, c in enumerate(chapters):
                    if ci not in have:
                        toc.append({"title": c["title"], "chapter": ci, "level": 1})
                toc.sort(key=lambda t: (t["chapter"], t["level"]))

        title = meta["title"] or os.path.splitext(os.path.basename(path))[0]
        total_chars = sum(c["chars"] for c in chapters)
        return {
            "path": path,
            "title": title,
            "author": meta["author"],
            "language": meta["language"],
            "publisher": meta["publisher"],
            "description": meta["description"],
            "cover_href": cover_href,
            "toc": toc,
            "chapters": chapters,
            "chars": total_chars,
        }
    finally:
        z.close()


def load_epub(path):
    """解析并缓存 EPUB；文件变化后自动失效。失败抛 EpubError。"""
    try:
        st = os.stat(path)
    except OSError:
        raise EpubError("找不到文件") from None
    key = os.path.normcase(os.path.abspath(path))
    sig = (st.st_mtime_ns, st.st_size)
    with _CACHE_LOCK:
        hit = _CACHE.pop(key, None)
        if hit and hit[0] == sig:
            _CACHE[key] = hit
            return hit[1]
    data = _parse(path)
    data["sig"] = sig
    with _CACHE_LOCK:
        _CACHE[key] = (sig, data)
        while len(_CACHE) > _CACHE_MAX:
            _CACHE.pop(next(iter(_CACHE)))
    return data


def chapter(data, index):
    i = max(0, min(int(index or 0), len(data["chapters"]) - 1))
    c = data["chapters"][i]
    return {
        "index": i,
        "title": c["title"],
        "html": c["html"],
        "text": c["text"],
        "chars": c["chars"],
    }


def get_asset(path, href):
    """读取 EPUB 内的图片资源，返回 (bytes, content_type)。"""
    n = _norm_zip_name(urllib.parse.unquote(str(href or "")))
    if not n:
        raise EpubError("非法资源路径")
    ext = os.path.splitext(n)[1].lower()
    if ext not in IMG_TYPES:
        raise EpubError("只允许读取书内图片")
    z = _SafeZip(path)
    try:
        if not z.has(n):
            raise EpubError("这本书里没找到这张图片")
        return z.read(n), IMG_TYPES[ext]
    finally:
        z.close()
