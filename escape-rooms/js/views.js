// Close-ups: one drawing function per view type. All words and numbers come from the room data.
(function (root) {
  // {date} in the room data is the real date of this device
  const words = s => String(s).replace('{date}', new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }));
  const esc = s => words(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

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
  const ICONS = {
    star: STAR, moon: MOON,
    leaf: '<path d="M-19 19C-27-9-4-26 23-23 26 4 9 27-19 19Z" class="ink"/><path d="M-27 27 12-12M-9 9V-6M-9 9H6" class="cut"/>',
    fish: '<path d="M-27-14-10-3Q4-18 26 0 4 18-10 3L-27 14Z" class="ink"/><circle cx="14" cy="-3" r="2.6" class="hole"/>',
    key: '<circle cx="-14" r="10" class="line fat"/><path d="M-4 0H25M14 0V11M23 0V11" class="line fat"/>',
    sun: '<circle r="11" class="ink"/><path d="M0-17V-26M0 17V26M-17 0H-26M17 0H26M12-12 18-18M-12-12-18-18M12 12 18 18M-12 12-18 18" class="line"/>',
    bird: '<path d="M-28-4-13 2Q-8-6 3-8 4-20 14-20 22-19 22-12L29-9 21-6Q20 12 2 13-14 13-28-4Z" class="ink"/><circle cx="15" cy="-13" r="2.2" class="hole"/><path d="M0 12V23M7 12V23" class="line"/>',
    crown: '<path d="M-24 18V-14L-11 2 0-21 11 2 24-14V18Z" class="ink"/><path d="M-24 10H24" class="cut"/>',
    cup: '<path d="M-21-8H11V8Q11 20-1 20H-9Q-21 20-21 8Z" class="ink"/><path d="M11-3H16Q23-3 23 4T16 11H10M-11-14Q-15-19-11-24M1-14Q-3-19 1-24" class="line"/>',
    hand: '<path d="M-11 6V-14M-3 2V-21M5 2V-20M13 5V-13M-9 13-21 1" class="line finger"/><path d="M-14 3H16V14Q14 26 2 26-9 26-14 14Z" class="ink"/>',
    bell: '<path d="M-23 14C-12 6-16-19 0-21 16-19 12 6 23 14Z" class="ink"/><circle cy="20" r="5" class="ink"/><circle cy="-23" r="3.5" class="ink"/>',
    tree: '<path d="M-4 0H4V26H-4Z" class="ink"/><circle cy="-13" r="12" class="ink"/><circle cx="-11" cy="-2" r="11" class="ink"/><circle cx="11" cy="-2" r="11" class="ink"/>',
  };

  // Clock face for "h:mm"
  function clockSVG(time) {
    const [h, m] = time.split(':').map(Number);
    let marks = '';
    for (let i = 0; i < 60; i += 5) {
      const a = i * Math.PI / 30;
      marks += `<path d="M0-94V-86" transform="rotate(${i * 6})" class="line"/><text class="t" font-size="22" text-anchor="middle" x="${(70 * Math.sin(a)).toFixed(1)}" y="${(8 - 70 * Math.cos(a)).toFixed(1)}">${i / 5 || 12}</text>`;
    }
    return `<svg viewBox="-104 -104 208 208" role="img" aria-label="Clock: ${time}"><circle r="100" class="paper"/>${marks}
      <path d="M0 8V-46" transform="rotate(${h % 12 * 30 + m / 2})" class="line hour"/><path d="M0 12V-80" transform="rotate(${m * 6})" class="line minute"/><circle r="7" class="ink"/></svg>`;
  }

  // Half of a key: each tooth is a stack of lines to count. The two halves fit together in the middle.
  function keySVG(v) {
    const left = v.half === 'left', x0 = left ? 190 : 40;
    const teeth = v.teeth.map((n, i) => {
      const x = x0 + i * 110;
      return Array.from({ length: n }, (_, k) => `<rect x="${x}" y="${104 + k * 32}" width="64" height="32" class="fill"/>`).join('');
    }).join('');
    const shaft = left ? '<circle cx="78" cy="78" r="58" class="line thick"/><path d="M134 54H500L488 78 500 104H134Z" class="fill"/>'
      : '<path d="M12 54H380V104H12L0 78Z" class="fill"/>';
    return `<svg class="${v.rusty ? 'rusty' : ''}" viewBox="${left ? '10 14 500 260' : '-6 40 396 232'}" role="img" aria-label="${left ? 'Left' : 'Right'} half of a key. Lines on each tooth, from left to right: ${v.teeth.join(', ')}">
      <defs><pattern id="rust" width="13" height="13" patternUnits="userSpaceOnUse"><rect width="13" height="13" fill="#e3c3a4"/><circle cx="3" cy="4" r="1.8" fill="#8a4a1c"/><circle cx="9" cy="10" r="1.3" fill="#8a4a1c"/></pattern></defs>${teeth}${shaft}</svg>`;
  }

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
    // Rows of pictures (names from ICONS) or numbers
    grid(v, box) {
      const cell = c => ICONS[c] ? `<svg viewBox="-32 -32 64 64" role="img" aria-label="${esc(c)}">${ICONS[c]}</svg>` : `<span>${esc(c)}</span>`;
      box.innerHTML = `<div class="grid-view">${v.caption ? `<p>${esc(v.caption)}</p>` : ''}<div class="grid${v.pencil ? ' pencil' : ''}" style="--cols:${v.rows[0].length};--rows:${v.rows.length}">${v.rows.flat().map(c => `<div>${cell(c)}</div>`).join('')}</div></div>`;
    },
    clock(v, box) {
      box.innerHTML = `<div class="clock-view">${clockSVG(v.time)}${v.caption || v.tag ? `<div>${v.caption ? `<p>${esc(v.caption)}</p>` : ''}${v.tag ? `<p class="tag">${esc(v.tag)}</p>` : ''}</div>` : ''}</div>`;
    },
    key(v, box) { box.innerHTML = keySVG(v); },
    news(v, box) {
      box.innerHTML = `<div class="paper-text news"><p>${esc(v.date)}</p><h3>${esc(v.headline)}</h3>${v.text ? `<p>${esc(v.text)}</p>` : ''}</div>`;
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

  root.EscapeViews = { VIEWS, ICONS, words, clockSVG, BLINK, blinkSteps, blinkOn, gaugeAt };
})(typeof window !== 'undefined' ? window : globalThis);
