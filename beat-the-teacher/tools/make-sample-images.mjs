// Draws the placeholder pictures of quizzes/sample-restaurant/ (emoji on a pastel card,
// and a fork drawn with shapes, as there is no emoji for a fork alone). Needs Playwright.
// Run: node tools/make-sample-images.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'quizzes', 'sample-restaurant');
const PICS = [
  ['fork', null, '#E3F2FD'], ['spoon', '🥄', '#FFF3E0'], ['chopsticks', '🥢', '#F3E5F5'], ['banana', '🍌', '#FFFDE7'],
  ['waiter', '🤵', '#E8F5E9'], ['pizza', '🍕', '#FFEBEE'], ['noodles', '🍜', '#FFF8E1'], ['milk', '🥛', '#E1F5FE'],
  ['ice-cream', '🍦', '#FCE4EC'], ['cake', '🍰', '#F1F8E9'], ['apple', '🍎', '#FFF3E0'], ['hamburger', '🍔', '#EDE7F6'],
  ['sushi', '🍣', '#E0F2F1']
];

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<canvas id="c" width="480" height="480"></canvas>');
for (const [name, emoji, bg] of PICS) {
  const data = await page.evaluate(([emoji, bg]) => {
    const c = document.getElementById('c'), g = c.getContext('2d');
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, 480, 480);
    g.fillStyle = bg; g.beginPath(); g.roundRect(16, 16, 448, 448, 48); g.fill();
    if (emoji) {
      g.font = '300px "Noto Color Emoji","Apple Color Emoji",sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(emoji, 240, 258);
    } else {
      // A fork: handle, neck and four tines.
      g.fillStyle = '#90A4AE'; g.strokeStyle = '#546E7A'; g.lineWidth = 6; g.lineJoin = 'round';
      g.save(); g.translate(240, 240); g.rotate(-0.5);
      g.beginPath(); g.roundRect(-22, 10, 44, 190, 22); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-50, -60); g.lineTo(50, -60); g.quadraticCurveTo(52, 30, 0, 30); g.quadraticCurveTo(-52, 30, -50, -60); g.fill(); g.stroke();
      for (const x of [-42, -14, 14, 42]) { g.beginPath(); g.roundRect(x - 9, -200, 18, 150, 9); g.fill(); g.stroke(); }
      g.restore();
    }
    return c.toDataURL('image/jpeg', 0.85);
  }, [emoji, bg]);
  fs.writeFileSync(path.join(DIR, `${name}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
}
fs.writeFileSync(path.join(DIR, 'files.json'), JSON.stringify(PICS.map(([n]) => `${n}.jpg`), null, 2) + '\n');
await browser.close();
console.log(`${PICS.length} pictures in ${DIR}`);
