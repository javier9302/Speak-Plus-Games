// Everything drawn in code: flags, famous things without an emoji, the "man/woman" picture,
// and placeholder suspects (front and back, 400×400) until the real PNGs are in assets/suspects/.
// Close-ups are the same picture with a smaller viewBox (the crop boxes in suspects.json).

const INK = '#222';
const star = (cx, cy, r, fill, points = 5, inner = 0.45) => {
  const p = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / points, rr = i % 2 ? r * inner : r;
    p.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return `<polygon points="${p.join(' ')}" fill="${fill}"/>`;
};
const hBands = cols => cols.map((c, i) => `<rect y="${(40 / cols.length) * i}" width="60" height="${40 / cols.length + 0.2}" fill="${c}"/>`).join('');
const vBands = cols => cols.map((c, i) => `<rect x="${(60 / cols.length) * i}" width="${60 / cols.length + 0.2}" height="40" fill="${c}"/>`).join('');
const union = (w, h) => `<svg width="${w}" height="${h}" viewBox="0 0 60 40" preserveAspectRatio="none"><rect width="60" height="40" fill="#012169"/>
  <path d="M0 0L60 40M60 0L0 40" stroke="#fff" stroke-width="8"/><path d="M0 0L60 40M60 0L0 40" stroke="#C8102E" stroke-width="3"/>
  <path d="M30 0V40M0 20H60" stroke="#fff" stroke-width="12"/><path d="M30 0V40M0 20H60" stroke="#C8102E" stroke-width="7"/></svg>`;

const FLAGS = {
  japan: `<rect width="60" height="40" fill="#fff"/><circle cx="30" cy="20" r="12" fill="#BC002D"/>`,
  canada: `${vBands(['#D52B1E', '#fff', '#fff', '#D52B1E'])}<path fill="#D52B1E" d="M30 8l2.5 5 3-1.5-1 7 4-4 1 2.5 4-1-2 5 2 1-7 5 .5 3h-7l.5-3-7-5 2-1-2-5 4 1 1-2.5 4 4-1-7 3 1.5z"/><rect x="29.3" y="30" width="1.4" height="5" fill="#D52B1E"/>`,
  usa: `${Array.from({ length: 13 }, (_, i) => `<rect y="${(i * 40) / 13}" width="60" height="${40 / 13 + 0.1}" fill="${i % 2 ? '#fff' : '#B22234'}"/>`).join('')}
    <rect width="26" height="21.5" fill="#3C3B6E"/>${Array.from({ length: 20 }, (_, i) => `<circle cx="${3 + (i % 5) * 5}" cy="${3 + Math.floor(i / 5) * 5}" r="1.1" fill="#fff"/>`).join('')}`,
  uk: `<rect width="60" height="40" fill="#012169"/><path d="M0 0L60 40M60 0L0 40" stroke="#fff" stroke-width="8"/><path d="M0 0L60 40M60 0L0 40" stroke="#C8102E" stroke-width="3"/>
    <path d="M30 0V40M0 20H60" stroke="#fff" stroke-width="12"/><path d="M30 0V40M0 20H60" stroke="#C8102E" stroke-width="7"/>`,
  france: vBands(['#0055A4', '#fff', '#EF4135']),
  australia: `<rect width="60" height="40" fill="#012169"/><g>${union(30, 20).replace(/^<svg/, '<svg x="0" y="0"')}</g>${star(15, 30, 5, '#fff', 7)}
    ${star(45, 9, 2.6, '#fff', 7)}${star(52, 18, 2.6, '#fff', 7)}${star(38, 21, 2.6, '#fff', 7)}${star(45, 33, 2.6, '#fff', 7)}`,
  italy: vBands(['#009246', '#fff', '#CE2B37']),
  mexico: `${vBands(['#006847', '#fff', '#CE1126'])}<circle cx="30" cy="20" r="5" fill="#8C5A2B"/><path d="M25 23q5 4 10 0" stroke="#006847" stroke-width="1.4" fill="none"/>`,
  brazil: `<rect width="60" height="40" fill="#009C3B"/><path d="M30 4 56 20 30 36 4 20z" fill="#FFDF00"/><circle cx="30" cy="20" r="9" fill="#002776"/><path d="M21.5 18q8.5-3 17 2" stroke="#fff" stroke-width="1.5" fill="none"/>`,
  colombia: `<rect width="60" height="20" fill="#FCD116"/><rect y="20" width="60" height="10" fill="#003893"/><rect y="30" width="60" height="10" fill="#CE1126"/>`,
  china: `<rect width="60" height="40" fill="#EE1C25"/>${star(10, 10, 6, '#FFFF00')}${star(20, 4, 2, '#FFFF00')}${star(24, 8, 2, '#FFFF00')}${star(24, 13, 2, '#FFFF00')}${star(20, 17, 2, '#FFFF00')}`,
  india: `${hBands(['#FF9933', '#fff', '#138808'])}<circle cx="30" cy="20" r="5" fill="none" stroke="#000080" stroke-width="1.2"/><circle cx="30" cy="20" r="1" fill="#000080"/>`,
  egypt: `${hBands(['#CE1126', '#fff', '#000'])}<path d="M30 15.5l3 3-1 4h-4l-1-4z" fill="#C09300"/>`,
  kenya: `${hBands(['#000', '#BB0000', '#006600'])}<rect y="12.3" width="60" height="2" fill="#fff"/><rect y="25.7" width="60" height="2" fill="#fff"/>
    <ellipse cx="30" cy="20" rx="5" ry="10" fill="#BB0000" stroke="#000" stroke-width="1"/><ellipse cx="30" cy="20" rx="2" ry="6" fill="#000"/>`,
};

export function flag(id, cls = 'flag') {
  return `<svg class="${cls}" viewBox="0 0 60 40" role="img" aria-label="flag"><g>${FLAGS[id] || '<rect width="60" height="40" fill="#ccc"/>'}</g>
    <rect width="60" height="40" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="1"/></svg>`;
}

const THINGS = {
  bus: `<rect x="10" y="18" width="80" height="62" rx="8" fill="#D62828" stroke="${INK}" stroke-width="3"/>
    ${[18, 36, 54, 72].map(x => `<rect x="${x}" y="26" width="12" height="14" rx="2" fill="#CDE7FF" stroke="${INK}" stroke-width="2"/><rect x="${x}" y="50" width="12" height="14" rx="2" fill="#CDE7FF" stroke="${INK}" stroke-width="2"/>`).join('')}
    <rect x="10" y="44" width="80" height="2.5" fill="${INK}"/><circle cx="28" cy="82" r="8" fill="${INK}"/><circle cx="72" cy="82" r="8" fill="${INK}"/>`,
  eiffel: `<path d="M50 6 47 26h6zM44 30h12l6 22H38zM34 56h32l14 36H66q-5-18-16-18t-16 18H20z" fill="#8B5E3C" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M42 30h16M36 56h28" stroke="${INK}" stroke-width="3"/>`,
  pyramid: `<path d="M8 86 50 18 92 86z" fill="#E9C46A" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M22 64h56M33 46h34M50 18v68" stroke="#B08A3E" stroke-width="2"/><circle cx="82" cy="18" r="9" fill="#FFC83D"/>`,
};

// "🍕" → emoji; "svg:bus" → drawing
export function pic(p, cls = 'pic') {
  if (p?.startsWith('svg:')) return `<svg class="${cls} pic-svg" viewBox="0 0 100 100" role="img">${THINGS[p.slice(4)] || ''}</svg>`;
  return `<span class="${cls}">${p || ''}</span>`;
}

// Easy "he/she" clue: a plain grey person.
export function person(gender, cls = 'person') {
  const hair = gender === 'she'
    ? '<path d="M28 52q-4-38 22-38t22 38v26H28z" fill="#8A93A6"/>'
    : '<path d="M30 40q0-24 20-24t20 24q-8-10-20-10t-20 10z" fill="#8A93A6"/>';
  return `<svg class="${cls}" viewBox="0 0 100 100" role="img" aria-label="${gender === 'she' ? 'a woman' : 'a man'}">${gender === 'she' ? hair : ''}
    <path d="M18 100q2-34 32-34t32 34z" fill="#B7BECC"/><circle cx="50" cy="42" r="19" fill="#CDD3DE"/>${gender === 'she' ? '' : hair}</svg>`;
}

// A T-shirt in a colour (Easy shirt clue, second way).
export function shirtIcon(hex, cls = 'pic-svg') {
  return `<svg class="${cls}" viewBox="0 0 100 100"><path d="M34 14h10q6 8 12 0h10l22 16-10 16-8-6v48H30V40l-8 6-10-16z" fill="${hex}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/></svg>`;
}

// ---------- suspects ----------
const SKIN = '#F2C29B';
const HAT = { cap: '#33407A', hat: '#6B4428' };
let cuts = 0;
const real = new Map(); // "assets/suspects/01-front.png" → true when the file loads

// Find out once which real pictures exist (missing ones are drawn).
// Only when suspects.json says "pictures": true, so a tablet without them logs no errors.
export function probeSuspects(list, on = true) {
  if (!on) return Promise.resolve();
  const urls = list.flatMap(s => [s.front, s.back]);
  return Promise.all(urls.map(u => new Promise(ok => {
    const img = new Image();
    img.onload = () => { real.set(u, true); ok(); };
    img.onerror = () => ok();
    img.src = u;
  })));
}

function body(s, C, side) {
  const hair = C.hair[s.hair], shirt = C.shirt[s.shirt];
  const o = `stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
  const arm = (x1, y1, x2, y2) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${INK}" stroke-width="32" stroke-linecap="round"/><path d="M${x1} ${y1}L${x2} ${y2}" stroke="${SKIN}" stroke-width="24" stroke-linecap="round"/>`;
  const sleeve = (x1, y1, x2, y2) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${INK}" stroke-width="40" stroke-linecap="round"/><path d="M${x1} ${y1}L${x2} ${y2}" stroke="${shirt}" stroke-width="32" stroke-linecap="round"/>`;
  const longBack = `<rect x="145" y="55" width="110" height="${side === 'back' ? 160 : 150}" rx="50" fill="${hair}" ${o}/>`;
  let g = '';
  // legs
  g += `<rect x="160" y="322" width="36" height="80" fill="#3B5A8C" ${o}/><rect x="204" y="322" width="36" height="80" fill="#3B5A8C" ${o}/>`;
  if (s.length === 'long' && side === 'front') g += longBack;
  // arms, hands
  g += arm(146, 182, 108, 300) + arm(254, 182, 292, 300);
  g += `<circle cx="104" cy="310" r="16" fill="${SKIN}" ${o}/><circle cx="296" cy="310" r="16" fill="${SKIN}" ${o}/>`;
  g += sleeve(150, 180, 136, 214) + sleeve(250, 180, 264, 214);
  // neck, torso
  g += `<rect x="186" y="136" width="28" height="30" fill="${SKIN}" ${o}/>`;
  g += `<path d="M140 178q0-18 22-20h76q22 2 22 20l2 152H138z" fill="${shirt}" ${o}/>`;
  if (side === 'front') g += `<path d="M184 158q16 18 32 0" fill="none" ${o}/>`;
  // head and ears
  g += `<circle cx="152" cy="106" r="10" fill="${SKIN}" ${o}/><circle cx="248" cy="106" r="10" fill="${SKIN}" ${o}/>`;
  g += `<circle cx="200" cy="104" r="48" fill="${SKIN}" ${o}/>`;
  if (side === 'front') {
    g += `<circle cx="183" cy="100" r="5" fill="${INK}"/><circle cx="217" cy="100" r="5" fill="${INK}"/>`;
    g += `<path d="M186 131q14 10 28 0" fill="none" ${o}/>`;
    g += s.length === 'long'
      ? `<path d="M152 104q-2-52 48-52t48 52q-14-24-48-26-34 2-48 26z" fill="${hair}" ${o}/>`
      : `<path d="M153 100q0-48 47-48t47 48q-12-20-47-20t-47 20z" fill="${hair}" ${o}/>`;
  } else {
    g += s.length === 'long' ? longBack : `<path d="M152 108q-2-56 48-56t48 56q0 22-10 30H162q-10-8-10-30z" fill="${hair}" ${o}/>`;
  }
  // marks (some only show from the front, the backpack mostly from the back)
  const M = {
    star: () => side === 'front' ? star(119, 262, 12, '#1F3A93') : '',
    heart: () => side === 'front' ? `<path d="M119 272l-11-11a6.5 6.5 0 0 1 11-7 6.5 6.5 0 0 1 11 7z" fill="#D62839"/>` : '',
    earrings: () => side === 'front' ? `<circle cx="152" cy="126" r="9" fill="none" stroke="#E0A800" stroke-width="5"/><circle cx="248" cy="126" r="9" fill="none" stroke="#E0A800" stroke-width="5"/>` : '',
    earring: () => side === 'front' ? `<circle cx="152" cy="125" r="6" fill="none" stroke="#E0A800" stroke-width="4"/>` : '',
    scar: () => side === 'front' ? `<path d="M226 120l12 14M228 128l5-3M232 133l5-3" stroke="#B5524B" stroke-width="3" stroke-linecap="round"/>` : '',
    flower: () => side === 'front' ? `${[0, 72, 144, 216, 288].map(a => `<circle cx="${104 + 6 * Math.cos(a * Math.PI / 180)}" cy="${310 + 6 * Math.sin(a * Math.PI / 180)}" r="4" fill="#E83F8E"/>`).join('')}<circle cx="104" cy="310" r="3" fill="#FFC83D"/>` : '',
    beard: () => side === 'front' ? `<path d="M156 112q2 46 44 46t44-46q-12 26-44 26t-44-26z" fill="${hair}" ${o}/><path d="M188 132q12 6 24 0" stroke="${INK}" stroke-width="3" fill="none"/>` : '',
    backpack: () => side === 'front'
      ? `<rect x="150" y="160" width="12" height="90" rx="5" fill="#6B4E2E" ${o}/><rect x="238" y="160" width="12" height="90" rx="5" fill="#6B4E2E" ${o}/>`
      : `<rect x="158" y="196" width="84" height="100" rx="16" fill="#8A6239" ${o}/><rect x="170" y="240" width="60" height="34" rx="8" fill="#6B4E2E" ${o}/>`,
    bowtie: () => side === 'front' ? `<path d="M200 170l-20-10v20zM200 170l20-10v20z" fill="#C2185B" ${o}/><circle cx="200" cy="170" r="5" fill="#C2185B" ${o}/>` : '',
    freckles: () => side === 'front' ? [[168, 118], [176, 122], [164, 124], [232, 118], [224, 122], [236, 124]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4" fill="#A0522D"/>`).join('') : '',
    moustache: () => side === 'front' ? `<path d="M200 120q-10-6-18 2 6 6 18 0 12 6 18 0-8-8-18-2z" fill="${hair}" ${o}/>` : '',
    scarf: () => {
      const stripes = [0, 1, 2, 3, 4].map(i => `<rect x="${172 + i * 12}" y="150" width="6" height="22" fill="#fff"/>`).join('');
      // front only: from the back it would show in the hair close-up
      return side === 'front'
        ? `<rect x="168" y="150" width="64" height="22" rx="10" fill="#7B2CBF" ${o}/>${stripes}<rect x="232" y="160" width="16" height="54" rx="5" fill="#7B2CBF" ${o}/><rect x="232" y="178" width="16" height="6" fill="#fff"/><rect x="232" y="196" width="16" height="6" fill="#fff"/>`
        : '';
    },
  };
  g += M[s.mark]?.() || '';
  if (side === 'front' && s.glasses) g += `<g fill="rgba(255,255,255,.35)" ${o}><circle cx="183" cy="100" r="14"/><circle cx="217" cy="100" r="14"/></g><path d="M197 100h6M169 98l-16-4M231 98l16-4" ${o}/>`;
  if (s.hat === 'cap') g += `<path d="M152 84q0-48 48-48t48 48z" fill="${HAT.cap}" ${o}/><path d="M244 84h44q4 0 2 6l-4 2h-42z" fill="${HAT.cap}" ${o}/><circle cx="200" cy="38" r="5" fill="${HAT.cap}" ${o}/>`;
  if (s.hat === 'hat') g += `<rect x="160" y="22" width="80" height="48" rx="8" fill="${HAT.hat}" ${o}/><rect x="160" y="54" width="80" height="10" fill="#E9C46A"/><ellipse cx="200" cy="70" rx="72" ry="11" fill="${HAT.hat}" ${o}/>`;
  return g;
}

// A suspect picture. side: 'front' | 'back'; crop: [x, y, w, h] fractions, or null for the whole picture.
export function suspect(s, D, { side = 'front', crop = null, cls = 'suspect' } = {}) {
  const url = side === 'front' ? s.front : s.back;
  const box = crop ? crop.map(v => v * 400) : [0, 0, 400, 400];
  let inner = real.get(url) ? `<image href="${url}" width="400" height="400"/>` : body(s, D.suspects.colours, side);
  // A close-up shows only its box: nothing outside it may leak into the empty sides.
  if (crop) {
    const id = 'cut' + (++cuts);
    inner = `<clipPath id="${id}"><rect x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}"/></clipPath><g clip-path="url(#${id})">${inner}</g>`;
  }
  return `<svg class="${cls}" viewBox="${box.join(' ')}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${crop ? 'close-up' : s.name}">${inner}</svg>`;
}
