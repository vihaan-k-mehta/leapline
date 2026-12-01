// Live jump test: camera preview -> "get in frame" coaching -> jump cue -> automatic
// takeoff/landing detection -> phase analysis (load, takeoff, peak, landing).
// Detection reads each camera frame downscaled: in a side-on shot each floor/wall row is
// mostly one colour, so a compact run of pixels that differ from their row's median is the body.
(function (global) {
  'use strict';
  const W = 144;

  function speak(text) {
    try {
      if (!('speechSynthesis' in window)) return;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.05;
      speechSynthesis.speak(u);
    } catch { /* no voice */ }
  }
  let actx = null;
  function beep(freq = 880, ms = 160) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = freq; g.gain.value = 0.15;
      o.connect(g); g.connect(actx.destination);
      o.start(); o.stop(actx.currentTime + ms / 1000);
    } catch { /* no audio */ }
  }
  // Must be called from a tap so iOS lets us play sound and speech later.
  function unlockAudio() {
    beep(1, 1);
    try { speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch { /* ignore */ }
  }

  // Body rows in one frame: returns { top, foot } (row indices, -1 if no body).
  function bodyRows(data, w, h, lum, hist) {
    const minPix = Math.max(3, Math.round(w * 0.025));
    for (let p = 0, q = 0; q < w * h; p += 4, q++) lum[q] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    let top = -1, foot = -1;
    for (let y = 0; y < h; y++) {
      const o = y * w;
      hist.fill(0);
      for (let x = 0; x < w; x++) hist[lum[o + x]]++;
      let acc = 0, med = 0;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > w / 2) { med = v; break; } }
      let run = 0, bestRun = 0;
      for (let x = 0; x < w; x++) { if (Math.abs(lum[o + x] - med) > 28) { if (++run > bestRun) bestRun = run; } else run = 0; }
      if (bestRun >= minPix) { if (top < 0) top = y; foot = y; }
    }
    return { top, foot };
  }

  const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

  /**
   * start({ video, mode: 'standing'|'approach', facing: 'user'|'environment', heightCm,
   *         onStatus(text, tone, big), onDone(result), onError(msg) }) -> { stop() }
   */
  async function start(opts) {
    const { video, mode, heightCm, onStatus } = opts;
    const onDone = (r) => opts.onDone(r), onError = (m, b) => opts.onError(m, b);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: opts.facing || 'user', frameRate: { ideal: 120 }, height: { ideal: 1280 }, width: { ideal: 720 } },
      });
    } catch (e) {
      onError(e && e.name === 'NotAllowedError'
        ? 'Camera access was blocked. Allow camera for this site in Settings → Safari → Camera, then try again.'
        : 'Could not open the camera on this device.');
      return { stop() {} };
    }
    video.srcObject = stream;
    video.muted = true; video.playsInline = true;
    await video.play().catch(() => {});
    await new Promise((r) => (video.videoWidth ? r() : video.addEventListener('loadedmetadata', r, { once: true })));
    const settings = stream.getVideoTracks()[0].getSettings();

    const H = Math.max(48, Math.round((W * video.videoHeight) / video.videoWidth));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const lum = new Uint8Array(W * H), hist = new Uint32Array(256);

    // Recording, so the athlete can review frame by frame afterwards.
    let rec = null, chunks = [];
    function startRecording() {
      try {
        if (!global.MediaRecorder) return;
        chunks = [];
        rec = new MediaRecorder(stream);
        rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        rec.start();
      } catch { rec = null; }
    }
    const stopRecording = () => new Promise((r) => {
      if (!rec || rec.state === 'inactive') return r(null);
      rec.onstop = () => r(chunks.length ? new Blob(chunks, { type: rec.mimeType || 'video/mp4' }) : null);
      rec.stop();
    });

    let stopped = false, handle = null, wakeLock = null;
    navigator.wakeLock?.request('screen').then((w) => (wakeLock = w)).catch(() => {});

    // ---- state machine ----
    let phase = 'frame';                 // frame -> (approach: away) -> armed -> landed -> done
    let hist4 = [];                      // recent frames {t, top, foot, img}
    let calib = null;                    // { ground, standTop, cmPerRow }
    let lastSpoken = '', lastSpokenAt = 0, phaseAt = 0, airStartT = null, refGround = 0;
    const lift = Math.max(2, Math.round(H * 0.02));

    function say(text, tone = '', big = '', voice = text) {
      onStatus(text, tone, big);
      const now = performance.now();
      if (voice && (voice !== lastSpoken || now - lastSpokenAt > 6000) && now - lastSpokenAt > 1800) {
        speak(voice); lastSpoken = voice; lastSpokenAt = now;
      }
    }
    function setPhase(p) { phase = p; phaseAt = performance.now(); }

    function frameCheck(f) {
      if (f.top < 0) return { ok: false, msg: 'Step into the frame, side-on, 3 to 4 metres away.', voice: 'Step into the frame' };
      if (f.foot - f.top > H * 0.93) return { ok: false, msg: 'Too much going on behind you. Find a plain wall and floor.', voice: 'Try a plainer background' };
      if (f.top < H * 0.03) return { ok: false, msg: 'Move back — your head is cut off.', voice: 'Move back a little' };
      if (f.foot > H * 0.97) return { ok: false, msg: 'Move back or tilt the phone down — I need to see your feet.', voice: 'I need to see your feet' };
      if (f.foot - f.top < H * 0.3) return { ok: false, msg: 'Come a bit closer.', voice: 'Come a bit closer' };
      return { ok: true };
    }

    function onFrame(t) {
      ctx.drawImage(video, 0, 0, W, H);
      const img = ctx.getImageData(0, 0, W, H);
      const { top, foot } = bodyRows(img.data, W, H, lum, hist);
      const f = { t, top, foot, img };
      hist4.push(f);
      const keepFrom = t - 4;
      while (hist4.length && hist4[0].t < keepFrom) hist4.shift();
      const since = (performance.now() - phaseAt) / 1000;

      if (phase === 'frame') {
        const c = frameCheck(f);
        if (!c.ok) return say(c.msg, 'warn', '', c.voice);
        // in frame: need ~1 s of stillness
        const recent = hist4.filter((x) => x.t > t - 1 && x.top >= 0);
        const span = recent.length ? recent[recent.length - 1].t - recent[0].t : 0;
        const fr = recent.map((x) => x.foot), tp = recent.map((x) => x.top);
        const still = span > 0.85 && Math.max(...fr) - Math.min(...fr) <= 2 && Math.max(...tp) - Math.min(...tp) <= 3;
        if (!still) return say('Good — now hold still.', '', '', 'Hold still');
        const ground = median(fr), standTop = median(tp);
        calib = { ground, standTop, cmPerRow: heightCm / Math.max(1, ground - standTop) };
        if (mode === 'standing') {
          startRecording();
          beep(660); setPhase('armed');
          say('Jump as high as you can!', 'go', 'JUMP', 'Jump!');
        } else {
          setPhase('away');
          say('Got your takeoff spot. Walk back to your start mark.', '', '', 'Got your takeoff spot. Walk back to your start mark.');
        }
        return;
      }

      if (phase === 'away') {
        const left = 5 - since;
        if (left > 0) return say(`Walk back to your start mark… ${Math.ceil(left)}`, '', String(Math.ceil(left)), '');
        startRecording();
        beep(660); setPhase('armed');
        return say('Go! Run in and jump.', 'go', 'GO', 'Go!');
      }

      if (phase === 'armed') {
        const limit = mode === 'standing' ? 10 : 15;
        if (since > limit) {
          stopRecording();
          setPhase('frame'); hist4 = []; airStartT = null;
          return say("Didn't catch a jump. Let's go again.", 'warn', '', "Didn't catch a jump. Let's go again.");
        }
        if (foot < 0) return;
        // ground under the athlete right now: lowest foot over the last 0.25 s (standing: calibrated)
        const g = mode === 'standing' ? calib.ground
          : Math.max(...hist4.filter((x) => x.t >= t - 0.25 && x.t < t && x.foot >= 0).map((x) => x.foot), foot);
        if (airStartT == null && foot < g - lift) { airStartT = t; refGround = g; }
        else if (airStartT != null && foot >= refGround - 1) {
          const airTime = t - airStartT;
          if (airTime < 0.18) { airStartT = null; return; } // a running stride, not the jump
          setPhase('landed');
        }
        return;
      }

      if (phase === 'landed' && since > 0.6) {
        setPhase('done');
        finish();
      }
    }

    async function finish() {
      const blob = await stopRecording();
      let res = null;
      try { res = analyze(hist4, calib, mode, lift); } catch (e) { console.error('analyze failed', e); }
      cleanup();
      if (!res) {
        speak('Something went wrong. Try again.');
        return onError("Couldn't measure that one cleanly. Keep your whole body in frame and land where you took off.", blob);
      }
      speak(`${res.ok ? 'Got it' : 'Measured'}`);
      res.recording = blob;
      res.cameraFps = settings.frameRate || null;
      onDone(res);
    }

    function loop() {
      if (stopped) return;
      if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
        handle = video.requestVideoFrameCallback((now, meta) => {
          if (stopped) return;
          const t = meta.captureTime ? meta.captureTime / 1000 : meta.mediaTime || now / 1000;
          try { onFrame(t); } catch (e) { console.error('frame failed', e); }
          loop();
        });
      } else {
        handle = requestAnimationFrame((now) => { if (stopped) return; onFrame(now / 1000); loop(); });
      }
    }
    function cleanup() {
      stopped = true;
      stream.getTracks().forEach((tr) => tr.stop());
      video.srcObject = null;
      wakeLock?.release?.();
    }

    setPhase('frame');
    say('Prop your phone up, then step into the frame.', '', '', 'Step into the frame');
    loop();
    return { stop() { if (!stopped) { stopRecording(); cleanup(); try { speechSynthesis.cancel(); } catch { /* */ } } }, settings };
  }

  // Find takeoff/peak/landing/load in the recorded frame history.
  function analyze(fr, calib, mode, lift) {
    if (!calib || fr.length < 10) return null;
    const ok = (i) => fr[i] && fr[i].foot >= 0;
    // longest airborne run, using a local ground reference
    let best = null;
    for (let i = 1; i < fr.length; i++) {
      if (!ok(i)) continue;
      const g = mode === 'standing' ? calib.ground
        : Math.max(...fr.filter((x, k) => k < i && x.t >= fr[i].t - 0.25 && x.foot >= 0).map((x) => x.foot), -1);
      if (g < 0 || !(fr[i].foot < g - lift)) continue;
      let j = i;
      while (j < fr.length && !(ok(j) && fr[j].foot >= g - 1)) j++;
      if (j >= fr.length) break;
      if (!best || fr[j].t - fr[i].t > best.dur) best = { s: i, e: j, g, dur: fr[j].t - fr[i].t };
      i = j;
    }
    if (!best || best.dur < 0.15) return null;
    const g = best.g;
    // takeoff: last frame with feet at ground level before the airborne run
    let tk = best.s - 1;
    while (tk > 0 && fr[best.s].t - fr[tk].t < 0.3 && !(ok(tk) && fr[tk].foot >= g)) tk--;
    // landing: first frame with feet back at ground level
    let ld = best.e;
    for (let k = best.e; k < fr.length && fr[k].t - fr[best.e].t < 0.1; k++) if (ok(k) && fr[k].foot >= g) { ld = k; break; }
    const dts = [];
    for (let k = Math.max(1, tk - 10); k <= Math.min(fr.length - 1, ld + 10); k++) dts.push(fr[k].t - fr[k - 1].t);
    const dt = median(dts.filter((d) => d > 0));
    const flight = fr[ld].t - fr[tk].t - dt;
    let pk = best.s;
    for (let k = best.s; k < ld; k++) if (ok(k) && fr[k].foot < fr[pk].foot) pk = k;
    // load: lowest head position (deepest dip) before takeoff
    const window = mode === 'standing' ? 1.2 : 0.5;
    let lo = tk;
    for (let k = tk; k >= 0 && fr[tk].t - fr[k].t <= window; k--) if (fr[k].top >= 0 && fr[k].top > fr[lo].top) lo = k;
    const cm = calib.cmPerRow;
    return {
      flight,
      fps: Math.round(1 / dt),
      loadDepthCm: Math.max(0, (fr[lo].top - calib.standTop) * cm),
      loadToTakeoff: fr[tk].t - fr[lo].t,
      peakClearCm: Math.max(0, (g - fr[pk].foot) * cm),
      frames: {
        load: thumb(fr[lo], calib, g, 'top'),
        takeoff: thumb(fr[tk], calib, g, 'foot'),
        peak: thumb(fr[pk], calib, g, 'foot'),
        landing: thumb(fr[ld], calib, g, 'foot'),
      },
      times: { load: fr[lo].t, takeoff: fr[tk].t, peak: fr[pk].t, landing: fr[ld].t },
    };
  }

  // Small JPEG of a frame with the ground line and the tracked point drawn on.
  function thumb(f, calib, ground, mark) {
    const c = document.createElement('canvas');
    c.width = f.img.width; c.height = f.img.height;
    const x = c.getContext('2d');
    x.putImageData(f.img, 0, 0);
    x.strokeStyle = '#c8f04a'; x.lineWidth = 1; x.setLineDash([3, 3]);
    x.beginPath(); x.moveTo(0, ground + 0.5); x.lineTo(c.width, ground + 0.5); x.stroke();
    x.setLineDash([]);
    const y = mark === 'top' ? f.top : f.foot;
    if (y >= 0) { x.strokeStyle = '#ffffff'; x.beginPath(); x.moveTo(0, y + 0.5); x.lineTo(c.width, y + 0.5); x.stroke(); }
    return c.toDataURL('image/jpeg', 0.7);
  }

  global.Live = { start, unlockAudio, speak, analyze, bodyRows };
})(window);
