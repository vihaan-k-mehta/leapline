// Leapline — free vertical jump trainer + tester. Local-only, no accounts.
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app');
  const KEY = 'leapline.v1';
  const RIM_CM = 304.8, NET_M_CM = 243, NET_W_CM = 224;

  // ---------- state ----------
  const blank = () => ({ profile: null, jumps: [], sessions: [], pain: [], milestones: [] });
  let S;
  try { S = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch { S = blank(); }
  const save = () => localStorage.setItem(KEY, JSON.stringify(S));

  // ---------- utils ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const imperial = () => (S.profile?.units || 'in') === 'in';
  const len = (cm, d = 1) => (imperial() ? (cm / 2.54).toFixed(d) : cm.toFixed(d));
  const unit = () => (imperial() ? 'in' : 'cm');
  const ftin = (cm) => { const i = cm / 2.54; const f = Math.floor(i / 12); return `${f}′ ${(i - f * 12).toFixed(1)}″`; };
  const toCm = (v) => (imperial() ? v * 2.54 : v);
  const fromCm = (cm) => (imperial() ? cm / 2.54 : cm);
  const dayMs = 864e5;
  const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const startOfWeek = (d) => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }; // Monday
  const fmtDate = (ts) => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast'; t.role = 'status'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  }

  // Icon set (24px grid, 2px stroke) — matches the tab bar glyphs.
  const ICONS = {
    video: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5"/>',
    chevL: '<path d="M15 18l-6-6 6-6"/>', chevR: '<path d="M9 18l6-6-6-6"/>', chevD: '<path d="M6 9l6 6 6-6"/>',
    chevsL: '<path d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/>',
    check: '<path d="M5 12l5 5 9-10"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
    alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>', upload: '<path d="M12 20V8M7 13l5-5 5 5M4 4h16"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    share: '<path d="M12 3v13M7 8l5-5 5 5"/><path d="M5 12v8h14v-8"/>',
  };
  const I = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Jump types are tracked separately. Stored keys: 'standing' and 'runup' (approach).
  const TYPES = [['standing', 'Standing'], ['runup', 'Approach']];
  const typeName = (t) => (t === 'runup' ? 'Approach' : 'Standing');
  const curType = () => S.profile?.mode || 'standing';
  const setType = (t) => { S.profile.mode = t; save(); };
  const goalFor = (t) => (t === 'runup' ? S.profile.goalApproachCm || Math.round(S.profile.goalCm * 1.15) : S.profile.goalCm);
  const counted = (t) => S.jumps.filter((j) => j.counted !== false && (!t || (j.type || 'standing') === t));
  const best = (t = curType()) => counted(t).reduce((b, j) => (!b || j.heightCm > b.heightCm ? j : b), null);
  const seg = (id, cur) => `<div class="seg" id="${id}" role="group" aria-label="Jump type">${TYPES.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;
  const bindSeg = (id, fn) => { const el = $('#' + id); if (el) el.onclick = (e) => { const b = e.target.closest('button'); if (b) { setType(b.dataset.v); fn(b.dataset.v); } }; };
  function weekNo() {
    if (!S.profile) return 1;
    return Math.min(S.profile.weeks, Math.max(1, Math.floor((startOfWeek(Date.now()) - startOfWeek(S.profile.start)) / (7 * dayMs)) + 1));
  }
  const sessionsThisWeek = () => S.sessions.filter((s) => s.date >= +startOfWeek(Date.now()));

  // ---------- router ----------
  let route = 'home', cleanup = null;
  function go(r, opts) {
    if (cleanup) { cleanup(); cleanup = null; }
    route = r;
    if (!S.profile && r !== 'onboard') route = 'welcome';
    $('#tabs').hidden = ['welcome', 'onboard', 'workout', 'live'].includes(route);
    document.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-current', b.dataset.go === route ? 'page' : 'false'));
    window.scrollTo(0, 0);
    (SCREENS[route] || SCREENS.home)(opts || {});
  }
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));

  // ---------- welcome + onboarding ----------
  const SCREENS = {};
  SCREENS.welcome = () => {
    app.innerHTML = `
      <div class="hero">
        <div class="logo"><img src="icons/icon.svg" alt="">Leapline</div>
        <h1 style="font-size:40px;line-height:44px;margin-top:32px">Jump higher.<br><span class="accent">Free, for real.</span></h1>
        <p class="muted">Film a jump in slow motion, get your vertical to the centimetre-ish, and follow a plan that adapts to how your legs feel. No account, no paywall, no trial that turns into a bill.</p>
      </div>
      <ul class="list" style="margin:8px 0 24px">
        <li class="feat">${I('video')}<span>Live test: it tells you when to jump and measures you automatically</span></li>
        <li class="feat">${I('target')}<span>Your touch height, and how far you are from the rim or net</span></li>
        <li class="feat">${I('calendar')}<span>A 3-phase plan for gym or home, 2–4 days a week</span></li>
        <li class="feat">${I('lock')}<span>Everything stays on this phone</span></li>
      </ul>
      <button class="btn primary block" id="start">Set up my plan</button>
      <p class="xs muted" style="margin-top:16px">Not medical advice. If something hurts, stop and see a professional. Under 18? Train with an adult who knows the lifts.</p>`;
    $('#start').onclick = () => go('onboard');
  };

  SCREENS.onboard = () => {
    const d = { name: '', sport: 'basketball', units: 'in', heightCm: 178, reachCm: 229, goalCm: null, currentCm: null, days: 3, weeks: 12, place: 'gym', ...(S.profile || {}) };
    let step = 0;
    const steps = [
      () => `<h1>What do you jump for?</h1><p class="muted">Changes what we compare your touch height to.</p>
        <label for="nm">First name (optional)</label><input id="nm" type="text" maxlength="40" value="${esc(d.name)}" autocomplete="given-name">
        <label>Sport</label><div class="row wrap" data-k="sport">${chips(['basketball', 'volleyball', 'track', 'other'], d.sport)}</div>
        <label>Units</label><div class="row wrap" data-k="units">${chips([['in', 'Inches'], ['cm', 'Centimetres']], d.units)}</div>`,
      () => `<h1>Your body</h1><p class="muted">Standing reach = how high your fingertips go standing flat-footed, one arm up. Don't know it? We'll estimate it from height.</p>
        <label for="ht">Height (${d.units})</label><input id="ht" type="number" inputmode="decimal" value="${fmt(d.heightCm, d.units)}">
        <label for="rc">Standing reach (${d.units})</label><input id="rc" type="number" inputmode="decimal" value="${fmt(d.reachCm, d.units)}">
        <button class="btn sm" id="est" style="margin-top:8px">Estimate from height</button>`,
      () => `<h1>Your goal</h1>
        <label for="cur">Current vertical, if you know it (${d.units})</label><input id="cur" type="number" inputmode="decimal" placeholder="Skip — measure it in the app" value="${d.currentCm ? fmt(d.currentCm, d.units) : ''}">
        <label for="gl">Goal vertical (${d.units})</label><input id="gl" type="number" inputmode="decimal" placeholder="${d.units === 'in' ? 'e.g. 30' : 'e.g. 75'}" value="${d.goalCm ? fmt(d.goalCm, d.units) : ''}">
        <p class="xs muted" style="margin-top:8px" id="rimhint"></p>`,
      () => `<h1>Your schedule</h1>
        <label>Training days per week</label><div class="row wrap" data-k="days">${chips([[2, '2'], [3, '3'], [4, '4']], d.days)}</div>
        <label>Plan length</label><div class="row wrap" data-k="weeks">${chips([[6, '6 weeks'], [9, '9 weeks'], [12, '12 weeks'], [16, '16 weeks']], d.weeks)}</div>
        <label>Where do you usually train?</label><div class="row wrap" data-k="place">${chips([['gym', 'Gym'], ['home', 'Home / no barbell']], d.place)}</div>
        <p class="xs muted" style="margin-top:12px">You can switch gym/home before every session.</p>`,
    ];
    function fmt(cm, u) { return u === 'in' ? +(cm / 2.54).toFixed(1) : Math.round(cm); }
    function readNum(id) { const v = parseFloat($('#' + id)?.value); return isFinite(v) && v > 0 ? (d.units === 'in' ? v * 2.54 : v) : null; }
    function collect() {
      if (step === 0) d.name = $('#nm').value.trim();
      if (step === 1) { d.heightCm = readNum('ht') || d.heightCm; d.reachCm = readNum('rc') || d.reachCm; }
      if (step === 2) { d.currentCm = readNum('cur'); d.goalCm = readNum('gl'); }
    }
    function render() {
      app.innerHTML = `<div class="step-dots">${steps.map((_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>
        ${steps[step]()}
        <div class="row" style="margin-top:24px">${step ? '<button class="btn" id="back">Back</button>' : ''}<button class="btn primary grow" id="next">${step === steps.length - 1 ? 'Start training' : 'Next'}</button></div>
        <p class="xs danger-t" id="err" role="alert"></p>`;
      app.querySelectorAll('[data-k]').forEach((g) => g.addEventListener('click', (e) => {
        const b = e.target.closest('.chip'); if (!b) return;
        collect();
        const k = g.dataset.k; d[k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v;
        render();
      }));
      if ($('#est')) $('#est').onclick = () => { const h = readNum('ht') || d.heightCm; d.heightCm = h; d.reachCm = Math.round(h * 1.33); render(); };
      if ($('#rimhint')) {
        const upd = () => { const g = readNum('gl'); $('#rimhint').textContent = g ? `With your reach, that's a touch of ${d.units === 'in' ? ftin(d.reachCm + g) : Math.round(d.reachCm + g) + ' cm'} — rim is ${d.units === 'in' ? '10′' : '305 cm'}.` : ''; };
        $('#gl').addEventListener('input', upd); upd();
      }
      if ($('#back')) $('#back').onclick = () => { collect(); step--; render(); };
      $('#next').onclick = () => {
        collect();
        if (step === 1 && (d.heightCm < 100 || d.heightCm > 250)) return ($('#err').textContent = 'Height looks off — check the units.');
        if (step === 1 && d.reachCm < d.heightCm) return ($('#err').textContent = 'Standing reach is usually about 1.3× your height.');
        if (step === 2 && !d.goalCm) d.goalCm = Math.round((d.currentCm || (d.units === 'in' ? 50.8 : 50)) + 10);
        if (step < steps.length - 1) { step++; return render(); }
        const wasNew = !S.profile;
        S.profile = { ...d, start: S.profile?.start || Date.now() };
        if (wasNew && d.currentCm) S.jumps.push({ id: uid(), date: Date.now(), heightCm: d.currentCm, flight: null, type: 'standing', source: 'self-reported', counted: true });
        save(); go('home');
      };
    }
    render();
  };
  function chips(opts, cur) {
    return opts.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o[0].toUpperCase() + o.slice(1)]; return `<button type="button" class="chip" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${l}</button>`; }).join('');
  }

  // ---------- home ----------
  SCREENS.home = () => {
    const p = S.profile, t = curType(), b = best(t), goal = goalFor(t), wk = weekNo(), phase = Plan.phaseForWeek(wk, p.weeks);
    const keys = Plan.sessionKeysFor(p.days), done = sessionsThisWeek().length;
    const gap = b ? goal - b.heightCm : null;
    const other = best(t === 'runup' ? 'standing' : 'runup');
    const last = S.jumps.filter((j) => j.flight).sort((a, c) => c.date - a.date)[0];
    const stale = !last || Date.now() - last.date > 7 * dayMs;
    const today = (new Date().getDay() + 6) % 7;
    const doneDays = new Set(sessionsThisWeek().map((s) => (new Date(s.date).getDay() + 6) % 7));
    const trainDays = { 2: [1, 4], 3: [0, 2, 4], 4: [0, 1, 3, 4] }[p.days];
    app.innerHTML = `
      <div class="row between"><div class="logo"><img src="icons/icon.svg" alt="">Leapline</div><span class="pill">Week ${wk} of ${p.weeks}</span></div>
      <h1 style="margin-top:20px">${p.name ? `Hey ${esc(p.name)}.` : 'Ready to jump?'}</h1>
      ${seg('htype', t)}
      <div class="card">
        <div class="row between"><span class="muted small">Best ${typeName(t).toLowerCase()} vertical</span>${other ? `<span class="xs muted">${typeName(t === 'runup' ? 'standing' : 'runup')}: ${len(other.heightCm)} ${unit()}</span>` : ''}</div>
        ${b ? `<div class="big">${len(b.heightCm)}<small>${unit()}</small></div>
          <div class="row between small" style="margin-top:12px"><span class="muted">Goal ${len(goal)} ${unit()}</span>
          <span class="${gap <= 0 ? 'success-t' : ''}">${gap <= 0 ? 'Goal reached' : `${len(gap)} ${unit()} to go`}</span></div>
          <div class="bar" style="margin-top:8px"><i style="width:${Math.min(100, (b.heightCm / goal) * 100)}%"></i></div>`
        : `<div class="big">—</div><p class="muted small" style="margin-top:8px">No ${typeName(t).toLowerCase()} jumps yet. Your first test sets the baseline.</p>`}
      </div>
      ${stale && b ? `<div class="card notice small">${I('clock')}<span>It's been over a week since your last measured jump. Test again to keep the plan honest.</span></div>` : ''}
      <button class="btn primary block" id="film">${I('video')}Test my ${typeName(t).toLowerCase()} jump</button>
      <h2>This week · ${esc(phase.name)}</h2>
      <div class="week" aria-label="Training days">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => `<div class="day ${trainDays.includes(i) ? 'train' : ''} ${doneDays.has(i) ? 'done' : ''} ${i === today ? 'today' : ''}">${l}</div>`).join('')}</div>
      <div class="card row between">
        <div><b>${done >= keys.length ? 'Week complete' : `Session ${keys[done]}: ${esc(phase.sessions[keys[done]].title)}`}</b><div class="small muted">${Math.min(done, keys.length)} of ${keys.length} sessions done</div></div>
        <button class="btn sm ${done >= keys.length ? '' : 'primary'}" id="train">${done >= keys.length ? 'Extra' : 'Start'}</button>
      </div>
      ${b ? touchCard(b) : ''}`;
    $('#film').onclick = () => go('measure');
    $('#train').onclick = () => go('train');
    bindSeg('htype', () => go('home'));
  };

  function touchCard(j) {
    const p = S.profile, touch = p.reachCm + j.heightCm;
    const targets = p.sport === 'volleyball'
      ? [['Women’s net', NET_W_CM], ['Men’s net', NET_M_CM], ['Rim', RIM_CM]]
      : [['Rim', RIM_CM], ['Dunk height (hand over rim)', RIM_CM + 15]];
    return `<div class="card"><div class="muted small">Your touch</div>
      <div class="touch">${imperial() ? ftin(touch) : Math.round(touch) + ' cm'}</div>
      <ul class="list small" style="margin-top:8px">${targets.map(([n, h]) => {
        const d = touch - h;
        return `<li><span class="grow">${n}</span><span class="${d >= 0 ? 'success-t' : 'muted'}">${d >= 0 ? `+${len(d)} ${unit()} over` : `${len(-d)} ${unit()} short`}</span></li>`;
      }).join('')}</ul></div>`;
  }

  // ---------- measure ----------
  SCREENS.measure = (opts) => {
    const t = curType();
    app.innerHTML = `
      <h1>Test your jump</h1>
      ${seg('mtype', t)}
      <div class="card small">
        <h3>${t === 'runup' ? 'Approach jump' : 'Standing jump'}</h3>
        <ol style="margin:8px 0 0;padding-left:20px" class="muted">
          <li>Prop your phone up at about hip height, side-on to where you'll jump, 3–4 m away.</li>
          <li>Whole body in view, feet included, with some room above your head. Any background is fine; good light helps.</li>
          ${t === 'runup'
            ? `<li>First stand on your takeoff spot so it can see you. Then walk back to your start mark, wait for <b>Go</b>, run in and jump.</li>
               <li>Take off and land inside the frame.</li>`
            : `<li>Step into the frame and hold still. When you hear <b>Jump</b>, jump as high as you can.</li>
               <li>Land where you took off, and land tall.</li>`}
        </ol>
      </div>
      <div class="row" style="margin:8px 0 12px">
        <span class="small muted grow">Camera</span>
        <div class="seg sm" id="facing" role="group" aria-label="Camera">${[['user', 'Front'], ['environment', 'Back']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === (S.profile.facing || 'user')}">${l}</button>`).join('')}</div>
      </div>
      <button class="btn primary block" id="golive">${I('video')}Start live test</button>
      <label class="btn block" for="vid" style="margin:12px 0 0;color:var(--text)">${I('upload')}Use a slow-mo video instead</label>
      <input id="vid" type="file" accept="video/*" class="hidden">
      <p class="xs muted" style="margin-top:12px">Tracking runs on your phone. The first live test downloads the body tracker once (about 20 MB); after that it works offline. A 240 fps Slo-mo video is the most accurate option.</p>
      <div id="work"></div>`;
    let url = null, cancelled = false;
    cleanup = () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
    bindSeg('mtype', () => go('measure'));
    $('#facing').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.profile.facing = b.dataset.v; save(); go('measure'); };
    $('#golive').onclick = () => { Live.unlockAudio(); go('live'); };
    $('#vid').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(f);
      setupMarker(url, () => cancelled);
    };
    if (opts.review) { url = opts.review; setupMarker(url, () => cancelled); setTimeout(() => $('#work').scrollIntoView(), 50); }
  };

  // ---------- live test ----------
  SCREENS.live = () => {
    const t = curType(), facing = S.profile.facing || 'user';
    app.innerHTML = `
      <div class="row between"><button class="btn sm" id="lstop">${I('x')}Stop</button><span class="pill">${typeName(t)}</span></div>
      <div class="live ${facing === 'user' ? 'mirror' : ''}">
        <video id="lv" playsinline muted autoplay></video>
        <div class="live-big" id="lbig" aria-hidden="true"></div>
      </div>
      <div class="card live-status" id="lstat" role="status" aria-live="assertive">Starting camera…</div>
      <p class="xs muted" id="lfps"></p>`;
    let session = null, gone = false;
    cleanup = () => { gone = true; session?.stop(); };
    $('#lstop').onclick = () => go('measure');
    Live.start({
      video: $('#lv'), mode: t === 'runup' ? 'approach' : 'standing', facing, heightCm: S.profile.heightCm,
      onStatus(text, tone, big) {
        if (gone) return;
        const st = $('#lstat'); st.textContent = text; st.dataset.tone = tone || '';
        const bg = $('#lbig'); bg.textContent = big || ''; bg.classList.toggle('on', !!big);
      },
      onError(msg, blob) {
        if (gone) return;
        $('#lstat').textContent = msg; $('#lstat').dataset.tone = 'warn';
        $('#lbig').classList.remove('on');
        const row = document.createElement('div'); row.className = 'grid2'; row.style.marginTop = '12px';
        row.innerHTML = `<button class="btn primary" id="lretry">Try again</button>${blob ? '<button class="btn" id="lrev">Review frames</button>' : '<button class="btn" id="lback">Back</button>'}`;
        $('#lstat').after(row);
        $('#lretry').onclick = () => go('live');
        if ($('#lrev')) $('#lrev').onclick = () => go('measure', { review: URL.createObjectURL(blob) });
        if ($('#lback')) $('#lback').onclick = () => go('measure');
      },
      onDone(res) {
        if (gone) return;
        session = null;
        const chk = Measure.check(res.flight);
        if (!chk.ok) return this.onError(chk.msg, res.recording);
        const r = Measure.fromFlight(res.flight);
        const prevBest = best(t);
        const j = {
          id: uid(), date: Date.now(), flight: res.flight, heightCm: r.heightM * 100, errCm: Measure.errorM(res.flight, res.fps * 2) * 100, // sub-frame curve fit: about half the plain frame-rounding error
          takeoffMs: r.takeoffMs, fps: res.fps, type: t, counted: true, source: 'live',
          phases: { loadDepthCm: res.loadDepthCm, loadToTakeoff: res.loadToTakeoff, peakClearCm: res.peakClearCm, times: res.times },
          frames: res.frames,
        };
        S.jumps.push(j);
        pruneFrames();
        const isPB = !prevBest || j.heightCm > prevBest.heightCm;
        const newMs = checkMilestones(j);
        save();
        go('result', { j, isPB, newMs, recording: res.recording });
      },
    }).then((s2) => {
      if (gone) return s2.stop();
      session = s2;
      if (s2.settings?.frameRate) $('#lfps').textContent = `Camera: ${Math.round(s2.settings.frameRate)} fps`;
    });
  };

  // Phase snapshots are small JPEGs; keep them for the 15 most recent jumps so storage stays small.
  function pruneFrames() {
    const withFrames = S.jumps.filter((j) => j.frames).sort((a, b) => b.date - a.date);
    withFrames.slice(15).forEach((j) => delete j.frames);
  }

  function setupMarker(url, isCancelled) {
    const w = $('#work');
    w.innerHTML = `
      <div class="card">
        <video id="v" playsinline muted preload="auto" src="${url}"></video>
        <input type="range" class="scrub" id="scrub" min="0" max="1000" value="0" aria-label="Scrub video" style="margin-top:12px">
        <div class="row between xs muted"><span id="tc">0.000 s</span><span id="fpsl">detecting frame rate…</span></div>
        <div class="grid3" style="margin-top:12px">
          <button class="btn sm" id="b10" aria-label="Back 10 frames">${I('chevsL')}10</button>
          <button class="btn sm" id="b1" aria-label="Back 1 frame">${I('chevL')}1</button>
          <button class="btn sm" id="f1" aria-label="Forward 1 frame">1${I('chevR')}</button>
        </div>
        <div id="fpsrow" class="hidden"><label for="fpssel">Couldn't read the frame rate — what was it filmed at?</label>
          <select id="fpssel"><option>30</option><option>60</option><option>120</option><option>240</option></select></div>
        <label for="speed">How does the video play?</label>
        <select id="speed">
          <option value="1">Real speed (normal or high-fps file)</option>
          <option value="0.25">Slowed down — 120 fps Slo-mo</option>
          <option value="0.125">Slowed down — 240 fps Slo-mo</option>
        </select>
        <p class="xs muted" id="speedhint" style="margin-top:6px"></p>
      </div>
      <div class="card">
        <h3>Mark the jump</h3>
        <p class="small muted">Step to the <b>last frame with toes on the floor</b> → Takeoff. Then the <b>first frame a foot touches down</b> → Landing.</p>
        <button class="btn block" id="auto">${I('sparkles')}Find takeoff &amp; landing for me</button>
        <div class="bar hidden" id="aprog" style="margin-top:8px"><i style="width:0"></i></div>
        <div class="marks" style="margin-top:12px">
          <button class="mark" id="mt"><div class="xs muted">Takeoff</div><b id="mtv">not set</b></button>
          <button class="mark" id="ml"><div class="xs muted">Landing</div><b id="mlv">not set</b></button>
        </div>
        <p class="small muted" style="margin-top:12px">Saves as a <b>${typeName(curType()).toLowerCase()}</b> jump.</p>
        <p class="small danger-t" id="merr" role="alert" style="margin-top:12px"></p>
        <button class="btn primary block" id="calc" disabled>Get my vertical</button>
      </div>`;
    const v = $('#v');
    let fileFps = 30, takeoff = null, landing = null;
    const type = curType();
    const frame = () => 1 / fileFps;
    const speed = () => parseFloat($('#speed').value);
    const updateHint = () => {
      const cap = fileFps / speed();
      $('#speedhint').textContent = `File: ${fileFps} fps → effective ${Math.round(cap)} fps capture.` + (cap < 100 ? ' Normal-speed video can be off by several cm — use Slo-mo if you can.' : '');
    };
    const setT = () => {
      $('#tc').textContent = `${v.currentTime.toFixed(3)} s`;
      $('#scrub').value = Math.round((v.currentTime / (v.duration || 1)) * 1000);
    };
    const refresh = () => {
      $('#mtv').textContent = takeoff == null ? 'not set' : takeoff.toFixed(3) + ' s';
      $('#mlv').textContent = landing == null ? 'not set' : landing.toFixed(3) + ' s';
      $('#mt').classList.toggle('set', takeoff != null); $('#ml').classList.toggle('set', landing != null);
      $('#merr').textContent = '';
      $('#calc').disabled = !(takeoff != null && landing != null);
    };
    v.addEventListener('loadedmetadata', async () => {
      if (!isFinite(v.duration)) {
        // MediaRecorder files can report an infinite duration until seeked to the end once.
        v.currentTime = 1e101;
        await new Promise((r) => v.addEventListener('durationchange', r, { once: true }));
        v.currentTime = 0;
        if (!isFinite(v.duration)) { $('#fpsl').textContent = 'Could not read this video. Try another file.'; return; }
      }
      const f = await Measure.detectFps(v);
      if (f && f > 10 && f < 1000) fileFps = f;
      $('#fpsl').textContent = f ? `${fileFps} fps file` : `assuming ${fileFps} fps`;
      $('#fpsrow').classList.toggle('hidden', !!f);
      if (fileFps >= 100) $('#speed').value = '1';
      updateHint(); setT();
    });
    v.addEventListener('error', () => ($('#fpsl').textContent = 'This video format is not supported by your browser.'));
    v.addEventListener('timeupdate', setT);
    $('#speed').onchange = updateHint;
    $('#fpssel').onchange = (e) => { fileFps = +e.target.value; $('#fpsl').textContent = `${fileFps} fps (set by you)`; updateHint(); };
    $('#scrub').oninput = (e) => { v.currentTime = (e.target.value / 1000) * v.duration; };
    const stepBy = (n) => Measure.seek(v, v.currentTime + n * frame()).then(setT);
    $('#b10').onclick = () => stepBy(-10); $('#b1').onclick = () => stepBy(-1); $('#f1').onclick = () => stepBy(1);
    $('#mt').onclick = () => { takeoff = v.currentTime; refresh(); };
    $('#ml').onclick = () => { landing = v.currentTime; refresh(); };
    $('#auto').onclick = async () => {
      const btn = $('#auto'); btn.disabled = true; btn.textContent = 'Scanning video…';
      $('#aprog').classList.remove('hidden');
      try {
        const prog = (p) => ($('#aprog i').style.width = p * 100 + '%');
        let r = null;
        try {
          // Body tracking first; the exact times it returns are converted to the marker convention
          // (last frame on the ground -> first frame on the ground).
          const pr = await Pose.trackClip(v, fileFps, speed(), S.profile.heightCm, Measure.seek, prog, isCancelled);
          if (pr) r = { takeoff: pr.takeoff - frame() / 2, landing: pr.landing + frame() / 2 };
        } catch (e) { console.warn('pose tracking unavailable', e); }
        if (!r && !isCancelled()) r = await Measure.autoDetect(v, fileFps, prog, isCancelled);
        if (isCancelled()) return;
        if (!r) {
          $('#merr').textContent = 'Couldn’t find a clear jump. Usually the camera moved, the feet left the frame, or the floor blends with your shoes. Mark the frames by hand — it only takes a few taps.';
        } else {
          takeoff = r.takeoff; landing = r.landing; refresh();
          await Measure.seek(v, takeoff); setT();
          toast('Suggested — step frames to fine-tune, then tap the marks again');
        }
      } finally {
        if (!isCancelled()) { btn.disabled = false; btn.innerHTML = `${I('sparkles')}Find takeoff &amp; landing for me`; $('#aprog').classList.add('hidden'); }
      }
    };
    $('#calc').onclick = () => {
      // takeoff mark = last ground frame, landing mark = first ground frame → air time is the span between.
      // true takeoff is ~half a frame after the last ground frame, true landing ~half a frame before the first ground frame.
      const flight = (landing - takeoff - frame()) * speed();
      const chk = Measure.check(flight);
      if (!chk.ok) { $('#merr').textContent = chk.msg; return; }
      const cap = fileFps / speed();
      const r = Measure.fromFlight(flight);
      const prevBest = best(type);
      const j = { id: uid(), date: Date.now(), flight, heightCm: r.heightM * 100, errCm: Measure.errorM(flight, cap) * 100, takeoffMs: r.takeoffMs, fps: Math.round(cap), type, counted: true, source: 'video' };
      S.jumps.push(j);
      const isPB = !prevBest || j.heightCm > prevBest.heightCm;
      const newMs = checkMilestones(j);
      save();
      go('result', { j, isPB, newMs });
    };
  }

  function checkMilestones(j) {
    const p = S.profile, touch = p.reachCm + j.heightCm, out = [];
    const ms = [
      ['net_w', 'Touched a women’s volleyball net height', NET_W_CM],
      ['net_m', 'Touched a men’s volleyball net height', NET_M_CM],
      ['rim', 'Touched the rim', RIM_CM],
      ['dunk', 'Dunk height (a hand over the rim)', RIM_CM + 15],
    ];
    const relevant = ms.filter(([id]) => (p.sport === 'volleyball' ? true : !id.startsWith('net')));
    for (const [id, label, h] of relevant) if (touch >= h && !S.milestones.includes(id)) { S.milestones.push(id); out.push(label); }
    const gk = j.type === 'runup' ? 'goal_runup' : 'goal';
    if (j.heightCm >= goalFor(j.type) && !S.milestones.includes(gk)) { S.milestones.push(gk); out.push(`${typeName(j.type)} goal reached`); }
    return out;
  }

  // ---------- result ----------
  SCREENS.result = ({ j, isPB, newMs = [], recording }) => {
    if (!j) return go('home');
    app.innerHTML = `
      <h1>${isPB ? 'New personal best' : 'Jump measured'}</h1>
      <div class="card">
        <div class="muted small">${typeName(j.type)} vertical</div>
        <div class="big land"><span id="count">${len(j.heightCm)}</span><small>${unit()}</small></div>
        <div class="xs muted" style="margin-top:6px">± ${len(j.errCm, 1)} ${unit()} from frame timing at ${j.fps} fps</div>
        <div class="grid3" style="margin-top:16px">
          <div class="stat"><b>${j.flight.toFixed(3)}</b><span>hang time (s)</span></div>
          <div class="stat"><b>${j.takeoffMs.toFixed(2)}</b><span>takeoff (m/s)</span></div>
          <div class="stat"><b>${j.fps}</b><span>fps</span></div>
        </div>
      </div>
      ${j.frames ? phaseStrip(j) : ''}
      ${newMs.map((m) => `<div class="card notice">${I('trophy')}<span><b>Milestone</b> · ${esc(m)}</span></div>`).join('')}
      ${touchCard(j)}
      <div class="grid2"><button class="btn" id="share">${I('share')}Share card</button><button class="btn" id="again">Measure another</button></div>
      ${recording ? '<button class="btn block" id="review" style="margin-top:12px">Review frame by frame</button>' : ''}
      <button class="btn block" id="drop" style="margin-top:12px">Don't count this jump</button>
      <button class="btn primary block" id="home" style="margin-top:12px">Done</button>
      <p class="xs muted" style="margin-top:12px">Flight-time estimate. Landing with bent knees or tucked legs adds air time and inflates the number — land tall for honest results.</p>`;
    countUp($('#count'), j.heightCm);
    if (isPB) navigator.vibrate?.([12, 60, 12]);
    $('#share').onclick = () => shareCard(j);
    $('#again').onclick = () => go(j.source === 'live' ? 'live' : 'measure');
    if ($('#review')) $('#review').onclick = () => { S.jumps = S.jumps.filter((y) => y.id !== j.id); save(); go('measure', { review: URL.createObjectURL(recording) }); };
    $('#home').onclick = () => go('home');
    $('#drop').onclick = () => { const x = S.jumps.find((y) => y.id === j.id); if (x) x.counted = false; save(); toast('Left out of your stats'); go('home'); };
  };

  function phaseStrip(j) {
    const ph = j.phases || {}, tm = ph.times || {};
    const rel = (k) => (tm[k] != null && tm.takeoff != null ? `${(tm[k] - tm.takeoff >= 0 ? '+' : '')}${(tm[k] - tm.takeoff).toFixed(2)} s` : '');
    const cells = [
      ['load', 'Load', ph.loadDepthCm != null ? `${len(ph.loadDepthCm, 0)} ${unit()} dip` : '', rel('load')],
      ['takeoff', 'Takeoff', `${j.takeoffMs.toFixed(2)} m/s`, '0.00 s'],
      ['peak', 'Peak', `${len(j.heightCm)} ${unit()}`, rel('peak')],
      ['landing', 'Landing', `${j.flight.toFixed(2)} s air`, rel('landing')],
    ];
    return `<div class="card"><h3>Your jump, phase by phase</h3>
      <div class="phases">${cells.map(([k, label, val, when]) => `<figure>
        <img src="${j.frames[k]}" alt="${label} frame">
        <figcaption><b>${label}</b><span>${val}</span><span class="xs muted num">${when}</span></figcaption></figure>`).join('')}</div>
      ${ph.loadToTakeoff != null ? `<p class="small muted" style="margin:12px 0 0">Load to takeoff in <b style="color:var(--text)">${ph.loadToTakeoff.toFixed(2)} s</b>. A quicker, deeper-enough dip usually means more pop.</p>` : ''}
    </div>`;
  }

  // The one authored moment: the result number counts up as it lands.
  function countUp(el, cm) {
    if (!el || reducedMotion()) return;
    const target = fromCm(cm), t0 = performance.now(), dur = 900;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(2, -10 * p);
      el.textContent = (target * (p >= 1 ? 1 : e)).toFixed(1);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  async function shareCard(j) {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    const x = c.getContext('2d');
    x.fillStyle = '#0e1116'; x.fillRect(0, 0, 1080, 1350);
    x.fillStyle = '#c8f04a'; x.beginPath(); x.arc(980, 120, 340, 0, Math.PI * 2); x.globalAlpha = 0.12; x.fill(); x.globalAlpha = 1;
    x.fillStyle = '#9aa3b2'; x.font = '600 44px system-ui, sans-serif'; x.fillText('MY VERTICAL', 90, 260);
    x.fillStyle = '#f1f3f6'; x.font = '800 300px system-ui, sans-serif'; const n = len(j.heightCm); x.fillText(n, 80, 560);
    const w = x.measureText(n).width; x.fillStyle = '#c8f04a'; x.font = '700 90px system-ui, sans-serif'; x.fillText(unit(), 100 + w, 560);
    const stats = [['HANG TIME', j.flight.toFixed(2) + ' s'], ['TAKEOFF', j.takeoffMs.toFixed(1) + ' m/s'], ['TOUCH', imperial() ? ftin(S.profile.reachCm + j.heightCm) : Math.round(S.profile.reachCm + j.heightCm) + ' cm']];
    stats.forEach(([k, val], i) => { const y = 760 + i * 150; x.fillStyle = '#9aa3b2'; x.font = '600 36px system-ui'; x.fillText(k, 90, y); x.fillStyle = '#f1f3f6'; x.font = '700 72px system-ui'; x.fillText(val, 90, y + 78); });
    x.fillStyle = '#c8f04a'; x.font = '800 48px system-ui'; x.fillText('Leapline', 90, 1270);
    x.fillStyle = '#9aa3b2'; x.font = '500 32px system-ui'; x.fillText(fmtDate(j.date) + ' · ' + typeName(j.type).toLowerCase(), 330, 1268);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const file = new File([blob], 'leapline-vertical.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'My vertical' }); } catch { /* cancelled */ }
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
  }

  // ---------- train ----------
  SCREENS.train = () => {
    const p = S.profile, wk = weekNo(), phase = Plan.phaseForWeek(wk, p.weeks);
    const keys = Plan.sessionKeysFor(p.days), done = sessionsThisWeek().length;
    const nextKey = keys[done % keys.length];
    const ci = { legs: 'ok', minutes: 60, place: p.place, gameSoon: false };
    const render = () => {
      const sess = Plan.buildSession(phase, nextKey, wk, p.weeks, ci);
      app.innerHTML = `
        <h1>Train</h1>
        <p class="muted">Week ${wk} of ${p.weeks} · <b class="accent">${esc(phase.name)}</b> phase${Plan.isDeload(wk, p.weeks) ? ' · light week' : ''}</p>
        <p class="small muted">${esc(phase.blurb)}</p>
        <div class="card">
          <h3>Before you start</h3>
          <label>Legs feel</label><div class="row wrap" data-k="legs">${chips([['fresh', 'Fresh'], ['ok', 'Normal'], ['sore', 'Sore'], ['pain', 'Pain']], ci.legs)}</div>
          <label>Time you have</label><div class="row wrap" data-k="minutes">${chips([[20, '20 min'], [40, '40 min'], [60, '60+ min']], ci.minutes)}</div>
          <label>Where</label><div class="row wrap" data-k="place">${chips([['gym', 'Gym'], ['home', 'Home']], ci.place)}</div>
          <label>Game or competition in the next 2 days?</label><div class="row wrap" data-k="gameSoon">${chips([['no', 'No'], ['yes', 'Yes']], ci.gameSoon ? 'yes' : 'no')}</div>
        </div>
        ${ci.legs === 'pain' ? `<div class="card notice warn">${I('alert')}<div class="grow"><b>Skip today.</b><p class="small muted" style="margin:6px 0 0">Pain is different from soreness. The plan stays where it is — nothing is lost. If it keeps hurting, see a physio or doctor before jumping again.</p><button class="btn block" id="logpain" style="margin-top:12px">Log it and rest</button></div></div>`
        : `<div class="card">
          <div class="row between"><h3>Session ${nextKey}: ${esc(sess.title)}</h3><span class="pill">~${sess.minutes} min</span></div>
          ${sess.notes.map((n) => `<p class="xs accent" style="margin:6px 0 0">${esc(n)}</p>`).join('')}
          <div style="margin-top:8px">${sess.list.map((e, i) => `<div class="ex"><div class="n">${i + 1}</div><div class="grow"><b>${esc(e.name)}</b><div class="small muted">${e.sets} × ${esc(e.reps)} · rest ${e.rest}s</div></div></div>`).join('')}</div>
          <button class="btn primary block" id="go" style="margin-top:12px">Start session</button>
        </div>`}
        <h2>This phase</h2>
        <div class="card small">${keys.map((k, i) => `<div class="row between" style="padding:6px 0"><span>${k}: ${esc(phase.sessions[k].title)}</span><span class="${i < done ? 'success-t' : 'muted'}">${i < done ? 'Done' : i === done ? 'Next' : ''}</span></div>`).join('')}</div>`;
      app.querySelectorAll('[data-k]').forEach((g) => g.addEventListener('click', (e) => {
        const b = e.target.closest('.chip'); if (!b) return;
        const k = g.dataset.k, val = b.dataset.v;
        ci[k] = k === 'minutes' ? +val : k === 'gameSoon' ? val === 'yes' : val;
        render();
      }));
      if ($('#go')) $('#go').onclick = () => go('workout', { sess, ci: { ...ci }, week: wk });
      if ($('#logpain')) $('#logpain').onclick = () => { S.pain.push({ date: Date.now() }); save(); toast('Logged. Rest up.'); go('home'); };
    };
    render();
  };

  SCREENS.workout = ({ sess, ci, week }) => {
    if (!sess) return go('train');
    const done = sess.list.map(() => 0);
    let idx = -1; // -1 = warm-up
    let timer = null, restEnd = 0;
    const started = Date.now();
    const stopTimer = () => { clearInterval(timer); timer = null; };
    let wakeLock = null;
    navigator.wakeLock?.request('screen').then((w) => (wakeLock = w)).catch(() => {});
    cleanup = () => { stopTimer(); wakeLock?.release?.(); };

    function beep() {
      try { const a = new (window.AudioContext || window.webkitAudioContext)(); const o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(); o.stop(a.currentTime + 0.18); } catch { /* ignore */ }
      navigator.vibrate?.(200);
    }
    function render() {
      const total = sess.list.reduce((s, e) => s + e.sets, 0), have = done.reduce((s, n) => s + n, 0);
      const head = `<div class="row between"><button class="btn sm" id="quit">${I('x')}End</button><span class="small muted">${have}/${total} sets</span></div>
        <div class="bar" style="margin:12px 0"><i style="width:${(have / total) * 100}%"></i></div>`;
      if (idx === -1) {
        app.innerHTML = `${head}<h1>Warm-up</h1><p class="muted">About 8 minutes. Don't skip it — cold jumping is how ankles get rolled.</p>
          <div class="card"><ol style="margin:0;padding-left:20px">${Plan.WARMUP.map((w) => `<li style="padding:4px 0">${esc(w)}</li>`).join('')}</ol></div>
          <button class="btn primary block" id="next">Warm-up done</button>`;
        $('#next').onclick = () => { idx = 0; render(); };
      } else if (idx >= sess.list.length) {
        const mins = Math.round((Date.now() - started) / 60000);
        app.innerHTML = `<h1>Session done</h1><div class="card"><div class="grid2"><div class="stat"><b>${have}</b><span>sets</span></div><div class="stat"><b>${mins}</b><span>minutes</span></div></div></div>
          <p class="muted small">Recovery matters as much as the session: sleep, food and a rest day before the next hard one.</p>
          <button class="btn primary block" id="fin">Save</button>`;
        $('#fin').onclick = () => { S.sessions.push({ id: uid(), date: Date.now(), week, key: sess.key, sets: have, minutes: mins, checkin: ci }); save(); toast('Session saved'); go('home'); };
      } else {
        const e = sess.list[idx], resting = timer != null;
        app.innerHTML = `${head}
          <div class="small muted">Exercise ${idx + 1} of ${sess.list.length}</div>
          <h1>${esc(e.name)}</h1>
          <p class="muted">${e.sets} × ${esc(e.reps)}</p>
          <div class="card small">${esc(e.cue)}</div>
          ${resting ? `<div class="card"><div class="small muted" style="text-align:center">Rest</div><div class="timer" id="clock">0:00</div><div class="row"><button class="btn grow" id="add">+15 s</button><button class="btn primary grow" id="skip">Skip rest</button></div></div>` : ''}
          <div class="small muted" style="margin-top:8px">Tap a set when you finish it</div>
          <div class="sets">${Array.from({ length: e.sets }, (_, i) => `<button class="set ${i < done[idx] ? 'done' : ''}" data-i="${i}" aria-label="Set ${i + 1}${i < done[idx] ? ' done' : ''}">${i < done[idx] ? I('check', 'lg') : i + 1}</button>`).join('')}</div>
          <div class="row" style="margin-top:24px"><button class="btn" id="prev" ${idx === 0 ? 'disabled' : ''}>${I('chevL')}Prev</button><button class="btn ${done[idx] >= e.sets ? 'primary' : ''} grow" id="nextEx">${idx === sess.list.length - 1 ? 'Finish' : `Next exercise${I('chevR')}`}</button></div>`;
        app.querySelectorAll('.set').forEach((b) => (b.onclick = () => {
          const i = +b.dataset.i;
          if (i < done[idx]) { done[idx] = i; stopTimer(); return render(); }
          done[idx] = i + 1;
          navigator.vibrate?.(10);
          stopTimer();
          if (done[idx] < e.sets || idx < sess.list.length - 1) startRest(e.rest);
          render();
        }));
        if (resting) {
          $('#add').onclick = () => { restEnd += 15000; tick(); };
          $('#skip').onclick = () => { stopTimer(); render(); };
          tick();
        }
        $('#prev').onclick = () => { stopTimer(); idx--; render(); };
        $('#nextEx').onclick = () => { stopTimer(); idx++; render(); };
      }
      const q = $('#quit');
      if (q) q.onclick = () => { if (confirm('End this session? Sets so far will be saved.')) { if (have) S.sessions.push({ id: uid(), date: Date.now(), week, key: sess.key, sets: have, partial: true, checkin: ci }); save(); go('home'); } };
    }
    function startRest(sec) { restEnd = Date.now() + sec * 1000; timer = setInterval(tick, 250); }
    function tick() {
      const left = Math.max(0, Math.ceil((restEnd - Date.now()) / 1000));
      const c = $('#clock'); if (c) c.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      if (left <= 0 && timer) { stopTimer(); beep(); render(); }
    }
    render();
  };

  // ---------- progress ----------
  SCREENS.progress = () => {
    const p = S.profile, t = curType(), goal = goalFor(t);
    const js = S.jumps.filter((j) => (j.type || 'standing') === t).sort((a, b) => b.date - a.date);
    const weekly = new Map();
    counted(t).forEach((j) => { const w = +startOfWeek(j.date); weekly.set(w, Math.max(weekly.get(w) || 0, j.heightCm)); });
    const pts = [...weekly.entries()].sort((a, b) => a[0] - b[0]);
    const b = best(t);
    let eta = '';
    if (pts.length >= 3 && b && b.heightCm < goal) {
      const xs = pts.map(([w]) => (w - pts[0][0]) / (7 * dayMs)), ys = pts.map(([, h]) => h);
      const mx = xs.reduce((a, c) => a + c) / xs.length, my = ys.reduce((a, c) => a + c) / ys.length;
      const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
      if (slope > 0.05) {
        const weeksTo = (goal - (my + slope * (xs[xs.length - 1] - mx))) / slope;
        eta = `At your current rate (+${len(slope, 2)} ${unit()}/week) you'd hit your goal around <b>${fmtDate(Date.now() + weeksTo * 7 * dayMs)}</b>.`;
      } else eta = 'Your weekly best is flat right now. That’s normal in heavy phases — power usually shows up after.';
    } else if (pts.length < 3) eta = 'Measure at least once a week for 3 weeks to see a projection.';
    const lastWeek = pts.length >= 2 ? pts[pts.length - 1][1] - pts[pts.length - 2][1] : null;
    app.innerHTML = `
      <h1>Progress</h1>
      ${seg('ptype', t)}
      <div class="grid3">
        <div class="stat"><b>${b ? len(b.heightCm) : '—'}</b><span>best (${unit()})</span></div>
        <div class="stat"><b>${lastWeek == null ? '—' : (lastWeek >= 0 ? '+' : '') + len(lastWeek)}</b><span>vs last week</span></div>
        <div class="stat"><b>${S.sessions.length}</b><span>sessions</span></div>
      </div>
      <div class="card">${pts.length ? chart(pts, goal) : '<p class="muted small" style="margin:0">Your weekly best shows up here after your first measured jump.</p>'}
        ${eta ? `<p class="small muted" style="margin:12px 0 0">${eta}</p>` : ''}</div>
      <h2>All jumps</h2>
      <div class="card">${js.length ? `<ul class="list">${js.map((j) => `<li>
          <div class="grow"><b class="${j.counted === false ? 'muted' : ''}">${len(j.heightCm)} ${unit()}</b> ${b && j.id === b.id ? '<span class="pill accent">PB</span>' : ''}
          <div class="xs muted">${fmtDate(j.date)} · ${j.source === 'self-reported' ? 'self-reported' : `${j.source === 'live' ? 'live' : 'video'} · ${j.flight.toFixed(3)} s · ${j.fps} fps`}</div></div>
          <button class="btn sm" data-tog="${j.id}">${j.counted === false ? 'Count' : 'Exclude'}</button>
          <button class="btn sm danger" data-del="${j.id}" aria-label="Delete jump">${I('trash')}</button></li>`).join('')}</ul>` : `<p class="muted small" style="margin:0">No ${typeName(t).toLowerCase()} jumps yet.</p>`}</div>`;
    bindSeg('ptype', () => go('progress'));
    app.querySelectorAll('[data-tog]').forEach((x) => (x.onclick = () => { const j = S.jumps.find((y) => y.id === x.dataset.tog); j.counted = j.counted === false; save(); go('progress'); }));
    app.querySelectorAll('[data-del]').forEach((x) => (x.onclick = () => { if (confirm('Delete this jump?')) { S.jumps = S.jumps.filter((y) => y.id !== x.dataset.del); save(); go('progress'); } }));
  };

  function chart(pts, goal) {
    const W = 320, H = 180, P = { l: 34, r: 10, t: 12, b: 24 };
    const vals = pts.map((p) => fromCm(p[1])), g = fromCm(goal);
    const lo = Math.floor(Math.min(...vals, g) * 0.9), hi = Math.ceil(Math.max(...vals, g) * 1.05);
    const x = (i) => P.l + (pts.length === 1 ? (W - P.l - P.r) / 2 : (i / (pts.length - 1)) * (W - P.l - P.r));
    const y = (v) => P.t + (1 - (v - lo) / (hi - lo || 1)) * (H - P.t - P.b);
    const ticks = [lo, (lo + hi) / 2, hi];
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly best vertical with goal line">
      ${ticks.map((t) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" stroke="#262c36"/><text x="${P.l - 6}" y="${y(t) + 4}" text-anchor="end" font-size="10" fill="#9aa3b2">${Math.round(t)}</text>`).join('')}
      <line x1="${P.l}" x2="${W - P.r}" y1="${y(g)}" y2="${y(g)}" stroke="#c8f04a" stroke-dasharray="4 4"/>
      <text x="${W - P.r}" y="${y(g) - 4}" text-anchor="end" font-size="10" fill="#c8f04a">goal ${g.toFixed(0)}</text>
      <polyline fill="none" stroke="#f1f3f6" stroke-width="2" stroke-linejoin="round" points="${vals.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>
      ${vals.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="#f1f3f6"><title>${fmtDate(pts[i][0])}: ${v.toFixed(1)} ${unit()}</title></circle>`).join('')}
      ${pts.length > 1 ? `<text x="${x(0)}" y="${H - 6}" font-size="10" fill="#9aa3b2">${fmtDate(pts[0][0])}</text><text x="${x(pts.length - 1)}" y="${H - 6}" font-size="10" text-anchor="end" fill="#9aa3b2">${fmtDate(pts[pts.length - 1][0])}</text>` : ''}
    </svg>`;
  }

  // ---------- settings ----------
  SCREENS.settings = () => {
    const p = S.profile;
    app.innerHTML = `
      <h1>Settings</h1>
      <div class="group-label">Measurements</div>
      <div class="card" style="margin-top:8px">
        <label style="margin-top:0">Units</label><div class="row wrap" id="units">${chips([['in', 'Inches'], ['cm', 'Centimetres']], p.units)}</div>
        <label for="reach">Standing reach (${unit()})</label><input id="reach" type="number" inputmode="decimal" value="${fromCm(p.reachCm).toFixed(1)}">
        <label for="goal">Standing goal (${unit()})</label><input id="goal" type="number" inputmode="decimal" value="${fromCm(p.goalCm).toFixed(1)}">
        <label for="goalA">Approach goal (${unit()})</label><input id="goalA" type="number" inputmode="decimal" value="${fromCm(goalFor('runup')).toFixed(1)}">
        <button class="btn primary block" id="saveP" style="margin-top:16px">Save changes</button>
      </div>
      <div class="group-label">Plan</div>
      <div class="group">
        <button class="group-row" id="redo">${I('user')}<span class="grow">Redo setup</span>${I('chevR', 'chev')}</button>
        <button class="group-row" id="restart">${I('refresh')}<span class="grow">Restart plan from week 1</span>${I('chevR', 'chev')}</button>
      </div>
      <div class="group-label">Your data</div>
      <div class="group">
        <button class="group-row" id="exp">${I('download')}<span class="grow">Export backup</span>${I('chevR', 'chev')}</button>
        <label class="group-row" for="imp">${I('upload')}<span class="grow">Import backup</span>${I('chevR', 'chev')}</label>
        <button class="group-row danger" id="wipe">${I('trash')}<span class="grow">Delete all data</span></button>
      </div>
      <input id="imp" type="file" accept="application/json,.json" class="hidden">
      <p class="group-note">Everything lives on this device only. Videos are never stored or uploaded. Export a backup to move phones.</p>
      <div class="group-label">Install on iPhone</div>
      <div class="card small muted" style="margin-top:8px">Open this page in Safari, tap Share, then <b style="color:var(--text)">Add to Home Screen</b>. It then works offline like a normal app.</div>
      <p class="xs muted">Leapline is free. Height is estimated from time in the air (h = g·t²/8); treat it as an estimate, not a certified test. Not medical advice.</p>`;
    $('#units').onclick = (e) => { const b = e.target.closest('.chip'); if (!b) return; p.units = b.dataset.v; save(); go('settings'); };
    $('#saveP').onclick = () => {
      const r = parseFloat($('#reach').value), g = parseFloat($('#goal').value);
      const ga = parseFloat($('#goalA').value);
      if (r > 0) p.reachCm = toCm(r); if (g > 0) p.goalCm = toCm(g); if (ga > 0) p.goalApproachCm = toCm(ga);
      save(); toast('Saved');
    };
    $('#redo').onclick = () => go('onboard');
    $('#exp').onclick = () => {
      const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `leapline-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    $('#imp').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (!d || typeof d !== 'object' || !Array.isArray(d.jumps) || !d.profile) throw new Error('bad');
        if (!confirm('Replace everything on this device with the backup?')) return;
        S = Object.assign(blank(), d); save(); toast('Backup restored'); go('home');
      } catch { toast('That file is not a Leapline backup'); }
    };
    $('#restart').onclick = () => { if (confirm('Start the plan again from week 1? Jumps and history are kept.')) { p.start = Date.now(); save(); go('home'); } };
    $('#wipe').onclick = () => { if (confirm('Delete every jump, session and setting? This cannot be undone.')) { localStorage.removeItem(KEY); S = blank(); go('welcome'); } };
  };

  // ---------- boot ----------
  go(S.profile ? 'home' : 'welcome');
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
