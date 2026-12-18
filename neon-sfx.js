/*
 * neon-sfx.js
 * Sound effects for Neon Run 2087 (Web Audio, no audio files).
 *
 * Usage:
 *   <script src="neon-sfx.js"></script>
 *   NeonSfx.unlock();               // once, from a key or click handler
 *   NeonSfx.pass(pan, rel);         // overtaking whoosh (see below)
 *   NeonSfx.setVolume(0.7);         // 0 to 1 (default 0.7); 0 mutes
 *
 * pass(pan, rel):
 *   pan  -1 (car on the left) to 1 (car on the right)
 *   rel  how fast you passed it, 0 (barely) to 1 (very fast)
 */
(function () {
  'use strict';

  var ctx = null, master = null, noiseBuf = null, volume = 0.7;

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

  function unlock() { ensureAudio(); }

  function setVolume(v) {
    volume = Math.min(1, Math.max(0, Number(v) || 0));
    if (master) master.gain.value = volume;
  }

  window.NeonSfx = { unlock: unlock, pass: pass, setVolume: setVolume };
})();
