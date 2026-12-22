#!/usr/bin/env python3
"""
The fonts of the game, as bitmaps the picture tools draw with (tools/ui-raster.mjs), so a rendered screen shows the
letters the game shows (the owner, 2026-12-22: the pictures used their own 5x7 font, wider than the game's).

    python3 tools/gen-font-atlas.py <Roboto variable .ttf> <PressStart2P-Regular.ttf>

Both fonts are the ones Roblox ships (rbxasset://fonts/families/Roboto.json, PressStart2P.json), from Google Fonts
(Apache 2.0 / OFL). Writes tools/font-atlas/<face>-<px>.png (one row of glyph masks: white with the coverage in alpha)
and tools/font-atlas/fonts.json (per face and size: each glyph's x in the strip, its width, its advance and the room left of its pen, the ascent and
the height). Characters: printable ASCII and the accented letters of Portuguese (Roblox translates the game), and the ellipsis.
A size between two drawn ones is drawn from the nearest smaller (the picture shows where the text is and how wide).
Press Start 2P is drawn once at its native 8 px without anti-aliasing (the tool scales it by whole numbers); Roboto at
every size the game draws text at, anti-aliased like the engine.
"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "font-atlas")
CHARS = "".join(chr(c) for c in range(32, 127)) + "ÀÁÂÃÇÉÊÍÓÔÕÚàáâãçéêíóôõú…×·›§—–•°"
ROBOTO_SIZES = list(range(8, 21)) + [22, 24, 28, 32, 40, 48]


def strip(font, aa):
    asc, desc = font.getmetrics()
    h = asc + desc
    glyphs = {}
    x = 0
    cells = []
    for ch in CHARS:
        adv = font.getlength(ch)
        bbox = font.getbbox(ch)
        # a glyph that reaches left of its pen position (the tail of a "j") gets its own room, so it never lands in the
        # cell of the glyph before it (the dot that showed under every "i")
        pad = max(0, -int(bbox[0]))
        w = max(1, pad + int(round(max(adv, bbox[2]))) + 1)
        cells.append((ch, x, w, adv, pad))
        x += w
    img = Image.new("L", (max(1, x), h), 0)
    d = ImageDraw.Draw(img)
    if not aa:
        d.fontmode = "1"
    for ch, cx, w, adv, pad in cells:
        d.text((cx + pad, 0), ch, fill=255, font=font)
        glyphs[ch] = [cx, w, round(adv, 3), pad]
    rgba = Image.new("RGBA", img.size, (255, 255, 255, 0))
    rgba.putalpha(img)
    return rgba, {"ascent": asc, "height": h, "glyphs": glyphs}


def main():
    roboto, ps2p = sys.argv[1], sys.argv[2]
    os.makedirs(OUT, exist_ok=True)
    meta = {}
    f = ImageFont.truetype(ps2p, 8)
    img, m = strip(f, False)
    img.save(os.path.join(OUT, "pixel-8.png"), optimize=True)
    meta["pixel-8"] = m
    for weight in ("Regular", "Bold"):
        for px in ROBOTO_SIZES:
            f = ImageFont.truetype(roboto, px)
            try:
                f.set_variation_by_name(weight)
            except Exception:
                pass
            img, m = strip(f, True)
            name = f"sans{'-bold' if weight == 'Bold' else ''}-{px}"
            img.save(os.path.join(OUT, f"{name}.png"), optimize=True)
            meta[name] = m
    with open(os.path.join(OUT, "fonts.json"), "w") as fh:
        json.dump({"robotoSizes": ROBOTO_SIZES, "faces": meta}, fh, separators=(",", ":"), ensure_ascii=False)


main()
