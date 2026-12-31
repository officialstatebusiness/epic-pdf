#!/bin/zsh
# Usage: tests/crawl/run.sh <seconds> area=menus [key=value …]  - one hidden crawl run with a kill timer
cd "${0:A:h}/../.."; S=$1; shift
"build/EPIC PDF.app/Contents/MacOS/EpicPDF" --script "$PWD/tests/crawl/${SCRIPT:-crawl.js}" --out "$PWD/tests/crawl/out" "$@" > tests/crawl/last.txt 2>&1 & P=$!
( for i in {1..$S}; do sleep 1; kill -0 $P 2>/dev/null || exit; done; echo "KILLED after $S s" >> tests/crawl/last.txt; kill $P ) & 
wait $P 2>/dev/null; grep -v '^wrote' tests/crawl/last.txt | tail -${LINES_:-15}
