// EPIC PDF — editing together over the person's own network.
// A small web server that runs only while a document is being shared. It hands out the editor's own files, lets a
// guest's browser ask to join, and passes messages between the guests and the editor window that shares. It never
// reads the messages: who is let in, who may edit and what the document is are decided in web/js/share.js.
//
// What a guest's browser asks for:
//   GET  /…      the editor's files (the web folder, nothing else on this Mac)
//   POST /join   {"key", "name"}  ->  {"id", "token"}; the key is the end of the link
//   GET  /live   messages for this guest, one JSON text per line, for as long as it stays open
//   POST /up     one message from this guest
// /live and /up need the guest's token in the X-Epic-Guest header (a page of another site cannot send that).

import Foundation
import Network

final class ShareServer: @unchecked Sendable {
    /// kind: "join" (text = the name given), "live", "gone", "left", "msg" (text = the message), "stopped".
    typealias Event = (_ kind: String, _ id: String, _ text: String) -> Void

    private final class Wire {
        let conn: NWConnection
        var buf = Data()
        var guest: String?                     // set while this is a guest's open /live stream
        var waiting = 0                        // bytes handed over and not sent yet
        var answered = false
        let since = Date()
        init(_ c: NWConnection) { conn = c }
    }
    private struct Guest { let token: String; var admitted = false; var live: Wire?; var seen = Date() }
    private struct Request { let method: String, path: String; let head: [String: String]; let body: Data }

    static let maxGuests = 12, maxWires = 96
    static let maxHead = 16 * 1024, maxSmall = 4 * 1024, maxBody = 48 * 1024 * 1024, maxWaiting = 96 * 1024 * 1024

    let key: String
    private let root: URL
    private let event: Event
    private let q = DispatchQueue(label: "epic.share")
    private var listener: NWListener?
    private var wires: [ObjectIdentifier: Wire] = [:]
    private var guests: [String: Guest] = [:]
    private var tick: DispatchSourceTimer?
    private var wrong: [Date] = []             // recent joins with a wrong key
    private var nextId = 1
    private var activity: NSObjectProtocol?
    private var over = false
    private var told = false                   // start() has its answer

    init(root: URL, event: @escaping Event) {
        self.root = root.standardizedFileURL
        self.event = event
        key = Self.random("abcdefghjkmnpqrstuvwxyz23456789", 12)
    }

    /// `n` letters picked with the system's secure random numbers.
    private static func random(_ from: String, _ n: Int) -> String {
        let set = Array(from)
        var g = SystemRandomNumberGenerator()
        return String((0..<n).map { _ in set[Int.random(in: 0..<set.count, using: &g)] })
    }

    // MARK: starting and stopping

    func start() async throws -> UInt16 {
        let p = NWParameters.tcp
        p.prohibitedInterfaceTypes = [.cellular]
        p.includePeerToPeer = false
        let l = try NWListener(using: p, on: .any)
        l.newConnectionHandler = { [weak self] c in self?.accept(c) }
        let port: UInt16 = try await withCheckedThrowingContinuation { c in
            l.stateUpdateHandler = { [self] s in   // let go of when the listener is cancelled
                switch s {
                case .ready:
                    if !told { told = true; c.resume(returning: l.port?.rawValue ?? 0) }
                case .failed(let e):
                    if !told { told = true; c.resume(throwing: e) } else { finish(tell: true) }
                case .cancelled:
                    if !told { told = true; c.resume(throwing: CancellationError()) }
                    l.stateUpdateHandler = nil
                default: break
                }
            }
            l.start(queue: q)
        }
        q.sync {
            guard !over else { l.cancel(); return }
            listener = l
            // a window behind others must keep passing messages on, and the Mac must not doze off with guests in it
            activity = ProcessInfo.processInfo.beginActivity(options: .userInitiated, reason: "Sharing a document")
            let t = DispatchSource.makeTimerSource(queue: q)
            t.schedule(deadline: .now() + 10, repeating: 10, leeway: .seconds(1))
            t.setEventHandler { [weak self] in self?.look() }
            t.resume()
            tick = t
        }
        return port
    }

    func stop() { q.async { self.finish(tell: false) } }

    private func finish(tell: Bool) {
        guard !over else { return }
        over = true
        tick?.cancel(); tick = nil
        listener?.cancel(); listener = nil
        for w in wires.values {
            // a stream's guest is told that sharing ended; then every connection goes
            if w.guest != nil { w.conn.send(content: Data("{\"k\":\"over\"}\n".utf8), completion: .contentProcessed { _ in w.conn.cancel() }) }
            else { w.conn.cancel() }
        }
        wires.removeAll(); guests.removeAll()
        if let a = activity { ProcessInfo.processInfo.endActivity(a); activity = nil }
        if tell { event("stopped", "", "") }
    }

    // MARK: what the editor window asks for

    /// Sends one message to the guests named, or to everyone who was let in.
    func send(_ text: String, to ids: [String]?) {
        q.async {
            let line = Data(text.utf8) + Data([10])
            for (id, g) in self.guests where ids?.contains(id) ?? g.admitted { if let w = g.live { self.push(line, w) } }
        }
    }
    func admit(_ id: String) { q.async { self.guests[id]?.admitted = true } }
    /// The guest is out: a last message, then its stream ends and its token is worth nothing.
    func kick(_ id: String, last: String) {
        q.async {
            guard let g = self.guests.removeValue(forKey: id), let w = g.live else { return }
            w.guest = nil
            w.conn.send(content: Data(last.utf8) + Data([10]), completion: .contentProcessed { _ in self.drop(w) })
        }
    }

    // MARK: connections

    private func accept(_ c: NWConnection) {
        guard !over, wires.count < Self.maxWires, Self.isLocal(c.endpoint) else { c.cancel(); return }
        let w = Wire(c)
        wires[ObjectIdentifier(w)] = w
        c.stateUpdateHandler = { [weak self, weak w] s in
            guard let self, let w else { return }
            switch s { case .failed, .cancelled: self.drop(w); default: break }
        }
        c.start(queue: q)
        read(w)
    }

    private func drop(_ w: Wire) {
        guard wires.removeValue(forKey: ObjectIdentifier(w)) != nil else { return }
        w.conn.stateUpdateHandler = nil
        w.conn.cancel()
        if let id = w.guest, guests[id]?.live === w {
            guests[id]?.live = nil
            guests[id]?.seen = Date()
            event("gone", id, "")
        }
    }

    /// Every ten seconds: a sign of life to each stream, connections that never finished asking are closed, and guests
    /// who have been away for 45 seconds are out.
    private func look() {
        let now = Date()
        for w in Array(wires.values) {
            if w.guest != nil { push(Data("{\"k\":\"ping\"}\n".utf8), w) }
            else if now.timeIntervalSince(w.since) > (w.buf.count > Self.maxHead ? 120 : 20) { drop(w) }
        }
        for (id, g) in guests where g.live == nil && now.timeIntervalSince(g.seen) > 45 {
            guests[id] = nil
            event("left", id, "")
        }
    }

    private func push(_ d: Data, _ w: Wire) {
        w.waiting += d.count
        // too slow to keep up: cut it off; its page comes back by itself and gets the whole document again
        if w.waiting > Self.maxWaiting { drop(w); return }
        w.conn.send(content: d, completion: .contentProcessed { [weak self, weak w] e in
            guard let self, let w else { return }
            w.waiting -= d.count
            if e != nil { self.drop(w) }
        })
    }

    private func read(_ w: Wire) {
        w.conn.receive(minimumIncompleteLength: 1, maximumLength: 256 * 1024) { [weak self, weak w] d, _, end, err in
            guard let self, let w, self.wires[ObjectIdentifier(w)] != nil else { return }
            if let d, !w.answered { w.buf.append(d); self.parse(w) }
            if end || err != nil { if !w.answered || w.guest != nil { self.drop(w) }; return }
            // an answered connection is still read, so that a closed browser window is noticed at once
            self.read(w)
        }
    }

    private func parse(_ w: Wire) {
        guard let cut = w.buf.prefix(Self.maxHead + 4).range(of: Data("\r\n\r\n".utf8)) else {
            if w.buf.count > Self.maxHead { answer(w, 431) }
            return
        }
        guard let text = String(data: w.buf[w.buf.startIndex..<cut.lowerBound], encoding: .utf8) else { answer(w, 400); return }
        let lines = text.components(separatedBy: "\r\n")
        let first = lines[0].split(separator: " ")
        guard first.count == 3, first[2].hasPrefix("HTTP/1.") else { answer(w, 400); return }
        var head: [String: String] = [:]
        for l in lines.dropFirst() {
            guard let i = l.firstIndex(of: ":") else { answer(w, 400); return }
            head[l[..<i].lowercased()] = l[l.index(after: i)...].trimmingCharacters(in: .whitespaces)
        }
        guard Self.isOurHost(head["host"]) else { answer(w, 403); return }
        guard head["transfer-encoding"] == nil else { answer(w, 411); return }
        let method = String(first[0])
        guard let size = Int(head["content-length"] ?? "0"), size >= 0 else { answer(w, 400); return }
        if size > 0 {
            guard method == "POST" else { answer(w, 400); return }
            let known = guest(head)
            guard size <= (known?.admitted == true ? Self.maxBody : Self.maxSmall) else { answer(w, 413); return }
        }
        guard w.buf.distance(from: cut.upperBound, to: w.buf.endIndex) >= size else { return }
        let body = Data(w.buf[cut.upperBound..<w.buf.index(cut.upperBound, offsetBy: size)])
        w.buf = Data()
        let path = String(first[1].split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)[0])
        serve(w, Request(method: method, path: path, head: head, body: body))
    }

    private func guest(_ head: [String: String]) -> (id: String, admitted: Bool)? {
        guard let t = head["x-epic-guest"], !t.isEmpty, let g = guests.first(where: { Self.same($0.value.token, t) }) else { return nil }
        return (g.key, g.value.admitted)
    }

    private func serve(_ w: Wire, _ r: Request) {
        switch (r.method, r.path) {
        case ("POST", "/join"):
            let now = Date()
            wrong.removeAll { now.timeIntervalSince($0) > 60 }
            guard wrong.count < 20 else { answer(w, 429); return }
            guard let o = try? JSONSerialization.jsonObject(with: r.body) as? [String: Any], let k = o["key"] as? String else { answer(w, 400); return }
            guard Self.same(k, key) else { wrong.append(now); answer(w, 403); return }
            guard guests.count < Self.maxGuests else { answer(w, 503); return }
            let id = "g\(nextId)", token = Self.random("abcdefghijklmnopqrstuvwxyz0123456789", 32)
            nextId += 1
            guests[id] = Guest(token: token)
            answer(w, 200, "application/json", Data("{\"id\":\"\(id)\",\"token\":\"\(token)\"}".utf8))
            event("join", id, String((o["name"] as? String ?? "").prefix(60)))
        case ("GET", "/live"):
            guard let g = guest(r.head) else { answer(w, 403); return }
            if let old = guests[g.id]?.live { old.guest = nil; drop(old) }
            w.answered = true
            w.guest = g.id
            guests[g.id]?.live = w
            guests[g.id]?.seen = Date()
            // the spaces make every browser hand the first lines over at once
            push(Data((Self.headers(200, "application/x-ndjson", nil) + String(repeating: " ", count: 1024) + "\n").utf8), w)
            event("live", g.id, "")
        case ("POST", "/up"):
            guard let g = guest(r.head) else { answer(w, 403); return }
            guard let text = String(data: r.body, encoding: .utf8) else { answer(w, 400); return }
            answer(w, 204)
            event("msg", g.id, text)
        case ("GET", _):
            file(w, r.path)
        default:
            answer(w, 405)
        }
    }

    private static let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
                                "svg": "image/svg+xml", "png": "image/png", "jpg": "image/jpeg", "json": "application/json", "woff2": "font/woff2"]
    private func file(_ w: Wire, _ path: String) {
        guard let p = path.removingPercentEncoding, !p.contains("\0") else { answer(w, 400); return }
        let f = root.appendingPathComponent(p == "/" ? "index.html" : String(p.dropFirst())).standardizedFileURL
        guard f.path.hasPrefix(root.path + "/"), let mime = Self.types[f.pathExtension.lowercased()], let d = try? Data(contentsOf: f, options: .mappedIfSafe) else { answer(w, 404); return }
        answer(w, 200, mime, d)
    }

    // MARK: answers

    private static func headers(_ code: Int, _ mime: String?, _ size: Int?) -> String {
        let words = [200: "OK", 204: "No Content", 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 411: "Length Required",
                     413: "Too Large", 429: "Too Many Requests", 431: "Too Large", 503: "Full"]
        var h = "HTTP/1.1 \(code) \(words[code] ?? "Error")\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nReferrer-Policy: no-referrer\r\n"
        if let m = mime { h += "Content-Type: \(m)\r\n" }
        if let s = size, code != 204 { h += "Content-Length: \(s)\r\n" }
        return h + "\r\n"
    }
    private func answer(_ w: Wire, _ code: Int, _ mime: String? = nil, _ body: Data = Data()) {
        guard !w.answered else { return }
        w.answered = true
        w.buf = Data()
        w.conn.send(content: Data(Self.headers(code, mime, body.count).utf8) + body, contentContext: .finalMessage, isComplete: true,
                    completion: .contentProcessed { [weak self, weak w] _ in if let self, let w { self.drop(w) } })
    }

    // MARK: who may ask

    /// Compares without giving away how much of it was right.
    private static func same(_ a: String, _ b: String) -> Bool {
        let x = Array(a.utf8), y = Array(b.utf8)
        guard x.count == y.count else { return false }
        return zip(x, y).reduce(UInt8(0)) { $0 | ($1.0 ^ $1.1) } == 0
    }
    /// Only addresses of a home or office network (or this Mac itself).
    static func isLocal(_ e: NWEndpoint) -> Bool {
        guard case .hostPort(let host, _) = e else { return false }
        func v4(_ b: [UInt8]) -> Bool {
            b.count == 4 && (b[0] == 10 || b[0] == 127 || (b[0] == 172 && (16...31).contains(b[1])) || (b[0] == 192 && b[1] == 168) || (b[0] == 169 && b[1] == 254))
        }
        switch host {
        case .ipv4(let a): return v4([UInt8](a.rawValue))
        case .ipv6(let a):
            let b = [UInt8](a.rawValue)
            if b[0..<10].allSatisfy({ $0 == 0 }) && b[10] == 0xff && b[11] == 0xff { return v4(Array(b[12...])) }
            return a.isLoopback || a.isLinkLocal || b[0] & 0xfe == 0xfc
        default: return false
        }
    }
    /// The address the browser was given must be a plain number address or this Mac: a web site that points its own
    /// name at this Mac gets nothing.
    static func isOurHost(_ h: String?) -> Bool {
        guard let h, !h.isEmpty else { return false }
        let name = h.hasPrefix("[") ? String(h.dropFirst().prefix { $0 != "]" }) : String(h.prefix { $0 != ":" })
        return name == "localhost" || IPv4Address(name) != nil || IPv6Address(name) != nil
    }

    /// This Mac's addresses on the networks it is on, Wi-Fi and cable first.
    static func addresses() -> [String] {
        var list: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&list) == 0 else { return [] }
        defer { freeifaddrs(list) }
        var out: [(String, String)] = []
        var p = list
        while let i = p {
            defer { p = i.pointee.ifa_next }
            let flags = Int32(i.pointee.ifa_flags)
            guard let sa = i.pointee.ifa_addr, sa.pointee.sa_family == UInt8(AF_INET), flags & IFF_UP != 0, flags & IFF_LOOPBACK == 0, flags & IFF_POINTOPOINT == 0 else { continue }
            var name = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            guard getnameinfo(sa, socklen_t(sa.pointee.sa_len), &name, socklen_t(name.count), nil, 0, NI_NUMERICHOST) == 0 else { continue }
            let a = String(cString: name)
            if let v = IPv4Address(a), isLocal(.hostPort(host: .ipv4(v), port: 1)), !a.hasPrefix("169.254.") { out.append((String(cString: i.pointee.ifa_name), a)) }
        }
        return out.sorted { ($0.0.hasPrefix("en") ? 0 : 1, $0.0) < ($1.0.hasPrefix("en") ? 0 : 1, $1.0) }.map { $0.1 }
    }
}
