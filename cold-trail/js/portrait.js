// Suspect portraits drawn in code: flat shapes with one hard light from the left, like a file photo.
// Hair colour and accessory come from suspects.json; the rest (hair cut, skin, coat, face) is below, by suspect id.
const HAIR = { black: ['#1d1c22', '#3a3946'], blond: ['#c99a3f', '#e6c274'], red: ['#9c3a1d', '#c95f33'], silver: ['#a9b0b5', '#d6dbdd'] };
const SKIN = ['#f0cdb0', '#dfae86', '#c08a5e', '#8d5b3b', '#5f3b28'];
//        [skin, hair cut, beard, coat, face width, brow tilt, mouth]
const LOOK = {
  1: [1, 'slick', 'goatee', '#39424a', 38, 3, 0], 2: [2, 'long', '', '#5b3240', 36, -2, 2], 3: [0, 'side', 'full', '#2f4a50', 41, 1, 0],
  4: [0, 'bob', '', '#4b5a48', 36, -1, 1], 5: [4, 'curls', '', '#5a4a34', 40, 2, 1], 6: [1, 'bun', '', '#433a55', 36, 3, -1],
  7: [3, 'side', 'moustache', '#54402f', 41, 1, 1], 8: [1, 'pony', '', '#35505a', 36, 0, 1], 9: [0, 'slick', 'moustache', '#4d2f33', 39, 4, 2],
  10: [1, 'crop', '', '#3b4652', 39, 0, 0], 11: [0, 'long', '', '#5a3a3a', 36, 2, -1], 12: [0, 'curls', 'full', '#3e4a3a', 41, -2, 2],
  13: [2, 'long', '', '#35404f', 37, 1, 0], 14: [3, 'crop', 'goatee', '#5a5038', 40, 2, 1], 15: [0, 'curls', '', '#4a3550', 37, -1, 2],
  16: [0, 'side', '', '#41505c', 38, 3, -1], 17: [3, 'bun', '', '#54443a', 36, 0, 0], 18: [1, 'crop', 'full', '#2f4358', 42, 1, 0],
  19: [3, 'bob', '', '#5c4437', 37, 2, 1], 20: [2, 'slick', '', '#3a3f4a', 40, 0, 2],
};
const back = {
  long: 'M72 118c-4-62 22-86 48-86s52 24 48 86l8 92H64z',
  bob: 'M74 120c-4-58 20-86 46-86s50 28 46 86l4 46h-26l-48 0H70z',
  pony: 'M150 70c44-6 50 60 34 118-4 10-14 6-14-4 4-44 0-70-22-82z',
  bun: 'M120 8a21 21 0 1 1-.1 0z',
  curls: 'M66 104c-14-18 0-38 12-40 0-22 24-32 38-24 14-12 40-2 42 18 18 4 24 28 12 44 8 14 0 30-10 32H78c-14-4-20-18-12-30z',
};
const front = w => ({
  slick: `M${120 - w} 112c-6-50 14-70 ${w}-70s${w + 6} 20 ${w} 70c-4-24-10-38-20-44-14 6-38 4-52-2-8 8-16 24-18 46z`,
  side: `M${119 - w} 114c-8-46 8-74 40-74 34 0 ${w + 10} 24 ${w + 1} 74-4-18-8-26-14-34-24 4-46-4-56-12 0 12-8 26-14 46z`,
  crop: `M${120 - w} 104c-4-44 14-62 ${w}-62s${w + 4} 18 ${w} 62c-4-12-8-20-14-26H${134 - w}c-6 6-10 14-14 26z`,
  long: `M${118 - w} 128c-6-56 10-88 42-88s50 32 ${w + 2} 88c-2-34-14-52-34-62-10 16-32 28-44 62z`,
  bob: `M${118 - w} 126c-6-54 12-86 42-86s48 32 ${w + 2} 86c-4-22-8-32-12-38H${132 - w}c-6 8-10 18-14 38z`,
  pony: `M${120 - w} 112c-6-48 12-72 ${w}-72s${w + 6} 24 ${w} 72c-6-26-20-40-40-44-18 6-30 18-36 44z`,
  bun: `M${120 - w} 112c-6-50 12-74 ${w}-74s${w + 6} 24 ${w} 74c-6-28-20-42-38-46-20 4-32 18-38 46z`,
  curls: `M${118 - w} 110c-10-10-6-26 4-30-2-16 14-26 24-20 8-10 26-10 32 0 14-4 26 8 22 20 10 6 12 20 2 30-4-12-10-20-18-24-8 6-18 6-24 0-8 6-18 6-24 2-10 4-14 10-18 22z`,
});
let uid = 0;

export function portrait(s, cls = 'portrait', photo = null) {
  if (photo) return `<img class="${cls}" src="${photo}" alt="Portrait of ${s.name}">`;
  const [skin, cut, beard, coat, w, tilt, mouth] = LOOK[s.id] || LOOK[1];
  const [h, hl] = HAIR[s.hair], sk = SKIN[skin], id = `p${uid++}`;
  const face = `M${120 - w} 104c0-38 ${w - 10}-56 ${w}-56s${w} 18 ${w} 56c0 34-${w - 22} 72-${w} 72s-${w}-38-${w}-72z`;
  const ink = '#17181c', acc = s.accessory;
  const eye = x => `<path d="M${x - 9} 113q9-8 18 0q-9 6-18 0z" fill="#f4efe6"/><circle cx="${x + 1}" cy="112" r="3.6" fill="${ink}"/><path d="M${x - 10} 112q10-9 20 0" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>`;
  return `<svg class="${cls}" viewBox="0 0 240 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Portrait of ${s.name}">
  <defs><clipPath id="${id}f"><path d="${face}"/></clipPath><clipPath id="${id}b"><path d="M22 300c2-62 30-88 72-96h52c42 8 70 34 72 96z"/></clipPath></defs>
  <rect width="240" height="300" fill="#2a3a40"/><path d="M0 0h150L60 300H0z" fill="#35484f"/>
  ${back[cut] ? `<path d="${back[cut]}" fill="${h}"/>` : ''}
  <path d="M22 300c2-62 30-88 72-96h52c42 8 70 34 72 96z" fill="${coat}"/>
  <path d="M94 204l26 40 26-40v-46H94z" fill="${sk}"/><path d="M100 160q20 26 42 8l4 36-26 40-6-10q16-30-14-74z" fill="#000" opacity=".25"/>
  <path d="M94 200l-20 14 34 66 12-34zM146 200l20 14-34 66-12-34z" fill="${coat}" stroke="#000" stroke-opacity=".35" stroke-width="3" stroke-linejoin="round"/>
  <rect x="120" y="196" width="110" height="110" fill="#000" opacity=".22" clip-path="url(#${id}b)"/>
  <path d="M${122 - w} 102c-12-4-14 22 1 28zM${118 + w} 102c12-4 14 22-1 28z" fill="${sk}"/>
  <path d="${face}" fill="${sk}"/>
  <g clip-path="url(#${id}f)">
    ${beard === 'full' ? `<path d="M${118 - w} 124c8 14 16 18 26 16 8-6 24-6 32 0 10 2 18-2 ${w - 12}-16v60H${118 - w}z" fill="${h}"/>` : ''}
    ${beard === 'goatee' ? `<path d="M104 152q16 6 32 0v30h-32z" fill="${h}"/>` : ''}
    <path d="M124 40c10 40-2 60 6 74 6 10-4 14-8 18 6 18 0 30-6 50h60V40z" fill="#000" opacity=".2"/>
  </g>
  ${eye(103)}${eye(138)}
  <path d="M91 ${101 + tilt / 2}q12-7 23 ${tilt / 2}M127 ${101 + tilt / 2}q12-7 23 ${-tilt / 2}" fill="none" stroke="${s.hair === 'blond' || s.hair === 'silver' ? h : ink}" stroke-width="4.4" stroke-linecap="round"/>
  <path d="M121 112q-1 14-7 21 5 4 12 1" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  ${beard === 'moustache' || beard === 'full' ? `<path d="M100 146q10-12 21-6 11-6 21 6-12 0-21-2-9 2-21 2z" fill="${h}"/>` : ''}
  <path d="M107 ${150 - mouth / 2}q14 ${4 + mouth * 2} 28 ${-mouth}" fill="none" stroke="${beard === 'full' ? '#f0d9c8' : '#6d2f2c'}" stroke-width="3" stroke-linecap="round"/>
  <path d="${front(w)[cut]}" fill="${h}"/><path d="M${132 - w} 74q14-24 40-25" fill="none" stroke="${hl}" stroke-width="5" stroke-linecap="round" opacity=".8"/>
  ${acc === 'glasses' ? '<g fill="#dfeef0" fill-opacity=".18" stroke="#d9b45a" stroke-width="3.6"><circle cx="103" cy="113" r="16"/><circle cx="139" cy="113" r="16"/><path d="M119 111q2-3 4 0M87 110l-8-3M155 110l8-3" fill="none"/></g>' : ''}
  ${acc === 'scarf' ? '<path d="M84 190q36 26 72 0l8 22q-44 28-88 0z" fill="#b8432f"/><path d="M104 214l-14 74 26 4 10-70z" fill="#a23926"/><path d="M84 190q36 26 72 0M80 204q40 28 80 2M100 236l22 4M96 258l22 4" fill="none" stroke="#e9b98e" stroke-width="3"/>' : ''}
  ${acc === 'watch' ? '<path d="M96 262q26 26 58-4" fill="none" stroke="#d9b45a" stroke-width="3.4" stroke-dasharray="5 3"/><circle cx="160" cy="262" r="19" fill="#d9b45a"/><circle cx="160" cy="262" r="14" fill="#f3ead4"/><path d="M160 253v9l6 5" fill="none" stroke="#17181c" stroke-width="2.6" stroke-linecap="round"/><rect x="156" y="237" width="8" height="8" rx="2" fill="#d9b45a"/>' : ''}
  ${acc === 'gloves' ? '<g fill="#6b3f22" stroke="#2b180c" stroke-width="3" stroke-linejoin="round"><path d="M40 300l22-52c4-10 12-14 20-12l30 6c8 2 8 12 0 13l-14 1 24 5c8 2 6 13-2 12l-22-3 14 7c6 4 2 12-5 10l-25-8-12 21z"/><path d="M200 300l-22-52c-4-10-12-14-20-12l-22 5c-8 2-8 12 0 13l8 1-14 6c-8 3-5 13 3 12l16-3-8 8c-5 5 0 12 6 9l19-10 12 23z"/></g>' : ''}
</svg>`;
}
