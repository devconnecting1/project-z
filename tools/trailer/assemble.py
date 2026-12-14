#!/usr/bin/env python3
"""
The last step of the Last Town trailer (the workflow .github/workflows/trailer.yml runs it): the frames the game's own
renderer drew (tools/render-map.mjs --film, from tools/trailer/director.mjs) become a film.

  python3 tools/trailer/assemble.py --frames <dir of f_00000.png> --events events.json --font font.json \
          --logo docs/promo/logo/last-town-logo.png --out <dir> [--version 0.2.2] [--only 16x9|9x16|stills]

  * the picture: a light grade, a vignette, film grain, dips to black on every cut, cinematic bars on the wide cut; our own
    words in the game's 5 x 7 pixel font; an end card with the logo (the title card of the store page's art)
  * the sound: ORIGINAL, synthesised here (a drone, a heartbeat that quickens, the rain at night, and every gunshot, blade
    swing, hit and kill laid on the exact frame the director wrote in events.json), so there is no music licence to worry about
  * outputs: trailer-16x9.mp4 (YouTube, 1920 x 1080), trailer-9x16.mp4 (Shorts, TikTok, Reels, 1080 x 1920) and stills/*.png
    (key frames with the title, for the store page and social posts)
"""
import argparse, glob, json, math, os, subprocess, wave
import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("--frames", required=True)
ap.add_argument("--events", required=True)
ap.add_argument("--font", required=True)
ap.add_argument("--logo", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--version", default="")
ap.add_argument("--only", default="all")
ap.add_argument("--update", default="")  # the newest update of the notes (tools/trailer/export-update.mjs): the cards say what changed
A = ap.parse_args()

FPS, SR = 24, 44100
FONT = json.load(open(A.font))
EV = json.load(open(A.events))
FILES = sorted(glob.glob(os.path.join(A.frames, "f_*.png")))
N = len(FILES)
FILM_S = N / FPS
END_S = 3.6
DUR = FILM_S + END_S
RED, WHITE, GOLD = (232, 64, 64), (245, 245, 245), (247, 190, 60)
CUTS = [96, 240, 360, 528]  # the scene changes of the director (frames)
LOGO = Image.open(A.logo).convert("RGBA")
os.makedirs(A.out, exist_ok=True)

WORDS = [  # (from s, to s, [(line, colour)], where)
    (0.6, 3.4, [("THE TOWN FELL IN DAYS.", WHITE)], "low"),
    (4.3, 6.2, [("RUN.", RED)], "low"),
    (7.0, 9.8, [("HOLD THE STREET.", WHITE)], "low"),
    (10.4, 14.4, [("EVERY BLADE COUNTS.", WHITE)], "low"),
    (15.4, 21.0, [("SURVIVE THE NIGHT.", GOLD)], "low"),
    (22.5, 26.4, [("EVERY TOWN IS NEW.", WHITE)], "low"),
]


def text_img(text, scale, color):
    adv = 6 * scale
    img = Image.new("RGBA", (max(1, len(text) * adv) + 2 * scale, 7 * scale + 2 * scale), (0, 0, 0, 0))
    px = img.load()
    for pass_ in (0, 1):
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
                            if pass_ == 0:
                                px[X + scale, Y + scale] = (0, 0, 0, 210)
                            else:
                                px[X, Y] = color + (255,)
    return img


def put_text(canvas, lines, W, H, y_frac, alpha):
    if alpha <= 0:
        return
    longest = max(len(t) for t, _ in lines)
    scale = max(2, min(int(round(W / 1920 * 9)) if W > H else int(round(W / 1080 * 8)), int(0.9 * W / (longest * 6))))
    y = int(H * y_frac)
    for t, c in lines:
        im = text_img(t, scale, c)
        if alpha < 1:
            im.putalpha(im.getchannel("A").point(lambda v: int(v * alpha)))
        canvas.paste(im, ((W - im.width) // 2, y), im)
        y += im.height + 3 * scale


def vignette(W, H):
    y, x = np.ogrid[:H, :W]
    d = ((x - W / 2) / (W / 2)) ** 2 + ((y - H / 2) / (H / 2)) ** 2
    return (1 - np.clip(d - 0.5, 0, 1) * 0.5)[..., None].astype(np.float32)


rng = np.random.default_rng(11)


def grade(img, vig, k):
    arr = np.asarray(img.convert("RGB")).astype(np.float32)
    arr = 255.0 * (arr / 255.0) ** 1.05
    arr[..., 0] *= 1.03
    arr[..., 2] *= 0.98
    arr *= vig
    arr += rng.normal(0, 2.4, arr.shape[:2])[..., None]
    return np.clip(arr, 0, 255).astype(np.uint8)


def dip(t, fade_in=0.5, fade_out=0.6):
    f = min(1.0, t / fade_in, (DUR - t) / fade_out)
    for c in CUTS:
        d = abs(t - c / FPS)
        f = min(f, 0.25 + 0.75 * min(1.0, d / 0.14))
    return max(0.0, f)


def compose(i, mode, vig):
    t = i / FPS
    if i < N:
        src = Image.open(FILES[i]).convert("RGB")
    else:
        src = Image.open(FILES[-1]).convert("RGB")
    if mode == "v":
        w, h = src.size
        cw = int(h * 9 / 16)
        src = src.crop(((w - cw) // 2, 0, (w - cw) // 2 + cw, h)).resize((1080, 1920), Image.NEAREST)
    W, H = src.size
    arr = grade(src, vig, i)
    if i >= N:
        arr = (arr * max(0.0, 0.35 - 0.1 * (t - FILM_S))).astype(np.uint8)
    canvas = Image.fromarray(arr)
    if mode == "h":  # cinematic bars
        bar = int(H * 0.085)
        arr2 = np.asarray(canvas).copy()
        arr2[:bar] = 0
        arr2[H - bar:] = 0
        canvas = Image.fromarray(arr2)
    for (a, b, lines, where) in WORDS:
        if a <= t <= b:
            put_text(canvas, lines, W, H, 0.74 if mode == "h" else 0.62, min(1.0, (t - a) / 0.25, (b - t) / 0.25))
    if i >= N:
        q = t - FILM_S
        la = min(1.0, q / 0.6)
        lw = int(W * (0.6 if mode == "h" else 0.86))
        lg = LOGO.resize((lw, int(LOGO.height * lw / LOGO.width)), Image.NEAREST)
        lg.putalpha(lg.getchannel("A").point(lambda v: int(v * la)))
        canvas.paste(lg, ((W - lw) // 2, int(H * 0.30)), lg)
        ca = min(1.0, max(0.0, (q - 0.8) / 0.5))
        lines = [("PLAY FREE ON ROBLOX", GOLD)]
        if A.version:
            lines.append((f"BETA {A.version}", (190, 190, 190)))
        put_text(canvas, lines, W, H, 0.6 if mode == "h" else 0.52, ca)
    f = dip(t)
    if f < 1:
        canvas = Image.fromarray((np.asarray(canvas).astype(np.float32) * f).astype(np.uint8))
    return canvas


# ------------------------------------------------------------------ the sound
def synth():
    n = int(DUR * SR)
    t = np.arange(n) / SR
    r = np.random.default_rng(7)
    L = np.zeros(n)

    def add(sig, at, gain=1.0):
        i = int(at * SR)
        if i < 0:
            sig = sig[-i:]
            i = 0
        if i >= n or len(sig) == 0:
            return
        j = min(n, i + len(sig))
        L[i:j] += sig[: j - i] * gain

    def lp(x, c):
        a = math.exp(-2 * math.pi * c / SR)
        y = np.zeros_like(x)
        s = 0.0
        for k, v in enumerate(x):
            s = a * s + (1 - a) * v
            y[k] = s
        return y

    swell = np.clip(t / FILM_S, 0, 1) ** 1.2
    L += (np.sin(2 * np.pi * 55 * t) * 0.20 + np.sin(2 * np.pi * 55.6 * t) * 0.14 + np.sin(2 * np.pi * 82.4 * t) * 0.10) * (0.3 + 0.7 * swell)
    L += lp(r.standard_normal(n), 400) * 0.30 * (0.2 + swell)
    # the rain of the night scene
    rain = np.clip((t - 15.4) / 1.5, 0, 1) * np.clip((22.0 - t) / 1.0, 0, 1)
    hiss = r.standard_normal(n)
    hiss = hiss - lp(hiss, 1500)
    L += hiss * 0.05 * rain
    # the heartbeat, quickening
    bt = 1.0
    while bt < FILM_S:
        bpm = 60 + 62 * (bt / FILM_S)
        for off, g in ((0.0, 0.55), (0.27, 0.4)):
            k = np.arange(int(0.22 * SR)) / SR
            add(np.sin(2 * np.pi * (58 - 20 * k / 0.22) * k) * np.exp(-k / 0.06), bt + off, g)
        bt += 60.0 / bpm
    for e in EV["events"]:
        at = e["t"]
        if e["kind"] == "shot":
            k = np.arange(int((0.5 if e.get("rifle") else 0.4) * SR)) / SR
            c = r.standard_normal(len(k)) * np.exp(-k / (0.07 if e.get("rifle") else 0.05))
            c = c - lp(c, 450)
            body = np.sin(2 * np.pi * (70 if e.get("rifle") else 95) * k) * np.exp(-k / 0.1)
            add(c * (0.6 if e.get("rifle") else 0.55) + body * 0.5, at, 1.0)
        elif e["kind"] == "swing":
            k = np.arange(int(0.22 * SR)) / SR
            w = lp(r.standard_normal(len(k)), 2200) * np.sin(np.pi * k / 0.22)
            add(w * 0.35, at)
        elif e["kind"] == "meleeHit":
            k = np.arange(int(0.25 * SR)) / SR
            add(np.sin(2 * np.pi * (140 - 80 * k) * k) * np.exp(-k / 0.07) * 0.8 + lp(r.standard_normal(len(k)), 1200) * np.exp(-k / 0.04) * 0.4, at)
        elif e["kind"] == "kill":
            k = np.arange(int(0.7 * SR)) / SR
            saw = 2 * ((120 - 70 * k) * k % 1) - 1
            add(lp(np.tanh(saw * 3), 700) * np.exp(-k / 0.3) * 0.28, at + 0.03)
    for c in [c / FPS for c in CUTS]:
        k = np.arange(int(0.9 * SR)) / SR
        add(np.sin(2 * np.pi * (70 - 35 * k) * k) * np.exp(-k / 0.22) * 0.8 + lp(r.standard_normal(len(k)), 3000) * np.exp(-k / 0.05) * 0.3, c)
    k = np.arange(int(3.0 * SR)) / SR
    rise = lp(r.standard_normal(len(k)), 220) + np.sin(2 * np.pi * (200 + 1500 * (k / 3.0) ** 2) * k) * 0.15
    add(rise * (k / 3.0) ** 2 * 0.5, FILM_S - 3.0)
    k = np.arange(int(4.2 * SR)) / SR
    add((np.sin(2 * np.pi * 220 * k) + np.sin(2 * np.pi * 261.6 * k) + np.sin(2 * np.pi * 329.6 * k)) * 0.09 * np.exp(-k / 2.5), FILM_S)
    kk = np.arange(int(1.2 * SR)) / SR
    add(np.sin(2 * np.pi * (60 - 30 * kk) * kk) * np.exp(-kk / 0.3), FILM_S)
    L *= np.minimum(1.0, np.minimum(t / 0.6, (DUR - t) / 0.7))
    L = np.tanh(L * 0.9)
    L /= max(1e-6, np.abs(L).max())
    L *= 0.72
    st = np.stack([L, np.roll(L, 31)], 1)
    return (st * 32767).astype(np.int16)


# ------------------------------------------------------------------ the update's cards (images for the posts)
KIND_TAG = {"new": ("NEW", (110, 220, 140)), "changed": ("CHANGED", (120, 180, 255)), "fixed": ("FIXED", (247, 190, 60)),
            "removed": ("REMOVED", (232, 64, 64)), "balance": ("BALANCE", (200, 140, 255)), "known": ("KNOWN", (190, 190, 190)),
            "behind": ("UNDER THE HOOD", (190, 190, 190))}


def blurred(idx, W, H):
    from PIL import ImageFilter
    src = Image.open(FILES[min(idx, N - 1)]).convert("RGB")
    sw, sh = src.size
    scale = max(W / sw, H / sh)
    src = src.resize((int(sw * scale) + 1, int(sh * scale) + 1), Image.NEAREST)
    x0, y0 = (src.width - W) // 2, (src.height - H) // 2
    src = src.crop((x0, y0, x0 + W, y0 + H)).filter(ImageFilter.GaussianBlur(2))
    return Image.fromarray((np.asarray(src).astype(np.float32) * 0.42).astype(np.uint8))


def card(W, H, name, upd, frame_idx):
    canvas = blurred(frame_idx, W, H)
    tall = H > W
    pad = int(W * 0.07)
    scale_big = max(3, min(int(W / 1920 * 16), int(0.86 * W / (max(1, len(upd["title"])) * 6))))
    y = int(H * (0.10 if tall else 0.12))
    for t, c, sc in (("UPDATE", (190, 190, 190), max(3, int(W / 1920 * 8))), (f"BETA {upd['version']}", GOLD, max(3, int(W / 1920 * 9)))):
        im = text_img(t, sc, c)
        canvas.paste(im, (pad, y), im)
        y += im.height + 2 * sc
    y += int(H * 0.02)
    im = text_img(upd["title"].upper(), scale_big, WHITE)
    canvas.paste(im, (pad, y), im)
    y += im.height + int(H * 0.05)
    sc = max(2, min(int(W / 1920 * 7), int((W - 2 * pad) / (34 * 6))))
    shown = 0
    for sec in upd["sections"]:
        if shown >= (7 if tall else 5):
            break
        tag, col = KIND_TAG.get(sec["kind"], ("", WHITE))
        if sec["kind"] in ("known", "behind"):
            continue
        t1 = text_img(tag, sc, col)
        canvas.paste(t1, (pad, y), t1)
        t2 = text_img(sec["title"].upper()[:38], sc, WHITE)
        canvas.paste(t2, (pad + t1.width + 3 * sc, y), t2)
        y += t2.height + int(sc * 3.2)
        shown += 1
    lg = LOGO.resize((int(W * (0.5 if not tall else 0.8)), int(LOGO.height * W * (0.5 if not tall else 0.8) / LOGO.width)), Image.NEAREST)
    canvas.paste(lg, (pad, H - lg.height - int(H * 0.05)), lg)
    canvas.convert("RGB").save(os.path.join(A.out, "cards", name))


def make_cards():
    if not A.update:
        return
    upd = json.load(open(A.update))
    os.makedirs(os.path.join(A.out, "cards"), exist_ok=True)
    card(1920, 1080, "update-1920x1080.png", upd, 215)
    card(1080, 1920, "update-1080x1920.png", upd, 470)
    card(1280, 720, "thumbnail-1280x720.png", {**upd, "sections": upd["sections"][:3]}, 320)
    print("wrote cards")


def render(name, mode):
    wav = os.path.join(A.out, "trailer-sound.wav")
    W, H = (1920, 1080) if mode == "h" else (1080, 1920)
    vig = vignette(W, H)
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
           "-i", wav, "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
           "-shortest", "-movflags", "+faststart", os.path.join(A.out, name)]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(int(DUR * FPS)):
        p.stdin.write(compose(i, mode, vig).tobytes())
    p.stdin.close()
    p.wait()
    print("wrote", name)


if __name__ == "__main__":
    s = synth()
    with wave.open(os.path.join(A.out, "trailer-sound.wav"), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(s.tobytes())
    if A.only in ("all", "16x9"):
        render("trailer-16x9.mp4", "h")
    if A.only in ("all", "9x16"):
        render("trailer-9x16.mp4", "v")
    if A.only in ("all", "stills"):
        os.makedirs(os.path.join(A.out, "stills"), exist_ok=True)
        vig = vignette(1920, 1080)
        for name, fr in (("patrol", 70), ("chase", 150), ("gunfight", 215), ("melee", 320), ("horde", 470), ("dawn", 620)):
            compose(min(fr, N - 1), "h", vig).save(os.path.join(A.out, "stills", f"{name}.png"))
        # the title card
        compose(N + 40, "h", vig).save(os.path.join(A.out, "stills", "title.png"))
        print("wrote stills")
    if A.only in ("all", "cards"):
        make_cards()
