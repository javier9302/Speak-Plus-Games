// Speak Plus Contact Center Chat: the server.
//
//   npm start     → starts on the port in config.json (3000) and prints the address for phones
//
// What this file does:
//   1. reads config.json (password, port, brand) and scenarios.json
//   2. serves the web pages (student, teacher, projector) from the public/ folder
//   3. starts Socket.IO (live chat) — the rules are in classroom.js, the messages in sockets.js
//   4. makes transcripts (one HTML file, or a zip of all) and saves them in exports/

import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { Classroom } from './classroom.js';
import { setupSockets } from './sockets.js';
import { renderTranscript, transcriptFileName, dateText, timeText } from './transcript.js';
import { makeZip } from './zip.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const appDir = path.join(here, '..');

// ---------- Config and scenarios ----------

/** Read a JSON file. On a mistake, explain where it is (people edit these files by hand). */
function readJson(file) {
  const text = fs.readFileSync(file, 'utf8');
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(
      `${path.basename(file)} has a mistake and cannot be read: ${err.message}\n` +
        '  Check for a missing comma, an extra comma before } or ], or a missing quote "".',
    );
  }
}

export function loadConfig(file = path.join(appDir, 'config.json')) {
  const c = readJson(file);
  const colors = c.brand?.colors || {};
  // Online (Render): RENDER_EXTERNAL_URL is set by Render; PUBLIC_URL works on any host.
  const publicUrl = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '') || null;
  return {
    port: Number(process.env.PORT || c.port || 3000),
    // Online, the password comes from the TEACHER_PASSWORD setting on Render:
    // config.json is in the repository, so anybody could read the password there.
    teacherPassword: String(process.env.TEACHER_PASSWORD || c.teacherPassword || 'speakplus'),
    passwordFromEnv: !!process.env.TEACHER_PASSWORD,
    publicUrl, // null = on the classroom Wi-Fi (the QR shows this computer's address)
    idleMinutes: Number(c.idleMinutes) || 2,
    brand: {
      schoolName: c.brand?.schoolName || 'Speak Plus',
      appTitle: c.brand?.appTitle || 'Contact Center Chat',
      logo: c.brand?.logo || 'public/brand/logo.svg',
      colors: {
        background: colors.background || '#F7F4EE',
        primary: colors.primary || '#1F2F5C',
        accent: colors.accent || '#E8483B',
        soft: colors.soft || '#9DB4E0',
      },
    },
  };
}

/**
 * scenarios.json is read again whenever it changes on disk,
 * so the teacher can add a scenario without restarting.
 * If the file has a mistake, the last good list is kept and the error is shown.
 */
export function scenarioLoader(file) {
  let cache = [];
  let mtime = 0;
  let error = null;
  return {
    list() {
      try {
        const m = fs.statSync(file).mtimeMs;
        if (m !== mtime) {
          mtime = m;
          const data = readJson(file);
          const list = Array.isArray(data) ? data : data.scenarios;
          if (!Array.isArray(list)) throw new Error('scenarios.json must have a "scenarios": [ ... ] list.');
          cache = list.filter((s) => s && s.id && s.title);
          error = null;
        }
      } catch (err) {
        error = err.message;
        console.error(`\n⚠️  ${err.message}\n`);
      }
      return cache;
    },
    error: () => error,
  };
}

// ---------- Network address ----------

/** IPv4 addresses of this computer on the local network (Wi-Fi first). */
export function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      // 169.254.x.x = no real network (the computer gave itself an address).
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push({ name, address: a.address });
    }
  }
  // "en0" is the Wi-Fi on a Mac. Virtual adapters (VPN, Docker...) go last: phones can't reach them.
  const rank = (n) => {
    n = n.toLowerCase();
    if (/utun|vpn|docker|bridge|vmnet|vbox|virtual|tailscale|zerotier/.test(n)) return 3;
    if (n === 'en0' || /wi-?fi|wlan|wireless/.test(n)) return 0;
    if (/^en\d|^eth|ethernet/.test(n)) return 1;
    return 2;
  };
  return out.sort((a, b) => rank(a.name) - rank(b.name));
}

// ---------- Start ----------

/**
 * Start the server. Returns { server, io, classroom, url, close }.
 * Used by `npm start` and by the tests.
 */
export function startServer({
  config = loadConfig(),
  scenariosFile = path.join(appDir, 'scenarios.json'),
  dataDir = path.join(appDir, 'data'),
  exportsDir = path.join(appDir, 'exports'),
  port = config.port,
  quiet = false,
} = {}) {
  const scenarios = scenarioLoader(scenariosFile);
  const classroom = new Classroom({ getScenarios: scenarios.list });

  // The teacher's key: made from the password, so it changes when the password changes.
  const teacherKey = crypto.createHash('sha256').update(`speakplus-cc:${config.teacherPassword}`).digest('hex').slice(0, 32);
  const keyOk = (k) => typeof k === 'string' && k.length === teacherKey.length &&
    crypto.timingSafeEqual(Buffer.from(k), Buffer.from(teacherKey));

  // --- Keep the rooms in data/state.json, so a crash or restart does not lose the class ---
  fs.mkdirSync(dataDir, { recursive: true });
  const stateFile = path.join(dataDir, 'state.json');
  try {
    if (fs.existsSync(stateFile)) classroom.load(JSON.parse(fs.readFileSync(stateFile, 'utf8')));
  } catch (err) {
    console.error('Could not read the saved rooms (data/state.json). Starting empty.', err.message);
  }
  let saveTimer = null;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        fs.writeFileSync(stateFile + '.tmp', JSON.stringify(classroom));
        fs.renameSync(stateFile + '.tmp', stateFile); // never leaves a half-written file
      } catch (err) {
        console.error('Could not save the rooms:', err.message);
      }
    }, 400);
  };

  // --- Logo: read from the path in config.json, built into each transcript ---
  const logoPath = path.resolve(appDir, config.brand.logo);
  const logoDataUri = () => {
    try {
      const ext = path.extname(logoPath).toLowerCase();
      const type = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[ext];
      return type ? `data:${type};base64,${fs.readFileSync(logoPath).toString('base64')}` : null;
    } catch {
      return null;
    }
  };

  // --- Transcripts: every export is also saved in exports/ ---
  fs.mkdirSync(exportsDir, { recursive: true });
  const saveExport = (name, data) => {
    try {
      fs.writeFileSync(path.join(exportsDir, name), data);
    } catch (err) {
      console.error(`Could not save ${name} in exports/:`, err.message);
    }
  };
  /** Make the transcript of a chat and save it in exports/. Returns { name, html }. */
  const exportSnapshot = (snap) => {
    const html = renderTranscript(snap, config.brand, logoDataUri());
    const name = transcriptFileName(snap);
    saveExport(name, html);
    return { name, html };
  };

  // --- Web pages ---
  const app = express();
  const publicDir = path.join(appDir, 'public');
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store'); // after an update, a simple reload gets the new files
    next();
  });
  app.use(express.json({ limit: '10kb' }));

  const port0 = () => server.address()?.port || port;
  const joinUrl = () => {
    if (config.publicUrl) return `${config.publicUrl}/`;
    const lan = lanAddresses()[0];
    return `http://${lan ? lan.address : 'localhost'}:${port0()}/`;
  };

  // Brand colours from config.json, as CSS variables for every page.
  app.get('/brand.css', (req, res) => {
    const c = config.brand.colors;
    res.type('text/css').send(
      `:root{--brand-bg:${c.background};--brand-primary:${c.primary};--brand-accent:${c.accent};--brand-soft:${c.soft};}`,
    );
  });
  app.get('/brand.json', (req, res) =>
    res.json({ schoolName: config.brand.schoolName, appTitle: config.brand.appTitle, idleMinutes: config.idleMinutes }),
  );
  app.get('/logo', (req, res) => {
    if (fs.existsSync(logoPath)) return res.sendFile(logoPath);
    res.status(404).end();
  });
  app.get('/qr.svg', async (req, res) => {
    const c = config.brand.colors;
    const svg = await QRCode.toString(joinUrl(), { type: 'svg', margin: 1, color: { dark: c.primary, light: '#ffffff' } });
    res.type('image/svg+xml').send(svg);
  });
  app.get('/join-url', (req, res) => res.json({ url: joinUrl() }));
  app.get('/health', (req, res) => res.send('ok')); // Render checks this

  // Online, anybody can reach the login: allow only 10 wrong passwords per address per 10 minutes.
  app.set('trust proxy', 1); // Render's proxy gives the real address of the browser
  const wrongLogins = new Map(); // ip → { count, since }
  app.post('/api/login', (req, res) => {
    const now = Date.now();
    const w = wrongLogins.get(req.ip);
    if (w && now - w.since > 10 * 60 * 1000) wrongLogins.delete(req.ip);
    if ((wrongLogins.get(req.ip)?.count || 0) >= 10) {
      return res.status(429).json({ error: 'Too many wrong passwords. Wait 10 minutes.' });
    }
    if (String(req.body?.password ?? '') === config.teacherPassword) return res.json({ key: teacherKey });
    const entry = wrongLogins.get(req.ip) || { count: 0, since: now };
    entry.count += 1;
    wrongLogins.set(req.ip, entry);
    res.status(401).json({ error: 'Wrong password.' });
  });

  // Teacher-only downloads: the link carries the key (?key=...).
  const teacherOnly = (req, res, next) => {
    if (keyOk(req.query.key)) return next();
    res.status(403).type('text').send('Please log in on the teacher dashboard and download from there.');
  };
  app.get('/export/room/:id', teacherOnly, (req, res) => {
    const room = classroom.rooms.get(req.params.id);
    if (!room) return res.status(404).type('text').send('This room is closed. Use "Export all" to get finished chats.');
    const { name, html } = exportSnapshot(classroom.snapshot(room));
    res.set('Content-Disposition', `attachment; filename="${name}"`);
    res.type('text/html').send(html);
  });
  app.get('/export/all', teacherOnly, (req, res) => {
    // Finished chats (ended or reset today) + the rooms that are open now.
    const snaps = [...classroom.archive, ...[...classroom.rooms.values()].map((r) => classroom.snapshot(r))];
    const files = [];
    const used = new Set();
    for (const snap of snaps) {
      let { name, html } = exportSnapshot(snap);
      while (used.has(name)) name = name.replace(/\.html$/, '_b.html');
      used.add(name);
      files.push({ name, data: html });
    }
    const now = Date.now();
    const zipName = `${dateText(now)}_${timeText(now).replace(':', '')}_all-rooms.zip`;
    const zip = makeZip(files);
    saveExport(zipName, zip);
    res.set('Content-Disposition', `attachment; filename="${zipName}"`);
    res.type('application/zip').send(zip);
  });

  app.get('/teacher', (req, res) => res.sendFile(path.join(publicDir, 'teacher', 'index.html')));
  app.get('/projector', (req, res) => res.sendFile(path.join(publicDir, 'projector', 'index.html')));
  app.get('/', (req, res) => res.sendFile(path.join(publicDir, 'student', 'index.html')));
  app.use(express.static(publicDir));

  // --- Live chat ---
  const server = http.createServer(app);
  const io = new Server(server, {
    // Phones that sleep: notice a dead connection within ~30 s.
    // The phone reconnects by itself and sends its token again (see sockets.js).
    pingInterval: 10000,
    pingTimeout: 20000,
    maxHttpBufferSize: 20000,
  });
  setupSockets({ io, classroom, keyOk, save, scenarios, exportSnapshot, config });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      const url = joinUrl();
      if (!quiet) printWelcome(url, port0(), config);
      resolve({
        server,
        io,
        classroom,
        url,
        port: port0(),
        teacherKey,
        close: () =>
          new Promise((r) => {
            clearTimeout(saveTimer);
            io.close();
            server.close(() => r());
          }),
      });
    });
  });
}

async function printWelcome(url, port, config) {
  if (config.publicUrl) {
    console.log(`\n  ✅  Speak Plus Contact Center Chat is online.`);
    console.log(`  Teacher dashboard: ${config.publicUrl}/teacher   ·   Students open: ${url}\n`);
    return;
  }
  const others = lanAddresses().slice(1).map((a) => `http://${a.address}:${port}/`);
  console.log('\n  ✅  Speak Plus Contact Center Chat is running.\n');
  console.log(`  Teacher dashboard (on this Mac):  http://localhost:${port}/teacher`);
  console.log(`  Teacher password:                 ${config.teacherPassword}   (change it in config.json)\n`);
  if (url.includes('localhost')) {
    console.log('  ⚠️  This Mac is not on a network. Connect it to the classroom Wi-Fi, then restart (Ctrl+C, npm start).\n');
  } else {
    console.log(`  Students open:  ${url}`);
    if (others.length) console.log(`  (if that does not work, try: ${others.join('  ')})`);
    console.log('');
    try {
      console.log(await QRCode.toString(url, { type: 'terminal', small: true }));
    } catch {
      /* the QR in the terminal is only a bonus */
    }
  }
  console.log('  To stop the server: press Ctrl+C in this window.\n');
}

// `npm start` runs this file directly.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    console.error(`\n❌  ${err.message}\n`);
    process.exit(1);
  }
  // Online, never use the password written in config.json (the repository is public).
  if (config.publicUrl && !config.passwordFromEnv) {
    console.error(
      '\n❌  Online, the app needs a teacher password set on the server, not the one in config.json.\n' +
        '   On Render: open the contact-center-chat service → Environment → add TEACHER_PASSWORD → Save.\n',
    );
    process.exit(1);
  }
  startServer({ config }).catch((err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `\n❌  Port ${config.port} is already in use. The app is probably already running in another Terminal window.\n` +
          '   Close that window (or press Ctrl+C there), or change "port" in config.json (for example 3001).\n',
      );
    } else {
      console.error('\n❌  Could not start:', err.message, '\n');
    }
    process.exit(1);
  });
}
