#!/usr/bin/env python3
# EPIC PDF 2.5.1: writes the pop-rock pattern variables (key-fret band, 回 window lattice, fret corners, ink-wash
# hills) as data-URI SVG pictures. Run it, then paste vars.css over the two variable blocks in web/css/rock.css
# ("2.5.1: more Chinese influence"). Self-written; no outside art.
import sys
from urllib.parse import quote
def uri(svg): return 'url("data:image/svg+xml,' + quote(svg, safe=" =:/'.,-()") + '")'
X = "xmlns='http://www.w3.org/2000/svg'"
def fret(col, op=1):
    return uri(f"<svg {X} width='16' height='12' viewBox='0 0 16 12'><path d='M0 .7H16M0 11.3H16M13 11.3V3H3V9H10V5.5H6.5' fill='none' stroke='{col}' stroke-opacity='{op}' stroke-width='1.3'/></svg>")
def lattice(col, op):
    # 回 lattice: a square grid with a square set inside every cell
    return uri(f"<svg {X} width='28' height='28' viewBox='0 0 28 28'><path d='M0 .5H28M.5 0V28M9.5 9.5H18.5V18.5H9.5Z' fill='none' stroke='{col}' stroke-opacity='{op}'/></svg>")
def corner(col, t, op=1):
    tr = {'tl': '', 'tr': "transform='matrix(-1 0 0 1 26 0)'", 'bl': "transform='matrix(1 0 0 -1 0 26)'", 'br': "transform='matrix(-1 0 0 -1 26 26)'"}[t]
    return uri(f"<svg {X} width='26' height='26' viewBox='0 0 26 26'><path {tr} d='M1.5 26V1.5H26M6 21V6H21M10.5 16.5V10.5H16.5V14' fill='none' stroke='{col}' stroke-opacity='{op}' stroke-width='1.5' stroke-linecap='square'/></svg>")
def ridge(c1, o1, c2, o2):
    far = "M0 140V92C60 80 110 58 170 66S260 96 330 74 430 30 500 44 600 92 680 84 790 40 860 52 960 96 1040 88 1140 58 1200 64V140Z"
    near = "M0 140V118C80 108 140 96 220 104S360 128 450 112 590 86 690 100 820 128 920 116 1080 92 1200 106V140Z"
    return uri(f"<svg {X} viewBox='0 0 1200 140' preserveAspectRatio='none'><path d='{far}' fill='{c1}' fill-opacity='{o1}'/><path d='{near}' fill='{c2}' fill-opacity='{o2}'/></svg>")
G, R = '#e8b85c', '#d81e2c'
out = [':root.rock{',
  f'  --fret-gold:{fret(G)};', f'  --fret-red:{fret(R)};',
  f'  --lat-gold:{lattice(G, .075)};', f'  --lat-dim:{lattice(G, .05)};', f'  --lat-panel:{lattice(R, .05)};']
for t in ('tl', 'tr', 'bl', 'br'):
    out.append(f'  --c-{t}-gold:{corner(G, t)};')
    out.append(f'  --c-{t}-red:{corner(R, t, .8)};')
out.append(f"  --ridge:{ridge('#7a5a3c', .16, '#4a3424', .2)};")
out.append('}')
out.append(f":root.rock.dark{{--lat-panel:{lattice(G, .045)};--ridge:{ridge('#d81e2c', .13, '#3a0a14', .55)}}}")
open(sys.argv[1] if len(sys.argv) > 1 else 'vars.css', 'w').write('\n'.join(out) + '\n')
print('written')
