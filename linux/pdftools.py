"""EPIC PDF, Linux app: reading PDFs and finishing the ones it makes, with the system's own Poppler and cairo."""
import base64
import io
import math

import cairo
import gi

gi.require_version("Poppler", "0.18")
from gi.repository import GLib, Poppler      # noqa: E402

import epiccore as core                      # noqa: E402

LARGEST = 9000                         # no side of a page picture is larger than this many dots


def open_pdf(data):
    """A Poppler document from bytes."""
    try:
        if hasattr(Poppler.Document, "new_from_bytes"):
            doc = Poppler.Document.new_from_bytes(GLib.Bytes.new(data), None)
        else:
            doc = Poppler.Document.new_from_data(data, None)
    except GLib.Error as e:
        if e.matches(Poppler.error_quark(), Poppler.Error.ENCRYPTED):
            raise core.HostError("That PDF is password-protected.")
        raise core.HostError("That PDF couldn't be read.")
    if doc is None or doc.get_n_pages() < 1:
        raise core.HostError("That PDF couldn't be read.")
    return doc


def jpeg(surface, w, h):
    gi.require_version("GdkPixbuf", "2.0")
    from gi.repository import GdkPixbuf
    buf = io.BytesIO()
    surface.write_to_png(buf)
    loader = GdkPixbuf.PixbufLoader.new_with_type("png")
    loader.write(buf.getvalue())
    loader.close()
    ok, out = loader.get_pixbuf().save_to_bufferv("jpeg", ["quality"], ["90"])
    if not ok:
        raise core.HostError("That PDF couldn't be read.")
    return bytes(out)


def page_lines(page):
    text = page.get_text() or ""
    ok, rects = page.get_text_layout()
    if not text or not ok:
        return []
    looks = []
    for t in page.get_text_attributes() or []:
        c = t.color
        looks.append((t.start_index, t.end_index, t.font_name or "", t.font_size, (c.red / 65535, c.green / 65535, c.blue / 65535)))
    return core.text_lines(text, [(r.x1, r.y1, r.x2, r.y2) for r in rects], looks)


def read_pdf(data, scale):
    """Every page: a picture, its lines of words and the places of its pictures, in the editor's page units."""
    doc, out = open_pdf(data), []
    for i in range(doc.get_n_pages()):
        page = doc.get_page(i)
        w, h = page.get_size()
        k = min(max(0.2, float(scale)) / core.PT, LARGEST / max(1.0, w, h))
        pw, ph = max(1, int(round(w * k))), max(1, int(round(h * k)))
        surface = cairo.ImageSurface(cairo.FORMAT_RGB24, pw, ph)
        cr = cairo.Context(surface)
        cr.set_source_rgb(1, 1, 1)
        cr.paint()
        cr.scale(pw / w, ph / h)
        page.render(cr)
        surface.flush()
        try:
            lines = page_lines(page)
        except Exception:                     # the picture of the page is still right
            lines = []
        try:
            images = core.picture_boxes([(m.area.x1, m.area.y1, m.area.x2, m.area.y2) for m in page.get_image_mapping()], w, h)
        except Exception:
            images = []
        out.append({"w": w / core.PT, "h": h / core.PT, "image": "data:image/jpeg;base64," + base64.b64encode(jpeg(surface, pw, ph)).decode(),
                    "lines": lines, "images": images, "shapes": []})
    return out


def _font(cr, family, size, bold=False):
    cr.select_font_face(family or "sans-serif", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD if bold else cairo.FONT_WEIGHT_NORMAL)
    cr.set_font_size(size)


def draw_edges(cr, edges, i, count, w, h, margin, left, right):
    """Header, footer, page number, watermark and frame of one finished page. Everything in points."""
    if edges.border:
        inset = max(18.0, margin * 0.45)
        cr.set_source_rgb(0.2, 0.2, 0.2)
        cr.set_line_width(1)
        cr.rectangle(inset, inset, w - 2 * inset, h - 2 * inset)
        cr.stroke()
    size = edges.font_size()
    _font(cr, edges.font, size)
    shade = 0 if edges.font else 0.5
    cr.set_source_rgb(shade, shade, shade)
    asc, desc = cr.font_extents()[:2]
    for text, side, y in edges.lines(i, count, h, margin):
        cr.move_to(core.line_x(side, w, cr.text_extents(text)[4], left, right), y + (asc - desc) / 2)
        cr.show_text(text)
    if edges.watermark:
        cr.save()
        _font(cr, edges.font, 100, True)
        _font(cr, edges.font, core.watermark_size(w, cr.text_extents(edges.watermark)[4]), True)
        xb, yb, tw, th = cr.text_extents(edges.watermark)[:4]
        cr.translate(w / 2, h / 2)
        cr.rotate(-math.radians(35))
        cr.set_source_rgba(0, 0, 0, 0.09)
        cr.move_to(-tw / 2 - xb, -th / 2 - yb)
        cr.show_text(edges.watermark)
        cr.restore()


def _links(cr, page, height):
    """Web links keep working in the finished file."""
    try:
        for m in page.get_link_mapping():
            if m.action.type != Poppler.ActionType.URI:
                continue
            uri, a = m.action.uri.uri or "", m.area
            if not uri or any(c in uri for c in "'\\\n\r"):
                continue
            cr.tag_begin("Link", "rect=[%.2f %.2f %.2f %.2f] uri='%s'" % (a.x1, height - a.y2, a.x2 - a.x1, a.y2 - a.y1, uri))
            cr.tag_end("Link")
    except Exception:
        pass                                  # an older cairo: the page is still complete, only not clickable


def finish(order, path, edges=None, margin=0.0, left=0.0, right=0.0, meta=None):
    """Writes the finished PDF. `order`: [(document, page number from 0, width, height)] in points."""
    if not order:
        raise core.HostError("The PDF could not be made: it came out with no pages.")
    surface = cairo.PDFSurface(path, order[0][2], order[0][3])
    for key, name in (("TITLE", "title"), ("AUTHOR", "author"), ("SUBJECT", "subject"), ("KEYWORDS", "keywords")):
        v = (meta or {}).get(name)
        if isinstance(v, str) and v and hasattr(cairo, "PDFMetadata"):
            surface.set_metadata(getattr(cairo.PDFMetadata, key), v)
    cr = cairo.Context(surface)
    for i, (doc, n, w, h) in enumerate(order):
        surface.set_size(w, h)
        page = doc.get_page(n)
        cr.save()
        cr.rectangle(0, 0, w, h)
        cr.clip()
        page.render_for_printing(cr)
        cr.restore()
        _links(cr, page, page.get_size()[1])
        if edges is not None and edges.any:
            cr.save()
            draw_edges(cr, edges, i, len(order), w, h, margin, left, right)
            cr.restore()
        cr.show_page()
    surface.finish()
