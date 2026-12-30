"""Turn the word "Sine Grand" (set in Lato, SIL Open Font License) into one SVG path, so the page needs no font file.
usage: python tools/wordmark.py C:/Windows/Fonts/Lato-Light.ttf"""
import sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

font = TTFont(sys.argv[1]); glyphs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
scale, x, track, out = 100 / font["head"].unitsPerEm, 0, 14, []
xs = []
for ch in "Sine Grand":
    name = cmap[ord(ch)]
    pen = SVGPathPen(glyphs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
    glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x * scale, 78)))
    out.append(pen.getCommands()); x += hmtx[name][0] + track * (0.55 if ch == " " else 1)
print(f'viewBox="0 0 {x * scale:.0f} 82"'); print("".join(out))
