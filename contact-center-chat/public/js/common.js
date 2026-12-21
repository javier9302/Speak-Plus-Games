// Small helpers shared by the student, teacher and projector pages.

/** Make text safe to put inside HTML. */
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const $ = (sel, root = document) => root.querySelector(sel);

/** "14:05" */
export const timeOf = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

/** Read the school name and app title (from config.json) and show the logo. */
export async function loadBrand() {
  try {
    const brand = await (await fetch('/brand.json')).json();
    document.querySelectorAll('[data-school]').forEach((el) => (el.textContent = brand.schoolName));
    document.querySelectorAll('[data-app]').forEach((el) => (el.textContent = brand.appTitle));
    return brand;
  } catch {
    return { schoolName: 'Speak Plus', appTitle: 'Contact Center Chat', idleMinutes: 2 };
  }
}

/**
 * HTML of one chat message.
 * @param {object} m      the message from the server {id, role, name, teacher, text, ts}
 * @param {object} o
 * @param {string} [o.myRole]  messages of this role are drawn on the right ("mine")
 * @param {boolean} [o.pending] still sending
 * @param {boolean} [o.names]   show the name on every message (teacher, projector)
 */
export function messageHTML(m, { myRole = null, pending = false, names = false } = {}) {
  const mine = myRole && m.role === myRole;
  const label = m.teacher ? 'Teacher (customer)' : `${m.name} · ${m.role === 'agent' ? 'Agent' : 'Customer'}`;
  return `<div class="msg ${m.role}${mine ? ' mine' : ''}${pending ? ' pending' : ''}" data-id="${m.id ?? ''}" data-client="${esc(m.clientId || '')}">
  <div class="bubble">${esc(m.text)}</div>
  <div class="meta">${mine && !names ? '' : `<span class="who">${esc(label)}</span>`}<span>${pending ? 'sending…' : timeOf(m.ts)}</span></div>
</div>`;
}

/** Is the list scrolled to (almost) the bottom? Then new messages keep it there. */
export const nearBottom = (el) => el.scrollHeight - el.scrollTop - el.clientHeight < 80;
export const toBottom = (el) => (el.scrollTop = el.scrollHeight);

/**
 * HTML of a scenario card (inside a <details>).
 * @param {object} card  scenario.customer or scenario.agent, with role
 */
export function cardBodyHTML(role, card) {
  if (!card) return '';
  const list = (items) => `<ul>${(items || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  if (role === 'customer') {
    return `
      ${card.who ? `<h4>Who you are</h4><p>${esc(card.who)}</p>` : ''}
      ${card.problem ? `<h4>Your problem</h4><p>${esc(card.problem)}</p>` : ''}
      ${card.want ? `<h4>What you want</h4><p>${esc(card.want)}</p>` : ''}
      ${card.complication ? `<h4>Halfway through, add this</h4><p class="twist">${esc(card.complication)}</p>` : ''}`;
  }
  return `
    ${card.company ? `<h4>Your company</h4><p><b>${esc(card.company)}</b>${card.about ? `<br>${esc(card.about)}` : ''}</p>` : ''}
    ${card.policies?.length ? `<h4>Policies</h4>${list(card.policies)}` : ''}
    ${card.phrases?.length ? `<h4>Useful phrases</h4>${list(card.phrases)}` : ''}`;
}

/**
 * A simple dialog instead of confirm() (LINE and other in-app browsers block confirm()).
 * Resolves true (OK) or false (Cancel).
 */
export function askConfirm({ title, text = '', ok = 'OK', cancel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
      <div class="actions">
        ${cancel ? `<button class="btn ghost" data-a="no">${esc(cancel)}</button>` : ''}
        <button class="btn ${danger ? 'danger' : ''}" data-a="yes">${esc(ok)}</button>
      </div></div>`;
    const done = (v) => {
      back.remove();
      resolve(v);
    };
    back.addEventListener('click', (e) => {
      if (e.target === back) done(false);
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a) done(a === 'yes');
    });
    document.body.append(back);
    back.querySelector('[data-a="yes"]').focus();
  });
}

let toastTimer;
export function toast(text, ms = 3000) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
}

/** A short random id for a message, so a message re-sent after a reconnect is not doubled. */
export const clientId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** localStorage can throw (private mode, full storage): never let that break the page. */
export const store = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  },
};
