// Printable transcript of one chat (an HTML page that prints cleanly to PDF).
//
// PRINT RULE (the teacher prints in black and white to save ink):
// no filled background colours anywhere. Only lines, borders and coloured text.
// The two roles also differ in shape (solid line vs dashed line, left vs right),
// so they are easy to tell apart on a black-and-white page.

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const pad = (n) => String(n).padStart(2, '0');
export const dateText = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const timeText = (ts) => {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** File name for a chat, e.g. "2026-12-19_Line-1_PIN4821.html" (or "..._part2" after a reset). */
export function transcriptFileName(snap) {
  const slug = snap.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'room';
  const part = snap.session > 1 ? `_part${snap.session}` : '';
  return `${dateText(snap.startedAt)}_${slug}_PIN${snap.pin}${part}.html`;
}

function card(title, rows) {
  const body = rows
    .filter(([, v]) => v && (!Array.isArray(v) || v.length))
    .map(([k, v]) =>
      Array.isArray(v)
        ? `<p class="k">${esc(k)}</p><ul>${v.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
        : `<p><span class="k">${esc(k)}</span> ${esc(v)}</p>`,
    )
    .join('');
  return `<section class="card"><h3>${esc(title)}</h3>${body}</section>`;
}

/**
 * @param {object} snap   Classroom.snapshot(room)
 * @param {object} brand  config.brand (schoolName, appTitle, colors)
 * @param {string|null} logoDataUri  the logo, built into the file so it works offline
 */
export function renderTranscript(snap, brand, logoDataUri) {
  const c = brand.colors;
  const agent = snap.agentName || '(nobody)';
  const customer = snap.customerName || 'Teacher';
  const sc = snap.scenario;

  const rows = snap.messages
    .map((m) => {
      const who = m.role === 'agent' ? `Agent · ${esc(m.name)}` : `Customer · ${esc(m.name)}`;
      return `<div class="msg ${m.role}">
  <div class="meta"><span class="who">${who}</span><span class="time">${timeText(m.ts)}</span></div>
  <div class="text">${esc(m.text)}</div>
</div>`;
    })
    .join('\n');

  const cards = sc
    ? `<h2>Scenario cards</h2>
<div class="cards">
${card(`Customer card`, [
  ['Who you are:', sc.customer?.who],
  ['Your problem:', sc.customer?.problem],
  ['What you want:', sc.customer?.want],
  ['Halfway through:', sc.customer?.complication],
])}
${card(`Agent card · ${sc.agent?.company || ''}`, [
  ['', sc.agent?.about],
  ['Policies', sc.agent?.policies],
  ['Useful phrases', sc.agent?.phrases],
])}
</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(brand.schoolName)} · ${esc(snap.name)} · ${dateText(snap.startedAt)}</title>
<style>
  /* No background fills: lines, borders and coloured text only (saves ink). */
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Lexend, "Helvetica Neue", Arial, "Hiragino Sans", "Yu Gothic", sans-serif;
         color: #111; background: none; margin: 0 auto; max-width: 760px; padding: 24px; line-height: 1.45; font-size: 11.5pt; }
  header { display: flex; align-items: center; gap: 16px; border-bottom: 2px solid ${c.primary}; padding-bottom: 10px; }
  header img { height: 44px; }
  header .school { font-weight: 700; font-size: 18pt; color: ${c.primary}; }
  header .doc { color: #444; }
  table.info { width: 100%; border-collapse: collapse; margin: 14px 0 18px; }
  table.info th, table.info td { border: 1px solid #999; padding: 5px 8px; text-align: left; vertical-align: top; }
  table.info th { width: 26%; color: ${c.primary}; font-weight: 600; }
  h2 { font-size: 13pt; color: ${c.primary}; border-bottom: 1px solid #999; padding-bottom: 3px; margin: 22px 0 10px; }
  .msg { margin: 8px 0; padding: 4px 10px; max-width: 82%; break-inside: avoid; }
  .msg.agent { border-left: 3px solid ${c.primary}; }
  .msg.customer { border-right: 3px dashed ${c.accent}; margin-left: auto; text-align: right; }
  .meta { font-size: 9pt; display: flex; gap: 10px; justify-content: space-between; }
  .msg.customer .meta { flex-direction: row-reverse; justify-content: flex-start; }
  .msg.agent .who { color: ${c.primary}; font-weight: 700; }
  .msg.customer .who { color: #a3261b; font-weight: 700; } /* darker than the brand red: readable small text */
  .time { color: #555; }
  .text { white-space: pre-wrap; word-wrap: break-word; }
  .empty { color: #555; font-style: italic; }
  .cards { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .card { border: 1px solid #999; border-radius: 6px; padding: 8px 12px; break-inside: avoid; font-size: 10pt; }
  .card h3 { margin: 0 0 6px; font-size: 11pt; color: ${c.primary}; }
  .card p { margin: 4px 0; }
  .card ul { margin: 2px 0 6px; padding-left: 18px; }
  .k { font-weight: 600; }
  footer { margin-top: 24px; border-top: 1px solid #999; padding-top: 6px; font-size: 9pt; color: #555; }
  .print { margin: 14px 0; }
  .print button { font: inherit; padding: 8px 16px; border: 2px solid ${c.primary}; color: ${c.primary}; background: none; border-radius: 8px; cursor: pointer; }
  @media print { .print { display: none; } body { padding: 0; } }
</style>
</head>
<body>
<header>
  ${logoDataUri ? `<img src="${logoDataUri}" alt="">` : ''}
  <div><div class="school">${esc(brand.schoolName)}</div><div class="doc">${esc(brand.appTitle)} · Chat transcript</div></div>
</header>
<div class="print"><button onclick="window.print()">Print / Save as PDF</button></div>
<table class="info">
  <tr><th>Date</th><td>${dateText(snap.startedAt)}, ${timeText(snap.startedAt)}–${timeText(snap.endedAt)}</td></tr>
  <tr><th>Room</th><td>${esc(snap.name)} (PIN ${esc(snap.pin)})${snap.session > 1 ? ` · chat ${snap.session}` : ''}</td></tr>
  <tr><th>Scenario</th><td>${sc ? `${esc(sc.title)}${sc.level ? ` (${esc(sc.level)})` : ''}` : 'Free chat'}</td></tr>
  <tr><th>Agent</th><td>${esc(agent)}</td></tr>
  <tr><th>Customer</th><td>${esc(customer)}</td></tr>
  <tr><th>Messages</th><td>${snap.messages.length}</td></tr>
</table>
<h2>Chat</h2>
${rows || '<p class="empty">No messages.</p>'}
${cards}
<footer>${esc(brand.schoolName)} · ${esc(brand.appTitle)} · exported ${dateText(snap.endedAt)} ${timeText(snap.endedAt)}</footer>
</body>
</html>
`;
}
