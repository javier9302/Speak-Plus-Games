// The prompt maker (/prompt) in a real browser: fill in the form, pick the pictures
// folder, check the prompt, then paste AI answers (good, wrapped in ```json, with
// a wrong picture name, broken) into the checker and save quiz.json.
// Run: node tests/prompt.mjs        (needs Playwright + Chromium)
// Optional: SHOTS=dir node tests/prompt.mjs → screenshots.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server/index.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAMPLE = path.join(ROOT, 'quizzes', 'sample-restaurant');
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, extra = '') => { if (ok) { passed++; console.log('  ✔', name); } else { failed++; console.log('  ✘', name, extra); } };
const errors = [];

const app = await createServer({ port: 0, publicUrl: '', quiet: true });
const base = `http://127.0.0.1:${app.port}`;
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|net::ERR/.test(m.text())) errors.push(m.text()); });

  await page.goto(base + '/host');
  check('the teacher page links to the prompt maker', (await page.getAttribute('a[href="/prompt"]', 'href')) === '/prompt');
  await page.goto(base + '/prompt');
  await page.waitForSelector('#prompt');

  console.log('The prompt');
  await page.fill('#topic', 'At the restaurant');
  await page.click('#age button[data-v="pre"]');
  await page.click('#balance');
  check('"Suggest a mix" for non-readers: listening and picture questions only', (await page.textContent('#total')) === '10 questions' && (await page.textContent('#c2')) === '0' && !(await page.$('#c3')));
  await page.fill('#words', 'fork, spoon, chopsticks');
  const pics = JSON.parse(fs.readFileSync(path.join(SAMPLE, 'files.json'), 'utf8'));
  await page.setInputFiles('#folder', SAMPLE);   // the whole folder (quiz.json and files.json in it are ignored)
  await page.waitForFunction(n => document.querySelector('#pic-names').textContent.includes(`${n} pictures`), pics.length);
  check('picking the pictures folder lists the file names (nothing uploaded)', (await page.inputValue('#pics')).split(', ').length === pics.length);
  let prompt = await page.inputValue('#prompt');
  check('the prompt says who the children are', prompt.includes('CANNOT read'));
  check('the prompt has the topic, the target words and the exact mix', prompt.includes('TOPIC: At the restaurant') && prompt.includes('fork, spoon, chopsticks') && prompt.includes('exactly 10 questions') && prompt.includes('6 × "listen-to-picture"') && prompt.includes('4 × "word-to-picture"') && !prompt.includes('"text"\n'));
  check('the prompt lists every picture name and says to use only those', pics.every(n => prompt.includes(n)) && prompt.includes('use ONLY these picture files'));
  check('the prompt explains the 3 word types (no need for QUIZ_FORMAT.md)', ['listen-to-picture', 'word-to-picture', 'picture-to-word', '"wrong"'].every(w => prompt.includes(w)));
  check('the prompt bans sentences: one word per prompt, no "Which one is…?", no "text" type', prompt.includes('NO SENTENCES') && prompt.includes('"prompt": "play"') && prompt.includes('Do NOT use the "text" type') && !prompt.includes('"answers"') && !prompt.includes('Which one is a fork?"'.slice(0, 0) + '"prompt": "Which'));
  await page.click('#copy');
  await page.waitForSelector('#copied:not([hidden])');
  check('Copy puts the prompt on the clipboard', (await page.evaluate(() => navigator.clipboard.readText())) === prompt);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'p01-prompt-maker.png'), fullPage: true });

  await page.click('#have-pics');
  prompt = await page.inputValue('#prompt');
  check('no pictures yet → the AI invents names and lists the pictures to find', prompt.includes("I don't have the pictures yet") && prompt.includes('list of every picture I need to find'));
  await page.click('#have-pics');
  await page.click('#age button[data-v="readers"]');
  await page.click('#balance');
  prompt = await page.inputValue('#prompt');
  check('readers: more reading questions, still words only (no sentence field)', prompt.includes('3 × "picture-to-word"') && prompt.includes('NOT sentences') && !(await page.$('#phrases')));
  await page.reload();
  check('the form is remembered in this browser', (await page.inputValue('#topic')) === 'At the restaurant' && (await page.inputValue('#pics')).includes('fork.jpg'));

  console.log('Checking the AI\'s answer');
  const sample = fs.readFileSync(path.join(SAMPLE, 'quiz.json'), 'utf8');
  await page.fill('#answer', `Here is your quiz!\n\n\`\`\`json\n${sample}\n\`\`\`\n\nHave fun!`);
  await page.waitForSelector('#report:not([hidden])');
  check('an answer wrapped in ```json with extra text is understood', (await page.textContent('#report')).includes('Looks good') && !(await page.isDisabled('#download')));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  const saved = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  check('Save gives quiz.json, the same quiz', dl.suggestedFilename() === 'quiz.json' && saved.questions.length === 10 && saved.title === 'At the Restaurant');
  if (SHOTS) await page.locator('#report').screenshot({ path: path.join(SHOTS, 'p02-check-ok.png') });

  const wrongPic = JSON.parse(sample);
  wrongPic.questions[2].answer = 'mango.jpg';
  await page.fill('#answer', JSON.stringify(wrongPic, null, 2));
  await page.waitForFunction(() => document.querySelector('#report').textContent.includes('not in your list'));
  check('a picture that is not in your list is caught, with its question number', (await page.textContent('#report')).includes('mango.jpg') && (await page.textContent('#report')).includes('question 3') && await page.isDisabled('#download'));
  await page.click('#fix');
  await page.waitForSelector('#fix-copied:not([hidden])');
  const fixMsg = await page.evaluate(() => navigator.clipboard.readText());
  check('"Copy a please-fix message" tells the AI exactly what to fix', fixMsg.includes('mango.jpg') && fixMsg.includes('Use only:'));
  if (SHOTS) await page.locator('#report').screenshot({ path: path.join(SHOTS, 'p03-check-wrong-picture.png') });

  const noAnswer = JSON.parse(sample);
  delete noAnswer.questions[3].answer;
  await page.fill('#answer', JSON.stringify(noAnswer));
  await page.waitForFunction(() => document.querySelector('#report').textContent.includes('Question 4'));
  check('the game\'s own rules: "Question 4: answer is missing"', (await page.textContent('#report')).includes('"answer" is missing'));

  // Sentences are not allowed: a question sentence, a sentence answer, a "text" question.
  const wordy = JSON.parse(sample);
  wordy.questions[0].prompt = 'Which one is a fork?';
  wordy.questions[1].answer = 'It is a spoon.';
  wordy.questions.push({ type: 'text', prompt: 'What do you say?', answers: ['Thank you.', 'Go away.'], correct: 0 });
  await page.fill('#answer', JSON.stringify(wordy));
  await page.waitForFunction(() => document.querySelector('#report').textContent.includes('is a sentence'));
  const rep = await page.textContent('#report');
  check('a question sentence is blocked ("Which one is a fork?" → use only the word "fork")', rep.includes('"Which one is a fork?" is a sentence') && rep.includes('"fork"'));
  check('a sentence answer and a "text" question are blocked too', rep.includes('must be a single word') && rep.includes('no sentence questions') && await page.isDisabled('#download'));
  await page.click('#fix');
  const fix2 = await page.evaluate(() => navigator.clipboard.readText());
  check('the "please fix" message tells the AI to remove the sentences', fix2.includes('is a sentence') && fix2.includes('no sentence questions'));
  if (SHOTS) await page.locator('#report').screenshot({ path: path.join(SHOTS, 'p04-check-sentences.png') });

  // No pictures yet: an AI answer with invented picture names (some used twice) and the list after the JSON.
  await page.click('#have-pics');
  await page.fill('#answer', fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'ai-answer-zoo.txt'), 'utf8'));
  await page.waitForFunction(() => document.querySelector('#report').textContent.includes('Looks good'));
  check('no pictures yet: an AI answer with invented names and a picture list is accepted, no false notes', !(await page.textContent('#report')).includes('Two images') && !(await page.isDisabled('#download')));
  await page.click('#have-pics');
  await page.fill('#answer', '{ "title": "x", "questions": [ { "type": "text" } { "type": "text" } ] }');
  await page.waitForFunction(() => document.querySelector('#report').textContent.includes('not valid JSON'));
  check('broken JSON is explained', true);
} catch (e) {
  failed++;
  console.log('  ✘', e.message);
} finally {
  check('no errors in the page', errors.length === 0, errors.join(' | '));
  await browser.close();
  await app.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
