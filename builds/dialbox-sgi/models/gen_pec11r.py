#!/usr/bin/env python3
"""Generate a simple PEC11R-4215F-S0024 model (binary STL, millimetres).

No manufacturer STEP is available for this part, so the body, M7 bushing,
6 mm D-shaft and the 5 pins are built from the datasheet dimensions:
  body 12.4 x 12.4 x 7.0 · bushing M7 x 5 mm · shaft Ø6 x 15 mm (D-flat)
"""
import math, struct

tris = []


def tri(a, b, c):
    tris.append((a, b, c))


def quad(a, b, c, d):
    tri(a, b, c)
    tri(a, c, d)


def box(x0, y0, z0, x1, y1, z1):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
         (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
              (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        quad(v[f[0]], v[f[1]], v[f[2]], v[f[3]])


def cyl(cx, cy, z0, z1, r, seg=32, dflat=False):
    pts = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        rr = r
        if dflat and math.cos(a) > 0.72:      # flat on +X
            rr = r / math.cos(a) * 0.72
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    for i in range(seg):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % seg]
        quad((x0, y0, z0), (x1, y1, z0), (x1, y1, z1), (x0, y0, z1))
    for z in (z0, z1):
        for i in range(1, seg - 1):
            tri((cx, cy, z), (pts[i][0], pts[i][1], z), (pts[i + 1][0], pts[i + 1][1], z))


box(-6.2, -6.2, 0, 6.2, 6.2, 7.0)          # body
cyl(0, 0, 7.0, 12.0, 3.5)                   # M7 bushing
cyl(0, 0, 12.0, 27.0, 3.0, dflat=True)      # 6 mm shaft, 15 mm
for x, y in ((-2.5, 3.0), (0, 3.0), (2.5, 3.0), (-2.5, -3.0), (2.5, -3.0)):
    box(x - 0.25, y - 0.25, -2.5, x + 0.25, y + 0.25, 0)   # pins

with open("pec11r.stl", "wb") as fh:
    fh.write(b"PEC11R-4215F-S0024 generated model".ljust(80, b" "))
    fh.write(struct.pack("<I", len(tris)))
    for a, b, c in tris:
        u = [b[i] - a[i] for i in range(3)]
        v = [c[i] - a[i] for i in range(3)]
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        ln = math.sqrt(sum(q * q for q in n)) or 1
        n = [q / ln for q in n]
        fh.write(struct.pack("<12fH", *n, *a, *b, *c, 0))
print("pec11r.stl", len(tris), "triangles")
