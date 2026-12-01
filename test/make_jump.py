# Synthetic side-on jump: static background, a figure that leaves the floor at frame T0
# and lands exactly FLIGHT_FRAMES later. Writes raw RGB to stdout for ffmpeg.
import sys, numpy as np
FPS, W, H = 240, 240, 320
T0, FLIGHT_FRAMES, TOTAL = 150, int(sys.argv[1]), 520
floor = 280
bg = np.full((H, W, 3), 200, np.uint8)
bg[floor:, :] = (120, 110, 100)
bg[::40, :] = 190  # texture
g = 9.80665; t_air = FLIGHT_FRAMES / FPS; v0 = g * t_air / 2
px_per_m = 160 / 1.75  # figure is 160 px tall = 1.75 m
out = sys.stdout.buffer
for f in range(TOTAL):
    img = bg.copy()
    if T0 < f < T0 + FLIGHT_FRAMES:
        t = (f - T0) / FPS
        lift = (v0 * t - g * t * t / 2) * px_per_m
    else:
        lift = 0.0
    feet = int(round(floor - lift))
    img[max(0, feet - 160):feet, 100:140] = (30, 40, 60)   # body
    img[max(0, feet - 185):feet - 160, 108:132] = (60, 50, 40)  # head
    out.write(img.tobytes())
