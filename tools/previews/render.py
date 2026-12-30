#!/usr/bin/env python3
"""Desenha as cenas anotadas por tools/previews/export.luau.

São desenhos feitos a partir do código do jogo (peças, câmera e interface), não capturas do Roblox:
materiais, fontes, sombras e o avatar são aproximações.

Uso: python3 tools/previews/render.py <scenes.json | log da CI> <pasta de saída>
Precisa de Pillow e numpy, e das fontes Liberation.
"""
import base64
import gzip
import json
import math
import os
import re
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

NEAR = 0.6
INSET = 58  # altura da barra do Roblox, fora da interface do jogo
FONTS = "/usr/share/fonts/truetype/liberation/"
FACES = {
    "Merriweather": "LiberationSerif-Bold.ttf",
    "GothamBold": "LiberationSans-Bold.ttf",
    "GothamMedium": "LiberationSans-Regular.ttf",
}
SUN = np.array([0.42, 0.78, 0.46]) / np.linalg.norm([0.42, 0.78, 0.46])
AMBIENT = np.array([0.60, 0.55, 0.72])
SUNLIGHT = np.array([0.66, 0.56, 0.46])
SKY_TOP = np.array([78, 60, 118]) / 255
SKY_LOW = np.array([158, 132, 184]) / 255


def load_scenes(path):
    text = open(path, encoding="utf-8", errors="replace").read()
    if text.lstrip().startswith("["):
        return json.loads(text)
    chunks, total = {}, None
    for line in text.splitlines():
        found = re.search(r"PV\|(\d+)\|([A-Za-z0-9+/=]+)", line)
        if found:
            chunks[int(found.group(1))] = found.group(2)
        end = re.search(r"PVEND\|(\d+)\|", line)
        if end:
            total = int(end.group(1))
    assert total and len(chunks) == total, f"log incompleto: {len(chunks)} de {total} pedaços"
    data = base64.b64decode("".join(chunks[i] for i in range(1, total + 1)))
    return json.loads(gzip.decompress(data))


# geometria -------------------------------------------------------------------
def basis(cf):
    position = np.array(cf[0:3], float)
    matrix = np.array([cf[3:6], cf[6:9], cf[9:12]], float).T  # colunas: direita, cima, trás
    return position, matrix


def faces_of(part):
    """Lista de (vértices no mundo, normal) de uma peça."""
    position, matrix = basis(part["cf"])
    size = np.array(part["size"], float)
    shape = part.get("shape", "Block")
    out = []
    if shape == "Cylinder":  # eixo X, como no Roblox
        radius, half, steps = min(size[1], size[2]) / 2, size[0] / 2, 28
        ring = [(math.cos(2 * math.pi * i / steps), math.sin(2 * math.pi * i / steps)) for i in range(steps)]
        for i in range(steps):
            (c0, s0), (c1, s1) = ring[i], ring[(i + 1) % steps]
            quad = [(-half, c0 * radius, s0 * radius), (half, c0 * radius, s0 * radius),
                    (half, c1 * radius, s1 * radius), (-half, c1 * radius, s1 * radius)]
            out.append((quad, (0, (c0 + c1) / 2, (s0 + s1) / 2)))
        for side in (-1, 1):
            out.append(([(side * half, c * radius, s * radius) for c, s in ring], (side, 0, 0)))
    elif shape == "Ball":
        radius, lat, lon = min(size) / 2, 8, 14
        def point(a, b):
            theta, phi = math.pi * a / lat, 2 * math.pi * b / lon
            return (radius * math.sin(theta) * math.cos(phi), radius * math.cos(theta),
                    radius * math.sin(theta) * math.sin(phi))
        for a in range(lat):
            for b in range(lon):
                quad = [point(a, b), point(a + 1, b), point(a + 1, b + 1), point(a, b + 1)]
                out.append((quad, tuple(np.mean(quad, axis=0) / radius)))
    else:
        hx, hy, hz = size / 2
        for axis, sign in ((0, 1), (0, -1), (1, 1), (1, -1), (2, 1), (2, -1)):
            half = [hx, hy, hz]
            u, w = [i for i in range(3) if i != axis]
            quad = []
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                corner = [0.0, 0.0, 0.0]
                corner[axis] = sign * half[axis]
                corner[u] = a * half[u]
                corner[w] = b * half[w]
                quad.append(tuple(corner))
            normal = [0, 0, 0]
            normal[axis] = sign
            out.append((quad, tuple(normal)))
    result = []
    for points, normal in out:
        world = np.array(points, float) @ matrix.T + position
        n = matrix @ np.array(normal, float)
        result.append((world, n / (np.linalg.norm(n) or 1)))
    return result


def avatar_parts(cf):
    position, matrix = basis(cf)
    skin, shirt, pants, hair = [0.91, 0.72, 0.57], [0.23, 0.36, 0.60], [0.18, 0.18, 0.25], [0.24, 0.15, 0.09]
    pieces = [
        ((0, 0, 0), (2, 2, 1), shirt), ((-1.5, 0, 0), (0.95, 2, 1), skin), ((1.5, 0, 0), (0.95, 2, 1), skin),
        ((-0.5, -2, 0), (0.95, 2, 1), pants), ((0.5, -2, 0), (0.95, 2, 1), pants),
        ((0, 1.62, 0), (1.22, 1.22, 1.22), skin), ((0, 2.32, 0.08), (1.36, 0.34, 1.4), hair),
    ]
    parts = []
    for offset, size, color in pieces:
        at = position + matrix @ np.array(offset, float)
        parts.append({"cf": [*at, *cf[3:]], "size": list(size), "color": color, "tr": 0, "mat": "SmoothPlastic"})
    return parts


class Camera:
    def __init__(self, scene, width, height, parts):
        self.width, self.height = width, height
        self.top = bool(scene.get("topDown"))
        if self.top:
            points = np.concatenate([face for part in parts for face, _ in faces_of(part)])
            low, high = points.min(axis=0), points.max(axis=0)
            self.center = (low + high) / 2
            self.scale = 0.94 * min(width / (high[0] - low[0]), height / (high[2] - low[2]))
            self.position = self.center + np.array([0, 1000.0, 0])
        else:
            self.position, self.matrix = basis(scene["camera"])
            self.focal = (height / 2) / math.tan(math.radians(scene.get("fov", 60)) / 2)

    def polygon(self, world):
        """Projeta um polígono: devolve (x, y, chave de profundidade, w, posição no mundo) por vértice."""
        if self.top:
            x = self.width / 2 + (world[:, 0] - self.center[0]) * self.scale
            y = self.height / 2 + (world[:, 2] - self.center[2]) * self.scale
            return np.column_stack([x, y, world[:, 1], np.ones(len(world)), world])
        local = (world - self.position) @ self.matrix
        depth = -local[:, 2]
        if np.all(depth < NEAR):
            return None
        if np.any(depth < NEAR):  # recorte no plano próximo
            points, values = [], []
            count = len(world)
            for i in range(count):
                j = (i + 1) % count
                a, b = depth[i], depth[j]
                if a >= NEAR:
                    points.append(local[i])
                    values.append(world[i])
                if (a >= NEAR) != (b >= NEAR):
                    t = (NEAR - a) / (b - a)
                    points.append(local[i] + (local[j] - local[i]) * t)
                    values.append(world[i] + (world[j] - world[i]) * t)
            local, world = np.array(points), np.array(values)
            depth = -local[:, 2]
        x = self.width / 2 + self.focal * local[:, 0] / depth
        y = self.height / 2 - self.focal * local[:, 1] / depth
        return np.column_stack([x, y, 1 / depth, 1 / depth, world])


def triangles(poly):
    for i in range(1, len(poly) - 1):
        yield poly[[0, i, i + 1]]


def cover(tri, width, height):
    """Pixels dentro do triângulo: (fatias, máscara, pesos baricêntricos)."""
    xs, ys = tri[:, 0], tri[:, 1]
    x0, x1 = max(int(math.floor(xs.min())), 0), min(int(math.ceil(xs.max())) + 1, width)
    y0, y1 = max(int(math.floor(ys.min())), 0), min(int(math.ceil(ys.max())) + 1, height)
    if x0 >= x1 or y0 >= y1:
        return None
    area = (xs[1] - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (ys[1] - ys[0])
    if abs(area) < 1e-9:
        return None
    px = np.arange(x0, x1, dtype=np.float64) + 0.5
    py = np.arange(y0, y1, dtype=np.float64)[:, None] + 0.5
    b1 = ((px - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (py - ys[0])) / area
    b2 = ((xs[1] - xs[0]) * (py - ys[0]) - (px - xs[0]) * (ys[1] - ys[0])) / area
    b0 = 1 - b1 - b2
    inside = (b0 >= -1e-6) & (b1 >= -1e-6) & (b2 >= -1e-6)
    if not inside.any():
        return None
    return (slice(y0, y1), slice(x0, x1)), inside, (b0, b1, b2)


def shadow_map(solid, focus, radius=110.0, size=2048):
    """Profundidade vista do sol ao redor de `focus`."""
    right = np.cross([0, 1, 0], SUN)
    right /= np.linalg.norm(right)
    up = np.cross(SUN, right)
    scale = size / (2 * radius)
    depth = np.full((size, size), -1e9, np.float32)

    def project(world):
        rel = world - focus
        return np.column_stack([rel @ right * scale + size / 2, rel @ up * scale + size / 2, rel @ SUN])

    for face, _ in solid:
        poly = project(face)
        for tri in triangles(poly):
            found = cover(tri, size, size)
            if not found:
                continue
            area, inside, (b0, b1, b2) = found
            value = (b0 * tri[0, 2] + b1 * tri[1, 2] + b2 * tri[2, 2]).astype(np.float32)
            block = depth[area]
            better = inside & (value > block)
            block[better] = value[better]
    return project, depth


def hash01(a, b, c):
    n = (a * 374761393 + b * 668265263 + c * 1274126177) & 0x7FFFFFFF
    n = ((n ^ (n >> 13)) * 1103515245) & 0x7FFFFFFF
    return (n % 1000) / 1000.0


def texture(material, world, normal):
    """Variação leve de cor para o material não ficar chapado."""
    def cells(size):
        q = np.floor((world + normal * 0.01) / size).astype(np.int64)
        return hash01(q[:, 0], q[:, 1], q[:, 2]) - 0.5

    if material == "Grass":
        return 1 + 0.16 * cells(0.8) + 0.08 * cells(3.5)
    if material in ("Cobblestone", "Slate", "Rock", "Granite"):
        value = 1 + 0.24 * cells(1.6)
        edge = (np.mod(world[:, 0], 1.6) < 0.12) | (np.mod(world[:, 2], 1.6) < 0.12)
        return np.where(edge, value * 0.82, value)
    if material in ("Wood", "WoodPlanks"):
        return 1 + 0.10 * cells(0.5)
    if material == "Brick":
        row = np.floor(world[:, 1] / 0.9)
        along = world[:, 0] + world[:, 2] + row * 1.1
        mortar = (np.mod(world[:, 1], 0.9) < 0.1) | (np.mod(along, 2.2) < 0.1)
        return np.where(mortar, 1.22, 1 + 0.12 * cells(1.1))
    if material == "Ground":
        return 1 + 0.14 * cells(1.1)
    return np.ones(len(world))


def draw_world(scene, width, height):
    parts = list(scene["parts"])
    for cf in scene.get("avatars", []):
        parts += avatar_parts(cf)
    camera = Camera(scene, width, height, parts)

    solid, glass = [], []
    for part in parts:
        color = np.array(part["color"] or [0.64, 0.64, 0.64], float)
        for face, normal in faces_of(part):
            if not camera.top and np.dot(normal, camera.position - face.mean(axis=0)) <= 0:
                if part["tr"] <= 0.02:
                    solid_shadow = (face, normal, color, part["mat"], False)
                    solid.append(solid_shadow)
                continue
            item = (face, normal, color, part["mat"], True)
            if part["tr"] > 0.02:
                glass.append((item, part["tr"]))
            else:
                solid.append(item)

    zbuffer = np.full((height, width), -1e18, np.float64)
    owner = np.full((height, width), -1, np.int32)
    places = np.zeros((height, width, 3), np.float32)
    for index, (face, _, _, _, visible) in enumerate(solid):
        if not visible:
            continue
        poly = camera.polygon(face)
        if poly is None:
            continue
        for tri in triangles(poly):
            found = cover(tri, width, height)
            if not found:
                continue
            area, inside, weights = found
            key = sum(b * tri[i, 2] for i, b in enumerate(weights))
            block = zbuffer[area]
            better = inside & (key > block)
            if not better.any():
                continue
            block[better] = key[better]
            owner[area][better] = index
            picked = [b[better] * tri[i, 3] for i, b in enumerate(weights)]
            total = picked[0] + picked[1] + picked[2]
            places[area][better] = sum(p[:, None] * tri[i, 4:7] for i, p in enumerate(picked)) / total[:, None]

    ramp = np.linspace(0, 1, height)[:, None, None]
    image = (SKY_TOP * (1 - ramp) + SKY_LOW * ramp) * np.ones((height, width, 1))
    glow = np.zeros((height, width, 3), np.float32)

    focus = np.array(scene.get("focus") or (camera.center if camera.top else camera.position), float)
    casters = [(face, normal) for face, normal, _, material, _ in solid if material != "Neon" and face[:, 1].max() > 0.6]
    project, sun_depth = shadow_map(casters, focus, 260.0 if camera.top else 110.0)

    hit = owner >= 0
    ids = owner[hit]
    worlds = places[hit].astype(np.float64)
    colors = np.zeros((len(ids), 3))
    order = np.argsort(ids, kind="stable")
    unique, starts = np.unique(ids[order], return_index=True)
    ends = list(starts[1:]) + [len(order)]
    for face_id, start, end in zip(unique, starts, ends):
        where = order[start:end]
        _, normal, color, material, _ = solid[face_id]
        if material == "Neon":
            colors[where] = np.clip(color * 1.08 + 0.06, 0, 1)
            continue
        at = worlds[where]
        facing = max(float(np.dot(normal, SUN)), 0.0)
        lit = np.ones(len(where))
        if facing > 0:
            spot = project(at + normal * 0.25)
            total = np.zeros(len(where))
            for dx in (-1.2, 0, 1.2):
                for dy in (-1.2, 0, 1.2):
                    col = np.clip((spot[:, 0] + dx).astype(int), 0, sun_depth.shape[1] - 1)
                    row = np.clip((spot[:, 1] + dy).astype(int), 0, sun_depth.shape[0] - 1)
                    total += spot[:, 2] + 0.15 >= sun_depth[row, col]
            lit = total / 9
        # as faces de lado ficam um pouco mais escuras, para o volume aparecer
        side = 0.86 + 0.14 * max(float(normal[1]), 0.0)
        light = AMBIENT * side + SUNLIGHT * facing * lit[:, None]
        colors[where] = np.clip(color * light * texture(material, at, normal)[:, None], 0, 1)
    image[hit] = colors

    # névoa leve ao longe
    if not camera.top:
        depth = np.where(hit, 1 / np.maximum(zbuffer, 1e-9), 0)
        haze = np.clip((depth - 60) / 260, 0, 0.55) * hit
        image = image * (1 - haze[..., None]) + SKY_LOW * haze[..., None]

    for face_id, (_, _, color, material, _) in enumerate(solid):
        if material == "Neon":
            glow[owner == face_id] = color

    glass.sort(key=lambda g: -np.linalg.norm(g[0][0].mean(axis=0) - camera.position))
    for (face, normal, color, material, _), transparency in glass:
        poly = camera.polygon(face)
        if poly is None:
            continue
        shade = color * 1.05 if material == "Neon" else color * (AMBIENT + SUNLIGHT * max(np.dot(normal, SUN), 0))
        shade = np.clip(shade, 0, 1)
        alpha = 1 - transparency
        for tri in triangles(poly):
            found = cover(tri, width, height)
            if not found:
                continue
            area, inside, weights = found
            key = sum(b * tri[i, 2] for i, b in enumerate(weights))
            bias = 0.05 if camera.top else 2e-4
            better = inside & (key > zbuffer[area] - bias)
            block = image[area]
            block[better] = block[better] * (1 - alpha) + shade * alpha
            if material == "Neon":
                glow[area][better] = np.maximum(glow[area][better], color * alpha)

    bloom = Image.fromarray((np.clip(glow, 0, 1) * 255).astype(np.uint8))
    base = Image.fromarray((np.clip(image, 0, 1) * 255).astype(np.uint8))
    for radius, strength in ((width / 260, 0.75), (width / 80, 0.55)):
        soft = bloom.filter(ImageFilter.GaussianBlur(radius)).point(lambda p: int(p * strength))
        base = ImageChops.screen(base, soft)
    return base.convert("RGBA"), camera


# interface -------------------------------------------------------------------
_fonts = {}


def font(name, size):
    key = (name, max(1, int(round(size))))
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(FONTS + FACES.get(name, "LiberationSans-Regular.ttf"), key[1])
    return _fonts[key]


def rgba(color, transparency):
    color = color or [0.64, 0.64, 0.65]
    return tuple(int(round(c * 255)) for c in color) + (int(round(255 * (1 - (transparency or 0)))),)


def paste(canvas, layer, x, y):
    x, y = int(round(x)), int(round(y))
    left, top = max(-x, 0), max(-y, 0)
    if left >= layer.width or top >= layer.height or x >= canvas.width or y >= canvas.height:
        return
    canvas.alpha_composite(layer, (max(x, 0), max(y, 0)), (left, top))


def wrap(text, face, width):
    lines = []
    for paragraph in text.split("\n"):
        line = ""
        for word in paragraph.split(" "):
            attempt = (line + " " + word).strip()
            if line and face.getlength(attempt) > width:
                lines.append(line)
                line = word
            else:
                line = attempt
        lines.append(line)
    return lines


def draw_text(canvas, node, x, y, w, h, scale, ss):
    text = node.get("text") or ""
    alpha = 1 - (node.get("tt") or 0)
    if not text or alpha <= 0:
        return
    name = node.get("font", "")
    if node.get("scaled"):
        size = h * 0.92
        while size > 6 and font(name, size).getlength(text) > w:
            size -= 1
        lines = [text]
    else:
        size = (node.get("ts") or 14) * scale * ss * 0.93
        face = font(name, size)
        lines = wrap(text, face, w + 2) if node.get("wrapped") else text.split("\n")
    face = font(name, size)
    step = size * 1.14
    stroke = ss if (node.get("st") is not None and node["st"] < 1) else 0
    margin = int(size) + stroke + 4
    total = step * len(lines)
    width = max(int(w), int(max(face.getlength(line) for line in lines))) + margin * 2
    layer = Image.new("RGBA", (width, int(max(h, total)) + margin * 2))
    draw = ImageDraw.Draw(layer)
    ya = node.get("ya", "Center")
    start = 0 if ya == "Top" else (h - total) if ya == "Bottom" else (h - total) / 2
    fill = rgba(node.get("tc") or [0.1, 0.1, 0.1], 1 - alpha)
    for index, line in enumerate(lines):
        length = face.getlength(line)
        xa = node.get("xa", "Center")
        offset = 0 if xa == "Left" else (w - length) if xa == "Right" else (w - length) / 2
        at = (margin + offset, margin + start + index * step)
        draw.text(at, line, font=face, fill=fill, stroke_width=stroke,
                  stroke_fill=(8, 6, 14, int(255 * (1 - (node.get("st") or 1)) * alpha)) if stroke else None)
    paste(canvas, layer, x - margin, y - margin)


def draw_box(canvas, node, x, y, w, h, scale, ss):
    if w < 1 or h < 1:
        return
    corner = node.get("corner")
    radius = 0 if not corner else min(corner[0] * min(w, h) + corner[1] * scale * ss, min(w, h) / 2)
    stroke = node.get("stroke")
    pad = int((stroke["width"] * scale * ss if stroke else 0) + 2)
    size = (int(round(w)) + pad * 2, int(round(h)) + pad * 2)
    box = [pad, pad, pad + int(round(w)) - 1, pad + int(round(h)) - 1]
    background = node.get("bgT") or 0
    if background < 1:
        layer = Image.new("RGBA", size)
        ImageDraw.Draw(layer).rounded_rectangle(box, radius=radius, fill=rgba(node.get("bg"), background))
        paste(canvas, layer, x - pad, y - pad)
    if stroke and stroke["t"] < 1:
        width = max(1, int(round(stroke["width"] * scale * ss)))
        layer = Image.new("RGBA", size)
        outer = [box[0] - width, box[1] - width, box[2] + width, box[3] + width]
        ImageDraw.Draw(layer).rounded_rectangle(outer, radius=radius + width if radius else 0,
                                                outline=rgba(stroke["color"], stroke["t"]), width=width)
        paste(canvas, layer, x - pad, y - pad)


def measure(node, pw, ph, parent_scale, ss):
    scale = node.get("scale") or 1
    size = node.get("size") or [0, 0, 0, 0]
    w = (size[0] * pw + size[1] * parent_scale * ss) * scale
    h = (size[2] * ph + size[3] * parent_scale * ss) * scale
    ratio = node.get("aspect")
    if ratio and w > 0 and h > 0:
        if w / h > ratio:
            w = h * ratio
        else:
            h = w / ratio
    return w, h, parent_scale * scale


def draw_node(canvas, node, rect, parent_scale, ss, forced=None):
    if not node.get("visible", True):
        return
    px, py, pw, ph = rect
    w, h, scale = measure(node, pw, ph, parent_scale, ss)
    if forced:
        x, y = forced
    else:
        pos = node.get("pos") or [0, 0, 0, 0]
        anchor = node.get("anchor") or [0, 0]
        x = px + pos[0] * pw + pos[1] * parent_scale * ss - anchor[0] * w
        y = py + pos[2] * ph + pos[3] * parent_scale * ss - anchor[1] * h
    draw_box(canvas, node, x, y, w, h, scale, ss)
    if node["c"] in ("TextLabel", "TextButton"):
        draw_text(canvas, node, x, y, w, h, scale, ss)
    draw_children(canvas, node, (x, y, w, h), scale, ss)


def draw_children(canvas, node, rect, scale, ss):
    children = node.get("children") or []
    layout = node.get("list")
    if not layout:
        for child in sorted(children, key=lambda c: c.get("z") or 1):
            draw_node(canvas, child, rect, scale, ss)
        return
    x, y, w, h = rect
    shown = sorted((c for c in children if c.get("visible", True)), key=lambda c: c.get("order", 0))
    sizes = [measure(c, w, h, scale, ss)[:2] for c in shown]
    across = layout["dir"] == "Horizontal"
    gap = layout["pad"][0] * (w if across else h) + layout["pad"][1] * scale * ss
    used = sum(s[0 if across else 1] for s in sizes) + gap * max(len(shown) - 1, 0)
    align = layout["halign"] if across else layout["valign"]
    room = w if across else h
    cursor = 0 if align in ("Left", "Top") else (room - used) if align in ("Right", "Bottom") else (room - used) / 2
    for child, (cw, ch) in zip(shown, sizes):
        if across:
            other = {"Top": 0, "Center": (h - ch) / 2, "Bottom": h - ch}[layout["valign"]]
            draw_node(canvas, child, rect, scale, ss, forced=(x + cursor, y + other))
            cursor += cw + gap
        else:
            other = {"Left": 0, "Center": (w - cw) / 2, "Right": w - cw}[layout["halign"]]
            draw_node(canvas, child, rect, scale, ss, forced=(x + other, y + cursor))
            cursor += ch + gap


def draw_interface(canvas, scene, camera, ss):
    for board in scene.get("billboards", []):
        if camera.top:
            break
        world = np.array(board["pos"], float)
        if np.linalg.norm(world - camera.position) > (board.get("max") or 1e9):
            continue
        local = (world - camera.position) @ camera.matrix
        if -local[2] < NEAR:
            continue
        cx = camera.width / 2 + camera.focal * local[0] / -local[2]
        cy = camera.height / 2 - camera.focal * local[1] / -local[2]
        w, h = board["size"][1] * ss, board["size"][3] * ss
        for child in board["children"]:
            draw_node(canvas, child, (cx - w / 2, cy - h / 2, w, h), 1, ss)
    for screen in sorted(scene.get("screens", []), key=lambda s: s.get("order", 0)):
        if not screen.get("enabled", True):
            continue
        top = INSET * ss if screen.get("inset") else 0
        rect = (0, top, canvas.width, canvas.height - top)
        for child in sorted(screen["children"], key=lambda c: c.get("z") or 1):
            draw_node(canvas, child, rect, 1, ss)


def render(scene, path):
    width, height = (int(v) for v in scene["viewport"])
    out = 1.0 if width >= 1000 else 1.6
    ss = 2 if width >= 1000 else 3
    if scene.get("topDown"):
        image, camera = draw_world(scene, width * ss, height * ss)
    else:
        image, camera = draw_world(scene, width * ss, height * ss)
        draw_interface(image, scene, camera, ss)
    final = image.resize((int(width * out), int(height * out)), Image.LANCZOS).convert("RGB")
    bar = 44
    page = Image.new("RGB", (final.width, final.height + bar), (14, 11, 24))
    page.paste(final, (0, 0))
    draw = ImageDraw.Draw(page)
    draw.text((14, final.height + 11), scene.get("title") or scene["name"], font=font("GothamBold", 19), fill=(244, 236, 220))
    note = "desenho feito do código, não é captura do Roblox"
    face = font("GothamMedium", 15)
    draw.text((page.width - face.getlength(note) - 14, final.height + 14), note, font=face, fill=(172, 162, 190))
    page.save(path, optimize=True)
    return path


def main():
    source, target = sys.argv[1], sys.argv[2]
    only = sys.argv[3:]
    os.makedirs(target, exist_ok=True)
    for index, scene in enumerate(load_scenes(source), 1):
        if only and scene["name"] not in only:
            continue
        print(render(scene, os.path.join(target, f"{index:02d}-{scene['name']}.png")))


if __name__ == "__main__":
    main()
