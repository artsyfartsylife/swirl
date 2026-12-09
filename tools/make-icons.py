"""Draws Swirl's home screen icons: three glossy test tubes on a deep violet
swirl. Run: python3 tools/make-icons.py (needs Pillow and numpy)."""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 2048  # drawn big, then shrunk for smooth edges


def hexrgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=float)


def background():
    y, x = np.mgrid[0:S, 0:S] / S
    top, bot = hexrgb('#8a46f5'), hexrgb('#24106e')
    t = y[..., None]
    img = top * (1 - t) + bot * t
    # warm glow behind the tubes
    d = np.sqrt((x - 0.5) ** 2 + ((y - 0.44) * 1.1) ** 2)
    glow = np.clip(1 - d / 0.62, 0, 1) ** 1.6
    img = img * (1 - 0.6 * glow[..., None]) + hexrgb('#ff6fb8') * 0.6 * glow[..., None]
    # soft swirl arms
    dx, dy = x - 0.5, y - 0.46
    r = np.sqrt(dx ** 2 + dy ** 2) + 1e-6
    th = np.arctan2(dy, dx)
    band = np.sin(3 * th + 7 * np.log(r))
    arm = np.clip(band, 0, 1) ** 2 * np.clip(r / 0.25, 0, 1) * np.clip(1.3 - r, 0, 1)
    img = img + 255 * 0.10 * arm[..., None]
    # darker corners
    v = np.clip((np.sqrt((x - 0.5) ** 2 + (y - 0.5) ** 2) - 0.45) / 0.35, 0, 1)
    img = img * (1 - 0.35 * v[..., None])
    im = Image.fromarray(np.clip(img, 0, 255).astype('uint8'), 'RGB').convert('RGBA')
    return im.filter(ImageFilter.GaussianBlur(S * 0.004))


def body_mask(x0, y0, x1, y1, inset=0):
    m = Image.new('L', (S, S), 0)
    d = ImageDraw.Draw(m)
    x0, y0, x1, y1 = x0 + inset, y0 + inset * 0.5, x1 - inset, y1 - inset
    r = (x1 - x0) / 2
    d.rectangle([x0, y0, x1, y1 - r], fill=255)
    d.ellipse([x0, y1 - 2 * r, x1, y1], fill=255)
    return m


def liquid(x0, x1, y1, layers, L, inner):
    """Liquid layers, shaded like a round glass tube."""
    arr = np.zeros((S, S, 4))
    ys, xs = np.mgrid[0:S, 0:S]
    u = (xs - x0) / (x1 - x0)
    light = 0.42 * np.exp(-((u - 0.30) / 0.11) ** 2)
    dark = 0.5 * np.clip(np.abs(u - 0.52) * 2, 0, 1) ** 2.6
    runs, k = [], 0
    while k < len(layers):
        e = k
        while e + 1 < len(layers) and layers[e + 1] == layers[k]:
            e += 1
        runs.append((k, e - k + 1, layers[k]))
        k = e + 1
    for k, n, c in runs:
        col = hexrgb(c)
        lo, hi = y1 - (k + n) * L, y1 - k * L
        if k == 0:
            hi = y1 + 5
        sel = (ys >= lo) & (ys < hi)
        tv = np.clip((ys - lo) / (n * L), 0, 1)
        base = col * (1 - 0.14 * tv[..., None])
        px = base * (1 - dark[..., None]) + 255 * light[..., None]
        arr[sel, :3] = px[sel]
        arr[sel, 3] = 255
    im = Image.fromarray(np.clip(arr, 0, 255).astype('uint8'), 'RGBA')
    out = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    out.paste(im, (0, 0), inner)
    # lighter surface on top of the liquid
    top = y1 - len(layers) * L
    w = x1 - x0
    surf = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sc = tuple(int(v) for v in np.clip(hexrgb(layers[-1]) * 0.55 + 255 * 0.45, 0, 255))
    ImageDraw.Draw(surf).ellipse([x0, top - w * 0.07, x1, top + w * 0.09], fill=sc + (255,))
    clip = Image.new('L', (S, S), 0)
    clip.paste(inner, (0, 0))
    surf.putalpha(Image.fromarray(np.minimum(np.array(surf.split()[3]), np.array(inner))))
    return Image.alpha_composite(out, surf)


def star(d, cx, cy, r, fill):
    pts = []
    for i in range(8):
        a = math.pi / 4 * i - math.pi / 2
        rr = r if i % 2 == 0 else r * 0.26
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    d.polygon(pts, fill=fill)


def draw(g=1.0):
    im = background()
    cx, cy = S * 0.5, S * 0.53
    tw, th, gap = S * 0.205 * g, S * 0.56 * g, S * 0.05 * g
    tubes = [
        ['#3d7bff', '#ff3d5e', '#ffd23f', '#4fd65a'],
        ['#2ee0e0', '#2ee0e0', '#2ee0e0', '#2ee0e0'],
        ['#ff9a1f', '#ff63c8', '#4fd65a', '#ffd23f'],
    ]
    y0, y1 = cy - th / 2, cy + th / 2
    # shadows
    sh = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    for i in range(3):
        x = cx + (i - 1) * (tw + gap)
        sd.ellipse([x - tw * 0.62, y1 - tw * 0.06, x + tw * 0.62, y1 + tw * 0.2], fill=(20, 0, 50, 150))
    im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(S * 0.012)))
    wall = tw * 0.075
    for i, layers in enumerate(tubes):
        x = cx + (i - 1) * (tw + gap)
        x0, x1 = x - tw / 2, x + tw / 2
        outer = body_mask(x0, y0, x1, y1)
        inner = body_mask(x0, y0, x1, y1, inset=wall)
        # glass fill
        glass = Image.new('RGBA', (S, S), (255, 255, 255, 0))
        glass.putalpha(outer.point(lambda v: v * 38 // 255))
        im = Image.alpha_composite(im, glass)
        L = (th - wall) * 0.205
        im = Image.alpha_composite(im, liquid(x0 + wall, x1 - wall, y1 - wall, layers, L, inner))
        # glass rim
        rim = Image.new('RGBA', (S, S), (255, 255, 255, 0))
        ring = np.clip(np.array(outer, dtype=int) - np.array(inner, dtype=int), 0, 255).astype('uint8')
        rim.putalpha(Image.fromarray(ring).point(lambda v: v * 215 // 255))
        im = Image.alpha_composite(im, rim)
        # shine strips
        hl = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        hd = ImageDraw.Draw(hl)
        hd.rounded_rectangle([x0 + tw * 0.17, y0 + th * 0.08, x0 + tw * 0.29, y1 - th * 0.2], radius=tw * 0.06, fill=(255, 255, 255, 170))
        hd.rounded_rectangle([x1 - tw * 0.2, y0 + th * 0.12, x1 - tw * 0.15, y1 - th * 0.35], radius=tw * 0.03, fill=(255, 255, 255, 80))
        hl = hl.filter(ImageFilter.GaussianBlur(S * 0.003))
        hl.putalpha(Image.fromarray(np.minimum(np.array(hl.split()[3]), np.array(outer))))
        im = Image.alpha_composite(im, hl)
        # lip
        lp = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        ld = ImageDraw.Draw(lp)
        lh = tw * 0.17
        ld.rounded_rectangle([x0 - tw * 0.1, y0 - lh * 0.55, x1 + tw * 0.1, y0 + lh * 0.45], radius=lh / 2, fill=(255, 255, 255, 235), outline=(210, 190, 255, 255), width=int(wall * 0.6))
        im = Image.alpha_composite(im, lp)
        if i == 1:  # the sorted tube gets a cork and sparkles
            ck = Image.new('RGBA', (S, S), (0, 0, 0, 0))
            cd = ImageDraw.Draw(ck)
            cw, chh = tw * 0.7, tw * 0.42
            cx0, cy0 = x - cw / 2, y0 - lh * 0.55 - chh * 0.78
            for k in range(int(cw)):
                u = k / cw
                f = 0.78 + 0.35 * math.exp(-((u - 0.35) / 0.18) ** 2) - 0.25 * abs(u - 0.5) ** 2 * 4
                col = tuple(int(min(255, c * f)) for c in (196, 140, 84))
                cd.line([cx0 + k, cy0, cx0 + k, cy0 + chh], fill=col + (255,))
            m = Image.new('L', (S, S), 0)
            ImageDraw.Draw(m).rounded_rectangle([cx0, cy0, cx0 + cw, cy0 + chh], radius=tw * 0.1, fill=255)
            ck.putalpha(m)
            im = Image.alpha_composite(im, ck)
    sx0, sy0 = cx, y0
    sp = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    spd = ImageDraw.Draw(sp)
    for (sx, sy, r) in [(sx0 + tw * 0.72, sy0 - tw * 0.62, tw * 0.28), (sx0 - tw * 0.78, sy0 - tw * 0.3, tw * 0.17), (sx0 - tw * 1.3, sy0 - tw * 0.8, tw * 0.12)]:
        spd.ellipse([sx - r * 0.7, sy - r * 0.7, sx + r * 0.7, sy + r * 0.7], fill=(255, 240, 200, 90))
    sp = sp.filter(ImageFilter.GaussianBlur(S * 0.012))
    spd = ImageDraw.Draw(sp)
    for (sx, sy, r) in [(sx0 + tw * 0.72, sy0 - tw * 0.62, tw * 0.28), (sx0 - tw * 0.78, sy0 - tw * 0.3, tw * 0.17), (sx0 - tw * 1.3, sy0 - tw * 0.8, tw * 0.12)]:
        star(spd, sx, sy, r, (255, 250, 225, 255))
    im = Image.alpha_composite(im, sp)
    return im.convert('RGB')


if __name__ == '__main__':
    import os
    here = os.path.join(os.path.dirname(__file__), '..', 'icons')
    full = draw(1.0)
    full.resize((1024, 1024), Image.LANCZOS).save('/tmp/icon/preview.png')
    for name, size in [('apple-touch-icon.png', 180), ('icon-192.png', 192), ('icon-512.png', 512)]:
        full.resize((size, size), Image.LANCZOS).save(os.path.join(here, name), optimize=True)
    draw(0.8).resize((512, 512), Image.LANCZOS).save(os.path.join(here, 'icon-maskable-512.png'), optimize=True)
    print('icons written')
