# Beat the Teacher – Bot Chase

A quiz-show game for young English learners (about 4–10 years old) on tablets, where **the whole class is one team against the teacher's robot**. Children answer picture and listening questions on their tablet; on the projector, the robot chases their avatars around an arena. Right answers are fuel: they help your avatar run away. If the robot catches anyone, the team loses a heart. Finish the quiz with at least one heart and **you beat the teacher**.

Node.js + Express + Socket.io, one server process, no build step, no database. Quizzes and pictures live in the server's memory for the current game only.

| Page | Who | What |
| --- | --- | --- |
| `/host` | Teacher, on the laptop | Load the quiz, pick the mini-game and settings, QR code, start, pause, skip, kick |
| `/screen` | Projector / TV | Questions, the robot chase, hearts, the end screen |
| `/play` | Each child, on a tablet | Join with the QR code or the 4-digit PIN, pick an animal, answer, move during the laser |
| `/prompt` | Teacher, before class | **Prompt maker**: write a quiz with an AI chat (link "✨ Make a quiz with AI" on `/host`) |

No second screen? On `/host` press **Use this laptop as the projector**: the screen fills the laptop with a small control bar (Pause, Next, Skip, Try again).

## Make a quiz with AI (prompt maker)

Open **`/prompt`** (or **✨ Make a quiz with AI** on the teacher page):

1. **Your quiz**: topic, the children's age (can't read yet / reading a little / can read), how many of each question type (**Suggest a mix for this age** fills it in), optional target words and sentences, seconds per question and voice. **Pictures**: type the file names or press **Choose the pictures folder** (only the names are read, nothing is uploaded). No pictures yet? Untick *I already have the pictures*: the AI invents simple names and lists the pictures you need to find.
2. **Copy the prompt** and paste it into an AI chat (Claude, ChatGPT…). The prompt contains all the format rules, so you don't need to paste `QUIZ_FORMAT.md`. It asks for **single words only, never sentences** (a question is just "play" and 4 pictures), with 3 question types: listen → picture, word → picture, picture → word.
3. **Paste the AI's answer** back (all of it, the ```json block is found by itself). It is checked with the game's own rules, and sentences are refused ("Which one is a fork?" → use only "fork"; no sentence questions): picture names not in your list, missing fields with the question number, broken JSON. If something is wrong, **Copy a "please fix" message** for the AI. When it says ✅, **Save quiz.json**, put it in the folder with the pictures and drop the folder on the teacher page.

The form is remembered in the browser for next time.

## Run it on your Mac (classroom Wi-Fi)

You need **Node.js 18 or newer** (nodejs.org, the LTS installer works on M1/M2 Macs).

**Easiest:** double-click **`start.command`** in this folder (the first time: right-click → Open, because it was downloaded). It installs what it needs the first time, starts the server and opens the teacher page. Keep the black window open while you play.

**Or in Terminal:**

```bash
cd beat-the-teacher
```

```bash
npm install
```

```bash
npm start
```

The Terminal shows both addresses:

```
Teacher page (open on this laptop):  http://localhost:3000/host
Tablets join at:                     http://192.168.1.23:3000/play   (same Wi-Fi)
```

### Tablets on the same Wi-Fi

1. Open `http://localhost:3000/host` on the laptop. The QR code and link already use the laptop's Wi-Fi address (like `192.168.1.23`), not `localhost`.
2. Show the QR code: on the projector (**Open projector screen**) or on the laptop. Tablets scan it with the camera and the game opens with the PIN already filled in. Children who can't scan: open the address on the tablet and type the 4-digit PIN.
3. If the laptop has more than one network (Wi-Fi + cable), pick the right one under the QR code (**Network address**).

If tablets can't connect:

- The first time, macOS asks **"Do you want the application node to accept incoming network connections?"** → **Allow**. (Missed it? System Settings → Network → Firewall → Options → allow `node`.)
- Tablets must be on the **same Wi-Fi** as the laptop. Some school or guest Wi-Fi networks block devices from talking to each other ("client isolation"). Then use your phone's hotspot for the laptop and tablets, or play online with Render (below).
- Port 3000 busy? `PORT=3001 npm start`.

## Put it online (Render, free plan)

Online, tablets can join from any connection (school Wi-Fi with isolation, mobile data…).

1. The repository already has the service in `render.yaml` (root of the repo): **robot-run**, region Singapore, free plan, `rootDir: beat-the-teacher`, start command `npm start`, health check `/health`.
2. On render.com: **New → Blueprint**, pick this repository, and create (or sync) the `robot-run` service. No environment variables or secrets are needed: Render sets `PORT` and `RENDER_EXTERNAL_URL`, and the QR code uses that address automatically.
   - Without the blueprint: **New → Web Service**, this repository, Root Directory `beat-the-teacher`, Runtime Node, Build Command `npm ci --omit=dev`, Start Command `npm start`, Instance Type Free.
3. Open `https://robot-run.onrender.com/host` (Render shows the exact address at the top of the service; it adds a few letters if the name is taken).

Free-plan notes:

- **It sleeps after 15 minutes without visitors** and takes about a minute to wake up. Open `/host` a few minutes before class.
- **Nothing is stored on the server's disk** (Render's free disk is wiped on every restart). The quiz and pictures are in memory only. If the server restarts or sleeps during a break, the teacher page gets its PIN back and **sends the quiz again by itself** (it keeps the prepared pictures while the page is open). Tablets reconnect on their own.
- Keep one instance (the default): all game rooms live in that one process.

## How a game goes

1. **Load a quiz** on `/host`: drop the folder (or pick `quiz.json` + the pictures). The panel shows ✅ OK, ❌ missing pictures, ⚠️ unused pictures and any JSON error with the question number. Press **Load quiz into the game**. The pictures are resized in the browser (600 px, WebP) before sending. Try it with **Try the sample quiz**. How to write quizzes (also with Claude): **[QUIZ_FORMAT.md](QUIZ_FORMAT.md)**.
2. **Settings**: mini-game (Bot Chase), robot speed (Easy / Normal / Hard), team hearts (1–5), laser (off, every 2–5 questions), **game length**, tablets read aloud, go to the next question by itself.
   - **All questions once**: every question once, in the order of `quiz.json`.
   - **Play for a time** (2, 3, 5, 7, 10 or 15 minutes): the questions come in a random order and repeat until the time is up. Every round is reshuffled, the same question never comes twice in a row, and a repeated question gets new wrong answers (new random pictures or words) and its right answer moves to a different button. The clock (⏱ on the projector, tablets and teacher page) runs only during questions, answers and lasers, and stops on Pause. When it reaches 0 the current question finishes, then the game ends: the team wins if it still has a heart.
3. **Children join**: QR code or PIN → pick an animal (that's their name if they don't type one) → ▶ Play.
4. **Start**: every tablet loads all the pictures first (no waiting mid-question), then 3-2-1.
5. **Each question**: questions with no word on screen ("listen") are read aloud on the projector and the tablets (🔊 repeats it). When the word is written ("play"), the children read it: no voice and no 🔊 (teacher setting *Read aloud*: only when there is no word · every question · never). Tap one of the 4 coloured shapes. When everybody has answered, or the time is up, the right answer shows: happy sounds and confetti, or a kind "Nice try! The answer is…". Never a ranking.
6. **Laser** (every few questions): "LASER!", a green safe zone appears, the tablets become a joystick with a little map, and everybody has 8 seconds to run inside. Anyone outside when it fires = the team loses a heart.
7. **The end**: all questions done (or the time is up) with at least one heart → "You beat the teacher!". Hearts run out → the robot dances and the teacher page offers **Try again?**.

### Bot Chase rules

- Every avatar has a battery (fuel) that slowly runs down. Right answer → more fuel and a speed boost away from the robot (a faster answer gives more). Wrong or no answer → stuck in the mud for a moment and less fuel.
- The robot can only catch a **tired** avatar (battery almost empty, flashing red). An avatar with fuel dodges ("Whoosh!"). So hearts depend on answers, not luck: a class that answers well never loses a heart to the chase.
- Caught → the team loses 1 heart, "Oh no!", the robot goes back to the far side, and the caught child gets new fuel.
- Difficulty changes the robot's speed and how fast batteries run down. Checked with `node tools/tune-robot.mjs` (12 children, 10 questions): at 75 % right answers the team loses about 0.5 hearts on Easy and Normal and about 2.5 on Hard; at 50 % the robot usually wins.
- A sleeping or disconnected tablet is never punished: its avatar fades out and the robot ignores it.

### Robot Race (own pace)

Pick **Robot Race** instead of Bot Chase on `/host`. Every child gets **their own questions** (the whole quiz, shuffled, repeating with new answers) and answers at their own speed. The projector shows no question: just a running track, everybody's animal running, and the teacher's big robot chasing from behind.

- Everybody always runs a little slower than the robot (93 % of its speed). A right answer does **not** speed you up (it only ends a slow-down); wrong or time's up = slowed down for a moment (never stopped). Only a **boost** makes a child faster than the robot, for about 2 seconds. After each answer the tablet shows ✓ or "Nice try! The answer is…" for 1.5 s, then the next question.
- The robot goes for whoever is **closest** to it (a red **!** shows who). If it catches them, the **team** loses a heart.
- **Boosts:** 3 right answers in a row = 🚀. The boost card **fills the whole tablet** and the next question waits until the child chooses: **Me!** (a big dash) or **Help 🐶 Dog** (the dash goes to the friend closest to the robot, shown with their animal; the projector shows "🐼 helped 🦊!"). Nobody taps within 12 s → it is used for the child.
- **Levels are timed** (Minutes per level: 1–7, default **3**): everybody keeps answering until the level clock runs out, so fast children never wait. Then everybody goes to the **Laser Room**, then the next level: the robot is a bit faster and there is 15 % less time per question (never under 6 s). The projector and the teacher page show the level clock ⏱.
- **Robot speed during the race:** **🐢 Slower** / **Faster 🐇** next to Pause on the teacher page (and in the projector's control bar). Speeds: Easy, Normal, Hard, Very hard, Super.
- **Laser Room** (`minigames/laser-room.js`): no robot and no track, a room of its own. **1–4 shots** (default 3); each shot shows new safe zones, the tablets become a joystick with a little map, and everybody has 8–12 s to move. A shot fails (the team loses 1 heart) if anyone is outside a zone, or a zone has more children than its number. Afterwards everybody goes back to their place on the track. **Laser timer:** while everybody runs, a big countdown shows the seconds left on the projector (red for the last 3, with a tick) and next to **RUN!** on every tablet. The setting **Laser: seconds to run to a zone** (Bot Chase and Robot Race, can change during the game) is **Auto** (8–12 s, more for harder layouts) or 5, 8, 10, 15, 20 or 30 seconds. **Joystick too far to the side or too big for the tablet?** Two small buttons in the top corner of the tablet: **⬇ / ⬅ / ➡** puts the pad in the middle (under the map, the default), on the left or on the right, and **S / M / L** changes its size. Each tablet remembers its choice. `tests/tablet-sizes.mjs` checks that the question, the boost card and the pad fit on 7 tablet sizes. Layouts, easiest first: **one big zone** → **small zones** → **zones with spaces** (each zone says how many fit: 2 children → 1 + 1, 3 → 2 + 1, 4 → 2 + 2, 5 → 2 + 2 + 1…) → **walls** to run around → **walls + spaces**. "Harder each level" (default) uses the next layout each level; the teacher can also pick one layout. After the last level comes the **FINAL LASER**: survive it to beat the teacher. Every layout is checked so zones never overlap, walls never cover a zone and every child can reach every zone.
- The team wins after the last level (1–5, default 3) with at least one heart. A child who joins late starts answering straight away.
- Settings: robot speed, hearts, minutes per level, levels, Laser Room on/off, shots each time, and the Laser Room layout. On the teacher page **End level ▶** ends the level now; the player list shows each child's answers in this level, boosts used 🚀 and help given 🤝.
- Balance (`node tools/tune-race.mjs`, 12 children, 3 levels × 3 min): at 75 % right the team loses ~0.5 hearts on Easy, ~1.5 on Normal, ~3 on Hard; at 60 % or less it usually loses. Three struggling children among good ones cost ~2 hearts when friends share boosts, ~13 if nobody helps. Slow readers (8–18 s per answer): use Easy or 🐢 Slower.

### Teacher controls

On `/host` during a game: **Pause / Resume** (Space), **Next ▶** (→: skip the waiting), **Skip question** (nobody gains or loses), **Stop game**, robot speed and laser frequency at any time, and **✕** next to a player to remove them (click twice). Children can join late; a tablet that sleeps, reloads or loses Wi-Fi comes back as the same player (its identity is kept in `localStorage`).

## Animation

Everything on the projector is drawn in code (no image files): `public/minigames/fx.js` adds particles (sparks, stars, dust, smoke, confetti, sparkles, hearts), lightning and screen shake. The robot stomps (squash and stretch, dust from its treads); when it catches someone its arm shoots out with an electric claw, sparks fly, the screen shakes and the caught animal spins, then the robot vanishes in a puff of smoke. Runners hop, stretch and lean; boosts leave sparkle and rocket trails; help sends hearts to the friend; the laser charges with energy and fires sweeping beams; confetti for new levels and when the class wins. Only looks: nothing changes the game. With "reduce motion" switched on in the system there is no shake and fewer particles.

## Adding a mini-game

The quiz engine (`server/game.js`) knows nothing about robots. A mini-game is two files:

- `minigames/<id>.js` (server): rules and simulation. It receives `onQuestionStart`, `onQuestionResult` (who was right, how fast), `onTick`, can ask for an event between questions (`interlude`), gets movement from the tablets (`onInput`), and reports `status()` (hearts, lost). The full interface is at the top of `minigames/index.js`.
- `public/minigames/<id>.js` (browser): `createView(canvas)` draws the server's `snapshot()` on the projector; `drawMini` draws the tablet's map during an event.

Register it in `minigames/index.js` and `public/minigames/index.js`; it then appears in the picker on `/host` with its own settings. Castle Siege could keep the same quiz and hearts, with walls instead of a chase.

## Tests

```bash
npm test
```

Runs `tests/logic.mjs` (quiz format, answer options, engine, a full game) and `tests/server.mjs` (pages, PIN rooms, pictures, joining, reconnecting, kicking, nothing private served).

```bash
npm run test:browser
```

Runs three tests in Chromium:

- `tests/race.mjs`: a Robot Race (own questions, a boost shared, the Laser Room with 2 shots per level and the final laser, less time in level 2, win).
- `tests/prompt.mjs`: the prompt maker (form, pictures folder, prompt text, checking good / wrapped / wrong / broken AI answers, saving quiz.json).
- `tests/playthrough.mjs`: a full Bot Chase game with `/host`, `/screen` and 3 tablets: the sample quiz through the file picker (with a missing picture first), every question, a tablet that loses Wi-Fi, one that reloads, 3 laser events with the touch pad, the win screen, Try again, pause, kick, projector mode, and a game the robot wins. Needs Playwright with Chromium. `SHOTS=dir npm run test:browser` saves screenshots.

## Files

```
beat-the-teacher/
├── server/index.js        Express + Socket.io: pages, PIN rooms, pictures in memory, QR code, LAN address
├── server/game.js         The quiz engine (one room): phases, answers, timing, what each client sees
├── minigames/             Mini-game rules (index.js = interface and list; robot-run.js)
├── public/host/           Teacher page
├── public/screen/         Projector page
├── public/play/           Tablet page
├── public/minigames/      Mini-game drawing (projector canvas, tablet map)
├── public/shared/         quiz.js (format: validation + options, used by browser AND server),
│                          avatars.js, tts.js (Web Speech), sound.js (Web Audio), ui.js, base.css
├── quizzes/sample-restaurant/   Sample quiz (10 questions, 13 pictures)
├── tools/                 make-sample-images.mjs (draws the sample pictures), tune-robot.mjs (balance)
├── tests/                 logic.mjs, server.mjs, playthrough.mjs
├── QUIZ_FORMAT.md         The quiz format (give it to Claude to write quizzes)
├── start.command / start.bat   Double-click launchers (Mac / Windows)
└── index.html             The hub's page for this game (how to start it)
```
