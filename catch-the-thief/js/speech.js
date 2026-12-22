// The browser's own English voice (no downloads): listening puzzles and "How many?".
let voice = null;
const pickVoice = () => {
  const vs = window.speechSynthesis?.getVoices() || [];
  voice = vs.find(v => v.lang === 'en-US' && v.localService) || vs.find(v => v.lang === 'en-US') || vs.find(v => v.lang?.startsWith('en')) || null;
};
if (window.speechSynthesis) { pickVoice(); speechSynthesis.addEventListener?.('voiceschanged', pickVoice); }

export const canSpeak = () => !!window.speechSynthesis;

export function speak(text) {
  const s = window.speechSynthesis;
  if (!s || !text) return;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = 0.8;
  if (voice) u.voice = voice;
  s.speak(u);
}
