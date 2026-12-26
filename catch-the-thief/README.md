# Catch the Thief

A detective game in very simple English for kids aged 4–10. Each team plays its own case on one tablet: visit places in a country, solve an English puzzle at each place to unlock a clue, travel to the next country and arrest the thief before the clock runs out.

- Plain HTML, CSS and JavaScript (ES modules), no build, no login, no server of its own. Each tablet is independent.
- English only on every screen. Big text, big buttons, landscape tablet first; it also works on a laptop with a projector.
- All typing uses the game's own QWERTY keyboard (Caps, ⌫, OK). The page has no text inputs, so the tablet's own keyboard (and Japanese input) never opens. On a laptop, the real keyboard types too.
- Progress is saved on the tablet (localStorage `sp-thief-v1`), so a refresh doesn't lose the case. Settings → **Hold to reset the game** (hold for 2 seconds) starts again.

## How to open it

The game reads its content from JSON files, so it needs a web address, not a double-click:

- Online: the games page (the `speak-plus-games` static site), card **Catch the Thief**.
- On a laptop: run `python3 -m http.server` in the Games folder and go to <http://localhost:8000/catch-the-thief/>.

## Teacher sheet (answers)

`teacher.html` lists every puzzle with its answer: the picture or sentence the kids see, the question, and the answer in blue. Open it from **Settings → 📄 Teacher sheet (answers)** in the game, or from the **Teacher sheet** button on the hub card.

- **Now on this tablet:** opened on a tablet with a game in progress, it first shows the puzzles of the country the team is in, with each place and the student it belongs to. It only reads the save; it never changes the game.
- Below that, every puzzle grouped by word pack. It starts with the level and packs the tablet's game uses (or everything on another device); the buttons change what is shown.
- **🖨️ Print** gives an A4 sheet with lines and coloured text, no filled backgrounds.

## Setup (teacher, once per tablet)

| Setting | Options | Default |
|---|---|---|
| Team size | 1, 2, 3, 4 | 3 |
| Level | Easy, Hard | Easy |
| Answer mode | Tablet only · Board first, then tablet | Board first |
| Cases before the boss | 1–5 | 2 |
| Ask place name | any text | ????? |
| Word packs | each pack on/off | all on |
| New words | typed by the teacher; they become listening puzzles | none |

Then the kids type their names. The setup shows the places, countries and deadline for the team size.

## Editing the content (`data/`)

Everything the kids see comes from these files. Edit them in any text editor; the game checks them when it loads and shows what's wrong.

| File | What's in it |
|---|---|
| `countries.json` | The 14 countries: flag colours (Hard clue) and famous thing (word for Hard, emoji or drawing for Easy). `more` holds other famous things; the clue shows one of them at random, and no two countries may share one. Flags are drawn by the game. |
| `places.json` | The 10 places and their pictures. |
| `wordpacks.json` | The poster word lists and which packs start on. |
| `puzzles.json` | The puzzles for each pack: answer, line with `{}` for the blanks, picture, count, time, spoken text. The `_help` line at the top explains each field. |
| `suspects.json` | The 12 suspects, their features, the close-up crop boxes and the clue sentences. |
| `askplace.json` | The ask place text and its 3 starter questions. |
| `stories.json` | What was stolen, for each case's intro. |

## Suspect pictures

Put the pictures in `assets/suspects/` as `01-front.png`, `01-back.png` … `12-front.png`, `12-back.png` (square, at least 1024 px; the prompts are in the design doc), then set `"pictures": true` in `suspects.json`. Until then the game draws a simple placeholder from the feature table (and a missing file still falls back to it). Easy close-ups are crops of the front picture; if a close-up misses the glasses, hat, shirt or mark, change that suspect's `crops` box in `suspects.json` (`[x, y, width, height]`, fractions of the picture from 0 to 1). `tests/suspects.html` shows every suspect with all its close-ups, so you can check them at a glance (open it through the server).

To fix the boxes without typing numbers, open `tests/crops.html` (through the server): pick a suspect and a close-up, drag on the picture to draw the new box, and the preview shows exactly what the kids will see. Changed suspects get a dot. **Download suspects.json** saves the file with the new boxes; put it in `data/`.

## Status

Built in steps:

1. ✅ Hub card, setup screen, team names, on-screen keyboard, saving, long-press reset.
2. ✅ One full case: country, places, puzzles, clues (Easy pictures and Hard words), clock with "+1 hour!", travel (wrong country +6 h), arrest with flip-down cards (wrong arrest +3 h, the thief never escapes because of it), escape when the deadline passes. Placeholder suspects. A first Detective File.
3. ✅ Board mode, ask place, Detective File:
   - **Board mode** ("Board first, then tablet"): the puzzle and its blanks show, but the keyboard stays shut. The student writes the answer on their whiteboard and shows the teacher; "Teacher said OK 👍" opens the keyboard. It is free and asked once per place (a refresh keeps it). A wrong answer after that is treated as a typing slip: the blanks clear and the keyboard stays open.
   - **Ask place**: a card on every country's map, under the name typed in setup (default ?????). Locked 🔒 until every place in the country is done, then one visit for +3 h. A "Go in! / Back" step first, so a stray tap costs nothing. Inside: "Ask the teacher in English!" and the 3 starter questions from `data/askplace.json`. The app does not check anything.
   - **Detective File**: open from every screen of the case. It shows the trip so far (flags, then "?" for countries still to find), the clues for the next country, and the thief clues with how many are found (for example 3 / 5); each clue shows the flag and place where it was found. Each clue screen says "Saved in your Detective File".
4. ✅ Several cases, boss, Boss File, win and lose screens:
   - At the start the game secretly picks the boss from the 12 suspects. The first cases (1–5, "Cases before the boss" in setup) chase helpers: never the boss, never the same helper twice.
   - After each helper's arrest, "Next" shows the helper saying "I know the boss!" and one boss feature (a picture in Easy, "The boss has red hair." in Hard), saved in the **Boss File**. Each helper gives a different feature (hair, shirt, glasses, hat in random order, then he/she, which every clue sentence already says).
   - Then the **boss case** ("The boss stole …! Catch the boss!"): the intro shows the Boss File, the arrest screen shows it beside the lineup, and the Detective File always has a Boss File section.
   - The boss case **needs the Boss File** (design: "its thief clues plus the Boss File narrow the lineup down to the boss"). It gives no unique mark, its own clues use only some features, and the lineup has a look-alike who fits all of them: only the Boss File tells the two apart. `bossFeatures` in `engine.js` picks those features, and the boss order is chosen at the start so this works for every number of cases.
   - The intro of every case shows the chain: faces of the helpers caught so far, "?" for the next ones, 👑 for the boss.
   - The clock resets for every case. If a thief escapes, "Try again" starts that case again (a new helper, or the same boss) with a full clock.
   - Catching the boss shows the win screen (🏆, the boss and every helper caught) with "Play again", which starts a new game with the same settings and names.
5. ✅ Polish:
   - **Sounds**, made in code with Web Audio (`js/sound.js`, nothing to download): keys, right and wrong answers, the clock ticking on every "+N hours!", clue found, plane, "Nobody saw the thief here!", card flip, caught, escaped and the win. Settings has **🔊 Sounds: on/off** (saved on the tablet). Spoken words for the listening puzzles are separate and always on.
   - **Animations**: each screen slides in, the clue picture pops, the blanks hop on a right answer, a plane crosses the screen after a right country, confetti when a thief is caught (more for the boss), a wrong arrest card shakes. All of it is decoration: nothing waits for it, and a tablet set to reduce motion gets none of it. Sounds and confetti don't replay after a refresh.
   - **Save and resume**: letters typed but not sent come back after a refresh. If a saved game can't be opened (for example after an update that changes the data), the game goes back to setup with a note instead of a blank screen. If the browser won't save (private mode, full storage), the game still plays and Settings shows a warning.
   - **Real pictures**: ready for the PNGs (see Suspect pictures above), with `tests/crops.html` to fix the close-up boxes. Tested with stand-in pictures, including one missing file that falls back to the drawing.

## How a case is made

- Random route of 3 or 4 countries; random places in each; a puzzle from the packs that are on (each pack about as often; Alphabet puzzles only in Hard).
- Each country except the last: one place gives the flag of the next country, one its famous thing, the rest give thief clues. The last country gives only thief clues, always with the unique mark.
- Thief clues come in the design's order (he/she, hair, shirt, then glasses, hat); when a team has more clue slots than features, a feature comes again another way (another sentence, or another picture).
- Travel: 3 countries, the right one and two the thief never visits; if there is one, a decoy has the same flag colours, so Hard needs both clues.
- Lineup: the thief and 5 others, at least 2 of the same gender. Every case is checked before play (`checkCase` in `js/engine.js`): exactly one option fits the next-country clues, and the thief clues leave exactly one suspect.

## Tests

```bash
node catch-the-thief/tests/engine.mjs
node catch-the-thief/tests/play.mjs
node catch-the-thief/tests/polish.mjs
```

- `engine.mjs` (Node, no browser): makes 12,000 cases (every team size and level), checks each one can be solved and matches the design tables (places, countries, deadline, clues per country, clue order), plays each one perfectly, and checks every time cost.
- `play.mjs` (emulated iPad, landscape, touch; needs Playwright and Chromium): the setup and keyboard, then a full case for each team size (1 and 3 Easy, 2 and 4 Hard) with a wrong answer, a wrong country and a wrong arrest, checking counts, owners, blanks, that no real text field ever exists or gets focus, saving across a reload, the escape, the long-press reset and the hub card. It also plays a whole game: two helper cases, the Boss File, the boss case and the win screen.
- `polish.mjs` (emulated iPad): the sounds switch, typed letters after a refresh, the plane and confetti (and none with reduced motion), a broken save, a browser that can't save, the game with stand-in suspect pictures (one missing), and the close-up box page (an unchanged download is the same data; a dragged box changes only that box).
