// Live jump test: camera preview -> "get in frame" coaching -> jump cue -> automatic
// takeoff/landing detection -> phase analysis (load, takeoff, peak, landing).
// Tracking: MediaPipe pose landmarks (pose.js). Units are 1/1000 of frame height.
(function (global) {
  'use strict';
  const TW = 160; // thumbnail width

  function speak(text) {
    try {
      if (!('speechSynthesis' in window) || !text) return;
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
      if (actx.state === 'suspended') actx.resume();
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = freq; g.gain.value = 0.15;
      o.connect(g); g.connect(actx.destination);
      o.start(); o.stop(actx.currentTime + ms / 1000);
    } catch { /* no audio */ }
  }
  // Call from a tap so iOS allows sound and speech later.
  function unlockAudio() {
    beep(1, 1);
    try { speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch { /* ignore */ }
  }

  const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
  const range = (a) => (a.length ? Math.max(...a) - Math.min(...a) : Infinity);

  /**
   * start({ video, mode: 'standing'|'approach', facing, heightCm, onStatus(text, tone, big), onDone(result), onError(msg, blob) })
   */
  async function start(opts) {
    const { video, mode, heightCm, onStatus } = opts;
    const onDone = (r) => opts.onDone(r), onError = (m, b) => opts.onError(m, b);

    onStatus('Loading the body tracker… (first time only: about 20 MB)', '', '');
    let stream;
    try {
      [stream] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: opts.facing || 'user', frameRate: { ideal: 60 }, height: { ideal: 1280 }, width: { ideal: 720 } },
        }),
        Pose.load().then(() => Pose.setMode('VIDEO')),
      ]);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      if (e && e.name === 'NotAllowedError') onError('Camera access was blocked. Allow the camera for this site (iPhone Settings → Safari → Camera), then try again.');
      else if (e && /NotFound|NotReadable|Overconstrained/.test(String(e.name))) onError('Could not open the camera on this device.');
      else onError("Couldn't load the body tracker on this browser. Use a slow-mo video instead.");
      return { stop() {} };
    }
    video.srcObject = stream;
    video.muted = true; video.playsInline = true;
    await video.play().catch(() => {});
    await new Promise((r) => (video.videoWidth ? r() : video.addEventListener('loadedmetadata', r, { once: true })));
    const settings = stream.getVideoTracks()[0].getSettings();
    const TH = Math.round((TW * video.videoHeight) / video.videoWidth);

    // Record the attempt so it can be reviewed frame by frame.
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

    let stopped = false, wakeLock = null;
    navigator.wakeLock?.request('screen').then((w) => (wakeLock = w)).catch(() => {});

    let phase = 'frame', phaseAt = performance.now(), lastSpoken = '', lastSpokenAt = 0;
    let samples = [];          // {t, foot, hip, nose, pts, thumb}
    let calib = null;          // {ground, hip, nose, ppm}
    let airStartT = null, refGround = 0, lostSince = null;

    function say(text, tone = '', big = '', voice = text) {
      onStatus(text, tone, big);
      const now = performance.now();
      if (voice && (voice !== lastSpoken || now - lastSpokenAt > 7000) && now - lastSpokenAt > 2200) {
        speak(voice); lastSpoken = voice; lastSpokenAt = now;
      }
    }
    const setPhase = (p) => { phase = p; phaseAt = performance.now(); };

    function frameCheck(f, t) {
      if (!f) {
        if (lostSince == null) lostSince = t;
        return t - lostSince > 4
          ? { msg: "I can't see you yet. Stand 3–4 m from the phone with your whole body in view and some light on you.", voice: 'Make sure your whole body is in view' }
          : { msg: 'Step into the frame.', voice: 'Step into the frame' };
      }
      lostSince = null;
      if (f.feetVis < 0.5 || f.foot > 985) return { msg: 'I need to see your feet. Move back or tilt the phone down.', voice: 'I need to see your feet' };
      if (f.noseVis < 0.5 || f.nose < 60) return { msg: 'Move back a little. Your head is cut off.', voice: 'Move back a little' };
      const body = f.foot - f.nose;
      if (body < 280) return { msg: 'Come a bit closer.', voice: 'Come a bit closer' };
      if (mode === 'standing' && f.nose < body * 0.22) return { msg: 'Move back a bit to leave room above your head for the jump.', voice: 'Move back a bit, I need room above your head' };
      return null;
    }

    function thumb() {
      const c = document.createElement('canvas'); c.width = TW; c.height = TH;
      c.getContext('2d').drawImage(video, 0, 0, TW, TH);
      return c;
    }

    function onFrame(t) {
      let f = Pose.detectVideo(video, t * 1000);
      // After calibration only trust frames showing the whole body at about the calibrated size
      // (partial bodies at the frame edge give made-up foot positions).
      if (f && calib) {
        const size = (f.foot - f.nose) / (calib.ground - calib.nose);
        if (f.feetVis < 0.5 || f.noseVis < 0.4 || size < 0.6 || size > 1.4) f = null;
      }
      const sm = { t, foot: f ? f.foot : null, hip: f ? f.hip : null, nose: f ? f.nose : null, pts: f ? f.pts : null, thumb: phase === 'armed' || phase === 'landed' ? thumb() : null };
      samples.push(sm);
      while (samples.length && samples[0].t < t - 5) samples.shift();
      const since = (performance.now() - phaseAt) / 1000;

      if (phase === 'frame') {
        const bad = frameCheck(f, t);
        if (bad) return say(bad.msg, 'warn', '', bad.voice);
        const recent = samples.filter((x) => x.t > t - 0.8 && x.foot != null);
        const span = recent.length ? t - recent[0].t : 0;
        const still = span > 0.6 && range(recent.map((x) => x.hip)) < 15 && range(recent.map((x) => x.foot)) < 12;
        if (!still) return say('Good. Now hold still.', '', '', 'Hold still');
        const ground = median(recent.map((x) => x.foot)), nose = median(recent.map((x) => x.nose));
        calib = { ground, hip: median(recent.map((x) => x.hip)), nose, ppm: (ground - nose) / (0.915 * heightCm / 100) };
        if (mode === 'standing') {
          startRecording(); beep(660); setPhase('armed'); airStartT = null;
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
        startRecording(); beep(660); setPhase('armed'); airStartT = null;
        return say('Go! Run in and jump.', 'go', 'GO', 'Go!');
      }

      if (phase === 'armed') {
        if (since > (mode === 'standing' ? 10 : 15)) {
          stopRecording(); setPhase('frame'); airStartT = null;
          return say("Didn't catch a jump. Let's go again.", 'warn', '', "Didn't catch a jump. Let's go again.");
        }
        if (!f) return;
        const lift = Math.max(0.03 * calib.ppm, 6);
        const g = calib.ground;
        if (airStartT == null && f.foot < g - lift) { airStartT = t; refGround = g; }
        else if (airStartT != null && f.foot >= refGround - lift / 2) {
          if (t - airStartT < 0.15) { airStartT = null; return; } // a running stride, not the jump
          setPhase('landed');
        }
        return;
      }

      if (phase === 'landed' && since > 0.5) { setPhase('done'); finish(); }
    }

    async function finish() {
      const blob = await stopRecording();
      let res = null;
      try { res = analyze(samples, calib, mode); } catch (e) { console.error('analyze failed', e); }
      cleanup();
      if (!res) {
        speak('Try that again');
        return onError("Couldn't measure that one cleanly. Keep your whole body in frame and land inside it.", blob);
      }
      speak('Got it');
      res.recording = blob;
      res.cameraFps = settings.frameRate || null;
      onDone(res);
    }

    let busy = false;
    function loop() {
      if (stopped) return;
      const tick = (t) => {
        if (stopped) return;
        if (!busy) {
          busy = true;
          try { onFrame(t); } catch (e) { console.error('frame failed', e); }
          busy = false;
        }
        loop();
      };
      if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
        video.requestVideoFrameCallback((now, meta) => tick(meta.captureTime ? meta.captureTime / 1000 : meta.mediaTime || now / 1000));
      } else {
        requestAnimationFrame((now) => tick(now / 1000));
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
    return {
      stop() { if (!stopped) { stopRecording(); cleanup(); try { speechSynthesis.cancel(); } catch { /* */ } } },
      settings,
    };
  }

  function analyze(samples, calib, mode) {
    if (!calib) return null;
    const j = Pose.findJump(samples, calib.ppm, calib.ground, mode === 'standing' ? 0.15 : 0.2);
    if (!j) return null;
    const dts = [];
    for (let i = 1; i < samples.length; i++) dts.push(samples[i].t - samples[i - 1].t);
    const dt = median(dts.filter((d) => d > 0));
    const ppm = calib.ppm, sm = j.samples;
    return {
      flight: j.flight,
      fps: Math.round(1 / dt),
      loadDepthCm: Math.max(0, ((sm.load.hip - calib.hip) / ppm) * 100),
      loadToTakeoff: j.takeoff - sm.load.t,
      peakClearCm: Math.max(0, ((j.ground - j.footPeak) / ppm) * 100),
      frames: {
        load: still(sm.load, j.ground), takeoff: still(sm.takeoff, j.ground),
        peak: still(sm.peak, j.ground), landing: still(sm.landing, j.ground),
      },
      times: { load: sm.load.t, takeoff: j.takeoff, peak: sm.peak.t, landing: j.landing },
    };
  }

  // Phase snapshot: the frame, the floor line and the tracked skeleton.
  function still(s, ground) {
    const src = s.thumb;
    const c = document.createElement('canvas');
    c.width = src ? src.width : TW; c.height = src ? src.height : Math.round(TW * 1.33);
    const x = c.getContext('2d');
    if (src) x.drawImage(src, 0, 0); else { x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); }
    const gy = (ground / 1000) * c.height;
    x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 1; x.setLineDash([3, 3]);
    x.beginPath(); x.moveTo(0, gy); x.lineTo(c.width, gy); x.stroke(); x.setLineDash([]);
    if (s.pts) Pose.drawSkeleton(x, s.pts, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.72);
  }

  global.Live = { start, unlockAudio, speak };
})(window);
