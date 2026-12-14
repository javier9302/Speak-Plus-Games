// Text-to-speech with the Web Speech API. Browsers only speak after the user has
// tapped something once, so pages call unlock() from their first button.

let voices = [];
let unlocked = false;
const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

function loadVoices() { try { voices = synth ? synth.getVoices() : []; } catch { voices = []; } }
if (synth) { loadVoices(); try { synth.addEventListener('voiceschanged', loadVoices); } catch { /* old Safari */ } }

export const canSpeak = () => !!synth;

/** The best voice for a language code like "en-US": exact match, then same language. */
function pickVoice(lang) {
  if (!voices.length) loadVoices();
  const l = String(lang || 'en-US').toLowerCase();
  const base = l.split('-')[0];
  const score = v => {
    const vl = String(v.lang || '').toLowerCase().replace('_', '-');
    let s = 0;
    if (vl === l) s += 10; else if (vl.split('-')[0] === base) s += 5; else return -1;
    if (v.localService) s += 2;                        // works without internet
    if (/samantha|google us english|aaron|nicky|karen|daniel|serena|zira|jenny|aria/i.test(v.name)) s += 3;
    if (/compact|eloquence|bad news|bells|bubbles|cellos|whisper|zarvox|trinoids|albert|jester|organ|superstar|wobble|boing|deranged|hysterical|bahh/i.test(v.name)) s -= 8;
    return s;
  };
  let best = null, bestS = -1;
  for (const v of voices) { const s = score(v); if (s > bestS) { bestS = s; best = v; } }
  return best;
}

/** Speak text now (stops anything still being said). Returns a promise that ends when done. */
export function speak(text, lang = 'en-US', { rate = 0.85 } = {}) {
  if (!synth || !text) return Promise.resolve();
  return new Promise(resolve => {
    try {
      synth.cancel();
      const u = new SpeechSynthesisUtterance(String(text).replace(/…/g, ', '));
      u.lang = lang;
      const v = pickVoice(lang);
      if (v) u.voice = v;
      u.rate = rate;
      u.pitch = 1.05;
      let done = false;
      const end = () => { if (!done) { done = true; resolve(); } };
      u.onend = end; u.onerror = end;
      setTimeout(end, 1500 + String(text).length * 120);   // some browsers never fire onend
      // Chrome sometimes drops an utterance queued right after cancel().
      setTimeout(() => { try { synth.speak(u); } catch { end(); } }, 60);
    } catch { resolve(); }
  });
}

export function stopSpeaking() { try { synth && synth.cancel(); } catch { /* ignore */ } }

/** Call from a tap: lets the page speak later without a tap. */
export function unlock() {
  if (unlocked || !synth) return;
  unlocked = true;
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch { /* ignore */ }
}
export const isUnlocked = () => unlocked;
