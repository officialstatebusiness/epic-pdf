#!/usr/bin/env python3
"""Packs the Linux app: build/EpicPDF-Linux.tar.gz. Called by ./build.sh linux, which first writes build/legal.

Made here and not with `tar`, so that the file names no user of the computer it was built on, and building twice
gives the same file.
"""
import gzip
import io
import os
import struct
import tarfile

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(REPO, "build", "EpicPDF-Linux.tar.gz")
TOP = "EpicPDF-Linux"
PROGRAMS = ("epicpdf.py", "install.sh", "uninstall.sh")
PLAIN = ("epiccore.py", "pdftools.py", "app.epicpdf.EpicPDF.desktop", "app.epicpdf.EpicPDF.xml")


def read(*parts):
    with open(os.path.join(REPO, *parts), "rb") as f:
        return f.read()


def icon():
    """The 256 x 256 picture inside the Windows icon."""
    ico = read("windows", "app.ico")
    for i in range(struct.unpack_from("<H", ico, 4)[0]):
        w, h, _, _, _, _, size, at = struct.unpack_from("<BBBBHHII", ico, 6 + 16 * i)
        if (w, h) == (0, 0) and ico[at:at + 4] == b"\x89PNG":
            return ico[at:at + size]
    raise SystemExit("windows/app.ico has no 256 x 256 picture")


def contents():
    for n in PROGRAMS:
        yield n, read("linux", n), 0o755
    for n in PLAIN:
        yield n, read("linux", n), 0o644
    yield "epicpdf.png", icon(), 0o644
    yield "LICENSE", read("LICENSE"), 0o644
    for n in ("EPIC PDF User Agreement.txt", "EPIC PDF Privacy Policy.txt"):
        yield n, read("build", "legal", n), 0o644
    web = os.path.join(REPO, "web")
    for folder, folders, names in os.walk(web):
        folders.sort()
        for n in sorted(names):
            if not n.startswith("."):
                path = os.path.join(folder, n)
                yield os.path.relpath(path, REPO).replace(os.sep, "/"), read(path), 0o644


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w", format=tarfile.PAX_FORMAT) as tar:
        for name, data, mode in contents():
            t = tarfile.TarInfo(TOP + "/" + name)      # no owner, no time: TarInfo leaves both empty
            t.size, t.mode = len(data), mode
            tar.addfile(t, io.BytesIO(data))
    with open(OUT, "wb") as f, gzip.GzipFile(filename="", mode="wb", fileobj=f, mtime=0) as z:
        z.write(raw.getvalue())
    print("Linux app: build/EpicPDF-Linux.tar.gz (unpack it and run ./install.sh)")


if __name__ == "__main__":
    main()
