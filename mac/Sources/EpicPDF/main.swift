// EPIC PDF — native Mac shell.
// Hosts the editor (web/) in a WKWebView served from a private epic:// address, and adds
// what a browser can't: real Save dialogs, PDF reading (PDFKit), sharp vector PDF output,
// printing, the Mac's spelling & grammar checker, and the full list of installed fonts.

import AppKit
import CoreImage
import PDFKit
import UniformTypeIdentifiers
import Vision
import WebKit

struct HostError: LocalizedError {
    let message: String
    init(_ m: String) { message = m }
    var errorDescription: String? { message }
}

// MARK: - Serving the editor's files

final class SchemeHandler: NSObject, WKURLSchemeHandler {
    let root: URL
    init(root: URL) { self.root = root.standardizedFileURL }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        // inside the web folder only: "…/web" alone also matched the folder "…/web-old" beside it
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didFailWithError(NSError(domain: NSURLErrorDomain, code: NSURLErrorFileDoesNotExist))
            return
        }
        let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
                     "svg": "image/svg+xml", "png": "image/png", "jpg": "image/jpeg", "json": "application/json", "woff2": "font/woff2"]
        let mime = types[file.pathExtension.lowercased()] ?? "application/octet-stream"
        let resp = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                   headerFields: ["Content-Type": mime, "Content-Length": "\(data.count)", "Cache-Control": "no-cache"])!
        task.didReceive(resp)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

// MARK: - PDF reading

enum PDFReader {
    /// The system's PDF reader does not give back what it takes while reading the look of each line of text (measured
    /// 12 Dec 2026: about 30 MB stayed for every opening of an 18 MB file, and the whole file stayed with it). So the
    /// app asks a short-lived copy of itself (`--pdfread <file> <result> <scale>`): when that copy ends, the memory
    /// goes with it. Falls back to reading in the app itself when the copy could not be started or broke.
    static func readApart(_ data: Data, scale: CGFloat) async throws -> [[String: Any]] {
        if let exe = Bundle.main.executableURL {
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent("epic-pdf-\(UUID().uuidString)")
            if (try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)) != nil {
                defer { try? FileManager.default.removeItem(at: dir) }
                let input = dir.appendingPathComponent("in.pdf"), output = dir.appendingPathComponent("out.json")
                if (try? data.write(to: input)) != nil {
                    let p = Process()
                    p.executableURL = exe
                    p.arguments = ["--pdfread", input.path, output.path, "\(Double(scale))"]
                    p.standardOutput = FileHandle.nullDevice
                    p.standardError = FileHandle.nullDevice
                    let code: Int32? = await withCheckedContinuation { (c: CheckedContinuation<Int32?, Never>) in
                        p.terminationHandler = { done in c.resume(returning: done.terminationStatus) }
                        do { try p.run() } catch { p.terminationHandler = nil; c.resume(returning: nil) }
                    }
                    if code == 0, let d = try? Data(contentsOf: output), let pages = (try? JSONSerialization.jsonObject(with: d)) as? [[String: Any]] { return pages }
                    if code == 3 { throw HostError((try? String(contentsOf: dir.appendingPathComponent("why"), encoding: .utf8)) ?? "That PDF couldn't be read.") }
                }
            }
        }
        return try read(data, scale: scale)
    }
    /// Turns each PDF page into a picture plus a list of text lines (positions in CSS pixels).
    static func read(_ data: Data, scale: CGFloat) throws -> [[String: Any]] {
        guard let pdf = PDFDocument(data: data) else { throw HostError("That PDF couldn't be read.") }
        if pdf.isLocked { throw HostError("That PDF is password-protected.") }
        let k: CGFloat = 4.0 / 3.0 // points → CSS pixels
        var pages: [[String: Any]] = []
        for i in 0..<pdf.pageCount { autoreleasepool {   // each page's bitmap and text objects are let go before the next page
            guard let page = pdf.page(at: i) else { return }
            let box = page.bounds(for: .cropBox)
            let rot = ((page.rotation % 360) + 360) % 360
            let ptW = rot == 90 || rot == 270 ? box.height : box.width
            let ptH = rot == 90 || rot == 270 ? box.width : box.height
            let pxW = Int((ptW * k * scale).rounded()), pxH = Int((ptH * k * scale).rounded())
            guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pxW, pixelsHigh: pxH, bitsPerSample: 8, samplesPerPixel: 4,
                                             hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
                  let ctx = NSGraphicsContext(bitmapImageRep: rep) else { return }
            NSGraphicsContext.saveGraphicsState()
            NSGraphicsContext.current = ctx
            let cg = ctx.cgContext
            cg.setFillColor(NSColor.white.cgColor)
            cg.fill(CGRect(x: 0, y: 0, width: pxW, height: pxH))
            cg.scaleBy(x: CGFloat(pxW) / ptW, y: CGFloat(pxH) / ptH)
            page.draw(with: .cropBox, to: cg)
            NSGraphicsContext.restoreGraphicsState()
            let jpg = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.9]) ?? Data()

            var lines: [[String: Any]] = []
            if rot == 0, let sel = page.selection(for: box) {
                for line in sel.selectionsByLine() {
                    guard let text = line.string?.trimmingCharacters(in: .newlines), !text.trimmingCharacters(in: .whitespaces).isEmpty else { continue }
                    let b = line.bounds(for: page)
                    if b.width < 1 || b.height < 1 { continue }
                    var font = "Helvetica Neue", size = b.height * 0.8, bold = false, italic = false, color = "#000000"
                    if let attr = line.attributedString, attr.length > 0 {
                        if let f = attr.attribute(.font, at: 0, effectiveRange: nil) as? NSFont {
                            font = cleanFamily(f.familyName ?? f.fontName)
                            size = f.pointSize
                            let t = f.fontDescriptor.symbolicTraits
                            bold = t.contains(.bold) || f.fontName.lowercased().contains("bold")
                            italic = t.contains(.italic) || f.fontName.lowercased().contains("italic")
                        }
                        if let c = attr.attribute(.foregroundColor, at: 0, effectiveRange: nil) as? NSColor, let s = c.usingColorSpace(.sRGB) {
                            color = String(format: "#%02x%02x%02x", Int(s.redComponent * 255), Int(s.greenComponent * 255), Int(s.blueComponent * 255))
                        }
                    }
                    lines.append(["text": text, "x": (b.minX - box.minX) * k, "y": (box.maxY - b.maxY) * k, "w": b.width * k, "h": b.height * k,
                                  "font": font, "size": size * k, "bold": bold, "italic": italic, "color": color])
                }
            }
            // where the pictures sit on the page, so each can become its own movable piece
            var images: [[String: Any]] = []
            var shapes: [[String: Any]] = []
            if rot == 0, let ref = page.pageRef {
                let found = PDFPictures.scan(ref)
                let hex = { (c: [CGFloat]) -> String in String(format: "#%02x%02x%02x", Int((max(0, min(1, c[0])) * 255).rounded()), Int((max(0, min(1, c[1])) * 255).rounded()), Int((max(0, min(1, c[2])) * 255).rounded())) }
                for sh in found.shapes {
                    let c = sh.box.intersection(box)
                    if c.isNull || (c.width * k < 0.4 && c.height * k < 0.4) { continue }
                    var d: [String: Any] = ["k": sh.kind, "x": (c.minX - box.minX) * k, "y": (box.maxY - c.maxY) * k, "w": c.width * k, "h": c.height * k]
                    if let f = sh.fill { d["fill"] = hex(f) }
                    if let st = sh.stroke { d["stroke"] = hex(st); d["sw"] = sh.lw * k }
                    if sh.radius > 0 { d["r"] = sh.radius * k }
                    if sh.alpha < 0.995 { d["a"] = sh.alpha }
                    if sh.oval { d["oval"] = true }
                    if !sh.d.isEmpty {
                        d["d"] = sh.d; d["px"] = (sh.pbox.minX - box.minX) * k; d["py"] = (box.maxY - sh.pbox.maxY) * k; d["pw"] = sh.pbox.width * k; d["ph"] = sh.pbox.height * k
                        if sh.evenOdd { d["eo"] = true }
                    }
                    if sh.kind == "line" { d["x1"] = (sh.a.x - box.minX) * k; d["y1"] = (box.maxY - sh.a.y) * k; d["x2"] = (sh.b.x - box.minX) * k; d["y2"] = (box.maxY - sh.b.y) * k }
                    shapes.append(d)
                }
                for r in found.rects {
                    let c = r.intersection(box)
                    if c.isNull || c.width * k < 24 || c.height * k < 24 { continue }
                    if c.width * c.height > box.width * box.height * 0.8 { continue }      // a full-page scan: leave it flat
                    if c.width * c.height < r.width * r.height * 0.5 { continue }          // mostly off the page
                    images.append(["x": (c.minX - box.minX) * k, "y": (box.maxY - c.maxY) * k, "w": c.width * k, "h": c.height * k])
                    if images.count >= 40 { break }
                }
            }
            pages.append(["w": ptW * k, "h": ptH * k, "image": "data:image/jpeg;base64," + jpg.base64EncodedString(), "lines": lines, "images": images, "shapes": shapes])
        } }
        return pages
    }

    static func cleanFamily(_ name: String) -> String {
        var n = name
        if let plus = n.firstIndex(of: "+"), n.distance(from: n.startIndex, to: plus) == 6 { n = String(n[n.index(after: plus)...]) }
        for suffix in ["-Bold", "-Italic", "-Regular", "-BoldItalic", "MT", "PS"] where n.hasSuffix(suffix) { n = String(n.dropLast(suffix.count)) }
        return n
    }
}

// MARK: - Pictures inside a PDF page

/// Walks a page's drawing instructions and notes where each picture is painted (in PDF points).
enum PDFPictures {
    final class Walk {
        var ctm = CGAffineTransform.identity
        var stack: [CGAffineTransform] = []
        var rects: [CGRect] = []
        var streams: [CGPDFContentStreamRef] = []
        var depth = 0
        // ---- drawn shapes (2.9.1): what is filled or stroked on the page, in the order it is painted ----
        struct G {            // the part of the graphics state that matters for shapes
            var fill: [CGFloat] = [0, 0, 0], stroke: [CGFloat] = [0, 0, 0]
            var fillOdd = false, strokeOdd = false   // a pattern or shading instead of a plain colour
            var lw: CGFloat = 1, fa: CGFloat = 1, sa: CGFloat = 1
            var clip: CGRect? = nil, clipKind = "rect", clipRadius: CGFloat = 0
        }
        var g = G()
        var gstack: [G] = []
        var pts: [CGPoint] = []            // the path being built, already in page space
        var lines: [(CGPoint, CGPoint)] = []
        var start = CGPoint.zero, cur = CGPoint.zero
        var nSub = 0, nLine = 0, nCurve = 0, nRect = 0
        var closed = false, axis = true, pendingClip = false, moved = false   // moved: a subpath was started and has no segment yet
        var ops: [(Character, CGPoint, CGPoint, CGPoint)] = []   // the outline as drawn: M, L, C, Z in page space
        var opsOver = false
        func op(_ k: Character, _ a: CGPoint = .zero, _ b: CGPoint = .zero, _ c: CGPoint = .zero) { if ops.count < 700 { ops.append((k, a, b, c)) } else { opsOver = true } }
        var shapes: [Shape] = []
        var tooMany = false
        func resetPath() { pts.removeAll(keepingCapacity: true); lines.removeAll(keepingCapacity: true); ops.removeAll(keepingCapacity: true); opsOver = false; nSub = 0; nLine = 0; nCurve = 0; nRect = 0; closed = false; axis = true; pendingClip = false; moved = false }
        /// A subpath counts (and its starting point joins the outline) only once something is drawn from it: a bare move does not.
        func begin() { if moved { moved = false; nSub += 1; pts.append(start); op("M", start) } }
    }
    struct Shape {
        var kind: String              // rect, ellipse, line, shade (a plain box filled with a shading), path (anything else)
        var box: CGRect               // what shows, in page space (points, origin bottom left)
        var fill: [CGFloat]?, stroke: [CGFloat]?
        var lw: CGFloat = 0, radius: CGFloat = 0, alpha: CGFloat = 1
        var a = CGPoint.zero, b = CGPoint.zero   // the two ends of a line
        var d = ""                    // an odd form: its outline, 0...100 across pbox, y downwards
        var pbox = CGRect.zero        // the box of that outline, in page space
        var evenOdd = false, oval = false
    }
    static func nums(_ s: CGPDFScannerRef, _ max: Int = 8) -> [CGFloat] {
        var out: [CGFloat] = []
        var v: CGPDFReal = 0
        while out.count < max, CGPDFScannerPopNumber(s, &v) { out.insert(v, at: 0) }
        return out
    }
    /// The operands of a colour operator: its numbers, and whether a name (a pattern) was among them. Objects are
    /// taken one by one and looked at, because asking the scanner for a name throws away whatever else is on top.
    static func colour(_ s: CGPDFScannerRef) -> (v: [CGFloat], named: Bool) {
        var out: [CGFloat] = []
        var named = false
        var obj: CGPDFObjectRef?
        while out.count < 8, CGPDFScannerPopObject(s, &obj), let o = obj {
            var r: CGPDFReal = 0
            if CGPDFObjectGetValue(o, .real, &r) { out.insert(r, at: 0) } else { named = true }   // a whole number is given as a real too
        }
        return (out, named)
    }
    static func rgb(_ v: [CGFloat]) -> [CGFloat]? {
        switch v.count {
        case 1: return [v[0], v[0], v[0]]
        case 3: return v
        case 4: return [(1 - v[0]) * (1 - v[3]), (1 - v[1]) * (1 - v[3]), (1 - v[2]) * (1 - v[3])]
        default: return nil
        }
    }
    static func bounds(_ pts: [CGPoint]) -> CGRect {
        guard var x0 = pts.first?.x, var y0 = pts.first?.y else { return .null }
        var x1 = x0, y1 = y0
        for q in pts { x0 = min(x0, q.x); x1 = max(x1, q.x); y0 = min(y0, q.y); y1 = max(y1, q.y) }
        return CGRect(x: x0, y: y0, width: x1 - x0, height: y1 - y0)
    }
    /// What the finished path is: a plain box, a box with round corners, an ellipse, a single straight line, or something else.
    static func classify(_ w: Walk) -> (kind: String, radius: CGFloat) {
        let box = bounds(w.pts)
        let onCorner = { (q: CGPoint) -> Bool in (abs(q.x - box.minX) < 0.05 || abs(q.x - box.maxX) < 0.05) && (abs(q.y - box.minY) < 0.05 || abs(q.y - box.maxY) < 0.05) }
        if w.nSub == 1, w.nCurve == 0, w.axis {
            if w.nRect == 1 && w.nLine == 0 { return ("rect", 0) }
            if w.nRect == 0 && (w.nLine == 3 || w.nLine == 4) && w.pts.allSatisfy(onCorner) && box.width > 0 && box.height > 0 { return ("rect", 0) }
        }
        if w.nSub == 1, w.nRect == 0, w.nCurve == 0, w.nLine == 1 { return ("line", 0) }
        if w.nSub == 1, w.nRect == 0, w.nLine == 0, w.nCurve == 4 { return ("ellipse", 0) }
        if w.nSub == 1, w.nRect == 0, w.nCurve == 4, w.nLine >= 3, w.nLine <= 4, w.axis {
            // a box with round corners: the corner size is what the straight sides leave over
            var r: CGFloat = 0
            for (a, b) in w.lines where abs(a.y - b.y) < 0.05 { r = max(r, (box.width - abs(a.x - b.x)) / 2) }
            if r == 0 { for (a, b) in w.lines where abs(a.x - b.x) < 0.05 { r = max(r, (box.height - abs(a.y - b.y)) / 2) } }
            return ("round", max(0, min(r, min(box.width, box.height) / 2)))
        }
        return ("path", 0)
    }
    static func paint(_ w: Walk, fill: Bool, stroke: Bool, evenOdd: Bool = false) {
        defer { endPath(w) }
        guard !w.pts.isEmpty, !w.tooMany, fill || stroke else { return }
        if w.shapes.count >= 1500 { w.tooMany = true; return }
        var (kind, radius) = classify(w)
        var box = bounds(w.pts)
        let scale = sqrt(abs(w.ctm.a * w.ctm.d - w.ctm.b * w.ctm.c))
        let lw = stroke ? max(w.g.lw * scale, 0.25) : 0
        var sh = Shape(kind: kind, box: box, fill: nil, stroke: nil)
        if kind == "line" { sh.a = w.pts[0]; sh.b = w.pts[w.pts.count - 1]; if !stroke { return } }
        var shadeRadius: CGFloat = 0, clipOK = true
        if fill { if w.g.fillOdd { if kind == "round" { shadeRadius = radius; kind = "shade" } else if kind == "ellipse" { sh.oval = true; kind = "shade" } else { kind = kind == "rect" ? "shade" : "path" } } else { sh.fill = w.g.fill } }
        if stroke, kind == "shade" { kind = "path"; sh.oval = false; shadeRadius = 0 }
        let plain = !(fill && w.g.fillOdd) && !(stroke && w.g.strokeOdd)
        if stroke { if w.g.strokeOdd { kind = "path" } else { sh.stroke = w.g.stroke; sh.lw = lw } }
        if stroke { box = box.insetBy(dx: -lw / 2, dy: -lw / 2) }
        // what the clip leaves of it
        if let c = w.g.clip {
            let vis = box.intersection(c)
            if vis.isNull || vis.width <= 0 || vis.height <= 0 { return }
            let covers = box.minX <= c.minX + 0.3 && box.minY <= c.minY + 0.3 && box.maxX >= c.maxX - 0.3 && box.maxY >= c.maxY - 0.3
            // (an odd form is judged by its outline alone: a drawing's own frame often shaves half the line's width off its edge)
            let ib = (kind == "path" || kind == "line") ? bounds(w.pts) : box
            let inside = c.minX <= ib.minX + 0.3 && c.minY <= ib.minY + 0.3 && c.maxX >= ib.maxX - 0.3 && c.maxY >= ib.maxY - 0.3
            clipOK = inside && w.g.clipKind == "rect"
            if !clipOK, sh.oval || shadeRadius > 0 { sh.oval = false; shadeRadius = 0; kind = "path" }
            if w.g.clipKind == "rect" {
                if inside, kind == "path" || kind == "line" { box = vis }
                if !inside { if kind == "rect" || kind == "shade" { box = vis } else { kind = "path"; box = vis } }
            } else if covers && (kind == "rect" || kind == "shade") && !stroke && (w.g.clipKind == "round" || w.g.clipKind == "ellipse") {
                // a plain box painted through a round window: it shows as that window
                box = c
                if kind == "rect" { kind = w.g.clipKind; radius = w.g.clipRadius } else if w.g.clipKind == "round" { shadeRadius = w.g.clipRadius } else { sh.oval = true }
            } else if !(inside && w.g.clipKind == "rect") {
                // a window of another form: only safe when the shape lies well inside its box, which cannot be told here
                kind = "path"; box = vis
            }
        }
        if box.width < 0.2 && box.height < 0.2 { return }
        sh.kind = kind == "round" ? "rect" : kind
        sh.radius = kind == "round" ? radius : shadeRadius
        // an odd form in plain colours, not cut by a window: its outline goes along, so it can be a true shape
        let slanted = kind == "line" && abs(sh.a.x - sh.b.x) > 0.3 && abs(sh.a.y - sh.b.y) > 0.3
        if (kind == "path" || slanted), plain, clipOK, !w.opsOver, !w.ops.isEmpty {
            let pb = bounds(w.pts)
            let text = outline(w, pb, close: false)
            if text.count <= 9000 { sh.d = text; sh.pbox = pb; sh.evenOdd = evenOdd; sh.kind = "path" }
        }
        sh.box = box
        sh.alpha = fill ? w.g.fa : w.g.sa
        if sh.alpha < 0.02 { return }
        w.shapes.append(sh)
    }
    static func endPath(_ w: Walk) {
        if w.pendingClip, !w.pts.isEmpty {
            let (kind, radius) = classify(w)
            let box = bounds(w.pts)
            if let old = w.g.clip {
                let both = old.intersection(box)
                let newInsideOld = old.minX <= box.minX + 0.3 && old.minY <= box.minY + 0.3 && old.maxX >= box.maxX - 0.3 && old.maxY >= box.maxY - 0.3
                let oldInsideNew = box.minX <= old.minX + 0.3 && box.minY <= old.minY + 0.3 && box.maxX >= old.maxX - 0.3 && box.maxY >= old.maxY - 0.3
                if w.g.clipKind == "rect" && kind == "rect" { w.g.clip = both.isNull ? .zero : both }
                else if w.g.clipKind == "rect" && newInsideOld { w.g.clip = box; w.g.clipKind = kind == "line" ? "path" : kind; w.g.clipRadius = radius }
                else if kind == "rect" && oldInsideNew { /* the older, smaller window stays as it is */ }
                else { w.g.clip = both.isNull ? .zero : both; w.g.clipKind = "path"; w.g.clipRadius = 0 }
            } else { w.g.clip = box; w.g.clipKind = kind == "line" ? "path" : kind; w.g.clipRadius = radius }
        }
        w.resetPath()
    }
    /// One curve of a path. mode 0: both handles given; 1: the first handle is the point the pen is at; 2: the second handle is the end point.
    static func curve(_ w: Walk, _ v: [CGFloat], _ mode: Int) {
        guard v.count == (mode == 0 ? 6 : 4) else { return }
        w.begin()
        let q = stride(from: 0, to: v.count, by: 2).map { CGPoint(x: v[$0], y: v[$0 + 1]).applying(w.ctm) }
        let p1 = mode == 1 ? w.cur : q[0], p3 = q[q.count - 1], p2 = mode == 2 ? p3 : q[q.count - 2]
        if w.pts.count < 4000 { w.pts.append(p1); w.pts.append(p2); w.pts.append(p3) }
        w.op("C", p1, p2, p3)
        w.nCurve += 1; w.cur = p3
    }
    /// The outline as text: M, L, C and Z with numbers from 0 to 100 across the box, y downwards.
    static func outline(_ w: Walk, _ box: CGRect, close: Bool) -> String {
        let sx = 100 / max(box.width, 0.01), sy = 100 / max(box.height, 0.01)
        let f = { (q: CGPoint) -> String in String(format: "%.2f %.2f", Double((q.x - box.minX) * sx), Double((box.maxY - q.y) * sy)) }
        var out: [String] = []
        for (k, a, b, c) in w.ops {
            switch k {
            case "M": out.append("M" + f(a))
            case "L": out.append("L" + f(a))
            case "C": out.append("C" + f(a) + " " + f(b) + " " + f(c))
            default: out.append("Z")
            }
        }
        if close, out.last != "Z" { out.append("Z") }
        return out.joined(separator: " ")
    }
    static func num(_ s: CGPDFScannerRef) -> CGFloat { var v: CGPDFReal = 0; return CGPDFScannerPopNumber(s, &v) ? v : 0 }

    static let table: CGPDFOperatorTableRef = {
        let t = CGPDFOperatorTableCreate()!
        CGPDFOperatorTableSetCallback(t, "q") { _, info in
            let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
            w.stack.append(w.ctm)
            w.gstack.append(w.g)
        }
        CGPDFOperatorTableSetCallback(t, "Q") { _, info in
            let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
            if let last = w.stack.popLast() { w.ctm = last }
            if let last = w.gstack.popLast() { w.g = last }
        }
        CGPDFOperatorTableSetCallback(t, "cm") { s, info in
            let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
            let f = PDFPictures.num(s), e = PDFPictures.num(s), d = PDFPictures.num(s), c = PDFPictures.num(s), b = PDFPictures.num(s), a = PDFPictures.num(s)
            w.ctm = CGAffineTransform(a: a, b: b, c: c, d: d, tx: e, ty: f).concatenating(w.ctm)
        }
        CGPDFOperatorTableSetCallback(t, "Do") { s, info in
            let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
            var name: UnsafePointer<CChar>?
            guard CGPDFScannerPopName(s, &name), let name, let cs = w.streams.last,
                  let obj = CGPDFContentStreamGetResource(cs, "XObject", name) else { return }
            var stream: CGPDFStreamRef?
            guard CGPDFObjectGetValue(obj, .stream, &stream), let stream, let dict = CGPDFStreamGetDictionary(stream) else { return }
            var sub: UnsafePointer<CChar>?
            guard CGPDFDictionaryGetName(dict, "Subtype", &sub), let sub else { return }
            let kind = String(cString: sub)
            if kind == "Image" {
                w.rects.append(CGRect(x: 0, y: 0, width: 1, height: 1).applying(w.ctm))
            } else if kind == "Form", w.depth < 6 {
                // a drawing inside the drawing: follow it with its own matrix
                var m = CGAffineTransform.identity
                var arr: CGPDFArrayRef?
                if CGPDFDictionaryGetArray(dict, "Matrix", &arr), let arr, CGPDFArrayGetCount(arr) == 6 {
                    var v = [CGPDFReal](repeating: 0, count: 6)
                    for i in 0..<6 { CGPDFArrayGetNumber(arr, i, &v[i]) }
                    m = CGAffineTransform(a: v[0], b: v[1], c: v[2], d: v[3], tx: v[4], ty: v[5])
                }
                let saved = w.ctm, savedStack = w.stack, savedG = w.g, savedGStack = w.gstack
                w.resetPath()
                w.ctm = m.concatenating(w.ctm)
                w.depth += 1
                // the form's own /Resources (its pictures and transparency), not its whole stream dictionary
                var formRes: CGPDFDictionaryRef?
                if !CGPDFDictionaryGetDictionary(dict, "Resources", &formRes) { formRes = nil }
                let inner = CGPDFContentStreamCreateWithStream(stream, formRes ?? dict, cs)
                w.streams.append(inner)
                let sc = CGPDFScannerCreate(inner, PDFPictures.table, info)
                CGPDFScannerScan(sc)
                CGPDFScannerRelease(sc)
                w.streams.removeLast()
                CGPDFContentStreamRelease(inner)
                w.depth -= 1
                w.ctm = saved; w.stack = savedStack; w.g = savedG; w.gstack = savedGStack
                w.resetPath()
            }
        }
        // ---- paths ----
        CGPDFOperatorTableSetCallback(t, "m") { s, info in
            let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
            let v = PDFPictures.nums(s, 2); guard v.count == 2 else { return }
            let q = CGPoint(x: v[0], y: v[1]).applying(w.ctm)
            w.start = q; w.cur = q; w.moved = true
        }
        CGPDFOperatorTableSetCallback(t, "l") { s, info in
            let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
            let v = PDFPictures.nums(s, 2); guard v.count == 2 else { return }
            let q = CGPoint(x: v[0], y: v[1]).applying(w.ctm)
            w.begin()
            if abs(q.x - w.cur.x) > 0.05 && abs(q.y - w.cur.y) > 0.05 { w.axis = false }
            if w.lines.count < 64 { w.lines.append((w.cur, q)) }
            w.nLine += 1; w.pts.append(q); w.cur = q; w.op("L", q)
        }
        CGPDFOperatorTableSetCallback(t, "c") { s, info in PDFPictures.curve(Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(), PDFPictures.nums(s, 6), 0) }
        CGPDFOperatorTableSetCallback(t, "v") { s, info in PDFPictures.curve(Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(), PDFPictures.nums(s, 4), 1) }
        CGPDFOperatorTableSetCallback(t, "y") { s, info in PDFPictures.curve(Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(), PDFPictures.nums(s, 4), 2) }
        CGPDFOperatorTableSetCallback(t, "h") { _, info in
            let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
            w.closed = true; w.cur = w.start; if !w.moved { w.op("Z") }
        }
        CGPDFOperatorTableSetCallback(t, "re") { s, info in
            let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
            let v = PDFPictures.nums(s, 4); guard v.count == 4 else { return }
            let c = [CGPoint(x: v[0], y: v[1]), CGPoint(x: v[0] + v[2], y: v[1]), CGPoint(x: v[0] + v[2], y: v[1] + v[3]), CGPoint(x: v[0], y: v[1] + v[3])].map { $0.applying(w.ctm) }
            if abs(c[0].x - c[1].x) > 0.05 && abs(c[0].y - c[1].y) > 0.05 { w.axis = false }
            w.moved = false
            w.pts.append(contentsOf: c); w.nRect += 1; w.nSub += 1; w.start = c[0]; w.cur = c[0]; w.closed = true
            w.op("M", c[0]); w.op("L", c[1]); w.op("L", c[2]); w.op("L", c[3]); w.op("Z")
        }
        CGPDFOperatorTableSetCallback(t, "f") { _, info in PDFPictures.paint(Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(), fill: true, stroke: false) }
        CGPDFOperatorTableSetCallback(t, "F") { _, info in PDFPictures.paint(Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(), fill: true, stroke: false) }
        CGPDFOperatorTableSetCallback(t, "f*") { _, info in PDFPictures.paint(Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(), fill: true, stroke: false, evenOdd: true) }
        CGPDFOperatorTableSetCallback(t, "S") { _, info in PDFPictures.paint(Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(), fill: false, stroke: true) }
        CGPDFOperatorTableSetCallback(t, "s") { _, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); w.closed = true; PDFPictures.paint(w, fill: false, stroke: true) }
        CGPDFOperatorTableSetCallback(t, "B") { _, info in PDFPictures.paint(Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(), fill: true, stroke: true) }
        CGPDFOperatorTableSetCallback(t, "B*") { _, info in PDFPictures.paint(Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(), fill: true, stroke: true, evenOdd: true) }
        CGPDFOperatorTableSetCallback(t, "b") { _, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); w.closed = true; PDFPictures.paint(w, fill: true, stroke: true) }
        CGPDFOperatorTableSetCallback(t, "b*") { _, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); w.closed = true; PDFPictures.paint(w, fill: true, stroke: true, evenOdd: true) }
        CGPDFOperatorTableSetCallback(t, "n") { _, info in PDFPictures.endPath(Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()) }
        CGPDFOperatorTableSetCallback(t, "W") { _, info in Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue().pendingClip = true }
        CGPDFOperatorTableSetCallback(t, "W*") { _, info in Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue().pendingClip = true }
        // a shading painted through the current window (how most gradients are drawn)
        CGPDFOperatorTableSetCallback(t, "sh") { s, info in
            let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
            var name: UnsafePointer<CChar>?
            _ = CGPDFScannerPopName(s, &name)
            guard let c = w.g.clip, !w.tooMany, c.width > 0.2, c.height > 0.2 else { return }
            var sh = Shape(kind: "shade", box: c, fill: nil, stroke: nil, alpha: w.g.fa)
            if w.g.clipKind == "round" { sh.radius = w.g.clipRadius } else if w.g.clipKind == "ellipse" { sh.oval = true } else if w.g.clipKind != "rect" { sh.kind = "path" }
            w.shapes.append(sh)
        }
        // ---- colours, line width, transparency ----
        CGPDFOperatorTableSetCallback(t, "g") { s, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); if let c = PDFPictures.rgb(PDFPictures.nums(s, 1)) { w.g.fill = c; w.g.fillOdd = false } }
        CGPDFOperatorTableSetCallback(t, "G") { s, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); if let c = PDFPictures.rgb(PDFPictures.nums(s, 1)) { w.g.stroke = c; w.g.strokeOdd = false } }
        CGPDFOperatorTableSetCallback(t, "rg") { s, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); if let c = PDFPictures.rgb(PDFPictures.nums(s, 3)) { w.g.fill = c; w.g.fillOdd = false } }
        CGPDFOperatorTableSetCallback(t, "RG") { s, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); if let c = PDFPictures.rgb(PDFPictures.nums(s, 3)) { w.g.stroke = c; w.g.strokeOdd = false } }
        CGPDFOperatorTableSetCallback(t, "k") { s, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); if let c = PDFPictures.rgb(PDFPictures.nums(s, 4)) { w.g.fill = c; w.g.fillOdd = false } }
        CGPDFOperatorTableSetCallback(t, "K") { s, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); if let c = PDFPictures.rgb(PDFPictures.nums(s, 4)) { w.g.stroke = c; w.g.strokeOdd = false } }
        for op in ["sc", "scn"] {
            CGPDFOperatorTableSetCallback(t, op) { s, info in
                let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
                let c = PDFPictures.colour(s)
                if !c.named, let v = PDFPictures.rgb(c.v) { w.g.fill = v; w.g.fillOdd = false } else { w.g.fillOdd = true }
            }
        }
        for op in ["SC", "SCN"] {
            CGPDFOperatorTableSetCallback(t, op) { s, info in
                let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
                let c = PDFPictures.colour(s)
                if !c.named, let v = PDFPictures.rgb(c.v) { w.g.stroke = v; w.g.strokeOdd = false } else { w.g.strokeOdd = true }
            }
        }
        CGPDFOperatorTableSetCallback(t, "cs") { s, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); var name: UnsafePointer<CChar>?; _ = CGPDFScannerPopName(s, &name); w.g.fill = [0, 0, 0]; w.g.fillOdd = false }
        CGPDFOperatorTableSetCallback(t, "CS") { s, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); var name: UnsafePointer<CChar>?; _ = CGPDFScannerPopName(s, &name); w.g.stroke = [0, 0, 0]; w.g.strokeOdd = false }
        CGPDFOperatorTableSetCallback(t, "w") { s, info in let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue(); let v = PDFPictures.nums(s, 1); if v.count == 1 { w.g.lw = v[0] } }
        CGPDFOperatorTableSetCallback(t, "gs") { s, info in
            let w = Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue()
            var name: UnsafePointer<CChar>?
            guard CGPDFScannerPopName(s, &name), let name, let cs = w.streams.last, let obj = CGPDFContentStreamGetResource(cs, "ExtGState", name) else { return }
            var dict: CGPDFDictionaryRef?
            guard CGPDFObjectGetValue(obj, .dictionary, &dict), let dict else { return }
            var v: CGPDFReal = 0
            if CGPDFDictionaryGetNumber(dict, "ca", &v) { w.g.fa = v }
            if CGPDFDictionaryGetNumber(dict, "CA", &v) { w.g.sa = v }
        }
        return t
    }()

    static func rects(_ page: CGPDFPage) -> [CGRect] { scan(page).rects }
    static func scan(_ page: CGPDFPage) -> (rects: [CGRect], shapes: [Shape], tooMany: Bool) {
        let w = Walk()
        let cs = CGPDFContentStreamCreateWithPage(page)
        w.streams.append(cs)
        let info = Unmanaged.passUnretained(w).toOpaque()
        let sc = CGPDFScannerCreate(cs, table, info)
        CGPDFScannerScan(sc)
        CGPDFScannerRelease(sc)
        CGPDFContentStreamRelease(cs)
        // drop repeats (the same picture drawn twice, soft masks) and slivers
        var out: [CGRect] = []
        for r in w.rects.map({ $0.standardized }) where r.width > 4 && r.height > 4 {
            if !out.contains(where: { abs($0.minX - r.minX) < 2 && abs($0.minY - r.minY) < 2 && abs($0.width - r.width) < 2 && abs($0.height - r.height) < 2 }) { out.append(r) }
        }
        return (out, w.tooMany ? [] : w.shapes, w.tooMany)
    }
}

// MARK: - Cutting a picture's subject out of its background (the system's own subject finder)

enum Cutout {
    /// The system's subject finder loads about 25 MB into whatever process uses it and keeps it for good. So the app
    /// asks a short-lived copy of itself (`--cutout <picture> <result>`): when that copy ends, the memory goes with it
    /// and the app stays as small as it was. Returns nil when the copy could not be started or broke (the caller then
    /// does the work in the app itself); throws what the finder said when it ran and found nothing.
    static func runApart(_ data: Data) async throws -> Data? {
        guard let exe = Bundle.main.executableURL else { return nil }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("epic-cut-\(UUID().uuidString)")
        guard (try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)) != nil else { return nil }
        defer { try? FileManager.default.removeItem(at: dir) }
        let input = dir.appendingPathComponent("in"), output = dir.appendingPathComponent("out.png")
        guard (try? data.write(to: input)) != nil else { return nil }
        let p = Process()
        p.executableURL = exe
        p.arguments = ["--cutout", input.path, output.path]
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        let code: Int32? = await withCheckedContinuation { (c: CheckedContinuation<Int32?, Never>) in
            p.terminationHandler = { done in c.resume(returning: done.terminationStatus) }
            do { try p.run() } catch { p.terminationHandler = nil; c.resume(returning: nil) }
        }
        if code == 0, let png = try? Data(contentsOf: output) { return png }
        if code == 3 { throw HostError((try? String(contentsOf: dir.appendingPathComponent("why"), encoding: .utf8)) ?? "No clear subject found in that picture.") }
        return nil
    }
    static func run(_ data: Data) throws -> Data {
        guard #available(macOS 14.0, *) else { throw HostError("Needs macOS 14 or newer.") }
        guard let img = NSImage(data: data), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { throw HostError("Could not read that picture.") }
        let req = VNGenerateForegroundInstanceMaskRequest()
        let handler = VNImageRequestHandler(cgImage: cg, options: [:])
        try handler.perform([req])
        guard let obs = req.results?.first, !obs.allInstances.isEmpty else { throw HostError("No clear subject found in that picture.") }
        let buf = try obs.generateMaskedImage(ofInstances: obs.allInstances, from: handler, croppedToInstancesExtent: false)
        let ci = CIImage(cvPixelBuffer: buf)
        guard let out = CIContext().createCGImage(ci, from: ci.extent),
              let png = NSBitmapImageRep(cgImage: out).representation(using: .png, properties: [:]) else { throw HostError("Could not make the cut-out.") }
        return png
    }
}

// MARK: - Writing checks

enum Speller {
    static let tag = NSSpellChecker.uniqueSpellDocumentTag()
    nonisolated(unsafe) private static var known: [String: [String]] = [:]   // suggestions already looked up, by word (only ever used on the main thread)
    static func check(_ text: String) -> [[String: Any]] {
        let checker = NSSpellChecker.shared
        let ns = text as NSString
        let types = NSTextCheckingResult.CheckingType.spelling.rawValue | NSTextCheckingResult.CheckingType.grammar.rawValue
        let results = checker.check(text, range: NSRange(location: 0, length: ns.length), types: types, options: nil,
                                    inSpellDocumentWithTag: tag, orthography: nil, wordCount: nil)
        var out: [[String: Any]] = []
        for r in results {
            if r.resultType == .spelling {
                let word = ns.substring(with: r.range)
                var guesses = known[word]
                if guesses == nil {
                    guesses = Array((checker.guesses(forWordRange: r.range, in: text, language: nil, inSpellDocumentWithTag: tag) ?? []).prefix(4))
                    if known.count > 5000 { known.removeAll() }
                    known[word] = guesses
                }
                out.append(["start": r.range.location, "len": r.range.length, "kind": "spelling", "guesses": guesses ?? []])
            } else if r.resultType == .grammar, let details = r.grammarDetails {
                for d in details {
                    var range = r.range
                    if let v = d["NSGrammarRange"] as? NSValue { let sub = v.rangeValue; range = NSRange(location: r.range.location + sub.location, length: sub.length) }
                    out.append(["start": range.location, "len": range.length, "kind": "grammar",
                                "msg": d["NSGrammarUserDescription"] as? String ?? "Grammar", "guesses": (d["NSGrammarCorrections"] as? [String]) ?? []])
                }
            }
        }
        return out
    }
}

// MARK: - HTML → PDF and printing (a hidden web view does the drawing)

@MainActor
final class Renderer: NSObject, WKNavigationDelegate {
    private var window: NSWindow!
    private var view: WKWebView!
    private var loaded: CheckedContinuation<Void, Error>?
    private var printed: CheckedContinuation<Bool, Never>?

    func load(html: String, width: CGFloat, height: CGFloat) async throws -> WKWebView {
        let frame = NSRect(x: 0, y: 0, width: max(width, 200), height: max(height, 200))
        window = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.setFrameOrigin(NSPoint(x: -30000, y: -30000))
        view = WKWebView(frame: frame, configuration: WKWebViewConfiguration())
        view.navigationDelegate = self
        window.contentView = view
        window.orderBack(nil)
        try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
            loaded = c
            view.loadHTMLString(html, baseURL: nil)
        }
        _ = try? await view.callAsyncJavaScript("await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode().catch(() => 0))); return 1;", contentWorld: .page)
        try? await Task.sleep(nanoseconds: 250_000_000)
        return view
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loaded?.resume(); loaded = nil }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { loaded?.resume(throwing: error); loaded = nil }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { loaded?.resume(throwing: error); loaded = nil }

    /// Designs: every page is cut out of one tall page so each keeps its own size.
    func pagesPDF(html: String, pages: [(CGFloat, CGFloat)]) async throws -> Data {
        // CSS pixels are 0.75 of a PDF point, so draw at 75% to get true paper sizes (A4 stays A4).
        let k: CGFloat = 0.75
        let maxW = pages.map { $0.0 }.max() ?? 800, total = pages.reduce(0) { $0 + $1.1 }
        let zoomed = html.replacingOccurrences(of: "<head>", with: "<head><style>html{zoom:0.75}</style>")
        let v = try await load(html: zoomed, width: maxW * k, height: total * k)
        let out = PDFDocument()
        var y: CGFloat = 0
        for (w0, h0) in pages {
            let w = w0 * k, h = h0 * k
            let cfg = WKPDFConfiguration()
            cfg.rect = CGRect(x: 0, y: y, width: w, height: h)
            let data = try await v.pdf(configuration: cfg)
            if let d = PDFDocument(data: data), let p = d.page(at: 0) { out.insert(p, at: out.pageCount) }
            y += h
        }
        close()
        guard let data = out.dataRepresentation() else { throw HostError("Couldn't make the PDF.") }
        return data
    }

    /// Documents: let WebKit paginate the text across pages, then save or show the print panel.
    func printHTML(html: String, paper: (CGFloat, CGFloat), margin: CGFloat, left: CGFloat? = nil, right: CGFloat? = nil, saveTo: URL?, parent: NSWindow) async throws -> Bool {
        let v = try await load(html: html, width: paper.0, height: paper.1)
        let info = NSPrintInfo.shared.copy() as! NSPrintInfo
        info.paperSize = NSSize(width: paper.0 * 0.75, height: paper.1 * 0.75)
        info.topMargin = margin * 0.75; info.bottomMargin = margin * 0.75; info.leftMargin = (left ?? margin) * 0.75; info.rightMargin = (right ?? margin) * 0.75
        info.horizontalPagination = .fit
        info.verticalPagination = .automatic
        info.isHorizontallyCentered = false
        info.isVerticallyCentered = false
        if let url = saveTo {
            info.jobDisposition = .save
            info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = url
        }
        let op = v.printOperation(with: info)
        op.showsPrintPanel = saveTo == nil
        op.showsProgressPanel = false
        op.view?.frame = NSRect(x: 0, y: 0, width: paper.0, height: paper.1)
        let ok = await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in
            printed = c
            op.runModal(for: saveTo == nil ? parent : window, delegate: self, didRun: #selector(printDone(_:success:contextInfo:)), contextInfo: nil)
        }
        close()
        return ok
    }

    @objc func printDone(_ op: NSPrintOperation, success: Bool, contextInfo: UnsafeMutableRawPointer?) { printed?.resume(returning: success); printed = nil }

    /// Writes a written document's header, footer and page numbers into the margins of its finished PDF. The print
    /// engine cannot put anything in the margins itself, so each page is redrawn as it is with the lines added on
    /// top; links are carried over. `margin` is in points. Does nothing when there is nothing to add.
    static func stampEdges(_ url: URL, _ e: PageEdges, margin: CGFloat, left: CGFloat? = nil, right: CGFloat? = nil) {
        guard e.any, let old = PDFDocument(url: url), old.pageCount > 0 else { return }
        let data = NSMutableData()
        guard let consumer = CGDataConsumer(data: data as CFMutableData), let ctx = CGContext(consumer: consumer, mediaBox: nil, nil) else { return }
        // small and grey by default; a document that sets its own font (a paper) gets its header and numbers in that font, in black
        var attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 8.5), .foregroundColor: NSColor(white: 0.5, alpha: 1)]
        if !e.font.isEmpty, let f = NSFont(name: e.font, size: min(14, max(8, e.fontSize > 0 ? e.fontSize : 12))) ?? NSFontManager.shared.font(withFamily: e.font, traits: [], weight: 5, size: min(14, max(8, e.fontSize > 0 ? e.fontSize : 12))) {
            attrs = [.font: f, .foregroundColor: NSColor.black]
        }
        for i in 0..<old.pageCount {
            guard let ref = old.page(at: i)?.pageRef else { return }
            var box = ref.getBoxRect(.mediaBox)
            ctx.beginPage(mediaBox: &box)
            ctx.drawPDFPage(ref)
            NSGraphicsContext.saveGraphicsState()
            NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
            func line(_ text: String, y: CGFloat, side: Character = "c") {
                guard !text.isEmpty else { return }
                let t = NSAttributedString(string: text, attributes: attrs), size = t.size()
                let x = side == "l" ? box.minX + (left ?? margin) : side == "r" ? box.maxX - (right ?? margin) - size.width : box.midX - size.width / 2
                t.draw(at: NSPoint(x: x, y: y - size.height / 2))
            }
            // the header and footer sit in the middle; a centred number shares their line, a left or right one stands alone
            let num = e.label(i, old.pageCount), top = e.pos.hasPrefix("t"), side = e.pos.last ?? "c"
            let yTop = box.maxY - max(14, margin / 2), yBot = box.minY + max(14, margin / 2)
            let join = { (a: String, b: String) in [a, b].filter { !$0.isEmpty }.joined(separator: "   ") }
            line(top && side == "c" ? join(e.header, num) : e.header, y: yTop)
            line(!top && side == "c" ? join(e.footer, num) : e.footer, y: yBot)
            if side != "c" { line(num, y: top ? yTop : yBot, side: side) }
            // a faint word across the page, and a frame round it, when the document asks for them
            if !e.watermark.isEmpty {
                let probe = NSAttributedString(string: e.watermark, attributes: [.font: NSFont.boldSystemFont(ofSize: 100)])
                let size = max(24, min(160, 100 * (box.width * 0.82) / max(1, probe.size().width)))
                let t = NSAttributedString(string: e.watermark, attributes: [.font: NSFont.boldSystemFont(ofSize: size), .foregroundColor: NSColor(white: 0, alpha: 0.09)])
                let ts = t.size()
                ctx.saveGState()
                ctx.translateBy(x: box.midX, y: box.midY); ctx.rotate(by: 35 * .pi / 180)
                t.draw(at: NSPoint(x: -ts.width / 2, y: -ts.height / 2))
                ctx.restoreGState()
            }
            if e.border {
                let inset = max(18, margin * 0.45)
                ctx.setStrokeColor(NSColor(white: 0.2, alpha: 1).cgColor); ctx.setLineWidth(1)
                ctx.stroke(box.insetBy(dx: inset, dy: inset))
            }
            NSGraphicsContext.restoreGraphicsState()
            ctx.endPage()
        }
        ctx.closePDF()
        guard let new = PDFDocument(data: data as Data), new.pageCount == old.pageCount else { return }
        for i in 0..<old.pageCount {
            guard let from = old.page(at: i), let to = new.page(at: i) else { continue }
            for a in from.annotations where a.type == "Link" {
                // a link is made afresh on the new page (one lifted off the old page is not saved with the new file)
                let link = PDFAnnotation(bounds: a.bounds, forType: .link, withProperties: nil)
                if let u = a.url { link.url = u } else if let act = a.action { link.action = act } else { continue }
                let none = PDFBorder(); none.lineWidth = 0; link.border = none
                to.addAnnotation(link)
            }
        }
        new.documentAttributes = old.documentAttributes
        new.write(to: url)
    }

    /// Prints a finished PDF through the usual print window (or straight to `saveTo` for a test run).
    func printPDF(_ url: URL, saveTo: URL?, parent: NSWindow) async -> Bool {
        guard let d = PDFDocument(url: url), let first = d.page(at: 0) else { return false }
        let info = NSPrintInfo.shared.copy() as! NSPrintInfo
        info.paperSize = first.bounds(for: .mediaBox).size
        info.topMargin = 0; info.bottomMargin = 0; info.leftMargin = 0; info.rightMargin = 0
        info.isHorizontallyCentered = false; info.isVerticallyCentered = false
        if let saveTo { info.jobDisposition = .save; info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = saveTo }
        guard let op = d.printOperation(for: info, scalingMode: .pageScaleNone, autoRotate: false) else { return false }
        op.showsPrintPanel = saveTo == nil
        op.showsProgressPanel = false
        return await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in
            printed = c
            op.runModal(for: parent, delegate: self, didRun: #selector(printDone(_:success:contextInfo:)), contextInfo: nil)
        }
    }

    private func close() { window?.orderOut(nil); window?.contentView = nil; view = nil }
}

/// What a written document puts in its page margins: header, footer, and the page number's look and place.
/// One side margin of a written document, when the page sends it (else the margin all four sides share).
func sideOf(_ a: [String: Any], _ key: String) -> CGFloat? { (a[key] as? Double).map { CGFloat($0) } }

struct PageEdges {
    var header = "", footer = "", numbers = false, tpl = "{n}", fmt = "decimal", pos = "bc", start = 1, skipFirst = false
    var watermark = "", border = false, font = "", fontSize: CGFloat = 0
    init(_ a: [String: Any]) {
        header = a["header"] as? String ?? ""; footer = a["footer"] as? String ?? ""
        numbers = a["pageNumbers"] as? Bool ?? false
        tpl = a["numTpl"] as? String ?? "{n}"; fmt = a["numFmt"] as? String ?? "decimal"
        let p = a["numPos"] as? String ?? "bc"; pos = ["tl", "tc", "tr", "bl", "bc", "br"].contains(p) ? p : "bc"
        start = (a["numStart"] as? NSNumber)?.intValue ?? 1; skipFirst = a["numSkipFirst"] as? Bool ?? false
        watermark = a["watermark"] as? String ?? ""; border = a["pageBorder"] as? Bool ?? false
        font = a["edgeFont"] as? String ?? ""; fontSize = CGFloat((a["edgeSize"] as? NSNumber)?.doubleValue ?? 0)
    }
    var any: Bool { !header.isEmpty || !footer.isEmpty || numbers || !watermark.isEmpty || border }
    private func counted(_ n: Int) -> String {
        switch fmt {
        case "alpha":
            var v = max(1, n), t = ""
            while v > 0 { v -= 1; t = String(UnicodeScalar(UInt8(97 + v % 26))) + t; v /= 26 }
            return t
        case "roman", "ROMAN":
            var v = max(1, min(3999, n)), t = ""
            for (k, r) in [(1000, "m"), (900, "cm"), (500, "d"), (400, "cd"), (100, "c"), (90, "xc"), (50, "l"), (40, "xl"), (10, "x"), (9, "ix"), (5, "v"), (4, "iv"), (1, "i")] { while v >= k { t += r; v -= k } }
            return fmt == "ROMAN" ? t.uppercased() : t
        default: return String(n)
        }
    }
    /// The number page `i` (from 0) of `count` carries; empty when it carries none.
    func label(_ i: Int, _ count: Int) -> String {
        guard numbers, !(skipFirst && i == 0) else { return "" }
        return tpl.replacingOccurrences(of: "{n}", with: counted(start + i)).replacingOccurrences(of: "{N}", with: counted(start + count - 1))
    }
}

// MARK: - Finishing PDFs: info, bookmarks, passwords (all public PDFKit API)

enum PDFFinish {
    static func apply(_ data: Data, _ a: [String: Any]) throws -> Data {
        guard let src = PDFDocument(data: data) else { throw HostError("Couldn't read the PDF.") }
        // a fresh document with the same pages: PDFKit only saves a new outline reliably this way
        let doc = PDFDocument()
        for i in 0..<src.pageCount { if let pg = src.page(at: i)?.copy() as? PDFPage { doc.insert(pg, at: doc.pageCount) } }
        let meta = a["meta"] as? [String: Any] ?? [:]
        var attrs: [AnyHashable: Any] = src.documentAttributes ?? [:]
        if let t = meta["title"] as? String, !t.isEmpty { attrs[PDFDocumentAttribute.titleAttribute] = t }
        if let t = meta["author"] as? String, !t.isEmpty { attrs[PDFDocumentAttribute.authorAttribute] = t }
        if let t = meta["subject"] as? String, !t.isEmpty { attrs[PDFDocumentAttribute.subjectAttribute] = t }
        if let t = meta["keywords"] as? String, !t.isEmpty { attrs[PDFDocumentAttribute.keywordsAttribute] = t.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) } }
        attrs[PDFDocumentAttribute.creatorAttribute] = "EPIC PDF"
        attrs[PDFDocumentAttribute.producerAttribute] = "EPIC PDF"
        doc.documentAttributes = attrs
        let outline = a["outline"] as? [[String: Any]] ?? []
        if !outline.isEmpty {
            let root = PDFOutline()
            doc.outlineRoot = root
            var stack: [(PDFOutline, Int)] = [(root, -1)]
            for o in outline {
                guard let i = o["page"] as? Int, let page = doc.page(at: i) else { continue }
                let level = o["level"] as? Int ?? 0
                while stack.count > 1, let last = stack.last, last.1 >= level { stack.removeLast() }
                let item = PDFOutline()
                item.label = o["title"] as? String ?? "Untitled"
                item.destination = PDFDestination(page: page, at: NSPoint(x: 0, y: page.bounds(for: .mediaBox).height))
                let parent = stack.last!.0
                parent.insertChild(item, at: parent.numberOfChildren)
                stack.append((item, level))
            }
        }
        var opts: [PDFDocumentWriteOption: Any] = [:]
        let user = a["userPassword"] as? String ?? "", owner = a["ownerPassword"] as? String ?? ""
        if !user.isEmpty || !owner.isEmpty {
            // a separate owner password is what makes the permissions stick
            opts[.ownerPasswordOption] = owner.isEmpty || owner == user ? UUID().uuidString : owner
            if !user.isEmpty { opts[.userPasswordOption] = user }
            let p = a["permissions"] as? [String: Any] ?? [:]
            var bits = PDFAccessPermissions.allowsContentAccessibility.rawValue
            if p["print"] as? Bool ?? true { bits |= PDFAccessPermissions.allowsLowQualityPrinting.rawValue | PDFAccessPermissions.allowsHighQualityPrinting.rawValue }
            if p["copy"] as? Bool ?? true { bits |= PDFAccessPermissions.allowsContentCopying.rawValue }
            if p["change"] as? Bool ?? false { bits |= PDFAccessPermissions.allowsDocumentChanges.rawValue | PDFAccessPermissions.allowsDocumentAssembly.rawValue }
            if p["comment"] as? Bool ?? true { bits |= PDFAccessPermissions.allowsCommenting.rawValue }
            if p["forms"] as? Bool ?? true { bits |= PDFAccessPermissions.allowsFormFieldEntry.rawValue }
            opts[.accessPermissionsOption] = NSNumber(value: bits)
        }
        guard let out = doc.dataRepresentation(options: opts) else { throw HostError("Couldn't finish the PDF.") }
        return out
    }
}

// MARK: - Text recognition (Vision framework, on this Mac)

enum OCR {
    static func read(_ data: Data) async throws -> [[String: Any]] {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { throw HostError("Couldn't read the page picture.") }
        return try await withCheckedThrowingContinuation { cont in
            DispatchQueue.global(qos: .userInitiated).async {
                let req = VNRecognizeTextRequest()
                req.recognitionLevel = .accurate
                req.usesLanguageCorrection = true
                do {
                    try VNImageRequestHandler(cgImage: img, options: [:]).perform([req])
                    var out: [[String: Any]] = []
                    for o in req.results ?? [] {
                        guard let c = o.topCandidates(1).first else { continue }
                        let b = o.boundingBox // normalised, origin bottom-left
                        out.append(["text": c.string, "x": b.minX, "y": 1 - b.maxY, "w": b.width, "h": b.height, "conf": c.confidence])
                    }
                    cont.resume(returning: out)
                } catch { cont.resume(throwing: error) }
            }
        }
    }
}

// MARK: - Script mode

/// What a running script may ask the desktop for: write into one output folder, read a file, print a line.
@MainActor
final class ScriptBridge: NSObject, WKScriptMessageHandlerWithReply {
    var outDir: URL
    var echo = true
    init(outDir: URL) { self.outDir = outDir }

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let a = message.body as? [String: Any], let cmd = a["cmd"] as? String else { replyHandler(["error": "Bad message"], nil); return }
        do {
            switch cmd {
            case "write":
                guard let name = a["name"] as? String, let b64 = a["b64"] as? String, let data = Data(base64Encoded: b64) else { throw HostError("Nothing to write.") }
                let root = outDir.standardizedFileURL
                let dest = root.appendingPathComponent(name).standardizedFileURL
                guard !name.isEmpty, !name.hasPrefix("/"), dest.path.hasPrefix(root.path + "/") else { throw HostError("Scripts can only write inside the output folder: \(name)") }
                try FileManager.default.createDirectory(at: dest.deletingLastPathComponent(), withIntermediateDirectories: true)
                try data.write(to: dest, options: .atomic)
                replyHandler(["data": dest.path], nil)
            case "read":
                guard let path = a["path"] as? String else { throw HostError("No file named.") }
                let url = URL(fileURLWithPath: (path as NSString).expandingTildeInPath)
                guard let data = try? Data(contentsOf: url) else { throw HostError("Could not read \(path)") }
                replyHandler(["data": data.base64EncodedString()], nil)
            case "log":
                if echo { print(a["text"] as? String ?? "") }
                replyHandler(["data": NSNull()], nil)
            default:
                throw HostError("Unknown script command \(cmd)")
            }
        } catch { replyHandler(["error": error.localizedDescription], nil) }
    }
}

/// A script is the body of an async function. It is run by the app, not by the page, between begin() and end().
func epicScriptBody(_ src: String, report: Bool = false) -> String {
    let done = report ? "CC.Script.report(CC.Script.end(true, __v), name)" : "CC.Script.end(true, __v)"
    let fail = report ? "CC.Script.report(CC.Script.end(false, e), name)" : "CC.Script.end(false, e)"
    return "const epic = CC.Script.begin(args); try { const __v = await (async () => { " + src + "\n})(); return \(done); } catch (e) { return \(fail); }"
}

func epicWebRoot() -> URL {
    let webRoot = Bundle.main.resourceURL!.appendingPathComponent("web")
    return FileManager.default.fileExists(atPath: webRoot.path) ? webRoot
        : URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent().appendingPathComponent("../../../web") // dev runs
}

/// The colours the window opens in, remembered from the last run so the very first frame matches the editor.
enum Look {
    static func saved() -> (color: NSColor, dark: Bool) {
        let d = UserDefaults.standard
        let dark = d.object(forKey: "lookDark") as? Bool ?? true
        let color = parse(d.string(forKey: "lookBG")) ?? NSColor(srgbRed: 18 / 255, green: 12 / 255, blue: 20 / 255, alpha: 1)
        return (color, dark)
    }
    static func save(_ bg: String, dark: Bool) {
        UserDefaults.standard.set(bg, forKey: "lookBG")
        UserDefaults.standard.set(dark, forKey: "lookDark")
    }
    /// "rgb(18, 12, 20)", the way the page reports a colour
    static func parse(_ text: String?) -> NSColor? {
        guard let text = text else { return nil }
        let n = text.split(whereSeparator: { !"0123456789.".contains($0) }).compactMap { Double($0) }
        guard n.count >= 3 else { return nil }
        return NSColor(srgbRed: min(1, n[0] / 255), green: min(1, n[1] / 255), blue: min(1, n[2] / 255), alpha: 1)
    }
}

/// Runs one script in an editor nobody sees. Nothing of the owner's saved state is read or changed.
@MainActor
final class ScriptRunner: NSObject, WKNavigationDelegate {
    private var window: NSWindow!
    private var web: WKWebView!
    private var loaded: CheckedContinuation<Void, Error>?
    private let host = AppDelegate()   // answers the editor's desktop calls (vector PDF and so on)

    func run(script: URL, out: URL, args: [String: String]) async -> Int32 {
        guard let src = try? String(contentsOf: script, encoding: .utf8) else { print("SCRIPT FAILED: could not read \(script.path)"); return 1 }
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.setURLSchemeHandler(SchemeHandler(root: epicWebRoot()), forURLScheme: "epic")
        cfg.userContentController.addScriptMessageHandler(host, contentWorld: .page, name: "epic")
        cfg.userContentController.addScriptMessageHandler(ScriptBridge(outDir: out), contentWorld: .page, name: "epicScript")
        // a script run is a test: it skips the first-start agreement screen
        cfg.userContentController.addUserScript(WKUserScript(source: "window.EPIC_TEST = true; window.EPIC_WINDOWS = true;", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // onscreen=1 puts the test window on the screen for as long as the script runs, so real drawing speed can be
        // measured (a window nobody can see is not drawn at full speed). It never takes the keyboard.
        let shown = args["onscreen"] == "1" ? NSScreen.main?.visibleFrame : nil
        let frame = NSRect(x: 0, y: 0, width: shown?.width ?? 1440, height: shown?.height ?? 900)
        window = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.setFrameOrigin(shown?.origin ?? NSPoint(x: -30000, y: -30000))
        web = WKWebView(frame: frame, configuration: cfg)
        web.navigationDelegate = self
        window.contentView = web
        if shown != nil { window.orderFrontRegardless() } else { window.orderBack(nil) }
        host.quietLog = args["log"] != "1"
        host.scriptOut = out
        host.attach(window: window, web: web)   // the editor may set a title or ask for the window; give it the unseen one
        do {
            try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
                loaded = c
                web.load(URLRequest(url: URL(string: "epic://app/index.html")!))
            }
            // open=<file>: hand a file over the moment the page has loaded, exactly as the Finder does when the app was
            // closed (the editor is still starting then), so that way in can be tested with no window
            if let p = args["open"], let data = try? Data(contentsOf: URL(fileURLWithPath: p)) {
                web.callAsyncJavaScript("await EpicOpenFile(name, b64, path)", arguments: ["name": (p as NSString).lastPathComponent, "b64": data.base64EncodedString(), "path": p], in: nil, in: .page) { _ in }
            }
            _ = try? await web.callAsyncJavaScript("await document.fonts.ready; return 1;", contentWorld: .page)
            let r = try await web.callAsyncJavaScript(epicScriptBody(src), arguments: ["args": args], contentWorld: .page)
            guard let d = r as? [String: Any] else { print("SCRIPT FAILED: no answer from the editor"); return 1 }
            let written = d["written"] as? [String] ?? []
            if d["ok"] as? Bool == true {
                written.forEach { print("wrote", $0) }
                if let res = d["result"] as? String { print("result:", res) }
                print("SCRIPT OK: \(written.count) file(s)")
                return 0
            }
            print("SCRIPT FAILED:", d["error"] as? String ?? "unknown error")
            if let st = d["stack"] as? String, !st.isEmpty { print(st) }
            return 1
        } catch {
            print("SCRIPT FAILED:", error.localizedDescription)
            return 1
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loaded?.resume(); loaded = nil }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { loaded?.resume(throwing: error); loaded = nil }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { loaded?.resume(throwing: error); loaded = nil }
}

// MARK: - Web search window

/// A web view that only shows: clicks and scrolls pass straight through it. Used for the small look-ahead picture.
final class LookOnlyWeb: WKWebView {
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
}

/// A small browser of its own, for looking something up without leaving the app. Nothing it loads can reach the
/// editor: it is a separate web view, it keeps no cookies or history once it closes, and the only way anything gets
/// from it into a document is the "Add link" button the owner presses. A link that leaves the page is not followed at
/// once: a small card first shows where it really goes, with a look-ahead of the page.
@MainActor
final class SearchWindow: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, NSWindowDelegate {
    weak var owner: AppDelegate?
    private var window: NSWindow?
    private var web: WKWebView!
    private var field: NSTextField!
    private var status: NSTextField!
    private var back: NSButton!
    private var forward: NSButton!
    private var engine = ""   // chosen by the person in the Search window; nothing is built in
    private var popover: NSPopover?
    private var cardLink: (url: URL, text: String)?
    private let store = WKWebsiteDataStore.nonPersistent()

    static let pageScript = """
    (() => {
      if (window.__epicLinks) return; window.__epicLinks = true;
      const unwrap = (href) => {
        try {
          const u = new URL(href, location.href);
          if (u.host !== location.host) return u.href;
          for (const [, v] of u.searchParams) {
            if (/^https?:\\/\\//i.test(v)) return v;
            if (/^a1[A-Za-z0-9_-]{8,}$/.test(v)) { try { const d = atob(v.slice(2).replace(/-/g, '+').replace(/_/g, '/')); if (/^https?:\\/\\//i.test(d)) return d; } catch (e) {} }
          }
          return u.href;
        } catch (e) { return href; }
      };
      const linkOf = (e) => { const a = e.target && e.target.closest ? e.target.closest('a[href]') : null; return a && /^https?:/i.test(a.href) ? a : null; };
      const say = (m) => { try { window.webkit.messageHandlers.epicLink.postMessage(m); } catch (e) {} };
      let last = '';
      document.addEventListener('mouseover', (e) => { const a = linkOf(e); const d = a ? unwrap(a.href) : ''; if (d !== last) { last = d; say({ type: 'hover', href: d }); } }, true);
      document.addEventListener('click', (e) => {
        if (e.button !== 0) return;
        const a = linkOf(e); if (!a) return;
        const dest = unwrap(a.href);
        let other = true; try { other = new URL(dest).host !== location.host; } catch (x) {}
        if (!other) return;
        e.preventDefault(); e.stopPropagation();
        const r = a.getBoundingClientRect();
        say({ type: 'click', href: dest, text: (a.innerText || a.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 200), x: r.left, y: r.top, w: r.width, h: r.height });
      }, true);
    })();
    """

    /// The address a search goes to. `engine` holds %s where the words go; anything that is not a plain https address is refused.
    static func searchURL(engine: String, query: String) -> URL? {
        guard engine.lowercased().hasPrefix("https://"), engine.contains("%s") else { return nil }
        var ok = CharacterSet.urlQueryAllowed
        ok.remove(charactersIn: "&+=?#%")
        let q = query.addingPercentEncoding(withAllowedCharacters: ok) ?? ""
        return URL(string: engine.replacingOccurrences(of: "%s", with: q))
    }

    private func build() {
        let frame = NSRect(x: 0, y: 0, width: 1040, height: 760)
        let w = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        w.title = "Web search"
        w.minSize = NSSize(width: 560, height: 420)
        w.isReleasedWhenClosed = false
        w.delegate = self
        w.tabbingMode = .disallowed
        let content = NSView(frame: frame)
        let barH: CGFloat = 40, statusH: CGFloat = 22
        let button = { (title: String, tip: String, action: Selector) -> NSButton in
            let b = NSButton(title: title, target: self, action: action)
            b.bezelStyle = .rounded; b.toolTip = tip
            return b
        }
        back = button("◀", "Back", #selector(goBack)); forward = button("▶", "Forward", #selector(goForward))
        let again = button("↻", "Load the page again", #selector(reload))
        let go = button("Search", "Search for these words, or go to a web address", #selector(submit))
        go.keyEquivalent = "\r"
        field = NSTextField(string: "")
        field.placeholderString = "Search words, or a web address"
        field.target = self; field.action = #selector(submit)
        var x: CGFloat = 8
        for (b, bw) in [(back!, CGFloat(38)), (forward!, 38), (again, 38)] { b.frame = NSRect(x: x, y: frame.height - barH + 6, width: bw, height: 28); b.autoresizingMask = [.minYMargin]; content.addSubview(b); x += bw + 4 }
        go.frame = NSRect(x: frame.width - 92, y: frame.height - barH + 6, width: 84, height: 28); go.autoresizingMask = [.minXMargin, .minYMargin]
        field.frame = NSRect(x: x + 4, y: frame.height - barH + 8, width: frame.width - x - 104, height: 24); field.autoresizingMask = [.width, .minYMargin]
        content.addSubview(field); content.addSubview(go)
        status = NSTextField(labelWithString: "Click a result to see where it goes before you open it.")
        status.font = .systemFont(ofSize: 11); status.textColor = .secondaryLabelColor; status.lineBreakMode = .byTruncatingMiddle
        status.frame = NSRect(x: 10, y: 3, width: frame.width - 20, height: 16); status.autoresizingMask = [.width, .maxYMargin]
        content.addSubview(status)
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = store
        cfg.mediaTypesRequiringUserActionForPlayback = .all
        cfg.userContentController.addUserScript(WKUserScript(source: SearchWindow.pageScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        cfg.userContentController.add(self, name: "epicLink")
        web = WKWebView(frame: NSRect(x: 0, y: statusH, width: frame.width, height: frame.height - barH - statusH), configuration: cfg)
        web.autoresizingMask = [.width, .height]
        web.navigationDelegate = self; web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        content.addSubview(web)
        w.contentView = content
        w.center()
        window = w
    }

    func open(query: String, engine: String) {
        if window == nil { build() }
        if SearchWindow.searchURL(engine: engine, query: "x") != nil { self.engine = engine }
        window?.makeKeyAndOrderFront(nil)
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        field.stringValue = q
        if !q.isEmpty { load(q) } else { window?.makeFirstResponder(field) }
    }

    /// For test runs only (never reachable from the app's own buttons): open a search behind the other windows, press
    /// the first result that leaves the site, and report what the card showed. Pictures of both go to `outDir`.
    func probe(query: String, engine: String, outDir: URL) async -> [String: Any] {
        if window == nil { build() }
        if SearchWindow.searchURL(engine: engine, query: "x") != nil { self.engine = engine }
        window?.orderBack(nil)
        field.stringValue = query; load(query)
        var out: [String: Any] = [:]
        for _ in 0..<40 { try? await Task.sleep(nanoseconds: 300_000_000); if !web.isLoading, web.url != nil { break } }
        try? await Task.sleep(nanoseconds: 1_500_000_000)
        out["url"] = web.url?.absoluteString ?? ""; out["title"] = web.title ?? ""
        let js = "(() => { const as = [...document.querySelectorAll('a[href]')].filter((a) => /^https?:/i.test(a.href) && a.offsetParent && (a.innerText || '').trim().length > 8); const leaves = (q) => { try { const u = new URL(q.href); if (u.host !== location.host) return true; for (const [, v] of u.searchParams) if (/^https?:\\/\\//i.test(v)) return true; } catch (e) {} return false; }; const a = as.find(leaves); if (!a) return { links: as.length, clicked: false }; a.scrollIntoView({ block: 'center' }); a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })); return { links: as.length, clicked: true, href: a.href.slice(0, 200), text: (a.innerText || '').trim().slice(0, 80), stayed: location.href.slice(0, 80) }; })()"
        out["page"] = (try? await web.evaluateJavaScript(js)) ?? "no answer from the page"
        try? await Task.sleep(nanoseconds: 4_000_000_000)
        out["status"] = status.stringValue
        out["stillOn"] = web.url?.host ?? ""
        out["cardShown"] = popover?.isShown ?? false
        out["cardHost"] = cardLink?.url.host ?? ""; out["cardURL"] = cardLink?.url.absoluteString ?? ""; out["cardText"] = cardLink?.text ?? ""
        let shot = { (v: WKWebView, name: String) async in
            let img: NSImage? = await withCheckedContinuation { c in v.takeSnapshot(with: nil) { image, _ in c.resume(returning: image) } }
            if let t = img?.tiffRepresentation, let rep = NSBitmapImageRep(data: t), let png = rep.representation(using: .png, properties: [:]) { try? png.write(to: outDir.appendingPathComponent(name)) }
        }
        var look: WKWebView?
        if let v = popover?.contentViewController?.view {
            var texts: [String] = []
            func walk(_ v: NSView) {
                if let w = v as? WKWebView { look = w; texts.append("(look-ahead: " + (w.url?.host ?? "nothing") + (w.isLoading ? ", still loading" : ", loaded") + ")"); return }
                if let b = v as? NSButton { texts.append("[" + b.title + "]") } else if let t = v as? NSTextField { texts.append(t.stringValue) }
                v.subviews.forEach(walk)
            }
            walk(v); out["card"] = texts
        }
        await shot(web, "search-page.png")
        if let look { await shot(look, "search-lookahead.png") }
        popover?.close(); window?.close()
        return out
    }

    /// Words go to the chosen search address; something that reads as a web address is opened as one.
    private func load(_ text: String) {
        popover?.close()
        var url: URL?
        let looksLikeAddress = !text.contains(" ") && text.contains(".") && !text.hasSuffix(".")
        if text.lowercased().hasPrefix("https://") || text.lowercased().hasPrefix("http://") { url = URL(string: text) }
        else if looksLikeAddress { url = URL(string: "https://" + text) }
        if url == nil { url = SearchWindow.searchURL(engine: engine, query: text) }
        guard let u = url else { status.stringValue = "That search address does not work. Pick another one in the app."; return }
        web.load(URLRequest(url: u))
    }

    @objc private func submit() { let t = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines); if !t.isEmpty { load(t) } }
    @objc private func goBack() { popover?.close(); web.goBack() }
    @objc private func goForward() { popover?.close(); web.goForward() }
    @objc private func reload() { popover?.close(); web.reload() }

    private func refreshBar() {
        back.isEnabled = web.canGoBack; forward.isEnabled = web.canGoForward
        if let u = web.url, window?.firstResponder !== field.currentEditor() { field.stringValue = u.absoluteString }
        window?.title = (web.title?.isEmpty == false ? web.title! + " — " : "") + "Web search"
    }

    // The page says: the pointer is over a link, or a link that leaves this site was pressed.
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let m = message.body as? [String: Any], let type = m["type"] as? String else { return }
        let href = m["href"] as? String ?? ""
        if type == "hover" { status.stringValue = href.isEmpty ? "Click a result to see where it goes before you open it." : "Goes to: " + href; return }
        guard type == "click", let url = URL(string: href), let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http" else { return }
        let num = { (k: String) -> CGFloat in CGFloat((m[k] as? NSNumber)?.doubleValue ?? 0) }
        var r = NSRect(x: num("x"), y: num("y"), width: max(4, num("w")), height: max(4, num("h")))
        if !web.isFlipped { r.origin.y = web.bounds.height - r.origin.y - r.height }
        showCard(url: url, text: m["text"] as? String ?? "", at: r.intersection(web.bounds).isEmpty ? NSRect(x: web.bounds.midX, y: web.bounds.midY, width: 4, height: 4) : r.intersection(web.bounds))
    }

    private func showCard(url: URL, text: String, at rect: NSRect) {
        popover?.close()
        cardLink = (url, text)
        let w: CGFloat = 460, pad: CGFloat = 12
        let host = url.host ?? url.absoluteString
        let label = { (s: String, size: CGFloat, bold: Bool, color: NSColor, lines: Int) -> NSTextField in
            let l = NSTextField(wrappingLabelWithString: s)
            l.font = bold ? .boldSystemFont(ofSize: size) : .systemFont(ofSize: size)
            l.textColor = color; l.maximumNumberOfLines = lines; l.lineBreakMode = lines == 1 ? .byTruncatingMiddle : .byTruncatingTail
            l.isSelectable = true
            l.preferredMaxLayoutWidth = w - pad * 2
            return l
        }
        let stack = NSStackView()
        stack.orientation = .vertical; stack.alignment = .leading; stack.spacing = 6
        stack.edgeInsets = NSEdgeInsets(top: pad, left: pad, bottom: pad, right: pad)
        stack.addArrangedSubview(label(text.isEmpty ? host : text, 13, true, .labelColor, 2))
        stack.addArrangedSubview(label("Goes to: " + host, 12, false, .labelColor, 1))
        stack.addArrangedSubview(label(url.absoluteString, 11, false, .secondaryLabelColor, 2))
        // warnings a careful reader would want before opening
        var warn: [String] = []
        if url.scheme?.lowercased() == "http" { warn.append("This address is not protected (http, not https).") }
        if let said = text.lowercased().range(of: #"\b([a-z0-9-]+\.)+[a-z]{2,}\b"#, options: .regularExpression).map({ String(text.lowercased()[$0]) }) {
            let h = host.lowercased()
            let same = h == said || h.hasSuffix("." + said) || said.hasSuffix("." + h) || h == "www." + said
            if !same { warn.append("The link's words say “\(said)”, but it goes to “\(host)”.") }
        }
        for t in warn { stack.addArrangedSubview(label("⚠︎ " + t, 11, true, .systemOrange, 2)) }
        // the look-ahead: the page itself, small, with its scripts switched off and no way to click into it
        let pcfg = WKWebViewConfiguration()
        pcfg.websiteDataStore = store
        pcfg.defaultWebpagePreferences.allowsContentJavaScript = false
        pcfg.mediaTypesRequiringUserActionForPlayback = .all
        let look = LookOnlyWeb(frame: NSRect(x: 0, y: 0, width: w - pad * 2, height: 250), configuration: pcfg)
        look.pageZoom = 0.5
        look.wantsLayer = true; look.layer?.cornerRadius = 8; look.layer?.borderWidth = 1; look.layer?.borderColor = NSColor.separatorColor.cgColor; look.layer?.masksToBounds = true
        look.translatesAutoresizingMaskIntoConstraints = false
        look.widthAnchor.constraint(equalToConstant: w - pad * 2).isActive = true
        look.heightAnchor.constraint(equalToConstant: 250).isActive = true
        look.load(URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 20))
        stack.addArrangedSubview(look)
        stack.addArrangedSubview(label("A look ahead at the page (simplified: its scripts are off until you open it).", 10, false, .tertiaryLabelColor, 1))
        let row = NSStackView(); row.orientation = .horizontal; row.spacing = 6
        let mk = { (t: String, sel: Selector, main: Bool) -> NSButton in let b = NSButton(title: t, target: self, action: sel); b.bezelStyle = .rounded; b.controlSize = .small; b.font = .systemFont(ofSize: 11); if main { b.keyEquivalent = "\r" }; return b }
        row.addArrangedSubview(mk("Open here", #selector(cardOpen), true))
        row.addArrangedSubview(mk("Add link to my document", #selector(cardAdd), false))
        row.addArrangedSubview(mk("Copy address", #selector(cardCopy), false))
        row.addArrangedSubview(mk("Open in my browser", #selector(cardBrowser), false))
        stack.addArrangedSubview(row)
        let vc = NSViewController()
        stack.translatesAutoresizingMaskIntoConstraints = false
        let holder = NSView()
        holder.addSubview(stack)
        NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: holder.leadingAnchor), stack.trailingAnchor.constraint(equalTo: holder.trailingAnchor),
                                     stack.topAnchor.constraint(equalTo: holder.topAnchor), stack.bottomAnchor.constraint(equalTo: holder.bottomAnchor),
                                     holder.widthAnchor.constraint(equalToConstant: w)])
        vc.view = holder
        let p = NSPopover()
        p.contentViewController = vc
        p.behavior = .transient
        p.show(relativeTo: rect, of: web, preferredEdge: .maxY)
        popover = p
    }

    @objc private func cardOpen() { guard let l = cardLink else { return }; popover?.close(); web.load(URLRequest(url: l.url)) }
    @objc private func cardCopy() { guard let l = cardLink else { return }; NSPasteboard.general.clearContents(); NSPasteboard.general.setString(l.url.absoluteString, forType: .string); status.stringValue = "Address copied."; popover?.close() }
    @objc private func cardBrowser() { guard let l = cardLink else { return }; popover?.close(); NSWorkspace.shared.open(l.url) }
    @objc private func cardAdd() {
        guard let l = cardLink, let app = owner?.web else { return }
        popover?.close()
        app.callAsyncJavaScript("return CC.WebSearch ? CC.WebSearch.addLink(u, t) : 'none';", arguments: ["u": l.url.absoluteString, "t": l.text], in: nil, in: .page) { [weak self] res in
            Task { @MainActor in
                if case .success(let v) = res, let where_ = v as? String, where_ != "none" { self?.status.stringValue = "Link added to your \(where_)." } else { self?.status.stringValue = "Could not add the link. Copy the address instead." }
            }
        }
    }

    // Only web pages load here. Other kinds of address (mail, files, other apps) and downloads are refused.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let s = action.request.url?.scheme?.lowercased() ?? ""
        if s == "https" || s == "http" || s == "about" {
            if action.targetFrame == nil, let u = action.request.url, s != "about" { decisionHandler(.cancel); webView.load(URLRequest(url: u)); return }   // "new window" links open in this one
            decisionHandler(.allow)
        } else { decisionHandler(.cancel) }
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if response.canShowMIMEType { decisionHandler(.allow) } else {
            decisionHandler(.cancel)
            if webView === web { status.stringValue = "That link is a file to download. Use “Open in my browser” if you want it." }
        }
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = action.request.url, let s = u.scheme?.lowercased(), s == "https" || s == "http" { webView.load(URLRequest(url: u)) }
        return nil
    }
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { refreshBar() }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { refreshBar() }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { refreshBar() }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { status.stringValue = "Could not open that page: " + error.localizedDescription }
        refreshBar()
    }
    /// Closing forgets everything, as promised above: the sites' cookies and storage, and the Back list (the next search
    /// builds a fresh window and page).
    func windowWillClose(_ notification: Notification) {
        popover?.close(); web?.stopLoading()
        web?.navigationDelegate = nil; web?.uiDelegate = nil
        web?.configuration.userContentController.removeScriptMessageHandler(forName: "epicLink")
        store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) {}
        DispatchQueue.main.async { [weak self] in self?.window = nil }
    }
}

// MARK: - The app

/// A window that may sit wholly off the screen. Only the windows self-test uses it, so that its windows are never
/// seen (an ordinary titled window is pushed back by the system until a strip of it shows).
final class UnseenWindow: NSWindow {
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

/// How long Quit waits for a window that has not answered "may I quit?" (askToQuit). Pure, checked by --selftest.
enum QuitWait {
    enum Step: Equatable { case wait, moveOn, ask }
    static let quiet: TimeInterval = 8
    /// Never given up on while the page is at work: a desktop call running (a save being written) or one heard
    /// within `quiet` seconds (the page says it is alive every 2 s while it saves). Silent longer: stuck. A stuck
    /// window with nothing unsaved is let go; one with unsaved work is never let go without asking.
    static func step(callsRunning: Int, silentFor: TimeInterval, edited: Bool) -> Step {
        if callsRunning > 0 || silentFor < quiet { return .wait }
        return edited ? .ask : .moveOn
    }
}

/// The desktop apps' rule: a page may have a file written (or removed) only where the person chose it, in a Save or
/// Open panel or by opening the file from the Finder, or inside the app's own folders. Pure; checked by --selftest.
enum WriteGate {
    /// The real path the system would write to, so nothing slips around a folder: the deepest part that exists is
    /// resolved by the system itself (realpath: every link followed, "." and ".." as the system takes them, after the
    /// links), and the part that does not exist yet is added as it is. A "." or ".." in that part, or a path that
    /// cannot be resolved, gives "", which is never chosen and never inside. (Foundation's resolvingSymlinksInPath
    /// does not follow a link in front of a file that does not exist yet, and took ".." out before the links.)
    static func clean(_ path: String) -> String {
        guard path.hasPrefix("/") else { return "" }
        var head = path, tail: [String] = []
        while true {
            if let r = realpath(head, nil) {
                defer { free(r) }
                let base = String(cString: r)
                if tail.contains(where: { $0 == "." || $0 == ".." }) { return "" }
                let rest = tail.reversed().filter { !$0.isEmpty }
                return rest.isEmpty ? base : (base == "/" ? "" : base) + "/" + rest.joined(separator: "/")
            }
            if head == "/" || head.isEmpty { return "" }
            tail.append((head as NSString).lastPathComponent)
            head = (head as NSString).deletingLastPathComponent
        }
    }
    static func within(_ path: String, _ folder: String) -> Bool {
        let p = clean(path), f = clean(folder)
        return !p.isEmpty && !f.isEmpty && f != "/" && (p == f || p.hasPrefix(f + "/"))
    }
    /// A file: one the person chose (as it was chosen), or one inside an own folder.
    static func mayWrite(_ path: String, picked: Set<String>, own: [String]) -> Bool {
        let p = clean(path)
        guard !p.isEmpty else { return false }
        return picked.contains(p) || own.contains { within(p, $0) && p != clean($0) }
    }
    /// A folder to put a new file in, with no panel: only an own folder or one inside it.
    static func mayFill(_ folder: String, own: [String]) -> Bool { folder.hasPrefix("/") && own.contains { within(folder, $0) } }
}

/// One editor window (2.10): the window, the page in it, and the name its open projects and safety copies are kept
/// under in the app's storage ("" for the first window).
@MainActor
final class Pane {
    let id: String
    let window: NSWindow
    let web: WKWebView
    var ready = false, revealed = false, revealHeld = false, closing = false
    var pendingOpen: [URL] = []
    var opening = 0                            // files handed to the page and not yet opened (a PDF waits for its question)
    var calls = 0                              // desktop calls from this page still running (a save being written …)
    var lastHeard = Date.distantPast           // the last call from this page: a page that calls is not stuck
    var share: ShareServer?                    // set while a document of this window is shared (Share.swift)
    init(id: String, window: NSWindow, web: WKWebView) { self.id = id; self.window = window; self.web = web }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    // 2.10: the app can have several editor windows. Each is a Pane: its window, its page, and the name its open
    // projects and safety copies are kept under in the app's storage ("" for the first window, "w3" and so on for
    // the others). `window` and `web` are the first one's, as before.
    var panes: [Pane] = []
    /// Files the person chose (Save and Open panels, the Finder), kept between launches so a design opened last week
    /// can still be saved back to its own file. Only these, and the app's own folders, are written to (WriteGate).
    private var picked = Set(UserDefaults.standard.stringArray(forKey: AppDelegate.pickedKey) ?? [])
    private static let pickedKey = "chosenFiles.v1"
    private func chose(_ urls: [URL]) {
        if isTest {   // a test run remembers them for itself only: the owner's own list is never written to
            picked.formUnion(urls.filter(\.isFileURL).map { WriteGate.clean($0.path) }.filter { !$0.isEmpty }); return
        }
        var list = UserDefaults.standard.stringArray(forKey: Self.pickedKey) ?? []
        for u in urls where u.isFileURL {
            let p = WriteGate.clean(u.path)
            if p.isEmpty { continue }
            list.removeAll { $0 == p }; list.append(p)
        }
        list = Array(list.suffix(2000))
        picked = Set(list)
        UserDefaults.standard.set(list, forKey: Self.pickedKey)
    }
    /// A file that may be renamed or put in the Trash: an ordinary file (no folder, no link) that the person chose or
    /// that is in the designs folder, and that no window has open.
    private func looseFile(_ given: String?) async throws -> URL {
        guard let path = given, path.hasPrefix("/"), let at = try? FileManager.default.attributesOfItem(atPath: path) else { throw HostError("This file is no longer there.") }
        guard at[.type] as? FileAttributeType == .typeRegular, WriteGate.mayWrite(path, picked: picked, own: [Self.epicFolder.path]) else { throw HostError("EPIC PDF may not change this file. Open it once with File ▸ Open, then try again.") }
        for p in panes where p.ready && !p.closing {
            let used = try? await p.web.callAsyncJavaScript("return await window.EpicFileInUse(path)", arguments: ["path": path], in: nil, contentWorld: .page)
            // a window that gives no answer counts as using it
            if (used as? Bool) ?? true { throw HostError("This file is open. Close it first.") }
        }
        return URL(fileURLWithPath: path)
    }
    /// The name typed for a file, checked, with the ending it had.
    static func newName(_ typed: String, ending: String) throws -> String {
        var n = typed.trimmingCharacters(in: .whitespacesAndNewlines)
        if !ending.isEmpty, n.lowercased().hasSuffix("." + ending.lowercased()) { n = String(n.dropLast(ending.count + 1)).trimmingCharacters(in: .whitespaces) }
        let odd = n.unicodeScalars.contains { CharacterSet.controlCharacters.contains($0) || $0 == "/" || $0 == ":" }
        let full = ending.isEmpty ? n : n + "." + ending
        guard !n.isEmpty, !n.hasPrefix("."), !odd, full.utf8.count <= 240 else { throw HostError("That name cannot be used for a file.") }
        return full
    }
    /// EPIC PDF's own folders: its designs folder in Documents, and its support folder.
    static var ownFolders: [String] {
        [epicFolder.path, FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("EPIC PDF").path]
    }
    var window: NSWindow! { panes.first?.window }
    var web: WKWebView! { panes.first?.web }
    var ready: Bool { panes.first?.ready ?? false }
    /// The window the person is working in.
    /// The window the person is in. While the app is in the background no window is key or main: then it is the one
    /// they used last, not simply the first (2.10.1).
    var front: Pane? {
        if let p = panes.first(where: { $0.window.isKeyWindow }) ?? panes.first(where: { $0.window.isMainWindow }) { return p }
        if let l = lastActive, !l.closing, panes.contains(where: { $0 === l }) { return l }
        for w in NSApp.orderedWindows { if let p = panes.first(where: { $0.window === w && !$0.closing }) { return p } }
        return panes.first
    }
    private weak var lastActive: Pane?
    func windowDidBecomeMain(_ n: Notification) { if let w = n.object as? NSWindow, let p = panes.first(where: { $0.window === w }) { lastActive = p } }
    func windowDidBecomeKey(_ n: Notification) { if let w = n.object as? NSWindow, let p = panes.first(where: { $0.window === w }) { lastActive = p } }
    func pane(of w: WKWebView?) -> Pane? { guard let w else { return nil }; return panes.first { $0.web === w } }
    /// A test run brings its own unseen window and page.
    func attach(window: NSWindow, web: WKWebView) { let p = Pane(id: "", window: window, web: web); p.ready = true; p.revealed = true; panes = [p] }
    private var earlyOpen: [URL] = []          // files handed over before the first window exists
    private var lostIds = Set<String>()        // windows that closed without handing their projects on: their unsaved work is on Home the next time
    private var lostMain = false
    private let runId = UUID().uuidString
    private var testSeq = 0
    private var isTest: Bool { scriptOut != nil || fullScreenTest != nil || windowsTest != nil }
    private var filesInWindowsForTest = false, askedAtQuit = 0
    /// Where the open windows are remembered: the app's own settings; nowhere in a test run; and for the restart
    /// check a list of its own, so the owner's is never read or changed.
    static let restartSuite = "EpicPDF-restart-check"
    static let restartStore = UUID(uuidString: "5E1F7E57-0000-4000-8000-00000000E21C")!
    private var restartPhase: String? {
        guard windowsTest != nil, let i = CommandLine.arguments.firstIndex(of: "--restart"), i + 1 < CommandLine.arguments.count else { return nil }
        return CommandLine.arguments[i + 1]
    }
    private lazy var memory: UserDefaults? = restartPhase != nil ? UserDefaults(suiteName: Self.restartSuite) : (isTest ? nil : UserDefaults.standard)
    static func validWindowId(_ id: String) -> Bool { id.range(of: "^w[0-9a-z]{1,12}$", options: .regularExpression) != nil }
    var quietLog = false   // test runs do not write to the owner's speed log
    var scriptOut: URL?    // set only for a test script run: where its exported files go
    // a fresh one for every call: two exports or previews at once must not share one hidden page and one continuation
    var renderer: Renderer { Renderer() }
    let searchWindow = SearchWindow()
    let scriptBridge = ScriptBridge(outDir: FileManager.default.temporaryDirectory)

    func applicationDidFinishLaunching(_ note: Notification) {
        buildMenu()
        if windowsTest != nil { setvbuf(stdout, nil, _IONBF, 0); print("WINDOWS TEST: starting") }   // its lines are written as they come
        // every start: one window, on Home, with nothing open (the page puts unsaved work of last time on Home's list)
        _ = openPane("", like: nil, front: true)
        panes.first?.pendingOpen += earlyOpen
        earlyOpen = []
        if windowsTest == nil { panes.first?.window.makeKeyAndOrderFront(nil) }
        // the Mac's own light/dark setting: the editor is told when it changes, and follows it only if the person
        // switched "Follow the Mac's light or dark setting" on (2.6). One observer for the life of the app; no polling.
        DistributedNotificationCenter.default().addObserver(forName: Notification.Name("AppleInterfaceThemeChangedNotification"), object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.panes.forEach { $0.web.evaluateJavaScript("EpicCommand('systemLook')", completionHandler: nil) } }
        }
        if windowsTest == nil { NSApp.activate(ignoringOtherApps: true) }
    }

    /// The next free window name.
    private func nextWindowId() -> String {
        var n: Int
        if let d = memory { n = max(2, d.integer(forKey: "EpicWindowSeq") + 1) } else { testSeq += 1; n = testSeq + 1 }
        while panes.contains(where: { $0.id == "w" + String(n, radix: 36) }) || lostIds.contains("w" + String(n, radix: 36)) { n += 1 }
        memory?.set(n, forKey: "EpicWindowSeq")
        return "w" + String(n, radix: 36)
    }
    /// Which windows are open is remembered at once (not at quitting), so the names are known after a crash too. The next start opens one
    /// window on Home; the page puts the unsaved work of every window on Home's list.
    private func saveWindowList() {
        guard let d = memory else { return }
        d.set(panes.map { $0.id }.filter { !$0.isEmpty } + lostIds.sorted(), forKey: "EpicWindows")
        d.set(!panes.contains { $0.id.isEmpty } && !lostMain, forKey: "EpicMainClosed")
    }

    /// Builds one editor window and starts loading the editor in it.
    private func openPane(_ id: String, like: WKWebView?, front: Bool) -> Pane {
        let test = scriptOut != nil
        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(SchemeHandler(root: epicWebRoot()), forURLScheme: "epic")
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "epic")
        if !test { cfg.userContentController.addScriptMessageHandler(scriptBridge, contentWorld: .page, name: "epicScript") }
        cfg.preferences.isElementFullscreenEnabled = true
        // every window shares one storage; the window's name tells the editor which part of it is its own
        var boot = "window.EPIC_WINDOWS = true;"
        if !id.isEmpty { boot += "window.EPIC_WIN = \"\(id)\";" }
        if let like { cfg.websiteDataStore = like.configuration.websiteDataStore }
        else if restartPhase != nil, #available(macOS 14.0, *) { cfg.websiteDataStore = WKWebsiteDataStore(forIdentifier: Self.restartStore) }   // the restart check's own storage
        else if fullScreenTest != nil || windowsTest != nil { cfg.websiteDataStore = .nonPersistent() }   // a self-test never touches saved work
        boot += "window.EPIC_RUN = \"\(runId)\";"   // one name per start of the app: a page that only loads again keeps its tabs
        if isTest { boot += "window.EPIC_TEST = true;" }
        if restartPhase != nil { boot += "window.EPIC_FRESH = true;" }
        cfg.userContentController.addUserScript(WKUserScript(source: boot, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.mediaTypesRequiringUserActionForPlayback = []   // slide videos may start by themselves
        cfg.allowsAirPlayForMediaPlayback = true
        let web = WKWebView(frame: .zero, configuration: cfg)
        web.uiDelegate = self
        web.navigationDelegate = self
        web.allowsLinkPreview = false
        // The page inspector is a developer tool: only a test run, or a start with EPIC_INSPECT=1, switches it on.
        if #available(macOS 13.3, *) { web.isInspectable = fullScreenTest != nil || ProcessInfo.processInfo.environment["EPIC_INSPECT"] == "1" }
        let window: NSWindow
        if test {
            // a test run's extra windows are as unseen as its first one
            window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900), styleMask: [.borderless], backing: .buffered, defer: false)
            window.setFrameOrigin(NSPoint(x: -30000, y: -30000))
            window.isReleasedWhenClosed = false
            window.contentView = web
            window.orderBack(nil)
            let p = Pane(id: id, window: window, web: web)
            p.revealed = true
            panes.append(p)
            web.load(URLRequest(url: URL(string: "epic://app/index.html")!))
            return p
        }
        let style: NSWindow.StyleMask = [.titled, .closable, .miniaturizable, .resizable], size = NSRect(x: 0, y: 0, width: 1440, height: 900)
        window = windowsTest != nil ? UnseenWindow(contentRect: size, styleMask: style, backing: .buffered, defer: false) : NSWindow(contentRect: size, styleMask: style, backing: .buffered, defer: false)
        window.title = "EPIC PDF"
        window.minSize = NSSize(width: 980, height: 620)
        window.collectionBehavior = [.fullScreenPrimary, .managed]
        window.tabbingMode = .disallowed
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.contentView = web
        if windowsTest != nil {
            // the windows self-test: real windows, but nowhere anyone can see them, and no place remembered
            window.setFrameOrigin(NSPoint(x: -30000 - 60 * panes.count, y: -30000))
        } else if id.isEmpty {
            window.setFrameAutosaveName("EpicMain")
            window.center()
        } else {
            // a little down and to the right of the window in front, unless this window has a place of its own from last time
            if let f = self.front?.window.frame, let scr = (self.front?.window.screen ?? NSScreen.main)?.visibleFrame {
                var r = f.offsetBy(dx: 28, dy: -28)
                if r.maxX > scr.maxX || r.minY < scr.minY { r.origin = NSPoint(x: scr.minX + 40, y: scr.maxY - r.height - 40) }
                window.setFrame(r, display: false)
            } else { window.center() }
            window.setFrameAutosaveName("EpicWin-" + id)
        }
        // The window opens in the colours the editor had last time, and the editor is shown only once it has
        // built itself and drawn (it says so with "ready"). So the start never shows a white or half-built frame.
        let look = Look.saved()
        window.backgroundColor = look.color
        window.appearance = NSAppearance(named: look.dark ? .darkAqua : .aqua)
        web.underPageBackgroundColor = look.color
        web.alphaValue = 0
        let p = Pane(id: id, window: window, web: web)
        panes.append(p)
        // never wait for ever: if the editor has not spoken up by then, show whatever there is.
        // EPIC_LAUNCH_HOLD=<seconds> is a test aid: it keeps the editor unseen that long so the opening colours can be checked.
        let hold = Double(ProcessInfo.processInfo.environment["EPIC_LAUNCH_HOLD"] ?? "") ?? 0
        if hold > 0 { p.revealHeld = true }
        DispatchQueue.main.asyncAfter(deadline: .now() + (hold > 0 ? hold : 2.0)) { [weak self, weak p] in
            MainActor.assumeIsolated { guard let p else { return }; p.revealHeld = false; self?.reveal(p) }
        }
        if windowsTest != nil { window.orderBack(nil); window.setFrameOrigin(NSPoint(x: -30000 - 60 * panes.count, y: -30000)) }
        else if front { window.makeKeyAndOrderFront(nil) } else { window.orderFront(nil) }
        web.load(URLRequest(url: URL(string: "epic://app/index.html")!))
        lostIds.remove(id)
        if id.isEmpty { lostMain = false }
        saveWindowList()
        return p
    }

    /// Shows the editor (a short fade from the window's own colour). Called when the editor says it is ready.
    private func reveal(_ p: Pane) {
        guard !p.revealed, !p.revealHeld else { return }
        p.revealed = true
        guard p.web.alphaValue < 1 else { return }
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.12
            p.web.animator().alphaValue = 1
        }
    }

    /// A window is taken down for good: its page is let go (and with it the page's own process).
    private func closePane(_ p: Pane, handedOn: Bool) {
        p.closing = true
        endShare(p)
        panes.removeAll { $0 === p }
        if !handedOn { if p.id.isEmpty { lostMain = true } else { lostIds.insert(p.id) } }
        let ucc = p.web.configuration.userContentController
        ucc.removeAllScriptMessageHandlers()
        ucc.removeAllUserScripts()
        p.web.navigationDelegate = nil
        p.web.uiDelegate = nil
        p.web.stopLoading()
        p.window.delegate = nil
        if handedOn && !p.id.isEmpty { NSWindow.removeFrame(usingName: "EpicWin-" + p.id) }
        p.window.contentView = nil
        p.window.close()
        saveWindowList()
    }
    /// Asks a window's editor to give its projects to another window (all of them, or only those with changes that are
    /// not in a file). ok is false when the editor did not answer or could not hand everything on: its storage is then
    /// left as it is, and the window comes back the next time the app opens.
    private func leave(_ p: Pane, to: String, all: Bool) async -> (tabs: [Any], ok: Bool) {
        guard p.ready else { return ([], false) }
        return await withCheckedContinuation { (c: CheckedContinuation<([Any], Bool), Never>) in
            var done = false
            p.web.callAsyncJavaScript("return await (window.EpicLeave ? window.EpicLeave(win, all) : { tabs: [], ok: false })", arguments: ["win": to, "all": all], in: nil, in: .page) { result in
                if done { return }
                done = true
                if case .success(let v) = result, let d = v as? [String: Any] { c.resume(returning: (d["tabs"] as? [Any] ?? [], d["ok"] as? Bool ?? false)) }
                else { c.resume(returning: ([], false)) }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 30) { if done { return }; done = true; c.resume(returning: ([], false)) }
        }
    }
    private func adopt(_ p: Pane, _ tabs: [Any], moved: Bool) {
        p.web.callAsyncJavaScript("return await window.EpicAdopt(tabs, moved)", arguments: ["tabs": tabs, "moved": moved], in: nil, in: .page) { _ in }
    }
    /// The red button of one window while others are open: projects with changes that are not in a file move to
    /// another window as tabs (nothing is asked, nothing is lost), the rest close with the window.
    func userClose(_ p: Pane) async {
        guard !p.closing, panes.count > 1, let to = panes.first(where: { $0 !== p && $0.ready }) ?? panes.first(where: { $0 !== p }) else { return }
        p.closing = true
        let r = await leave(p, to: to.id, all: false)
        closePane(p, handedOn: r.ok)
        if !r.tabs.isEmpty {
            adopt(to, r.tabs, moved: true)
            if scriptOut == nil && windowsTest == nil { to.window.makeKeyAndOrderFront(nil) }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) {
        panes.forEach(endShare)
        if fullScreenTest != nil { print("QUIT PATH: PASS") }
        if windowsTest != nil { let due = restartPhase == "2" ? panes.count == 1 : panes.count > 1; print(askedAtQuit == panes.count && due ? "QUIT PATH: PASS (all \(askedAtQuit) windows were asked about their work)" : "QUIT PATH: FAIL (asked \(askedAtQuit) of \(panes.count) windows)") }
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        chose(urls)                                    // opened from the Finder: the person chose these files
        if panes.isEmpty { earlyOpen += urls; return }
        Task { @MainActor in for u in urls { await self.route(u) } }
    }
    /// A file from the Finder goes to the window that already has it open; otherwise to the window in front, or to a
    /// window of its own when "Open Files in New Windows" is on (unless the window in front is still empty).
    private func route(_ url: URL) async {
        func says(_ p: Pane, _ js: String) async -> Bool {
            guard p.ready else { return false }
            return ((try? await p.web.callAsyncJavaScript(js, arguments: ["path": url.path], in: nil, contentWorld: .page)) as? Bool) ?? false
        }
        for p in panes where await says(p, "return !!(window.EpicHasFile && window.EpicHasFile(path))") {
            if !isTest { p.window.makeKeyAndOrderFront(nil) }
            openInEditor(url, p)
            return
        }
        guard let f = front else { earlyOpen.append(url); return }
        // free: a window that holds nothing and has no file on its way in (2.10.1). A window that is still starting is
        // given a moment first, so that what it brings back from last time counts.
        func free(_ p: Pane) async -> Bool {
            if p.closing || !p.pendingOpen.isEmpty || p.opening > 0 { return false }
            for _ in 0..<100 {
                if p.ready, await says(p, "return typeof window.EpicIsEmpty === 'function'") { break }
                if p.closing || !p.pendingOpen.isEmpty || p.opening > 0 || !panes.contains(where: { $0 === p }) { return false }
                try? await Task.sleep(nanoseconds: 100_000_000)
            }
            guard p.ready, !p.closing, p.pendingOpen.isEmpty, p.opening == 0 else { return false }
            return await says(p, "return !!(window.EpicIsEmpty && window.EpicIsEmpty())")
        }
        if await free(f) { openInEditor(url, f); return }
        // an empty window that is already open takes the file, before a new window is made or a full one gets another tab
        for p in Array(panes) where p !== f {
            if await free(p) {
                if !isTest { p.window.makeKeyAndOrderFront(nil) }
                openInEditor(url, p)
                return
            }
        }
        if filesInWindows {
            let p = openPane(nextWindowId(), like: f.web, front: true)
            p.pendingOpen.append(url)
            return
        }
        if !f.ready { f.pendingOpen.append(url); return }
        openInEditor(url, f)
    }
    var filesInWindows: Bool { isTest ? filesInWindowsForTest : UserDefaults.standard.bool(forKey: "EpicFilesInWindows") }

    /// The page's own process stopped (out of memory on a huge file, or it crashed): load the page again instead of
    /// leaving a blank window. The editor brings its open projects back from its safety copies.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard let p = pane(of: webView), !p.closing else { return }
        p.ready = false
        endShare(p)
        webView.reload()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let p = pane(of: webView) else { return }
        endShare(p)                                    // a page that loaded again knows nothing of its guests
        p.ready = true
        let waiting = p.pendingOpen
        p.pendingOpen = []
        waiting.forEach { openInEditor($0, p) }
        if p === panes.first, let out = fullScreenTest { Task { @MainActor in await self.runFullScreenTest(out) } }
        if p === panes.first, let out = windowsTest, !windowsTestRunning { windowsTestRunning = true; Task { @MainActor in await self.runWindowsTest(out) } }
    }

    /// `--fullscreen-test <folder>`: open, go full screen, check that the page grew to fit, come back, quit.
    /// Uses a throw-away editor; writes before.png / full.png and prints the sizes.
    /// `--windows-test <folder>`: the parts of "several windows" that need real windows (2.10). It uses a throw-away
    /// storage, puts its windows where nobody sees them, never comes to the front and remembers nothing.
    var windowsTest: URL? {
        guard let i = CommandLine.arguments.firstIndex(of: "--windows-test"), i + 1 < CommandLine.arguments.count else { return nil }
        return URL(fileURLWithPath: CommandLine.arguments[i + 1], isDirectory: true)
    }
    private var windowsTestRunning = false
    private func runWindowsTest(_ out: URL) async {
        try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
        var pass = 0, fail = 0
        func ok(_ name: String, _ c: Bool, _ extra: String = "") { if c { pass += 1 } else { fail += 1 }; print((c ? "PASS " : "FAIL ") + name + (extra.isEmpty ? "" : "  [\(extra)]")) }
        func js(_ p: Pane, _ src: String) async -> Any? { try? await p.web.callAsyncJavaScript(src, arguments: [:], in: nil, contentWorld: .page) }
        func wait(_ what: () async -> Bool) async -> Bool { for _ in 0..<200 { if await what() { return true }; try? await Task.sleep(nanoseconds: 100_000_000) }; return false }
        func booted(_ p: Pane) async -> Bool { await wait { ((await js(p, "return !!(window.CC && CC.Tabs && CC.Tabs.ready && !CC.Tabs.busy() && CC.E && CC.E.doc && window.EpicLeave)")) as? Bool) ?? false } }
        func titles(_ p: Pane) async -> String { ((await js(p, "CC.Tabs.sync(); return CC.Tabs.list.map((t) => t.title).join('|')")) as? String) ?? "?" }
        func pause(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1_000_000_000)) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 120) { print("WINDOWS TEST: FAIL (still running after two minutes)"); exit(2) }
        guard let main = panes.first, await booted(main) else { print("WINDOWS TEST: FAIL (the editor did not start)"); exit(2) }
        if let phase = restartPhase {
            // Quit and start again: do the windows, and the unsaved work in each, come back?
            func words(_ p: Pane) async -> String { ((await js(p, "await Promise.all(CC.Tabs.list.map((t) => t.io)); const out = []; for (const t of CC.Tabs.list.slice()) { await CC.Tabs.show(t); await new Promise((r) => setTimeout(r, 300)); CC.Tabs.sync(); out.push(CC.E.doc.title + '=' + CC.E.doc.pages[0].items.filter((n) => n.kind === 'text').map((n) => n.text).join(',') + (document.querySelector('#tabs .tab[data-id=\"' + t.id + '\"]').classList.contains('edited') ? '*' : '')); } return out.sort().join('|')")) as? String) ?? "?" }
            if phase == "1" {
                ok("first start: one window, nothing remembered yet", panes.count == 1 && (memory?.stringArray(forKey: "EpicWindows") ?? []).isEmpty)
                _ = await js(main, "for (const n of ['One', 'Two', 'Three']) { const d = CC.newDoc(800, 600); d.title = n; await CC.UI.openDoc(d, null); CC.E.add(CC.make.text({ x: 20, y: 20, w: 300, text: n.toUpperCase() + '-WORDS' })); CC.E.commit(); await new Promise((r) => setTimeout(r, 500)); } return 1")
                let moved = ((await js(main, "return await CC.Tabs.toNewWindow(CC.Tabs.list.find((t) => t.title === 'Two'))")) as? Bool) ?? false
                ok("a project gets a window of its own", moved && panes.count == 2, "\(panes.count)")
                if panes.count == 2 { ok("the second window starts", await booted(panes[1]), panes[1].id) }
                ok("the open windows are remembered at once", (memory?.stringArray(forKey: "EpicWindows") ?? []) == panes.dropFirst().map { $0.id }, "\(memory?.stringArray(forKey: "EpicWindows") ?? [])")
                // typed just before quitting, in the second window: it must not be lost either
                if panes.count == 2 { _ = await js(panes[1], "CC.E.add(CC.make.text({ x: 20, y: 120, w: 300, text: 'LAST-WORDS' })); CC.E.commit(); return 1") }
            } else {
                ok("second start: one window", panes.count == 1 && main.id.isEmpty, panes.map { $0.id }.joined(separator: ","))
                let home = ((await js(main, "return CC.Start.open() + ' ' + CC.Tabs.list.length + ' ' + !!document.querySelector('.home-x')")) as? String) ?? "?"
                ok("it is on Home, with no project open and nothing to go back to", home == "true 0 false", home)
                let kept = ((await js(main, "return (await CC.Tabs.kept()).map((k) => k.title + (k.dirty || k.work ? '*' : '')).sort().join('|')")) as? String) ?? "?"
                ok("the unsaved projects of both windows are on Home's list", kept == "One*|Three*|Two*", kept)
                _ = await js(main, "for (const k of await CC.Tabs.kept()) await CC.Tabs.openKept(k.id); CC.Start.close(); return 1")
                let a = await words(main)
                ok("the first window's two projects open with their words, still marked unsaved", a.contains("One=ONE-WORDS*") && a.contains("Three=THREE-WORDS*"), a)
                ok("the second window's project opens with the words typed just before quitting", a.contains("Two=TWO-WORDS,LAST-WORDS*"), a)
                let left = ((await js(main, "return (await CC.Tabs.kept()).length + ' ' + CC.Tabs.list.length")) as? String) ?? "?"
                ok("opened projects leave the list, and no empty tab is added", left == "0 3", left)
            }
            print("WINDOWS TEST: \(pass) passed, \(fail) failed")
            Timer.scheduledTimer(withTimeInterval: 20, repeats: false) { _ in print("QUIT PATH: FAIL (the app did not quit by itself)"); exit(2) }
            NSApp.perform(#selector(NSApplication.terminate(_:)), with: nil, afterDelay: 0)
            return
        }
        ok("one real window to begin with, out of sight", panes.count == 1 && main.window.styleMask.contains(.titled) && main.window.frame.origin.x < -20000 && !NSApp.isActive, "titled \(main.window.styleMask.contains(.titled)) frame \(main.window.frame) active \(NSApp.isActive) visible \(main.window.isVisible) onscreen \(main.window.screen != nil)")
        // two projects; the second gets a window of its own
        _ = await js(main, "for (const n of ['One', 'Two']) { const d = CC.newDoc(800, 600); d.title = n; await CC.UI.openDoc(d, null); CC.E.add(CC.make.text({ x: 20, y: 20, w: 300, text: n.toUpperCase() + '-WORDS' })); CC.E.commit(); await new Promise((r) => setTimeout(r, 500)); } return 1")
        let moved = ((await js(main, "return await CC.Tabs.toNewWindow(CC.Tabs.list.find((t) => t.title === 'Two'))")) as? Bool) ?? false
        ok("a tab moves to a second real window", moved && panes.count == 2 && panes.last?.window.styleMask.contains(.titled) == true && panes.last?.window.delegate === self, "\(moved) \(panes.count)")
        var second: Pane? = panes.count > 1 ? panes[1] : nil
        weak var oldWeb = second?.web
        weak var oldWindow = second?.window
        let secondId = second?.id ?? ""
        if let p = second {
            ok("it starts and shows its project", await booted(p), await titles(p))
            await pause(0.8)
            ok("each window carries its project's name in its title bar", p.window.title.contains("Two") && main.window.title.contains("One"), "\(p.window.title) / \(main.window.title)")
            ok("the Window menu lists both windows", NSApp.windowsMenu != nil && NSApp.windows.filter { $0.delegate === self }.count == 2)
            // the red button of the second window: its unsaved project moves to the first window, the window goes
            p.window.performClose(nil)
        }
        second = nil
        ok("the red button closes that window only", await wait { self.panes.count == 1 }, "\(panes.count)")
        ok("its unsaved project is a tab in the first window again", await wait { (await titles(main)).contains("Two") }, await titles(main))
        ok("with its words", (((await js(main, "return CC.E.doc.title + ':' + CC.E.doc.pages[0].items.map((n) => n.text).join(',')")) as? String) ?? "") == "Two:TWO-WORDS")
        await pause(1.5)
        ok("the closed window and its page were let go (no leak)", oldWeb == nil && oldWindow == nil, "page \(oldWeb == nil ? "gone" : "ALIVE"), window \(oldWindow == nil ? "gone" : "ALIVE")")
        ok("its name can be forgotten", !panes.contains { $0.id == secondId } && !lostIds.contains(secondId))
        // files from the Finder
        let f1 = out.appendingPathComponent("first-file.txt"), f2 = out.appendingPathComponent("second-file.txt")
        try? "Words of the first file.".write(to: f1, atomically: true, encoding: .utf8)
        try? "Words of the second file.".write(to: f2, atomically: true, encoding: .utf8)
        func has(_ p: Pane, _ u: URL) async -> Bool { ((try? await p.web.callAsyncJavaScript("return !!window.EpicHasFile(path)", arguments: ["path": u.path], in: nil, contentWorld: .page)) as? Bool) ?? false }
        application(NSApp, open: [f1])
        let opened = await wait { await has(main, f1) }
        ok("a file from the Finder opens as a tab in the window in front", opened && panes.count == 1, await titles(main))
        filesInWindowsForTest = true
        application(NSApp, open: [f2])
        ok("with \"Open Files in New Windows\" on, the next file gets a window of its own", await wait { self.panes.count == 2 }, "\(panes.count)")
        if panes.count == 2 {
            let p = panes[1]
            let up = await booted(p), there = await wait { await has(p, f2) }, alsoHere = await has(main, f2)
            ok("and is open there, not in the first window", up && there && !alsoHere, await titles(p))
            ok("that window holds nothing but the file", (await titles(p)) == "second-file", await titles(p))
            application(NSApp, open: [f1])
            await pause(1.5)
            let inFirst = await has(main, f1), inSecond = await has(p, f1)
            ok("a file that is already open goes to the window that has it, not to a new one", panes.count == 2 && inFirst && !inSecond, "\(panes.count)")
            let sent = ((await js(p, "return await CC.Host.call('showFile', { path: " + String(data: try! JSONSerialization.data(withJSONObject: f1.path, options: [.fragmentsAllowed]), encoding: .utf8)! + " })")) as? Bool) ?? false
            ok("opening it from inside the other window is sent to the window that has it", sent)
        }
        // 2.10.1: an empty window that is already open takes the next file; files handed together each get a window;
        // a window whose last tab is closed goes away
        if panes.count == 2 {
            var files: [URL] = []
            for n in ["third", "fourth", "fifth", "sixth"] { let u = out.appendingPathComponent(n + "-file.txt"); try? ("Words of the " + n + " file.").write(to: u, atomically: true, encoding: .utf8); files.append(u) }
            _ = await js(main, "await CC.Host.call('openWindow', { front: false }); return 1")
            if await wait({ self.panes.count == 3 }), await booted(panes[2]) {
                var spare: Pane? = panes[2]
                let spareId = panes[2].id
                application(NSApp, open: [files[0]])
                let landed = await wait { await has(self.panes[2], files[0]) }
                ok("an empty window that is already open takes the next file (no further window is made)", landed && panes.count == 3, "\(panes.count)")
                filesInWindowsForTest = false
                _ = await js(main, "await CC.Host.call('openWindow', { front: false }); return 1")
                if await wait({ self.panes.count == 4 }), await booted(panes[3]) {
                    let spare2 = panes[3]
                    application(NSApp, open: [files[1]])
                    let landed2 = await wait { await has(spare2, files[1]) }
                    let elsewhere = await has(main, files[1])
                    ok("the same with the switch off: the empty window takes it, not a window that is in use", landed2 && !elsewhere && panes.count == 4, "\(panes.count)")
                }
                filesInWindowsForTest = true
                let n0 = panes.count
                application(NSApp, open: [files[2], files[3]])
                let two = await wait { self.panes.count == n0 + 2 }
                ok("two files handed together each get a window of their own", two, "\(panes.count - n0)")
                if two {
                    let a = panes[n0], b = panes[n0 + 1]
                    let upA = await booted(a), upB = await booted(b)
                    let inA = await wait { await has(a, files[2]) }, inB = await wait { await has(b, files[3]) }
                    let ta = await titles(a), tb = await titles(b)
                    ok("one file in each, and nothing else", upA && upB && inA && inB && ta == "fifth-file" && tb == "sixth-file", ta + " / " + tb)
                }
                let n1 = panes.count
                weak var spareWeb = spare?.web
                if let p = spare { _ = await js(p, "CC.Tabs.close(CC.Tabs.active()); return 1") }
                spare = nil   // (the test lets go of it too, or the page could never be released)
                let closed = await wait { self.panes.count == n1 - 1 }
                await pause(1.5)
                ok("closing the last tab of a window closes that window, and lets its page go", closed && !panes.contains { $0.id == spareId } && spareWeb == nil, "\(panes.count) of \(n1), page \(spareWeb == nil ? "gone" : "ALIVE")")
            } else { ok("a new empty window opens", false, "\(panes.count)") }
        }
        print("WINDOWS TEST: \(pass) passed, \(fail) failed")
        print("QUIT PATH: asking the app to quit with \(panes.count) windows open")
        // leave the ordinary way: every window is asked about its work, then the app goes
        Timer.scheduledTimer(withTimeInterval: 15, repeats: false) { _ in print("QUIT PATH: FAIL (the app did not quit by itself)"); exit(2) }.tolerance = 0
        NSApp.perform(#selector(NSApplication.terminate(_:)), with: nil, afterDelay: 0)
    }

    var fullScreenTest: URL? {
        guard let i = CommandLine.arguments.firstIndex(of: "--fullscreen-test"), i + 1 < CommandLine.arguments.count else { return nil }
        return URL(fileURLWithPath: CommandLine.arguments[i + 1], isDirectory: true)
    }
    private func runFullScreenTest(_ out: URL) async {
        try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
        let probe = "const r = document.querySelector('#stage').getBoundingClientRect(), E = CC.E, p = E.activePage(), o = E.pos()[p.id], a = E.toScreen(o.x, o.y), b = E.toScreen(o.x + p.w, o.y + p.h); return { stageW: r.width, stageH: r.height, winW: innerWidth, winH: innerHeight, zoom: E.view.z, pageW: b[0] - a[0], pageH: b[1] - a[1], gapL: a[0], gapR: r.width - b[0], gapT: a[1], gapB: r.height - b[1], cvW: E.canvas.width, cvH: E.canvas.height }"
        func measure(_ label: String, _ file: String) async -> [String: Any] {
            let d = (try? await web.callAsyncJavaScript(probe, arguments: [:], contentWorld: .page)) as? [String: Any] ?? [:]
            print(label, d.keys.sorted().map { "\($0)=\(Int((d[$0] as? Double ?? 0).rounded()))" }.joined(separator: " "), "zoom%=\(Int(((d["zoom"] as? Double ?? 0) * 100).rounded()))")
            if let img = try? await web.takeSnapshot(configuration: nil), let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) {
                try? png.write(to: out.appendingPathComponent(file))
            }
            return d
        }
        try? await Task.sleep(nanoseconds: 2_500_000_000)
        let a = await measure("WINDOW:", "before.png")
        window.toggleFullScreen(nil)
        try? await Task.sleep(nanoseconds: 3_000_000_000)
        let b = await measure("FULL SCREEN:", "full.png")
        window.toggleFullScreen(nil)
        try? await Task.sleep(nanoseconds: 2_500_000_000)
        let c = await measure("BACK IN A WINDOW:", "after.png")
        let grew = (b["pageH"] as? Double ?? 0) > (a["pageH"] as? Double ?? 0) + 4 && (b["stageH"] as? Double ?? 0) > (a["stageH"] as? Double ?? 0) + 4
        let centred = abs((b["gapL"] as? Double ?? 0) - (b["gapR"] as? Double ?? 99)) < 3
        let back = abs((c["pageH"] as? Double ?? 0) - (a["pageH"] as? Double ?? 99)) < 3
        print(grew && centred && back ? "FULL SCREEN TEST: PASS (page grew, stayed centred, and returned)" : "FULL SCREEN TEST: FAIL grew=\(grew) centred=\(centred) back=\(back)")
        // leave the ordinary way, so the quit check (nothing unsaved here) is exercised too
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) { print("QUIT PATH: FAIL (the app did not quit by itself)"); exit(2) }
        print("QUIT PATH: asking the app to quit")
        NSApp.terminate(nil)
    }

    private func openInEditor(_ url: URL, _ p: Pane) {
        guard let data = try? Data(contentsOf: url) else { return }
        p.opening += 1
        p.web.callAsyncJavaScript("await EpicOpenFile(name, b64, path)", arguments: ["name": url.lastPathComponent, "b64": data.base64EncodedString(), "path": url.path], in: nil, in: .page) { [weak p] _ in p?.opening -= 1 }
    }

    // <input type=file> support
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let p = NSOpenPanel()
        p.allowsMultipleSelection = parameters.allowsMultipleSelection
        p.canChooseDirectories = false
        // the window the page is in (a second window's upload button must not open the panel on the first window)
        guard let host = webView.window ?? front?.window else { completionHandler(nil); return }
        p.beginSheetModal(for: host) { [self] r in
            if r == .OK { chose(p.urls) }
            completionHandler(r == .OK ? p.urls : nil)
        }
    }

    // Calls from the editor
    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else { replyHandler(nil, "Bad message"); return }
        let args = body["args"] as? [String: Any] ?? [:]
        let from = message.webView
        Task { @MainActor in
            // Quit waits while a page is still at work (see askToQuit): every call counts as a sign of life, and one
            // still running (a save being written) keeps the window from ever being given up on
            let pane = self.pane(of: from)
            pane?.calls += 1; pane?.lastHeard = Date()
            defer { pane?.calls -= 1; pane?.lastHeard = Date() }
            do {
                let data = try await self.handle(cmd, args, from: from)
                replyHandler(["data": data ?? NSNull()], nil)
            } catch {
                replyHandler(["error": error.localizedDescription], nil)
            }
        }
    }

    private func savePanel(_ name: String, dir: String? = nil, in window: NSWindow) async -> URL? {
        let p = NSSavePanel()
        p.nameFieldStringValue = name
        p.canCreateDirectories = true
        p.isExtensionHidden = false
        if let dir, !dir.isEmpty { p.directoryURL = URL(fileURLWithPath: dir, isDirectory: true) }
        let r = await p.beginSheetModal(for: window)
        if r == .OK, let u = p.url { chose([u]) }
        return r == .OK ? p.url : nil
    }

    /// EPIC PDF's own folder for designs, plus the usual places. The folder is made the first time something
    /// is saved into it (not at launch, so macOS only asks about the Documents folder when the owner saves).
    static var epicFolder: URL { FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Documents/EPIC PDF", isDirectory: true) }
    private func places() -> [String: String] {
        let home = FileManager.default.homeDirectoryForCurrentUser
        return ["epic": Self.epicFolder.path, "desktop": home.appendingPathComponent("Desktop").path,
                "documents": home.appendingPathComponent("Documents").path, "downloads": home.appendingPathComponent("Downloads").path]
    }
    /// "Name.epic" → "Name 2.epic", "Name 3.epic" … the first one that is free.
    private func freeName(_ url: URL) -> URL {
        let fm = FileManager.default
        if !fm.fileExists(atPath: url.path) { return url }
        let ext = url.pathExtension, base = url.deletingPathExtension().lastPathComponent, dir = url.deletingLastPathComponent()
        var i = 2
        while true {
            let c = dir.appendingPathComponent(ext.isEmpty ? "\(base) \(i)" : "\(base) \(i).\(ext)")
            if !fm.fileExists(atPath: c.path) { return c }
            i += 1
        }
    }

    // Quitting or closing the window: the editor is asked first, so unsaved work is never dropped silently.
    var quitChecked = false
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if quitChecked { return true }
        guard let p = panes.first(where: { $0.window === sender }) else { return true }
        if p.closing { return true }
        // Inside a tool (spreadsheet, video, photo) the red button goes back to the home screen instead.
        p.web.callAsyncJavaScript("return window.EpicWindowClose ? window.EpicWindowClose() : false", arguments: [:], in: nil, in: .page) { [self] result in
            if case .success(let v) = result, (v as? Bool) == true { return }
            if panes.count < 2 { NSApp.terminate(nil); return }   // the last window: the same as quitting
            Task { @MainActor in await self.userClose(p) }
        }
        return false
    }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if quitChecked || !panes.contains(where: { $0.ready }) { return .terminateNow }
        askToQuit(panes.filter { $0.ready }, 0)
        return .terminateLater
    }
    /// Every window is asked in turn; the first one that holds unsaved work and is not let go stops the quitting.
    /// (Answers come back through the page's own callbacks, not through tasks: while the app waits to quit, tasks
    /// do not always get their turn.)
    private func askToQuit(_ list: [Pane], _ i: Int) {
        guard i < list.count else { quitChecked = true; NSApp.reply(toApplicationShouldTerminate: true); return }
        let p = list[i]
        guard panes.contains(where: { $0 === p }) else { askToQuit(list, i + 1); return }
        // A window whose page is stuck (a long loop, a hung web process) never answered, and Quit waited for ever: the
        // app could only be force-quit. But the page answers only once it has saved, and a big save takes as long as it
        // takes, so a slow answer is never cut off while the page is at work (QuitWait): only a page silent for 8 s
        // with no call running is stuck. Stuck with nothing unsaved: Quit goes on, as for a window with nothing to
        // save. Stuck with unsaved work: the person is asked. Whichever comes first, the answer or the giving up, counts.
        var answered = false, asking: NSAlert?, since = Date()
        func watch() {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
                MainActor.assumeIsolated {
                    guard let self, !answered, asking == nil else { return }
                    guard self.panes.contains(where: { $0 === p }) else { answered = true; self.askToQuit(list, i + 1); return }
                    let silent = Date().timeIntervalSince(max(since, p.lastHeard))
                    switch QuitWait.step(callsRunning: p.calls, silentFor: silent, edited: p.window.isDocumentEdited && self.windowsTest == nil) {
                    case .wait: watch()
                    case .moveOn: answered = true; self.askToQuit(list, i + 1)
                    case .ask:
                        if self.panes.count > 1 { p.window.makeKeyAndOrderFront(nil) }
                        let a = NSAlert()
                        a.messageText = "“\(p.window.title)” is not answering"
                        a.informativeText = "It has changes that aren't saved to a file, and it may still be working on them. EPIC PDF keeps its last safety copy either way."
                        a.addButton(withTitle: "Keep Waiting"); a.addButton(withTitle: "Quit Anyway"); a.addButton(withTitle: "Cancel")
                        asking = a
                        a.beginSheetModal(for: p.window) { r in
                            asking = nil
                            if answered { return }                               // the page answered meanwhile
                            switch r {
                            case .alertFirstButtonReturn: since = Date(); watch()
                            case .alertSecondButtonReturn: answered = true; self.askToQuit(list, i + 1)
                            default: answered = true; NSApp.reply(toApplicationShouldTerminate: false)
                            }
                        }
                    }
                }
            }
        }
        watch()
        p.web.callAsyncJavaScript("return await (window.EpicBeforeQuit ? window.EpicBeforeQuit() : 'ok')", arguments: [:], in: nil, in: .page) { [self] result in
            if answered { return }
            answered = true
            if let a = asking { p.window.endSheet(a.window) }                  // "not answering" was showing: it answered after all
            var state = "ok", title = "this design"
            if case .success(let v) = result, let d = v as? [String: Any] { state = d["state"] as? String ?? "ok"; title = d["title"] as? String ?? title }
            askedAtQuit += 1
            if state != "unsaved" || windowsTest != nil { askToQuit(list, i + 1); return }   // (the self-test has nobody to answer a question)
            if panes.count > 1 { p.window.makeKeyAndOrderFront(nil) }
            let a = NSAlert()
            a.messageText = "Save “\(title)” before closing?"
            a.informativeText = "It has changes that aren't saved to a file. (If you don't save, EPIC PDF still keeps a safety copy and reopens it next time.)"
            a.addButton(withTitle: "Save…"); a.addButton(withTitle: "Don't Save"); a.addButton(withTitle: "Cancel")
            a.beginSheetModal(for: p.window) { [self] r in
                if r == .alertSecondButtonReturn { askToQuit(list, i + 1); return }
                NSApp.reply(toApplicationShouldTerminate: false)
                if r == .alertFirstButtonReturn { p.web.evaluateJavaScript("EpicCommand('saveThenQuit')", completionHandler: nil) }
            }
        }
    }

    // MARK: editing together (Share.swift; the page's side is web/js/share.js)

    private func startShare(_ p: Pane) async throws -> [String: Any] {
        endShare(p)
        let places = ShareServer.addresses()
        guard !places.isEmpty || isTest else { throw HostError("This Mac is not on a network. Join your Wi-Fi first.") }
        let s = ShareServer(root: epicWebRoot()) { [weak self, weak p] kind, id, text in
            // main.async keeps the order the messages came in
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    guard let self, let p, !p.closing else { return }
                    if kind == "stopped" { p.share = nil }
                    self.tellShare(p, kind, id, text)
                }
            }
        }
        p.share = s
        let port: UInt16
        do { port = try await s.start() } catch { if p.share === s { p.share = nil }; throw HostError("Sharing could not start: " + error.localizedDescription) }
        guard p.share === s, !p.closing else { s.stop(); throw HostError("cancelled") }
        return ["port": Int(port), "key": s.key, "places": places]
    }
    private func tellShare(_ p: Pane, _ kind: String, _ id: String, _ text: String) {
        p.web.callAsyncJavaScript("if (window.EpicShareEvent) window.EpicShareEvent(kind, id, text)", arguments: ["kind": kind, "id": id, "text": text], in: nil, in: .page) { _ in }
    }
    private func endShare(_ p: Pane) { p.share?.stop(); p.share = nil }

    func handle(_ cmd: String, _ a: [String: Any], from: WKWebView? = nil) async throws -> Any? {
        // the window that asked (the first one when nothing says otherwise)
        let pane = self.pane(of: from) ?? panes.first
        let web: WKWebView! = pane?.web
        let window: NSWindow! = pane?.window
        switch cmd {
        case "shareStart":
            guard let pane else { throw HostError("No window.") }
            return try await startShare(pane)
        case "shareSend":
            // `to`: the guests it is for; without it, everyone who was let in
            guard let s = pane?.share, let text = a["text"] as? String else { throw HostError("Not shared.") }
            s.send(text, to: a["to"] as? [String])
            return nil
        case "shareAdmit":
            pane?.share?.admit(a["id"] as? String ?? "")
            return nil
        case "shareKick":
            pane?.share?.kick(a["id"] as? String ?? "", last: a["text"] as? String ?? "{}")
            return nil
        case "shareStop":
            if let pane { endShare(pane) }
            return nil
        case "saveFile":
            // `text` (a design file, sent as it is) or `b64` (any bytes). The writing happens off the main thread,
            // so saving a big design never holds up the window.
            let text = a["text"] as? String, b64 = a["b64"] as? String
            guard text != nil || b64 != nil else { throw HostError("Nothing to save.") }
            var url: URL?
            if let p = a["path"] as? String, !p.isEmpty {
                // straight back to its own file only when the person chose that file (or it is in EPIC PDF's own
                // folders); any other path: the Save panel, ready at that place and name, so the person decides
                if WriteGate.mayWrite(p, picked: picked, own: Self.ownFolders) { url = URL(fileURLWithPath: p) }
                else { url = await savePanel((p as NSString).lastPathComponent, dir: (p as NSString).deletingLastPathComponent, in: window) }
            } else { url = await savePanel(a["name"] as? String ?? "Untitled", dir: a["dir"] as? String, in: window) }
            guard let dest = url else { throw HostError("cancelled") }
            try await Task.detached(priority: .userInitiated) {
                guard let data = text.map({ Data($0.utf8) }) ?? b64.flatMap({ Data(base64Encoded: $0) }) else { throw HostError("Nothing to save.") }
                try data.write(to: dest, options: .atomic)
            }.value
            return dest.path
        case "log":
            // The speed log: one line each time the app noticed itself being slow (timings and counts only, never
            // what is in a design). ~/Library/Logs/EPIC PDF/speed.log, kept under half a megabyte.
            guard let line = a["line"] as? String, !line.isEmpty, !quietLog else { return nil }
            let dir = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0].appendingPathComponent("Logs/EPIC PDF", isDirectory: true)
            let file = dir.appendingPathComponent("speed.log")
            Task.detached(priority: .background) {
                try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                if let n = (try? FileManager.default.attributesOfItem(atPath: file.path))?[.size] as? Int, n > 500_000 {
                    try? FileManager.default.removeItem(at: dir.appendingPathComponent("speed-old.log"))
                    try? FileManager.default.moveItem(at: file, to: dir.appendingPathComponent("speed-old.log"))
                }
                let data = Data((String(line.prefix(600)) + "\n").utf8)
                if let h = try? FileHandle(forWritingTo: file) { defer { try? h.close() }; _ = try? h.seekToEnd(); try? h.write(contentsOf: data) } else { try? data.write(to: file) }
            }
            return nil
        case "cutout":
            guard let b64 = a["b64"] as? String, let data = Data(base64Encoded: b64) else { throw HostError("No picture") }
            // in a short-lived copy of the app, so what the system's subject finder loads is given back (see runApart)
            if let apart = try await Cutout.runApart(data) { return apart.base64EncodedString() }
            return try Cutout.run(data).base64EncodedString()
        case "places":
            return places()
        case "saveTo":
            // Straight into a folder (EPIC PDF's own, the Desktop …) with no dialog. `mode`: ask (say so if a file
            // of that name is already there), replace, or both (keep the old one and add a number).
            guard let b64 = a["b64"] as? String, let data = Data(base64Encoded: b64) else { throw HostError("Nothing to save.") }
            guard let dir = a["dir"] as? String, !dir.isEmpty else { throw HostError("No folder.") }
            let name = ((a["name"] as? String ?? "Untitled") as NSString).lastPathComponent
            guard !name.isEmpty, name != ".", name != ".." else { throw HostError("No name.") }
            // with no panel only into EPIC PDF's own folders; anywhere else (the Desktop …) the Save panel opens there
            // with the name filled in, so one click saves and the person has chosen the place
            guard WriteGate.mayFill(dir, own: Self.ownFolders) else {
                guard let chosen = await savePanel(name, dir: dir, in: window) else { throw HostError("cancelled") }
                try data.write(to: chosen, options: .atomic)
                return ["path": chosen.path]
            }
            let folder = URL(fileURLWithPath: dir, isDirectory: true)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            var dest = folder.appendingPathComponent(name)
            let mode = a["mode"] as? String ?? "ask"
            if FileManager.default.fileExists(atPath: dest.path) {
                if mode == "ask" { return ["exists": true, "path": dest.path] }
                if mode == "both" { dest = freeName(dest) }
            }
            try data.write(to: dest, options: .atomic)
            return ["path": dest.path]
        case "openFiles":
            let p = NSOpenPanel()
            p.allowsMultipleSelection = true; p.canChooseDirectories = false
            if let dir = a["dir"] as? String, !dir.isEmpty { p.directoryURL = URL(fileURLWithPath: dir, isDirectory: true) }
            guard await p.beginSheetModal(for: window) == .OK else { throw HostError("cancelled") }
            chose(p.urls)
            return p.urls.compactMap { u -> [String: Any]? in
                guard let d = try? Data(contentsOf: u) else { return nil }
                return ["name": u.lastPathComponent, "path": u.path, "b64": d.base64EncodedString()]
            }
        case "listDesigns":
            let fm = FileManager.default
            let urls = (try? fm.contentsOfDirectory(at: Self.epicFolder, includingPropertiesForKeys: [.contentModificationDateKey, .fileSizeKey], options: [.skipsHiddenFiles])) ?? []
            return urls.filter { ["epic", "kristal", "pdf", "docx", "epicsheet", "xlsx", "csv"].contains($0.pathExtension.lowercased()) }.map { u -> [String: Any] in
                let v = try? u.resourceValues(forKeys: [.contentModificationDateKey, .fileSizeKey])
                return ["name": u.lastPathComponent, "path": u.path, "t": (v?.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000, "size": v?.fileSize ?? 0]
            }.sorted { ($0["t"] as? Double ?? 0) > ($1["t"] as? Double ?? 0) }
        case "openLink":   // a link in a document, opened in the person's own web browser or mail app
            guard let s = a["url"] as? String, let u = URL(string: s), let how = u.scheme?.lowercased(), ["http", "https", "mailto"].contains(how) else { throw HostError("That is not a web or mail address") }
            if isTest { return ["opened": false, "url": u.absoluteString] }
            NSWorkspace.shared.open(u)
            return ["opened": true]
        case "clipText":   // only the words on the clipboard, for Paste Without Formatting
            return ["text": NSPasteboard.general.string(forType: .string) ?? ""]
        case "reveal":
            guard let path = a["path"] as? String else { throw HostError("No file") }
            let u = URL(fileURLWithPath: path)
            var isDir: ObjCBool = false
            if path == Self.epicFolder.path { try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true) }
            if FileManager.default.fileExists(atPath: path, isDirectory: &isDir), isDir.boolValue { NSWorkspace.shared.open(u) } else { NSWorkspace.shared.activateFileViewerSelecting([u]) }
            return true
        case "fileInfo":
            guard let path = a["path"] as? String, path.hasPrefix("/"), let at = try? FileManager.default.attributesOfItem(atPath: path), at[.type] as? FileAttributeType == .typeRegular else { return ["exists": false] }
            return ["exists": true, "size": (at[.size] as? NSNumber)?.doubleValue ?? 0,
                    "created": ((at[.creationDate] as? Date)?.timeIntervalSince1970 ?? 0) * 1000,
                    "changed": ((at[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0) * 1000]
        case "renameFile":
            let from = try await looseFile(a["path"] as? String)
            let to = from.deletingLastPathComponent().appendingPathComponent(try Self.newName(a["name"] as? String ?? "", ending: from.pathExtension))
            if to.lastPathComponent != from.lastPathComponent {
                // only a change of capitals may meet itself here; moveItem never writes over another file
                let same = to.lastPathComponent.lowercased() == from.lastPathComponent.lowercased()
                if !same && FileManager.default.fileExists(atPath: to.path) { throw HostError("There is already a file with that name in this folder.") }
                do { try FileManager.default.moveItem(at: from, to: to) } catch { throw HostError("The file could not be renamed.") }
                chose([to])
            }
            return ["path": to.path, "name": to.lastPathComponent]
        case "copyFile":
            // a second copy beside the first, "Letter 2"; outside EPIC PDF's own folders the Save panel asks where
            let from = try await looseFile(a["path"] as? String)
            var dest = freeName(from)
            if !WriteGate.mayFill(from.deletingLastPathComponent().path, own: Self.ownFolders) {
                guard let chosen = await savePanel(dest.lastPathComponent, dir: from.deletingLastPathComponent().path, in: window) else { throw HostError("cancelled") }
                guard chosen.standardizedFileURL.path != from.standardizedFileURL.path else { throw HostError("The file could not be copied.") }
                dest = chosen
            }
            do { try Data(contentsOf: from).write(to: dest, options: .atomic) } catch { throw HostError("The file could not be copied.") }
            chose([dest])
            return ["path": dest.path, "name": dest.lastPathComponent]
        case "trashFile":
            let file = try await looseFile(a["path"] as? String)
            do { try FileManager.default.trashItem(at: file, resultingItemURL: nil) } catch { throw HostError("The file could not be moved to the Trash.") }
            return true
        case "alive":
            // the page is still at work on quitting (saving): see askToQuit
            return nil
        case "quit":
            // one window: it has just saved, so the app goes. Several: the others are still asked about their work.
            if panes.count < 2 { quitChecked = true; NSApp.terminate(nil); return true }
            // asked for from the run loop, not from inside this task, so the other windows' answers can come in
            NSApp.perform(#selector(NSApplication.terminate(_:)), with: nil, afterDelay: 0)
            return true
        case "newWindowId":
            return nextWindowId()
        case "openWindow":
            // a new window; its name may have been asked for first, so that projects could be put under it
            let id = (a["id"] as? String) ?? nextWindowId()
            guard Self.validWindowId(id), !panes.contains(where: { $0.id == id }) else { throw HostError("That window is already open.") }
            return openPane(id, like: web, front: a["front"] as? Bool ?? true).id
        case "windows":
            return panes.map { $0.id }
        case "showFile":
            // is this file open in another window? Then that window comes forward and is handed the file as it is on
            // the disk now (it shows the tab, or takes the newer copy), and the asking window leaves it alone.
            guard let path = a["path"] as? String, !path.isEmpty else { return false }
            for p in panes where p !== pane && p.ready && !p.closing {
                let has = ((try? await p.web.callAsyncJavaScript("return !!(window.EpicHasFile && window.EpicHasFile(path))", arguments: ["path": path], in: nil, contentWorld: .page)) as? Bool) ?? false
                if !has { continue }
                if !isTest { p.window.makeKeyAndOrderFront(nil) }
                openInEditor(URL(fileURLWithPath: path), p)
                return true
            }
            return false
        case "gatherWindows":
            // every other window hands all its projects to the asking one and closes
            guard let me = pane else { return [Any]() }
            var all: [Any] = []
            for p in Array(panes) where p !== me && !p.closing {
                p.closing = true
                let r = await leave(p, to: me.id, all: true)
                all += r.tabs
                if r.ok { closePane(p, handedOn: true) } else { p.closing = false }
            }
            return all
        case "spreadOthers":
            // "Every tab in its own window" was asked for in one window: every other window does the same (2.10.1)
            guard let me = pane else { return 0 }
            var made = 0
            for p in Array(panes) where p !== me && p.ready && !p.closing {
                made += ((try? await p.web.callAsyncJavaScript("return await CC.Tabs.spread(true)", arguments: [:], in: nil, contentWorld: .page)) as? Int) ?? 0
            }
            return made
        case "closeSpare":
            // the last tab of this window was closed while other windows are open: the window goes too (2.10.1).
            // (In a script test the runner's own window stays.)
            guard let me = pane, panes.count > 1, !me.closing, me.pendingOpen.isEmpty, me.opening == 0, !(scriptOut != nil && me === panes.first) else { return false }
            Task { @MainActor in await self.userClose(me) }
            return true
        case "evalIn":
            // tests only: run something in another window of this test run
            guard scriptOut != nil, let id = a["id"] as? String, let js = a["js"] as? String, let p = panes.first(where: { $0.id == id }) else { throw HostError("No such window.") }
            return try await p.web.callAsyncJavaScript(js, arguments: [:], in: nil, contentWorld: .page)
        case "closeWindow":
            // tests only: what the red button of that window does
            guard scriptOut != nil, let id = a["id"] as? String, let p = panes.first(where: { $0.id == id }) else { throw HostError("No such window.") }
            await userClose(p)
            return true
        case "saveFiles":
            let p = NSOpenPanel()
            p.canChooseFiles = false; p.canChooseDirectories = true; p.canCreateDirectories = true; p.prompt = "Save Here"
            p.message = "Choose a folder for the exported files"
            guard await p.beginSheetModal(for: window) == .OK, let dir = p.url else { throw HostError("cancelled") }
            for f in a["files"] as? [[String: Any]] ?? [] {
                guard let n = f["name"] as? String, let b = f["b64"] as? String, let d = Data(base64Encoded: b) else { continue }
                try d.write(to: dir.appendingPathComponent((n as NSString).lastPathComponent), options: .atomic)
            }
            NSWorkspace.shared.activateFileViewerSelecting([dir])
            return dir.path
        case "pdfImport":
            guard let b64 = a["b64"] as? String, let data = Data(base64Encoded: b64) else { throw HostError("No PDF data.") }
            let scale = a["scale"] as? CGFloat ?? 2
            return ["pages": try await PDFReader.readApart(data, scale: scale)]
        case "pdfFromHtml":
            guard let html = a["html"] as? String else { throw HostError("Nothing to export.") }
            let pages = (a["pages"] as? [[String: Any]] ?? []).map { (CGFloat(($0["w"] as? Double) ?? 800), CGFloat(($0["h"] as? Double) ?? 600)) }
            guard let dest = await savePanel(a["name"] as? String ?? "Design.pdf", in: window) else { throw HostError("cancelled") }
            let data = try await renderer.pagesPDF(html: html, pages: pages)
            try data.write(to: dest, options: .atomic)
            return dest.path
        case "pdfBytes":
            guard let html = a["html"] as? String else { throw HostError("Nothing to export.") }
            let pages = (a["pages"] as? [[String: Any]] ?? []).map { (CGFloat(($0["w"] as? Double) ?? 800), CGFloat(($0["h"] as? Double) ?? 600)) }
            let raw = try await renderer.pagesPDF(html: html, pages: pages)
            return try PDFFinish.apply(raw, a).base64EncodedString()
        case "iccProfile":
            guard let cs = CGColorSpace(name: CGColorSpace.sRGB), let icc = cs.copyICCData() as Data? else { throw HostError("No sRGB profile") }
            return icc.base64EncodedString()
        case "ocr":
            guard let b64 = a["b64"] as? String, let data = Data(base64Encoded: b64) else { throw HostError("No picture") }
            return try await OCR.read(data)
        case "readFile":
            guard let path = a["path"] as? String else { throw HostError("No file") }
            return try Data(contentsOf: URL(fileURLWithPath: path)).base64EncodedString()
        case "fullscreen":
            window.toggleFullScreen(nil)
            return true
        case "htmlToPdf":
            guard let html = a["html"] as? String else { throw HostError("Nothing to export.") }
            // a test script run saves straight into its own output folder, so no save window appears
            let asked = a["name"] as? String ?? "Document.pdf"
            let scripted = scriptOut?.appendingPathComponent(asked)
            let picked: URL?
            if let scripted { picked = scripted } else { picked = await savePanel(asked, in: window) }
            guard let dest = picked else { throw HostError("cancelled") }
            let w = CGFloat((a["w"] as? Double) ?? 816), h = CGFloat((a["h"] as? Double) ?? 1056), m = CGFloat((a["margin"] as? Double) ?? 96)
            _ = try await renderer.printHTML(html: html, paper: (w, h), margin: m, left: sideOf(a, "left"), right: sideOf(a, "right"), saveTo: dest, parent: window)
            Renderer.stampEdges(dest, PageEdges(a), margin: m * 0.75, left: (sideOf(a, "edgeLeft") ?? sideOf(a, "left")).map { $0 * 0.75 }, right: sideOf(a, "right").map { $0 * 0.75 })
            return dest.path
        case "docPreview":
            // A written document exactly as its PDF comes out, as one picture per page (for Page view).
            guard let html = a["html"] as? String else { throw HostError("Nothing to show.") }
            let w = CGFloat((a["w"] as? Double) ?? 816), h = CGFloat((a["h"] as? Double) ?? 1056), m = CGFloat((a["margin"] as? Double) ?? 96)
            let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("EPIC view \(UUID().uuidString).pdf")
            defer { try? FileManager.default.removeItem(at: tmp) }
            guard try await renderer.printHTML(html: html, paper: (w, h), margin: m, left: sideOf(a, "left"), right: sideOf(a, "right"), saveTo: tmp, parent: window) else { throw HostError("Could not lay out the pages.") }
            Renderer.stampEdges(tmp, PageEdges(a), margin: m * 0.75, left: (sideOf(a, "edgeLeft") ?? sideOf(a, "left")).map { $0 * 0.75 }, right: sideOf(a, "right").map { $0 * 0.75 })
            return ["pages": try await PDFReader.readApart(try Data(contentsOf: tmp), scale: a["scale"] as? CGFloat ?? 1.5)]
        case "print":
            guard let html = a["html"] as? String else { throw HostError("Nothing to print.") }
            let first = (a["pages"] as? [[String: Any]])?.first ?? [:]
            let w = CGFloat((first["w"] as? Double) ?? 816), h = CGFloat((first["h"] as? Double) ?? 1056)
            let m = CGFloat((a["margin"] as? Double) ?? 0)
            let edges = PageEdges(a)
            if edges.any || scriptOut != nil {
                // A document with a header, footer or page numbers is made into a PDF first, so those can be written
                // into its margins, and that PDF is what goes to the printer. (A test run saves it and shows nothing.)
                let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("EPIC print \(UUID().uuidString).pdf")
                defer { try? FileManager.default.removeItem(at: tmp) }
                guard try await renderer.printHTML(html: html, paper: (w, h), margin: m, left: sideOf(a, "left"), right: sideOf(a, "right"), saveTo: tmp, parent: window) else { return false }
                Renderer.stampEdges(tmp, edges, margin: m * 0.75, left: (sideOf(a, "edgeLeft") ?? sideOf(a, "left")).map { $0 * 0.75 }, right: sideOf(a, "right").map { $0 * 0.75 })
                return await renderer.printPDF(tmp, saveTo: scriptOut?.appendingPathComponent("print.pdf"), parent: window)
            }
            return try await renderer.printHTML(html: html, paper: (w, h), margin: m, left: sideOf(a, "left"), right: sideOf(a, "right"), saveTo: nil, parent: window)
        case "convertDoc":
            // Old Word (.doc), RTF and OpenDocument → HTML, using the converter built into macOS.
            guard let b64 = a["b64"] as? String, let data = Data(base64Encoded: b64) else { throw HostError("No document data.") }
            let ext = ((a["name"] as? String ?? "file.doc") as NSString).pathExtension.lowercased()
            guard ["doc", "rtf", "odt", "rtfd", "wordml", "webarchive"].contains(ext) else { throw HostError("Can't convert .\(ext) files.") }
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent("epic-\(UUID().uuidString)")
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            defer { try? FileManager.default.removeItem(at: dir) }
            let input = dir.appendingPathComponent("in.\(ext)"), output = dir.appendingPathComponent("out.html")
            try data.write(to: input)
            let p = Process()
            p.executableURL = URL(fileURLWithPath: "/usr/bin/textutil")
            p.arguments = ["-convert", "html", "-output", output.path, input.path]
            // wait without holding up the window (waitUntilExit would freeze it while a long document converts)
            let status: Int32 = try await withCheckedThrowingContinuation { (c: CheckedContinuation<Int32, Error>) in
                p.terminationHandler = { done in c.resume(returning: done.terminationStatus) }
                do { try p.run() } catch { p.terminationHandler = nil; c.resume(throwing: error) }
            }
            guard status == 0, let html = try? String(contentsOf: output, encoding: .utf8) else { throw HostError("That document couldn't be converted. Try saving it as .docx first.") }
            // keep only what's inside <body>, plus the style rules textutil writes for its classes
            let lower = html.lowercased()
            var bodyHTML = html
            if let b = lower.range(of: "<body"), let gt = lower[b.upperBound...].firstIndex(of: ">"), let e = lower.range(of: "</body>") {
                bodyHTML = String(html[html.index(after: gt)..<e.lowerBound])
            }
            var css = ""
            if let s1 = lower.range(of: "<style"), let gt = lower[s1.upperBound...].firstIndex(of: ">"), let s2 = lower.range(of: "</style>") {
                css = String(html[html.index(after: gt)..<s2.lowerBound])
            }
            return inlineClasses(bodyHTML, css: css)
        case "check":
            return Speller.check(a["text"] as? String ?? "")
        case "webSearch":
            // a window of its own for looking things up; a test run never opens one
            if let dir = scriptOut {
                if a["probe"] as? Bool == true { return await searchWindow.probe(query: a["query"] as? String ?? "", engine: a["engine"] as? String ?? "", outDir: dir) }
                return ["skipped": true]
            }
            searchWindow.owner = self
            searchWindow.open(query: a["query"] as? String ?? "", engine: a["engine"] as? String ?? "")
            return ["opened": true]
        case "snap":
            // a picture of one part of the window, exactly as it is drawn (for "snip and copy")
            let cfg = WKSnapshotConfiguration()
            let x = a["x"] as? Double ?? 0, y = a["y"] as? Double ?? 0, w = a["w"] as? Double ?? 0, h = a["h"] as? Double ?? 0
            guard w >= 2, h >= 2 else { throw HostError("Nothing to capture") }
            cfg.rect = CGRect(x: x, y: y, width: w, height: h)
            cfg.snapshotWidth = NSNumber(value: w * min(3, max(1, a["scale"] as? Double ?? 2)))
            let img: NSImage = try await withCheckedThrowingContinuation { c in
                web.takeSnapshot(with: cfg) { image, err in if let image { c.resume(returning: image) } else { c.resume(throwing: err ?? HostError("Could not capture")) } }
            }
            guard let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) else { throw HostError("Could not capture") }
            return ["image": "data:image/png;base64," + png.base64EncodedString(), "w": rep.pixelsWide, "h": rep.pixelsHigh]
        case "copyImage":
            // put a picture on the clipboard, ready to paste into any app
            guard let b64 = a["b64"] as? String, let data = Data(base64Encoded: b64), let img = NSImage(data: data) else { throw HostError("Not a picture") }
            if scriptOut != nil { return ["skipped": true] }
            let pb = NSPasteboard.general
            pb.clearContents()
            pb.writeObjects([img])
            return ["copied": true]
        case "checkMany":
            // one paragraph at a time, letting everything else (typing, saving, exporting) take its turn in between
            var lists: [[[String: Any]]] = []
            for text in (a["texts"] as? [String]) ?? [] { lists.append(Speller.check(text)); await Task.yield() }
            return lists
        case "fonts":
            return NSFontManager.shared.availableFontFamilies.filter { !$0.hasPrefix(".") }
        case "runScript":
            runScript(nil)
            return nil
        case "title":
            window.title = a["title"] as? String ?? "EPIC PDF"
            // the dot in the red close button and the file's own icon in the title bar, as in any document app
            window.isDocumentEdited = a["edited"] as? Bool ?? false
            let path = a["path"] as? String ?? ""
            window.representedURL = path.isEmpty ? nil : URL(fileURLWithPath: path)
            return nil
        case "look":
            // the editor's background and whether it is a night look: the window frame follows, and the next
            // start opens in these colours (a test run changes nothing that is remembered)
            let dark = a["dark"] as? Bool ?? true
            if let c = Look.parse(a["bg"] as? String) {
                if !isTest { Look.save(a["bg"] as? String ?? "", dark: dark) }
                window.backgroundColor = c
                web.underPageBackgroundColor = c
            }
            window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
            return nil
        case "systemDark":
            // the Mac's own setting, not this window's (the window takes the editor's look)
            return UserDefaults.standard.string(forKey: "AppleInterfaceStyle") == "Dark"
        case "ready":
            if let pane { reveal(pane) }
            return nil
        default:
            throw HostError("Unknown command \(cmd)")
        }
    }

    // MARK: menus
    /// File > Run Script…: pick a .js file; what it writes goes to an "out" folder beside it.
    @objc func runScript(_ sender: Any?) {
        let p = NSOpenPanel()
        p.allowedContentTypes = [.javaScript]
        p.message = "Choose a script (.js) to run on EPIC PDF"
        p.prompt = "Run"
        guard let pane = front else { return }
        let window = pane.window, web = pane.web
        p.beginSheetModal(for: window) { [self] r in
            guard r == .OK, let url = p.url, let src = try? String(contentsOf: url, encoding: .utf8) else { return }
            let out = url.deletingLastPathComponent().appendingPathComponent("out")
            scriptBridge.outDir = out
            scriptBridge.echo = false
            let name = url.lastPathComponent
            web.callAsyncJavaScript(epicScriptBody(src, report: true), arguments: ["args": [String: String](), "name": name], in: nil, in: .page) { result in
                if case .success(let v) = result, let d = v as? [String: Any], let w = d["written"] as? [String], !w.isEmpty { NSWorkspace.shared.open(out) }
            }
        }
    }
    @objc func menuCommand(_ sender: NSMenuItem) {
        guard let c = sender.representedObject as? String else { return }
        front?.web.evaluateJavaScript("EpicCommand('\(c)')", completionHandler: nil)
    }
    @objc func toggleFilesInWindows(_ sender: NSMenuItem) {
        let on = !UserDefaults.standard.bool(forKey: "EpicFilesInWindows")
        UserDefaults.standard.set(on, forKey: "EpicFilesInWindows")
        sender.state = on ? .on : .off
    }

    private func buildMenu() {
        let main = NSMenu()
        func sub(_ title: String, _ items: [NSMenuItem]) {
            let m = NSMenu(title: title)
            items.forEach { m.addItem($0) }
            let top = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            top.submenu = m
            main.addItem(top)
        }
        func item(_ t: String, _ sel: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = [.command]) -> NSMenuItem {
            let i = NSMenuItem(title: t, action: sel, keyEquivalent: key)
            i.keyEquivalentModifierMask = mods
            return i
        }
        func cmd(_ t: String, _ c: String) -> NSMenuItem {
            let i = NSMenuItem(title: t, action: #selector(menuCommand(_:)), keyEquivalent: "")
            i.representedObject = c
            i.target = self
            return i
        }
        sub("EPIC PDF", [
            item("About EPIC PDF", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(),
            item("Hide EPIC PDF", #selector(NSApplication.hide(_:)), "h"),
            item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item("Show All", #selector(NSApplication.unhideAllApplications(_:))), .separator(),
            item("Quit EPIC PDF", #selector(NSApplication.terminate(_:)), "q"),
        ])
        sub("File", [cmd("New…  (⌘N)", "new"), cmd("Open…  (⌘O)", "open"), .separator(), cmd("My Designs…", "mine"), .separator(), cmd("Save  (⌘S)", "save"), cmd("Save As…  (⇧⌘S)", "saveAs"), cmd("Save to the Desktop", "saveDesktop"), .separator(), cmd("Export…  (⌘E)", "export"), cmd("Print…  (⌘P)", "print"), .separator(), item("Run Script…", #selector(runScript(_:)), "r", [.command, .option])])
        sub("Edit", [
            item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), .separator(),
            item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"), item("Paste", #selector(NSText.paste(_:)), "v"), item("Paste Without Formatting", #selector(NSTextView.pasteAsPlainText(_:)), "v", [.command, .shift]),
            item("Select All", #selector(NSText.selectAll(_:)), "a"), .separator(),
            item("Spelling and Grammar…", #selector(NSText.showGuessPanel(_:)), ":"),
            item("Emoji & Symbols", #selector(NSApplication.orderFrontCharacterPalette(_:)), " ", [.command, .control]),
        ])
        sub("View", [cmd("Present Slideshow", "present"), item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        let files = NSMenuItem(title: "Open Files in New Windows", action: #selector(toggleFilesInWindows(_:)), keyEquivalent: "")
        files.target = self
        files.state = UserDefaults.standard.bool(forKey: "EpicFilesInWindows") ? .on : .off
        sub("Window", [item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Zoom", #selector(NSWindow.performZoom(_:))), .separator(),
                       cmd("New Window", "newWindow"), cmd("Move Tab to New Window", "moveTab"), cmd("Every Tab in Its Own Window", "spread"), cmd("Bring All Windows Together", "gather"),
                       files, .separator(), item("Bring All to Front", #selector(NSApplication.arrangeInFront(_:)))])
        NSApp.windowsMenu = main.items.last?.submenu   // the system lists the open windows at the end of this menu
        NSApp.mainMenu = main
    }
}


/// textutil writes formatting as CSS classes (p.p1, span.s1 …); copy them onto the elements as style="".
func inlineClasses(_ html: String, css: String) -> String {
    var rules: [String: String] = [:]
    let re = try! NSRegularExpression(pattern: "([a-z0-9]+)\\.([a-z0-9]+)\\s*\\{([^}]*)\\}", options: [.caseInsensitive])
    for m in re.matches(in: css, range: NSRange(css.startIndex..., in: css)) {
        let cls = String(css[Range(m.range(at: 2), in: css)!]), body = String(css[Range(m.range(at: 3), in: css)!])
        rules[cls, default: ""] += body.trimmingCharacters(in: .whitespacesAndNewlines) + ";"
    }
    let tag = try! NSRegularExpression(pattern: "class=\"([a-z0-9]+)\"", options: [.caseInsensitive])
    var out = html
    for m in tag.matches(in: html, range: NSRange(html.startIndex..., in: html)).reversed() {
        let cls = String(html[Range(m.range(at: 1), in: html)!])
        let style = (rules[cls] ?? "").replacingOccurrences(of: "\"", with: "'")
        out.replaceSubrange(Range(m.range, in: out)!, with: style.isEmpty ? "" : "style=\"\(style)\"")
    }
    return out
}

// MARK: - Command-line helpers (used by build.sh)

func makeIcon(into dir: URL) {
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    for (size, scale) in [(16, 1), (16, 2), (32, 1), (32, 2), (128, 1), (128, 2), (256, 1), (256, 2), (512, 1), (512, 2)] {
        let px = size * scale
        let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
                                   isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        let s = CGFloat(px) / 1024, big = px >= 96, tiny = px <= 32, least = px <= 16
        let P = { (x: CGFloat, y: CGFloat) in NSPoint(x: x * s, y: (1024 - y) * s) }
        let rgb = { (r: CGFloat, g: CGFloat, b: CGFloat) in NSColor(red: r / 255, green: g / 255, blue: b / 255, alpha: 1) }
        let gold = rgb(240, 196, 96), goldDeep = rgb(201, 146, 52), cream = rgb(250, 243, 226)
        // EPIC PDF mark (2.6): a red lacquer tile in a gold frame with key-fret corners, a cream page with a folded
        // corner, and on the page a red seal that carries the "E" made of bars. Drawn here; no characters, no fonts.
        let tile = NSBezierPath(roundedRect: NSRect(x: 100 * s, y: 100 * s, width: 824 * s, height: 824 * s), xRadius: 190 * s, yRadius: 190 * s)
        NSGradient(colors: [rgb(118, 10, 24), rgb(176, 18, 38), rgb(214, 36, 52)], atLocations: [0, 0.6, 1], colorSpace: .deviceRGB)!.draw(in: tile, angle: 90)
        // a soft sheen across the top, like light on lacquer
        NSGraphicsContext.saveGraphicsState(); tile.addClip()
        NSGradient(colors: [NSColor(white: 1, alpha: 0.16), NSColor(white: 1, alpha: 0)])!.draw(in: NSRect(x: 100 * s, y: 600 * s, width: 824 * s, height: 324 * s), angle: 90 + 180)
        NSGraphicsContext.restoreGraphicsState()
        // gold frame: a strong line, and at large sizes a thin second line inside it
        let f1 = NSBezierPath(roundedRect: NSRect(x: 140 * s, y: 140 * s, width: 744 * s, height: 744 * s), xRadius: 154 * s, yRadius: 154 * s)
        f1.lineWidth = max(1, (tiny ? 22 : 14) * s); gold.setStroke(); if !least { f1.stroke() }
        if big {
            let f2 = NSBezierPath(roundedRect: NSRect(x: 166 * s, y: 166 * s, width: 692 * s, height: 692 * s), xRadius: 130 * s, yRadius: 130 * s)
            f2.lineWidth = 5 * s; goldDeep.setStroke(); f2.stroke()
            // key-fret hooks in the four corners (the same hook the app's panels use), turned to face each corner
            for (cx, cy, fx, fy) in [(198.0, 198.0, 1.0, 1.0), (826.0, 198.0, -1.0, 1.0), (198.0, 826.0, 1.0, -1.0), (826.0, 826.0, -1.0, -1.0)] as [(CGFloat, CGFloat, CGFloat, CGFloat)] {
                let u: CGFloat = 3.7
                let Q = { (x: CGFloat, y: CGFloat) in P(cx + fx * (x - 1.5) * u, cy + fy * (y - 1.5) * u) }
                let h = NSBezierPath()
                h.move(to: Q(1.5, 22)); h.line(to: Q(1.5, 1.5)); h.line(to: Q(22, 1.5))
                h.move(to: Q(7, 17)); h.line(to: Q(7, 7)); h.line(to: Q(17, 7))
                h.move(to: Q(12.5, 12.5)); h.line(to: Q(12.5, 12.5))
                h.lineWidth = 10 * s; h.lineCapStyle = .square; h.lineJoinStyle = .miter; gold.setStroke(); h.stroke()
            }
        }
        // the page, with a soft shadow under it; at the smallest size the page and seal are drawn larger so they still read
        NSGraphicsContext.saveGraphicsState()
        if least { let z = NSAffineTransform(); z.translateX(by: 512 * s, yBy: 512 * s); z.scale(by: 1.22); z.translateX(by: -512 * s, yBy: -512 * s); z.concat() }
        let page = NSBezierPath()
        page.move(to: P(292, 236)); page.line(to: P(638, 236)); page.line(to: P(732, 330)); page.line(to: P(732, 792)); page.line(to: P(292, 792)); page.close()
        NSGraphicsContext.saveGraphicsState()
        let sh = NSShadow(); sh.shadowColor = NSColor(red: 0.2, green: 0, blue: 0.03, alpha: 0.55); sh.shadowBlurRadius = 30 * s; sh.shadowOffset = NSSize(width: 0, height: -12 * s); sh.set()
        cream.setFill(); page.fill()
        NSGraphicsContext.restoreGraphicsState()
        NSGradient(colors: [rgb(255, 251, 240), cream])!.draw(in: page, angle: -90)
        let fold = NSBezierPath()
        fold.move(to: P(638, 236)); fold.line(to: P(638, 330)); fold.line(to: P(732, 330)); fold.close()
        rgb(224, 204, 160).setFill(); fold.fill()
        // the seal: a red square stamped a little crooked, with the cream "E" inside
        NSGraphicsContext.saveGraphicsState()
        let t = NSAffineTransform(); t.translateX(by: 512 * s, yBy: (1024 - 548) * s); t.rotate(byDegrees: 4); t.translateX(by: -512 * s, yBy: -(1024 - 548) * s); t.concat()
        let seal = NSBezierPath(roundedRect: NSRect(x: 352 * s, y: (1024 - 708) * s, width: 320 * s, height: 320 * s), xRadius: 26 * s, yRadius: 26 * s)
        NSGradient(colors: [rgb(226, 46, 52), rgb(184, 20, 36)])!.draw(in: seal, angle: -60)
        if !tiny {
            let inner = NSBezierPath(roundedRect: NSRect(x: 376 * s, y: (1024 - 684) * s, width: 272 * s, height: 272 * s), xRadius: 12 * s, yRadius: 12 * s)
            inner.lineWidth = 7 * s; cream.withAlphaComponent(0.85).setStroke(); inner.stroke()
        }
        for (x0, y0, x1, y1) in [(430.0, 430.0, 486.0, 666.0), (430.0, 430.0, 604.0, 480.0), (430.0, 524.0, 576.0, 572.0), (430.0, 616.0, 612.0, 666.0)] as [(CGFloat, CGFloat, CGFloat, CGFloat)] {
            let r = NSBezierPath(roundedRect: NSRect(x: x0 * s, y: (1024 - y1) * s, width: (x1 - x0) * s, height: (y1 - y0) * s), xRadius: 8 * s, yRadius: 8 * s)
            cream.setFill(); r.fill()
        }
        NSGraphicsContext.restoreGraphicsState()
        NSGraphicsContext.restoreGraphicsState()
        NSGraphicsContext.restoreGraphicsState()
        let name = scale == 1 ? "icon_\(size)x\(size).png" : "icon_\(size)x\(size)@2x.png"
        try? rep.representation(using: .png, properties: [:])?.write(to: dir.appendingPathComponent(name))
    }
}

func selfTest() {
    // 1. make a small PDF with real text and read it back
    let data = NSMutableData()
    var box = CGRect(x: 0, y: 0, width: 612, height: 792)
    let consumer = CGDataConsumer(data: data as CFMutableData)!
    let ctx = CGContext(consumer: consumer, mediaBox: &box, nil)!
    ctx.beginPDFPage(nil)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
    ("Quarterly Report" as NSString).draw(at: NSPoint(x: 72, y: 700), withAttributes: [.font: NSFont.boldSystemFont(ofSize: 28)])
    ("Sales grew by twelve percent this spring." as NSString).draw(at: NSPoint(x: 72, y: 650), withAttributes: [.font: NSFont(name: "Georgia", size: 14)!, .foregroundColor: NSColor.red])
    NSGraphicsContext.restoreGraphicsState()
    ctx.endPDFPage()
    ctx.closePDF()
    do {
        let pages = try PDFReader.read(data as Data, scale: 1)
        let lines = pages.first?["lines"] as? [[String: Any]] ?? []
        print("PDF pages: \(pages.count), text lines: \(lines.count)")
        for l in lines { print("  •", l["text"] ?? "", "| font:", l["font"] ?? "", "| size:", String(format: "%.1f", (l["size"] as? CGFloat) ?? 0), "| colour:", l["color"] ?? "") }
        print("Page image bytes:", ((pages.first?["image"] as? String)?.count ?? 0))
    } catch { print("PDF FAILED:", error) }
    // quitting never cuts off a save: a running call or a recent sign of life waits; only a silent page is given up
    // on, and one with unsaved work is never given up on without asking
    let quitCases: [(Int, TimeInterval, Bool, QuitWait.Step)] = [
        (1, 60, false, .wait), (1, 600, true, .wait), (0, 2, true, .wait), (0, 7.9, false, .wait),
        (0, 8, false, .moveOn), (0, 30, true, .ask), (2, 0, true, .wait)]
    let quitWrong = quitCases.filter { QuitWait.step(callsRunning: $0.0, silentFor: $0.1, edited: $0.2) != $0.3 }
    print(quitWrong.isEmpty ? "QUIT WAIT: ok (\(quitCases.count) cases)" : "QUIT WAIT FAILED: \(quitWrong.map { "\($0.0) calls, \($0.1) s, edited \($0.2)" })")
    // the page may have files written only where the person chose them, or inside EPIC PDF's own folders
    do {
        let own = ["/Users/x/Documents/EPIC PDF", "/Users/x/Library/Application Support/EPIC PDF"]
        let picked: Set<String> = [WriteGate.clean("/Users/x/Work/Report.epic")]
        let ok = WriteGate.mayWrite("/Users/x/Work/Report.epic", picked: picked, own: own)
            && WriteGate.mayWrite("/Users/x/Documents/EPIC PDF/New.epic", picked: picked, own: own)
            && WriteGate.mayWrite("/Users/x/Library/Application Support/EPIC PDF/copies/a.json", picked: picked, own: own)
            && WriteGate.mayFill("/Users/x/Documents/EPIC PDF", own: own)
        let refused = [WriteGate.mayWrite("/Users/x/Work/Other.epic", picked: picked, own: own),
                       WriteGate.mayWrite("/Users/x/Documents/EPIC PDF/../Secrets.txt", picked: picked, own: own),
                       WriteGate.mayWrite("/Users/x/Documents/EPIC PDF 2/a.epic", picked: picked, own: own),
                       WriteGate.mayWrite("/Users/x/Documents/EPIC PDF", picked: picked, own: own),
                       WriteGate.mayWrite("Report.epic", picked: picked, own: own),
                       WriteGate.mayWrite("/Users/x/.zshrc", picked: picked, own: own),
                       WriteGate.mayFill("/Users/x/Desktop", own: own),
                       WriteGate.mayFill("/Users/x/Documents", own: own)]
        // real links inside an own folder that lead out of it: a folder link (to a new file and through ".."), a file link
        let fm = FileManager.default, t = WriteGate.clean(fm.temporaryDirectory.path) + "/epic-gate-\(UUID().uuidString)"
        let mine = t + "/EPIC PDF", work = t + "/Work"
        try? fm.createDirectory(atPath: mine, withIntermediateDirectories: true); try? fm.createDirectory(atPath: work + "/deep", withIntermediateDirectories: true)
        fm.createFile(atPath: work + "/Secret.txt", contents: Data([1]))
        try? fm.createSymbolicLink(atPath: mine + "/out", withDestinationPath: work)
        try? fm.createSymbolicLink(atPath: mine + "/deep", withDestinationPath: work + "/deep")
        try? fm.createSymbolicLink(atPath: mine + "/notes.epic", withDestinationPath: work + "/Secret.txt")
        let linksOut = [WriteGate.mayWrite(mine + "/out/New.epic", picked: [], own: [mine]),
                        WriteGate.mayWrite(mine + "/out/Secret.txt", picked: [], own: [mine]),
                        WriteGate.mayWrite(mine + "/deep/../x.epic", picked: [], own: [mine]),
                        WriteGate.mayWrite(mine + "/notes.epic", picked: [], own: [mine]),
                        WriteGate.mayWrite(mine + "/new/../x.epic", picked: [], own: [mine]),
                        WriteGate.mayFill(mine + "/out", own: [mine])]
        let linkInside = WriteGate.mayWrite(mine + "/New.epic", picked: [], own: [mine])
        try? fm.removeItem(atPath: t)
        print(ok && !refused.contains(true) && !linksOut.contains(true) && linkInside ? "WRITE GATE: ok"
              : "WRITE GATE FAILED: allowed \(ok) \(linkInside), refused \(refused), links out \(linksOut)")
    }
    // 2. system spelling & grammar
    let found = Speller.check("This sentense has a speling mistake and they was late.")
    print("Spell/grammar findings:", found.map { "\($0["kind"]!) @\($0["start"]!) → \(($0["guesses"] as? [String])?.first ?? "")" })
    print("Installed font families:", NSFontManager.shared.availableFontFamilies.count)
    // 3. old-format document conversion (textutil)
    let rtf = "{\\rtf1\\ansi{\\fonttbl\\f0 Georgia;}\\f0\\fs32 \\b Old Document\\b0\\par\\fs24 Some \\i italic\\i0  text.\\par}"
    let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("kc-test.rtf")
    try? rtf.write(to: tmp, atomically: true, encoding: .utf8)
    let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/textutil")
    p.arguments = ["-convert", "html", "-stdout", tmp.path]
    let pipe = Pipe(); p.standardOutput = pipe
    try? p.run(); p.waitUntilExit()
    let html = String(data: pipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
    print("RTF → HTML:", html.contains("Old Document") && html.contains("italic") ? "ok" : "FAILED")
    // 5. finishing a PDF: info, nested bookmarks, password + permissions
    do {
        let raw = data as Data
        let out = try PDFFinish.apply(raw, ["meta": ["title": "Finished", "author": "EPIC"], "outline": [["title": "One", "page": 0, "level": 0], ["title": "Inner", "page": 0, "level": 1]], "userPassword": "pw", "permissions": ["copy": false]])
        let plainOut = try PDFFinish.apply(raw, ["outline": [["title": "One", "page": 0, "level": 0]]])
        print("outline without password:", PDFDocument(data: plainOut)?.outlineRoot?.numberOfChildren ?? -1)
        let d = PDFDocument(data: out)!
        let unlocked = d.unlock(withPassword: "pw")
        print("PDF finish:", d.isEncrypted && unlocked && d.outlineRoot?.child(at: 0)?.numberOfChildren == 1 && !d.allowsCopying ? "ok" : "FAILED")
    } catch { print("PDF finish: FAILED", error) }
    // 6. OCR on a picture of printed words
    let img = NSImage(size: NSSize(width: 900, height: 200))
    img.lockFocus(); NSColor.white.setFill(); NSRect(x: 0, y: 0, width: 900, height: 200).fill()
    ("Recognise this sentence please" as NSString).draw(at: NSPoint(x: 30, y: 80), withAttributes: [.font: NSFont.systemFont(ofSize: 48)])
    img.unlockFocus()
    if let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) {
        let sem = DispatchSemaphore(value: 0)
        Task.detached { let r = (try? await OCR.read(png)) ?? []; print("OCR:", r.map { $0["text"] as? String ?? "" }.joined(separator: " ")); sem.signal() }
        sem.wait()
    }
}

// MARK: - Start

let args = CommandLine.arguments
if args.count > 3, args[1] == "--cutout" {
    // The subject finder run apart from the app (Cutout.runApart): picture file in, cut-out PNG out, then this ends.
    do {
        try Cutout.run(try Data(contentsOf: URL(fileURLWithPath: args[2]))).write(to: URL(fileURLWithPath: args[3]))
        exit(0)
    } catch let e as HostError {
        try? e.localizedDescription.write(to: URL(fileURLWithPath: args[2]).deletingLastPathComponent().appendingPathComponent("why"), atomically: true, encoding: .utf8)
        exit(3)
    } catch { exit(1) }
}
if args.count > 4, args[1] == "--pdfread" {
    // The PDF reader run apart from the app (PDFReader.readApart): PDF file in, pages as JSON out, then this ends.
    do {
        let pages = try PDFReader.read(try Data(contentsOf: URL(fileURLWithPath: args[2])), scale: CGFloat(Double(args[4]) ?? 2))
        try JSONSerialization.data(withJSONObject: pages).write(to: URL(fileURLWithPath: args[3]))
        exit(0)
    } catch let e as HostError {
        try? e.localizedDescription.write(to: URL(fileURLWithPath: args[2]).deletingLastPathComponent().appendingPathComponent("why"), atomically: true, encoding: .utf8)
        exit(3)
    } catch { exit(1) }
}
if args.count > 2, args[1] == "--make-icon" {
    makeIcon(into: URL(fileURLWithPath: args[2]))
    exit(0)
}
if args.count > 3, args[1] == "--host" {
    // Test hook: run one desktop command on a file and print the JSON the editor would receive.
    let cmd = args[2], file = URL(fileURLWithPath: args[3])
    MainActor.assumeIsolated {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        Task { @MainActor in
            let d = AppDelegate()
            let b64 = (try? Data(contentsOf: file))?.base64EncodedString() ?? ""
            do {
                var a: [String: Any] = ["b64": b64, "name": file.lastPathComponent, "scale": 1.0]
                for extra in args.dropFirst(4) { if let eq = extra.firstIndex(of: "=") { a[String(extra[..<eq])] = String(extra[extra.index(after: eq)...]) } }   // key=value
                let r = try await d.handle(cmd, a)
                let json = try JSONSerialization.data(withJSONObject: ["data": r ?? NSNull()], options: [.fragmentsAllowed])
                FileHandle.standardOutput.write(json)
            } catch { FileHandle.standardError.write("FAILED: \(error)\n".data(using: .utf8)!) }
            exit(0)
        }
        app.run()
    }
}
// --script <file.js> [--out <folder>] [key=value ...]: run a script with no window (see web/js/script.js)
if args.count > 2, args[1] == "--script" {
    let script = URL(fileURLWithPath: args[2])
    var out = script.deletingLastPathComponent().appendingPathComponent("out")
    var kv: [String: String] = [:]
    var i = 3
    while i < args.count {
        if args[i] == "--out", i + 1 < args.count { out = URL(fileURLWithPath: args[i + 1]); i += 2; continue }
        if let eq = args[i].firstIndex(of: "=") { kv[String(args[i][..<eq])] = String(args[i][args[i].index(after: eq)...]) }
        i += 1
    }
    MainActor.assumeIsolated {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        DispatchQueue.main.asyncAfter(deadline: .now() + 600) { print("SCRIPT FAILED: still running after 10 minutes"); exit(2) }
        Task { @MainActor in
            let code = await ScriptRunner().run(script: script, out: out, args: kv)
            exit(code)
        }
        app.run()
    }
}
if args.count > 2, args[1] == "--selftest-render" {
    // Renders a two-page design (different sizes) and a long document to PDF, then reports what came out.
    let out = URL(fileURLWithPath: args[2])
    MainActor.assumeIsolated {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        Task { @MainActor in
            let r = Renderer()
            let svg1 = "<svg xmlns='http://www.w3.org/2000/svg' width='600' height='400'><rect width='600' height='400' fill='#7c5cff'/><text x='40' y='200' font-size='48' fill='#fff' font-family='Georgia'>Vector page one</text></svg>"
            let svg2 = "<svg xmlns='http://www.w3.org/2000/svg' width='400' height='700'><rect width='400' height='700' fill='#22c5d8'/><text x='30' y='300' font-size='36' font-family='Avenir Next'>Page two</text></svg>"
            let html = "<!DOCTYPE html><html><head><style>html,body{margin:0}.pg{overflow:hidden}.pg svg{display:block}</style></head><body><div class='pg' style='width:600px;height:400px'>\(svg1)</div><div class='pg' style='width:400px;height:700px'>\(svg2)</div></body></html>"
            do {
                let data = try await r.pagesPDF(html: html, pages: [(600, 400), (400, 700)])
                try data.write(to: out.appendingPathComponent("design.pdf"))
                let d = PDFDocument(data: data)!
                print("Design PDF pages:", d.pageCount, (0..<d.pageCount).map { d.page(at: $0)!.bounds(for: .mediaBox).size }, "text:", d.string?.replacingOccurrences(of: "\n", with: " | ") ?? "")
                let paras = (1...60).map { "<p>Paragraph \($0) of a long document that should flow across several printed pages.</p>" }.joined()
                let doc = "<!DOCTYPE html><html><head><style>body{margin:0;font:12pt Georgia}</style></head><body><h1>Long document</h1>\(paras)</body></html>"
                _ = try await r.printHTML(html: doc, paper: (816, 1056), margin: 96, saveTo: out.appendingPathComponent("doc.pdf"), parent: NSWindow())
                try await Task.sleep(nanoseconds: 500_000_000)
                let dd = PDFDocument(url: out.appendingPathComponent("doc.pdf"))
                print("Document PDF pages:", dd?.pageCount ?? -1, dd?.page(at: 0)?.bounds(for: .mediaBox).size ?? .zero)
            } catch { print("RENDER FAILED:", error) }
            exit(0)
        }
        app.run()
    }
}
// --pdfinfo <file> [password]: what PDFKit sees in a PDF (used to check EPIC's own PDF writer)
if args.count > 2, args[1] == "--pdfinfo" {
    guard let d = PDFDocument(url: URL(fileURLWithPath: args[2])) else { print("UNREADABLE"); exit(1) }
    print("encrypted:", d.isEncrypted, "locked:", d.isLocked)
    if d.isLocked, args.count > 3 { print("unlock:", d.unlock(withPassword: args[3])) }
    print("pages:", d.pageCount, "copy allowed:", d.allowsCopying, "print allowed:", d.allowsPrinting)
    print("title:", d.documentAttributes?[PDFDocumentAttribute.titleAttribute] ?? "-")
    if let o = d.outlineRoot { print("bookmarks:", o.numberOfChildren, (0..<o.numberOfChildren).compactMap { o.child(at: $0)?.label }, "nested under first:", o.child(at: 0)?.numberOfChildren ?? 0) }
    for i in 0..<min(d.pageCount, 3) { if let p = d.page(at: i) { print("page \(i + 1) size:", p.bounds(for: .mediaBox).size, "links:", p.annotations.filter { $0.type == "Link" }.count) } }
    exit(0)
}
// --qrcheck <file of 0/1 rows>: draw the matrix and read it back with Core Image's QR reader
if args.count > 2, args[1] == "--qrcheck" {
    let rows = ((try? String(contentsOfFile: args[2], encoding: .utf8)) ?? "").split(separator: "\n").map { Array($0) }
    let n = rows.count, s = 8, q = 4, size = (n + q * 2) * s
    let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
    ctx.setFillColor(gray: 1, alpha: 1); ctx.fill(CGRect(x: 0, y: 0, width: size, height: size)); ctx.setFillColor(gray: 0, alpha: 1)
    for (y, r) in rows.enumerated() { for (x, c) in r.enumerated() where c == "1" { ctx.fill(CGRect(x: (x + q) * s, y: size - (y + q + 1) * s, width: s, height: s)) } }
    let det = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])!
    let found = det.features(in: CIImage(cgImage: ctx.makeImage()!)).compactMap { ($0 as? CIQRCodeFeature)?.messageString }
    print(found.first ?? "NOT READ")
    exit(found.isEmpty ? 1 : 0)
}
if args.contains("--windows-test"), let i = args.firstIndex(of: "--restart"), i + 1 < args.count, args[i + 1] == "clean" {
    // the restart check tidies up after itself: its own storage and its own settings list go (never the owner's)
    _ = NSApplication.shared
    UserDefaults().removePersistentDomain(forName: AppDelegate.restartSuite)
    var done = false, gone = "storage removed"
    if #available(macOS 14.0, *) {
        MainActor.assumeIsolated {
            // (a throw-away page first: the web engine must be running before it can be asked to remove a storage)
            let c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent()
            let warm = WKWebView(frame: .zero, configuration: c)
            WKWebsiteDataStore.remove(forIdentifier: AppDelegate.restartStore) { e in _ = warm; if let e { gone = "storage NOT removed: \(e.localizedDescription)" }; done = true }
        }
        let until = Date().addingTimeInterval(15)
        while !done && Date() < until { RunLoop.main.run(until: Date().addingTimeInterval(0.1)) }
        if !done { gone = "storage NOT removed (no answer)" }
    }
    print("RESTART CLEAN: " + gone)
    fflush(stdout)
    _exit(0)
}
if args.contains("--selftest") {
    _ = NSApplication.shared
    selfTest()
    exit(0)
}
MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = AppDelegate()
    app.delegate = delegate
    app.setActivationPolicy(CommandLine.arguments.contains("--windows-test") ? .accessory : .regular)   // the windows self-test stays out of the Dock
    app.run()
}
