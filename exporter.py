# -*- coding: utf-8 -*-
"""exporter.py —— 导出相关：EPUB 3 生成（纯标准库）。

从 app.py 拆出来的独立模块：不依赖 HTTP、窗口或 app 的全局配置，
app.py 的 /api/export/epub 只需要 `from exporter import write_epub`。

注意：新增顶层 Python 模块时，所有「把 app.py 复制到临时目录」的地方都要一起复制：
tests/smoke_test.py、tests/ui.daily.mjs / ui.read.mjs / ui.serial.mjs / ui.app.mjs / ui.lore.mjs、
tests/music.memory.mjs、scripts/build.mjs。
"""
import os
import re
import time
import uuid
import zipfile

# XML 1.0 不允许的控制字符（除了 \t \n \r）
_XML_BAD = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _xml_esc(s):
    s = _XML_BAD.sub("", str(s or ""))
    return (s.replace("&", "&amp;").replace("<", "&lt;")
            .replace(">", "&gt;").replace('"', "&quot;"))


def _epub_body(text):
    ps = []
    for line in (text or "").splitlines():
        t = line.strip()
        if t:
            ps.append("<p>%s</p>" % _xml_esc(t))
    return "\n".join(ps) or "<p>（本章为空）</p>"


EPUB_CSS = (
    'body { font-family: "Microsoft YaHei", "Noto Sans CJK SC", serif;'
    " line-height: 1.85; margin: 0 6%; }\n"
    "h1 { font-size: 1.35em; margin: 1.6em 0 1.2em; }\n"
    "p { margin: 0 0 .85em; text-indent: 2em; }\n"
)


def write_epub(out_path, title, author, chapters):
    """[(章名, 正文)] → EPUB 3（同时带 toc.ncx 兼容旧阅读器）。

    纯标准库实现，不引第三方依赖；mimetype 必须是压缩包里的第一个文件且不压缩。
    """
    if not chapters:
        raise ValueError("还没有能导出的章节")
    book_id = "urn:uuid:" + str(uuid.uuid4())
    modified = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    n = len(chapters)

    def ch_file(i):
        return "ch%03d.xhtml" % i

    def ch_xhtml(name, body):
        return ('<?xml version="1.0" encoding="utf-8"?>\n'
                "<!DOCTYPE html>\n"
                '<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">\n'
                '<head><meta charset="utf-8"/><title>%s</title>'
                '<link rel="stylesheet" type="text/css" href="style.css"/></head>\n'
                "<body><h1>%s</h1>\n%s\n</body></html>\n"
                % (_xml_esc(name), _xml_esc(name), _epub_body(body)))

    container = ('<?xml version="1.0" encoding="utf-8"?>\n'
                 '<container version="1.0" '
                 'xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n'
                 '  <rootfiles><rootfile full-path="OEBPS/content.opf" '
                 'media-type="application/oebps-package+xml"/></rootfiles>\n'
                 "</container>\n")
    manifest = "\n".join(
        '    <item id="c%03d" href="%s" media-type="application/xhtml+xml"/>'
        % (i, ch_file(i)) for i in range(n))
    spine = "\n".join('    <itemref idref="c%03d"/>' % i for i in range(n))
    opf = ('<?xml version="1.0" encoding="utf-8"?>\n'
           '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" '
           'unique-identifier="bookid">\n'
           '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n'
           '    <dc:identifier id="bookid">%s</dc:identifier>\n'
           "    <dc:title>%s</dc:title>\n"
           "    <dc:language>zh-CN</dc:language>\n"
           "    <dc:creator>%s</dc:creator>\n"
           '    <meta property="dcterms:modified">%s</meta>\n'
           "  </metadata>\n"
           "  <manifest>\n"
           '    <item id="nav" href="nav.xhtml" '
           'media-type="application/xhtml+xml" properties="nav"/>\n'
           '    <item id="ncx" href="toc.ncx" '
           'media-type="application/x-dtbncx+xml"/>\n'
           '    <item id="css" href="style.css" media-type="text/css"/>\n'
           "%s\n  </manifest>\n"
           '  <spine toc="ncx">\n%s\n  </spine>\n</package>\n'
           % (book_id, _xml_esc(title), _xml_esc(author), modified, manifest, spine))
    nav_items = "\n".join(
        '      <li><a href="%s">%s</a></li>' % (ch_file(i), _xml_esc(chapters[i][0]))
        for i in range(n))
    nav = ('<?xml version="1.0" encoding="utf-8"?>\n'
           "<!DOCTYPE html>\n"
           '<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">\n'
           '<head><meta charset="utf-8"/><title>目录</title></head>\n'
           '<body><nav epub:type="toc" xmlns:epub="http://www.idpf.org/2007/ops">\n'
           "  <h1>目录</h1>\n  <ol>\n%s\n  </ol>\n</nav></body></html>\n" % nav_items)
    nav_points = "\n".join(
        '    <navPoint id="p%03d" playOrder="%d"><navLabel><text>%s</text></navLabel>'
        '<content src="%s"/></navPoint>'
        % (i, i + 1, _xml_esc(chapters[i][0]), ch_file(i)) for i in range(n))
    ncx = ('<?xml version="1.0" encoding="utf-8"?>\n'
           '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n'
           '  <head><meta name="dtb:uid" content="%s"/></head>\n'
           "  <docTitle><text>%s</text></docTitle>\n"
           "  <navMap>\n%s\n  </navMap>\n</ncx>\n"
           % (book_id, _xml_esc(title), nav_points))

    d = os.path.dirname(out_path)
    if d:
        os.makedirs(d, exist_ok=True)
    with zipfile.ZipFile(out_path, "w") as z:
        z.writestr("mimetype", "application/epub+zip",
                   compress_type=zipfile.ZIP_STORED)
        z.writestr("META-INF/container.xml", container,
                   compress_type=zipfile.ZIP_DEFLATED)
        z.writestr("OEBPS/style.css", EPUB_CSS, compress_type=zipfile.ZIP_DEFLATED)
        z.writestr("OEBPS/content.opf", opf, compress_type=zipfile.ZIP_DEFLATED)
        z.writestr("OEBPS/nav.xhtml", nav, compress_type=zipfile.ZIP_DEFLATED)
        z.writestr("OEBPS/toc.ncx", ncx, compress_type=zipfile.ZIP_DEFLATED)
        for i, (name, body) in enumerate(chapters):
            z.writestr("OEBPS/" + ch_file(i), ch_xhtml(name, body),
                       compress_type=zipfile.ZIP_DEFLATED)
    return out_path


# --------------------------------------------------------------------------- #
# DOCX 导出（最小 OOXML 包，纯标准库 zipfile；Word / WPS 都能打开）
# --------------------------------------------------------------------------- #
DOCX_CONTENT_TYPES = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    '<Default Extension="xml" ContentType="application/xml"/>'
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
    "</Types>"
)

DOCX_ROOT_RELS = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    "</Relationships>"
)

DOCX_DOC_RELS = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    "</Relationships>"
)

DOCX_STYLES = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    "<w:docDefaults>"
    '<w:rPrDefault><w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:hAnsi="Microsoft YaHei"/>'
    '<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault>'
    '<w:pPrDefault><w:pPr><w:spacing w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault>'
    "</w:docDefaults>"
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/>'
    '<w:pPr><w:jc w:val="center"/><w:spacing w:after="360"/></w:pPr>'
    '<w:rPr><w:b/><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr></w:style>'
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/>'
    '<w:pPr><w:spacing w:before="360" w:after="240"/><w:outlineLvl w:val="0"/></w:pPr>'
    '<w:rPr><w:b/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>'
    "</w:styles>"
)


def _docx_para(text, style="", first_line=None):
    """一个段落（纯文本 run）；style 用 styles.xml 里的样式 id。"""
    ppr = ""
    if style:
        ppr += '<w:pStyle w:val="%s"/>' % style
    if first_line:
        ppr += '<w:ind w:firstLine="%d"/>' % int(first_line)
    ppr = ("<w:pPr>%s</w:pPr>" % ppr) if ppr else ""
    return ('<w:p>%s<w:r><w:t xml:space="preserve">%s</w:t></w:r></w:p>'
            % (ppr, _xml_esc(text)))


def write_docx(out_path, title, chapters, indent=True):
    """[(章名, 正文)] → DOCX（12pt 正文、1.5 倍行距、首行缩进两个汉字）。"""
    body = []
    if title:
        body.append(_docx_para(title, "Title"))
    for name, text in chapters:
        if name:
            body.append(_docx_para(name, "Heading1"))
        for line in (text or "").splitlines():
            t = line.strip()
            if t:
                body.append(_docx_para(t, "", 480 if indent else None))
            else:
                body.append("<w:p/>")
    document = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>%s"
        '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
        '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>'
        "</w:sectPr>"
        "</w:body></w:document>" % "".join(body)
    )
    d = os.path.dirname(os.path.abspath(out_path))
    if d:
        os.makedirs(d, exist_ok=True)
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", DOCX_CONTENT_TYPES)
        z.writestr("_rels/.rels", DOCX_ROOT_RELS)
        z.writestr("word/document.xml", document)
        z.writestr("word/_rels/document.xml.rels", DOCX_DOC_RELS)
        z.writestr("word/styles.xml", DOCX_STYLES)
    return out_path
