# Draws the app icons: three test tubes with color layers. Run: python3 tools/make-icons.py
import numpy as np
from PIL import Image, ImageDraw
def icon(size, pad=0.0):
    S = size * 4
    im = Image.new('RGB', (S, S))
    d = ImageDraw.Draw(im)
    for y in range(S):
        t = y / S
        d.line([(0, y), (S, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip((248, 236, 228), (222, 224, 246))))
    cols = [[(232, 67, 79), (245, 154, 35), (232, 67, 79), (255, 210, 63)], [(92, 198, 242)] * 3, [(141, 82, 214), (255, 210, 63), (141, 82, 214), (245, 154, 35)]]
    inner = S * (1 - 2 * pad)
    tw = inner * 0.2; gap = inner * 0.09
    x0 = (S - (3 * tw + 2 * gap)) / 2
    th = inner * 0.66; y0 = (S - th) / 2 + inner * 0.02
    lw = int(S * 0.012)
    for k in range(3):
        x = x0 + k * (tw + gap)
        y = y0 - (inner * 0.06 if k == 1 else 0)
        box = [x, y, x + tw, y + th]
        mask = Image.new('L', (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle(box, radius=int(tw / 2) - 1, fill=255, corners=(False, False, True, True))
        im.paste(Image.blend(im, Image.new('RGB', (S, S), (255, 255, 255)), 0.5), (0, 0), mask)
        u = th * 0.2
        for j, c in enumerate(cols[k]):
            yb = y + th - j * u
            lay = Image.new('L', (S, S), 0)
            ImageDraw.Draw(lay).rectangle([x, yb - u - 2, x + tw, yb], fill=255)
            im.paste(c, (0, 0), Image.fromarray(np.minimum(np.array(lay), np.array(mask))))
        d = ImageDraw.Draw(im)
        d.rounded_rectangle(box, radius=int(tw / 2) - 1, outline=(90, 78, 130), width=lw, corners=(False, False, True, True))
        d.line([(x, y), (x + tw, y)], fill=(255, 255, 255), width=lw)
        d.rounded_rectangle([x - lw * 1.2, y - lw * 1.4, x + tw + lw * 1.2, y + lw * 0.6], radius=lw, fill=(255, 255, 255), outline=(90, 78, 130), width=int(lw * 0.8))
    return im.resize((size, size), Image.LANCZOS)
icon(192).save('icons/icon-192.png'); icon(512).save('icons/icon-512.png')
icon(180).save('icons/apple-touch-icon.png'); icon(512, 0.1).save('icons/icon-maskable-512.png')
