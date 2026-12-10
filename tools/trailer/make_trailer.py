#!/usr/bin/env python3
"""
The 30-second trailer of Last Town, made from the game's OWN pictures (no Roblox needed):
  * the town shots are the real renderer's (`node tools/render-map.mjs --scale 2 --preset <street|street-night|downtown|gas-night|campus-night|wreck>`,
    2560 x 1600; names in SHOT_LIST below)
  * the action shots are the store thumbnails (docs/promo/thumbnails: `npm run promo`, also the real renderer)
  * the words are the game's own 5 x 7 pixel font (tools/pixel-font.mjs, glyph rows exported to font.json: {char: [7 strings of 5 chars "0"/"1"]})
  * the sound is synthesised here (a drone, a heartbeat that quickens, gunshots, an alarm, a roar, a riser, a hit on every
    cut): original, so there is no music licence to worry about
Output: trailer-16x9.mp4 (YouTube, 1920 x 1080) and trailer-9x16.mp4 (Shorts / TikTok / Reels, 1080 x 1920), 30 fps.
Usage: python3 make_trailer.py <shots dir> <font.json> <promo dir> <out dir>
"""
import json, math, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageFilter

SHOTS, FONT_JSON, PROMO, OUT = sys.argv[1:5]
FPS, DUR, SR = 30, 30.0, 44100
FONT = json.load(open(FONT_JSON))
RED, WHITE, GOLD = (232, 64, 64), (245, 245, 245), (247, 190, 60)

def load(p):
    return Image.open(p).convert("RGB")

# ------------------------------------------------------------------ the shot list
# (source, t0, t1, zoom0, zoom1, anchor x0, y0 -> x1, y1 (0..1 inside the free range), shake)
SHOT_LIST = [
    dict(src=f"{SHOTS}/wreck-dawn.png", t=(0.0, 3.6), z=(1.02, 1.16), a=((0.30, 0.55), (0.62, 0.40)), shake=0),
    dict(src=f"{SHOTS}/street-night.png", t=(3.6, 6.4), z=(1.00, 1.22), a=((0.40, 0.50), (0.55, 0.55)), shake=0.6),
    dict(src=f"{PROMO}/01-survive-the-night.png", t=(6.4, 10.4), z=(1.00, 1.05), a=((0.5, 0.0), (0.5, 0.0)), shake=0.4, promo=True),
    dict(src=f"{PROMO}/02-build-barricade-hold.png", t=(10.4, 14.4), z=(1.00, 1.05), a=((0.5, 0.0), (0.5, 0.0)), shake=0, promo=True),
    dict(src=f"{PROMO}/03-crack-the-vault.png", t=(14.4, 18.4), z=(1.00, 1.05), a=((0.5, 0.0), (0.5, 0.0)), shake=0, promo=True),
    dict(src=f"{PROMO}/04-defeat-the-bosses.png", t=(18.4, 22.4), z=(1.00, 1.05), a=((0.5, 0.0), (0.5, 0.0)), shake=0.8, promo=True),
    dict(src=f"{PROMO}/05-new-town-every-world.png", t=(22.4, 26.0), z=(1.06, 1.00), a=((0.5, 0.0), (0.5, 0.0)), shake=0, promo=True),
]
END_T = 26.0
# our own words over the shots: (t_in, t_out, lines [(text, colour)], where)
WORDS = [
    (0.7, 3.3, [("THE TOWN FELL IN DAYS.", WHITE)], "low"),
    (3.9, 6.2, [("YOU'RE STILL", WHITE), ("STANDING.", RED)], "low"),
    (11.2, 14.0, [("UP TO 8 SURVIVORS", GOLD)], "bottom"),
    (23.0, 25.8, [("EVERY WORLD IS NEW", WHITE)], "bottom"),
]
ENDCARD = [("PLAY FREE ON ROBLOX", GOLD), ("LAST TOWN: ZOMBIE SURVIVAL", WHITE)]

def ease(p):
    return p * p * (3 - 2 * p)

def text_img(text, scale, color):
    adv = 6 * scale
    w, h = max(1, len(text) * adv), 7 * scale
    img = Image.new("RGBA", (w + 2 * scale, h + 2 * scale), (0, 0, 0, 0))
    px = img.load()
    for i, ch in enumerate(text):
        rows = FONT.get(ch) or FONT.get(ch.upper()) or FONT.get(" ")
        if rows is None:
            continue
        for y, row in enumerate(rows):
            for x, c in enumerate(row):
                if c != "1":
                    continue
                for dy in range(scale):
                    for dx in range(scale):
                        X, Y = i * adv + x * scale + dx, y * scale + dy
                        px[X + scale, Y + scale] = (0, 0, 0, 200)  # the shadow
        for y, row in enumerate(rows):
            for x, c in enumerate(row):
                if c != "1":
                    continue
                for dy in range(scale):
                    for dx in range(scale):
                        px[i * adv + x * scale + dx, y * scale + dy] = color + (255,)
    return img

def crop_frame(src, z, ax, ay, W, H, shake, t):
    sw, sh = src.size
    # the window keeps the canvas' aspect: as large as the source allows, divided by the zoom
    aspect = W / H
    cw = min(sw, sh * aspect) / z
    ch = cw / aspect
    fx = (sw - cw) * ax
    fy = (sh - ch) * ay
    if shake:
        fx += math.sin(t * 61.0) * shake * 3 + math.sin(t * 23.0) * shake * 2
        fy += math.cos(t * 47.0) * shake * 3
    fx = min(max(fx, 0), sw - cw)
    fy = min(max(fy, 0), sh - ch)
    return src.resize((W, H), Image.BICUBIC, box=(fx, fy, fx + cw, fy + ch))

def vignette(W, H):
    y, x = np.ogrid[:H, :W]
    d = ((x - W / 2) / (W / 2)) ** 2 + ((y - H / 2) / (H / 2)) ** 2
    return (1 - np.clip(d - 0.55, 0, 1) * 0.55)[..., None]

def place_words(img, lines, where, W, H, alpha):
    if alpha <= 0:
        return
    scale = max(4, int(round(W / 1920 * 9)))
    if W < H:
        scale = max(5, int(round(W / 1080 * 8)))
    # never wider than 90 % of the picture: the longest line sets the scale
    longest = max(len(t) for t, _ in lines)
    scale = max(2, min(scale, int(0.9 * W / (longest * 6))))
    gap = 4 * scale
    imgs = [text_img(t, scale, c) for t, c in lines]
    total = sum(i.height for i in imgs) + gap * (len(imgs) - 1)
    y = int(H * (0.70 if where == "low" else 0.86)) - total // 2 if W > H else int(H * (0.18 if where == "low" else 0.80)) - total // 2
    for i in imgs:
        a = i.copy()
        if alpha < 1:
            a.putalpha(a.getchannel("A").point(lambda v: int(v * alpha)))
        img.paste(a, ((W - a.width) // 2, y), a)
        y += i.height + gap

def frame_at(t, W, H, sources, vig, logo, bg_cache):
    vertical = W < H
    if t >= END_T:
        canvas = Image.new("RGB", (W, H), (10, 10, 12))
    else:
        shot = next(s for s in SHOT_LIST if s["t"][0] <= t < s["t"][1])
        p = ease((t - shot["t"][0]) / (shot["t"][1] - shot["t"][0]))
        z = shot["z"][0] + (shot["z"][1] - shot["z"][0]) * p
        ax = shot["a"][0][0] + (shot["a"][1][0] - shot["a"][0][0]) * p
        ay = shot["a"][0][1] + (shot["a"][1][1] - shot["a"][0][1]) * p
        src = sources[shot["src"]]
        if vertical and shot.get("promo"):
            # a 16:9 picture on a tall screen: the picture across the middle over a dark, blurred copy of itself
            key = shot["src"]
            if key not in bg_cache:
                bg = src.resize((W // 8, H // 8), Image.BILINEAR).filter(ImageFilter.GaussianBlur(3)).resize((W, H), Image.BILINEAR)
                bg_cache[key] = Image.eval(bg, lambda v: int(v * 0.35))
            canvas = bg_cache[key].copy()
            ph = int(W * 9 / 16)
            pic = crop_frame(src, z, ax, ay, W, ph, shot["shake"], t)
            canvas.paste(pic, (0, (H - ph) // 2))
        else:
            canvas = crop_frame(src, z, ax, ay, W, H, shot["shake"], t)
        # a cross-dissolve into the next shot, and out of the black at the start
        end = shot["t"][1]
        if end - t < 0.2 and end < END_T:
            nxt = next(s for s in SHOT_LIST if s["t"][0] == end)
            nxt_frame = crop_frame(sources[nxt["src"]], nxt["z"][0], nxt["a"][0][0], nxt["a"][0][1], W, H, 0, t) if not (vertical and nxt.get("promo")) else canvas
            canvas = Image.blend(canvas, nxt_frame, 1 - (end - t) / 0.2)
        arr = np.asarray(canvas).astype(np.float32) * vig
        canvas = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    for (a, b, lines, where) in WORDS:
        if a <= t <= b:
            alpha = min(1.0, (t - a) / 0.25, (b - t) / 0.25)
            place_words(canvas, lines, where, W, H, alpha)
    if t >= END_T:
        q = t - END_T
        # the logo comes up, then the call to action
        la = min(1.0, q / 0.5)
        lw = int(W * (0.62 if W > H else 0.86))
        lg = logo.resize((lw, int(logo.height * lw / logo.width)), Image.NEAREST)
        lg.putalpha(lg.getchannel("A").point(lambda v: int(v * la)))
        canvas.paste(lg, ((W - lw) // 2, int(H * 0.36)), lg)
        ca = min(1.0, max(0.0, (q - 0.8) / 0.5))
        place_words(canvas, ENDCARD[:1], "bottom", W, H, ca) if False else None
        scale = max(4, int(round(W / 1920 * 7))) if W > H else max(4, int(round(W / 1080 * 6)))
        y = int(H * (0.66 if W > H else 0.58))
        for (txt, col) in ENDCARD:
            scale = max(2, min(scale, int(0.9 * W / (len(txt) * 6))))
            im = text_img(txt, scale, col)
            im.putalpha(im.getchannel("A").point(lambda v: int(v * ca)))
            canvas.paste(im, ((W - im.width) // 2, y), im)
            y += im.height + 3 * scale
    # the dip to black at the very start and the very end
    fade = min(1.0, t / 0.6, (DUR - t) / 0.5)
    if fade < 1:
        canvas = Image.eval(canvas, lambda v: int(v * max(0.0, fade)))
    return canvas

# ------------------------------------------------------------------ the sound
def synth():
    n = int(DUR * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(7)
    L = np.zeros(n)

    def add(sig, at, gain=1.0):
        i = int(at * SR)
        j = min(n, i + len(sig))
        if i < n:
            L[i:j] += sig[: j - i] * gain

    def env(length, atk=0.005, dec=0.3):
        k = np.arange(int(length * SR)) / SR
        return np.minimum(k / atk, 1.0) * np.exp(-k / dec)

    def lowpass(x, cutoff):
        a = math.exp(-2 * math.pi * cutoff / SR)
        y = np.zeros_like(x)
        s = 0.0
        for i, v in enumerate(x):
            s = a * s + (1 - a) * v
            y[i] = s
        return y

    # the drone: two low notes that swell, a breath of noise under them
    swell = np.clip(t / 26.0, 0, 1) ** 1.2
    L += (np.sin(2 * np.pi * 55 * t) * 0.20 + np.sin(2 * np.pi * 55.6 * t) * 0.14 + np.sin(2 * np.pi * 82.4 * t) * 0.10) * (0.35 + 0.65 * swell)
    L += lowpass(rng.standard_normal(n), 400) * 0.35 * (0.2 + swell)
    # the heartbeat, quickening from 62 to 118 beats a minute
    bt = 1.0
    while bt < END_T:
        bpm = 62 + (118 - 62) * (bt / END_T)
        for off in (0.0, 0.27):
            k = np.arange(int(0.22 * SR)) / SR
            thump = np.sin(2 * np.pi * (58 - 20 * k / 0.22) * k) * np.exp(-k / 0.06)
            add(thump, bt + off, 0.55 if off == 0 else 0.4)
        bt += 60.0 / bpm
    # a hit on every cut: a low boom and a burst of noise
    for cut in (3.6, 6.4, 10.4, 14.4, 18.4, 22.4):
        k = np.arange(int(0.9 * SR)) / SR
        boom = np.sin(2 * np.pi * (70 - 35 * k) * k) * np.exp(-k / 0.22)
        burst = lowpass(rng.standard_normal(len(k)), 3000) * np.exp(-k / 0.05)
        add(boom * 0.9 + burst * 0.35, cut)
    # gunshots over the night
    for shot in (7.0, 7.45, 8.1, 8.55, 9.3, 9.75):
        k = np.arange(int(0.45 * SR)) / SR
        crack = rng.standard_normal(len(k)) * np.exp(-k / 0.06)
        crack = crack - lowpass(crack, 400)
        add(crack * 0.55 + np.sin(2 * np.pi * 90 * k) * np.exp(-k / 0.1) * 0.5, shot)
    # the vault alarm: a two-tone siren, quietly, under the vault
    for beep in np.arange(15.0, 18.2, 0.5):
        k = np.arange(int(0.22 * SR)) / SR
        f = 880 if int(round(beep * 2)) % 2 == 0 else 660
        add(np.sign(np.sin(2 * np.pi * f * k)) * 0.07 * np.minimum(k / 0.01, 1) * np.exp(-k / 0.3), beep)
    # the boss's roar: a sawtooth sweeping down, a little broken up
    k = np.arange(int(1.6 * SR)) / SR
    saw = 2 * ((110 - 55 * k / 1.6) * k % 1) - 1
    roar = lowpass(np.tanh(saw * 3), 900) * np.exp(-k / 0.9) * 0.55
    add(roar, 18.6)
    # a riser into the end card, then a soft chord under the logo
    k = np.arange(int(3.2 * SR)) / SR
    noise = rng.standard_normal(len(k))
    rise = lowpass(noise, 200) + (np.sin(2 * np.pi * (200 + 1500 * (k / 3.2) ** 2) * k)) * 0.15
    add(rise * (k / 3.2) ** 2 * 0.5, 22.8)
    k = np.arange(int(4.2 * SR)) / SR
    chord = (np.sin(2 * np.pi * 220 * k) + np.sin(2 * np.pi * 261.6 * k) + np.sin(2 * np.pi * 329.6 * k)) * 0.09 * np.exp(-k / 2.5)
    add(chord, END_T)
    kick = np.sin(2 * np.pi * (60 - 30 * np.arange(int(1.2 * SR)) / SR) * np.arange(int(1.2 * SR)) / SR) * np.exp(-np.arange(int(1.2 * SR)) / SR / 0.3)
    add(kick, END_T, 1.0)
    # the dip at both ends
    L *= np.minimum(1.0, np.minimum(t / 0.6, (DUR - t) / 0.7))
    L = np.tanh(L * 0.9)
    L /= max(1e-6, np.abs(L).max())
    L *= 0.72
    st = np.stack([L, L], 1)
    # a hair of width: the right channel a few samples late
    st[:, 1] = np.roll(L, 31)
    return (st * 32767).astype(np.int16)

def write_wav(path, data):
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())

def render(name, W, H, wav):
    sources = {s["src"]: load(s["src"]) for s in SHOT_LIST}
    logo = Image.open(f"{PROMO}/../logo/last-town-logo.png").convert("RGBA")
    vig = vignette(W, H)
    bg_cache = {}
    cmd = [
        "ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-i", wav, "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
        "-shortest", "-movflags", "+faststart", f"{OUT}/{name}",
    ]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for f in range(int(DUR * FPS)):
        img = frame_at(f / FPS, W, H, sources, vig, logo, bg_cache)
        p.stdin.write(img.tobytes())
    p.stdin.close()
    p.wait()
    print("wrote", f"{OUT}/{name}")

if __name__ == "__main__":
    import os
    os.makedirs(OUT, exist_ok=True)
    wav = f"{OUT}/trailer-sound.wav"
    write_wav(wav, synth())
    only = sys.argv[5] if len(sys.argv) > 5 else "both"
    if only in ("both", "16x9"):
        render("trailer-16x9.mp4", 1920, 1080, wav)
    if only in ("both", "9x16"):
        render("trailer-9x16.mp4", 1080, 1920, wav)
