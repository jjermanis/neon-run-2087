/*
 * neon-sfx.js
 * Sound effects for Neon Run 2087 (Web Audio, no audio files).
 *
 * Usage:
 *   <script src="neon-sfx.js"></script>
 *   NeonSfx.unlock();               // once, from a key or click handler
 *   NeonSfx.pass(pan, rel);         // overtaking whoosh (see below)
 *   NeonSfx.crash(power);           // crash; power 0 to 1 is how hard the hit was (closing speed / top speed)
 *   NeonSfx.engine(level);          // engine sound; call every frame with speed / top speed, or -1 to turn it off
 *   NeonSfx.rumble(level);          // off-road gravel; call every frame with speed / top speed, or -1 to turn it off
 *   NeonSfx.ping(count);            // a soft car-style chime, played count times (1 or 2)
 *   NeonSfx.setVolume(0.7);         // 0 to 1 (default 0.7); 0 mutes
 *
 * pass(pan, rel):
 *   pan  -1 (car on the left) to 1 (car on the right)
 *   rel  how fast you passed it, 0 (barely) to 1 (very fast)
 */
(function () {
  'use strict';

  var ctx = null, master = null, crashMaster = null, noiseBuf = null, volume = 0.7;

  function ensureAudio() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = volume;
    var comp = ctx.createDynamicsCompressor();
    master.connect(comp);
    comp.connect(ctx.destination);

    // The crash has its own, gentler path, so a hard hit stays much louder than a soft one
    crashMaster = ctx.createGain();
    crashMaster.gain.value = volume;
    var crashComp = ctx.createDynamicsCompressor();
    crashComp.threshold.value = -10;
    crashComp.knee.value = 10;
    crashComp.ratio.value = 4;
    crashComp.attack.value = 0.003;
    crashComp.release.value = 0.25;
    crashMaster.connect(crashComp);
    crashComp.connect(ctx.destination);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  // Overtaking whoosh: noise swept downward plus a falling tone, like a car passing by.
  function pass(pan, rel) {
    if (!ctx || ctx.state !== 'running') return;          // not unlocked yet: stay silent
    pan = Math.max(-1, Math.min(1, pan || 0));
    rel = Math.max(0, Math.min(1, rel || 0));
    var t = ctx.currentTime;
    var dur = 0.6 - 0.3 * rel;                             // faster pass = shorter whoosh
    var amp = (0.25 + 0.75 * rel) * (1 - 0.5 * Math.abs(pan)) * 1.5;   // faster and closer = louder

    var out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(amp, t + 0.03);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var p = ctx.createStereoPanner();
    p.pan.value = pan;
    out.connect(p);
    p.connect(master);

    var src = ctx.createBufferSource();                    // the "air" part
    src.buffer = noiseBuf;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(1100, t);
    bp.frequency.exponentialRampToValueAtTime(225, t + dur);
    src.connect(bp);
    bp.connect(out);
    src.start(t, Math.random() * 1.5, dur + 0.05);

    var o = ctx.createOscillator(), og = ctx.createGain(); // the falling "engine" tone
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(95, t + dur);
    og.gain.value = 0.4;
    o.connect(og);
    og.connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // Crash: a heavy thump, a crunching noise burst, and a falling tone. About 1.4 seconds.
  function crash(power) {
    if (!ctx || ctx.state !== 'running') return;          // not unlocked yet: stay silent
    power = Math.max(0, Math.min(1, power == null ? 1 : power));
    var t = ctx.currentTime;
    var out = ctx.createGain();
    out.gain.value = 0.25 + 0.45 * power;                  // a harder hit is louder (0.25 for a nudge, 0.7 for a full-speed hit)
    out.connect(crashMaster);

    var o = ctx.createOscillator(), og = ctx.createGain(); // 1. thump: sine falling from 150 Hz to 35 Hz
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(35, t + 0.35);
    og.gain.setValueAtTime(0.8, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(og);
    og.connect(out);
    o.start(t);
    o.stop(t + 0.55);

    var src = ctx.createBufferSource();                    // 2. crunch: noise through a closing low-pass
    src.buffer = noiseBuf;
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1;
    lp.frequency.setValueAtTime(3000, t);
    lp.frequency.exponentialRampToValueAtTime(250, t + 1.3);
    var ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.7, t + 0.01);
    for (var i = 1; i <= 8; i++) ng.gain.setValueAtTime(0.35 + Math.random() * 0.35, t + i * 0.045);  // ragged start
    ng.gain.setValueAtTime(0.55, t + 0.4);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(out);
    src.start(t, Math.random() * 0.5, 1.45);

    var s = ctx.createOscillator(), sg = ctx.createGain();  // 3. falling tone: sawtooth from 320 Hz to 50 Hz
    s.type = 'sawtooth';
    s.frequency.setValueAtTime(320, t);
    s.frequency.exponentialRampToValueAtTime(50, t + 0.9);
    sg.gain.setValueAtTime(0.0001, t);
    sg.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    s.connect(sg);
    sg.connect(out);
    s.start(t);
    s.stop(t + 0.95);
  }

  // Engine: a smooth electric whine. Pitch, brightness and volume all rise with speed. No gear steps.
  var eng = null;

  function makeEngine() {
    var e = {};
    e.o1 = ctx.createOscillator();                          // body of the sound
    e.o1.type = 'triangle';
    e.o2 = ctx.createOscillator();                          // buzz, an octave up
    e.o2.type = 'sawtooth';
    var g2 = ctx.createGain();
    g2.gain.value = 0.35;
    e.lp = ctx.createBiquadFilter();
    e.lp.type = 'lowpass';
    e.lp.Q.value = 1;
    e.gain = ctx.createGain();
    e.gain.gain.value = 0.0001;
    e.o1.connect(e.lp);
    e.o2.connect(g2);
    g2.connect(e.lp);
    e.lp.connect(e.gain);
    e.gain.connect(crashMaster);                            // the gentler path, so volume changes are not flattened
    e.o1.start();
    e.o2.start();
    return e;
  }

  // level: speed / top speed, 0 to 1. Pass a negative number (or nothing) to switch the engine off.
  function engine(level) {
    if (!ctx || ctx.state !== 'running') return;
    var t = ctx.currentTime;
    if (level == null || level < 0) {
      if (eng) {
        var dead = eng;
        eng = null;
        dead.gain.gain.setTargetAtTime(0.0001, t, 0.15);
        setTimeout(function () { dead.o1.stop(); dead.o2.stop(); dead.gain.disconnect(); }, 800);
      }
      return;
    }
    level = Math.min(1, level);
    if (!eng) eng = makeEngine();
    var f = 50 * Math.pow(3, level);                        // 60 Hz idle up to 360 Hz at top speed
    eng.o1.frequency.setTargetAtTime(f, t, 0.08);
    eng.o2.frequency.setTargetAtTime(f * 2.01, t, 0.08);    // slightly off an octave, for a little beating
    eng.lp.frequency.setTargetAtTime(400 + 2000 * level, t, 0.08);
    eng.gain.gain.setTargetAtTime(0.05 + 0.03 * level, t, 0.08);
  }

  // Off-road rumble: gravel. A deep rumble plus a crackle that flutters randomly. Louder with speed.
  var rum = null;

  function makeRumble() {
    var r = {};
    r.src = ctx.createBufferSource();                      // a looping loop of noise
    r.src.buffer = noiseBuf;
    r.src.loop = true;
    r.low = ctx.createBiquadFilter();                      // deep rumble
    r.low.type = 'lowpass';
    r.low.frequency.value = 200;
    var lowGain = ctx.createGain();
    lowGain.gain.value = 1.2;
    r.hi = ctx.createBiquadFilter();                       // gravel crackle
    r.hi.type = 'bandpass';
    r.hi.Q.value = 0.8;
    r.crunch = ctx.createGain();                           // flutters randomly, which makes it crunchy
    r.gain = ctx.createGain();
    r.gain.gain.value = 0.0001;
    r.src.connect(r.low);
    r.low.connect(lowGain);
    lowGain.connect(r.gain);
    r.src.connect(r.hi);
    r.hi.connect(r.crunch);
    r.crunch.connect(r.gain);
    r.gain.connect(crashMaster);                           // the gentler path, so volume changes are not flattened
    r.src.start(0, Math.random() * 1.5);
    return r;
  }

  // level: speed / top speed, 0 to 1. Pass a negative number (or nothing) to switch the rumble off.
  function rumble(level) {
    if (!ctx || ctx.state !== 'running') return;
    var t = ctx.currentTime;
    if (level == null || level < 0) {
      if (rum) {
        var dead = rum;
        rum = null;
        dead.gain.gain.setTargetAtTime(0.0001, t, 0.08);
        setTimeout(function () { dead.src.stop(); dead.gain.disconnect(); }, 500);
      }
      return;
    }
    level = Math.min(1, level);
    if (!rum) rum = makeRumble();
    rum.hi.frequency.setTargetAtTime(700 + 1200 * level, t, 0.1);          // crackle gets brighter with speed
    rum.crunch.gain.setTargetAtTime(0.2 + 1.3 * Math.random(), t, 0.02);   // random flutter: the gravel
    rum.gain.gain.setTargetAtTime(0.05 + 0.3 * level, t, 0.1);             // louder with speed
  }

  // Ping: a soft, glass-like chime, like a modern car's alert. ping(2) plays it twice.
  function chime(t) {
    // [multiple of the base pitch, loudness, fade-out time in seconds]
    [[1, 0.30, 0.55], [2, 0.08, 0.25], [3, 0.03, 0.15]].forEach(function (p) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = 880 * p[0];
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(p[1], t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + p[2]);
      o.connect(g);
      g.connect(crashMaster);
      o.start(t);
      o.stop(t + p[2] + 0.05);
    });
  }

  function ping(count) {
    if (!ctx || ctx.state !== 'running') return;          // not unlocked yet: stay silent
    var t = ctx.currentTime;
    for (var i = 0; i < (count || 1); i++) chime(t + i * 0.22);   // 0.22 s between pings
  }

  // Pause and resume: suspends all sound, so anything in progress continues where it left off.
  function pause() { if (ctx && ctx.state === 'running') ctx.suspend(); }
  function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }

  function unlock() { ensureAudio(); }

  function setVolume(v) {
    volume = Math.min(1, Math.max(0, Number(v) || 0));
    if (master) { master.gain.value = volume; crashMaster.gain.value = volume; }
  }

  window.NeonSfx = { 
    unlock: unlock, 
    pass: pass, 
    crash: crash, 
    engine: engine, 
    rumble: rumble, 
    ping: ping, 
    pause: pause, 
    resume: resume, 
    setVolume: setVolume };
})();
