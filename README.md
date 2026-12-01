# Leapline — free vertical jump trainer & tester

Measure your vertical from a slow-motion video and follow an adaptive jump-training plan.
No account, no paywall, no tracking. Everything stays on the phone (localStorage); videos are never stored or uploaded.

It runs as an installable web app (PWA): open it in Safari on iPhone → Share → **Add to Home Screen**.

## Features
- **Measure**: pick/film a video → auto-detects frame rate (24–240 fps) → "Find takeoff & landing" tracks the feet → fine-tune with ±1 frame stepping → vertical, hang time, takeoff speed, ± error bar. Handles real-speed high-fps files and 4×/8× slowed Slo-mo exports.
- **Result**: touch height vs rim / dunk / volleyball nets, PB + milestones, share card image.
- **Train**: 3-phase plan (Foundation → Power → Elastic), 2–4 days/week, 6–16 weeks, light week every 4th. Pre-session check-in (legs, time, gym/home, game soon, pain) reshapes the session. Follow-along with tap-per-set, rest timer, beep, screen wake lock.
- **Progress**: weekly-best chart with goal line, trend ETA, include/exclude/delete jumps.
- **Settings**: in/cm, reach & goal, export/import backup, restart plan, delete all data.

Height uses the flight-time method h = g·t²/8. Land tall — bent-knee landings inflate the number.

## Run locally
```bash
python3 -m http.server 8000      # then open http://localhost:8000
```
(Offline install / service worker needs HTTPS — any static host works: GitHub Pages, Netlify, Cloudflare Pages.)

## Tests
```bash
cd test && npm i && node e2e.mjs   # 22 end-to-end checks in headless Chrome, synthetic jump videos with known air time
python3 make_jump.py 144 | ffmpeg -f rawvideo -pix_fmt rgb24 -s 240x320 -r 240 -i - -c:v libx264 -pix_fmt yuv420p jump240.mp4  # regenerate a test clip
```

## Files
`index.html` shell · `app.js` screens/state · `measure.js` physics, fps detection, auto-detect · `plan.js` exercises & plan · `sw.js` offline cache · `replica/` recon, feature matrix, tokens, brand config.
