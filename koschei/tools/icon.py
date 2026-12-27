# Placeholder app icon: an egg with a needle (the fairy-tale hiding place of Koschei's death). Pure Python PNG.
import math, struct, sys, zlib
N = int(sys.argv[2]) if len(sys.argv) > 2 else 1024
out = sys.argv[1]
def inside_rr(x, y, m, r):  # rounded square, margin m, radius r (unit coords)
    lo, hi = m, 1 - m
    cx = min(max(x, lo + r), hi - r); cy = min(max(y, lo + r), hi - r)
    return lo <= x <= hi and lo <= y <= hi and (x - cx) ** 2 + (y - cy) ** 2 <= r * r
def egg(x, y):  # egg centred at (0.5, 0.53), wider at the bottom
    dx, dy = (x - 0.5), (y - 0.53)
    a = 0.215 * (1 + 0.18 * dy / 0.3)
    return (dx / a) ** 2 + (dy / 0.30) ** 2 <= 1
def needle(x, y):
    x0, y0, x1, y1 = 0.30, 0.78, 0.72, 0.22
    vx, vy = x1 - x0, y1 - y0; L = math.hypot(vx, vy)
    t = ((x - x0) * vx + (y - y0) * vy) / (L * L)
    if t < 0 or t > 1: return False
    d = abs((x - x0) * vy - (y - y0) * vx) / L
    return d <= 0.012 * (0.4 + 0.6 * min(1, t * 4))
S = 3
rows = []
for j in range(N):
    row = bytearray([0])
    for i in range(N):
        acc = [0, 0, 0, 0]
        for sj in range(S):
            for si in range(S):
                x = (i + (si + 0.5) / S) / N; y = (j + (sj + 0.5) / S) / N
                if not inside_rr(x, y, 0.08, 0.18): continue
                if needle(x, y): c = (214, 170, 72)
                elif egg(x, y): c = (238, 232, 218)
                else: c = (24, 38, 52)
                acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]; acc[3] += 255
        k = S * S
        row += bytes([acc[0] // k if acc[3] else 0, acc[1] // k if acc[3] else 0, acc[2] // k if acc[3] else 0, acc[3] // k])
    rows.append(bytes(row))
raw = b''.join(rows)
def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', N, N, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
open(out, 'wb').write(png)
