#!/bin/zsh
# Usage: tests/v211/live.sh <seconds> <script.js> [key=value …]
# Runs a hidden script against the LIVE web/ folder (a throw-away copy of the built app whose web folder is a link to
# the source), so a change in web/ can be tried in the real engine without a rebuild. Never the installed app.
cd "${0:A:h}/../.."; S=$1; shift; J=$1; shift
"tests/v211/out/live/EpicTest.app/Contents/MacOS/EpicPDF" --script "$PWD/$J" --out "$PWD/tests/v211/out" "$@" > tests/v211/out/live.txt 2>&1 & P=$!
( for i in {1..$S}; do sleep 1; kill -0 $P 2>/dev/null || exit; done; echo "KILLED after $S s" >> tests/v211/out/live.txt; kill $P ) &
wait $P 2>/dev/null
# Running the copy puts it on the system's list of apps; take it off again, so "Open with EPIC PDF" can only ever
# start the installed app (the same thing build.sh does for the build copy).
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -u "$PWD/tests/v211/out/live/EpicTest.app" >/dev/null 2>&1
grep -v '^wrote' tests/v211/out/live.txt | tail -${LINES_:-25}
