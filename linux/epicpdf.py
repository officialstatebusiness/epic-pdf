#!/usr/bin/env python3
"""EPIC PDF for Linux: a small window around the editor in web/, using the system's own GTK 3, WebKitGTK and Poppler.

    epicpdf.py [file ...]                                     open the editor (and files)
    epicpdf.py --script file.js [--out folder] [key=value]    run a script with no window on screen, then end

Needs Python 3.8+, PyGObject, GTK 3, WebKitGTK 4.1 (or 4.0), Poppler (GLib) and pycairo; see install.sh. Nothing is
sent anywhere: the editor's files are served to the window from this folder. epiccore.py holds the rules (where files
may be written, and so on), pdftools.py the work with PDFs.
"""
import base64
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading

HERE = os.path.dirname(os.path.realpath(__file__))
sys.path.insert(0, HERE)

import epiccore as core                                # noqa: E402
from epiccore import HostError, num                    # noqa: E402

APP_ID = "app.epicpdf.EpicPDF"
HOME_PAGE = "epic://app/index.html"
NIGHT = (18 / 255, 12 / 255, 20 / 255)                 # the editor's own night colour, until it has drawn

try:
    import gi
    gi.require_version("Gtk", "3.0")
    gi.require_version("Gdk", "3.0")
    for _v in ("4.1", "4.0"):
        try:
            gi.require_version("WebKit2", _v)
            break
        except ValueError:
            if _v == "4.0":
                raise
    from gi.repository import Gdk, GdkPixbuf, Gio, GLib, Gtk, WebKit2
    import pdftools
except (ImportError, ValueError) as _e:
    sys.exit("EPIC PDF is missing a part of the system it needs (%s).\n"
             "Run install.sh from the download: it names the packages to install." % _e)


def web_folder():
    for f in (os.path.join(HERE, "web"), os.path.join(HERE, os.pardir, "web")):
        if os.path.isfile(os.path.join(f, "index.html")):
            return os.path.realpath(f)
    sys.exit("EPIC PDF's own files are missing. Unpack the whole download and install it again.")


def special(kind, name):
    return GLib.get_user_special_dir(kind) or os.path.join(os.path.expanduser("~"), name)


def text_of(a, key):
    v = a.get(key)
    return v if isinstance(v, str) else None


def bytes_of(a, key="b64"):
    return base64.b64decode(text_of(a, key) or "")


def read_bytes(path):
    with open(path, "rb") as f:
        return f.read()


def rgba(r, g, b):
    c = Gdk.RGBA()
    c.red, c.green, c.blue, c.alpha = r, g, b, 1.0
    return c


def in_thread(work):
    """A step for core.run_steps: `work` runs beside the window, which stays alive meanwhile."""
    def step(ok, bad):
        def run():
            try:
                value = work()
            except Exception as e:
                GLib.idle_add(lambda e=e: bad(e) and False)
            else:
                GLib.idle_add(lambda: ok(value) and False)
        threading.Thread(target=run, daemon=True).start()
    return step


def words(e):
    """An error, in words for the person."""
    if isinstance(e, HostError):
        return str(e)
    if isinstance(e, GLib.Error):
        return e.message
    if isinstance(e, OSError) and e.strerror:
        return e.strerror + "."
    return str(e) or type(e).__name__


def run_js(view, js, done=None):
    """Runs JavaScript in a view. done(error or None) is called afterwards."""
    new = hasattr(view, "evaluate_javascript")

    def finished(v, res, *_):
        err = None
        try:
            (v.evaluate_javascript_finish if new else v.run_javascript_finish)(res)
        except GLib.Error as e:
            err = e
        if done:
            done(err)
    if new:
        view.evaluate_javascript(js, -1, None, None, None, finished)
    else:
        view.run_javascript(js, None, finished)


def message_text(result):
    value = result.get_js_value() if hasattr(result, "get_js_value") else result
    return value.to_string()


class App:
    def __init__(self, files=(), script=None, out=None, script_args=None, application=None):
        self.files, self.script, self.out, self.script_args = list(files), script, out, script_args or {}
        self.headless, self.application = script is not None, application
        self.edited = self.may_close = self.asking = self.loaded = self.full = False
        self.heard, self.ask_id, self.answer, self.search, self.code = core.Heard(), 0, None, None, 0
        self.data = os.path.join(GLib.get_user_data_dir(), "epic-pdf")
        self.chosen_file, self.chosen = os.path.join(self.data, "chosen-files.txt"), []
        self.epic = os.path.join(special(GLib.UserDirectory.DIRECTORY_DOCUMENTS, "Documents"), "EPIC PDF")
        if not self.headless:
            try:
                with open(self.chosen_file, encoding="utf-8", errors="surrogateescape") as f:
                    self.chosen = [l for l in f.read().split("\n") if l]
            except (OSError, ValueError):
                pass
        self.build()

    # ---- the window ----
    def build(self):
        if self.headless:
            # nothing of the person's saved designs or settings is read or changed
            self.context = WebKit2.WebContext.new_ephemeral()
            self.window = Gtk.OffscreenWindow()
        else:
            store = WebKit2.WebsiteDataManager(base_data_directory=os.path.join(self.data, "editor"),
                                               base_cache_directory=os.path.join(GLib.get_user_cache_dir(), "epic-pdf"))
            self.context = WebKit2.WebContext(website_data_manager=store)
            self.window = Gtk.ApplicationWindow(application=self.application) if self.application else Gtk.Window()
        self.window.set_title("EPIC PDF")
        self.window.set_default_size(1440, 900)
        self.root = web_folder()
        self.context.register_uri_scheme("epic", self.serve)
        sec = self.context.get_security_manager()
        sec.register_uri_scheme_as_secure("epic")
        sec.register_uri_scheme_as_cors_enabled("epic")
        pages = WebKit2.UserContentManager()
        pages.connect("script-message-received::epicLinux", self.on_message)
        pages.register_script_message_handler("epicLinux")
        if self.headless:                               # a script run is a test and skips the first-start agreement
            pages.add_script(WebKit2.UserScript.new("window.EPIC_TEST = true;", WebKit2.UserContentInjectedFrames.TOP_FRAME,
                                                    WebKit2.UserScriptInjectionTime.START, None, None))
        self.view = WebKit2.WebView(web_context=self.context, user_content_manager=pages)
        s = self.view.get_settings()
        s.set_property("enable-developer-extras", False)
        s.set_property("javascript-can-access-clipboard", True)
        s.set_property("enable-back-forward-navigation-gestures", False)
        s.set_property("media-playback-requires-user-gesture", False)
        if self.headless:
            s.set_property("hardware-acceleration-policy", WebKit2.HardwareAccelerationPolicy.NEVER)
        self.view.set_background_color(rgba(*NIGHT))
        self.view.connect("load-changed", self.on_load)
        self.view.connect("load-failed", self.on_failed)
        self.view.connect("decide-policy", self.on_policy)
        self.view.connect("web-process-terminated", self.on_crash)
        self.view.connect("enter-fullscreen", self.on_full, True)
        self.view.connect("leave-fullscreen", self.on_full, False)
        self.window.add(self.view)
        if self.headless:
            GLib.timeout_add_seconds(600, lambda: self.finish(2, "SCRIPT FAILED: still running after 10 minutes"))
        else:
            self.window.set_icon_name(APP_ID)
            icon = os.path.join(HERE, "epicpdf.png")
            if os.path.exists(icon):
                try:
                    self.window.set_icon_from_file(icon)
                except GLib.Error:
                    pass
            self.window.connect("delete-event", self.on_close)
            self.window.connect("window-state-event", self.on_state)
            self.watch_look()
        self.window.show_all()
        self.view.load_uri(HOME_PAGE)

    def serve(self, request):
        found = core.web_file(self.root, request.get_path())
        if not found:
            request.finish_error(GLib.Error.new_literal(Gio.io_error_quark(), "No such file", Gio.IOErrorEnum.NOT_FOUND))
            return
        data = read_bytes(found[0])
        request.finish(Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(data)), len(data), found[1])

    def on_policy(self, view, decision, kind):
        """The window shows the editor and nothing else; a web link opens in the person's own browser."""
        if kind == WebKit2.PolicyDecisionType.RESPONSE:
            return False
        action = decision.get_navigation_action()
        url = action.get_request().get_uri() or ""
        if kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION and url.startswith(("epic://app/", "about:", "blob:", "data:")):
            return False
        decision.ignore()
        if action.is_user_gesture() and not self.headless:
            try:
                self.open_outside(core.web_address(url))
            except (HostError, GLib.Error):
                pass
        return True

    def open_outside(self, url):
        Gtk.show_uri_on_window(self.window, url, Gdk.CURRENT_TIME)

    def on_load(self, view, event):
        if event != WebKit2.LoadEvent.FINISHED or self.loaded:
            return
        self.loaded = True
        files, self.files = self.files, []
        self.open_files(files)
        if self.headless:
            try:
                with open(self.script, encoding="utf-8") as f:
                    src = f.read()
            except (OSError, ValueError):
                self.finish(1, "SCRIPT FAILED: could not read " + self.script)
                return
            self.run_script(src, os.path.basename(self.script), False)

    def on_failed(self, view, event, url, error):
        if not self.loaded and not error.matches(WebKit2.NetworkError.quark(), WebKit2.NetworkError.CANCELLED):
            if self.headless:
                self.finish(2, "SCRIPT FAILED: the editor could not start: " + error.message)
            else:
                self.say("EPIC PDF could not start its editor.", error.message)
        return False

    def on_crash(self, view, reason):
        if self.headless:
            self.finish(2, "SCRIPT FAILED: the editor stopped")
            return
        self.edited = False
        self.say("The editor stopped and is starting again.", "EPIC PDF brings your work back from its last safety copy.")
        self.view.load_uri(HOME_PAGE)

    def open_files(self, paths):
        """Files given to the app: the person chose these."""
        paths = [os.path.abspath(p) for p in paths]
        if not self.loaded:
            self.files += paths
            return
        for p in paths:
            try:
                data = read_bytes(p)
            except OSError as e:
                if self.headless:
                    self.finish(1, "SCRIPT FAILED: could not read " + p)
                    return
                self.say("“%s” could not be opened." % os.path.basename(p), words(e))
                continue
            self.chose([p])
            run_js(self.view, "void EpicOpenFile(%s, '%s', %s)" % (json.dumps(os.path.basename(p)), base64.b64encode(data).decode(), json.dumps(p)))

    def chose(self, paths):
        core.remember(self.chosen, paths)
        if self.headless:
            return
        try:
            os.makedirs(self.data, exist_ok=True)
            core.write_file(self.chosen_file, ("\n".join(self.chosen) + "\n").encode("utf-8", "surrogateescape"))
        except (OSError, HostError):
            pass

    def say(self, title, text="", buttons=None):
        """A message box; returns the number of the button pressed."""
        box = Gtk.MessageDialog(transient_for=self.window, modal=True, message_type=Gtk.MessageType.QUESTION if buttons else Gtk.MessageType.ERROR,
                                buttons=Gtk.ButtonsType.NONE, text=title)
        box.format_secondary_text(text)
        for i, label in enumerate(buttons or ["OK"]):
            box.add_button(label, i)
        box.set_default_response(len(buttons or [0]) - 1)
        r = box.run()
        box.destroy()
        return r

    # ---- messages from the page: a JSON text {id, cmd, args}; the answer goes back through EpicHostReply ----
    def on_message(self, pages, result):
        self.heard.heard()
        try:
            m = json.loads(message_text(result))
            mid, cmd, a = m.get("id") or 0, str(m.get("cmd") or ""), m.get("args")
        except (ValueError, AttributeError):
            return
        a = a if isinstance(a, dict) else {}
        if cmd == "scriptDone":
            self.script_done(a)
            return
        if cmd == "quitAnswer":
            if a.get("ask") == self.ask_id:
                self.answer = a
            return
        self.heard.running += 1

        def reply(r):
            self.heard.running -= 1
            self.heard.heard()
            r["id"] = mid
            run_js(self.view, "EpicHostReply(%s)" % json.dumps(r))
        fn = getattr(self, "do_" + cmd, None) if cmd.isalnum() else None
        if fn is None:
            reply({"ok": False, "error": "Unknown command " + cmd})
            return
        core.run_steps(self.steps(fn, a), lambda v: reply({"ok": True, "data": v}), lambda e: reply({"ok": False, "error": words(e)}))

    @staticmethod
    def steps(fn, a):
        """A command is a plain function, or one with waits (`yield`) inside."""
        r = fn(a)
        if hasattr(r, "send"):
            r = yield from r
        return r

    # ---- dialogs ----
    def ask_save(self, name, folder=None):
        name = core.plain_name(name)
        if self.headless:                               # a script run has nobody to ask: its own output folder
            os.makedirs(self.out, exist_ok=True)
            path = os.path.join(self.out, name)
            self.chose([path])
            return path
        d = Gtk.FileChooserNative.new("Save", self.window, Gtk.FileChooserAction.SAVE, None, None)
        d.set_do_overwrite_confirmation(True)
        if folder and os.path.isdir(folder):
            d.set_current_folder(folder)
        d.set_current_name(name)
        ext = os.path.splitext(name)[1]
        if ext:
            self.add_filter(d, ext[1:].upper() + " file", "*" + ext)
        self.add_filter(d, "All files", "*")
        r, path = d.run(), d.get_filename()
        d.destroy()
        if r != Gtk.ResponseType.ACCEPT or not path:
            raise HostError("cancelled")
        self.chose([path])
        return path

    @staticmethod
    def add_filter(d, name, pattern):
        f = Gtk.FileFilter()
        f.set_name(name)
        f.add_pattern(pattern)
        d.add_filter(f)

    def ask_open(self, title, folder=None, many=False, pick_folder=False, pattern=None):
        d = Gtk.FileChooserNative.new(title, self.window, Gtk.FileChooserAction.SELECT_FOLDER if pick_folder else Gtk.FileChooserAction.OPEN, None, None)
        d.set_select_multiple(many)
        if folder and os.path.isdir(folder):
            d.set_current_folder(folder)
        if pattern:
            self.add_filter(d, *pattern)
        r, paths = d.run(), d.get_filenames()
        d.destroy()
        if r != Gtk.ResponseType.ACCEPT or not paths:
            raise HostError("cancelled")
        return paths

    # ---- files ----
    def do_saveFile(self, a):
        path, text = text_of(a, "path"), text_of(a, "text")
        data = text.encode("utf-8", "surrogatepass") if text is not None else bytes_of(a)
        if not path:
            path = self.ask_save(text_of(a, "name") or "Untitled", text_of(a, "dir"))
        elif not core.may_write(path, self.chosen, [self.epic]):
            # not a file the person chose: the Save dialog, ready at that place and name, so the person decides
            path = self.ask_save(os.path.basename(path), os.path.dirname(path) if os.path.isabs(path) else None)
        yield in_thread(lambda: core.write_file(path, data))
        return path

    def do_saveTo(self, a):
        data, folder = bytes_of(a), text_of(a, "dir")
        if not folder:
            raise HostError("No folder.")
        name = core.plain_name(text_of(a, "name") or "Untitled", "")
        if not name:
            raise HostError("No name.")
        if not core.may_fill(folder, [self.epic]):
            path = self.ask_save(name, folder)
        else:
            os.makedirs(folder, exist_ok=True)
            path, mode = os.path.join(folder, name), text_of(a, "mode") or "ask"
            if os.path.lexists(path):
                if mode == "ask":
                    return {"exists": True, "path": path}
                if mode == "both":
                    path = core.free_name(path)
            if not core.may_write(path, self.chosen, [self.epic]):    # a link that leads out of the folder
                raise HostError("The file could not be saved there.")
        yield in_thread(lambda: core.write_file(path, data))
        return {"path": path}

    def do_saveFiles(self, a):
        folder = self.out if self.headless else self.ask_open("Choose a folder for the exported files", pick_folder=True)[0]
        os.makedirs(folder, exist_ok=True)
        files = [(core.plain_name(text_of(f, "name")), bytes_of(f)) for f in a.get("files") or []]

        def work():
            for name, data in files:
                core.write_file(os.path.join(folder, name), data)
        yield in_thread(work)
        if not self.headless:
            self.do_reveal({"path": folder})
        return folder

    def do_openFiles(self, a):
        if self.headless:
            raise HostError("A script run has nobody to choose a file. Read one with epic.read(path) instead.")
        paths = self.ask_open("Open", text_of(a, "dir"), many=True)
        self.chose(paths)
        return (yield in_thread(lambda: [{"name": os.path.basename(p), "path": p, "b64": base64.b64encode(read_bytes(p)).decode()} for p in paths]))

    def do_readFile(self, a):
        path = self.path_of(a)
        return (yield in_thread(lambda: base64.b64encode(read_bytes(path)).decode()))

    @staticmethod
    def path_of(a):
        path = text_of(a, "path")
        if not path:
            raise HostError("No file")
        return path

    def do_listDesigns(self, a):
        os.makedirs(self.epic, exist_ok=True)
        return core.list_designs(self.epic)

    def do_fileInfo(self, a):
        return core.file_info(self.path_of(a))

    def do_renameFile(self, a):
        to = core.rename_file(core.loose_file(text_of(a, "path"), self.chosen, self.epic), text_of(a, "name"))
        self.chose([to])
        return {"path": to, "name": os.path.basename(to)}

    def do_copyFile(self, a):
        src = core.loose_file(text_of(a, "path"), self.chosen, self.epic)
        dest = core.free_name(src)
        if not core.may_fill(os.path.dirname(src), [self.epic]):
            dest = self.ask_save(os.path.basename(dest), os.path.dirname(src))
            if core.clean(dest) == core.clean(src):
                raise HostError("The file could not be copied.")
        try:
            yield in_thread(lambda: core.write_file(dest, read_bytes(src)))
        except OSError:
            raise HostError("The file could not be copied.")
        self.chose([dest])
        return {"path": dest, "name": os.path.basename(dest)}

    def do_trashFile(self, a):
        path = core.loose_file(text_of(a, "path"), self.chosen, self.epic)
        try:
            Gio.File.new_for_path(path).trash(None)
        except GLib.Error:
            raise HostError("The file could not be moved to the Trash.")
        return True

    def do_reveal(self, a):
        """Shows a file in the file manager, or opens a folder."""
        path = self.path_of(a)
        if self.headless:
            return True
        uri = Gio.File.new_for_path(path).get_uri()
        if not os.path.isdir(path):
            try:
                Gio.bus_get_sync(Gio.BusType.SESSION, None).call_sync(
                    "org.freedesktop.FileManager1", "/org/freedesktop/FileManager1", "org.freedesktop.FileManager1", "ShowItems",
                    GLib.Variant("(ass)", ([uri], "")), None, Gio.DBusCallFlags.NONE, 3000, None)
                return True
            except GLib.Error:                          # this file manager cannot point at a file: its folder instead
                uri = Gio.File.new_for_path(os.path.dirname(path)).get_uri()
        try:
            self.open_outside(uri)
        except GLib.Error:
            raise HostError("No file manager could be opened.")
        return True

    def do_places(self, a):
        os.makedirs(self.epic, exist_ok=True)
        d = GLib.UserDirectory
        return {"epic": self.epic, "desktop": special(d.DIRECTORY_DESKTOP, "Desktop"),
                "documents": special(d.DIRECTORY_DOCUMENTS, "Documents"), "downloads": special(d.DIRECTORY_DOWNLOAD, "Downloads")}

    def do_log(self, a):
        line = text_of(a, "line")
        if line and not self.headless:
            try:
                core.add_log(self.data, line)
            except OSError:
                pass

    # ---- clipboard, links, looks ----
    def do_clipText(self, a):
        return {"text": Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).wait_for_text() or ""}

    def do_copyImage(self, a):
        if self.headless:
            return {"skipped": True}
        loader = GdkPixbuf.PixbufLoader()
        loader.write(bytes_of(a))
        loader.close()
        board = Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD)
        board.set_image(loader.get_pixbuf())
        board.store()
        return True

    def do_openLink(self, a):
        url = core.web_address(text_of(a, "url"))
        if self.headless:
            return {"opened": False, "url": url}
        try:
            self.open_outside(url)
        except GLib.Error:
            raise HostError("No app on this computer opens that kind of link.")
        return {"opened": True}

    def do_webSearch(self, a):
        if self.headless:
            return {"skipped": True}
        url = core.search_address(text_of(a, "engine"), text_of(a, "query")) if (text_of(a, "query") or "").strip() else None
        if self.search is None:
            self.search = SearchWindow(self)
        self.search.open(url, text_of(a, "engine") or "")
        return {"opened": True}

    def do_fonts(self, a):
        return sorted({f.get_name() for f in self.view.get_pango_context().list_families()}, key=str.lower)

    def do_iccProfile(self, a):
        for base in [GLib.get_user_data_dir()] + list(GLib.get_system_data_dirs()):
            for folder, _, names in os.walk(os.path.join(base, "color", "icc")):
                for n in sorted(names):
                    if n.lower() in ("srgb.icc", "srgb.icm", "srgb_v2.icc", "srgb2014.icc"):
                        return base64.b64encode(read_bytes(os.path.join(folder, n))).decode()
        raise HostError("No sRGB colour profile on this computer.")

    def do_title(self, a):
        self.window.set_title(text_of(a, "title") or "EPIC PDF")
        self.edited = a.get("edited") is True

    def do_look(self, a):
        c = core.colour(text_of(a, "bg"))
        if c:
            self.view.set_background_color(rgba(*c))
        if not self.headless:
            Gtk.Settings.get_default().set_property("gtk-application-prefer-dark-theme", a.get("dark") is True)

    def do_systemDark(self, a):
        """The desktop's own light/dark wish: 1 means dark."""
        try:
            v = Gio.bus_get_sync(Gio.BusType.SESSION, None).call_sync(
                "org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop", "org.freedesktop.portal.Settings", "Read",
                GLib.Variant("(ss)", ("org.freedesktop.appearance", "color-scheme")), None, Gio.DBusCallFlags.NONE, 1000, None).unpack()[0]
            return v == 1
        except GLib.Error:
            return (Gtk.Settings.get_default().get_property("gtk-theme-name") or "").lower().endswith("-dark")

    def watch_look(self):
        def changed(bus, sender, path, iface, signal, params):
            if params.unpack()[:2] == ("org.freedesktop.appearance", "color-scheme") and self.loaded:
                run_js(self.view, "window.EpicCommand && void EpicCommand('systemLook')")
        try:
            self.bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
            self.bus.signal_subscribe("org.freedesktop.portal.Desktop", "org.freedesktop.portal.Settings", "SettingChanged",
                                      "/org/freedesktop/portal/desktop", None, Gio.DBusSignalFlags.NONE, changed)
        except GLib.Error:
            pass

    def on_full(self, view, on):
        self.full = on
        return False                                    # the web view does the rest

    def on_state(self, window, e):
        self.full = bool(e.new_window_state & Gdk.WindowState.FULLSCREEN)

    def do_fullscreen(self, a):
        self.full = not self.full
        (self.window.fullscreen if self.full else self.window.unfullscreen)()
        return self.full

    def do_snap(self, a):
        """A picture of one part of the window, exactly as it is drawn."""
        if num(a, "w", 0) < 2 or num(a, "h", 0) < 2:
            raise HostError("Nothing to capture")

        def shoot(ok, bad):
            def finished(view, res, *_):
                try:
                    ok(view.get_snapshot_finish(res))
                except GLib.Error as e:
                    bad(e)
            self.view.get_snapshot(WebKit2.SnapshotRegion.VISIBLE, WebKit2.SnapshotOptions.NONE, None, finished)
        full = yield shoot
        import cairo
        x, y, w, h = core.crop_box(a, full.get_width(), full.get_height())
        part = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
        cr = cairo.Context(part)
        cr.set_source_surface(full, -x, -y)
        cr.paint()
        out = io.BytesIO()
        part.write_to_png(out)
        return {"image": "data:image/png;base64," + base64.b64encode(out.getvalue()).decode(), "w": w, "h": h}

    # ---- PDFs ----
    def do_pdfImport(self, a):
        data = bytes_of(a)
        return {"pages": (yield in_thread(lambda: pdftools.read_pdf(data, num(a, "scale", 2))))}

    def make_pdf(self, a, path, flow, margin):
        """Makes the PDF at `path`. flow: one long text over pages of one size; otherwise one .pg block per page."""
        html = core.without_page_rules(text_of(a, "html") or "")
        margin, left, right = num(a, "margin", margin), num(a, "left", num(a, "margin", margin)), num(a, "right", num(a, "margin", margin))
        folder = tempfile.mkdtemp(prefix="epic-pdf-")
        try:
            order = []
            if flow:
                pages = a.get("pages") or []
                w, h = core.page_sizes(a)[0] if pages else (num(a, "w", 816), num(a, "h", 1056))
                raw = os.path.join(folder, "0.pdf")
                yield self.print_step(html, raw, w, h, (margin, right, margin, left))
                doc = pdftools.open_pdf(read_bytes(raw))
                order = [(doc, n, w * core.PT, h * core.PT) for n in range(doc.get_n_pages())]
            else:
                sizes = core.page_sizes(a)
                order = [None] * len(sizes)
                for k, ((w, h), which) in enumerate(core.size_groups(sizes)):
                    raw = os.path.join(folder, "%d.pdf" % k)
                    css = "<style>%s</style>" % core.only_pages(which, w)
                    at = html.lower().rfind("</head>")
                    # the sheet is a touch larger than the page, so rounding never pushes a page's last line onto a
                    # second sheet; the finished page is cut to its exact size
                    yield self.print_step(html[:at] + css + html[at:] if at >= 0 else css + html, raw, w + 2, h + 2, (0, 0, 0, 0))
                    doc = pdftools.open_pdf(read_bytes(raw))
                    if doc.get_n_pages() < len(which):
                        raise HostError("The PDF could not be made: %d of %d pages came out." % (doc.get_n_pages(), len(which)))
                    for n, i in enumerate(which):
                        order[i] = (doc, n, w * core.PT, h * core.PT)
            edge_left = num(a, "edgeLeft", left)
            made = os.path.join(folder, "made.pdf")
            yield in_thread(lambda: pdftools.finish(order, made, core.Edges(a) if flow else None, margin * core.PT,
                                                    edge_left * core.PT, right * core.PT, a.get("meta") if isinstance(a.get("meta"), dict) else None))
            data = read_bytes(made)
            if path:
                yield in_thread(lambda: core.write_file(path, data))
            return data
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def print_step(self, html, path, w, h, margins):
        """A step: the web engine prints `html` into the file `path`, w x h page units, margins top right bottom left."""
        def step(ok, bad):
            PrintJob(self.context, html, path, w, h, margins, ok, bad)
        return step

    def do_pdfFromHtml(self, a):
        path = self.ask_save(text_of(a, "name") or "Design.pdf")
        yield from self.make_pdf(a, path, False, 0)
        return path

    def do_htmlToPdf(self, a):
        path = self.ask_save(text_of(a, "name") or "Document.pdf")
        yield from self.make_pdf(dict(a, pages=None), path, True, 96)
        return path

    def do_pdfBytes(self, a):
        if text_of(a, "userPassword") or text_of(a, "ownerPassword"):
            raise HostError("The Linux app cannot lock this kind of PDF. Choose the flattened PDF to use a password.")
        return base64.b64encode((yield from self.make_pdf(a, None, False, 0))).decode()

    def do_docPreview(self, a):
        data = yield from self.make_pdf(dict(a, pages=None), None, True, 96)
        return {"pages": (yield in_thread(lambda: pdftools.read_pdf(data, num(a, "scale", 1.5))))}

    def do_print(self, a):
        flow = a.get("paginate") is True
        if self.headless:
            os.makedirs(self.out, exist_ok=True)
            yield from self.make_pdf(a, os.path.join(self.out, "print.pdf"), flow, 0)
            return True
        doc = pdftools.open_pdf((yield from self.make_pdf(a, None, flow, 0)))
        op = Gtk.PrintOperation()
        op.set_job_name(self.window.get_title() or "EPIC PDF")
        op.set_n_pages(doc.get_n_pages())
        op.set_unit(Gtk.Unit.POINTS)
        op.set_use_full_page(True)
        op.set_embed_page_setup(True)
        op.set_default_page_setup(page_setup(*doc.get_page(0).get_size()))

        def draw(op, ctx, n):
            page = doc.get_page(n)
            w, h = page.get_size()
            cr = ctx.get_cairo_context()
            k = min(1.0, ctx.get_width() / w, ctx.get_height() / h)   # smaller paper: the whole page, smaller
            cr.scale(k, k)
            page.render_for_printing(cr)
        op.connect("request-page-setup", lambda op, ctx, n, setup: turn(setup, *doc.get_page(n).get_size()))
        op.connect("draw-page", draw)
        try:
            op.run(Gtk.PrintOperationAction.PRINT_DIALOG, self.window)
        except GLib.Error as e:
            raise HostError("Printing did not work: " + e.message)
        return True

    # ---- helper programs the person may or may not have ----
    def helper(self, names, args, missing, failed, folder, seconds=180):
        tool = next((t for t in map(shutil.which, names) if t), None)
        if not tool:
            raise HostError(missing)
        try:
            p = subprocess.run([tool] + args, cwd=folder, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=seconds)
        except (OSError, subprocess.TimeoutExpired):
            raise HostError(failed)
        if p.returncode:
            raise HostError(failed)
        return p.stdout

    def do_ocr(self, a):
        data = bytes_of(a)

        def work():
            with tempfile.TemporaryDirectory(prefix="epic-pdf-") as d:
                with open(os.path.join(d, "page.png"), "wb") as f:
                    f.write(data)
                return core.ocr_lines(self.helper(
                    ["tesseract"], ["page.png", "stdout", "tsv"],
                    "Reading the words in a picture needs a small extra program on Linux. EPIC PDF's installer (install.sh) names it.",
                    "The words in this picture could not be read.", d).decode("utf-8", "replace"))
        return (yield in_thread(work))

    def do_convertDoc(self, a):
        ext = os.path.splitext(text_of(a, "name") or "")[1].lower()
        if ext not in (".doc", ".rtf", ".odt"):
            raise HostError("Can't convert %s files." % (ext or "these"))
        data = bytes_of(a)

        def work():
            failed = "That document couldn't be converted. Try saving it as .docx first."
            with tempfile.TemporaryDirectory(prefix="epic-pdf-") as d:
                with open(os.path.join(d, "document" + ext), "wb") as f:
                    f.write(data)
                self.helper(["soffice", "libreoffice"],
                            ["-env:UserInstallation=file://" + d + "/settings", "--headless", "--convert-to", "html:HTML:EmbedImages", "--outdir", d, "document" + ext],
                            "On Linux this kind of document needs an office program that can convert it. EPIC PDF's installer (install.sh) names one. Or save it as .docx first.",
                            failed, d)
                try:
                    return core.html_body(read_bytes(os.path.join(d, "document.html")).decode("utf-8", "replace"))
                except OSError:
                    raise HostError(failed)
        return (yield in_thread(work))

    # ---- what Linux has no part for: said plainly (the editor has its own way round, or shows these words) ----
    def do_cutout(self, a):
        raise HostError("Linux has no built-in tool for cutting out the subject of a picture.")

    def do_shareStart(self, a):
        raise HostError("Sharing is started from the Mac app. Other people need only a web browser.")
    do_shareSend = do_shareAdmit = do_shareKick = do_shareStop = do_shareStart

    def do_openWindow(self, a):
        raise HostError("The Linux app has one window.")
    do_newWindowId = do_windows = do_showFile = do_gatherWindows = do_spreadOthers = do_closeSpare = do_openWindow

    def do_check(self, a):
        return []                                       # the editor's own grammar rules do the work on Linux

    def do_checkMany(self, a):
        return [[] for _ in a.get("texts") or []]

    def do_ready(self, a):
        return None

    def do_alive(self, a):                              # the editor is still working on something long
        return None

    # ---- closing ----
    def on_close(self, window, event):
        """Inside a tool the close button goes back to Home, as on the Mac. Otherwise the editor is asked first, and
        the window waits as long as it shows signs of life (core.quit_step)."""
        if self.may_close or not self.loaded:
            if self.search:
                self.search.window.destroy()
            return False
        if self.asking:
            return True
        self.asking, self.answer = True, None
        self.ask_id += 1
        silent = "unsaved" if self.edited else "ok"
        run_js(self.view, "(() => { const say = (r) => window.webkit.messageHandlers.epicLinux.postMessage(JSON.stringify({ id: 0, cmd: 'quitAnswer',"
                          " args: Object.assign({ ask: %d }, r) })); if (window.EpicWindowClose && window.EpicWindowClose()) return say({ state: 'stay' });"
                          " if (!window.EpicBeforeQuit) return say({ state: 'ok' }); window.EpicBeforeQuit().then(say, () => say({ state: '%s' })); })(); void 0"
               % (self.ask_id, silent))
        since = [self.heard.now()]

        def look():
            if self.answer is not None:
                self.asking = False
                self.answered(self.answer)
                return False
            step = core.quit_step(self.heard.running, self.heard.silent(since[0]), self.edited)
            if step == "wait":
                return True
            if step == "ask":
                r = self.say("“%s” is not answering" % self.window.get_title(),
                             "It has changes that aren't saved to a file, and it may still be working on them. EPIC PDF keeps its last safety copy either way.",
                             ["Cancel", "Quit Anyway", "Keep Waiting"])
                if self.answer is not None or r == 2:
                    since[0] = self.heard.now()
                    return True
                if r != 1:
                    self.asking = False
                    return False
            self.asking = False
            self.close()
            return False
        GLib.timeout_add(100, look)
        return True

    def answered(self, r):
        state = r.get("state")
        if state == "stay":
            return
        if state == "unsaved":
            b = self.say("Save “%s” before closing?" % (text_of(r, "title") or "this design"),
                         "It has changes that aren't saved to a file. (If you don't save, EPIC PDF still keeps a safety copy and reopens it next time.)",
                         ["Cancel", "Don't Save", "Save"])
            if b == 2:
                run_js(self.view, "void EpicCommand('saveThenQuit')")
            if b != 1:
                return
        self.close()

    def close(self):
        self.may_close = True
        self.window.close()

    def do_quit(self, a):
        GLib.idle_add(lambda: self.close() and False)
        return True

    # ---- scripts: the body of an async function, run between begin() and end() ----
    def run_script(self, src, name, report):
        js = ("(async () => { await document.fonts.ready; const args = %s; const name = %s; const epic = CC.Script.begin(args); let r;"
              " try { const __v = await (async () => { %s\n})(); r = CC.Script.end(true, __v); } catch (e) { r = CC.Script.end(false, e); } %s"
              "window.webkit.messageHandlers.epicLinux.postMessage(JSON.stringify({ id: 0, cmd: 'scriptDone', args: r })); })(); void 0"
              % (json.dumps(self.script_args), json.dumps(name), src, "CC.Script.report(r, name); " if report else ""))

        def done(err):
            if err is None:
                return
            if self.headless:
                self.finish(1, "SCRIPT FAILED: " + err.message)
            else:
                run_js(self.view, "CC.toast(%s, 7000)" % json.dumps("%s stopped: %s" % (name, err.message)))
        run_js(self.view, js, done)

    def script_done(self, r):
        written = [w for w in r.get("written") or [] if isinstance(w, str)]
        if not self.headless:
            if r.get("ok") and written:
                try:
                    self.do_reveal({"path": self.out})
                except HostError:
                    pass
            return
        for w in written:
            print("wrote " + w)
        if r.get("ok"):
            if isinstance(r.get("result"), str):
                print("result: " + r["result"])
            self.finish(0, "SCRIPT OK: %d file(s)" % len(written))
        else:
            self.finish(1, "SCRIPT FAILED: " + (text_of(r, "error") or "unknown error"))

    def finish(self, code, line):
        print(line, flush=True)
        self.code = code
        Gtk.main_quit()
        return False

    def do_script(self, a):
        op = text_of(a, "op")
        if op == "write":
            if not self.out:
                raise HostError("No script is running.")
            dest, data = core.script_path(self.out, text_of(a, "name")), bytes_of(a)
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            yield in_thread(lambda: core.write_file(dest, data))
            return dest
        if op == "read":
            return (yield from self.do_readFile(a))
        if op == "log":
            if self.headless:
                print(text_of(a, "text") or "", flush=True)
            return None
        raise HostError("Unknown script command %s" % op)

    def do_runScript(self, a):
        """The command list's "Run a script": what it writes goes to an "out" folder beside it."""
        if self.headless:
            raise HostError("A script is already running.")
        path = self.ask_open("Choose a script to run on EPIC PDF", pattern=("Script", "*.js"))[0]
        with open(path, encoding="utf-8") as f:
            src = f.read()
        self.out, self.script_args = os.path.join(os.path.dirname(path), "out"), {}
        self.run_script(src, os.path.basename(path), True)


def page_setup(w, h, margins=(0, 0, 0, 0)):
    """Paper of exactly w x h points, margins top right bottom left."""
    s = Gtk.PageSetup()
    s.set_orientation(Gtk.PageOrientation.PORTRAIT)
    s.set_paper_size(Gtk.PaperSize.new_custom("epic-%gx%g" % (w, h), "%g x %g" % (w, h), w, h, Gtk.Unit.POINTS))
    for set_margin, m in zip((s.set_top_margin, s.set_right_margin, s.set_bottom_margin, s.set_left_margin), margins):
        set_margin(m, Gtk.Unit.POINTS)
    return s


def turn(setup, w, h):
    """Paper to print on follows each page's shape: a wide page on turned paper."""
    setup.set_orientation(Gtk.PageOrientation.LANDSCAPE if w > h else Gtk.PageOrientation.PORTRAIT)


class PrintJob:
    """One document printed to a PDF file by the web engine, off the screen."""
    printer = None

    def __init__(self, context, html, path, w, h, margins, ok, bad):
        self.path, self.w, self.h, self.margins, self.ok, self.bad, self.over = path, w, h, margins, ok, bad, False
        pages = WebKit2.UserContentManager()
        pages.connect("script-message-received::epicPrint", lambda *_: self.print_now())
        pages.register_script_message_handler("epicPrint")
        self.view = WebKit2.WebView(web_context=context, user_content_manager=pages)
        s = self.view.get_settings()
        s.set_property("enable-javascript-markup", False)           # the document's own text never runs as code here
        s.set_property("print-backgrounds", True)
        s.set_property("hardware-acceleration-policy", WebKit2.HardwareAccelerationPolicy.NEVER)
        self.window = Gtk.OffscreenWindow()
        self.window.set_default_size(max(200, int(w)), max(200, int(h)))
        self.window.add(self.view)
        self.window.show_all()
        self.view.connect("load-changed", self.on_load)
        self.timer = GLib.timeout_add_seconds(20, self.late)        # a font or picture that never arrives holds nothing up
        self.limit = GLib.timeout_add_seconds(180, self.too_long)
        self.op = None
        self.view.load_html(html, "epic://app/")

    def on_load(self, view, event):
        if event == WebKit2.LoadEvent.FINISHED:
            run_js(view, "(async () => { try { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); }"
                         " finally { window.webkit.messageHandlers.epicPrint.postMessage('ready'); } })(); void 0")

    def late(self):
        self.timer = 0
        self.print_now()
        return False

    def too_long(self):
        self.limit = 0
        self.end(HostError("The PDF took too long to make."))
        return False

    @classmethod
    def find_printer(cls):
        """The print system's own "print to a file": its name follows the system's language, so it is looked up."""
        if cls.printer is None:
            found = []

            def look(p, *_):
                if p.is_virtual() and p.accepts_pdf():
                    found.append(p.get_name())
                return False
            try:
                Gtk.enumerate_printers(look, None, True)
            except TypeError:
                Gtk.enumerate_printers(look, True)
            cls.printer = found[0] if found else "Print to File"
        return cls.printer

    def print_now(self):
        if self.op or self.over:
            return
        k = core.PT
        setup = page_setup(self.w * k, self.h * k, [m * k for m in self.margins])
        ps = Gtk.PrintSettings()
        ps.set_printer(self.find_printer())
        ps.set("output-uri", GLib.filename_to_uri(self.path, None))
        ps.set("output-file-format", "pdf")
        ps.set_paper_size(setup.get_paper_size())
        self.op = WebKit2.PrintOperation.new(self.view)
        self.op.set_print_settings(ps)
        self.op.set_page_setup(setup)
        self.error = None
        self.op.connect("failed", lambda op, e: setattr(self, "error", e))
        self.op.connect("finished", lambda op: self.end(self.error))
        self.op.print_()

    def end(self, error=None):
        if self.over:
            return
        self.over = True
        for t in (self.timer, self.limit):
            if t:
                GLib.source_remove(t)
        GLib.idle_add(lambda: self.window.destroy() and False)
        if error is None and not (os.path.exists(self.path) and os.path.getsize(self.path)):
            error = HostError("The PDF could not be made: the system's print-to-file part is missing.")
        if error is None:
            self.ok()
        else:
            self.bad(error if isinstance(error, HostError) else HostError("The PDF could not be made: " + words(error)))


class SearchWindow:
    """A small web window for looking things up. It keeps nothing afterwards, downloads nothing and cannot reach the
    editor or the person's files."""

    def __init__(self, app):
        self.app, self.engine = app, ""
        self.window = Gtk.Window(title="Web Search")
        self.window.set_default_size(980, 720)
        self.window.set_transient_for(app.window)
        bar = Gtk.Box(spacing=6, margin=6)
        for label, tip, act in (("◀", "Back", lambda *_: self.view.go_back()), ("▶", "Forward", lambda *_: self.view.go_forward()),
                                ("⟳", "Load again", lambda *_: self.view.reload())):
            b = Gtk.Button(label=label)
            b.set_tooltip_text(tip)
            b.get_accessible().set_name(tip)
            b.connect("clicked", act)
            bar.pack_start(b, False, False, 0)
        self.entry = Gtk.Entry()
        self.entry.set_placeholder_text("Search, or type a web address")
        self.entry.connect("activate", lambda *_: self.go())
        bar.pack_start(self.entry, True, True, 0)
        out = Gtk.Button(label="Open in Browser")
        out.connect("clicked", lambda *_: self.outside())
        bar.pack_start(out, False, False, 0)
        context = WebKit2.WebContext.new_ephemeral()
        context.connect("download-started", lambda c, d: d.cancel())
        self.view = WebKit2.WebView(web_context=context)
        self.view.connect("permission-request", lambda v, r: r.deny() or True)
        self.view.connect("decide-policy", self.on_policy)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        box.pack_start(bar, False, False, 0)
        box.pack_start(self.view, True, True, 0)
        self.window.add(box)
        self.window.connect("delete-event", lambda w, e: w.hide() or True)
        box.show_all()

    def on_policy(self, view, decision, kind):
        if kind == WebKit2.PolicyDecisionType.RESPONSE:
            return False
        url = decision.get_navigation_action().get_request().get_uri() or ""
        if kind == WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION:
            decision.ignore()
            if url.startswith(("http://", "https://")):
                view.load_uri(url)
            return True
        if not url.startswith(("http://", "https://", "about:", "blob:", "data:")):
            decision.ignore()
            return True
        return False

    def open(self, url, engine):
        self.engine = engine
        if url:
            self.view.load_uri(url)
        self.window.present()
        self.entry.grab_focus()

    def go(self):
        try:
            self.view.load_uri(core.search_address(self.engine, self.entry.get_text()))
        except HostError as e:
            self.app.say(str(e))

    def outside(self):
        try:
            self.app.open_outside(core.web_address(self.view.get_uri()))
        except (HostError, GLib.Error) as e:
            self.app.say(words(e))


def main(argv):
    GLib.set_prgname(APP_ID)                            # the name the desktop matches the menu entry with
    GLib.set_application_name("EPIC PDF")
    if argv[:1] == ["--script"]:
        if len(argv) < 2:
            print("SCRIPT FAILED: no script named")
            return 2
        if not Gtk.init_check([])[0]:
            print("SCRIPT FAILED: no display. On a computer without a screen, start it with xvfb-run.")
            return 2
        script, out, kv = core.script_args(argv[1:])
        app = App(script=script, out=out, script_args=kv)
        Gtk.main()
        return app.code
    if not Gtk.init_check([])[0]:
        sys.exit("EPIC PDF needs a desktop to open its window on.")
    running = {}
    gapp = Gtk.Application(application_id=APP_ID, flags=Gio.ApplicationFlags.HANDLES_OPEN)

    def start(*_):
        """The first start opens the window; a second one brings it forward (two would share one store of designs)."""
        if "app" not in running:
            running["app"] = App(application=gapp)
        running["app"].window.present()

    def open_these(gapp, files, *_):
        start()
        running["app"].open_files([f.get_path() for f in files if f.get_path()])
    gapp.connect("activate", start)
    gapp.connect("open", open_these)
    return gapp.run([sys.argv[0]] + [a for a in argv if a != "--"])


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
