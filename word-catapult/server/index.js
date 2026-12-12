// Word Catapult server: serves the pages and runs the game over WebSocket.
//   npm start            → port 3000
//   PORT=4000 npm start  → another port

import express from 'express';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { Game } from './game.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, '..', 'public');

/** IPv4 addresses of this computer on the local network (Wi-Fi first). */
export function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      // 169.254.x.x = no network (the computer gave itself an address).
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push({ name, address: a.address });
    }
  }
  return out.sort((a, b) => rank(a.name) - rank(b.name));
}

/**
 * Lower = better. The Wi-Fi goes first: "en0" on a Mac, "Wi-Fi"/"WLAN" on Windows,
 * "wlan0" on Linux. Virtual adapters (WSL, Hyper-V, Docker, VirtualBox, VMware, VPN)
 * go last: tablets cannot reach those addresses.
 */
function rank(name) {
  const n = name.toLowerCase();
  if (/vethernet|virtual|vmware|vbox|docker|wsl|hyper-v|tailscale|zerotier|vpn|utun|bridge|loopback/.test(n)) return 3;
  if (n === 'en0' || /wi-?fi|wlan|wireless|airport/.test(n)) return 0;
  if (/ethernet|^en\d|^eth/.test(n)) return 1;
  return 2;
}

/**
 * Start the server. Returns { server, game, port, close }.
 * Used by `npm start` and by the tests.
 */
/**
 * @param {object} [o]
 * @param {number} [o.port]
 * @param {boolean} [o.quiet] do not print the addresses
 * @param {string} [o.teacherPin] PIN for the teacher panel and the CSV files (online use)
 * @param {string} [o.publicUrl] public address (online use): shown in the QR instead of the LAN address
 * @param {object} [o.gameOptions]
 */
export function startServer({ port = 3000, quiet = false, teacherPin = null, publicUrl = null, gameOptions } = {}) {
  const game = new Game({ ...gameOptions, teacherPin });
  const app = express();

  // Never cache: after an update, tablets get the new files with a simple reload.
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.get('/health', (req, res) => res.send('ok'));
  // The CSV files are for the teacher only: with a PIN set, the link carries it (?pin=…).
  const teacherOnly = (req, res, next) => {
    if (game.pinOk(req.query.pin)) return next();
    res.status(403).type('text').send('Wrong PIN. Open the teacher panel and download the file from there.');
  };
  app.get('/teacher/log.csv', teacherOnly, (req, res) => {
    const day = new Date().toISOString().slice(0, 10);
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="word-catapult-${day}.csv"`);
    res.send(game.log.toCSV());
  });
  app.get('/teacher/stats.csv', teacherOnly, (req, res) => {
    const day = new Date().toISOString().slice(0, 10);
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="word-catapult-stats-${day}.csv"`);
    res.send(game.stats.toCSV());
  });
  // QR code of the address the tablets open (shown on the projector and the teacher panel).
  app.get('/qr.svg', async (req, res) => {
    const url = game.joinUrl || `http://${req.headers.host}/`;
    const svg = await QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#2b2d42', light: '#ffffff' } });
    res.type('image/svg+xml').send(svg);
  });
  app.get('/screen', (req, res) => res.sendFile(path.join(publicDir, 'screen', 'index.html')));
  app.get('/teacher', (req, res) => res.sendFile(path.join(publicDir, 'teacher', 'index.html')));
  app.get('/', (req, res) => res.sendFile(path.join(publicDir, 'student', 'index.html')));
  app.use(express.static(publicDir));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  // ws repeats the http server's errors (e.g. port busy); they are handled below.
  wss.on('error', () => {});

  wss.on('connection', (ws) => {
    const client = {
      send(msg) {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
      },
    };
    game.connect(client);
    ws.isAlive = true;
    ws.on('pong', () => (ws.isAlive = true));
    ws.on('message', (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      game.handle(client, msg);
    });
    ws.on('close', () => game.disconnect(client));
  });

  // Tablets that go to sleep do not always close the connection: ping them.
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 10000);

  return new Promise((resolve, reject) => {
    server.once('error', (err) => {
      clearInterval(ping);
      reject(err);
    });
    server.listen(port, () => {
      const actual = server.address().port;
      const ip = lanAddresses()[0];
      game.joinUrl = publicUrl ? publicUrl.replace(/\/+$/, '') : ip ? `http://${ip.address}:${actual}` : null;
      if (!quiet) publicUrl ? printOnline(game.joinUrl, Boolean(teacherPin)) : printUrls(actual);
      resolve({
        server,
        game,
        port: actual,
        close: () =>
          new Promise((done) => {
            clearInterval(ping);
            game.resetGame();
            for (const ws of wss.clients) ws.terminate();
            wss.close();
            server.close(() => done());
          }),
      });
    });
  });
}

function printOnline(url, hasPin) {
  console.log(`\nWORD CATAPULT online\n  Tablets:   ${url}\n  Teacher:   ${url}/teacher\n  Projector: ${url}/screen`);
  if (!hasPin) console.log('  WARNING: no TEACHER_PIN set: anybody with the address can control the game.');
}

function printUrls(port) {
  const ips = lanAddresses();
  const line = '─'.repeat(52);
  console.log(`\n${line}\n  WORD CATAPULT is running\n${line}`);
  if (!ips.length) {
    console.log('  No network found. Connect this computer to the Wi-Fi.');
    console.log(`  On this computer only: http://localhost:${port}`);
  }
  for (const { name, address } of ips) {
    console.log(`\n  Tablets (kids):  http://${address}:${port}`);
    console.log(`  Teacher panel:   http://${address}:${port}/teacher   (${name})`);
    console.log(`  Projector:       http://${address}:${port}/screen`);
  }
  console.log(`\n  Also on this computer: http://localhost:${port}/teacher`);
  console.log(`  Stop the server: Ctrl + C\n${line}\n`);
}

// Run when started with `node server/index.js` (not when imported by a test).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  // Online (Render): RENDER_EXTERNAL_URL is set by Render; PUBLIC_URL works on any host.
  const publicUrl = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || null;
  startServer({ port, teacherPin: process.env.TEACHER_PIN || null, publicUrl }).catch((err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\nPort ${port} is busy. Is Word Catapult already open? Or try: PORT=3001 npm start\n`);
    } else {
      console.error(err);
    }
    process.exit(1);
  });
}
