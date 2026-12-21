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
| `countries.json` | The 14 countries: flag colours (Hard clue) and famous thing (word for Hard, emoji or drawing for Easy). Flags are drawn by the game. |
| `places.json` | The 10 places and their pictures. |
| `wordpacks.json` | The poster word lists and which packs start on. |
| `puzzles.json` | The puzzles for each pack: answer, line with `{}` for the blanks, picture, count, time, spoken text. The `_help` line at the top explains each field. |
| `suspects.json` | The 12 suspects, their features, the close-up crop boxes and the clue sentences. |
| `askplace.json` | The ask place text and its 3 starter questions. |
| `stories.json` | What was stolen, for each case's intro. |

## Suspect pictures

Put the pictures in `assets/suspects/` as `01-front.png`, `01-back.png` … `12-front.png`, `12-back.png` (square, at least 1024 px; the prompts are in the design doc). Until a picture is there, the game draws a simple placeholder from the feature table. Easy close-ups are crops of the front picture; if a close-up misses the glasses, hat, shirt or mark, change that suspect's `crops` box in `suspects.json` (`[x, y, width, height]`, fractions of the picture from 0 to 1).

## Status

Built in steps:

1. ✅ Hub card, setup screen, team names, on-screen keyboard, saving, long-press reset.
2. One full case: country, places, puzzles, clues, clock, travel, arrest (placeholder suspects).
3. Easy/Hard, Board mode, ask place, Detective File.
4. Several cases, boss, Boss File, win and lose screens.
5. Polish: sounds, animations, save/resume everywhere, real suspect pictures.

## Tests

```bash
node catch-the-thief/tests/play.mjs
```

Plays the setup on an emulated iPad (landscape, touch) and checks: the place/country/deadline numbers for each team size, typing with the on-screen keyboard, that no real text field ever exists or gets focus, saving across a reload, the long-press reset and the hub card. Needs Playwright and Chromium.
