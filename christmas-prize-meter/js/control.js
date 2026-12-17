/* Teacher panel: owns the game state, saves it, and sends it to the display. */
(function () {
  'use strict';
  var cfg = window.PRIZE_CONFIG;
  var E = window.Engine;
  var bus = new Bus(cfg.storageKey);
  var $ = function (id) { return document.getElementById(id); };

  var s = load();
  var layoutKey = null;
  var keymap = {};            // 'q' / 'shift+t' → action id
  var actions = {};           // id → { run, enabled() }
  var lastDisplayPing = 0, displayAudio = false;
  var lastOtherControl = 0;
  var lastSave = 0;
  var logKey = '';
  var me = Math.random().toString(36).slice(2);

  /* ---------- helpers ---------- */
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtV(v) { return v > 0 ? '+' + v : (v < 0 ? '−' + Math.abs(v) : '0'); }
  function mmss(ms) {
    var t = Math.max(0, Math.round(ms / 1000));
    var h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), sec = t % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0');
  }
  function clock(ts) { var d = new Date(ts); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(function (n) { return String(n).padStart(2, '0'); }).join(':'); }
  function kbd(k) { return k ? '<kbd>' + esc(k.length === 1 ? k.toUpperCase() : k) + '</kbd>' : ''; }
  function stage() { return cfg.stages[s.stage]; }

  function load() {
    try {
      var raw = localStorage.getItem(cfg.storageKey);
      if (raw) return E.restore(cfg, JSON.parse(raw));
    } catch (e) { /* ignore */ }
    return E.newState(cfg);
  }
  function save() {
    lastSave = Date.now();
    try { localStorage.setItem(cfg.storageKey, JSON.stringify(s)); } catch (e) { /* ignore */ }
  }
  function broadcast() { bus.send({ type: 'state', state: s }, true); }

  /* Run an engine action, then save, sync and draw. */
  function act(fn) {
    var fx = fn() || [];
    save();
    broadcast();
    if (fx.length) {
      bus.send({ type: 'fx', fx: fx });
      playLocal(fx);
      flashStation(fx);
    }
    update();
  }
  function playLocal(fx) {
    // The display plays sounds.  The panel only does it when no display with sound is open.
    if (s.muted) return;
    if (Date.now() - lastDisplayPing < 3000 && displayAudio) return;
    fx.forEach(function (f) { Sound.play(f); });
  }
  function flashStation(fx) {
    fx.forEach(function (f) {
      if (f.kind === 'timerEnd') {
        var t = document.querySelector('[data-timer="' + f.station + '"]');
        if (t) { t.classList.remove('done'); void t.offsetWidth; t.classList.add('done'); }
      }
    });
  }

  /* ---------- confirm modal ---------- */
  var modalYes = null;
  function ask(text, yesLabel, fn) {
    $('modalText').textContent = text;
    $('modalYes').textContent = yesLabel;
    modalYes = fn;
    $('modal').hidden = false;
    $('modalNo').focus();
  }
  $('modalNo').onclick = function () { $('modal').hidden = true; modalYes = null; };
  $('modalYes').onclick = function () { $('modal').hidden = true; var f = modalYes; modalYes = null; if (f) f(); };

  /* ---------- layout for the current stage ---------- */
  function reg(id, key, run, enabled) {
    actions[id] = { run: run, enabled: enabled || function () { return true; } };
    if (key) keymap[key.toLowerCase()] = id;
  }

  function btnHTML(id, icon, label, value, key, extraCls) {
    var cls = value > 0 ? 'pos' : (value < 0 ? 'neg' : 'zero');
    return '<button type="button" class="score-btn ' + cls + ' ' + (extraCls || '') + '" data-act="' + id + '">' +
      '<span class="val">' + (icon ? esc(icon) + ' ' : '') + fmtV(value) + '</span>' +
      '<span class="lbl">' + esc(label.en) + (label.ja ? '<span class="ja">' + esc(label.ja) + '</span>' : '') + '</span>' +
      kbd(key) + '</button>';
  }

  function buildLayout() {
    keymap = {}; actions = {};
    var st = stage();
    var box = $('actions');
    var canScore = function () { return E.canScore(cfg, s); };

    // global actions
    reg('next', 'n', function () { act(function () { return s.phase === 'idle' ? E.startSession(cfg, s) : E.startNext(cfg, s); }); }, nextEnabled);
    reg('pause', 'p', function () { act(function () { return E.togglePause(cfg, s); }); }, function () { return s.phase === 'stage' && (s.status === 'running' || s.status === 'paused'); });
    reg('undo', 'u', function () { act(function () { return E.undo(cfg, s, Date.now()); }); }, function () { return !!undoEntry(); });
    reg('hide', 'h', function () { act(function () { return E.hideOverlay(cfg, s); }); }, function () { return !!s.overlay && s.overlay.type !== 'closing'; });
    reg('mute', 'm', function () { s.muted = !s.muted; act(function () { return []; }); });
    reg('custom', 'i', function () { $('customInput').focus(); $('customInput').select(); });

    cfg.penalties.forEach(function (p) {
      reg('pen:' + p.id, p.key, function () { act(function () { return E.penalty(cfg, s, p.id, Date.now()); }); }, canScore);
    });

    if (s.phase === 'idle' || s.phase === 'opening' || s.phase === 'closing') {
      box.className = 'actions';
      box.innerHTML = '<div class="empty">' + (s.phase === 'closing'
        ? '🎄 The party is finished. Use <b>Reset ALL</b> to start again.'
        : (s.phase === 'idle' ? 'Press <b>Start session</b> when the party begins (starts the session timer).'
          : 'Opening… Press <b>Start Stage 1</b> when the craft workshop begins.')) + '</div>';
    } else if (st.stations) {
      box.className = 'actions stations';
      box.innerHTML = st.stations.map(function (x) {
        var h = '<div class="station" data-station="' + esc(x.id) + '"><h3>' + esc(x.icon) + ' ' + esc(x.name.en) +
          '<span class="ja">' + esc(x.name.ja) + '</span>' + (x.note ? '<span class="note">' + esc(x.note.en) + '</span>' : '') + '</h3>';
        h += '<div class="btns">' + x.buttons.map(function (b, i) { return btnHTML('st:' + x.id + ':' + i, '', b.label, b.value, b.key); }).join('') + '</div>';
        if (x.steal !== false) {
          h += '<button type="button" class="steal-btn" data-act="steal:' + esc(x.id) + '"><span>' + esc(cfg.steal.icon) + ' ' +
            esc(cfg.steal.label.en) + ' ' + fmtV(cfg.steal.value) + kbd(x.stealKey) + '</span><span class="cd" data-cd="' + esc(x.id) + '"></span></button>';
        }
        if (x.timer) {
          h += '<div class="timer" data-timer="' + esc(x.id) + '"><span class="clock">' + mmss(x.timer.minutes * 60000) + '</span>' +
            '<button type="button" data-act="tt:' + esc(x.id) + '"></button>' +
            '<button type="button" data-act="tr:' + esc(x.id) + '">↺' + kbd(x.timer.key ? '⇧' + x.timer.key.toUpperCase() : '') + '</button></div>';
        }
        return h + '</div>';
      }).join('');
      st.stations.forEach(function (x) {
        x.buttons.forEach(function (b, i) {
          reg('st:' + x.id + ':' + i, b.key, function () { act(function () { return E.pressStation(cfg, s, x.id, i, Date.now()); }); }, canScore);
        });
        if (x.steal !== false) {
          reg('steal:' + x.id, x.stealKey, function () { act(function () { return E.steal(cfg, s, x.id, Date.now()); }); },
            function () { return canScore() && !(s.cooldowns[x.id] > 0); });
        }
        if (x.timer) {
          reg('tt:' + x.id, x.timer.key, function () { act(function () { return E.timerToggle(cfg, s, x.id); }); });
          reg('tr:' + x.id, x.timer.key ? 'shift+' + x.timer.key : null, function () { act(function () { return E.timerReset(cfg, s, x.id); }); });
        }
      });
    } else {
      box.className = 'actions simple';
      box.innerHTML = (st.buttons || []).map(function (b, i) { return btnHTML('btn:' + i, b.icon, b.label, b.value, b.key); }).join('');
      (st.buttons || []).forEach(function (b, i) {
        reg('btn:' + i, b.key, function () { act(function () { return E.pressButton(cfg, s, i, Date.now()); }); }, canScore);
      });
    }

    $('penalties').innerHTML = cfg.penalties.map(function (p) {
      return '<button type="button" class="pen-btn" data-act="pen:' + esc(p.id) + '"><span>' + esc(p.icon) + ' ' + esc(p.label.en) +
        '</span><span class="ja">' + esc(p.label.ja) + '</span><span class="val">' + fmtV(p.value) + kbd(p.key) + '</span></button>';
    }).join('');

    buildKeyList();
  }

  function buildKeyList() {
    var rows = [['Space / P', 'Pause / resume'], ['U · ⌘Z', 'Undo last action'], ['N', 'Start session / next stage / finish'],
      ['H · Esc', 'Hide the STAGE CLEAR screen'], ['M', 'Mute / unmute'], ['I', 'Type a custom amount (Enter = add)'],
      ['F', 'Fullscreen (press it in the display window)']];
    cfg.penalties.forEach(function (p) { rows.push([p.key.toUpperCase(), p.label.en + ' ' + fmtV(p.value)]); });
    cfg.stages.forEach(function (st, si) {
      rows.push(['', '<b>Stage ' + (si + 1) + ': ' + esc(st.name.en) + '</b>']);
      (st.buttons || []).forEach(function (b) { rows.push([b.key.toUpperCase(), esc(b.label.en) + ' ' + fmtV(b.value)]); });
      (st.stations || []).forEach(function (x) {
        var ks = x.buttons.map(function (b) { return b.key.toUpperCase() + ' ' + fmtV(b.value); });
        if (x.steal !== false && x.stealKey) ks.push(x.stealKey.toUpperCase() + ' steal');
        if (x.timer && x.timer.key) ks.push(x.timer.key.toUpperCase() + ' timer, ⇧' + x.timer.key.toUpperCase() + ' reset');
        rows.push([esc(x.icon), esc(x.name.en) + ': ' + ks.join(' · ')]);
      });
    });
    $('keyList').innerHTML = '<table>' + rows.map(function (r) { return '<tr><td>' + (r[0] ? '<kbd>' + r[0] + '</kbd>' : '') + '</td><td>' + r[1] + '</td></tr>'; }).join('') + '</table>';
  }

  function nextEnabled() {
    if (s.phase === 'idle' || s.phase === 'opening') return true;
    return s.phase === 'stage' && s.status === 'cleared';
  }
  function undoEntry() {
    for (var i = s.undo.length - 1; i >= 0; i--) {
      var id = s.undo[i];
      var e = s.log.filter(function (x) { return x.id === id; })[0];
      if (e && !e.undone && e.stage === s.stage) return e;
    }
    return null;
  }

  /* ---------- update (several times a second) ---------- */
  function update() {
    var key = s.phase + ':' + s.stage;
    if (key !== layoutKey) { layoutKey = key; buildLayout(); }
    var st = stage();
    var last = E.isLast(cfg, s);
    var inStage = s.phase === 'stage';

    // status card
    var stageName = s.phase === 'stage' || s.phase === 'closing'
      ? 'Stage ' + (s.stage + 1) + ' · ' + esc(st.icon) + ' ' + esc(st.name.en) + '<span class="ja">' + esc(st.name.ja) + '</span>'
      : (s.phase === 'opening' ? '🎤 Opening' : '🎄 Not started');
    $('statusStage').innerHTML = stageName;
    var chip = $('statusChip');
    var status = inStage ? s.status : s.phase;
    var chipText = { running: '● RUNNING', paused: '⏸ PAUSED', cleared: last ? '★ ALL CLEAR – bonus zone' : '✓ CLEARED – next stage locked',
      idle: 'WAITING', opening: 'OPENING', closing: 'FINISHED' }[status] || status;
    chip.textContent = chipText;
    chip.className = 'status-chip ' + status;
    var bonusLive = inStage && last && s.status === 'cleared' && st.bonus;
    $('sPts').textContent = inStage || s.phase === 'closing' ? s.points : 0;
    $('sTgt').textContent = bonusLive ? st.target + ' (bonus to ' + st.bonus.max + ')' : st.target;
    $('miniFill').style.width = Math.min(100, (inStage ? s.points : 0) / st.target * 100) + '%';
    $('miniBonus').style.width = '0';
    if (bonusLive) {
      $('miniFill').style.width = '100%';
      $('miniBonus').style.left = '0';
      $('miniBonus').style.width = ((s.points - st.target) / (st.bonus.max - st.target) * 100) + '%';
    }
    var dl = $('drainLine');
    if (inStage && s.status === 'running' && st.drainAmount > 0) {
      var secs = Math.ceil(s.drainLeft / 1000 / s.speed);
      dl.innerHTML = '❄ −' + st.drainAmount + ' in <b>' + secs + 's</b> · drained this stage: ' + (s.drained[st.id] || 0);
      dl.classList.toggle('urgent', secs <= 5);
    } else if (inStage && s.status === 'paused') {
      dl.innerHTML = '⏸ Drain paused · drained this stage: ' + (s.drained[st.id] || 0);
    } else if (inStage && s.status === 'cleared') {
      dl.innerHTML = '✓ Drain stopped · checkpoint saved at ' + E.totalPoints(cfg, s) + ' total';
    } else dl.textContent = '';

    // flow buttons
    var nb = $('nextBtn');
    if (s.phase === 'idle') nb.innerHTML = '▶ Start session (Opening)' + kbd('n');
    else if (s.phase === 'opening') nb.innerHTML = '▶ Start Stage 1: ' + esc(cfg.stages[0].name.en) + kbd('n');
    else if (s.phase === 'closing') nb.innerHTML = '🎄 Party finished';
    else if (s.status === 'cleared') nb.innerHTML = last ? '🏁 Finish → Closing' + kbd('n') : '▶ Start Stage ' + (s.stage + 2) + ': ' + esc(cfg.stages[s.stage + 1].name.en) + kbd('n');
    else nb.innerHTML = '🔒 Next stage locked (reach ' + st.target + ')';
    nb.disabled = !nextEnabled();
    $('pauseBtn').innerHTML = s.status === 'paused' ? '▶ Resume' + kbd('Space') : '⏸ Pause' + kbd('Space');
    $('pauseBtn').disabled = !actions.pause.enabled();
    var ue = undoEntry();
    $('undoBtn').innerHTML = '↶ Undo' + kbd('u') + '<small>' + (ue ? esc((ue.stationName ? ue.stationName + ': ' : '') + ue.label + ' ' + fmtV(ue.value)) : 'nothing to undo') + '</small>';
    $('undoBtn').disabled = !ue;
    $('hideBtn').hidden = !actions.hide.enabled();
    $('hideBtn').innerHTML = '🙈 Hide celebration' + kbd('h');
    $('demoBtn').classList.toggle('on', s.speed !== 1);
    $('demoBtn').textContent = s.speed !== 1 ? '🧪 DEMO ×' + s.speed + ' (on)' : '🧪 Demo ×' + cfg.demoSpeed;
    $('muteBtn').innerHTML = (s.muted ? '🔇 Muted' : '🔊 Sound') + kbd('m');
    $('muteBtn').classList.toggle('on', s.muted);

    // enable/disable buttons with data-act
    document.querySelectorAll('[data-act]').forEach(function (b) {
      var a = actions[b.getAttribute('data-act')];
      if (a) b.disabled = !a.enabled();
    });
    var cs = E.canScore(cfg, s);
    $('customAdd').disabled = !cs; $('customSub').disabled = !cs;

    // cooldowns + timers
    document.querySelectorAll('[data-cd]').forEach(function (el) {
      var left = s.cooldowns[el.getAttribute('data-cd')] || 0;
      el.textContent = left > 0 ? '⏳ ' + Math.ceil(left / 1000 / s.speed) + 's' : 'ready';
    });
    document.querySelectorAll('[data-timer]').forEach(function (el) {
      var id = el.getAttribute('data-timer');
      var t = s.timers[id];
      if (!t) return;
      var x = (st.stations || []).filter(function (y) { return y.id === id; })[0];
      el.querySelector('.clock').textContent = mmss(t.left / s.speed);
      el.classList.toggle('running', t.running);
      el.classList.toggle('low', t.left > 0 && t.left <= 30000);
      if (t.left > 0) el.classList.remove('done');
      var tb = el.querySelector('[data-act^="tt:"]');
      var tk = x && x.timer.key ? kbd(x.timer.key) : '';
      tb.innerHTML = (t.running ? '⏸ Pause' : (t.left <= 0 ? '▶ Restart' : '▶ Start')) + tk;
      if (t.left <= 0) el.querySelector('.clock').textContent = "TIME'S UP!";
    });

    renderTimers();
    renderLog();

    var linked = Date.now() - lastDisplayPing < 3000;
    $('link').innerHTML = linked
      ? '<span class="ok">● Display connected</span>' + (displayAudio ? '' : ' <span class="no">(click the display once to turn its sound on)</span>')
      : '<span class="no">● Display not open</span> – press “Open display”';
    $('dupWarn').hidden = Date.now() - lastOtherControl > 3000;
  }

  function plannedPhases() {
    var list = [{ key: 'opening', name: cfg.schedule.opening.en, planned: cfg.schedule.opening.planned }];
    cfg.stages.forEach(function (st) { list.push({ key: st.id, name: st.icon + ' ' + st.name.en, planned: st.planned }); });
    list.push({ key: 'closing', name: cfg.schedule.closing.en, planned: cfg.schedule.closing.planned });
    return list;
  }

  function renderTimers() {
    var list = plannedPhases();
    var total = list.reduce(function (a, p) { return a + p.planned; }, 0);
    var cur = s.phase === 'idle' ? null : E.phaseKey(cfg, s);
    var curIndex = list.map(function (p) { return p.key; }).indexOf(cur);
    var sessOver = s.session > total * 60000;
    $('session').className = 'session' + (sessOver ? ' over' : '');
    $('session').innerHTML = 'Session <b>' + mmss(s.session) + '</b> / ' + total + ':00 planned' + (s.speed !== 1 ? ' <span class="muted">(demo ×' + s.speed + ')</span>' : '');
    var warn = '';
    $('phases').innerHTML = list.map(function (p, i) {
      var t = s.phaseTime[p.key] || 0;
      var over = t > p.planned * 60000;
      var cls = i === curIndex ? 'current' : (i < curIndex ? 'done' : '');
      if (over && (i === curIndex || i < curIndex)) cls += ' over';
      if (over && i === curIndex) warn = '⚠ ' + p.name + ' is over its plan by ' + mmss(t - p.planned * 60000);
      return '<li class="' + cls + '"><span>' + esc(p.name) + '</span><span class="t">' + (t || i <= curIndex ? mmss(t) : '–') + ' / ' + p.planned + ':00</span></li>';
    }).join('');
    $('overWarn').hidden = !warn;
    $('overWarn').textContent = warn;
  }

  function renderLog() {
    var k = s.log.length + ':' + (s.log.length ? s.log[s.log.length - 1].id : 0) + ':' + s.log.filter(function (e) { return e.undone; }).length;
    if (k === logKey) return;
    logKey = k;
    $('log').innerHTML = s.log.slice().reverse().slice(0, 200).map(function (e) {
      var st = cfg.stages[e.stage];
      var v = e.kind === 'system' ? '' : '<span class="v ' + (e.applied > 0 ? 'pos' : (e.applied < 0 ? 'neg' : '')) + '">' + fmtV(e.value) +
        (e.applied !== e.value ? ' <span class="clamp">(' + fmtV(e.applied) + ')</span>' : '') + '</span>';
      var who = (e.stationName ? e.icon + ' ' + e.stationName + ': ' : (e.icon ? e.icon + ' ' : '')) + e.label;
      return '<li class="' + (e.undone ? 'undone ' : '') + (e.kind === 'system' ? 'system' : '') + '" title="Stage ' + (e.stage + 1) + ' · ' + esc(st ? st.name.en : '') + '">' +
        '<span class="time">' + clock(e.at) + '</span><span>' + esc(who) + (e.cleared ? ' 🎉' : '') + '</span>' + v + '</li>';
    }).join('') || '<li class="system"><span></span><span>No actions yet</span><span></span></li>';
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (ev) {
    Sound.unlock();
    var b = ev.target.closest('[data-act]');
    if (!b || b.disabled) return;
    var a = actions[b.getAttribute('data-act')];
    if (a && a.enabled()) a.run();
  });
  $('nextBtn').onclick = function () { actions.next.enabled() && actions.next.run(); };
  $('pauseBtn').onclick = function () { actions.pause.enabled() && actions.pause.run(); };
  $('undoBtn').onclick = function () { actions.undo.enabled() && actions.undo.run(); };
  $('hideBtn').onclick = function () { actions.hide.run(); };
  $('muteBtn').onclick = function () { actions.mute.run(); };
  $('demoBtn').onclick = function () {
    s.speed = s.speed === 1 ? cfg.demoSpeed : 1;
    act(function () { return []; });
  };
  $('openDisplay').onclick = function () {
    window.open('index.html', 'prize-meter-display', 'popup,width=1280,height=720');
  };
  $('customForm').onsubmit = function (ev) {
    ev.preventDefault();
    var v = Math.round(Number($('customInput').value));
    if (!v) return;
    act(function () { return E.custom(cfg, s, v, Date.now()); });
    $('customInput').value = '';
    $('customInput').blur();
  };
  $('customSub').onclick = function () {
    var v = Math.abs(Math.round(Number($('customInput').value)));
    if (!v) return;
    act(function () { return E.custom(cfg, s, -v, Date.now()); });
    $('customInput').value = '';
    $('customInput').blur();
  };
  $('customInput').addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') { this.value = ''; this.blur(); }
    ev.stopPropagation();
  });
  $('resetStage').onclick = function () {
    if (s.phase !== 'stage') return;
    ask('Reset the current stage (' + stage().name.en + ') to 0 points? Earlier stages stay cleared.', 'Reset stage', function () {
      act(function () { return E.resetStage(cfg, s, Date.now()); });
    });
  };
  $('resetAll').onclick = function () {
    ask('Reset EVERYTHING? All points, timers and the log will be deleted.', 'Reset all', function () {
      s = E.newState(cfg, { speed: s.speed, muted: s.muted });
      layoutKey = null;
      act(function () { return [{ kind: 'reset' }]; });
    });
  };

  function keyName(k) {
    var m = /^Key([A-Z])$/.exec(k.code || '') || /^Digit(\d)$/.exec(k.code || '');
    return m ? m[1].toLowerCase() : String(k.key || '').toLowerCase();
  }
  function handleKey(k) {
    if (!$('modal').hidden) {
      if (k.key === 'Escape') $('modalNo').click();
      return false;
    }
    if ((k.meta || k.ctrl) && keyName(k) === 'z') { actions.undo.enabled() && actions.undo.run(); return true; }
    if (k.meta || k.ctrl || k.alt) return false;
    if (k.code === 'Space' || k.key === ' ') { actions.pause.enabled() && actions.pause.run(); return true; }
    if (k.key === 'Escape') { actions.hide.enabled() && actions.hide.run(); return true; }
    var name = keyName(k);
    if (name === 'f') return false;
    var id = keymap[(k.shift ? 'shift+' : '') + name];
    if (!id) return false;
    var a = actions[id];
    if (a && a.enabled()) {
      a.run();
      var el = document.querySelector('[data-act="' + id + '"]');
      if (el) { el.classList.remove('pressed'); void el.offsetWidth; el.classList.add('pressed'); }
    }
    return true;
  }
  document.addEventListener('keydown', function (ev) {
    Sound.unlock();
    if (ev.repeat) return;
    if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    var used = handleKey({ key: ev.key, code: ev.code, shift: ev.shiftKey, meta: ev.metaKey, ctrl: ev.ctrlKey, alt: ev.altKey });
    if (used) ev.preventDefault();
  });

  bus.on(function (msg) {
    if (msg.type === 'ping' && msg.from === 'display') { lastDisplayPing = Date.now(); displayAudio = !!msg.audio; }
    else if (msg.type === 'ping' && msg.from === 'control' && msg.id !== me) { lastOtherControl = Date.now(); }
    else if (msg.type === 'hello') { lastDisplayPing = Date.now(); broadcast(); }
    else if (msg.type === 'key') { handleKey(msg); }
  });

  /* ---------- clock ---------- */
  setInterval(function () {
    var fx = E.tick(cfg, s, Date.now());
    if (fx.length) {
      save();
      bus.send({ type: 'fx', fx: fx });
      playLocal(fx);
      flashStation(fx);
    } else if (Date.now() - lastSave > 1000) save();
    broadcast();
    update();
  }, 250);
  setInterval(function () { bus.send({ type: 'ping', from: 'control', id: me }, true); }, 1000);

  E.tick(cfg, s, Date.now());
  save();
  update();
  broadcast();
  window.__control = { getState: function () { return s; }, handleKey: handleKey };
})();
