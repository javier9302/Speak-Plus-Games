# Escape Rooms (two players)

Escape rooms for two students on two devices. The devices are **not connected**: each lock needs information from the other player's screen, so the students have to talk. English only, no school branding, no server, no build, no external requests. It works by opening `index.html` as a file or from any static host.

This is not the older `escape-room/` game (one file, 10 game numbers). They share no code.

## Status

| Milestone | State |
| --- | --- |
| 1. Engine and Room 1 (The Night Train) | Approved |
| 2. Room 2 (Room 313) | Approved |
| 3. Room 3 (Station Kappa) | Built, not tested with students yet |
| 4. Art support check | Done: `tests/art.html?room=1&player=A` |

## Pages

- `index.html`: choose a room, then Player A or Player B
- `play.html?room=1&player=A`: the game
- `teacher.html`: answers, false finishes, hints and reset. No page links to it, so students do not find it. The reset only works for the device where it is open.

## Files

- `js/rooms/roomN.js`: all the text, positions, answers and hints of a room. A new room also needs its `<script>` line in the three pages.
- `js/engine.js`: rules (progress, reveals, three wrong answers = 20 s rest, hints, saving). No DOM.
- `js/locks.js`: lock types `digits`, `letters`, `order` (levers), `clock` (hands), `place` (objects in places), `pick` (one choice per group), `toggle` (switches), `maze` (move without seeing the walls).
- `js/views.js`: close-up drawings and the lamp and gauge timing.
- `js/sound.js`: animal calls and alarm (Web Audio, only after a tap).
- `js/game.js`: the play page.

### Objects

`{ id, x, y, w, h, start, lock?, blink?, states }` in a scene of 1600 × 900. `start` is the first state, or `'hidden'`. An object with no `view` and no `lock` is decoration.

Each state: `label`, `view` (the close-up), and optionally `image` (a path such as `art/room1/door.png`; without it, a grey box with the label), `big`, `tilt`, `labelAt`, `noLock` (the lock cannot be used yet), `same` (the partner sees the same close-up on purpose). `{date}` in a text becomes the real date of the device.

### Locks

`{ id, puzzle, type, title, prompt, answer, falseAnswer?, falseText?, note?, reveal?, set?, effect?, message?, last? }`. `reveal` shows hidden objects, `set` changes the state of objects, `note` is only for the teacher page, `button` is the word on the check button, `notices` are answers with their own message that do not count as wrong. An object already on the screen can also be in `reveal`: it gets a “New” badge. What is visible is always worked out from the opened locks.

Progress is saved in localStorage as `escape-rooms-v1-<room>-<player>`.

## Adding art

Put the image in `art/` and add its path to a state in the room file, for example `closed: { label: 'Drawer', image: 'art/room1/drawer.png' }`. Nothing else changes. Use the same proportions as the object (`w` × `h`). States without an image stay as grey boxes, and so does an image that cannot be loaded. The label is then the text for screen readers. Close-ups are still drawn in code.

## Tests

```
node escape-rooms/tests/logic.mjs    # plain Node, no packages
node escape-rooms/tests/play.mjs     # both players in Chromium (Playwright), about 1 min; add `room2-phone` to run one part
```
