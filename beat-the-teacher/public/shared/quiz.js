// Quiz format: checking a quiz.json against the uploaded images, and building
// the 4 answer options of every question. Used by the host page (the validation
// panel) AND by the server (which checks again and builds the game), so both
// always agree. No DOM, no Node APIs. The format is documented in QUIZ_FORMAT.md.

export const TYPES = ['word-to-picture', 'picture-to-word', 'listen-to-picture', 'text'];
export const PICTURE_TYPES = ['word-to-picture', 'listen-to-picture'];   // the answers are pictures
export const IMAGE_EXT = /\.(jpe?g|png|webp|gif|svg|avif|bmp|heic|heif)$/i;
export const LIMITS = { minTime: 5, maxTime: 120, maxQuestions: 300, maxImages: 200 };

const TOP_KEYS = ['title', 'defaultTime', 'voice', 'questions'];
const Q_KEYS = {
  'word-to-picture': ['type', 'prompt', 'say', 'answer', 'wrong', 'time'],
  'picture-to-word': ['type', 'prompt', 'say', 'image', 'answer', 'wrong', 'time'],
  'listen-to-picture': ['type', 'say', 'answer', 'wrong', 'time', 'prompt'],
  'text': ['type', 'prompt', 'say', 'image', 'answers', 'correct', 'time']
};

/** "photos/Fork.JPG" → "fork.jpg": the key used to match JSON names with uploaded files. */
export const imageKey = name => String(name).trim().replace(/\\/g, '/').split('/').pop().toLowerCase();
const stem = key => key.replace(/\.[a-z0-9]+$/, '');
/** "ice-cream.jpg" → "ice cream": what is read aloud for a picture without a "say". */
export const wordFromFile = name => stem(imageKey(name)).replace(/[-_]+/g, ' ').replace(/\d+$/, '').trim();

const isText = v => typeof v === 'string' && v.trim() !== '';
const clean = v => String(v).replace(/\s+/g, ' ').trim();

/** Turns JSON.parse's error into "line 5, column 3: …" for the panel. */
export function parseQuizText(text) {
  try {
    return { json: JSON.parse(String(text).replace(/^﻿/, '')) };
  } catch (e) {
    const msg = String(e.message || e);
    const pos = msg.match(/position (\d+)/);
    let where = '';
    const lc = msg.match(/line (\d+) column (\d+)/);
    if (lc) where = `line ${lc[1]}, column ${lc[2]}`;
    else if (pos) {
      const before = String(text).slice(0, Number(pos[1]));
      where = `line ${before.split('\n').length}, column ${before.length - before.lastIndexOf('\n')}`;
    }
    return { error: `quiz.json is not valid JSON${where ? ` (${where})` : ''}. Check for a missing comma, quote or bracket. ${msg.replace(/^.*?:\s*/, '')}`.trim() };
  }
}

/**
 * Checks a parsed quiz against the uploaded image file names.
 * Returns { ok, errors[], warnings[], missing[], unused[], images{}, quiz }
 *   errors   : "Question 7: 'correct' is missing" — the game can't start
 *   missing  : [{ name, questions: [7, 9] }]      — named in the JSON, not uploaded (also blocks)
 *   unused   : ['cake.jpg']                        — uploaded, not named (fine: extra wrong pictures)
 *   images   : JSON name → uploaded key, for every name that was found
 *   quiz     : the cleaned quiz the game uses (only meaningful when ok)
 */
export function validateQuiz(json, fileNames = []) {
  const errors = [], warnings = [];
  const uploaded = new Map();                              // key → original name
  for (const n of fileNames) {
    const k = imageKey(n);
    if (!IMAGE_EXT.test(k)) continue;
    if (uploaded.has(k)) warnings.push(`Two images are called "${k}". Only one is used.`);
    uploaded.set(k, n);
  }
  // Match case-insensitively; a name without an extension ("fork") also matches fork.jpg.
  const resolve = name => {
    const k = imageKey(name);
    if (uploaded.has(k)) return k;
    if (!/\.[a-z0-9]+$/.test(k)) {
      const hits = [...uploaded.keys()].filter(u => stem(u) === k);
      if (hits.length === 1) return hits[0];
    }
    return null;
  };
  const used = new Set();
  const missing = new Map();                               // name → [question numbers]
  const images = {};
  const needImage = (name, qn) => {
    const key = resolve(name);
    if (key) { used.add(key); images[name] = key; return key; }
    const k = imageKey(name);
    if (!missing.has(k)) missing.set(k, []);
    if (!missing.get(k).includes(qn)) missing.get(k).push(qn);
    return null;
  };

  const out = { title: 'Quiz', defaultTime: 20, voice: 'en-US', questions: [] };
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    errors.push('The file must be one JSON object: { "title": …, "questions": [ … ] }.');
    return finish();
  }
  for (const k of Object.keys(json)) if (!TOP_KEYS.includes(k)) warnings.push(`Unknown field "${k}" at the top of the file (ignored).`);
  if (isText(json.title)) out.title = clean(json.title).slice(0, 80);
  else warnings.push('No "title": the game will call it "Quiz".');
  if (json.defaultTime !== undefined) {
    const t = Number(json.defaultTime);
    if (!Number.isFinite(t) || t < LIMITS.minTime || t > LIMITS.maxTime) errors.push(`"defaultTime" must be a number of seconds from ${LIMITS.minTime} to ${LIMITS.maxTime}.`);
    else out.defaultTime = Math.round(t);
  }
  if (json.voice !== undefined) {
    if (isText(json.voice) && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(json.voice.trim())) out.voice = json.voice.trim();
    else errors.push('"voice" must be a language code like "en-US" or "en-GB".');
  }
  if (!Array.isArray(json.questions) || json.questions.length === 0) {
    errors.push('"questions" must be a list with at least one question: "questions": [ { … }, { … } ].');
    return finish();
  }
  if (json.questions.length > LIMITS.maxQuestions) errors.push(`Too many questions (${json.questions.length}). The maximum is ${LIMITS.maxQuestions}.`);

  json.questions.slice(0, LIMITS.maxQuestions).forEach((q, i) => {
    const n = i + 1;
    const err = m => errors.push(`Question ${n}: ${m}`);
    const warn = m => warnings.push(`Question ${n}: ${m}`);
    if (!q || typeof q !== 'object' || Array.isArray(q)) return err('must be an object { "type": …, … }.');
    if (!isText(q.type)) return err(`"type" is missing. Use one of: ${TYPES.join(', ')}.`);
    const type = q.type.trim();
    if (!TYPES.includes(type)) return err(`unknown type "${type}". Use one of: ${TYPES.join(', ')}.`);
    for (const k of Object.keys(q)) if (!Q_KEYS[type].includes(k)) warn(`unknown field "${k}" (ignored).`);

    const item = { n, type, prompt: null, say: null, image: null, time: out.defaultTime };
    if (q.time !== undefined) {
      const t = Number(q.time);
      if (!Number.isFinite(t) || t < LIMITS.minTime || t > LIMITS.maxTime) err(`"time" must be a number of seconds from ${LIMITS.minTime} to ${LIMITS.maxTime}.`);
      else item.time = Math.round(t);
    }
    if (q.say !== undefined) { if (isText(q.say)) item.say = clean(q.say); else err('"say" must be text.'); }
    if (q.prompt !== undefined && type !== 'listen-to-picture') { if (isText(q.prompt)) item.prompt = clean(q.prompt); else err('"prompt" must be text.'); }
    if (type === 'listen-to-picture' && q.prompt !== undefined) warn('"prompt" is never shown in listen-to-picture (no text at all). Only "say" is used.');
    const wrongList = () => {
      if (q.wrong === undefined) return [];
      if (!Array.isArray(q.wrong) || !q.wrong.every(isText)) { err('"wrong" must be a list of text, like ["a.jpg", "b.jpg"].'); return []; }
      if (q.wrong.length > 3) warn('"wrong" has more than 3 items: only the first 3 are used.');
      return q.wrong.slice(0, 3).map(clean);
    };

    if (PICTURE_TYPES.includes(type)) {
      if (type === 'word-to-picture' && !item.prompt && !item.say) err('"prompt" is missing (for example "Which one is a fork?").');
      if (type === 'listen-to-picture' && !item.say) err('"say" is missing: it is the word the tablet reads aloud.');
      if (!isText(q.answer)) err('"answer" is missing: the picture file of the right answer, like "fork.jpg".');
      else if (!IMAGE_EXT.test(q.answer.trim()) && /\.[a-z0-9]+$/i.test(q.answer.trim())) err(`"answer" must be a picture file (.jpg, .png, .webp…), not "${q.answer}".`);
      else item.answer = needImage(q.answer.trim(), n);
      item.wrong = [];
      for (const w of wrongList()) {
        const key = needImage(w, n);
        if (key && key === item.answer) err(`"${w}" is the answer and also in "wrong".`);
        else if (key && !item.wrong.includes(key)) item.wrong.push(key);
      }
    } else if (type === 'picture-to-word') {
      if (!isText(q.image)) err('"image" is missing: the picture the children look at.');
      else item.image = needImage(q.image.trim(), n);
      if (!isText(q.answer)) err('"answer" is missing: the right word, like "spoon".');
      else item.answer = clean(q.answer);
      item.wrong = [];
      for (const w of wrongList()) {
        if (item.answer && w.toLowerCase() === item.answer.toLowerCase()) err(`"${w}" is the answer and also in "wrong".`);
        else if (!item.wrong.some(x => x.toLowerCase() === w.toLowerCase())) item.wrong.push(w);
      }
    } else if (type === 'text') {
      if (!item.prompt) err('"prompt" is missing: the question.');
      if (q.image !== undefined) { if (isText(q.image)) item.image = needImage(q.image.trim(), n); else err('"image" must be a file name.'); }
      if (!Array.isArray(q.answers)) err('"answers" is missing: a list of 2 to 4 answers, like ["Yes, please.", "No."].');
      else if (q.answers.length < 2 || q.answers.length > 4) err(`"answers" must have 2 to 4 answers (it has ${q.answers.length}).`);
      else if (!q.answers.every(isText)) err('every item in "answers" must be text.');
      else {
        item.answers = q.answers.map(clean);
        if (new Set(item.answers.map(a => a.toLowerCase())).size !== item.answers.length) err('two answers in "answers" are the same.');
        if (q.correct === undefined) err('"correct" is missing: the number of the right answer, starting at 0 (0 = the first answer).');
        else if (typeof q.correct === 'number') {
          if (!Number.isInteger(q.correct) || q.correct < 0 || q.correct >= item.answers.length) err(`"correct" must be a number from 0 to ${item.answers.length - 1} (0 = the first answer).`);
          else item.correct = q.correct;
        } else if (isText(q.correct)) {
          const at = item.answers.findIndex(a => a.toLowerCase() === clean(q.correct).toLowerCase());
          if (at < 0) err(`"correct" is "${q.correct}", but that is not one of the "answers".`);
          else item.correct = at;
        } else err('"correct" must be a number (0 = the first answer).');
      }
    }
    out.questions.push(item);
  });

  // Picture-to-word needs words to use as wrong answers.
  const pool = wordPool(out.questions);
  out.questions.forEach(q => {
    if (q.type !== 'picture-to-word' || !q.answer) return;
    const have = q.wrong.length + pool.filter(w => w.toLowerCase() !== q.answer.toLowerCase() && !q.wrong.some(x => x.toLowerCase() === w.toLowerCase())).length;
    if (have < 1) errors.push(`Question ${q.n}: there are no other words to use as wrong answers. Add "wrong": ["…", "…", "…"].`);
    else if (have < 3) warnings.push(`Question ${q.n}: only ${have + 1} answer buttons (not enough other words). Add "wrong": ["…", "…", "…"] for 4.`);
  });
  const pictureQs = out.questions.filter(q => PICTURE_TYPES.includes(q.type));
  if (pictureQs.length && uploaded.size > 0 && uploaded.size < 4) warnings.push(`Only ${uploaded.size} images: picture questions will have ${uploaded.size} answers instead of 4. Add more images (any picture works as a wrong answer).`);
  if (pictureQs.length && uploaded.size === 0 && missing.size === 0) errors.push('Picture questions need images. Upload them together with quiz.json.');
  return finish();

  function finish() {
    if (uploaded.size > LIMITS.maxImages) errors.push(`Too many images (${uploaded.size}). The maximum is ${LIMITS.maxImages}.`);
    const missingList = [...missing].map(([name, questions]) => ({ name, questions }));
    const unused = [...uploaded.keys()].filter(k => !used.has(k)).sort();
    return { ok: errors.length === 0 && missingList.length === 0, errors, warnings, missing: missingList, unused, images, quiz: out, imageKeys: [...uploaded.keys()] };
  }
}

/** Words that can be wrong answers in picture-to-word: the other questions' answer words and "say" words. */
function wordPool(questions) {
  const seen = new Map();
  const add = w => { if (isText(w)) { const c = clean(w); if (!seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c); } };
  for (const q of questions) {
    if (q.type === 'picture-to-word') add(q.answer);
    else if (q.say && q.say.split(' ').length <= 3) add(q.say);
  }
  return [...seen.values()];
}

/** Fisher–Yates with a given random function (so tests can fix it). */
export function shuffle(list, rnd = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/**
 * Builds the questions the game plays: 2–4 options each, shuffled, with the index of
 * the right one. imageKeys = every uploaded image key (used and unused).
 * Option: { image: key } or { text: '…' }.
 */
export function buildRounds(quiz, imageKeys, rnd = Math.random) {
  const pool = wordPool(quiz.questions);
  return quiz.questions.map(q => {
    let options, correct = 0;
    if (PICTURE_TYPES.includes(q.type)) {
      const wrong = q.wrong.slice(0, 3);
      const rest = shuffle(imageKeys.filter(k => k !== q.answer && !wrong.includes(k)), rnd);
      while (wrong.length < 3 && rest.length) wrong.push(rest.shift());
      options = [{ image: q.answer }, ...wrong.map(k => ({ image: k }))];
    } else if (q.type === 'picture-to-word') {
      const lower = new Set([q.answer.toLowerCase()]);
      const wrong = [];
      for (const w of q.wrong) if (!lower.has(w.toLowerCase())) { lower.add(w.toLowerCase()); wrong.push(w); }
      for (const w of shuffle(pool, rnd)) {
        if (wrong.length >= 3) break;
        if (!lower.has(w.toLowerCase())) { lower.add(w.toLowerCase()); wrong.push(w); }
      }
      options = [{ text: q.answer }, ...wrong.slice(0, 3).map(t => ({ text: t }))];
    } else {
      options = q.answers.map(t => ({ text: t }));
      correct = q.correct;
    }
    const order = shuffle(options.map((_, i) => i), rnd);
    const shuffled = order.map(i => options[i]);
    // What is read aloud: the prompt, then the "say" word. listen-to-picture: only "say".
    const sameWord = q.prompt && q.say && q.prompt.toLowerCase().replace(/[^a-z ]/g, '').trim() === q.say.toLowerCase().trim();
    const speak = q.type === 'listen-to-picture' ? q.say : sameWord ? q.say : [q.prompt, q.say].filter(Boolean).join(' … ');
    const right = options[correct];
    const answerWord = right.text || q.say || wordFromFile(right.image);
    return {
      n: q.n, type: q.type, time: q.time,
      prompt: q.type === 'listen-to-picture' ? null : q.prompt,
      speak, image: q.image || null,
      options: shuffled, correct: order.indexOf(correct),
      answerWord
    };
  });
}
