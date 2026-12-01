// Jump physics + video frame helpers + motion-based takeoff/landing suggestion.
(function (global) {
  'use strict';
  const G = 9.80665;

  // Flight-time method: h = g * t^2 / 8, takeoff speed v = g * t / 2.
  function fromFlight(t) {
    return { flight: t, heightM: (G * t * t) / 8, takeoffMs: (G * t) / 2 };
  }

  // Sanity: world-class standing verticals are ~1.2 m (flight ~1.0 s).
  function check(t) {
    if (!(t > 0)) return { ok: false, msg: 'Landing must come after takeoff.' };
    if (t < 0.15) return { ok: false, msg: 'That is under 0.15 s in the air — probably the marks are on the same hop. Check the frames.' };
    if (t > 1.05) return { ok: false, msg: 'Over 1.05 s in the air would be a world record. Is the slow-motion setting right?' };
    return { ok: true };
  }

  // Error from frame quantisation: each mark can be ±half a frame off.
  function errorM(t, captureFps) {
    const dt = 1 / captureFps; // worst case: one frame total
    const hi = (G * (t + dt) ** 2) / 8, lo = (G * Math.max(0, t - dt) ** 2) / 8;
    return (hi - lo) / 2;
  }

  // Seek and resolve once the new frame is actually presented (not just "seeked"), so
  // drawImage() reads the right frame. Falls back to the seeked event.
  function seek(video, t) {
    return new Promise((resolve) => {
      const target = Math.max(0, Math.min(video.duration - 0.0005, t));
      let done = false;
      const finish = () => { if (!done) { done = true; video.removeEventListener('seeked', onSeeked); resolve(); } };
      const hasVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
      const onSeeked = () => { if (!hasVFC) finish(); else setTimeout(finish, 120); };
      video.addEventListener('seeked', onSeeked);
      if (hasVFC) video.requestVideoFrameCallback(() => finish());
      if (Math.abs(video.currentTime - target) < 1e-6) return finish();
      video.currentTime = target;
    });
  }

  // Measure the file's native frame rate: seek forward in 1 ms steps and read the exact
  // presentation timestamp of each frame shown (requestVideoFrameCallback). Doesn't depend on
  // the screen refresh rate, so it works for 240 fps files on a 60 Hz display.
  async function detectFps(video) {
    if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return null;
    const shown = (t) => new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; resolve(null); } }, 250);
      video.requestVideoFrameCallback((now, meta) => { if (!done) { done = true; clearTimeout(timer); resolve(meta.mediaTime); } });
      video.currentTime = t;
    });
    const t0 = Math.min(0.2, video.duration / 3);
    const seen = [];
    for (let i = 0; i < 200 && seen.length < 7; i++) {
      const m = await shown(t0 + i * 0.001);
      if (m != null && !seen.some((x) => Math.abs(x - m) < 1e-5)) seen.push(m);
    }
    await seek(video, 0);
    seen.sort((a, b) => a - b);
    if (seen.length < 2) return null;
    // average gap over consecutive frames (containers like WebM round timestamps to 1 ms)
    const fps = (seen.length - 1) / (seen[seen.length - 1] - seen[0]);
    // snap to common camera rates
    const common = [24, 25, 30, 48, 50, 60, 100, 120, 240];
    const near = common.find((c) => Math.abs(c - fps) / c < 0.04);
    return near || Math.round(fps);
  }

  /**
   * Suggest takeoff/landing by tracking the lowest body pixels (the feet) frame by frame.
   * Needs a still camera, feet in frame, and shoes that stand out from the floor.
   * Returns { takeoff, landing } in video seconds, or null.
   */
  async function autoDetect(video, fileFps, onProgress, isCancelled) {
    const W = 160;
    const H = Math.max(32, Math.round((W * video.videoHeight) / video.videoWidth));
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const minPix = Math.max(2, Math.round(W * 0.02));
    const rowVals = new Uint8Array(W);
    const g = new Uint8Array(W * H);

    // Lowest row containing a compact blob that differs from its row's median colour.
    // In a side-on shot each floor/wall row is mostly one colour and the athlete covers only a
    // narrow slice, so this finds the feet even if the athlete stands still most of the clip.
    async function footAt(t) {
      await seek(video, t);
      ctx.drawImage(video, 0, 0, W, H);
      const d = ctx.getImageData(0, 0, W, H).data;
      for (let p = 0, q = 0; q < g.length; p += 4, q++) g[q] = (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8;
      for (let y = H - 1; y >= 0; y--) {
        const o = y * W;
        for (let x = 0; x < W; x++) rowVals[x] = g[o + x];
        const med = rowVals.slice().sort()[W >> 1];
        let run = 0, bestRun = 0;
        for (let x = 0; x < W; x++) { if (Math.abs(g[o + x] - med) > 28) { if (++run > bestRun) bestRun = run; } else run = 0; }
        if (bestRun >= minPix) return y;
      }
      return -1;
    }

    // Coarse pass over the whole clip (at most ~300 samples).
    const dur = video.duration;
    const frame = 1 / fileFps;
    const step = Math.max(frame, dur / 300);
    const ts = [], foot = [];
    for (let t = 0; t < dur - frame / 2; t += step) {
      if (isCancelled()) return null;
      ts.push(t); foot.push(await footAt(t));
      onProgress(0.85 * (t / dur));
    }
    const valid = foot.filter((y) => y >= 0).sort((a, b) => a - b);
    if (ts.length < 8 || valid.length < ts.length * 0.5) return null;
    const ground = valid[Math.floor(valid.length * 0.85)]; // feet on the floor for most of the clip
    const lift = Math.max(2, Math.round(H * 0.02));
    let best = null, runStart = -1;
    for (let i = 0; i <= foot.length; i++) {
      const air = i < foot.length && foot[i] >= 0 && foot[i] < ground - lift;
      if (air && runStart < 0) runStart = i;
      if (!air && runStart >= 0) { if (!best || i - runStart > best[1] - best[0]) best = [runStart, i]; runStart = -1; }
    }
    if (!best || best[1] - best[0] < 2 || best[0] === 0 || best[1] >= ts.length) return null;

    // Fine pass, frame by frame, to find exact ground contact on each side.
    const onGround = (y) => y >= ground;
    let takeoff = ts[best[0]], landing = ts[best[1] - 1];
    // walk back from the first airborne sample to the last frame with feet down
    for (let t = ts[best[0]]; t >= Math.max(0, ts[best[0]] - 0.25); t -= frame) {
      if (isCancelled()) return null;
      if (onGround(await footAt(t))) { takeoff = t; break; }
    }
    onProgress(0.93);
    // walk forward from the last airborne sample to the first frame with feet down
    for (let t = ts[best[1] - 1]; t <= Math.min(dur, ts[best[1] - 1] + 0.25); t += frame) {
      if (isCancelled()) return null;
      if (onGround(await footAt(t))) { landing = t; break; }
    }
    onProgress(1);
    // Same convention as manual marking: last frame with feet down -> first frame with feet down.
    return { takeoff, landing };
  }

  global.Measure = { G, fromFlight, check, errorM, seek, detectFps, autoDetect };
})(window);
