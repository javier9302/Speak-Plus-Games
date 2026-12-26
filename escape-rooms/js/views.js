// Close-ups: one drawing function per view type. All words and numbers come from the room data.
(function (root) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // --- Things that change with time (no DOM, so the tests can check them) ---
  // Milliseconds. One short flash + gap is 1.1 s: always slower than 2 flashes per second.
  const BLINK = { S: 500, L: 1600, gap: 600, group: 2300, end: 4500 };
  function blinkSteps(pattern) { // [{ on, ms }]
    const steps = [], groups = pattern.split(' ');
    groups.forEach((g, i) => g.split('').forEach((c, j) => {
      const lastInGroup = j === g.length - 1;
      steps.push({ on: true, ms: BLINK[c] },
        { on: false, ms: !lastInGroup ? BLINK.gap : i === groups.length - 1 ? BLINK.end : BLINK.group });
    }));
    return steps;
  }
  function at(steps, t) {
    t %= steps.reduce((a, s) => a + s.ms, 0);
    for (const s of steps) { if (t < s.ms) return s; t -= s.ms; }
    return steps[0];
  }
  const blinkOn = (pattern, t) => at(blinkSteps(pattern), t).on;
  const gaugeAt = (values, t) => at(values.map(v => ({ value: v, ms: 2400 })).concat({ value: null, ms: 2600 }), t).value;

  // --- Drawings ---
  const STAR = '<path d="M0-24 6-8 23-7 10 4 14 21 0 11-14 21-10 4-23-7-6-8Z" class="ink"/>';
  const MOON = '<path d="M8-23A23 23 0 1 0 20 12 19 19 0 0 1 8-23Z" class="ink"/>';
  function suitcaseSVG(s) {
    const straps = s.straps === 1 ? [148] : [30, 156]; // one strap on the right, or one on each side
    const handle = s.handle === 'round' ? '<path d="M70 46A30 34 0 0 1 130 46" class="line thick"/>'
      : '<path d="M62 46V26H138V46" class="line thick"/>';
    const x = s.straps === 1 ? 78 : 100;
    return `<svg viewBox="0 0 200 ${s.tag === undefined ? 160 : 206}" role="img" aria-label="Suitcase: ${esc(s.sticker)} sticker, ${s.straps} ${s.straps === 1 ? 'strap' : 'straps'}, ${esc(s.handle)} handle${s.tag === undefined ? '' : ', tag ' + s.tag}">
      ${handle}<rect x="8" y="46" width="184" height="108" rx="10" class="fill"/>
      ${straps.map(sx => `<rect x="${sx}" y="46" width="16" height="108" class="strap"/>`).join('')}
      <g transform="translate(${x} 100)">${s.sticker === 'star' ? STAR : MOON}</g>
      ${s.tag === undefined ? '' : `<path d="M100 154V166" class="line"/><rect x="72" y="164" width="56" height="40" rx="6" class="paper"/><text x="100" y="195" class="t" font-size="32" text-anchor="middle">${s.tag}</text>`}
    </svg>`;
  }

  function mapSVG(v) {
    const step = 68, top = 44, cx = 450, gap = 170;
    const y = i => top + i * step;
    let lines = `<path d="M${cx} ${y(0)}V${y(v.main.length - 1)}" class="rail"/>`, stops = '';
    v.cross.forEach(line => {
      const mid = line.findIndex(n => v.main.includes(n)), yy = y(v.main.indexOf(line[mid]));
      lines += `<path d="M${cx - mid * gap} ${yy}H${cx + (line.length - 1 - mid) * gap}" class="rail"/>`;
      line.forEach((n, i) => { if (i !== mid) stops += dot(cx + (i - mid) * gap, yy, n, true); });
    });
    v.main.forEach((n, i) => { stops += dot(cx, y(i), n, false, v.cross.some(l => l.includes(n))); });
    // Names are next to their stop; where two lines cross, the name goes just above the crossing line
    function dot(x, yy, n, below, crossing) {
      return `<circle cx="${x}" cy="${yy}" r="11" class="stop"/><text class="t" font-size="29" ${below ? `x="${x}" y="${yy + 42}" text-anchor="middle"` : `x="${x + 20}" y="${yy + (crossing ? -14 : 10)}"`}>${esc(n)}</text>`;
    }
    return `<svg class="wide" viewBox="30 -2 840 ${y(v.main.length - 1) + 26}" role="img" aria-label="Rail map. Main line from top to bottom: ${esc(v.main.join(', '))}. ${v.cross.map(l => 'Crossing line from left to right: ' + esc(l.join(', '))).join('. ')}">${lines}${stops}</svg>`;
  }

  const bars = code => `<span class="bars" role="img" aria-label="${code.split('').map(c => c === 'L' ? 'long' : 'short').join(', ')}">${code.split('').map(c => `<i class="bar-${c}"></i>`).join('')}</span>`;

  // Gauge: 0–9 on an arc, and an empty place at the bottom where the needle rests before it repeats
  const gaugeAngle = n => n === null ? 180 : -135 + n * 30;
  function gaugeSVG() {
    let marks = '';
    for (let n = 0; n <= 9; n++) {
      const a = (gaugeAngle(n) - 90) * Math.PI / 180, p = r => `${(150 + r * Math.cos(a)).toFixed(1)} ${(150 + r * Math.sin(a)).toFixed(1)}`;
      const [x, y] = p(98).split(' ');
      marks += `<path d="M${p(122)}L${p(136)}" class="line"/><text class="t" font-size="30" x="${x}" y="${+y + 11}" text-anchor="middle">${n}</text>`;
    }
    return `<svg viewBox="0 0 300 300" role="img" aria-label="Pressure gauge"><circle cx="150" cy="150" r="140" class="paper"/>${marks}
      <g class="needle"><path d="M143 150 150 74 157 150Z" class="ink"/></g><circle cx="150" cy="150" r="13" class="ink"/></svg>`;
  }

  function plateHTML(v) {
    return `<div class="sign"><span class="sign-word">${esc(v.word)}</span><span class="sign-plate screws-${v.screws}">${esc(v.digit)}</span></div>`;
  }

  // Each view fills `box`. A view that moves returns a function called with the time in ms.
  const VIEWS = {
    text(v, box) {
      box.innerHTML = `<div class="paper-text">${v.text.split('\n').map(l => `<p>${esc(l)}</p>`).join('')}</div>`;
    },
    suitcases(v, box) {
      box.innerHTML = `<div class="cases">${v.items.map((s, i) => `<div class="case">${v.numbered ? `<b>${i + 1}</b>` : ''}${suitcaseSVG(s)}</div>`).join('')}</div>`;
    },
    map(v, box) { box.innerHTML = mapSVG(v); },
    plate(v, box) { box.innerHTML = plateHTML(v); },
    bars(v, box) {
      box.innerHTML = `<div class="barcard">${Object.keys(v.codes).map(c => `<div><b>${v.codes[c]}</b>${bars(c)}</div>`).join('')}</div>`;
    },
    blink(v, box, object) {
      box.innerHTML = `<div class="biglamp"><svg viewBox="0 0 200 200" role="img" aria-label="${esc(v.caption)}"><g class="rays">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path d="M100 26V8" transform="rotate(${a} 100 100)"/>`).join('')}</g><circle cx="100" cy="100" r="58"/></svg><p>${esc(v.caption)}</p></div>`;
      const lamp = box.firstChild;
      return t => lamp.classList.toggle('lit', blinkOn(object.blink, t));
    },
    gauge(v, box) {
      box.innerHTML = gaugeSVG();
      const needle = box.querySelector('.needle');
      return t => { needle.style.transform = `rotate(${gaugeAngle(gaugeAt(v.values, t))}deg)`; };
    },
  };

  root.EscapeViews = { VIEWS, BLINK, blinkSteps, blinkOn, gaugeAt };
})(typeof window !== 'undefined' ? window : globalThis);
