# Synthetic camera scene for the live test (fed to Chrome's fake webcam).
# standing: stand still, countermovement dip, jump (known flight), land, stand. Loops.
# approach: stand at takeoff spot, walk out of frame, run in with small strides, jump, land.
import sys, numpy as np
mode, FPS, FLIGHT = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])
W, H, floor, BODY = 240, 320, 280, 160
g = 9.80665; v0 = g * FLIGHT / 2; ppm = BODY / 1.75
bg = np.full((H, W, 3), 200, np.uint8); bg[floor:, :] = (120, 110, 100); bg[::40, :] = 190
def draw(x, feet, height):
    img = bg.copy()
    if x is None: return img
    feet = int(round(feet)); h = int(round(height)); x = int(round(x))
    img[max(0, feet - h + 25):feet, max(0, x - 20):max(0, x + 20)] = (30, 40, 60)
    img[max(0, feet - h):max(0, feet - h + 25), max(0, x - 12):max(0, x + 12)] = (60, 50, 40)
    return img
frames = []
def stand(sec, x=120):
    for _ in range(int(sec * FPS)): frames.append(draw(x, floor, BODY))
def dip(sec, depth=30, x=120):
    n = int(sec * FPS)
    for i in range(n):  # down then up (body shortens = head drops)
        d = depth * np.sin(np.pi * i / n)
        frames.append(draw(x, floor, BODY - d))
def fly(x0=120, vx=0.0):
    n = int(round(FLIGHT * FPS))
    for i in range(1, n):
        t = i / FPS; lift = (v0 * t - g * t * t / 2) * ppm
        frames.append(draw(x0 + vx * i, floor - lift, BODY))
    return x0 + vx * n
if mode == 'standing':
    stand(3.0); dip(0.45); fly(); stand(2.0)
else:
    stand(2.5)                                    # calibration at takeoff spot x=150
    for i in range(int(1.5 * FPS)): frames.append(draw(150 - i * 200 / (1.5 * FPS) - 30, floor, BODY))  # walk out left
    for _ in range(int(2.5 * FPS)): frames.append(draw(None, 0, 0))                                      # off frame
    steps = int(1.0 * FPS)
    for i in range(steps):                         # run in from left with small bounces
        x = -30 + i * 175 / steps
        bounce = 6 * max(0, np.sin(2 * np.pi * i / (0.3 * FPS)))
        frames.append(draw(x, floor - bounce, BODY))
    dip(0.2, 20, x=145)
    xe = fly(150, 1.2); stand(1.5, xe)
out = sys.stdout.buffer
for f in frames: out.write(f.tobytes())
print(f"{len(frames)} frames", file=sys.stderr)
