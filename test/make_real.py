# Realistic test footage: a real person (public-domain US Army clip, wide standing frame)
# cut out and moved through a countermovement dip and a jump with exact flight-time physics.
# Usage: python3 make_real.py <standing|approach> <fps> <flight_s> > raw rgb24 360x640
import sys, os, numpy as np
mode, FPS, FLIGHT = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])
W, H = 360, 640
src = np.fromfile(os.path.join(os.path.dirname(__file__), 'real', 'person.rgb'), np.uint8).reshape(H, W, 3).astype(np.int16)
# person mask: clearly darker or more saturated than the bright studio backdrop
mn, mx = src.min(2), src.max(2)
mask = (mn < 165) | ((mx - mn) > 45)
ys, xs = np.nonzero(mask)
# keep the main blob region only
y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
m2 = np.zeros_like(mask); m2[y0:y1 + 1, x0:x1 + 1] = mask[y0:y1 + 1, x0:x1 + 1]
mask = m2
for _ in range(2):  # dilate
    mask = mask | np.roll(mask, 1, 0) | np.roll(mask, -1, 0) | np.roll(mask, 1, 1) | np.roll(mask, -1, 1)
# clean plate: fill person pixels by interpolating across each row
plate = src.copy()
for y in range(H):
    row = mask[y]
    if row.any():
        xi = np.arange(W)
        for c in range(3):
            plate[y, row, c] = np.interp(xi[row], xi[~row], src[y, ~row, c])
feet = y1                        # sole row
BODY_PX = y1 - y0                # ~ 1.0 x stature in px (head top to sole)
ppm = BODY_PX / 1.68             # assume the athlete is 1.68 m
sprite = src[y0:y1 + 1, x0:x1 + 1]; smask = mask[y0:y1 + 1, x0:x1 + 1]
g = 9.80665; v0 = g * FLIGHT / 2
def frame(dx=0, lift_px=0.0, squash=1.0):
    img = plate.copy()
    h = int(round(sprite.shape[0] * squash))
    idx = np.clip((np.arange(h) / squash).astype(int), 0, sprite.shape[0] - 1)
    sp, sm = sprite[idx], smask[idx]
    bottom = int(round(feet - lift_px)); top = bottom - h + 1
    left = x0 + int(round(dx))
    for yy in range(h):
        Y = top + yy
        if 0 <= Y < H:
            xs_ = np.arange(sp.shape[1]) + left
            ok = sm[yy] & (xs_ >= 0) & (xs_ < W)
            img[Y, xs_[ok]] = sp[yy, ok]
    return np.clip(img, 0, 255).astype(np.uint8)
frames = []
def hold(sec, **k): frames.extend([frame(**k)] * int(sec * FPS))
def dip(sec, depth=0.18, dx=0):
    n = int(sec * FPS)
    for i in range(n): frames.append(frame(dx=dx, squash=1 - depth * np.sin(np.pi * i / n)))
def fly(dx=0, vx=0):
    # takeoff at a random sub-frame phase, like a real camera
    phase = 0.37 / FPS
    t = phase
    while True:
        h = v0 * t - g * t * t / 2
        if h <= 0: break
        frames.append(frame(dx=dx + vx * t * ppm, lift_px=h * ppm)); t += 1 / FPS
    return dx + vx * FLIGHT * ppm
if mode == 'standing':
    hold(3.0); dip(0.5); fly(); hold(2.5)
else:
    hold(2.5)
    n = int(1.2 * FPS)
    for i in range(n): frames.append(frame(dx=-i * 260 / n))              # walk out left
    hold(2.5, dx=-400)                                                     # off frame
    n = int(1.0 * FPS)
    for i in range(n):                                                     # run in with small bounces
        b = 10 * max(0.0, np.sin(2 * np.pi * i / (0.3 * FPS)))
        frames.append(frame(dx=-300 + i * 300 / n, lift_px=b))
    dip(0.25, 0.12); xe = fly(0, 0.4); hold(2.0, dx=xe)
out = sys.stdout.buffer
for f in frames: out.write(f.tobytes())
print(f'{len(frames)} frames, body {BODY_PX}px, ppm {ppm:.1f}', file=sys.stderr)
