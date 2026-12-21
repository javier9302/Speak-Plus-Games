// On-screen QWERTY keyboard, and the two kinds of "field" it types into.
// The page has no <input> or <textarea> at all, so the tablet's own keyboard
// (and its Japanese input) can never open. Fields are plain elements.
//
// A field is any object with: type(ch), back(), ok(), setActive(on),
// and the options allowSpace (bool) and extras (string of extra keys, e.g. "?").

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const isLetter = ch => /^[a-z]$/i.test(ch);

export class Keyboard {
  constructor(root) {
    this.root = root;
    this.caps = false;
    this.field = null;
    this.onKeySound = null;
    this.build();
    root.addEventListener('pointerdown', e => e.preventDefault()); // keep focus where it is, no text selection
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-k]');
      if (b) this.press(b.dataset.k);
    });
    // A real keyboard (laptop with a projector) types too.
    document.addEventListener('keydown', e => {
      if (!this.field || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal:not([hidden])')) return;
      const k = e.key;
      if (k === 'Backspace') this.press('back');
      else if (k === 'Enter') this.press('ok');
      else if (k === 'CapsLock') this.press('caps');
      else if (k === ' ' && this.field.allowSpace) this.field.type(' ');
      else if (k.length === 1 && (isLetter(k) || (this.field.extras || '').includes(k))) this.field.type(k);
      else return;
      e.preventDefault();
      this.flash(k === 'Backspace' ? 'back' : k === 'Enter' ? 'ok' : k.toLowerCase());
    });
  }

  build() {
    const key = (k, label = k, cls = '') => `<button type="button" class="key ${cls}" data-k="${k}">${label}</button>`;
    this.root.innerHTML = `
      <div class="kb-row">${[...ROWS[0]].map(c => key(c)).join('')}${key('back', '⌫', 'key-wide key-back')}</div>
      <div class="kb-row kb-indent">${[...ROWS[1]].map(c => key(c)).join('')}${key('ok', 'OK', 'key-wide key-ok')}</div>
      <div class="kb-row">${key('caps', 'Caps', 'key-wide key-caps')}${[...ROWS[2]].map(c => key(c)).join('')}<span class="kb-extras"></span></div>
      <div class="kb-row kb-space-row">${key(' ', 'space', 'key-space')}</div>`;
    this.letters = [...this.root.querySelectorAll('.key')].filter(b => isLetter(b.dataset.k));
    this.capsKey = this.root.querySelector('.key-caps');
    this.extrasBox = this.root.querySelector('.kb-extras');
    this.spaceRow = this.root.querySelector('.kb-space-row');
    this.setCaps(false);
  }

  setCaps(on) {
    this.caps = on;
    for (const b of this.letters) b.textContent = on ? b.dataset.k.toUpperCase() : b.dataset.k;
    this.capsKey.setAttribute('aria-pressed', on ? 'true' : 'false');
    this.capsKey.textContent = on ? 'Caps on' : 'Caps';
  }

  open(field) {
    if (this.field && this.field !== field) this.field.setActive(false);
    this.field = field;
    field.setActive(true);
    this.extrasBox.innerHTML = [...(field.extras || '')].map(c => `<button type="button" class="key" data-k="${c}">${c}</button>`).join('');
    this.spaceRow.hidden = !field.allowSpace;
    this.root.hidden = false;
    document.body.classList.add('kb-open');
    document.documentElement.style.setProperty('--kb-h', this.root.offsetHeight + 'px');
    field.el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }

  close() {
    this.field?.setActive(false);
    this.field = null;
    this.root.hidden = true;
    document.body.classList.remove('kb-open');
  }

  press(k) {
    const f = this.field;
    if (!f) return;
    if (k === 'caps') this.setCaps(!this.caps);
    else if (k === 'back') f.back();
    else if (k === 'ok') f.ok();
    else if (k === ' ') { if (f.allowSpace) f.type(' '); }
    else f.type(isLetter(k) && this.caps ? k.toUpperCase() : k);
    this.onKeySound?.(k);
  }

  flash(k) {
    const b = this.root.querySelector(`[data-k="${CSS.escape(k)}"]`);
    if (!b) return;
    b.classList.add('down');
    setTimeout(() => b.classList.remove('down'), 120);
  }
}

// A one-line text field (names, ask place name, new words).
export class TextField {
  constructor(el, { value = '', max = 14, placeholder = '', allowSpace = true, extras = '', onChange, onOk } = {}) {
    Object.assign(this, { el, value, max, placeholder, allowSpace, extras, onChange, onOk });
    el.classList.add('tfield');
    el.setAttribute('role', 'textbox');
    el.tabIndex = 0;
    this.render();
  }
  render() {
    const empty = !this.value;
    this.el.innerHTML = `<span class="tf-text${empty ? ' tf-ph' : ''}"></span><span class="caret"></span>`;
    this.el.firstChild.textContent = empty ? this.placeholder : this.value;
  }
  setValue(v) { this.value = v; this.render(); }
  type(ch) {
    if (this.value.length >= this.max) return this.nudge();
    if (ch === ' ' && (!this.value || this.value.endsWith(' '))) return;
    this.value += ch;
    this.render();
    this.onChange?.(this.value);
  }
  back() {
    if (!this.value) return;
    this.value = this.value.slice(0, -1);
    this.render();
    this.onChange?.(this.value);
  }
  ok() { this.onOk?.(this.value.trim()); }
  setActive(on) { this.el.classList.toggle('active', on); }
  nudge() { this.el.classList.remove('shake'); void this.el.offsetWidth; this.el.classList.add('shake'); }
}

// Answer blanks: one box per letter, spaces are gaps, other signs (- ') are shown already filled.
export class Blanks {
  // value: letters already typed (after a refresh); onChange(letters) after every key.
  constructor(el, answer, { onOk, onFull, onChange, value = '' } = {}) {
    Object.assign(this, { el, answer, onOk, onFull, onChange });
    this.allowSpace = false;
    this.extras = '';
    this.slots = [...answer].map(ch => isLetter(ch) ? { letter: true, want: ch, got: '' } : { letter: false, want: ch });
    [...value].slice(0, this.letters.length).forEach((ch, i) => { this.letters[i].got = ch; });
    this.render();
  }
  get typed() { return this.letters.map(s => s.got).join(''); }
  get letters() { return this.slots.filter(s => s.letter); }
  get full() { return this.letters.every(s => s.got); }
  get guess() { return this.slots.map(s => s.letter ? s.got : s.want).join(''); }
  get correct() { return this.guess.toLowerCase() === this.answer.toLowerCase(); }
  render() {
    const words = [];
    let cur = [];
    for (const s of this.slots) {
      if (!s.letter && s.want === ' ') { words.push(cur); cur = []; continue; }
      cur.push(s);
    }
    words.push(cur);
    const next = this.letters.find(s => !s.got);
    this.el.classList.add('blanks');
    this.el.setAttribute('aria-label', `${this.letters.length} letters`);
    this.el.innerHTML = words.map(w => `<span class="bword">${w.map(s =>
      s.letter ? `<span class="blank${s === next && this.active ? ' cur' : ''}${s.got ? ' got' : ''}">${s.got || ''}</span>`
               : `<span class="blank fixed">${s.want}</span>`).join('')}</span>`).join('');
  }
  type(ch) {
    const s = this.letters.find(x => !x.got);
    if (!s) return;
    s.got = ch;
    this.render();
    this.onChange?.(this.typed);
    if (this.full) this.onFull?.();
  }
  back() {
    const s = this.letters.filter(x => x.got).pop();
    if (!s) return;
    s.got = '';
    this.render();
    this.onChange?.(this.typed);
  }
  clear() { for (const s of this.letters) s.got = ''; this.render(); this.onChange?.(''); }
  ok() { if (this.full) this.onOk?.(this.correct, this.guess); else this.nudge(); }
  setActive(on) { this.active = on; this.render(); }
  nudge() { this.el.classList.remove('shake'); void this.el.offsetWidth; this.el.classList.add('shake'); }
}
