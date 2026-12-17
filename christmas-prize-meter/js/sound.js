/* Short sounds made with the Web Audio API (no audio files). */
(function () {
  'use strict';
  var ctx = null;
  var master = null;
  var muted = false;
  var volume = (window.PRIZE_CONFIG && PRIZE_CONFIG.volume != null) ? PRIZE_CONFIG.volume : 0.6;

  function ensure() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function note(freq, start, dur, type, gain, slideTo) {
    var c = ensure(); if (!c || muted) return;
    var t = c.currentTime + start;
    var o = c.createOscillator();
    var g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain || 0.3, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function bell(freq, start, dur, gain) {
    note(freq, start, dur, 'sine', gain || 0.28);
    note(freq * 2.01, start, dur * 0.6, 'sine', (gain || 0.28) * 0.35);
    note(freq * 3.02, start, dur * 0.3, 'triangle', (gain || 0.28) * 0.12);
  }

  var C5 = 523.25, D5 = 587.33, E5 = 659.25, F5 = 698.46, G5 = 783.99, A5 = 880, C6 = 1046.5, E6 = 1318.5, G6 = 1568;

  var S = {
    unlock: function () { ensure(); },
    isReady: function () { return !!ctx && ctx.state === 'running'; },
    setMuted: function (m) { muted = !!m; },
    plus: function () { bell(E5, 0, 0.25); bell(A5, 0.08, 0.35); },
    bigPlus: function () { bell(E5, 0, 0.2); bell(G5, 0.07, 0.2); bell(C6, 0.14, 0.45); },
    minus: function () { note(440, 0, 0.18, 'triangle', 0.25, 330); note(330, 0.12, 0.25, 'triangle', 0.22, 220); },
    zero: function () { note(392, 0, 0.15, 'triangle', 0.18); },
    drain: function () { note(1400, 0, 0.06, 'sine', 0.08, 900); },
    penalty: function () {
      note(150, 0, 0.55, 'sawtooth', 0.28); note(155, 0, 0.55, 'square', 0.12);
      note(120, 0.6, 0.6, 'sawtooth', 0.28); note(124, 0.6, 0.6, 'square', 0.12);
    },
    undo: function () { note(660, 0, 0.08, 'sine', 0.15); note(520, 0.08, 0.12, 'sine', 0.15); },
    beep: function () {
      for (var i = 0; i < 3; i++) note(1000, i * 0.35, 0.22, 'square', 0.2);
      note(1320, 1.1, 0.6, 'square', 0.2);
    },
    clear: function () {   // fanfare
      [[C5, 0, .15], [E5, .15, .15], [G5, .3, .15], [C6, .45, .5], [G5, .95, .15], [C6, 1.1, .8]].forEach(function (n) {
        note(n[0], n[1], n[2] + 0.05, 'square', 0.12); bell(n[0], n[1], n[2] + 0.2, 0.18);
      });
    },
    final: function () {   // "Jingle Bells" (traditional) then a sparkle
      var mel = [E5, E5, E5, 0, E5, E5, E5, 0, E5, G5, C5, D5, E5];
      var len = [.2, .2, .4, .0, .2, .2, .4, .0, .2, .2, .3, .1, .8];
      var t = 0;
      mel.forEach(function (f, i) { if (f) bell(f, t, len[i] + 0.25, 0.3); t += len[i]; });
      [C6, E6, G6].forEach(function (f, i) { bell(f, t + 0.1 + i * 0.08, 0.8, 0.15); });
    },
    bonus: function () { [G5, C6, E6, G6].forEach(function (f, i) { bell(f, i * 0.07, 0.5, 0.2); }); },
    start: function () { bell(C5, 0, 0.3); bell(G5, 0.12, 0.3); bell(C6, 0.24, 0.5); },
    click: function () { note(F5, 0, 0.04, 'sine', 0.08); }
  };

  S.play = function (fx) {
    switch (fx.kind) {
      case 'plus': return (fx.value >= 10 ? S.bigPlus() : S.plus());
      case 'minus': return S.minus();
      case 'zero': return S.zero();
      case 'penalty': return S.penalty();
      case 'drain': return S.drain();
      case 'undo': return S.undo();
      case 'clear': return S.clear();
      case 'final': return S.final();
      case 'bonus': return S.bonus();
      case 'timerEnd': return S.beep();
      case 'start': return S.start();
      case 'closing': return S.final();
    }
  };
  window.Sound = S;
})();
