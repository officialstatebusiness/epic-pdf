"""EPIC PDF, Linux app: the parts that need no window and no desktop library.

Where files may be written, saving a file whole, page numbers and edge lines, the closing rule, reading the answers of
helper programs. Plain Python 3.8 or later, so linux/tests checks it on any system. epicpdf.py is the app itself.
"""
import os
import re
import stat
import tempfile
import time


class HostError(Exception):
    """Something went wrong, in words the editor shows to the person."""


# ---- where the page may have files written (the same rule as windows/WriteGate.cs and the Mac app) ----

def clean(path):
    """The real path a write would reach, with every link followed; "" (never allowed) for a path that is not full, a
    link that leads nowhere or links in a circle."""
    if not path or "\0" in path or not os.path.isabs(path):
        return ""
    cur = os.path.normpath(path)
    if cur.startswith("//"):
        cur = cur[1:]
    walk, parts = "/", [p for p in cur.split("/") if p]
    for i, part in enumerate(parts):
        nxt = os.path.join(walk, part)
        if os.path.islink(nxt):
            if not os.path.exists(nxt):
                return ""
            nxt = os.path.realpath(nxt)
        elif not os.path.lexists(nxt):
            return os.path.join(walk, *parts[i:])     # nothing further exists, so nothing further is a link
        walk = nxt
    return walk


def within(path, folder):
    p, f = clean(path), clean(folder)
    if not p or not f or f == "/":                    # never the whole disk
        return False
    return p == f or p.startswith(f + "/")


def may_write(path, chosen, own):
    """A file the person chose, or one inside an own folder (not the folder itself)."""
    p = clean(path)
    if not p:
        return False
    return p in chosen or any(within(p, f) and p != clean(f) for f in own)


def may_fill(folder, own):
    """A folder to put a new file in with no dialog: only an own folder or one inside it."""
    return bool(clean(folder)) and any(within(folder, f) for f in own)


def remember(chosen, paths, most=2000):
    """The chosen files, newest last, each once."""
    for raw in paths:
        p = clean(raw)
        if not p or "\n" in p:
            continue
        if p in chosen:
            chosen.remove(p)
        chosen.append(p)
    del chosen[:-most]
    return chosen


# ---- saving ----

def write_file(path, data):
    """Saves the whole file or nothing: the new contents go to a file beside it and take its place when complete."""
    real = clean(path)
    if not real:
        raise HostError("The file could not be saved there.")
    if os.path.isdir(real):
        raise HostError("There is a folder with that name.")
    try:
        mode = stat.S_IMODE(os.stat(real).st_mode)
        if not os.access(real, os.W_OK):
            raise HostError("This file is read-only.")
    except FileNotFoundError:
        mode = None
    folder = os.path.dirname(real)
    try:
        fd, tmp = tempfile.mkstemp(prefix=".epic-", suffix=".tmp", dir=folder)
    except PermissionError:
        if mode is None:
            raise HostError("EPIC PDF may not write in this folder.")
        with open(real, "r+b") as f:                  # the folder takes no new files, but this file may be changed
            f.write(data)
            f.truncate()
            f.flush()
            os.fsync(f.fileno())
        return real
    except FileNotFoundError:
        raise HostError("That folder is no longer there.")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        if mode is None:
            mask = os.umask(0)
            os.umask(mask)
            mode = 0o666 & ~mask
        os.chmod(tmp, mode)
        os.replace(tmp, real)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    return real


def free_name(path):
    if not os.path.lexists(path):
        return path
    stem, ext = os.path.splitext(path)
    i = 2
    while os.path.lexists("%s %d%s" % (stem, i, ext)):
        i += 1
    return "%s %d%s" % (stem, i, ext)


def new_name(typed, ending):
    """The name typed for a file, checked, with the ending it had (ending: with its dot, or empty)."""
    n = (typed or "").strip()
    if ending and n.lower().endswith(ending.lower()):
        n = n[:-len(ending)].strip()
    bad = not n or n.startswith(".") or n.endswith(".") or any(c in n for c in '/\\:*?"<>|') or any(ord(c) < 32 for c in n)
    if bad or len((n + ending).encode("utf-8")) > 200:
        raise HostError("That name cannot be used for a file.")
    return n + ending


def plain_name(name, other="Untitled"):
    """Only the last part of a name the page sent: no folders."""
    n = os.path.basename((name or "").replace("\0", ""))
    return other if n in ("", ".", "..") else n


def loose_file(path, chosen, designs):
    """A file that may be renamed or put in the Trash: an ordinary one (no folder, no link) that the person chose or
    that is in the designs folder."""
    if not path or not os.path.isabs(path) or not os.path.lexists(path):
        raise HostError("This file is no longer there.")
    if os.path.islink(path) or not os.path.isfile(path) or not may_write(path, chosen, [designs]):
        raise HostError("EPIC PDF may not change this file. Open it once with File \u25b8 Open, then try again.")
    return path


def rename_file(path, name):
    to = os.path.join(os.path.dirname(path), new_name(name, os.path.splitext(path)[1]))
    if to == path:
        return to
    if os.path.lexists(to) and not (to.lower() == path.lower() and os.path.samefile(to, path)):
        raise HostError("There is already a file with that name in this folder.")
    try:
        os.rename(path, to)
    except OSError:
        raise HostError("The file could not be renamed.")
    return to


DESIGNS = (".epic", ".kristal", ".pdf", ".docx", ".epicsheet", ".xlsx", ".csv")


def list_designs(folder):
    out = []
    for e in os.scandir(folder):
        if e.name.startswith(".") or os.path.splitext(e.name)[1].lower() not in DESIGNS or not e.is_file():
            continue
        s = e.stat()
        out.append({"name": e.name, "path": e.path, "t": s.st_mtime * 1000, "size": s.st_size})
    return sorted(out, key=lambda d: -d["t"])


def file_info(path):
    if not path or not os.path.isfile(path):
        return {"exists": False}
    s = os.stat(path)
    # most Linux file systems do not tell programs when a file was made
    return {"exists": True, "size": s.st_size, "created": getattr(s, "st_birthtime", s.st_mtime) * 1000, "changed": s.st_mtime * 1000}


def script_path(out, name):
    """Where a script's file goes: only inside its output folder."""
    root = os.path.realpath(out)
    dest = os.path.realpath(os.path.join(root, name or ""))
    if not name or os.path.isabs(name) or not dest.startswith(root + "/"):
        raise HostError("Scripts can only write inside the output folder: %s" % name)
    return dest


def add_log(folder, line):
    os.makedirs(folder, exist_ok=True)
    f = os.path.join(folder, "speed.log")
    if os.path.exists(f) and os.path.getsize(f) > 500000:
        os.replace(f, os.path.join(folder, "speed-old.log"))
    with open(f, "a", encoding="utf-8") as o:
        o.write(line[:600] + "\n")


# ---- the editor's own files ----

MIME = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png",
        ".jpg": "image/jpeg", ".json": "application/json", ".woff2": "font/woff2"}


def web_file(root, path):
    """(file, type) for an address inside the app; None when it is not one of the editor's files."""
    root = os.path.realpath(root)
    f = os.path.realpath(os.path.join(root, (path or "/").lstrip("/") or "index.html"))
    if not f.startswith(root + "/") or not os.path.isfile(f):
        return None
    return f, MIME.get(os.path.splitext(f)[1].lower(), "application/octet-stream")


def web_address(url):
    """A link that may be handed to the person's browser or mail app."""
    if not re.match(r"(?i)^(https?://[^\s/]|mailto:[^\s])[^\s\x00-\x1f]*$", url or ""):
        raise HostError("That is not a web or mail address")
    return url


def search_address(engine, query):
    from urllib.parse import quote
    q = (query or "").strip()
    if re.match(r"(?i)^https?://\S+$", q):
        return q
    if re.match(r"^[^\s:]+\.[^\s.]+$", q):             # "example.org/page"
        return "https://" + q
    if not re.match(r"(?i)^https://\S*%s", engine or ""):
        raise HostError("That search address does not work. Pick another one in the app.")
    return engine.replace("%s", quote(q, safe=""))


# ---- closing ----

QUIET = 8.0


def quit_step(calls_running, silent_for, edited):
    """While waiting for the editor's "may I close?": "wait" while it works or was heard from in the last 8 seconds;
    a silent page is let go ("go") with nothing unsaved, and with unsaved work the person is asked ("ask")."""
    if calls_running > 0 or silent_for < QUIET:
        return "wait"
    return "ask" if edited else "go"


# ---- work in steps ----

def run_steps(work, done, fail):
    """Runs a command that waits in the middle. `work` is a generator; each thing it yields is a function that takes
    (ok, bad) and calls one of them once, later or at once. The command goes on with the value given to ok."""
    def go(kind, value):
        try:
            step = work.send(value) if kind == "ok" else work.throw(value)
        except StopIteration as e:
            return done(e.value)
        except Exception as e:                        # every failure is told to the page, in words
            return fail(e)
        used = []

        def once(k):
            def call(v=None):
                if not used:
                    used.append(1)
                    go(k, v if k == "ok" or isinstance(v, BaseException) else HostError(str(v)))
            return call
        try:
            step(once("ok"), once("bad"))
        except Exception as e:
            once("bad")(e)
    go("ok", None)


# ---- pages ----

PT = 0.75                                             # one page unit (1/96 inch) in points


def num(a, key, other):
    v = a.get(key)
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else float(other)


def page_sizes(a):
    """[(w, h)] in page units: one per page, always at least one."""
    out = [(num(p, "w", 816), num(p, "h", 1056)) for p in (a.get("pages") or []) if isinstance(p, dict)]
    return out or [(816.0, 1056.0)]


def size_groups(sizes):
    """Pages of one size are made in one go: [((w, h), [page numbers from 0])]."""
    groups = {}
    for i, s in enumerate(sizes):
        groups.setdefault(s, []).append(i)
    return list(groups.items())


def only_pages(keep, w):
    """Style rules that leave only some of the stacked pages (the .pg blocks), each on its own sheet."""
    show = ",".join("body>.pg:nth-of-type(%d)" % (i + 1) for i in keep)
    last = "body>.pg:nth-of-type(%d)" % (keep[-1] + 1)
    return ("html,body{width:%gpx!important}body>.pg{display:none!important}%s{display:block!important}"
            "%s{break-after:auto!important;page-break-after:auto!important}" % (w, show, last))


def without_page_rules(html):
    """Takes the @page rules out of the page's style blocks: paper and margins are set by the print job, and would
    count twice. Rules inside (the margin boxes of a written document) go with them."""
    def style(m):
        css, out, i = m.group(2), [], 0
        while True:
            at = css.find("@page", i)
            if at < 0:
                out.append(css[i:])
                break
            out.append(css[i:at])
            j = css.find("{", at)
            if j < 0:
                break
            depth, j, quote = 1, j + 1, ""
            while j < len(css) and depth:
                c = css[j]
                if quote:
                    if c == "\\":
                        j += 1
                    elif c == quote:
                        quote = ""
                elif c in "\"'":
                    quote = c
                elif c == "{":
                    depth += 1
                elif c == "}":
                    depth -= 1
                j += 1
            i = j
        return m.group(1) + "".join(out) + m.group(3)
    return re.sub(r"(?is)(<style[^>]*>)(.*?)(</style>)", style, html)


def counted(n, fmt):
    if fmt == "alpha":
        v, t = max(1, n), ""
        while v > 0:
            v -= 1
            t = chr(97 + v % 26) + t
            v //= 26
        return t
    if fmt in ("roman", "ROMAN"):
        v, t = max(1, min(3999, n)), ""
        for k, r in ((1000, "m"), (900, "cm"), (500, "d"), (400, "cd"), (100, "c"), (90, "xc"), (50, "l"), (40, "xl"),
                     (10, "x"), (9, "ix"), (5, "v"), (4, "iv"), (1, "i")):
            while v >= k:
                t += r
                v -= k
        return t.upper() if fmt == "ROMAN" else t
    return str(n)


class Edges:
    """What is drawn onto each finished page of a written document: header, footer, page number, watermark, frame."""

    def __init__(self, a):
        def text(k, other=""):
            return a[k] if isinstance(a.get(k), str) else other
        self.header, self.footer = text("header"), text("footer")
        self.numbers, self.skip_first = a.get("pageNumbers") is True, a.get("numSkipFirst") is True
        self.tpl, self.fmt = text("numTpl", "{n}"), text("numFmt", "decimal")
        p = text("numPos", "bc")
        self.pos = p if p in ("tl", "tc", "tr", "bl", "bc", "br") else "bc"
        self.start = int(num(a, "numStart", 1))
        self.watermark, self.border = text("watermark"), a.get("pageBorder") is True
        self.font, self.size = text("edgeFont"), num(a, "edgeSize", 0)

    @property
    def any(self):
        return bool(self.header or self.footer or self.numbers or self.watermark or self.border)

    def font_size(self):
        return min(14.0, max(8.0, self.size if self.size > 0 else 12.0)) if self.font else 8.5

    def label(self, i, count):
        if not self.numbers or (self.skip_first and i == 0):
            return ""
        return self.tpl.replace("{n}", counted(self.start + i, self.fmt)).replace("{N}", counted(self.start + count - 1, self.fmt))

    def lines(self, i, count, height, margin):
        """[(words, side, y of the middle from the top)] in points. The header and footer sit in the middle; a centred
        number shares their line, a left or right one stands alone."""
        n, top, side = self.label(i, count), self.pos[0] == "t", self.pos[1]
        off = max(14.0, margin / 2)
        y_top, y_bot = off, height - off

        def join(a, b):
            return "   ".join(x for x in (a, b) if x)
        out = [(join(self.header, n) if top and side == "c" else self.header, "c", y_top),
               (join(self.footer, n) if not top and side == "c" else self.footer, "c", y_bot)]
        if side != "c":
            out.append((n, side, y_top if top else y_bot))
        return [l for l in out if l[0]]


def line_x(side, width, text_width, left, right):
    return left if side == "l" else width - right - text_width if side == "r" else (width - text_width) / 2


def watermark_size(page_width, width_at_100):
    return max(24.0, min(160.0, 100 * (page_width * 0.82) / max(1.0, width_at_100)))


# ---- reading PDFs ----

def family(name):
    n = name or ""
    if len(n) > 7 and n[6] == "+":
        n = n[7:]
    n = re.sub(r"[,-](Bold|Italic|Oblique|Regular|Roman|BoldItalic|BoldOblique|BoldMT|ItalicMT|BoldItalicMT)$", "", n)
    for end in ("PSMT", "MT", "PS"):
        if n.endswith(end) and len(n) > len(end):
            n = n[:-len(end)]
            break
    # "TimesNewRoman" -> "Times New Roman": the names the font list uses
    return re.sub(r"(?<=[a-z])(?=[A-Z])", " ", n) if " " not in n else n


def text_lines(text, rects, looks):
    """A page's words as lines. `text`: its characters; `rects`: (x1, y1, x2, y2) in points for each; `looks`:
    [(first, last, font name, size, (r, g, b) from 0 to 1)]. Positions come back in page units."""
    look = {}
    for first, last, font, size, color in looks:
        for i in range(first, last + 1):
            look[i] = (font, size, color)
    out, run = [], []

    def flush():
        chars = [i for i in run if not text[i].isspace()]
        run.clear()
        if not chars:
            return
        a, b = chars[0], chars[-1]
        x1, y1 = min(rects[i][0] for i in chars), min(rects[i][1] for i in chars)
        x2, y2 = max(rects[i][2] for i in chars), max(rects[i][3] for i in chars)
        if x2 - x1 < 1 or y2 - y1 < 1:
            return
        font, size, c = look.get(a, ("", (y2 - y1) * 0.8, (0, 0, 0)))
        low = font.lower()
        k = 1 / PT
        out.append({"text": text[a:b + 1], "x": x1 * k, "y": y1 * k, "w": (x2 - x1) * k, "h": (y2 - y1) * k,
                    "font": family(font) or "Arial", "size": (size or (y2 - y1) * 0.8) * k,
                    "bold": "bold" in low or "black" in low or "heavy" in low, "italic": "italic" in low or "oblique" in low,
                    "color": "#%02x%02x%02x" % tuple(int(round(max(0, min(1, v)) * 255)) for v in c)})
    for i in range(min(len(text), len(rects))):
        if text[i] in "\r\n\f":
            flush()
        else:
            if run:                                   # a wide gap on one line (table columns): two pieces
                p = next((rects[j] for j in reversed(run) if not text[j].isspace()), None)
                r = rects[i]
                if p and not text[i].isspace() and r[0] - p[2] > 2.5 * max(1, p[3] - p[1]):
                    flush()
            run.append(i)
    flush()
    return out


def picture_boxes(boxes, w, h):
    """Where a page's pictures sit, as movable pieces: not specks, not a full-page scan. Points in, page units out."""
    out = []
    for x1, y1, x2, y2 in boxes:
        x1, x2, y1, y2 = min(x1, x2), max(x1, x2), min(y1, y2), max(y1, y2)
        cx1, cy1, cx2, cy2 = max(0, x1), max(0, y1), min(w, x2), min(h, y2)
        cw, ch = cx2 - cx1, cy2 - cy1
        if cw / PT < 24 or ch / PT < 24 or cw * ch > w * h * 0.8 or cw * ch < (x2 - x1) * (y2 - y1) * 0.5:
            continue
        out.append({"x": cx1 / PT, "y": cy1 / PT, "w": cw / PT, "h": ch / PT})
        if len(out) >= 40:
            break
    return out


def crop_box(a, full_w, full_h):
    """The part of a picture of the window that the page asked for, in the picture's own dots."""
    if num(a, "w", 0) < 2 or num(a, "h", 0) < 2:
        raise HostError("Nothing to capture")
    k = full_w / max(1.0, num(a, "vw", full_w))
    x, y = int(round(num(a, "x", 0) * k)), int(round(num(a, "y", 0) * k))
    x2, y2 = min(full_w, x + int(round(num(a, "w", 0) * k))), min(full_h, y + int(round(num(a, "h", 0) * k)))
    x, y = max(0, x), max(0, y)
    if x2 - x < 1 or y2 - y < 1:
        raise HostError("Nothing to capture")
    return x, y, x2 - x, y2 - y


# ---- answers of helper programs ----

def ocr_lines(tsv):
    """The table the text-recognition program writes -> [{text, x, y, w, h, conf}], places as parts of the picture."""
    page, lines = None, {}
    for row in tsv.splitlines()[1:]:
        c = row.split("\t")
        if len(c) < 12:
            continue
        try:
            level, x, y, w, h, conf = int(c[0]), int(c[6]), int(c[7]), int(c[8]), int(c[9]), float(c[10])
        except ValueError:
            continue
        if level == 1:
            page = (max(1, w), max(1, h))
        elif level == 5 and c[11].strip() and conf >= 0:
            lines.setdefault(tuple(c[1:5]), []).append((x, y, x + w, y + h, conf, c[11].strip()))
    out = []
    for words in lines.values():
        if not page:
            break
        x1, y1 = min(w[0] for w in words), min(w[1] for w in words)
        x2, y2 = max(w[2] for w in words), max(w[3] for w in words)
        out.append({"text": " ".join(w[5] for w in words), "x": x1 / page[0], "y": y1 / page[1], "w": (x2 - x1) / page[0],
                    "h": (y2 - y1) / page[1], "conf": sum(w[4] for w in words) / len(words) / 100})
    return out


def html_body(html):
    m = re.search(r"(?is)<body[^>]*>(.*)</body>", html)
    return m.group(1) if m else html


def colour(css):
    """(r, g, b) from 0 to 1 out of "rgb(18, 12, 20)"; None when it is something else."""
    n = re.findall(r"\d+(?:\.\d+)?", css or "")
    return tuple(max(0.0, min(255.0, float(v))) / 255 for v in n[:3]) if len(n) >= 3 else None


def script_args(argv, cwd=None):
    """`--script file.js [--out folder] [key=value ...]` -> (script, out folder, {key: value})."""
    cwd = cwd or os.getcwd()
    script = os.path.normpath(os.path.join(cwd, argv[0]))
    out, kv, i = os.path.join(os.path.dirname(script), "out"), {}, 1
    while i < len(argv):
        if argv[i] == "--out" and i + 1 < len(argv):
            i += 1
            out = os.path.normpath(os.path.join(cwd, argv[i]))
        elif "=" in argv[i][1:]:
            k, v = argv[i].split("=", 1)
            kv[k] = v
        i += 1
    return script, out, kv


class Heard:
    """When the page was last heard from, and how many of its calls are still being worked on."""

    def __init__(self, now=time.monotonic):
        self.now, self.last, self.running = now, now(), 0

    def heard(self):
        self.last = self.now()

    def silent(self, since):
        return self.now() - max(self.last, since)
