#!/bin/bash
# Builds EPIC PDF.
#   ./build.sh           Mac app → build/EPIC PDF.app
#   ./build.sh run       build the Mac app and open it
#   ./build.sh check     build, then run the Mac self-test (PDF reading, spell check)
#   ./build.sh install   build and copy the Mac app to ~/Applications and to the Desktop
#   ./build.sh script f.js [--out dir] [key=value …]   build, then run a script with no window (see web/js/script.js)
#   ./build.sh windows   Windows: portable build/EpicPDF-Windows.zip + installer build/EPIC-PDF-Setup.exe
#   ./build.sh linux     Linux: build/EpicPDF-Linux.tar.gz (unpack it and run ./install.sh)
#   ./build.sh release   Mac: universal app (Apple silicon + Intel), hardened-runtime signed, build/EPIC-PDF.dmg
#                        (set SIGN_ID="Developer ID Application: …" to sign for notarization; see README.md)
#   ./build.sh web       just serve the editor in a browser at http://localhost:8765
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$PWD"
# some Windows PCs only know it as "python"
command -v python3 >/dev/null || python3() { python "$@"; }
export PYTHONUTF8=1

if [ "${1:-}" = "web" ]; then exec python3 -m http.server 8765 --directory web; fi

# The User Agreement and Privacy Policy as plain text files, made from web/js/legal.js (the one place the
# wording lives): shown by the Windows installer and put beside the app in the zip and the disk image.
mkdir -p build/legal
python3 - <<'PY'
import re
src = open("web/js/legal.js", encoding="utf-8").read()
def part(key):
    m = re.search(key + r": `(.*?)`", src, re.S)
    if not m: raise SystemExit("legal.js: could not find " + key)
    out = []
    for line in m.group(1).strip().split("\n"):
        out.append(line[3:].upper() if line.startswith("## ") else line)
    return "\n".join(out) + "\n"
agreement, privacy = part("agreement"), part("privacy")
version = re.search(r"version: (\d+)", src).group(1)
open("build/legal/EPIC PDF User Agreement.txt", "w", encoding="utf-8").write(agreement)
open("build/legal/EPIC PDF Privacy Policy.txt", "w", encoding="utf-8").write(privacy)
open("build/legal/agreement.txt", "w", encoding="utf-8").write(agreement + "\n" + "=" * 60 + "\n\n" + privacy)
open("build/legal/version.txt", "w").write(version)
PY

# The app icon's sizes, from the one 1024 px picture (drawn by tools/art3d.py, "app"). Mac and Windows both use them.
make_iconset() {
    rm -rf build/AppIcon.iconset; mkdir -p build/AppIcon.iconset
    for n in 16 32 128 256 512; do
        sips -z $n $n mac/AppIcon.png --out "build/AppIcon.iconset/icon_${n}x${n}.png" >/dev/null
        sips -z $((n * 2)) $((n * 2)) mac/AppIcon.png --out "build/AppIcon.iconset/icon_${n}x${n}@2x.png" >/dev/null
    done
}

if [ "${1:-}" = "windows" ]; then
    DOTNET="${DOTNET:-$(command -v dotnet || true)}"
    if [ -z "$DOTNET" ]; then
        DOTNET="$ROOT/windows/tools/dotnet/dotnet"
        if [ ! -x "$DOTNET" ]; then
            echo "Installing a private copy of the .NET SDK into windows/tools (one time)…"
            mkdir -p windows/tools
            curl -fsSL https://dot.net/v1/dotnet-install.sh -o windows/tools/dotnet-install.sh
            bash windows/tools/dotnet-install.sh --channel 9.0 --install-dir windows/tools/dotnet >/dev/null
        fi
    fi
    export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
    # app icon (.ico holding PNG pictures), from the same picture as the Mac one.
    # Only a Mac has sips; anywhere else, use the finished windows/app.ico that is in the project.
    if command -v sips >/dev/null; then
        make_iconset
        python3 - <<'PY'
import struct
sizes = [("build/AppIcon.iconset/icon_16x16.png", 16), ("build/AppIcon.iconset/icon_32x32.png", 32), ("build/AppIcon.iconset/icon_128x128.png", 128), ("build/AppIcon.iconset/icon_256x256.png", 256)]
blobs = [open(p, "rb").read() for p, _ in sizes]
out = struct.pack("<HHH", 0, 1, len(blobs)); off = 6 + 16 * len(blobs)
for (p, s), b in zip(sizes, blobs):
    out += struct.pack("<BBBBHHII", s % 256, s % 256, 0, 0, 1, 32, len(b), off); off += len(b)
open("windows/app.ico", "wb").write(out + b"".join(blobs))
PY
    elif [ ! -s windows/app.ico ]; then
        echo "windows/app.ico is missing, and making it needs a Mac"; exit 1
    fi
    # (fixed relative paths: the script has already cd'd into the project folder)
    rm -rf build/windows
    "$DOTNET" publish windows/EpicPDF.csproj -c Release -r win-x64 --self-contained true -p:DebugType=none -p:GenerateDocumentationFile=false \
        -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableWindowsTargeting=true -o build/windows | tail -3
    rm -f build/windows/*.xml build/windows/*.pdb
    rm -rf build/windows/web
    cp -R web build/windows/web
    cp "build/legal/EPIC PDF User Agreement.txt" "build/legal/EPIC PDF Privacy Policy.txt" build/windows/
    rm -f build/EpicPDF-Windows.zip
    if command -v zip >/dev/null; then (cd build/windows && zip -qr ../EpicPDF-Windows.zip .)
    else python3 -c "import shutil; shutil.make_archive('build/EpicPDF-Windows', 'zip', 'build/windows')"; fi
    echo "Windows app: build/EpicPDF-Windows.zip (unzip on a PC and run EpicPDF.exe)"
    # the installer carries the portable app inside it
    rm -rf build/setup
    "$DOTNET" publish windows/installer/Setup.csproj -c Release -p:EnableWindowsTargeting=true -p:DebugType=none -o build/setup | tail -1
    cp build/setup/EPIC-PDF-Setup.exe build/EPIC-PDF-Setup.exe
    rm -rf build/setup windows/installer/bin windows/installer/obj
    echo "Windows installer: build/EPIC-PDF-Setup.exe"
    exit 0
fi

if [ "${1:-}" = "linux" ]; then python3 linux/package.py; exit 0; fi

# If Xcode is installed but its license hasn't been accepted, build with the Command Line Tools.
if ! xcodebuild -license check >/dev/null 2>&1 && [ -d /Library/Developer/CommandLineTools ]; then
    export DEVELOPER_DIR=/Library/Developer/CommandLineTools
fi

ARCH=()
[ "${1:-}" = "release" ] && ARCH=(--arch arm64 --arch x86_64)   # one app for Apple silicon and Intel Macs
(cd mac && swift build -c release --scratch-path .build ${ARCH[@]+"${ARCH[@]}"} 2>&1 | grep -E "error|warning: unre|Compiling|Build complete" | grep -v "^$" | tail -15)
BIN="$(cd mac && swift build -c release --scratch-path .build ${ARCH[@]+"${ARCH[@]}"} --show-bin-path)/EpicPDF"
[ -x "$BIN" ] || { echo "Mac build failed"; exit 1; }

if [ "${1:-}" = "check" ]; then "$BIN" --selftest; T="$(mktemp -d)"; "$BIN" --selftest-render "$T"; echo "Check PDFs are in $T"; exit 0; fi

APP="build/EPIC PDF.app"
rm -rf "build/EPIC PDF.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/EpicPDF"
# take out the builder's own folder names (debug notes), so no user name travels with the app
strip -S -x "$APP/Contents/MacOS/EpicPDF" 2>/dev/null
cp -R web "$APP/Contents/Resources/web"
make_iconset
iconutil -c icns build/AppIcon.iconset -o "$APP/Contents/Resources/AppIcon.icns"

doc_type() { # name, role, rank, UTIs...
    local name="$1" role="$2" rank="$3"; shift 3
    echo "<dict><key>CFBundleTypeName</key><string>$name</string><key>CFBundleTypeRole</key><string>$role</string><key>LSHandlerRank</key><string>$rank</string><key>LSItemContentTypes</key><array>"
    for u in "$@"; do echo "<string>$u</string>"; done
    echo "</array></dict>"
}
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>EPIC PDF</string>
<key>CFBundleDisplayName</key><string>EPIC PDF</string>
<key>CFBundleIdentifier</key><string>local.epicpdf.app</string>
<key>CFBundleExecutable</key><string>EpicPDF</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>2.12</string>
<key>CFBundleVersion</key><string>28</string>
<key>NSHumanReadableCopyright</key><string>Copyright © 2026 CarbonViber. MIT License.</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>LSApplicationCategoryType</key><string>public.app-category.graphics-design</string>
<key>CFBundleDocumentTypes</key><array>
$(doc_type "EPIC design" Editor Owner local.epicpdf.design)
$(doc_type "PDF document" Editor Alternate com.adobe.pdf)
$(doc_type "Picture" Viewer Alternate public.png public.jpeg com.compuserve.gif public.svg-image org.webmproject.webp)
$(doc_type "Slides" Viewer Alternate org.openxmlformats.presentationml.presentation)
$(doc_type "EPIC spreadsheet" Editor Owner local.epicpdf.sheet)
$(doc_type "Spreadsheet (XLSX, CSV)" Editor Alternate org.openxmlformats.spreadsheetml.sheet public.comma-separated-values-text public.tab-separated-values-text)
$(doc_type "Text document (DOCX)" Editor Alternate org.openxmlformats.wordprocessingml.document org.openxmlformats.wordprocessingml.document.macroenabled org.openxmlformats.wordprocessingml.template org.openxmlformats.wordprocessingml.template.macroenabled com.microsoft.word.doc public.rtf org.oasis-open.opendocument.text public.plain-text net.daringfireball.markdown)
</array>
<key>UTExportedTypeDeclarations</key><array><dict>
<key>UTTypeIdentifier</key><string>local.epicpdf.design</string>
<key>UTTypeDescription</key><string>EPIC PDF design</string>
<key>UTTypeConformsTo</key><array><string>public.json</string><string>public.data</string></array>
<key>UTTypeTagSpecification</key><dict><key>public.filename-extension</key><array><string>epic</string></array></dict>
</dict><dict>
<key>UTTypeIdentifier</key><string>local.epicpdf.sheet</string>
<key>UTTypeDescription</key><string>EPIC PDF spreadsheet</string>
<key>UTTypeConformsTo</key><array><string>public.json</string><string>public.data</string></array>
<key>UTTypeTagSpecification</key><dict><key>public.filename-extension</key><array><string>epicsheet</string></array></dict>
</dict></array>
</dict></plist>
PLIST
# Sign. Ad-hoc ("-") by default; with SIGN_ID set to a Developer ID it is ready for Apple's notary service.
SIGN_ID="${SIGN_ID:--}"
if [ "$SIGN_ID" = "-" ]; then codesign --force --options runtime -s - "$APP" 2>/dev/null || true
else codesign --force --options runtime --timestamp --entitlements mac/EpicPDF.entitlements -s "$SIGN_ID" "$APP"; fi
codesign --verify --strict "$APP" && echo "Signed ($SIGN_ID): $APP"
echo "Built: $APP"
# The copy in the build folder is not the installed app. Take it off the system's list of apps, so that "Open with
# EPIC PDF" (and `open -a "EPIC PDF"`) can only ever start the installed one, never an unfinished build.
LSREG=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
unlist() { if [ -x "$LSREG" ]; then "$LSREG" -u "$PWD/$APP" >/dev/null 2>&1 || true; fi; }
unlist
# Running or packing the build copy puts it back on that list, so it is taken off again whenever this script ends.
trap unlist EXIT

if [ "${1:-}" = "script" ]; then shift; rc=0; "$APP/Contents/MacOS/EpicPDF" --script "$@" || rc=$?; exit $rc; fi
if [ "${1:-}" = "install" ]; then
    mkdir -p "$HOME/Applications"
    rm -rf ~/Applications/"EPIC PDF.app"
    cp -R "$APP" "$HOME/Applications/"
    echo "Installed to ~/Applications/EPIC PDF.app"
    # the copy on the Desktop, so the app can be opened from there
    rm -rf "$HOME/Desktop/EPIC PDF.app"
    cp -R "$APP" "$HOME/Desktop/"
    echo "Desktop copy: ~/Desktop/EPIC PDF.app"
fi
if [ "${1:-}" = "run" ]; then open "$APP"; fi
if [ "${1:-}" = "release" ]; then
    lipo -info "$APP/Contents/MacOS/EpicPDF"
    rm -rf build/dmg build/EPIC-PDF.dmg
    mkdir -p build/dmg && cp -R "$APP" build/dmg/ && ln -s /Applications build/dmg/Applications
    cp "build/legal/EPIC PDF User Agreement.txt" "build/legal/EPIC PDF Privacy Policy.txt" build/dmg/
    hdiutil create -volname "EPIC PDF" -srcfolder build/dmg -ov -format UDZO build/EPIC-PDF.dmg >/dev/null
    rm -rf build/dmg
    [ "$SIGN_ID" != "-" ] && codesign --force --timestamp -s "$SIGN_ID" build/EPIC-PDF.dmg
    echo "Mac disk image: build/EPIC-PDF.dmg"
    [ "$SIGN_ID" = "-" ] && echo "(ad-hoc signed — to notarize, see README.md)"
fi
