# Word Catapult

A spelling and catapult battle game for a classroom. It runs on the local network:
the teacher's computer runs the server, and the kids use tablets with a web browser.

1. **Words**: the teacher says a word to each kid and types it in the panel. The tablet shows only
   empty boxes (one per letter). The kid spells it with the big A–Z keyboard. Right letters stay
   green; wrong letters flash red and are erased.
2. **Results**: each kid who finishes in time earns 1 throw for the team. Each kid who runs out of time
   gives 1 throw to the teacher.
3. **Battle**: the kids attack the teacher's castle and the teacher attacks theirs. Each throw is made on
   the tablet of the kid who earned it: pull back, then let go. The game ends when a castle falls.

No database, no accounts, nothing to install on the tablets.

---

## 1. Install Node.js (once)

1. Go to <https://nodejs.org> and download the **LTS** version for macOS.
2. Open the downloaded file and follow the installer.
3. Check it: open **Terminal** and type `node -v`. You should see something like `v22.x.x`.

## 2. Start the server

In Terminal, go to this folder and run:

```bash
cd path/to/Speak-Plus-Games/word-catapult
npm install && npm start
```

`npm install` is only needed the first time (it downloads Express and ws). After that, `npm start` is enough.

The window shows the addresses:

```
  Tablets (kids):  http://192.168.1.23:3000
  Teacher panel:   http://192.168.1.23:3000/teacher
```

- Open the **Teacher panel** on your Mac (Chrome or Safari).
- Leave the Terminal window open while you play. Press `Ctrl + C` to stop.
- Port 3000 is busy? Use `PORT=3001 npm start`.

## 3. Connect the tablets

1. The tablets must be on the **same Wi‑Fi** as the Mac.
2. In Safari (iPad) or Chrome (Android), type the **Tablets** address, e.g. `http://192.168.1.23:3000`.
3. Each kid writes their name and taps **Let's go!**
4. Hold the tablet sideways (landscape).

Tip: on iPad, *Share → Add to Home Screen* makes it open full screen.

### If a tablet cannot connect

- Check that the address starts with `http://` (not `https://`) and has `:3000` at the end.
- Is the tablet on the same Wi‑Fi (not on mobile data or a guest network)? Some school or guest
  networks block devices from seeing each other. A phone hotspot or a cheap router fixes that.
- The first time, macOS may ask *"Allow node to accept incoming network connections?"*: click **Allow**.
  If you clicked Deny: *System Settings → Network → Firewall → Options* and allow `node`.

### If a tablet disconnects

Nothing is lost. When the tablet comes back (reload, Wi‑Fi back, screen on again), it gets the same name,
word and letters. The panel shows offline kids in grey. If the browser data was cleared, the kid types the
**same name** and gets their place back.

---

## Teacher panel

| Control | What it does |
|---|---|
| Word box (one per kid) | Type the word and press **Enter** (goes to the next kid) or **Tab**. You can change it until the round starts. Letters A–Z; spaces, `-` and `'` are allowed and shown to the kid already filled in. |
| ▶ Start round | Starts the timer for everybody at once. Kids without a word watch this round. |
| ⏸ Pause / ▶ Resume | Freezes the timer. Kids cannot type while paused. |
| ⏭ Skip | Ends the round now (kids not finished = time's up). |
| ⚔️ Open battle | After the round: starts the battle. |
| 🤖 Auto throw | The computer throws for whoever's turn it is (teacher, or a kid who is away). |
| Skip throw | Loses the current throw. |
| ✏️ Next round | After the battle: the word boxes are empty for new words. |
| Time / Castle life | Round length (default 30 s) and castle life (default 100). A new life is used at once before the first throw, otherwise from the next **New game**. |
| ↺ New game | Full castles, round 1. Kids and the record stay. (Click twice.) |
| ✕ on a row | Removes a kid (click twice). |
| Record → Download CSV | One row per kid per round: word, wrong letters, keys pressed, time, solved. Opens in Excel/Numbers. |

**Your throws:** when it is the teacher's turn, drag back on the battle picture and let go, or press **Auto throw**.

### Battle rules

- The kids throw in the order they finished their words. Team and teacher take turns while both have throws, then the remaining throws are used.
- Damage depends on where the ball hits: **tower 25**, **wall 15**, **base 10**, miss 0.
- Throws that are not used do not carry over to the next round.
- The aim shows only the start of the path: the kids still have to guess the end.

---

## For developers

```
word-catapult/
├── server/
│   ├── index.js      Express + WebSocket (/ws), prints the LAN URLs, /teacher/log.csv
│   ├── game.js       game state, phases, rules, what each browser may see
│   ├── round.js      pausable timer and letter-by-letter check
│   ├── battle.js     turns and throws (uses public/shared/physics.js)
│   ├── players.js    kids, reconnection tokens, word cleaning
│   ├── log.js        record and CSV
│   └── protocol.js   list of every message
├── public/
│   ├── shared/       physics.js (also used by the server), battle-view.js (canvas),
│   │                 socket.js (auto reconnect), sounds.js (Web Audio), base.css
│   ├── student/      tablet page
│   └── teacher/      teacher panel
└── tests/play.mjs    plays a whole game with a fake teacher and 4 fake tablets
```

- The **server decides everything**: timer, letter check, throws earned, turns, physics and damage.
  Browsers only send keys, an angle and a power.
- The **word never reaches the tablet** during the round: only its length and the letters already right.
- Phases: `setup` → `round` → `results` → `battle` → `setup` …, `over` when a castle falls.
- State lives in memory: restarting the server starts from zero (export the CSV first).
- Tests: `npm test`.
