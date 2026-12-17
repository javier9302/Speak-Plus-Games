/* Projected display: draws the state it receives from the teacher panel,
   plays the sounds, and forwards key presses to the panel. */
(function () {
  'use strict';
  var cfg = window.PRIZE_CONFIG;
  var E = window.Engine;
  var bus = new Bus(cfg.storageKey);
  var $ = function (id) { return document.getElementById(id); };
  var app = $('app');

  var state = null;
  var lastStateAt = 0;
  var lastTickerId = -1;
  var overlayKey = null;
  var firstRender = true;
  var meterSegs = [];

  function bi(t, cls) {   // bilingual spans
    if (!t) return '';
    return '<span class="en' + (cls ? ' ' + cls : '') + '">' + esc(t.en) + '</span>' +
      (t.ja ? '<span class="ja">' + esc(t.ja) + '</span>' : '');
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtV(v) { return v > 0 ? '+' + v : (v < 0 ? '−' + Math.abs(v) : '0'); }

  /* ---------- 16:9 scaling ---------- */
  function fit() {
    var k = Math.min(innerWidth / 1920, innerHeight / 1080);
    var x = (innerWidth - 1920 * k) / 2, y = (innerHeight - 1080 * k) / 2;
    app.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + k + ')';
  }
  addEventListener('resize', fit);
  fit();

  /* ---------- static parts ---------- */
  function buildHeader() {
    var img = $('logo');
    img.onerror = function () { img.hidden = true; $('logoText').hidden = false; };
    $('logoText').textContent = cfg.school.name;
    if (cfg.school.logo) img.src = cfg.school.logo; else img.onerror();
    $('eventTitle').innerHTML = '🎄 ' + bi(cfg.school.eventTitle) + ' 🎄';
    $('drainLabel').textContent = cfg.texts.drainLabel.en;
  }

  function buildLights() {
    var n = 34, colors = ['#ff4b4b', '#ffd23f', '#3ddc84', '#4ea8ff', '#ff7ad9'];
    var html = '<svg viewBox="0 0 1920 70" preserveAspectRatio="none"><path d="M0 10 ' ;
    var pts = [];
    for (var i = 0; i <= n; i++) {
      var x = i * 1920 / n;
      var y = 12 + Math.sin((i % 2 ? 1 : 0) * Math.PI / 2) * 18;
      pts.push([x, y]);
    }
    html += pts.map(function (p, i) { return (i ? 'Q ' + (p[0] - 1920 / n / 2) + ' ' + (p[1] + 22) + ' ' : '') + p[0] + ' ' + p[1]; }).join(' ');
    html += '" stroke="#2b3a40" stroke-width="4" fill="none"/></svg>';
    for (var j = 0; j < n; j++) {
      var c = colors[j % colors.length];
      var bx = (j + 0.5) * 1920 / n - 11;
      html += '<span class="bulb" style="left:' + bx + 'px;top:' + 32 + 'px;background:' + c + ';color:' + c +
        ';animation-delay:' + ((j % 5) * 0.32).toFixed(2) + 's"></span>';
    }
    $('lights').innerHTML = html;
  }

  function giftHTML(extra) {
    return '<div class="gift ' + (extra || '') + '"><div class="lid"><span class="bow"></span></div><div class="box"></div>' +
      '<span class="lock">🔒</span></div>';
  }

  function buildMeter() {
    var m = $('meter');
    m.innerHTML = '';
    meterSegs = [];
    var colors = ['var(--stage-1)', 'var(--stage-2)', 'var(--stage-3)', '#b06cff', '#ff8a3d'];
    cfg.stages.forEach(function (st, i) {
      var seg = document.createElement('div');
      seg.className = 'seg' + (i === cfg.stages.length - 1 ? ' last-normal' : '');
      seg.style.flex = st.target + ' 1 0';
      seg.innerHTML = '<div class="seg-label"><div><span class="ico">' + esc(st.icon) + '</span><span class="en">' +
        esc(st.name.en) + '</span></div><span class="ja">' + esc(st.name.ja) + '</span></div>' +
        '<div class="track"><div class="fill" style="--c:' + colors[i % colors.length] + '"></div>' +
        '<div class="checkpoint">' + giftHTML('locked') + '</div></div>';
      m.appendChild(seg);
      meterSegs.push({ el: seg, fill: seg.querySelector('.fill'), gift: seg.querySelector('.gift'), track: seg.querySelector('.track') });
    });
    var last = cfg.stages[cfg.stages.length - 1];
    if (last.bonus) {
      var b = document.createElement('div');
      b.className = 'seg bonus future';
      b.style.flex = (last.bonus.max - last.target) + ' 1 0';
      b.innerHTML = '<div class="seg-label"><div><span class="ico">⭐</span><span class="en">BONUS</span></div><span class="ja">ボーナス</span></div>' +
        '<div class="track"><div class="fill"></div></div>';
      m.appendChild(b);
      meterSegs.bonus = { el: b, fill: b.querySelector('.fill'), track: b.querySelector('.track') };
    }
  }

  /* ---------- render ---------- */
  function render(s) {
    state = s;
    Sound.setMuted(s.muted);
    var st = cfg.stages[s.stage];
    var last = E.isLast(cfg, s);
    var inStage = s.phase === 'stage';
    var bonusLive = inStage && last && s.status === 'cleared' && !!st.bonus;

    $('badgeDemo').hidden = s.speed === 1;
    $('badgeDemo').textContent = 'DEMO ×' + s.speed;
    $('badgeMute').hidden = !s.muted;
    document.body.classList.toggle('golden', bonusLive || s.phase === 'closing');

    // Title + instruction
    var no = $('stageNo'), title = $('stageTitle'), ins = $('instruction');
    if (s.phase === 'idle' || s.phase === 'opening') {
      no.innerHTML = bi(cfg.texts.waiting);
      title.innerHTML = '<span class="icon">🎄</span>' + bi(cfg.school.eventTitle);
      ins.innerHTML = '<span class="en">Coming up: ' + esc(st.icon + ' ' + st.name.en) + '</span><span class="ja">' + esc(st.name.ja) + '</span>';
    } else {
      var label = 'Stage ' + (s.stage + 1) + ' / ' + cfg.stages.length;
      if (s.status === 'cleared') label += last ? ' · ALL CLEAR ✓' : ' · CLEAR ✓';
      no.textContent = label;
      title.innerHTML = '<span class="icon">' + esc(st.icon) + '</span>' + bi(st.name);
      if (s.status === 'cleared' && !last) {
        var nx = cfg.stages[s.stage + 1];
        ins.innerHTML = '<span class="en">🔒 Next: ' + esc(nx.icon + ' ' + nx.name.en) + ' – coming soon…</span><span class="ja">' + esc(cfg.texts.nextLocked.ja) + '</span>';
      } else if (bonusLive) {
        ins.innerHTML = '⭐ ' + bi(st.bonus.text);
      } else {
        ins.innerHTML = bi(st.instruction);
      }
    }

    // Points
    var shownMax = bonusLive ? st.bonus.max : st.target;
    var ptsEl = $('pts');
    var prev = Number(ptsEl.textContent);
    ptsEl.textContent = inStage || s.phase === 'closing' ? s.points : 0;
    $('tgt').textContent = shownMax;
    if (!firstRender && Number(ptsEl.textContent) !== prev) {
      var box = $('pointsBox');
      box.classList.remove('bump', 'dip'); void box.offsetWidth;
      box.classList.add(Number(ptsEl.textContent) > prev ? 'bump' : 'dip');
    }

    // Drain countdown
    var drain = $('drain');
    var drainOn = inStage && s.status === 'running' && st.drainAmount > 0 && st.drainEverySec > 0;
    drain.classList.toggle('off', !drainOn);
    drain.hidden = !(inStage && (s.status === 'running' || s.status === 'paused'));
    if (s.status === 'paused') drain.hidden = true;
    var secs = Math.max(0, Math.ceil(s.drainLeft / 1000 / s.speed));
    $('drainSec').textContent = secs;
    $('drainAmount').textContent = '−' + st.drainAmount;
    drain.classList.toggle('urgent', drainOn && secs <= 5);
    var pt = $('pausedTag');
    pt.hidden = !(inStage && s.status === 'paused');
    pt.innerHTML = '⏸ ' + bi(cfg.texts.paused);

    // Meter
    meterSegs.forEach(function (m, i) {
      var cleared = i < s.stage || (i === s.stage && inStage && s.status === 'cleared') || s.phase === 'closing';
      var current = i === s.stage && (inStage || s.phase === 'closing');
      var pct = cleared ? 100 : (current ? Math.min(100, s.points / cfg.stages[i].target * 100) : 0);
      m.fill.style.width = pct + '%';
      m.fill.classList.toggle('full', pct >= 100);
      m.el.classList.toggle('done', cleared);
      m.el.classList.toggle('current', current && !cleared);
      m.el.classList.toggle('future', !cleared && !current && !(i === s.stage && s.phase !== 'stage'));
      m.el.classList.toggle('paused', s.status === 'paused');
      m.gift.classList.toggle('locked', !cleared);
      m.gift.classList.toggle('open', cleared);
    });
    if (meterSegs.bonus) {
      var bpct = 0;
      if ((bonusLive || s.phase === 'closing') && last) bpct = Math.max(0, (s.points - st.target) / (st.bonus.max - st.target) * 100);
      meterSegs.bonus.fill.style.width = bpct + '%';
      meterSegs.bonus.el.classList.toggle('future', !(bonusLive || (s.phase === 'closing' && last)));
      meterSegs.bonus.el.classList.toggle('live', bonusLive);
    }

    renderTicker(s);
    renderOverlay(s);
    firstRender = false;
  }

  function renderTicker(s) {
    var t = s.ticker || [];
    var newest = t.length ? t[t.length - 1].id : -1;
    if (newest === lastTickerId) return;
    lastTickerId = newest;
    $('ticker').innerHTML = t.slice().reverse().slice(0, 2).map(function (x, i) {
      var v = '<span class="v ' + (x.value > 0 ? 'pos' : (x.value < 0 ? 'neg' : '')) + '">' + fmtV(x.value) + (x.value > 0 ? '!' : '') + '</span>';
      return '<span class="tick ' + (i === 0 ? 'newest ' : '') + (x.kind === 'penalty' ? 'penalty' : '') + '">' +
        esc(x.icon) + ' ' + esc(x.name) + ': ' + v + '</span>';
    }).join('');
  }

  function renderOverlay(s) {
    var ov = s.overlay;
    var key = ov ? ov.type + ':' + ov.stage : null;
    if (key === overlayKey) return;
    var animate = !firstRender && !!ov;
    overlayKey = key;
    $('ovClear').hidden = !(ov && (ov.type === 'clear' || ov.type === 'final'));
    $('ovClosing').hidden = !(ov && ov.type === 'closing');
    if (!ov) return;
    if (ov.type === 'closing') {
      $('bonusPop').hidden = true; $('penaltyPop').hidden = true;
      $('closingText').innerHTML = '🎄 ' + bi(cfg.texts.closing) ;
      var total = 0; cfg.stages.forEach(function (x) { total += x.target; });
      $('closingScore').textContent = '⭐ ' + E.totalPoints(cfg, s) + ' points ⭐';
      confetti($('ovClosing'), 160);
      return;
    }
    var st = cfg.stages[ov.stage];
    var o = $('ovClear');
    $('clearTitle').innerHTML = ov.type === 'final' ? bi(cfg.texts.allClear) : bi(cfg.texts.stageClear);
    var r = st.reward;
    $('reward').innerHTML = (r.image ? '<img src="' + esc(r.image) + '" alt="" onerror="this.outerHTML=\'<span class=ico>' + esc(r.icon) + '</span>\'">' :
      '<span class="ico">' + esc(r.icon) + '</span>') + '<div class="txt">' + bi(r) + '</div>';
    $('clearSub').innerHTML = ov.type === 'final' && st.bonus ? '⭐ ' + bi(st.bonus.text) : '';
    var gift = $('bigGift'), reward = $('reward');
    o.classList.remove('animate'); gift.classList.remove('open'); reward.classList.remove('show');
    $('confetti').innerHTML = '';
    if (animate) {
      void o.offsetWidth;
      o.classList.add('animate');
      setTimeout(function () {
        if (overlayKey !== key) return;
        gift.classList.add('open'); reward.classList.add('show');
        confetti($('confetti'), 140);
      }, 1700);
    } else {
      gift.classList.add('open'); reward.classList.add('show');
    }
  }

  function confetti(host, n) {
    var cols = ['#ff4b4b', '#ffd23f', '#3ddc84', '#4ea8ff', '#fff', '#ff7ad9'];
    var c = host.querySelector('.confetti') || host;
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<i style="left:' + (Math.random() * 100) + '%;background:' + cols[i % cols.length] +
        ';animation-duration:' + (2.4 + Math.random() * 2.5).toFixed(2) + 's;animation-delay:' + (Math.random() * 1.2).toFixed(2) + 's"></i>';
    }
    var wrap = document.createElement('div');
    wrap.className = 'confetti';
    wrap.innerHTML = html;
    c.appendChild(wrap);
    setTimeout(function () { wrap.remove(); }, 6500);
  }

  /* ---------- effects ---------- */
  function currentFillX() {
    if (!state) return null;
    var st = cfg.stages[state.stage];
    if (state.status === 'cleared' && st.bonus && meterSegs.bonus) {
      return { track: meterSegs.bonus.track, pct: Math.max(0, (state.points - st.target) / (st.bonus.max - st.target) * 100) };
    }
    var m = meterSegs[state.stage];
    return m ? { track: m.track, pct: Math.min(100, state.points / st.target * 100) } : null;
  }

  function floater(text, cls) {
    var p = currentFillX(); if (!p) return;
    var el = document.createElement('div');
    el.className = 'floater ' + cls;
    el.style.left = Math.max(4, Math.min(96, p.pct)) + '%';
    el.textContent = text;
    p.track.appendChild(el);
    setTimeout(function () { el.remove(); }, 1700);
  }

  function dropFlake(v) {
    var p = currentFillX(); if (!p) return;
    var el = document.createElement('div');
    el.className = 'drop';
    el.style.left = Math.max(4, Math.min(96, p.pct)) + '%';
    el.textContent = '❄️' + fmtV(v);
    p.track.appendChild(el);
    setTimeout(function () { el.remove(); }, 1900);
    snowBurst(40);
  }

  function flash(cls) {
    var f = $('flash');
    f.className = 'flash'; void f.offsetWidth; f.className = 'flash ' + cls;
  }

  var popTimer = null, bonusTimer = null;
  function onFx(fx) {
    if (state && !state.muted) Sound.play(fx);
    switch (fx.kind) {
      case 'plus': floater(fmtV(fx.value), 'plus'); flash('green'); break;
      case 'minus': floater(fmtV(fx.value), 'minus'); break;
      case 'drain': dropFlake(fx.value); break;
      case 'undo': floater('↶ ' + fmtV(fx.value), fx.value >= 0 ? 'plus' : 'minus'); break;
      case 'penalty':
        flash('red');
        app.classList.remove('shake'); void app.offsetWidth; app.classList.add('shake');
        var p = cfg.penalties.filter(function (x) { return x.label.en === fx.label; })[0];
        var pop = $('penaltyPop');
        pop.innerHTML = esc(fx.icon) + ' ' + esc(fx.label) + '!' + (p ? '<span class="ja">' + esc(p.label.ja) + '</span>' : '') +
          '<span class="v">' + fmtV(fx.value) + '</span>';
        pop.hidden = false;
        clearTimeout(popTimer);
        popTimer = setTimeout(function () { pop.hidden = true; }, 2600);
        floater(fmtV(fx.value), 'minus');
        break;
      case 'bonus':
        var b = $('bonusPop');
        b.innerHTML = '🎁 ' + esc(cfg.texts.bonusGift.en) + ' #' + fx.n + '<span class="ja">' + esc(cfg.texts.bonusGift.ja) + '</span>';
        b.hidden = false;
        clearTimeout(bonusTimer);
        bonusTimer = setTimeout(function () { b.hidden = true; }, 3200);
        break;
    }
  }

  /* ---------- snow ---------- */
  var canvas = $('snow'), ctx2 = canvas.getContext('2d'), flakes = [];
  function sizeCanvas() { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; }
  addEventListener('resize', sizeCanvas); sizeCanvas();
  function addFlake(top, fast) {
    flakes.push({ x: Math.random() * canvas.width, y: top ? -10 : Math.random() * canvas.height,
      r: (1.5 + Math.random() * 3.5) * devicePixelRatio, s: (0.4 + Math.random() * 1.2 + (fast ? 2 : 0)) * devicePixelRatio,
      w: Math.random() * Math.PI * 2, burst: !!fast });
  }
  for (var i = 0; i < 140; i++) addFlake(false);
  function snowBurst(n) { for (var i = 0; i < n; i++) addFlake(true, true); }
  (function loop() {
    ctx2.clearRect(0, 0, canvas.width, canvas.height);
    ctx2.fillStyle = document.body.classList.contains('golden') ? 'rgba(255,230,150,.85)' : 'rgba(255,255,255,.85)';
    for (var i = flakes.length - 1; i >= 0; i--) {
      var f = flakes[i];
      f.y += f.s; f.w += 0.02; f.x += Math.sin(f.w) * 0.6;
      if (f.y > canvas.height + 10) {
        if (f.burst) { flakes.splice(i, 1); continue; }
        f.y = -10; f.x = Math.random() * canvas.width;
      }
      ctx2.beginPath(); ctx2.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx2.fill();
    }
    requestAnimationFrame(loop);
  })();

  /* ---------- link with the teacher panel ---------- */
  function readSaved() {
    try {
      var raw = localStorage.getItem(cfg.storageKey);
      if (raw) return E.restore(cfg, JSON.parse(raw));
    } catch (e) { /* ignore */ }
    return null;
  }
  bus.on(function (msg) {
    if (msg.type === 'state') { lastStateAt = Date.now(); render(msg.state); }
    else if (msg.type === 'fx') { (msg.fx || []).forEach(onFx); }
  });
  addEventListener('storage', function (ev) {
    if (ev.key !== cfg.storageKey || !ev.newValue) return;
    if (Date.now() - lastStateAt < 1500) return;   // BroadcastChannel already delivers
    try { render(E.restore(cfg, JSON.parse(ev.newValue))); lastStateAt = Date.now() - 1000; } catch (e) { /* ignore */ }
  });
  setInterval(function () {
    bus.send({ type: 'ping', from: 'display', audio: Sound.isReady() }, true);
    $('badgeLink').hidden = Date.now() - lastStateAt < 4000;
  }, 1000);

  /* ---------- keyboard + sound gate ---------- */
  function unlock() { Sound.unlock(); $('soundGate').hidden = true; }
  $('soundGate').addEventListener('click', function () { unlock(); Sound.click(); });
  document.addEventListener('pointerdown', unlock);

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
    else if (document.documentElement.webkitRequestFullscreen) document.documentElement.webkitRequestFullscreen();
  }
  document.addEventListener('fullscreenchange', function () { document.body.classList.toggle('fs', !!document.fullscreenElement); });
  document.addEventListener('keydown', function (e) {
    unlock();
    if ((e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); toggleFullscreen(); return; }
    if (e.key === 'Escape' && document.fullscreenElement) return;
    if (e.code === 'Space') e.preventDefault();
    if (e.metaKey && !(e.key === 'z' || e.key === 'Z')) return;   // keep Cmd+R, Cmd+W… working
    bus.send({ type: 'key', key: e.key, code: e.code, shift: e.shiftKey, meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey });
  });

  buildHeader();
  buildLights();
  buildMeter();
  render(readSaved() || E.newState(cfg));
  bus.send({ type: 'hello' });
  window.__display = { render: render, getState: function () { return state; } };
})();
