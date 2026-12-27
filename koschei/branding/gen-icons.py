"""Koschei icon set for the brand overlay (brand.json `assets`): the egg-and-needle of koschei/tools/icon.py as SVG/PNG/ICO.
Regenerate with `python3 koschei/branding/gen-icons.py` (needs Pillow); writes koschei/branding/assets/."""
import math, os
from PIL import Image, ImageDraw
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
BG, EGG, NEEDLE = '#182634', '#EEE8DA', '#D6AA48'
def egg_pts(n=180):
    pts = []
    for k in range(n):
        th = 2 * math.pi * k / n
        dy = 0.30 * math.sin(th); a = 0.215 * (1 + 0.18 * dy / 0.3)
        pts.append((0.5 + a * math.cos(th), 0.53 + dy))
    return pts
def needle_pts():
    x0, y0, x1, y1 = 0.30, 0.78, 0.72, 0.22
    vx, vy = x1 - x0, y1 - y0; L = math.hypot(vx, vy); nx, ny = -vy / L, vx / L
    side = []
    for i in range(21):
        t = i / 20; w = 0.012 * (0.4 + 0.6 * min(1, t * 4))
        side.append((x0 + vx * t, y0 + vy * t, w))
    left = [(x + nx * w, y + ny * w) for x, y, w in side]
    right = [(x - nx * w, y - ny * w) for x, y, w in side][::-1]
    return left + right
def path(pts, S):
    return 'M' + ' L'.join(f'{x*S:.1f} {y*S:.1f}' for x, y in pts) + 'Z'
def svg_full(S=1024):
    m, r = 0.08 * S, 0.18 * S
    return (f'<svg width="{S}" height="{S}" viewBox="0 0 {S} {S}" fill="none" xmlns="http://www.w3.org/2000/svg">\n'
            f'<rect x="{m:.2f}" y="{m:.2f}" width="{S-2*m:.2f}" height="{S-2*m:.2f}" rx="{r:.2f}" fill="{BG}"/>\n'
            f'<path d="{path(egg_pts(), S)}" fill="{EGG}"/>\n'
            f'<path d="{path(needle_pts(), S)}" fill="{NEEDLE}"/>\n</svg>\n')
def svg_favicon(color):
    S = 50  # same 50x50 box as the old favicons; egg outline and needle, scaled up to fill the box
    def tr(pts): return [((x - 0.5) * 1.45 + 0.5, (y - 0.53) * 1.45 + 0.5) for x, y in pts]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{S}" height="{S}" viewBox="0 0 {S} {S}" fill="none">\n'
            f'<path d="{path(tr(egg_pts()), S)}" stroke="{color}" stroke-width="3.6" stroke-linejoin="round"/>\n'
            f'<path d="{path(tr(needle_pts()), S)}" fill="{color}"/>\n</svg>\n')
def png(N, full_bleed=False):
    K = 4; S = N * K
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    if full_bleed: d.rectangle([0, 0, S, S], fill=BG)
    else: d.rounded_rectangle([0.08 * S, 0.08 * S, 0.92 * S, 0.92 * S], radius=0.18 * S, fill=BG)
    sc = (lambda p: [(x * S, y * S) for x, y in p])
    if full_bleed:  # keep the mark inside the maskable safe zone (80% circle)
        sc = (lambda p: [(((x - 0.5) * 0.8 + 0.5) * S, ((y - 0.5) * 0.8 + 0.5) * S) for x, y in p])
    d.polygon(sc(egg_pts()), fill=EGG); d.polygon(sc(needle_pts()), fill=NEEDLE)
    return im.resize((N, N), Image.LANCZOS)
open(os.path.join(A, 'icon.svg'), 'w').write(svg_full())
open(os.path.join(A, 'favicon.svg'), 'w').write(svg_favicon('#182634'))
open(os.path.join(A, 'favicon-dark.svg'), 'w').write(svg_favicon('#EEE8DA'))
png(192).save(os.path.join(A, 'icon-192.png'), optimize=True)
png(512).save(os.path.join(A, 'icon-512.png'), optimize=True)
png(512, True).save(os.path.join(A, 'icon-maskable-512.png'), optimize=True)
png(180, True).save(os.path.join(A, 'apple-touch-icon.png'), optimize=True)
png(256).save(os.path.join(A, 'tray-windows.ico'), sizes=[(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64)])
