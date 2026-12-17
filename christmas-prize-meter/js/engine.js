/* Christmas Prize Meter — game logic (no DOM).
   The teacher panel owns the state and calls these functions; the display
   only draws what it receives.  Every function mutates `s` and returns a
   list of effects (fx) for sounds and animations. */
(function (root) {
  'use strict';

  var MAX_LOG = 400;
  var MAX_DRAIN_CATCHUP_MS = 2000;   // a refresh or a sleeping laptop never drains a lot at once

  function newState(cfg, keep) {
    keep = keep || {};
    return {
      v: 1,
      phase: 'idle',          // idle → opening → stage → closing
      stage: 0,               // current stage index
      status: 'ready',        // ready | running | paused | cleared   (current stage)
      points: 0,              // points inside the current stage
      drainLeft: 0,           // game-ms until the next drain
      drained: {},            // stageId → points lost to drain
      cooldowns: {},          // stationId → game-ms left
      timers: {},             // stationId → { left, running }
      bonusHit: [],           // bonus milestones already celebrated
      overlay: null,          // { type: 'clear'|'final', stage }
      log: [],
      undo: [],               // log ids that can be undone (current stage)
      ticker: [],             // last actions for the display
      seq: 0,
      session: 0,             // game-ms since the session started
      phaseTime: {},          // phaseKey → game-ms
      speed: keep.speed || 1,
      muted: !!keep.muted,
      lastTick: 0
    };
  }

  function stageCfg(cfg, s) { return cfg.stages[s.stage]; }
  function isLast(cfg, s) { return s.stage === cfg.stages.length - 1; }
  function phaseKey(cfg, s) { return s.phase === 'stage' ? stageCfg(cfg, s).id : s.phase; }
  function maxPoints(cfg, s) {
    var st = stageCfg(cfg, s);
    return isLast(cfg, s) && st.bonus ? st.bonus.max : st.target;
  }
  function floorPoints(cfg, s) { return s.status === 'cleared' ? stageCfg(cfg, s).target : 0; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* Points of the whole bar (cleared stages + current stage). */
  function totalPoints(cfg, s) {
    var t = 0;
    for (var i = 0; i < s.stage; i++) t += cfg.stages[i].target;
    return t + (s.phase === 'stage' || s.phase === 'closing' ? s.points : 0);
  }

  /* Can buttons add points right now? */
  function canScore(cfg, s) {
    if (s.phase !== 'stage') return false;
    if (s.status === 'running' || s.status === 'paused') return true;
    return s.status === 'cleared' && isLast(cfg, s) && !!stageCfg(cfg, s).bonus;
  }

  function findStation(cfg, s, id) {
    var st = stageCfg(cfg, s);
    return (st.stations || []).filter(function (x) { return x.id === id; })[0] || null;
  }

  function resetStageExtras(cfg, s) {
    var st = stageCfg(cfg, s);
    s.drainLeft = (st.drainEverySec || 0) * 1000;
    s.undo = [];
    s.cooldowns = {};
    s.timers = {};
    s.bonusHit = [];
    (st.stations || []).forEach(function (x) {
      if (x.timer) s.timers[x.id] = { left: x.timer.minutes * 60000, running: false };
    });
  }

  function startSession(cfg, s) {
    if (s.phase !== 'idle') return [];
    s.phase = 'opening';
    return [{ kind: 'start' }];
  }

  /* Start stage 1 (from idle/opening) or the next stage (after a clear). */
  function startNext(cfg, s) {
    if (s.phase === 'idle' || s.phase === 'opening') {
      s.phase = 'stage'; s.stage = 0; s.points = 0; s.status = 'running'; s.overlay = null;
      resetStageExtras(cfg, s);
      return [{ kind: 'start', stage: 0 }];
    }
    if (s.phase === 'stage' && s.status === 'cleared') {
      if (isLast(cfg, s)) {                // last stage → closing
        s.phase = 'closing'; s.overlay = { type: 'closing' };
        return [{ kind: 'closing' }];
      }
      s.stage += 1; s.points = 0; s.status = 'running'; s.overlay = null;
      resetStageExtras(cfg, s);
      return [{ kind: 'start', stage: s.stage }];
    }
    return [];
  }

  function addLog(s, e, now) {
    s.seq += 1;
    e.id = s.seq; e.at = now; e.session = s.session;
    s.log.push(e);
    if (s.log.length > MAX_LOG) s.log.splice(0, s.log.length - MAX_LOG);
    return e;
  }

  /* Add (or subtract) points.  src = { kind, label, icon, station, value } */
  function score(cfg, s, src, now) {
    if (!canScore(cfg, s)) return [];
    var st = stageCfg(cfg, s);
    var before = s.points;
    var after = clamp(before + src.value, floorPoints(cfg, s), maxPoints(cfg, s));
    var e = addLog(s, {
      stage: s.stage, kind: src.kind, label: src.label, icon: src.icon || '',
      station: src.station || null, stationName: src.stationName || null,
      value: src.value, applied: after - before, prevStatus: s.status, cleared: false
    }, now);
    s.points = after;
    s.undo.push(e.id);
    s.ticker.push({ id: e.id, icon: e.icon, name: src.kind === 'steal' ? src.stationName + ' – teacher steals' : (src.stationName || src.label), value: src.value, kind: src.kind });
    if (s.ticker.length > 4) s.ticker.shift();

    var fx = [{ kind: src.kind === 'penalty' ? 'penalty' : (src.value > 0 ? 'plus' : (src.value < 0 ? 'minus' : 'zero')),
      value: src.value, applied: e.applied, label: src.label, icon: e.icon, station: src.stationName || null }];

    if (s.status !== 'cleared' && after >= st.target) {
      s.status = 'cleared';
      e.cleared = true;
      s.overlay = { type: isLast(cfg, s) ? 'final' : 'clear', stage: s.stage };
      fx.push({ kind: isLast(cfg, s) ? 'final' : 'clear', stage: s.stage });
    }
    if (st.bonus && s.status === 'cleared') {
      st.bonus.milestones.forEach(function (m) {
        if (after >= m && s.bonusHit.indexOf(m) < 0) {
          s.bonusHit.push(m);
          fx.push({ kind: 'bonus', milestone: m, n: s.bonusHit.length });
        }
      });
    }
    return fx;
  }

  function pressButton(cfg, s, index, now) {
    var b = (stageCfg(cfg, s).buttons || [])[index];
    if (!b) return [];
    return score(cfg, s, { kind: 'button', label: b.label.en, icon: b.icon, value: b.value }, now);
  }

  function pressStation(cfg, s, stationId, index, now) {
    var x = findStation(cfg, s, stationId);
    if (!x || !x.buttons[index]) return [];
    var b = x.buttons[index];
    return score(cfg, s, { kind: 'station', label: b.label.en, icon: x.icon, value: b.value,
      station: x.id, stationName: x.name.en }, now);
  }

  function steal(cfg, s, stationId, now) {
    var x = findStation(cfg, s, stationId);
    if (!x || x.steal === false || !canScore(cfg, s)) return [];
    if ((s.cooldowns[stationId] || 0) > 0) return [];
    var fx = score(cfg, s, { kind: 'steal', label: cfg.steal.label.en, icon: cfg.steal.icon,
      value: cfg.steal.value, station: x.id, stationName: x.name.en }, now);
    if (fx.length) s.cooldowns[stationId] = cfg.steal.cooldownSec * 1000;
    return fx;
  }

  function penalty(cfg, s, id, now) {
    var p = cfg.penalties.filter(function (x) { return x.id === id; })[0];
    if (!p) return [];
    return score(cfg, s, { kind: 'penalty', label: p.label.en, icon: p.icon, value: p.value }, now);
  }

  function custom(cfg, s, value, now) {
    value = Math.round(Number(value));
    if (!isFinite(value) || value === 0) return [];
    return score(cfg, s, { kind: 'custom', label: cfg.texts.custom.en, icon: value > 0 ? '⭐' : '➖', value: value }, now);
  }

  function undo(cfg, s, now) {
    while (s.undo.length) {
      var id = s.undo.pop();
      var e = s.log.filter(function (x) { return x.id === id; })[0];
      if (!e || e.undone || e.stage !== s.stage) continue;
      e.undone = true;
      if (e.cleared && s.status === 'cleared') {
        s.status = e.prevStatus === 'paused' ? 'paused' : 'running';
        s.overlay = null;
      }
      s.points = clamp(s.points - e.applied, floorPoints(cfg, s), maxPoints(cfg, s));
      s.bonusHit = s.bonusHit.filter(function (m) { return s.points >= m; });
      if (e.kind === 'steal' && e.station) s.cooldowns[e.station] = 0;
      s.ticker = s.ticker.filter(function (t) { return t.id !== e.id; });
      return [{ kind: 'undo', value: -e.applied, label: e.label }];
    }
    return [];
  }

  function togglePause(cfg, s) {
    if (s.phase !== 'stage') return [];
    if (s.status === 'running') { s.status = 'paused'; return [{ kind: 'pause' }]; }
    if (s.status === 'paused') { s.status = 'running'; return [{ kind: 'resume' }]; }
    return [];
  }

  function resetStage(cfg, s, now) {
    if (s.phase !== 'stage') return [];
    s.points = 0; s.status = 'running'; s.overlay = null;
    s.drained[stageCfg(cfg, s).id] = 0;
    s.ticker = [];
    resetStageExtras(cfg, s);
    addLog(s, { stage: s.stage, kind: 'system', label: 'Stage reset', icon: '↺', value: 0, applied: 0 }, now);
    return [{ kind: 'reset' }];
  }

  function hideOverlay(cfg, s) {
    if (!s.overlay || s.overlay.type === 'closing') return [];
    s.overlay = null;
    return [{ kind: 'hide' }];
  }

  function timerToggle(cfg, s, stationId) {
    var t = s.timers[stationId];
    if (!t) return [];
    if (t.left <= 0) { var x = findStation(cfg, s, stationId); t.left = x.timer.minutes * 60000; }
    t.running = !t.running;
    return [{ kind: t.running ? 'timerStart' : 'timerStop', station: stationId }];
  }

  function timerReset(cfg, s, stationId) {
    var t = s.timers[stationId];
    var x = findStation(cfg, s, stationId);
    if (!t || !x) return [];
    t.left = x.timer.minutes * 60000; t.running = false;
    return [{ kind: 'timerReset', station: stationId }];
  }

  /* Advance clocks.  Call several times a second with Date.now(). */
  function tick(cfg, s, now) {
    var fx = [];
    if (!s.lastTick) { s.lastTick = now; return fx; }
    var real = Math.min(Math.max(0, now - s.lastTick), 3600000);
    s.lastTick = now;
    var game = real * s.speed;

    if (s.phase !== 'idle') {
      s.session += game;
      var k = phaseKey(cfg, s);
      s.phaseTime[k] = (s.phaseTime[k] || 0) + game;
    }

    if (s.phase === 'stage' && s.status === 'running') {
      var st = stageCfg(cfg, s);
      var every = (st.drainEverySec || 0) * 1000;
      if (every > 0 && st.drainAmount > 0) {
        s.drainLeft -= Math.min(real, MAX_DRAIN_CATCHUP_MS) * s.speed;
        while (s.drainLeft <= 0) {
          s.drainLeft += every;
          var before = s.points;
          s.points = Math.max(floorPoints(cfg, s), s.points - st.drainAmount);
          var lost = before - s.points;
          if (lost > 0) {
            s.drained[st.id] = (s.drained[st.id] || 0) + lost;
            fx.push({ kind: 'drain', value: -lost });
          }
        }
      }
    }

    Object.keys(s.cooldowns).forEach(function (id) {
      if (s.cooldowns[id] > 0) s.cooldowns[id] = Math.max(0, s.cooldowns[id] - game);
    });
    Object.keys(s.timers).forEach(function (id) {
      var t = s.timers[id];
      if (!t.running) return;
      t.left -= game;
      if (t.left <= 0) { t.left = 0; t.running = false; fx.push({ kind: 'timerEnd', station: id }); }
    });
    return fx;
  }

  /* Make a saved state safe to use with the current config. */
  function restore(cfg, saved) {
    var s = newState(cfg);
    if (!saved || saved.v !== 1) return s;
    Object.keys(s).forEach(function (k) { if (k in saved) s[k] = saved[k]; });
    if (s.stage >= cfg.stages.length) s.stage = cfg.stages.length - 1;
    // lastTick is kept: clocks and timers catch up after a refresh, drain does not.
    return s;
  }

  var Engine = {
    newState: newState, restore: restore, tick: tick,
    startSession: startSession, startNext: startNext,
    pressButton: pressButton, pressStation: pressStation, steal: steal,
    penalty: penalty, custom: custom, undo: undo,
    togglePause: togglePause, resetStage: resetStage, hideOverlay: hideOverlay,
    timerToggle: timerToggle, timerReset: timerReset,
    totalPoints: totalPoints, canScore: canScore, maxPoints: maxPoints,
    phaseKey: phaseKey, isLast: isLast
  };
  root.Engine = Engine;
  if (typeof module !== 'undefined') module.exports = Engine;
})(typeof window !== 'undefined' ? window : globalThis);
