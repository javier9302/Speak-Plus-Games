# Cold Trail

A detective game in English for high school and university students. A thief from the Nightjar Ring steals something, flies from city to city, and the player follows by talking to witnesses. The English practice is the game itself: reading, inferring, taking notes and explaining. All the clues are text; the pictures (suspects, and the city you are in) are only for atmosphere.

## In class

1. Open the game from the hub. Students play alone or in pairs on a phone, tablet or laptop. No login.
2. **New case** gives a random case. For a whole class, give everyone the same **code** (for example `E-K7M2P`): same code, same case. `S` is Starter, `E` is Easy and `D` is Difficult. Any five letters or numbers work, except I, O, 0 and 1.
3. Open **Teacher sheet** and type the code: route, thief, every clue and why it points there. It prints without filled backgrounds.
4. At the end, students use the five **case report** questions to speak or write.

| | Starter | Easy | Difficult |
|---|---|---|---|
| Cities in a case | 4 | 5 | 7 |
| Clues to the next city | 2, simple English; the flight cards have a city guide with the same facts | 2, direct, one is enough | 2, indirect, both needed |
| Flights offered | 3 | 4 | 5 |
| Clues about the suspect | 3 (all needed) | 4 (one spare) | 3 (all needed) |
| Wrong flights you can afford when you ask everybody | 3 | 2 | 1 |

Starter needs no knowledge of the world: everything can be solved by reading (about A1 to A2).

There are 3 places to ask in every city. The week runs from Monday 9:00 to Sunday 17:00. An interview takes 2 hours, a flight 6, a warrant 2. The player needs a warrant with the right name before the arrest, and there is only one chance. When no hours are left the case ends with "Out of time", unless the player has already found the hiding place: then the arrest is still possible.

## Editing the content (`data/`)

- `cities.json`: 40 cities, arrival text, 4 direct clues each. `starter` is the city guide and the simple clues of the Starter level.
- `facts.json`: indirect clues. `cities` = where it is true, `unsure` = arguable cities, never offered with that clue.
- `suspects.json`: 20 suspects, traits, and easy, difficult and starter clue texts.
- `story.json`: treasures, places, briefing, endings, report questions.
- `world.json`: land outline from Natural Earth (public domain).

Changing the data also changes which case an old code gives.

**Own suspect pictures:** replace `01.webp` to `20.webp` in `assets/suspects/` (vertical 5:7, all in the same style, matching the hair color and accessory in `suspects.json`). With `"pictures": false` the game uses its own drawings. City pictures are `assets/cities/<id>.webp`, with the same switch in `cities.json`. The current pictures were made with an AI image generator in Figma.

## Tests

```
node cold-trail/tests/engine.mjs   # content checks and 12,000 cases made, checked and solved
node cold-trail/tests/time.mjs     # the messages when the week runs out
node cold-trail/tests/play.mjs     # whole cases in Chromium on laptop, tablet and phone, teacher sheet, hub card
```

`tests/suspects.html` shows all the portraits.
