// Training plan: exercise library, phases, session templates, check-in adaptation.
// All exercise names and cues written for Leapline.
(function (global) {
  'use strict';

  // kind: strength | plyo | landing | accessory ; home: id of bodyweight swap (or same)
  const EX = {
    snapdown:   { name: 'Snap-down to stick', kind: 'landing', cue: 'Arms up tall, then whip down into a quiet athletic landing. Freeze for 2 s.' },
    drop_land:  { name: 'Box drop & stick', kind: 'landing', cue: 'Step off a knee-high box, land soft on both feet, hold 2 s. Knees track over toes.' },
    pogo:       { name: 'Ankle pogo bounces', kind: 'plyo', cue: 'Stiff ankles, quick ground contacts, minimal knee bend. Count contacts.' },
    squat_jump: { name: 'Pause squat jump', kind: 'plyo', cue: 'Sit to half-squat, pause 2 s, explode straight up. Reset each rep.' },
    cmj:        { name: 'Countermovement jump (max)', kind: 'plyo', cue: 'Full arm swing, dip fast, jump as high as you can. Full rest between reps.' },
    box_jump:   { name: 'Box jump', kind: 'plyo', cue: 'Jump onto a box you land on in the same squat depth you took off from. Step down.' },
    broad:      { name: 'Broad jump & stick', kind: 'plyo', cue: 'Jump forward as far as you can and stick the landing.' },
    tuck:       { name: 'Tuck jump', kind: 'plyo', cue: 'Drive knees to chest, land soft and reset.' },
    depth:      { name: 'Depth jump', kind: 'plyo', cue: 'Step off a 30–45 cm box, touch the ground and rebound up as fast as possible.' },
    approach:   { name: 'Approach jump', kind: 'plyo', cue: '2–4 step run-up, big penultimate step, jump for max height. Full rest.' },
    sl_hop:     { name: 'Single-leg bound', kind: 'plyo', cue: 'Hop forward on one leg, stick each landing for 1 s.' },
    mb_scoop:   { name: 'Med-ball scoop toss', kind: 'plyo', cue: 'Hinge, then throw the ball up and back over your head with your hips.', homeSwap: 'squat_jump' },
    back_squat: { name: 'Back squat', kind: 'strength', cue: 'Brace, sit between your heels, drive up. Stop 2 reps short of failure.', homeSwap: 'goblet' },
    trap_dl:    { name: 'Trap-bar deadlift', kind: 'strength', cue: 'Push the floor away, hips and shoulders rise together.', homeSwap: 'sl_rdl' },
    rdl:        { name: 'Romanian deadlift', kind: 'strength', cue: 'Soft knees, push hips back until hamstrings stretch, then stand tall.', homeSwap: 'sl_rdl' },
    split:      { name: 'Rear-foot elevated split squat', kind: 'strength', cue: 'Back foot on a bench, front shin stays fairly vertical. Hold dumbbells if you can.' },
    goblet:     { name: 'Goblet / backpack squat', kind: 'strength', cue: 'Hold a weight or loaded backpack at your chest. Slow down, fast up.' },
    sl_rdl:     { name: 'Single-leg RDL', kind: 'strength', cue: 'Reach back with the free leg, keep hips square, stand up by squeezing the glute.' },
    hip_thrust: { name: 'Hip thrust', kind: 'accessory', cue: 'Upper back on a bench, drive hips up, squeeze 1 s at the top.', homeSwap: 'sl_bridge' },
    sl_bridge:  { name: 'Single-leg glute bridge', kind: 'accessory', cue: 'One foot planted, drive hips up, pause at the top.' },
    calf:       { name: 'Single-leg calf raise', kind: 'accessory', cue: 'On a step, full stretch at the bottom, 1 s pause at the top.' },
    nordic:     { name: 'Nordic curl (assisted)', kind: 'accessory', cue: 'Anchor heels, lower your body as slowly as you can, push back up with hands.' },
    iso_wall:   { name: 'Wall sit', kind: 'accessory', cue: 'Thighs parallel, back on the wall. Breathe.' },
    plank:      { name: 'Side plank', kind: 'accessory', cue: 'Straight line from head to heels. Each side.' },
  };

  // [id, sets, reps (string), rest seconds]
  const PHASES = [
    {
      key: 'base', name: 'Foundation', blurb: 'Build strength and learn to land well. Jumps are low volume and crisp.',
      sessions: {
        A: { title: 'Lower strength + landings', list: [['snapdown',3,'5',45],['squat_jump',3,'4',60],['back_squat',4,'6',120],['rdl',3,'8',90],['calf',3,'12 each',45],['plank',2,'30 s each',30]] },
        B: { title: 'Single-leg + ankles', list: [['drop_land',3,'4',45],['pogo',3,'20',45],['split',3,'8 each',90],['hip_thrust',3,'10',75],['nordic',3,'4',90]] },
        C: { title: 'Jump skills', list: [['snapdown',2,'5',45],['broad',4,'3',75],['box_jump',4,'3',75],['goblet',3,'10',75],['iso_wall',3,'40 s',45]] },
      },
    },
    {
      key: 'power', name: 'Power', blurb: 'Heavier, faster lifts paired with real jumps. Quality over quantity.',
      sessions: {
        A: { title: 'Heavy + explosive', list: [['pogo',2,'20',45],['cmj',4,'3',90],['trap_dl',4,'4',150],['mb_scoop',3,'4',60],['split',3,'6 each',90],['calf',3,'10 each',45]] },
        B: { title: 'Plyo focus', list: [['snapdown',2,'4',45],['tuck',3,'5',60],['box_jump',4,'3',90],['sl_hop',3,'4 each',75],['rdl',3,'6',90],['nordic',3,'5',90]] },
        C: { title: 'Approach + strength', list: [['pogo',2,'15',45],['approach',5,'2',120],['back_squat',4,'4',150],['hip_thrust',3,'8',75],['plank',2,'40 s each',30]] },
      },
    },
    {
      key: 'peak', name: 'Elastic', blurb: 'Fast, reactive jumping. Lifting drops a little so legs stay fresh.',
      sessions: {
        A: { title: 'Reactive', list: [['pogo',3,'20',45],['depth',4,'4',120],['cmj',3,'3',90],['trap_dl',3,'3',150],['calf',2,'10 each',45]] },
        B: { title: 'Max jumps', list: [['snapdown',2,'4',45],['approach',6,'2',120],['sl_hop',3,'4 each',75],['split',2,'6 each',90],['nordic',2,'5',90]] },
        C: { title: 'Speed-strength', list: [['tuck',3,'5',60],['box_jump',3,'3',90],['mb_scoop',3,'4',60],['back_squat',3,'3',150],['plank',2,'30 s each',30]] },
      },
    },
  ];

  function phaseForWeek(week, totalWeeks) {
    const t = Math.max(1, totalWeeks);
    const third = t / 3;
    const idx = week <= Math.ceil(third) ? 0 : week <= Math.ceil(2 * third) ? 1 : 2;
    return { index: idx, ...PHASES[idx] };
  }

  // Every 4th week is a lighter week (fewer sets) to recover.
  function isDeload(week, totalWeeks) { return totalWeeks >= 6 && week % 4 === 0 && week !== totalWeeks; }

  function sessionKeysFor(daysPerWeek) {
    return ['A', 'B', 'C', 'A'].slice(0, Math.min(4, Math.max(2, daysPerWeek)));
  }

  /**
   * Build the concrete session for today.
   * checkin: { legs: 'fresh'|'ok'|'sore'|'pain', minutes: 20|40|60, place: 'gym'|'home', gameSoon: bool }
   */
  function buildSession(phase, key, week, totalWeeks, checkin) {
    const tpl = phase.sessions[key];
    const place = checkin.place || 'gym';
    const notes = [];
    let list = tpl.list.map(([id, sets, reps, rest]) => {
      let useId = id;
      if (place === 'home' && EX[id].homeSwap) useId = EX[id].homeSwap;
      return { id: useId, ...EX[useId], sets, reps, rest };
    });
    // de-dupe after swaps (e.g. two swaps landing on the same move)
    const seen = new Set();
    list = list.filter((e) => (seen.has(e.id) ? false : seen.add(e.id)));

    if (isDeload(week, totalWeeks)) {
      list.forEach((e) => (e.sets = Math.max(1, e.sets - 1)));
      notes.push('Light week: one set less on everything so you bounce back.');
    }
    if (checkin.gameSoon) {
      list = list.filter((e) => e.kind !== 'strength' && e.id !== 'depth' && e.id !== 'nordic');
      list.forEach((e) => (e.sets = Math.min(e.sets, 2)));
      notes.push('Game soon: primer only. Short, sharp jumps and no heavy lifting.');
    }
    if (checkin.legs === 'sore') {
      list = list.filter((e) => e.id !== 'depth' && e.id !== 'nordic');
      list.forEach((e) => (e.sets = Math.max(1, e.sets - 1)));
      notes.push('Sore legs: volume trimmed and the hardest landings removed.');
    }
    if (checkin.legs === 'fresh' && !checkin.gameSoon) {
      notes.push('Feeling fresh: push the jumps for max intent, but keep the same sets.');
    }
    const minutes = checkin.minutes || 60;
    const estimate = (l) => Math.round(l.reduce((s, e) => s + e.sets * (35 + e.rest), 0) / 60) + 8; // + warm-up
    // Fit the time: drop accessories, then trim sets (min 2), then drop from the end.
    while (estimate(list) > minutes + 5) {
      const i = list.map((e) => e.kind).lastIndexOf('accessory');
      if (i >= 0 && list.length > 2) { list.splice(i, 1); continue; }
      const big = list.reduce((bi, e, j) => (e.sets > 2 && (bi < 0 || e.sets > list[bi].sets) ? j : bi), -1);
      if (big >= 0) { list[big].sets--; continue; }
      if (list.length > 2) { list.pop(); continue; }
      break;
    }
    if (minutes < 60) notes.push(`Fitted to about ${minutes} minutes.`);
    return { key, title: tpl.title, phase: phase.name, list, notes, minutes: estimate(list) };
  }

  const WARMUP = [
    '2 min easy skipping or jogging',
    '10 leg swings each way, each leg',
    '10 bodyweight squats + 10 lunges',
    '2 × 20 m skips for height',
    '3 build-up jumps at 50 / 75 / 90 %',
  ];

  global.Plan = { EX, PHASES, phaseForWeek, isDeload, sessionKeysFor, buildSession, WARMUP };
})(window);
