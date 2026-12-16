# Word Catapult

A spelling and catapult battle game for a classroom. It runs on the local network:
the teacher's computer runs the server, and the kids use tablets with a web browser.

1. **Words**: the teacher says a word to each kid and types it in the panel. The tablet shows only
   empty boxes (one per letter). The kid types the whole word with the big A–Z keyboard (tap a box to
   change it, ⌫ to delete) and presses **Send** when every box is full. Right letters turn green and
   stay; wrong letters flash red and disappear, so the kid only looks again at the empty boxes.
   Tries are unlimited while there is time, but after a wrong Send the keyboard waits a moment
   (longer after each wrong Send in a row), so guessing at random does not pay.
2. **Results**: each kid who finishes in time earns 1 throw for the team and a medal:
   🥇 **Gold** = right at the 1st Send, 🥈 **Silver** = at the 2nd, 🥉 **Bronze** = at the 3rd or later.
   ⚡ **Fast** = Gold in less than half the round time. The medal decides the rock of the kid's throw
   (see Battle rules). Each kid who runs out of time gives 1 throw to the teacher.
3. **Battle**: the kids attack the teacher's castle and the teacher attacks theirs. Each throw is made on
   the tablet of the kid who earned it: pull back, then let go. The game ends when a castle falls.
   The teacher chooses how hard throwing is (**Easy / Normal / Challenge**): guide line, wind,
   a moving power bar, time to throw and a golden target (see Throw difficulty).
   On their turn each kid first chooses: ⚔️ **Attack** (throw), 🛡️ **Shield** (Gold only) or 🔧 **Repair**
   (Gold or Silver). If **everybody** spells their word, the team wins a prize (see Defense).

No database, no accounts, nothing to install on the tablets.

There are three pages:

| Page | Who | Address |
|---|---|---|
| Tablet | each kid | `http://<ip>:3000` |
| Teacher panel | the teacher's computer | `http://<ip>:3000/teacher` |
| Projector screen (optional) | the projector or a TV | `http://<ip>:3000/screen` |

**Online instead of the local network?** The game can also run on Render (tablets join from any
Wi‑Fi or mobile data, the teacher panel asks for a PIN). Steps: [docs/RENDER.md](docs/RENDER.md).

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
- Optional: click **📺 Projector screen** in the panel and drag that window to the projector. It shows a
  **QR code** and the address for the tablets, everybody's progress, the battle and the final awards.
  Click **Click for sound** once on that window so it can play sounds.
- Leave the Terminal window open while you play. Press `Ctrl + C` to stop.
- Port 3000 is busy? Use `PORT=3001 npm start`.

## 3. Connect the tablets

1. The tablets must be on the **same Wi‑Fi** as the Mac.
2. Scan the QR code on the projector screen with the tablet's camera, or type the **Tablets** address
   in Safari (iPad) or Chrome (Android), e.g. `http://192.168.1.23:3000`.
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
| Easy / Medium / 🌶️ Hard (next to the word) | Word difficulty, Medium by default. A **Hard** word gives the kid a bonus (see Rewards in Settings), so you can give difficult words without it feeling like a punishment. The tablet says "🌶️ Hard word = bonus!". |
| ▶ Start round | Starts the timer for everybody at once. Kids without a word watch this round. |
| ⏸ Pause / ▶ Resume | Freezes the timer. Kids cannot type while paused. |
| ⏭ Skip | Ends the round now (kids not finished = time's up). |
| ⚔️ Open battle | After the round: starts the battle. |
| 🤖 Auto throw | The computer throws for whoever's turn it is (teacher, or a kid who is away). |
| Skip throw | Loses the current throw. |
| ✏️ Next round | After the battle: the word boxes are empty for new words. |
| ⚙️ Settings | Shows or hides the settings card (see the table below). |
| 🤖 Add test bot | Adds a fake kid that types with mistakes, sends and throws by itself, to try the game without tablets. A bot without a word gets a random one when the round starts. Remove it with ✕. |
| ↺ New game | Full castles, round 1, new stats. Kids and the record stay. (Click twice.) |
| ✕ on a row | Removes a kid (click twice). |
| Live column | Green boxes = right letters, grey = typed but not sent yet. Below: the wrong letters of each Send, e.g. `Send 1: pos 2 L→X` (the box needed L, the kid typed X). |
| Record → Download CSV | One row per kid per round: word, number of Sends, wrong letters by Send and position (`(1) pos 2: L→X`, expected→typed), keys pressed, time, medal (Gold/Silver/Bronze/Timeout), Fast yes/no, the action chosen (Attack / Shield / Repair, "(auto)" when the 8 s ran out), the kid's throw: rock, zone hit, damage, the Super shot, the damage stopped by the kid's shield and the life repaired. Opens in Excel/Numbers. |
| Stats → Stats CSV | One row per kid for this game: words solved, medals, Fast, average Sends, % right letters, average and fastest time, throws, hits, damage, shields made, damage blocked, life repaired (and a "Team wall" row), plus the letter mix-ups and a list of every throw (round, who, rock, zone, points, damage, blocked). |

### Settings

| Section | Setting | Default | What it does |
|---|---|---|---|
| Round | Time | 30 s | Length of the word round. |
| Round | Tablet sounds / My sounds | on | Sound on the kids' tablets / on this computer. All sounds are made by the browser (no files): Send, wrong letters disappearing, medal, shield, repair, block in the air, wind, hits, collapse… |
| Spelling | Wait | 1 s | Keyboard wait after the first wrong Send (0–3 s). |
| Spelling | + each time | 1 s | Added for each wrong Send in a row (0–2 s): 1 s → 2 s → 3 s… |
| Spelling | up to | 5 s | Longest wait (0–8 s). All three at 0 = no wait. |
| Rewards | Gold up to Send | 1 | Gold when the word is right by this Send. |
| Rewards | Silver up to Send | 2 | Silver up to this Send; after it, Bronze. |
| Rewards | 🌶️ Hard word gives | a better medal | **A better medal**: Bronze → Silver, Silver → Gold, Gold → Gold + ⚡ Fast. Or **an extra shield** for the team (it may go over the shield maximum). |
| Rewards | Easy word: no Gold at the first Send | off | On: an Easy word right at the first Send gives Silver, not Gold. |
| Throw difficulty | Presets | Normal | **Easy**: guide line always, no wind, no power bar, no time limit, no target. **Normal**: guide line for Gold only, light wind, slow power bar, 10 s to throw. **Challenge**: no guide line, random wind, normal power bar, 6 s to throw, moving target. A preset changes all the settings in this row; you can then change one by one. |
| Throw difficulty | Guide line | Gold only | **Always** (whole path) · **Gold only** (Gold or ⚡ Fast kids see the whole path, others only the direction) · **First rounds** (whole path in the first N rounds) · **Short** (only the start) · **Off** (only an arrow for the direction). Changes at once, even during a battle. |
| Throw difficulty | Wind | Light | Chosen at the start of each battle: **Off**, **Light** (strength 1), **Strong** (2–3), **Random** (0–3), left or right. A windsock shows it (`Wind →→`). It pushes the rock in the air. |
| Throw difficulty | Moving power bar | on, Slow | The power goes up and down by itself: the kid chooses the direction by pulling back and the power by the moment of letting go. Gold = slower bar, Bronze = faster. The server works out the power from the let-go time. Speed: Slow / Normal / Fast. |
| Throw difficulty | Time to throw | 10 s | A countdown (⏱) above the catapult. At 0 the rock goes by itself, weak (**Too slow!**). Off or 5–15 s. Only for the kids' throws. |
| Throw difficulty | Golden target | Off | 🎯 on the teacher's castle: **Static** (a new place each battle) or **Moving** (slides along the castle). A hit adds the bonus (default **+15**) to the zone points, then × the rock. |
| Defense | 🛡️ Shield | on, blocks all the damage, up to 2 | Gold kids can make a shield instead of throwing. It stops the next teacher rock that **hits the castle** (all the damage, or 75 / 50 / 25 %). Up to 1–3 shields at the same time. An unused shield lasts until the end of the next battle. |
| Defense | 🔧 Repair | on, +8 | Gold or Silver kids can repair instead of throwing: + this life (1–30) to the team castle, never above the maximum. |
| Defense | 🔥 Team streak prize | on | Everybody spells their word → the team votes on the tablets: 💥 **Super shot** or 🧱 **Wall**. A tie: you choose in the panel (you can also decide before they vote). Everybody Gold → both. |
| Defense | ✋ Block in the air | Off | While your rock flies, Gold and Silver kids see a **block zone** in the sky and a big **✋ Block!** button (they can also tap the rock). One press per rock, while the rock is in the zone. **Easy / Normal / Hard** = wide / medium / narrow zone. |
| Defense | 1 kid / 2+ kids | −50 % / −100 % | Damage stopped when one kid blocks the rock, or two or more (−100 % = the rock breaks in the air). |
| Castle | Zone points | Flag 15, Window 12, Tower 10, Door 8, Wall 6, Base 4, So close 1 | Points for each part of the castle (0–50). **Reset to default** puts back all the rock and zone values. |
| Castle | Big / Normal / Small × | 1.5 / 1 / 0.6 | Damage multiplier of each rock (0–3). |
| Castle | Teacher throws | Normal rock | The rock of the teacher's throws. |
| Castle | Life | Auto | **Auto** = kids who play the first round × 25 × throw difficulty × defense (rounded to 5). Throw difficulty: guide line (Always 1, Gold only / First rounds 0.95, Short 0.9, Off 0.85) × wind (Off 1, Light 0.95, Random 0.9, Strong 0.85) × power bar (on 0.9). Defense (Shield or Repair on) 0.9. E.g. 4 kids: Easy, no defense = 100; Normal with defense = 75. The panel shows the sum. Type a number to choose it yourself (**Fixed**). Used at once before the first throw, otherwise from the next **New game**. |

Spelling and Rewards settings count from the next Send / the next word; zones and rocks, wind, power bar, time to throw
and golden target from the next battle; the guide line at once; Defense from the next turn.

The Settings card has six sections: **Round** (time, sounds), **Spelling** (wait after a wrong Send), **Rewards**
(medals, Hard and Easy words), **Throw difficulty**, **Defense** and **Castle** (life, zones and rocks).

### Stats and awards

- The **Stats** card fills in live during the game. **Letters to practise** lists the mix-ups, e.g. `B→D ×3`
  means the word needed a B and the kids typed D three times.
- When a castle falls, the projector, the panel and every tablet show the result. Each tablet shows that kid's
  own card: words, right letters, hits, the medal of each round, Sends per word, zones hit, actions chosen
  (⚔️ 🛡️ 🔧) and the kid's own letters to practise.
- Awards, shared out so that more kids get one (a kid who has one is skipped while another kid qualifies):

  | Award | For |
  |---|---|
  | 📝 Super Speller | most Golds |
  | 🎯 First Try | most words right at the first Send in a row (2 or more) |
  | 💥 Castle Crusher | most damage |
  | 👁️ Sharp Eye | most hits on the flag, the window or the golden target |
  | 🛡️ Guardian | most damage stopped (shield, block in the air) or life repaired |
  | ⚡ Lightning Fingers | most ⚡ Fast marks |
  | 💪 Never Give Up | most extra Sends on words that were finished in the end |
- Stats start again with **New game**. The Record keeps everything until you press **Clear** or stop the server.

**Your throws:** when it is the teacher's turn, drag back on the battle picture and let go, or press **Auto throw**.

### Battle rules

- The kids throw in the order they finished their words. Team and teacher take turns while both have throws, then the remaining throws are used.
- Damage = **points of the zone hit × the rock**. Each castle has seven zones:

  | Zone | Points | Size |
  |---|---|---|
  | 🚩 Flag (top of the tower) | 15 | very small |
  | 🪟 Window of the tower | 12 | small |
  | 🗼 Tower (and its roof) | 10 | medium |
  | 🚪 Door (in the wall, on the side facing the enemy) | 8 | small |
  | 🧱 Wall | 6 | big |
  | 🪨 Base | 4 | big |
  | 👣 So close (the ground just in front of the castle) | 1 | strip |

- The kid's medal decides the rock: 🥇 Gold = **big rock ×1.5** (bigger, so it touches the small targets
  more easily), 🥈 Silver = **normal rock ×1**, 🥉 Bronze = **small rock ×0.6**. Rocks have a gold, silver or
  bronze rim. When a rock touches two zones at once, it counts the one with more points.
  Damage is rounded, at least 1 (e.g. Flag with a big rock = 23, Base with a small rock = 2).
- The teacher throws a normal rock (change it in Settings).
- A floating text shows the zone and the damage, e.g. **Flag! +23**.
- With castle life on Auto, a game should last about **7–8 rounds** whatever the number of kids and the
  settings: more kids means more throws per round, but also more life; harder throwing or defense means
  fewer hits, and less life. (The factors are estimates: if your games are too long or too short, type a life.) Want a shorter game? Choose **Fixed** and a lower number
  (e.g. 60 with 4 kids ≈ 4–5 rounds); a longer one, a higher number.
- Throws that are not used do not carry over to the next round.
- Life bars slide down, holes appear in the stones as a castle loses life, and at 0 it falls down.
- The guide line, wind, power bar, time to throw and golden target depend on **Throw difficulty** (Settings).
  With the whole guide line on, the kid sees where the rock goes, wind included.
- 🎯 Golden target: points of the zone under it + 15, × the rock (e.g. on the tower with a big rock: (10 + 15) × 1.5 = 38).
  A hit shows **Bullseye!** and gold confetti.

### Defense

- On their turn a kid's tablet shows three big buttons. Actions the kid's medal does not allow are grey with a 🔒
  and the medal needed. After **8 s** without a choice: Attack.

  | Action | 🥇 Gold | 🥈 Silver | 🥉 Bronze | What it does |
  |---|---|---|---|---|
  | ⚔️ Attack | ✓ | ✓ | ✓ | Throws the kid's rock. |
  | 🛡️ Shield | ✓ | – | – | Stops the next teacher rock that hits the castle (setting: all or a part). Uses the kid's throw. |
  | 🔧 Repair | ✓ | ✓ | – | +8 life for the team castle (not above the maximum; grey when the castle is full). Uses the kid's throw. |

- Shields are domes of light over the kids' castle (on every screen), at most 2. A shield is used only when a
  teacher rock hits the castle ("So close" does not use it), and lasts until the end of the next battle.
- **Team streak**: when every kid who played (and is still connected) spells the word, the team votes on the
  results screen. 💥 **Super shot** = one extra throw with a **giant rock ×2**, first in the battle; the kids take
  turns to throw it. 🧱 **Wall** = a bar of light in front of the castle that stops the next **2** teacher rocks
  completely (before any shield); it lasts until the end of the next battle. Everybody Gold = both prizes.
- ✋ **Block in the air** (optional, Settings → Defense): while a teacher rock flies, the kids who got Gold or
  Silver this round see a band in the sky (the block zone, green with "NOW!" while the rock is inside) and a
  big Block button. Each kid has **one** press per rock. One good press = −50 % (the rock cracks), two = −100 %
  (it breaks). What is left can still be stopped by the wall or a shield. The tablet sends the moment of the
  press with the same synced clock it uses to draw the rock, and the server checks it (±0.1 s for the screen
  and the Wi-Fi), so it is fair on every tablet.

---

## For developers

```
word-catapult/
├── server/
│   ├── index.js      Express + WebSocket (/ws), prints the LAN URLs, /teacher/log.csv
│   ├── game.js       game state, phases, rules, what each browser may see
│   ├── round.js      pausable timer and letter-by-letter check
│   ├── battle.js     turns and throws (uses public/shared/physics.js)
│   ├── bots.js       test bots (type, send, choose an action, vote, throw)
│   ├── players.js    kids, reconnection tokens, word cleaning
│   ├── log.js        record and CSV
│   ├── stats.js      stats of the current game, awards, letter mix-ups, stats CSV
│   └── protocol.js   list of every message
├── public/
│   ├── shared/       physics.js (also used by the server), battle-view.js (canvas and effects),
│   │                 socket.js (auto reconnect), sounds.js (Web Audio), stats-view.js, base.css
│   ├── student/      tablet page
│   ├── teacher/      teacher panel
│   └── screen/       projector screen (/screen)
└── tests/play.mjs    plays a whole game with a fake teacher and 4 fake tablets
```

- The **server decides everything**: timer, letter check, throws earned, turns, physics and damage.
  Browsers only send keys, an angle and a power. With the power bar on, the server ignores the power and
  works it out from the let-go time (the tablet's clock is synced with the server; at most 0.7 s ago).
- The **word never reaches the tablet** during the round: only its length and the letters already right.
  The projector gets even less during the round (which boxes are filled, no letters); words are shown after the round.
- Effects (rocks, smoke, collapse, confetti) are drawn only in the browser and never change the game.
- Phases: `setup` → `round` → `results` → `battle` → `setup` …, `over` when a castle falls.
- State lives in memory: restarting the server starts from zero (export the CSV first).
- Tests: `npm test`.
