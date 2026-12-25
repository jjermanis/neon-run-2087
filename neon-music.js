/*
 * neon-music.js
 * Calm, looping synthesized music for Neon Run 2087 (Web Audio, no audio files).
 *
 * Usage:
 *   <script src="neon-music.js"></script>
 *   NeonMusic.unlock();                        // call once from a key or click handler, as early as allowed
 *   NeonMusic.start('complete');               // play a named version from bar 1, loops until stopped
 *   NeonMusic.stop();                          // fade out and stop
 *   NeonMusic.setVolume(0.6);                  // 0 to 1 (default 0.6)
 *   NeonMusic.isPlaying();                     // true or false
 *
 * start() takes the name of a version from the SCENES table below ('timeup' or 'complete'),
 * or a settings object for experiments, e.g. NeonMusic.start({ bpm: 70, bass: false }).
 * Settings left out of an object use the 'timeup' values. An unknown name plays 'timeup'.
 *   bpm     tempo in beats per minute (the test page used 40 to 80)
 *   pad     true/false, the chord pad
 *   bass    true/false, the bass
 *   lead    true/false, the melody
 *   reverb  0 to 1, the amount of reverb (0.5 = 50% on the test page)
 * Settings are read when the song starts; they do not change a song that is already playing.
 *
 * Browsers block audio until the user interacts with the page, so unlock() (or the
 * first start()) must be called inside a click or key handler.
 */
(function () {
  'use strict';

  // 8 chords, 8 beats each: a 64-beat (16-bar) loop.
  var CHORDS = [
    { root: 38, pad: [50, 53, 57, 60, 64] },   // Dm9
    { root: 34, pad: [53, 58, 62, 65, 69] },   // Bbmaj7
    { root: 43, pad: [55, 58, 62, 65, 69] },   // Gm9
    { root: 33, pad: [57, 61, 64, 67, 70] },   // A7b9
    { root: 38, pad: [50, 53, 57, 60, 64] },   // Dm9
    { root: 34, pad: [53, 58, 62, 65, 69] },   // Bbmaj7
    { root: 40, pad: [52, 55, 58, 62, 65] },   // Em7b5
    { root: 33, pad: [57, 61, 64, 67, 70] }    // A7b9
  ];
  // Lead melody: [start beat, length in beats, MIDI note]
  var LEAD = [
    [1, 2.5, 69], [3.5, 1.5, 67], [5, 3, 65],
    [9, 2, 69], [11, 1, 70], [12, 4, 74],
    [17, 2, 72], [19, 1.5, 70], [20.5, 1.5, 69], [22, 2, 67],
    [25, 2.5, 73], [27.5, 1.5, 70], [29, 3, 69],
    [33, 3, 74], [36, 1.5, 72], [37.5, 2.5, 69],
    [41, 2, 70], [43, 1.5, 69], [44.5, 3.5, 65],
    [49, 2.5, 70], [51.5, 1.5, 67], [53, 3, 64],
    [57, 3, 73], [60, 1, 74], [61, 3, 69]
  ];
  var LOOP_STEPS = 128;      // 64 beats = 128 half-beats
  var PAD_BRIGHT = 1100;     // pad filter cutoff (Hz)

  // Named versions of the music. NeonMusic.start('name') plays one of these.
  var SCENES = {
    timeup:   { bpm: 54, pad: true, bass: true,  lead: true, reverb: 0.5 },    // time ran out: the original sound
    complete: { bpm: 108, pad: true, bass: false, lead: true, reverb: 0.25 }    // finish line crossed in time
  };
  var DEFAULT_SCENE = 'timeup';

  var ctx = null, master = null, irBuf = null, current = null;
  var volume = 0.6;

  /* ---------- Helpers ---------- */

  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function makeIR(sec, decay) {
    var len = Math.floor(ctx.sampleRate * sec);
    var buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c), lp = 0;
      for (var i = 0; i < len; i++) {
        lp += ((Math.random() * 2 - 1) - lp) * 0.3;     // darken the tail
        d[i] = lp * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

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
    irBuf = makeIR(3.8, 2.2);          // built once, so starting a song has no big pause
    return true;
  }

  /* ---------- Per-song audio graph ---------- */

  // Sends a layer's output to the song bus (dry) and to the reverb.
  function sendLayer(s, out, verbSend) {
    var g = ctx.createGain();
    g.gain.value = verbSend;
    out.connect(s.bus);
    out.connect(g);
    g.connect(s.verb);
  }

  function buildSong(o) {
    var t0 = ctx.currentTime;
    var s = { alive: true, timer: null, bpm: o.bpm, on: o, step: 0, t: t0 + 0.15 };

    s.bus = ctx.createGain();
    s.bus.gain.setValueAtTime(0.0001, t0);
    s.bus.gain.linearRampToValueAtTime(1, t0 + 0.3);
    s.bus.connect(master);

    s.verb = ctx.createConvolver();
    s.verb.buffer = irBuf;
    var verbOut = ctx.createGain();
    verbOut.gain.value = o.reverb;
    s.verb.connect(verbOut);
    verbOut.connect(s.bus);

    s.delay = ctx.createDelay(4);
    s.delay.delayTime.value = 0.75 * 60 / o.bpm;
    s.fb = ctx.createGain();
    s.fb.gain.value = 0.38;
    var dlp = ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 1600;
    var delOut = ctx.createGain();
    delOut.gain.value = 0.5;
    s.delay.connect(dlp);
    dlp.connect(s.fb);
    s.fb.connect(s.delay);
    dlp.connect(delOut);
    delOut.connect(s.bus);
    delOut.connect(s.verb);

    // Pad: filter with a slow LFO
    var padOut = ctx.createGain();
    sendLayer(s, padOut, 0.5);
    s.padF = ctx.createBiquadFilter();
    s.padF.type = 'lowpass';
    s.padF.Q.value = 2;
    s.padF.frequency.value = PAD_BRIGHT;
    s.padF.connect(padOut);
    s.lfo = ctx.createOscillator();
    var lg = ctx.createGain();
    s.lfo.frequency.value = 0.07;
    lg.gain.value = 350;
    s.lfo.connect(lg);
    lg.connect(s.padF.frequency);
    s.lfo.start();

    // Bass
    s.bassOut = ctx.createGain();
    sendLayer(s, s.bassOut, 0.1);

    // Lead: filter, with an echo send
    s.leadIn = ctx.createGain();
    var lf = ctx.createBiquadFilter();
    lf.type = 'lowpass';
    lf.frequency.value = 2600;
    var leadOut = ctx.createGain();
    s.leadIn.connect(lf);
    lf.connect(leadOut);
    sendLayer(s, leadOut, 0.6);
    var ds = ctx.createGain();
    ds.gain.value = 0.45;
    leadOut.connect(ds);
    ds.connect(s.delay);

    return s;
  }

  /* ---------- Voices ---------- */

  function padNotes(s, notes, t, dur) {
    notes.forEach(function (m) {
      [-7, 0, 7].forEach(function (d) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.value = hz(m);
        o.detune.value = d;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.03, t + 2.2);
        g.gain.setValueAtTime(0.03, t + dur);
        g.gain.linearRampToValueAtTime(0, t + dur + 3.5);
        o.connect(g);
        g.connect(s.padF);
        o.start(t);
        o.stop(t + dur + 3.6);
      });
    });
  }

  function bassNote(s, root, t, dur) {
    [['triangle', root, 0.22], ['sine', root + 12, 0.08]].forEach(function (v) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = v[0];
      o.frequency.value = hz(v[1]);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v[2], t + 0.6);
      g.gain.setValueAtTime(v[2], t + dur);
      g.gain.linearRampToValueAtTime(0, t + dur + 1.5);
      o.connect(g);
      g.connect(s.bassOut);
      o.start(t);
      o.stop(t + dur + 1.6);
    });
  }

  function leadNote(s, m, t, dur) {
    var end = t + Math.max(0.4, dur - 0.05);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.25);
    g.gain.setValueAtTime(0.09, end);
    g.gain.linearRampToValueAtTime(0, end + 1.2);
    g.connect(s.leadIn);
    var vib = ctx.createOscillator(), vg = ctx.createGain();
    vib.frequency.value = 5;
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(8, t + 0.9);
    vib.connect(vg);
    vib.start(t);
    vib.stop(end + 1.3);
    [0, 6].forEach(function (d) {
      var o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz(m);
      o.detune.value = d;
      vg.connect(o.detune);
      o.connect(g);
      o.start(t);
      o.stop(end + 1.3);
    });
  }

  /* ---------- Scheduler ---------- */

  function fire(s, step, t) {
    var spb = 60 / s.bpm;
    if (step % 16 === 0) {
      var ch = CHORDS[step / 16];
      if (s.on.pad) padNotes(s, ch.pad, t, 8 * spb);
      if (s.on.bass) bassNote(s, ch.root, t, 8 * spb);
    }
    if (s.on.lead) {
      for (var i = 0; i < LEAD.length; i++) {
        if (LEAD[i][0] * 2 === step) leadNote(s, LEAD[i][2], t, LEAD[i][1] * spb);
      }
    }
  }

  function pump(s) {
    if (!s.alive) return;
    var horizon = ctx.currentTime + 2;
    while (s.t < horizon) {
      if (s.t >= ctx.currentTime - 0.1) fire(s, s.step, s.t);   // skip events already in the past
      s.t += 30 / s.bpm;                                        // half a beat
      s.step = (s.step + 1) % LOOP_STEPS;
    }
  }

  /* ---------- Playback control ---------- */

  function unlock() {
    ensureAudio();
  }

  function start(which) {
    if (current) return;
    if (!ensureAudio()) return;
    var base = SCENES[DEFAULT_SCENE];
    var picked = typeof which === 'string' ? SCENES[which] : which;   // a scene name, or a settings object
    var o = {};
    for (var k in base) {
      if (Object.prototype.hasOwnProperty.call(base, k)) o[k] = (picked && picked[k] != null) ? picked[k] : base[k];
    }
    var s = buildSong(o);
    current = s;
    pump(s);
    s.timer = setInterval(function () { pump(s); }, 100);
  }

  function stop() {
    if (!current) return;
    var s = current;
    current = null;
    s.alive = false;
    clearInterval(s.timer);
    var now = ctx.currentTime;
    s.bus.gain.cancelScheduledValues(now);
    s.bus.gain.setValueAtTime(Math.max(s.bus.gain.value, 0.0001), now);
    s.bus.gain.linearRampToValueAtTime(0.0001, now + 0.6);
    setTimeout(function () {
      s.bus.disconnect();
      s.verb.disconnect();
      s.delay.disconnect();
      s.fb.disconnect();
      try { s.lfo.stop(); } catch (e) { /* already stopped */ }
    }, 800);
  }

  function setVolume(v) {
    volume = Math.min(1, Math.max(0, Number(v) || 0));
    if (master) master.gain.value = volume;
  }

  // Pause and resume: suspends the sound, so the song continues where it left off.
  function pause() { if (ctx && ctx.state === 'running') ctx.suspend(); }
  function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }

  function isPlaying() { return !!current; }

  window.NeonMusic = {
    unlock: unlock,
    start: start,
    stop: stop,
    setVolume: setVolume,
    isPlaying: isPlaying,
    pause: pause,
    resume: resume
  };
})();

