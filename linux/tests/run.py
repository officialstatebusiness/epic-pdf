#!/usr/bin/env python3
"""python3 linux/tests/run.py: checks the Linux app's own code on any system, in throwaway folders.

test_core uses only plain Python. test_app runs epicpdf.py's commands with a stand-in for the desktop library, so it
finds mistakes in our code, not in how GTK, WebKitGTK or Poppler answer: tests/shell/ci.js does that on real Linux.
"""
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import types
import unittest
from unittest import mock

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(REPO, "linux"))
import epiccore as core       # noqa: E402


class Folder(unittest.TestCase):
    def setUp(self):
        self.root = os.path.realpath(tempfile.mkdtemp(prefix="epic-linux-test-"))
        self.addCleanup(shutil.rmtree, self.root, True)

    def p(self, *parts):
        return os.path.join(self.root, *parts)

    def put(self, *parts, data=b"x"):
        os.makedirs(os.path.dirname(self.p(*parts)), exist_ok=True)
        with open(self.p(*parts), "wb") as f:
            f.write(data)
        return self.p(*parts)

    def get(self, path):
        with open(path, "rb") as f:
            return f.read()


class Gate(Folder):
    """The same cases as windows/tests/Program.cs."""

    def setUp(self):
        super().setUp()
        self.own = [self.p("Documents", "EPIC PDF")]
        self.chosen = core.remember([], [self.p("Work", "Report.epic"), "relative.epic", ""])

    def may(self, *parts):
        return core.may_write(self.p(*parts), self.chosen, self.own)

    def test_plain(self):
        self.assertEqual(len(self.chosen), 1)
        self.assertTrue(self.may("Work", "Report.epic"))
        self.assertTrue(self.may("Work", ".", "Report.epic"))
        self.assertTrue(self.may("Documents", "EPIC PDF", "New.epic"))
        self.assertTrue(self.may("Documents", "EPIC PDF", "a", "b.json"))
        self.assertTrue(core.may_fill(self.own[0], self.own))
        for bad in (("Work", "Other.epic"), ("Documents", "EPIC PDF", "..", "Secrets.txt"), ("Documents", "EPIC PDF 2", "a.epic"),
                    ("Documents", "EPIC PDF"), (".profile",)):
            self.assertFalse(self.may(*bad), bad)
        for bad in ("Report.epic", None, "", "/a\0b"):
            self.assertFalse(core.may_write(bad, self.chosen, self.own))
        self.assertFalse(core.may_fill(self.p("Desktop"), self.own))
        self.assertFalse(core.may_fill(self.p("Documents"), self.own))
        self.assertFalse(core.may_fill("/", ["/"]))
        self.assertFalse(core.may_write("/etc/x", [], ["/"]))

    def test_links(self):
        os.makedirs(self.own[0])
        self.put("Work", "Secret.txt")
        os.makedirs(self.p("Work", "mid", "deep"))
        own = self.own[0]
        os.symlink(self.p("Work"), os.path.join(own, "out"))
        os.symlink(self.p("Work", "Secret.txt"), os.path.join(own, "notes.epic"))
        os.symlink(self.p("nowhere", "x"), os.path.join(own, "gone.epic"))
        os.symlink(self.p("Work"), self.p("WorkLink"))
        os.symlink(self.p("Work"), os.path.join(own, "c"))
        os.symlink(os.path.join(own, "c", "mid"), os.path.join(own, "b"))
        os.symlink(os.path.join(own, "b", "deep"), os.path.join(own, "a"))
        os.symlink(os.path.join(own, "round"), os.path.join(own, "round"))
        os.symlink("../../Work", os.path.join(own, "rel"))
        for bad in (("out", "x.epic"), ("out", "Secret.txt"), ("notes.epic",), ("gone.epic",), ("a", "x.epic"), ("round",), ("rel", "x")):
            self.assertFalse(self.may("Documents", "EPIC PDF", *bad), bad)
        self.assertFalse(core.may_fill(os.path.join(own, "out"), self.own))
        self.assertTrue(self.may("WorkLink", "Report.epic"))
        self.assertEqual(core.clean(os.path.join(own, "out", "x.epic")), core.clean(self.p("Work", "x.epic")))

    def test_remember(self):
        many = core.remember([], [self.p("f%d" % i) for i in range(2100)])
        core.remember(many, [self.p("f500")])
        self.assertEqual((len(many), many[-1], many.count(self.p("f500"))), (2000, self.p("f500"), 1))


class Saving(Folder):
    def test_whole_files(self):
        f = self.p("a.epic")
        core.write_file(f, b"123")
        os.chmod(f, 0o640)
        core.write_file(f, b"9")
        self.assertEqual((self.get(f), os.stat(f).st_mode & 0o777), (b"9", 0o640))
        os.symlink(f, self.p("link.epic"))
        core.write_file(self.p("link.epic"), b"77")
        self.assertTrue(os.path.islink(self.p("link.epic")))
        self.assertEqual(self.get(f), b"77")
        for bad in (self.p("none", "x"), self.root, "relative"):
            with self.assertRaises(core.HostError):
                core.write_file(bad, b"1")
        with mock.patch("os.replace", side_effect=OSError("full")), self.assertRaises(OSError):
            core.write_file(f, b"lost")
        self.assertEqual(self.get(f), b"77")
        self.assertEqual(sorted(os.listdir(self.root)), ["a.epic", "link.epic"])

    def test_read_only(self):
        if os.geteuid() == 0:
            self.skipTest("the administrator may write anywhere")
        f = self.put("r.epic")
        os.chmod(f, 0o444)
        with self.assertRaisesRegex(core.HostError, "read-only"):
            core.write_file(f, b"2")
        g = self.put("locked", "g.epic", data=b"long text")
        os.chmod(self.p("locked"), 0o555)
        self.addCleanup(os.chmod, self.p("locked"), 0o755)
        core.write_file(g, b"2")                       # a folder that takes no new files: the file itself may change
        self.assertEqual(self.get(g), b"2")
        with self.assertRaisesRegex(core.HostError, "may not write in this folder"):
            core.write_file(self.p("locked", "new.epic"), b"2")

    def test_names(self):
        f = self.put("Letter.epic")
        self.assertEqual(core.free_name(f), self.p("Letter 2.epic"))
        self.assertEqual(core.new_name(" Plan.EPIC ", ".epic"), "Plan.epic")
        for bad in ("", ".x", "a.", "a/b", "a:b", "x" * 300, "a\nb", None):
            with self.assertRaises(core.HostError):
                core.new_name(bad, ".epic")
        self.assertEqual(core.plain_name("../../etc/passwd"), "passwd")
        self.assertEqual(core.plain_name(".."), "Untitled")

    def test_rename(self):
        f, chosen = self.put("Documents", "A.epic"), []
        self.put("Documents", "B.epic")
        own = self.p("Documents")
        self.assertEqual(core.loose_file(f, chosen, own), f)
        with self.assertRaisesRegex(core.HostError, "already a file"):
            core.rename_file(f, "B")
        g = core.rename_file(f, "C")
        self.assertEqual((os.path.basename(g), os.path.exists(f)), ("C.epic", False))
        other = self.put("Other", "x.epic")
        os.symlink(other, self.p("Documents", "l.epic"))
        for bad in (other, self.p("Documents", "l.epic"), own):
            with self.assertRaisesRegex(core.HostError, "may not change"):
                core.loose_file(bad, chosen, own)
        with self.assertRaisesRegex(core.HostError, "no longer there"):
            core.loose_file(f, chosen, own)

    def test_lists(self):
        a = self.put("a.epic")
        b = self.put("b.PDF", data=b"12345")
        self.put("c.txt")
        os.utime(a, (1000, 1000))
        got = core.list_designs(self.root)
        self.assertEqual([(d["name"], d["size"]) for d in got], [("b.PDF", 5), ("a.epic", 1)])
        self.assertEqual(got[1]["t"], 1000000)
        self.assertEqual(core.file_info(b)["size"], 5)
        self.assertEqual(core.file_info(self.p("no")), {"exists": False})
        for _ in range(3):
            core.add_log(self.p("log"), "y" * 700)
        self.assertEqual(len(self.get(self.p("log", "speed.log"))), 3 * 601)

    def test_scripts(self):
        out = self.p("out")
        self.assertEqual(core.script_path(out, "a/b.txt"), os.path.join(out, "a", "b.txt"))
        for bad in ("", "../x", "/etc/x", "a/../../x", "."):
            with self.assertRaisesRegex(core.HostError, "only write inside"):
                core.script_path(out, bad)
        self.assertEqual(core.script_args(["t/s.js", "--out", "o", "k=v=1"], "/w"), ("/w/t/s.js", "/w/o", {"k": "v=1"}))
        self.assertEqual(core.script_args(["s.js"], "/w"), ("/w/s.js", "/w/out", {}))


class Small(unittest.TestCase):
    def test_web_files(self):
        web = os.path.join(REPO, "web")
        self.assertEqual(core.web_file(web, "/index.html")[1], "text/html")
        self.assertEqual(core.web_file(web, "")[1], "text/html")
        self.assertEqual(core.web_file(web, "/js/host.js")[1], "text/javascript")
        for bad in ("/../build.sh", "/js", "/nope", "/../web2"):
            self.assertIsNone(core.web_file(web, bad), bad)
        ends = {os.path.splitext(f)[1] for _, _, fs in os.walk(web) for f in fs if not f.startswith(".")}
        self.assertEqual(ends - set(core.MIME), set(), "every kind of file in web/ has a type")

    def test_addresses(self):
        self.assertEqual(core.web_address("https://example.org/a"), "https://example.org/a")
        for bad in ("file:///etc/passwd", "javascript:alert(1)", "", None, "https://", "http://a b"):
            with self.assertRaises(core.HostError):
                core.web_address(bad)
        e = "https://example.org/?q=%s"
        self.assertEqual(core.search_address(e, "tea & cups"), "https://example.org/?q=tea%20%26%20cups")
        self.assertEqual(core.search_address(e, "example.org/x"), "https://example.org/x")
        self.assertEqual(core.search_address("", "http://example.org/x"), "http://example.org/x")
        self.assertEqual(core.search_address(e, "Is it so."), "https://example.org/?q=Is%20it%20so.")
        for bad in ("http://example.org/?q=%s", "https://example.org/", ""):
            with self.assertRaises(core.HostError):
                core.search_address(bad, "tea")

    def test_quit(self):
        self.assertEqual([core.quit_step(1, 300, True), core.quit_step(0, 7.9, True), core.quit_step(0, 8, False), core.quit_step(0, 8, True)],
                         ["wait", "wait", "go", "ask"])

    def test_page_numbers(self):
        self.assertEqual([core.counted(n, "alpha") for n in (1, 26, 27, 52, 703)], ["a", "z", "aa", "az", "aaa"])
        self.assertEqual([core.counted(n, "roman") for n in (1, 4, 1999)], ["i", "iv", "mcmxcix"])
        self.assertEqual(core.counted(14, "ROMAN"), "XIV")
        e = core.Edges({"pageNumbers": True, "numTpl": "{n} of {N}", "numStart": 3, "numSkipFirst": True, "footer": "F", "numPos": "bc"})
        self.assertEqual([e.label(i, 3) for i in range(3)], ["", "4 of 5", "5 of 5"])
        self.assertEqual(e.lines(1, 3, 792, 72), [("F   4 of 5", "c", 756.0)])
        e = core.Edges({"pageNumbers": True, "header": "H", "numPos": "tr"})
        self.assertEqual(e.lines(0, 1, 792, 20), [("H", "c", 14.0), ("1", "r", 14.0)])
        self.assertEqual([core.line_x(s, 600, 100, 50, 40) for s in "lcr"], [50, 250, 460])
        self.assertFalse(core.Edges({}).any)
        self.assertEqual(core.Edges({"edgeFont": "Inter", "edgeSize": 99}).font_size(), 14)

    def test_pages(self):
        self.assertEqual(core.page_sizes({}), [(816.0, 1056.0)])
        self.assertEqual(core.size_groups([(1, 2), (3, 4), (1, 2)]), [((1, 2), [0, 2]), ((3, 4), [1])])
        css = core.only_pages([0, 2], 300)
        self.assertIn("body>.pg:nth-of-type(1),body>.pg:nth-of-type(3){display:block", css)
        html = '<style>a{b:c}@page{margin:0;@top-left{content:"}"}}d{e:f}</style><p>@page{x}</p>'
        self.assertEqual(core.without_page_rules(html), "<style>a{b:c}d{e:f}</style><p>@page{x}</p>")

    def test_pdf_text(self):
        text = "Hi yo\nX"
        rects = [(10 + 5 * i, 20, 15 + 5 * i, 30) for i in range(5)] + [(0, 0, 0, 0), (200, 40, 206, 52)]
        got = core.text_lines(text, rects, [(0, 5, "ABCDEF+TimesNewRomanPS-BoldMT", 9, (1, 0, 0)), (6, 6, "", 0, (0, 0, 0))])
        self.assertEqual([g["text"] for g in got], ["Hi yo", "X"])
        self.assertEqual((got[0]["font"], got[0]["bold"], got[0]["color"], got[0]["size"]), ("Times New Roman", True, "#ff0000", 12))
        self.assertAlmostEqual(got[0]["x"], 10 / 0.75)
        self.assertEqual([g["text"] for g in core.text_lines("ab", [(0, 0, 5, 10), (90, 0, 95, 10)], [])], ["a", "b"])
        self.assertEqual(len(core.picture_boxes([(10, 10, 100, 100), (0, 0, 600, 790), (0, 0, 3, 3)], 612, 792)), 1)

    def test_crop(self):
        self.assertEqual(core.crop_box({"x": 10, "y": 5, "w": 50, "h": 500, "vw": 100}, 200, 100), (20, 10, 100, 90))
        for bad in ({"w": 1, "h": 9}, {"x": 900, "w": 9, "h": 9}):
            with self.assertRaises(core.HostError):
                core.crop_box(bad, 200, 100)

    def test_ocr_table(self):
        head = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n"
        rows = ["1\t1\t0\t0\t0\t0\t0\t0\t200\t100\t-1\t", "5\t1\t1\t1\t1\t1\t20\t10\t40\t10\t90\tGood", "5\t1\t1\t1\t1\t2\t70\t10\t50\t10\t70\ttea"]
        self.assertEqual(core.ocr_lines(head + "\n".join(rows)), [{"text": "Good tea", "x": 0.1, "y": 0.1, "w": 0.5, "h": 0.1, "conf": 0.8}])

    def test_steps(self):
        seen = []

        def work(fail):
            a = yield lambda ok, bad: ok(2)
            try:
                yield lambda ok, bad: bad(core.HostError("no"))
            except core.HostError as e:
                seen.append(str(e))
            if fail:
                raise core.HostError("end")
            return a + 1
        core.run_steps(work(False), lambda v: seen.append(v), lambda e: seen.append(("fail", str(e))))
        core.run_steps(work(True), lambda v: seen.append(v), lambda e: seen.append(("fail", str(e))))
        self.assertEqual(seen, ["no", 3, "no", ("fail", "end")])


# ---- epicpdf.py with a stand-in for the desktop library ----

class GError(Exception):
    message = "stand-in error"


def load_app():
    gi, repo = types.ModuleType("gi"), types.ModuleType("gi.repository")
    gi.require_version = lambda *a: None
    gi.repository = repo
    for n in ("Gdk", "GdkPixbuf", "Gio", "GLib", "Gtk", "WebKit2", "Poppler"):
        setattr(repo, n, mock.MagicMock(name=n))
    repo.GLib.Error = GError
    queue = []
    repo.GLib.idle_add = lambda f, *a: queue.append((f, a))
    with mock.patch.dict(sys.modules, {"gi": gi, "gi.repository": repo, "cairo": mock.MagicMock(name="cairo")}):
        import epicpdf
    return epicpdf, queue


epicpdf, QUEUE = load_app()


class Commands(Folder):
    def setUp(self):
        super().setUp()
        self.app = a = epicpdf.App.__new__(epicpdf.App)
        a.headless, a.out, a.chosen, a.epic = True, self.p("out"), [], self.p("Documents", "EPIC PDF")
        a.data, a.chosen_file = self.p("data"), self.p("data", "chosen-files.txt")
        a.heard, a.view, a.window, a.ask_id, a.answer = core.Heard(), mock.MagicMock(), mock.MagicMock(), 0, None
        a.loaded, a.asking, a.edited, a.may_close, a.search, a.full, a.script_args = True, False, False, False, None, False, {"k": "v"}

    def js(self):
        return [c[0][0] for c in self.app.view.evaluate_javascript.call_args_list]

    def call(self, cmd, **args):
        """Sends a command as the page does and returns its answer."""
        self.app.view.reset_mock()
        result = mock.MagicMock()
        result.get_js_value.return_value.to_string.return_value = json.dumps({"id": 7, "cmd": cmd, "args": args})
        self.app.on_message(None, result)
        end = time.time() + 10
        while not self.js() and time.time() < end:
            while QUEUE:
                f, more = QUEUE.pop(0)
                f(*more)
            time.sleep(0.002)
        m = re.fullmatch(r"EpicHostReply\((.*)\)", self.js()[0], re.S)
        r = json.loads(m.group(1))
        self.assertEqual((r["id"], self.app.heard.running), (7, 0))
        if not r["ok"]:
            raise core.HostError(r["error"])
        return r.get("data")

    def test_round_trip(self):
        path = self.call("saveFile", name="../a.epic", text="Grüße \u2028 tea")
        self.assertEqual(path, self.p("out", "a.epic"))
        self.assertEqual(base64.b64decode(self.call("readFile", path=path)).decode(), "Grüße \u2028 tea")
        self.assertEqual(self.call("saveFile", path=path, b64=base64.b64encode(b"two").decode()), path)
        self.assertEqual(self.get(path), b"two")

    def test_not_chosen(self):
        """A path the person never chose is not written: it goes through the Save dialog (here: the output folder)."""
        other = self.put("Work", "Report.epic", data=b"mine")
        self.assertEqual(self.call("saveFile", path=other, text="taken"), self.p("out", "Report.epic"))
        self.assertEqual(self.get(other), b"mine")
        self.app.headless = False
        with mock.patch.object(self.app, "ask_save", side_effect=core.HostError("cancelled")), self.assertRaisesRegex(core.HostError, "^cancelled$"):
            self.call("saveFile", path=other, text="taken")
        self.assertEqual(self.get(other), b"mine")
        self.app.chose([other])
        self.assertEqual(self.call("saveFile", path=other, text="asked for"), other)
        self.assertEqual(self.get(self.app.chosen_file).decode().splitlines(), [self.p("out", "Report.epic"), other])

    def test_save_to(self):
        b = base64.b64encode(b"z").decode()
        args = dict(dir=self.app.epic, name="A.epic", b64=b)
        first = self.call("saveTo", **args)
        self.assertEqual(first, {"path": self.p("Documents", "EPIC PDF", "A.epic")})
        self.assertEqual(self.call("saveTo", **args), {"exists": True, "path": first["path"]})
        self.assertTrue(self.call("saveTo", mode="both", **args)["path"].endswith("A 2.epic"))
        self.assertEqual(self.call("saveTo", mode="replace", **args), first)
        self.assertEqual(self.call("saveTo", dir=self.p("Desktop"), name="A.epic", b64=b), {"path": self.p("out", "A.epic")})
        self.assertEqual([d["name"] for d in self.call("listDesigns")], ["A.epic", "A 2.epic"])
        out = self.put("Work", "Secret.txt", data=b"mine")
        os.symlink(out, self.p("Documents", "EPIC PDF", "L.epic"))
        with self.assertRaisesRegex(core.HostError, "could not be saved there"):
            self.call("saveTo", mode="replace", dir=self.app.epic, name="L.epic", b64=b)
        self.assertEqual(self.get(out), b"mine")

    def test_files(self):
        f = self.call("saveTo", dir=self.app.epic, name="A.epic", b64="eg==")["path"]
        self.assertEqual(self.call("copyFile", path=f)["name"], "A 2.epic")
        self.assertEqual(self.call("renameFile", path=f, name="B")["name"], "B.epic")
        self.assertEqual(self.call("fileInfo", path=f), {"exists": False})
        with self.assertRaisesRegex(core.HostError, "no longer there"):
            self.call("trashFile", path=f)
        self.assertEqual(self.call("saveFiles", files=[{"name": "../1.png", "b64": "eg=="}, {"name": "2.png", "b64": "eg=="}]), self.p("out"))
        self.assertEqual(sorted(os.listdir(self.p("out"))), ["1.png", "2.png"])
        self.assertEqual(self.call("script", op="write", name="n.txt", b64="eg=="), self.p("out", "n.txt"))
        with self.assertRaisesRegex(core.HostError, "only write inside"):
            self.call("script", op="write", name="../n.txt", b64="eg==")

    def test_plain_answers(self):
        self.assertEqual(self.call("checkMany", texts=["a", "b"]), [[], []])
        self.assertEqual(self.call("check"), [])
        self.assertIsNone(self.call("title", title="T", edited=True))
        self.assertTrue(self.app.edited)
        self.assertEqual(self.call("openLink", url="https://example.org/"), {"opened": False, "url": "https://example.org/"})
        self.assertEqual(self.call("webSearch", query="x"), {"skipped": True})

    def test_says_no_in_words(self):
        for cmd in ("cutout", "shareStart", "shareStop", "openWindow", "openFiles", "iccProfile"):
            with mock.patch("os.walk", return_value=[]), mock.patch.object(epicpdf.GLib, "get_user_data_dir", return_value="/x", create=True), \
                    mock.patch.object(epicpdf.GLib, "get_system_data_dirs", return_value=[], create=True), self.assertRaisesRegex(core.HostError, r"\w+ .* \w+.*\."):
                self.call(cmd)
        with mock.patch("shutil.which", return_value=None):
            with self.assertRaisesRegex(core.HostError, "extra program on Linux"):
                self.call("ocr", b64="")
            with self.assertRaisesRegex(core.HostError, "office program"):
                self.call("convertDoc", name="a.doc", b64="")
        with self.assertRaisesRegex(core.HostError, "Can't convert .xyz"):
            self.call("convertDoc", name="a.xyz", b64="")
        with self.assertRaisesRegex(core.HostError, "Unknown command nope"):
            self.call("nope")

    def test_pdf_plan(self):
        """Mixed page sizes: each size printed once, the pages put back in order, cut to their exact size."""
        jobs, done = [], {}

        def job(context, html, path, w, h, margins, ok, bad):
            jobs.append((w, h, margins, html))
            self.put(os.path.relpath(path, self.root), data=b"%d" % len(jobs))
            ok()

        def finish(order, path, edges, margin, left, right, meta):
            done.update(order=order, edges=edges, margin=margin, left=left)
            with open(path, "wb") as f:
                f.write(b"PDF")
        doc = mock.MagicMock()
        doc.get_n_pages.return_value = 2
        self.app.context = None
        pages = [{"w": 800, "h": 600}, {"w": 400, "h": 400}, {"w": 800, "h": 600}]
        with mock.patch.object(epicpdf, "PrintJob", job), mock.patch.object(epicpdf.pdftools, "finish", finish), \
                mock.patch.object(epicpdf.pdftools, "open_pdf", lambda b: doc):
            self.assertEqual(self.call("pdfBytes", html="<head></head><body>", pages=pages), base64.b64encode(b"PDF").decode())
            self.assertEqual([j[:3] for j in jobs], [(802, 602, (0, 0, 0, 0)), (402, 402, (0, 0, 0, 0))])
            self.assertEqual([o[1:] for o in done["order"]], [(0, 600, 450), (0, 300, 300), (1, 600, 450)])
            self.assertIsNone(done["edges"])
            path = self.call("htmlToPdf", html="<p>", name="D.pdf", w=816, h=1056, margin=96, left=120, edgeLeft=100, pageNumbers=True)
            self.assertEqual((path, self.get(path)), (self.p("out", "D.pdf"), b"PDF"))
            self.assertEqual(jobs[-1][:3], (816, 1056, (96, 96, 96, 120)))
            self.assertEqual((done["margin"], done["left"], done["edges"].numbers), (72, 75, True))
            with mock.patch.object(epicpdf.pdftools, "read_pdf", lambda data, scale: [data.decode(), scale]):
                self.assertEqual(self.call("pdfImport", b64="eg=="), {"pages": ["z", 2]})
                self.assertEqual(self.call("docPreview", html="<p>", scale=1), {"pages": ["PDF", 1]})
            doc.get_n_pages.return_value = 1
            with self.assertRaisesRegex(core.HostError, "1 of 2 pages"):
                self.call("pdfBytes", html="", pages=pages)
        with self.assertRaisesRegex(core.HostError, "flattened"):
            self.call("pdfBytes", html="", userPassword="x")

    def test_print_to_file(self):
        """The print system's own name for its file printer, in the system's language; a print that cannot start says so at once."""
        with mock.patch.object(epicpdf.locale, "dgettext", lambda domain, text: domain + "|" + text, create=True):
            self.assertEqual(epicpdf.PrintJob.find_printer(), "gtk30|Print to File")
        with mock.patch.object(epicpdf, "locale", types.SimpleNamespace()):
            self.assertEqual(epicpdf.PrintJob.find_printer(), "Print to File")
        QUEUE.clear()
        told = []
        job = epicpdf.PrintJob(None, "<p>", self.p("x.pdf"), 816, 1056, (0, 0, 0, 0), lambda: told.append("ok"), told.append)
        with mock.patch.object(epicpdf.PrintJob, "find_printer", side_effect=AttributeError("no such thing")):
            job.print_now()
            job.print_now()
        while QUEUE:
            f, more = QUEUE.pop(0)
            f(*more)
        self.assertEqual([str(e) for e in told], ["The PDF could not be made: no such thing"])

    def test_javascript_reads(self):
        """What the app sends to the page is real JavaScript."""
        node = shutil.which("node")
        if not node:
            self.skipTest("node is not here")
        self.app.run_script("return 1 // end", "s.js", True)
        self.app.on_close(None, None)
        for js in self.js():
            f = self.put("t.js", data=js.encode())
            p = subprocess.run([node, "--check", f], stderr=subprocess.PIPE)
            self.assertEqual(p.returncode, 0, p.stderr.decode()[:600])
        self.assertEqual(len(self.js()), 2)


class Coverage(unittest.TestCase):
    def test_every_command_is_answered(self):
        """Each command the editor calls is one the Linux and the Windows app know."""
        names, folder = set(), os.path.join(REPO, "web", "js")
        for f in os.listdir(folder):
            if f.endswith(".js"):
                with open(os.path.join(folder, f), encoding="utf-8") as h:
                    src = h.read()
                names |= set(re.findall(r"Host\.call\(\s*'(\w+)'", src))
                names |= {n for pair in re.findall(r"Host\.call\([^'()]*\?\s*'(\w+)'\s*:\s*'(\w+)'", src) for n in pair}
        self.assertGreater(len(names), 35)
        with open(os.path.join(REPO, "windows", "Program.cs"), encoding="utf-8") as h:
            win = set(re.findall(r'case "(\w+)":', h.read()))
        self.assertEqual({n for n in names if not hasattr(epicpdf.App, "do_" + n)}, set())
        self.assertEqual(names - win, set())


class Install(Folder):
    """install.sh and uninstall.sh from the download, with a throwaway home folder (and a space in its path)."""

    def setUp(self):
        super().setUp()
        import package
        real = package.read

        def read(*parts):       # the two legal texts are made by build.sh; any words do here
            return b"text" if parts[:2] == ("build", "legal") else real(*parts)
        with mock.patch.object(package, "read", read):
            files = list(package.contents())
        for name, data, mode in files:
            os.chmod(self.put("get", *name.split("/"), data=data), mode)
        self.home = self.p("my home")
        self.doc = self.put("my home", "Documents", "EPIC PDF", "Mine.epic", data=b"mine")
        self.memory = self.put("my home", ".local", "share", "epic-pdf", "memory", data=b"kept")

    def run_sh(self, script, packages=True):
        for m, text in (("gi/__init__", "def require_version(a, b): pass\nrequire_foreign = lambda n: None\n"),
                        ("gi/repository", "Gtk = Poppler = WebKit2 = None\n"), ("cairo", "")):
            self.put("with", *(m + ".py").split("/"), data=text.encode())
        self.put("without", "gi.py", data=b"raise ImportError('No module named gi')\n")
        self.put("without", "cairo.py", data=b"")
        env = {"HOME": self.home, "PATH": os.environ["PATH"], "PYTHONDONTWRITEBYTECODE": "1",
               "PYTHONPATH": self.p("with" if packages else "without")}
        r = subprocess.run(["sh", script], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        return r.returncode, r.stdout.decode()

    def test_install_update_remove(self):
        lib = os.path.join(self.home, ".local", "lib", "epic-pdf")
        command = os.path.join(self.home, ".local", "bin", "epic-pdf")
        menu = os.path.join(self.home, ".local", "share", "applications", "app.epicpdf.EpicPDF.desktop")
        for _ in range(2):                                          # the second time is an update
            code, said = self.run_sh(self.p("get", "install.sh"))
            self.assertEqual(code, 0, said)
            self.assertEqual(os.path.realpath(command), os.path.join(lib, "epicpdf.py"))
            self.assertTrue(os.access(command, os.X_OK))
            self.assertTrue(os.path.isfile(os.path.join(lib, "web", "index.html")))
            self.assertIn('Exec="%s/epicpdf.py" ' % lib, self.get(menu).decode())
            self.put("my home", ".local", "lib", "epic-pdf", "web", "old.js")
        self.run_sh(self.p("get", "install.sh"))
        self.assertFalse(os.path.exists(os.path.join(lib, "web", "old.js")))    # nothing left of the version before
        code, said = self.run_sh(os.path.join(lib, "uninstall.sh"))
        self.assertEqual(code, 0, said)
        for gone in (lib, menu):
            self.assertFalse(os.path.exists(gone))
        self.assertFalse(os.path.lexists(command))
        self.assertEqual((self.get(self.doc), self.get(self.memory)), (b"mine", b"kept"))

    def test_packages_missing(self):
        code, said = self.run_sh(self.p("get", "install.sh"), packages=False)
        self.assertEqual(code, 1)
        self.assertIn("No module named gi", said)
        self.assertIn("sudo apt install python3-gi", said)
        self.assertFalse(os.path.exists(os.path.join(self.home, ".local", "lib")))


if __name__ == "__main__":
    r = unittest.main(exit=False).result
    print("%s: linux app, %d tests" % ("PASS" if r.wasSuccessful() else "FAIL", r.testsRun))
    sys.exit(0 if r.wasSuccessful() else 1)
