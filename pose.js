// Body tracking with MediaPipe Pose Landmarker (on-device, vendored under vendor/mediapipe).
// Turns landmarks into the few numbers the jump logic needs, in "units" = 1/1000 of frame height.
(function (global) {
  'use strict';
  const G = 9.80665;
  let landmarker = null, loading = null, runMode = null, lastTs = -1, delegateMs = null;

  async function load() {
    if (landmarker) return landmarker;
    if (loading) return loading;
    loading = (async () => {
      const base = new URL('vendor/mediapipe/', document.baseURI).href;
      const vision = await import(base + 'vision_bundle.mjs');
      const files = await vision.FilesetResolver.forVisionTasks(base + 'wasm');
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: base + 'pose_landmarker_lite.task', delegate },
        runningMode: 'VIDEO', numPoses: 1,
        minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
      });
      // Pick whichever delegate is actually faster on this device (some GPUs are emulated or slow).
      const bench = (lmk) => {
        const c = document.createElement('canvas'); c.width = 256; c.height = 256;
        const x = c.getContext('2d'); x.fillStyle = '#888'; x.fillRect(0, 0, 256, 256);
        const ts = [];
        for (let i = 0; i < 4; i++) { const t0 = performance.now(); lmk.detectForVideo(c, (i + 1) * 40); ts.push(performance.now() - t0); }
        return ts.slice(1).sort((p, q) => p - q)[1];
      };
      let gpu = null, gpuMs = Infinity;
      if (!/[?&]cpu=1/.test(location.search)) {
        try { gpu = await vision.PoseLandmarker.createFromOptions(files, opts('GPU')); gpuMs = bench(gpu); } catch { gpu = null; }
      }
      if (gpu && gpuMs < 25) landmarker = gpu;
      else {
        const cpu = await vision.PoseLandmarker.createFromOptions(files, opts('CPU'));
        const cpuMs = bench(cpu);
        if (gpu && gpuMs <= cpuMs) { landmarker = gpu; cpu.close(); } else { landmarker = cpu; gpu?.close(); }
        delegateMs = Math.min(gpuMs, cpuMs);
      }
      if (delegateMs == null) delegateMs = gpuMs;
      runMode = 'VIDEO';
      return landmarker;
    })();
    try { return await loading; } catch (e) { loading = null; throw e; }
  }

  async function setMode(m) {
    if (runMode === m) return;
    await landmarker.setOptions({ runningMode: m });
    runMode = m; lastTs = -1;
  }

  // landmark indices
  const NOSE = 0, L_SH = 11, R_SH = 12, L_HIP = 23, R_HIP = 24, L_KNEE = 25, R_KNEE = 26,
    L_ANK = 27, R_ANK = 28, L_HEEL = 29, R_HEEL = 30, L_TOE = 31, R_TOE = 32;
  const FEET = [L_ANK, R_ANK, L_HEEL, R_HEEL, L_TOE, R_TOE];

  function features(res) {
    const lm = res && res.landmarks && res.landmarks[0];
    if (!lm) return null;
    const vis = (i) => (lm[i].visibility == null ? 1 : lm[i].visibility);
    const y = (i) => lm[i].y * 1000;
    const hipVis = (vis(L_HIP) + vis(R_HIP)) / 2;
    if (hipVis < 0.3) return null;
    return {
      nose: y(NOSE),
      hip: (y(L_HIP) + y(R_HIP)) / 2,
      // lowest point of either foot (heel or toe) = sole
      foot: Math.max(y(L_HEEL), y(R_HEEL), y(L_TOE), y(R_TOE)),
      feetVis: FEET.reduce((s, i) => s + vis(i), 0) / FEET.length,
      noseVis: vis(NOSE),
      pts: lm.map((p) => [p.x, p.y]),
    };
  }

  // Live / sequential frames. tMs must increase.
  function detectVideo(src, tMs) {
    if (runMode !== 'VIDEO') return null;
    const ts = Math.max(Math.round(tMs), lastTs + 1);
    lastTs = ts;
    return features(landmarker.detectForVideo(src, ts));
  }
  // Random access (seeking a file).
  function detectImage(src) { return features(landmarker.detect(src)); }

  const BONES = [[L_SH, R_SH], [L_SH, L_HIP], [R_SH, R_HIP], [L_HIP, R_HIP], [L_HIP, L_KNEE], [R_HIP, R_KNEE],
    [L_KNEE, L_ANK], [R_KNEE, R_ANK], [L_ANK, L_HEEL], [R_ANK, R_HEEL], [L_HEEL, L_TOE], [R_HEEL, R_TOE], [L_ANK, L_TOE], [R_ANK, R_TOE]];
  function drawSkeleton(ctx, pts, w, h, color = '#c8f04a') {
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, w / 120); ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b] of BONES) { ctx.moveTo(pts[a][0] * w, pts[a][1] * h); ctx.lineTo(pts[b][0] * w, pts[b][1] * h); }
    ctx.stroke();
  }

  /**
   * Find the jump in a list of samples {t, foot, hip, nose} (units, seconds).
   * ground: number (standing, calibrated) or null (use the floor level right before takeoff).
   * ppm: units per metre. Returns timings with sub-frame takeoff/landing, or null.
   */
  function findJump(s, ppm, ground, minAir = 0.15) {
    const ok = (i) => s[i] && s[i].foot != null;
    const lift = Math.max(0.03 * ppm, 6);
    const groundAt = (i) => {
      if (ground != null) return ground;
      let m = -1;
      for (let k = i - 1; k >= 0 && s[i].t - s[k].t <= 0.3; k--) if (ok(k)) m = Math.max(m, s[k].foot);
      return m;
    };
    const runs = [];
    for (let i = 1; i < s.length; i++) {
      if (!ok(i)) continue;
      const g = groundAt(i);
      if (g < 0 || !(s[i].foot < g - lift)) continue;
      let j = i, lastSeen = s[i].t, broken = false;
      while (j < s.length && !(ok(j) && s[j].foot >= g - lift / 2)) {
        if (ok(j)) lastSeen = s[j].t; else if (s[j].t - lastSeen > 0.2) { broken = true; break; }
        j++;
      }
      if (j >= s.length) break;
      const dur = s[j].t - s[i].t;
      if (!broken && dur >= minAir && dur <= 1.1) runs.push({ a: i, b: j, g, dur });
      i = j;
    }
    runs.sort((p, q) => q.dur - p.dur);
    const best = runs[0];
    if (!best) return null;
    const g = best.g;
    // last sample on the ground before / first sample on the ground after
    let lg = best.a - 1;
    while (lg > 0 && !(ok(lg) && s[lg].foot >= g - lift / 2)) lg--;
    let fg = best.b;
    // airborne samples
    const air = [];
    for (let k = lg + 1; k < fg; k++) if (ok(k)) air.push(s[k]);
    if (air.length < 2) return null;
    // Known-curvature fit: in flight the feet follow y = A + B t + a t^2, a = g/2 * ppm (y grows downward).
    const a = (G / 2) * ppm;
    const cross = (pts, pickLater) => {
      if (pts.length < 2) return null;
      const t0 = pts[0].t;
      let n = 0, st = 0, sz = 0, stt = 0, stz = 0;
      for (const p of pts) { const tt = p.t - t0, z = p.foot - a * tt * tt; n++; st += tt; sz += z; stt += tt * tt; stz += tt * z; }
      const den = n * stt - st * st;
      if (Math.abs(den) < 1e-12) return null;
      const B = (n * stz - st * sz) / den, A = (sz - B * st) / n;
      const disc = B * B - 4 * a * (A - g);
      if (disc < 0) return null;
      const r1 = (-B - Math.sqrt(disc)) / (2 * a), r2 = (-B + Math.sqrt(disc)) / (2 * a);
      return t0 + (pickLater ? Math.max(r1, r2) : Math.min(r1, r2));
    };
    const k = Math.max(2, Math.min(5, Math.floor(air.length * 0.4)));
    const clamp = (v, lo, hi) => (v == null || !isFinite(v) ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
    const tLastGround = s[lg].t, tFirstAir = air[0].t, tLastAir = air[air.length - 1].t, tFirstGround = s[fg].t;
    const takeoff = clamp(cross(air.slice(0, k), false), tLastGround, tFirstAir);
    const footLanding = clamp(cross(air.slice(-k), true), tLastAir, tFirstGround);
    // The hips follow a clean parabola in the air. Its peak time is robust; contact at landing is
    // not (trackers smooth the sudden stop, bent-knee landings stretch it). Flight is symmetric
    // about the peak for the same takeoff/landing posture, so flight = 2 x (peak - takeoff).
    const hipPts = air.filter((p) => p.hip != null);
    let apex = null;
    if (hipPts.length >= 3) {
      const t0 = hipPts[0].t;
      let n = 0, st = 0, sz = 0, stt = 0, stz = 0;
      for (const p of hipPts) { const tt = p.t - t0, z = p.hip - a * tt * tt; n++; st += tt; sz += z; stt += tt * tt; stz += tt * z; }
      const den = n * stt - st * st;
      if (Math.abs(den) > 1e-12) apex = t0 - ((n * stz - st * sz) / den) / (2 * a);
    }
    const apexOk = apex != null && apex > takeoff + 0.05 && apex < footLanding;
    const landing = apexOk ? takeoff + 2 * (apex - takeoff) : footLanding;
    // peak = highest hips in the air; load = lowest hips in the dip before takeoff
    let pk = air[0];
    for (const p of air) if (p.hip != null && p.hip < pk.hip) pk = p;
    let lo = s[lg];
    for (let i = lg; i >= 0 && s[lg].t - s[i].t <= 1.2; i--) if (ok(i) && s[i].hip > lo.hip) lo = s[i];
    return {
      takeoff, landing, apex, footLanding, flight: landing - takeoff, ground: g,
      samples: { load: lo, takeoff: s[lg], peak: pk, landing: s[fg] },
      footPeak: Math.min(...air.map((p) => p.foot)),
    };
  }

  /**
   * Track a recorded clip by seeking (no live smoothing). Times in the clip's own seconds;
   * timeScale converts clip seconds to real seconds (0.125 for an 8x slowed Slo-mo export).
   * Returns { takeoff, landing } in clip seconds, or null.
   */
  async function trackClip(video, fileFps, timeScale, heightCm, seek, onProgress, isCancelled) {
    await load(); await setMode('IMAGE');
    const dur = video.duration, frame = 1 / fileFps;
    const step = Math.max(frame, dur / 260);
    const s = [];
    for (let t = 0; t < dur - frame / 2; t += step) {
      if (isCancelled()) return null;
      await seek(video, t);
      const f = detectImage(video);
      s.push({ t: t * timeScale, clipT: t, foot: f && f.feetVis > 0.4 ? f.foot : null, hip: f ? f.hip : null, nose: f ? f.nose : null });
      onProgress(Math.min(0.97, t / dur));
    }
    const valid = s.filter((x) => x.foot != null && x.nose != null);
    if (valid.length < 8) return null;
    // standing frames: the athlete is on the floor for most of the clip
    const feet = valid.map((x) => x.foot).sort((p, q) => p - q);
    const ground = feet[Math.floor(feet.length * 0.75)];
    const standing = valid.filter((x) => Math.abs(x.foot - ground) < 8);
    const body = standing.map((x) => x.foot - x.nose).sort((p, q) => p - q);
    if (!body.length) return null;
    const ppm = body[body.length >> 1] / (0.915 * heightCm / 100);
    const j = findJump(s, ppm, ground, 0.15);
    onProgress(1);
    if (!j) return null;
    return { takeoff: j.takeoff / timeScale, landing: j.landing / timeScale };
  }

  global.Pose = { trackClip, speed: () => delegateMs, load, setMode, detectVideo, detectImage, drawSkeleton, findJump, G };
})(window);
