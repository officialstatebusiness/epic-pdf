#!/bin/sh
# Removes EPIC PDF. Your documents and the editor's own memory stay where they are.
set -eu
ID=app.epicpdf.EpicPDF
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
rm -rf "$HOME/.local/lib/epic-pdf"
rm -f "$HOME/.local/bin/epic-pdf" "$DATA/applications/$ID.desktop" "$DATA/mime/packages/$ID.xml" "$DATA/icons/hicolor/256x256/apps/$ID.png"
command -v update-mime-database >/dev/null && update-mime-database "$DATA/mime" >/dev/null 2>&1 || true
command -v update-desktop-database >/dev/null && update-desktop-database "$DATA/applications" >/dev/null 2>&1 || true
echo "EPIC PDF is removed. Still there: your documents, and the editor's memory and safety copies in $DATA/epic-pdf"
