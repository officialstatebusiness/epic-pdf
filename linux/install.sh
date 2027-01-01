#!/bin/sh
# Installs EPIC PDF for you only; no administrator password is needed. Run it again to update.
#   the app          ~/.local/lib/epic-pdf
#   the command      ~/.local/bin/epic-pdf
#   the menu entry, the icon and the .epic file kind, under ~/.local/share
# Your documents (Documents/EPIC PDF) and the editor's own memory (~/.local/share/epic-pdf) are never touched.
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
ID=app.epicpdf.EpicPDF
DEST="$HOME/.local/lib/epic-pdf"
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"

needs() {
  echo "EPIC PDF needs these packages from your system. Install them, then run ./install.sh again:"
  echo "  Debian, Ubuntu: sudo apt install python3-gi python3-gi-cairo gir1.2-gtk-3.0 gir1.2-webkit2-4.1 gir1.2-poppler-0.18"
  echo "  Fedora:         sudo dnf install python3-gobject python3-cairo gtk3 webkit2gtk4.1 poppler-glib"
  echo "  Arch:           sudo pacman -S python-gobject python-cairo gtk3 webkit2gtk-4.1 poppler-glib"
}
command -v python3 >/dev/null || { echo "Python 3 is missing."; needs; exit 1; }
if ! WHY="$(python3 - 2>&1 <<'PY'
import sys
if sys.version_info < (3, 8):
    sys.exit("Python 3.8 or newer is needed.")
import cairo, gi
gi.require_version("Gtk", "3.0")
try:
    gi.require_version("WebKit2", "4.1")
except ValueError:
    gi.require_version("WebKit2", "4.0")
gi.require_version("Poppler", "0.18")
gi.require_foreign("cairo")
from gi.repository import Gtk, Poppler, WebKit2
PY
)"; then
  echo "$WHY" | tail -n 1
  needs
  exit 1
fi

rm -rf "$DEST"
mkdir -p "$DEST" "$HOME/.local/bin" "$DATA/applications" "$DATA/mime/packages" "$DATA/icons/hicolor/256x256/apps"
cp -R "$HERE/web" "$HERE/epicpdf.py" "$HERE/epiccore.py" "$HERE/pdftools.py" "$HERE/epicpdf.png" "$HERE/LICENSE" "$HERE/uninstall.sh" "$DEST/"
chmod +x "$DEST/epicpdf.py" "$DEST/uninstall.sh"
ln -sfn "$DEST/epicpdf.py" "$HOME/.local/bin/epic-pdf"
cp "$HERE/epicpdf.png" "$DATA/icons/hicolor/256x256/apps/$ID.png"
cp "$HERE/$ID.xml" "$DATA/mime/packages/$ID.xml"
# the menu entry names the whole path: not every desktop looks in ~/.local/bin
python3 - "$HERE/$ID.desktop" "$DATA/applications/$ID.desktop" "$DEST/epicpdf.py" <<'PY'
import re, sys
src, to, app = sys.argv[1:]
quoted = '"' + re.sub(r'(["`$\\])', r"\\\1", app).replace("\\", "\\\\").replace("%", "%%") + '"'
with open(src, encoding="utf-8") as f:
    text = f.read().replace("Exec=epic-pdf ", "Exec=" + quoted + " ")
with open(to, "w", encoding="utf-8") as f:
    f.write(text)
PY
command -v update-mime-database >/dev/null && update-mime-database "$DATA/mime" >/dev/null 2>&1 || true
command -v update-desktop-database >/dev/null && update-desktop-database "$DATA/applications" >/dev/null 2>&1 || true
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -qtf "$DATA/icons/hicolor" >/dev/null 2>&1 || true

echo "Installed. Open EPIC PDF from the app menu, or run: $HOME/.local/bin/epic-pdf"
command -v tesseract >/dev/null || {
  echo "Optional, to read the words in pictures and scans:"
  echo "  Debian, Ubuntu: sudo apt install tesseract-ocr     Fedora: sudo dnf install tesseract     Arch: sudo pacman -S tesseract tesseract-data-eng"; }
command -v soffice >/dev/null || command -v libreoffice >/dev/null || {
  echo "Optional, to open .doc, .rtf and .odt files:"
  echo "  Debian, Ubuntu: sudo apt install libreoffice-writer     Fedora: sudo dnf install libreoffice-writer     Arch: sudo pacman -S libreoffice-fresh"; }
echo "To remove the app: $DEST/uninstall.sh"
