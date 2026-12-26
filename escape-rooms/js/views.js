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
    circle: '<circle r="20" class="ink"/>', square: '<rect x="-19" y="-19" width="38" height="38" class="ink"/>', triangle: '<path d="M0-22 24 19H-24Z" class="ink"/>',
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

  const icon = name => `<svg viewBox="-32 -32 64 64" role="img" aria-label="${esc(name)}">${ICONS[name]}</svg>`;

  // Boxes from above (one symbol for each stack) or from the side (count the boxes)
  function stacksSVG(v) {
    const n = (v.symbols || v.heights).length, w = 110, x = i => 40 + i * 190, tall = v.heights ? Math.max(...v.heights) * 44 + 20 : 130;
    const body = v.symbols
      ? v.symbols.map((s, i) => `<rect x="${x(i)}" y="10" width="${w}" height="${w}" class="fill"/><g transform="translate(${x(i) + w / 2} 65) scale(1.3)">${ICONS[s]}</g>`)
      : v.heights.map((h, i) => Array.from({ length: h }, (_, k) => `<rect x="${x(i)}" y="${tall - 10 - (k + 1) * 44}" width="${w}" height="44" class="fill"/>`).join(''));
    return `<svg viewBox="0 0 ${n * 190 - 0} ${tall}" role="img" aria-label="Four stacks, from left to right: ${v.symbols ? esc(v.symbols.join(', ')) : v.heights.map(h => h + ' boxes').join(', ')}">${body.join('')}${v.heights ? `<path d="M10 ${tall - 8}H${n * 190 - 10}" class="line thick"/>` : ''}</svg>`;
  }

  // Grid with letters and numbers. walls: draw the walls, S and X. drone: draw the drone and the box.
  function mazeSVG(m, { walls, drone }) {
    const c = 60, name = (x, y) => String.fromCharCode(65 + x) + (y + 1), centre = s => [(s.charCodeAt(0) - 65) * c + c / 2, (Number(s.slice(1)) - 1) * c + c / 2];
    const isOpen = (a, b) => m.open.includes(a + '-' + b) || m.open.includes(b + '-' + a);
    let lines = '', labels = '', w = '';
    for (let x = 0; x < m.cols; x++) labels += `<text class="t" font-size="24" text-anchor="middle" x="${x * c + c / 2}" y="-12">${String.fromCharCode(65 + x)}</text>`;
    for (let y = 0; y < m.rows; y++) labels += `<text class="t" font-size="24" text-anchor="middle" x="-20" y="${y * c + c / 2 + 8}">${y + 1}</text>`;
    for (let x = 0; x < m.cols; x++) for (let y = 0; y < m.rows; y++) {
      lines += `<rect x="${x * c}" y="${y * c}" width="${c}" height="${c}" class="cell"/>`;
      if (walls && x + 1 < m.cols && !isOpen(name(x, y), name(x + 1, y))) w += `M${(x + 1) * c} ${y * c}v${c}`;
      if (walls && y + 1 < m.rows && !isOpen(name(x, y), name(x, y + 1))) w += `M${x * c} ${(y + 1) * c}h${c}`;
    }
    const [sx, sy] = centre(m.start), [gx, gy] = centre(m.goal);
    let things = walls ? `<text class="t" font-size="34" text-anchor="middle" x="${sx}" y="${sy + 12}">S</text><text class="t" font-size="34" text-anchor="middle" x="${gx}" y="${gy + 12}">X</text>`
      : `<rect x="${gx - 17}" y="${gy - 15}" width="34" height="30" class="fill"/><path d="M${gx - 17} ${gy - 4}H${gx + 17}" class="line"/>`;
    if (drone) {
      const [dx, dy] = centre(drone);
      things += `<g transform="translate(${dx} ${dy})"><path d="M-17-14H17M-17 14H17M-11-14V14M11-14V14" class="line"/><circle r="12" class="ink"/></g>`;
    }
    return `<svg class="maze" viewBox="-38 -38 ${m.cols * c + 44} ${m.rows * c + 44}" role="img" aria-label="${walls ? 'Map with walls. S is at ' + m.start + ', X is at ' + m.goal : 'Grid. The drone is at ' + drone + '. The box is at ' + m.goal}">${labels}${lines}
      <path d="M0 0H${m.cols * c}V${m.rows * c}H0Z${w}" class="wall"/>${things}</svg>`;
  }

  // Three strokes: U goes up, D goes down
  const shapeSVG = s => `<svg class="shape" viewBox="0 0 132 48" role="img" aria-label="${s.split('').map(c => c === 'U' ? 'up' : 'down').join(', ')}">${s.split('').map((c, i) => `<path d="M${10 + i * 44} ${c === 'U' ? 40 : 8}l24 ${c === 'U' ? -32 : 32}" class="line thick"/>`).join('')}</svg>`;

  // Two alphabets. Outer letter + n steps back = inner letter
  function wheelSVG(n) {
    let out = '';
    for (let i = 0; i < 26; i++) {
      const a = i * Math.PI / 13, p = r => `x="${(r * Math.sin(a)).toFixed(1)}" y="${(8 - r * Math.cos(a)).toFixed(1)}"`;
      out += `<text class="t" font-size="22" text-anchor="middle" ${p(130)}>${String.fromCharCode(65 + i)}</text><text class="t inner" font-size="20" text-anchor="middle" ${p(98)}>${String.fromCharCode(65 + (i - n + 26) % 26)}</text><path d="M0-148V-84" class="spoke" transform="rotate(${(i + 0.5) * 360 / 26})"/>`;
    }
    return `<svg viewBox="-152 -152 304 304" role="img" aria-label="Letter wheel, turned back ${n}"><circle r="148" class="paper"/><circle r="115" class="fill"/><circle r="83" class="paper"/>${out}</svg>`;
  }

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
  // `ui` = { el, draft, sound }: draft() reads and draft(value) saves what the player did in this view.
  const VIEWS = {
    text(v, box) {
      box.innerHTML = `<div class="paper-text">${v.text.split('\n').map(l => `<p>${esc(l)}</p>`).join('')}</div>`;
    },
    suitcases(v, box) {
      box.innerHTML = `<div class="cases">${v.items.map((s, i) => `<div class="case">${v.numbered ? `<b>${i + 1}</b>` : ''}${suitcaseSVG(s)}</div>`).join('')}</div>`;
    },
    // Rows of pictures (names from ICONS) or numbers
    grid(v, box) {
      const cell = c => ICONS[c] ? icon(c) : `<span>${esc(c)}</span>`;
      box.innerHTML = `<div class="grid-view">${v.caption ? `<p>${esc(v.caption)}</p>` : ''}<div class="grid${v.pencil ? ' pencil' : ''}" style="--cols:${v.rows[0].length};--rows:${v.rows.length}">${v.rows.flat().map(c => `<div>${cell(c)}</div>`).join('')}</div></div>`;
    },
    clock(v, box) {
      box.innerHTML = `<div class="clock-view">${clockSVG(v.time)}${v.caption || v.tag ? `<div>${v.caption ? `<p>${esc(v.caption)}</p>` : ''}${v.tag ? `<p class="tag">${esc(v.tag)}</p>` : ''}</div>` : ''}</div>`;
    },
    stacks(v, box) { box.innerHTML = `<div class="stacks"><p>${esc(v.caption)}</p>${stacksSVG(v)}</div>`; },
    maze(v, box) { box.innerHTML = mazeSVG(v.maze, { walls: true }); },
    shapes(v, box) {
      box.innerHTML = `<div class="shapes">${Object.keys(v.items).map(n => `<div><b>${esc(n)}</b>${shapeSVG(v.items[n])}</div>`).join('')}</div>`;
    },
    // Messages inside rings of light. gap = degrees where the ring is broken
    rings(v, box) {
      const C = 2 * Math.PI * 94, GAP = 13;
      box.innerHTML = `<div class="rings">${v.items.map(r => `<div class="ring${v.dark ? ' dark' : ''}"><svg viewBox="0 0 200 200" role="img" aria-label="${v.dark ? 'Dark ring' : r.gap === undefined ? 'Ring of light' : 'Ring of light with a small gap'}"><circle cx="100" cy="100" r="94" class="light-edge"${dash(r)}/><circle cx="100" cy="100" r="94" class="light"${dash(r)}/></svg><p>${esc(r.text)}</p></div>`).join('')}</div>`;
      function dash(r) { return r.gap === undefined ? '' : ` stroke-dasharray="${(C - GAP).toFixed(1)} ${GAP}" transform="rotate(${r.gap} 100 100)"`; }
    },
    // Sounds to play, each with its shape for players who cannot hear it
    radio(v, box, object, ui) {
      const rows = v.calls.map((c, i) => {
        const shape = ui.el('span', { class: 'radio-shape' });
        const show = ui.el('button', { class: 'btn', type: 'button', onclick() { shape.innerHTML = shapeSVG(c.shape); } }, v.shapeLabel);
        shape.append(show);
        return ui.el('div', { class: 'radio-row' }, ui.el('b', {}, `${i + 1}.  ${c.depth}`),
          ui.el('button', { class: 'btn btn-main', type: 'button', onclick: () => ui.sound.call(c.shape) }, '▶ ' + v.playLabel), shape);
      });
      box.append(ui.el('div', { class: 'radio' }, rows, ui.el('p', { class: 'radio-message' }, v.message)));
    },
    wheel(v, box, object, ui) {
      let n = ui.draft() || 0;
      const face = ui.el('div', { class: 'wheel-face' }), turned = ui.el('p', { class: 'wheel-n', role: 'status' });
      const turn = d => { n = (n + d + 26) % 26; ui.draft(n); draw(); };
      function draw() { face.innerHTML = wheelSVG(n); turned.textContent = 'Turned back: ' + n; }
      draw();
      box.append(ui.el('div', { class: 'wheel' }, face, ui.el('div', {}, ui.el('p', { class: 'tag' }, v.note), ui.el('p', {}, v.help), turned,
        ui.el('div', { class: 'row' }, ui.el('button', { class: 'btn', type: 'button', onclick: () => turn(1) }, '↺ ' + v.back),
          ui.el('button', { class: 'btn', type: 'button', onclick: () => turn(-1) }, '↻ ' + v.forward)))));
    },
    plan(v, box) {
      const way = ([a, b, n]) => { const [x1, y1] = v.rooms[a], [x2, y2] = v.rooms[b]; return { line: `<path d="M${x1} ${y1}L${x2} ${y2}" class="rail"/>`, n: `<circle cx="${(x1 + x2) / 2}" cy="${(y1 + y2) / 2}" r="21" class="paper"/><text class="t" font-size="28" text-anchor="middle" x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 + 10}">${n}</text>` }; };
      const ways = v.ways.map(way);
      const rooms = Object.keys(v.rooms).map(r => { const [x, y] = v.rooms[r], w = r.length * 17 + 30; return `<rect x="${x - w / 2}" y="${y - 25}" width="${w}" height="50" rx="8" class="fill"/><text class="t" font-size="28" text-anchor="middle" x="${x}" y="${y + 10}">${esc(r)}</text>`; });
      box.innerHTML = `<div class="stacks"><p>${esc(v.caption)}</p><svg viewBox="20 12 870 436" role="img" aria-label="${esc(v.caption)}. ${esc(v.ways.map(w => `${w[0]} to ${w[1]}: ${w[2]}`).join('. '))}">${ways.map(w => w.line).join('')}${ways.map(w => w.n).join('')}${rooms.join('')}</svg></div>`;
    },
    // Two buttons: one shows a code for the partner, the other starts an alarm and both must rest
    release(v, box, object, ui) {
      const now = () => Math.max(0, Math.min(v.restSeconds * 1000, ((ui.draft() || {}).until || 0) - Date.now()));
      const keep = change => ui.draft(Object.assign({}, ui.draft(), change));
      const mine = ui.el('button', { class: 'btn release', type: 'button', onclick() { keep({ until: Date.now() + v.restSeconds * 1000 }); ui.sound.alarm(); draw(); } }, v.mine);
      const friend = ui.el('button', { class: 'btn release', type: 'button', onclick() { keep({ code: true }); draw(); } }, v.friend);
      const alarm = ui.el('p', { class: 'alarm', role: 'alert' }), secs = ui.el('span', { 'aria-hidden': 'true' }), code = ui.el('p', { class: 'code', role: 'status' });
      box.append(ui.el('div', { class: 'release-box' }, ui.el('div', { class: 'release-row' }, mine, friend), alarm, code));
      let last = -1;
      function draw() {
        const left = Math.ceil(now() / 1000);
        if (left !== last) {
          mine.disabled = friend.disabled = left > 0;
          if (left > 0 && last <= 0) alarm.textContent = v.alarm;
          if (left > 0) { secs.textContent = ': ' + left; alarm.append(secs); }
          alarm.hidden = !left;
          last = left;
        }
        const text = (ui.draft() || {}).code ? v.read + ' ' : '';
        if (text && !code.textContent) code.append(text, ui.el('b', {}, v.code));
      }
      return draw;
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

  root.EscapeViews = { VIEWS, ICONS, icon, words, clockSVG, mazeSVG, BLINK, blinkSteps, blinkOn, gaugeAt };
})(typeof window !== 'undefined' ? window : globalThis);
