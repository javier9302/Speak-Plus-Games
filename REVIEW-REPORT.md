# Overnight review: Speak Plus Games

All work is on the branch `overnight-review`. `main` was not touched and nothing was deleted. The public site does not change until you merge this branch.

**The short version**

- All 13 games load and run on this computer. I found no broken game and one real spoiler, now fixed.
- The best games for English are the ones where one student has information another needs: **Escape Room, City Run and Contact Center Chat**. They are also among the quickest to set up.
- **Trade Gate and Stealth Squad are not worth their setup.** I would stop investing in them.
- Several vocabulary games ask for one word at a time. A whiteboard gives you more English per minute; the games give you attention and energy. Use them for 5 to 10 minutes, not as the lesson.

**What I could not check**

- The live online versions (the `onrender.com` addresses). This session's network blocks them, so I ran every server game locally. Open each one once before class.
- Real phones, tablets, projectors, controllers and classroom Wi-Fi. I used simulated screen sizes.
- Real students. Everything about teaching value, ages, group size and setup time is my judgement from reading and running the games, not from watching a class.

---

## 1. What changed

Newest first. To undo one: `git revert <commit>`. If you undo several, start with the newest.

| Commit | Change |
|---|---|
| `51f28bb` | **Docs**: README and CLAUDE.md match the games. Lantern Island's README said "3 of 8 stages"; all 8 are built. |
| `2cdc4e5` | **Trade Gate**: the lobby said "PRESS A", but keyboard players join with E or Enter. It now shows all three. |
| `557707a` | **Speak Plus City**: the text boxes on the phone join page had no styling. |
| `bbba50f` | **Dress Up Buddy**: "bottoms" was cut to "bott…" on small landscape tablets. |
| `6724b05` | **Word Drop**: two new example lists, "Verbs → past tense" and "Say it in a sentence". |
| `680b0e2` | **Contact Center Chat**: 10 scenarios instead of 6. New: restaurant booking, lost bag, choosing a gym plan, planning a trip. |
| `794a9ef` | **Catch the Thief**: 13 of the 14 countries have a second famous thing, chosen at random. |
| `b52b2cd` | **Trade Gate**: each gate picks from 5 or 6 questions, so a second game is different. Printed sheets still work. |
| `579dd8d` | **Escape Room**: 10 games instead of 5. |
| `0393a4a` | **Escape Room**: a sample phrase gave away the Game 1 cabinet code ("Is it four, eight, two?"). |
| `83d93de` | **City Run**: 3 clues and 3 spelling words per place (was 1 of each), 45 quiz questions (was 21). |
| `d1ac2d0` | **Homepage**: rebuilt and grouped by type, with devices, group size, setup time and best audience on each card. |

The report itself is the last commit.

**Checks.** Before each commit, I started every server and loaded 33 pages from all 13 games, looking for errors and dead links. I also ran the tests of the game I had changed, where it has any. At the end I ran all 32 test suites again: 31 passed and 1 failed. The failure was Beat the Teacher's browser test for Robot Race (`tests/race.mjs`), which did not see the first laser round. I had not changed that game, and the same test passed when I ran it again. The likely cause is the test, not the game: one of its clicks can wait too long. I did not prove this, so play one Robot Race before using it in class. Earlier in the night, Lantern Island's `senses` test also failed once with a timeout while the computer was busy; it passed in 3 re-runs and in the final run. Word Drop, City Run and Stealth Squad have no test suite. I checked the first two with small scripts, and Stealth Squad with its type check, build and level checker.

---

## 2. Inventory

"Local file" means you can double-click `index.html`. "Web page" means it needs the website or a small local web server, but no game server.

| Game | Folder | What it is | How it runs | Devices | Works? |
|---|---|---|---|---|---|
| City Run | `city-run/` | One student gives directions, a partner drives blind | Local file | PC, projector, keyboard | Yes |
| Escape Room | `escape-room/` | Two partners each see half the clues | Local file | 1 phone each | Yes |
| Speak Plus City | `speak-plus-city/` | Property board game where every move is a sentence | Web page; phones need its server | PC, projector, phones optional | Yes |
| Contact Center Chat | `contact-center-chat/` | Written customer-service role-play | Server (local or online) | PC, 1 phone each | Yes |
| Stealth Squad | `Commands/stealth-squad/` | Team sneaks past robot guards | Server, needs a build step locally | PC, projector, 1 phone each | Yes |
| Trade Gate | `trade-gate/` | Co-op pixel puzzle with question gates | Web page | PC, projector, controllers | Runs, but **unfinished**: 3 short levels |
| Cold Trail | `cold-trail/` | Reading detective game | Web page | 1 device per student or pair | Yes |
| Lantern Island | `lantern-island/` | Co-op island adventure | Server (local or online) | PC, projector, 1 phone each | Yes |
| Word Drop | `word-drop/` | Falling words, teacher taps correct answers | Local file | PC and projector, or 1 tablet | Yes |
| Beat the Teacher | `beat-the-teacher/` | Picture and listening quiz against a robot | Server (local or online) | PC, projector, 1 tablet each | Yes, with **one sample quiz only** |
| Word Catapult | `word-catapult/` | Spell a word, fire a rock | Server (local or online) | PC, 1 tablet each | Yes |
| Catch the Thief | `catch-the-thief/` | Spelling detective game for kids | Web page | 1 tablet per team | Yes; suspects are still placeholder drawings |
| Dress Up Buddy | `dress-up-buddy/` | Dress a character, print it to colour | Local file | 1 tablet each, printer optional | Yes |

**Looks unused (I deleted nothing)**

- `Commands/stealth-squad/shared/src/levels/harbor.json`: a copy of the map already inside `harborYard.ts`. Nothing loads it.
- `Commands/claude-code-prompt-stealth-squad.md`: the original request for that game. Only a record.
- Stealth Squad's lobby still offers a developer level called "Test Yard".
- `https://beat-the-teacher.onrender.com` is online but runs an older buzzer app that is not in this repository. It is easy to confuse with the real game, which is on `robot-run`.

---

## 3. Scores

1 = poor, 5 = very good. "Growth" covers both class size and how easily you can add content. "Speaking" is the English students produce.

| Game | Art | Controls | Growth | Setup | Reliability | Speaking |
|---|---|---|---|---|---|---|
| Escape Room | 4 | 4 | 4 | 5 | 5 | **5** |
| City Run | 4 | 3 | 2 | 4 | 4 | **5** |
| Contact Center Chat | 3 | 4 | 5 | 3 | 5 | 4 (written) |
| Speak Plus City | 4 | 3 | 3 | 2 | 4 | 4 |
| Lantern Island | 4 | 3 | 4 | 2 | 4 | 3 |
| Stealth Squad | 2 | 2 | 1 | 2 | 3 | 3 |
| Trade Gate | 2 | 2 | 2 | 2 | 4 | 2 |
| Cold Trail | 4 | 4 | 4 | 5 | 5 | 1 (reading: 5) |
| Word Drop | 4 | 5 | 4 | 5 | 4 | 2 |
| Beat the Teacher | 4 | 4 | 4 | 3 | 5 | 1 |
| Word Catapult | 4 | 3 | 3 | 3 | 5 | 1 |
| Catch the Thief | 3 | 4 | 4 | 4 | 5 | 1 |
| Dress Up Buddy | 4 | 5 | 2 | 5 | 5 | 1 |

---

## 4. Game by game

### Escape Room: use often
- **English:** real conversation. Partners describe colours, times, positions and symbols, and must ask when they don't understand.
- **Mechanic:** stays out of the way. The phones are not connected, so talking is the only way through.
- **2 / 6 / 15 students:** 1 pair, 3 pairs, 6 pairs plus a group of three. It scales best of all the games.
- **Weakness:** a pair can play it two or three times at most. The numbers change, but the five puzzles are always the same kind and in the same order. Ten games stop copying between pairs; they do not make it fresh. New content also means editing the code file.
- **Watch for:** partners showing each other the screen, or using Japanese. Seat them back to back.
- **Worth it over paper?** Yes. Paper information-gap sheets do the same job, but they can't check answers or give timed hints.

### City Run: use often, in small groups
- **English:** directions in real time ("Go straight, turn left, it's on your right"). Mystery and Quiz doors add descriptions and questions.
- **Mechanic:** speaking is the control. The best design in the collection.
- **2 / 6 / 15 students:** excellent for 2 to 4. With 6, four students watch. With 15 most of the class sits idle, and the limit is 4 teams.
- **Weakness:** the driver must not see the screen, so you need a separate keyboard or an extended display. The map uses only about half the width of a small projector image. Words and clues live in the code, so you can't edit them easily.
- **Predictable?** Each place had one clue, so students could learn the answers after a few games. Now there are three. The city was already random.
- **Older adults:** fine on Easy with Classic. Leave the monster off.
- **Worth it over paper?** Yes. A paper map cannot react to a wrong turn.

### Contact Center Chat: use often with adults and university students
- **English:** full written sentences with a purpose. Everyone writes at once, and you get a transcript for feedback, which no other game gives you.
- **2 / 6 / 15 students:** all fine. I found no limit on rooms.
- **Weakness:** it is typing, not speaking, and slow for people who type slowly in English. Fifteen students means seven or eight chats to watch.
- **Predictable?** Six scenarios, mostly complaints. Now ten, with four that are not complaints. You add more in `scenarios.json`.
- **Online:** the free server forgets everything when it sleeps. Export before you finish.
- **Worth it over paper?** Yes, because of the transcript. **Follow it with a spoken version of the same role-play** (see section 6).

### Speak Plus City: use occasionally
- **English:** sentences, on every action. Buying, asking for rent and negotiating are useful for adults. Each player has their own level, which suits mixed groups.
- **Mechanic:** Monopoly itself takes over between turns. Much of the time is spent counting money and waiting.
- **2 / 6 / 15 students:** best with 3 or 4. With 6, a student speaks roughly one turn in six. Not possible with 15.
- **Weakness:** it takes 1 to 2 hours, two windows, and you are the bank the whole time, so you can't take notes on errors.
- **Predictable?** No. It has 38 chance cards, 25 mystery cards, 15 missions and an editor.
- **Older adults:** a good fit, because everyone knows Monopoly. Use it without phones.
- **Worth it over a real board game?** Only if you run it as an event. Stop after 45 minutes and count the money.

### Lantern Island: improve first
- **English:** potentially very good. Clues are private and must be shared aloud. I expect many exchanges to be short ("I have the key", "Go there").
- **Mechanic:** walking, abilities, items, doors and a monster all compete with the English. The first lesson will be about learning the game.
- **2 / 6 / 15 students:** 2 to 6 on one island, or up to 4 teams. Fifteen would work only as teams, with you supporting all of them.
- **Weakness:** the longest learning curve for both you and the students, and it depends on Wi-Fi.
- **Predictable?** Low risk. About 170 questions, 20 missions in 5 packs, and codes and positions that change. All content is in data files with a good guide and a checker.
- **Older adults and low levels:** no. Too much on screen and too many rules.
- **Worth it?** Only with a group you see every week for several lessons. For one lesson, Escape Room gives more English for far less trouble.

### Stealth Squad: drop
- **English:** should be planning and warnings ("Wait! He's turning left!"). I expect mostly single words, or Japanese, because the pressure is too high to build sentences.
- **Mechanic:** takes over completely. Students who don't play games will be carried by those who do.
- **2 / 6 / 15 students:** 2 to 6 only. No use for 15.
- **Weakness:** dark maps and small text on a projector, five fixed levels with fixed guard routes (only Hard varies the waiting times), a build step to run it locally, no tests except a level checker, and levels written in code.
- **Older adults:** no.
- **Worth it?** No. Lantern Island serves the same students and has far more language content.

### Trade Gate: drop
- **English:** a few short answers per level. The rest is moving and carrying.
- **Mechanic:** the puzzle dominates.
- **2 / 6 / 15 students:** 4 at most. One keyboard covers two players; players 3 and 4 need controllers.
- **Weakness:** three short levels, tiny "GET / USE" text, and hardware you must bring and connect. The gate codes never change, so students who remember them can skip the speaking.
- **Predictable?** Each gate always asked the same question. Now it picks from 5 or 6.
- **Worth it?** No. Escape Room does the same "trade information" idea with no equipment. Keep it only if students ask for it.

### Cold Trail: use occasionally
- **English:** very good reading, no speaking unless you add it.
- **Mechanic:** supports the English. You can't solve a case without understanding the text.
- **2 / 6 / 15 students:** all fine, and everyone can play the same case from one code.
- **Predictable?** Little in the cases: 40 cities, 20 suspects. The filler text is thin, though (5 "saw nothing" lines and 12 thefts), so it will repeat after a few cases. I did not add more, because changing the data can change the cases behind codes you have already given out.
- **Older adults:** good from B1. It is calm and has no time pressure in real seconds.
- **Worth it?** Yes, in pairs on one device, with the final report spoken. Alone, it is homework.

### Word Drop: use often, for 5 minutes
- **English:** single words. One team answers at a time.
- **Mechanic:** light. It is a flashcard drill with a clock.
- **2 / 6 / 15 students:** all fine, with up to 8 teams. With 15, the fast students do the answering, so name one speaker per word.
- **Weakness:** the game cannot check answers; you do. A whiteboard is just as good for the language.
- **Predictable?** You type the words, so no.
- **Improved:** the "Say it in a sentence" list turns it into sentence practice. Use speed 1.
- **Worth it?** Yes, because setup is one minute.

### Beat the Teacher: use occasionally, with kids
- **English:** listening and reading single words. Children tap; they do not have to speak.
- **Mechanic:** the robot takes over, but at this age that is the point.
- **2 / 6 / 15 students:** all fine, limit 40, but it needs one tablet per child.
- **Weakness:** one sample quiz, so every new topic costs you preparation: words, pictures and a prompt.
- **Predictable?** The sample is, after two games. Your own quizzes shuffle wrong answers and button positions.
- **Worth it?** For review at the end of a unit. Make the class shout each word before tapping.

### Word Catapult: improve first
- **English:** spelling one word per round.
- **Mechanic:** takes over. The battle can use more time than the spelling.
- **2 / 6 / 15 students:** made for about 4. With more, children wait for their throw.
- **Weakness:** you type a word for each child every round, and there are many settings.
- **Worth it?** Not yet. A whiteboard dictation gives several times as many words in the same time.

### Catch the Thief: use occasionally, with kids
- **English:** spelling single words, plus "he/she has…" clues. No speaking except in Board mode and at the "Ask the teacher" place.
- **Mechanic:** a good balance. The story gives a reason to spell.
- **2 / 6 / 15 students:** 1 to 4 per tablet, so it depends on how many tablets you have. In a team of 4, two will watch.
- **Predictable?** The famous-thing clue was the weak point: one per country. Now 13 have two (Colombia still has only coffee). The flag clue is still fixed.
- **Weakness:** the suspects are placeholder drawings.
- **Worth it?** Yes, for children who can already write the alphabet. Turn on Board mode.

### Dress Up Buddy: use occasionally, with young kids
- **English:** listening and recognition. The app speaks and the child taps.
- **Mechanic:** simple and clear. Best controls in the collection.
- **2 / 6 / 15 students:** fine with a tablet each. With one tablet, use it on the screen and let children give orders.
- **Weakness:** one topic, clothes. After two lessons it is finished.
- **Worth it?** Yes, for one unit a year. The colouring page is the best part: "Colour the hat red" gives you real listening practice on paper.

---

## 5. Ranking

| Verdict | Games |
|---|---|
| **Use often** | 1. Escape Room · 2. City Run (2 to 4 students) · 3. Contact Center Chat · 4. Word Drop (5-minute warm-up) |
| **Use occasionally** | 5. Cold Trail · 6. Speak Plus City · 7. Beat the Teacher · 8. Catch the Thief · 9. Dress Up Buddy |
| **Improve first** | 10. Lantern Island · 11. Word Catapult |
| **Drop** | 12. Stealth Squad · 13. Trade Gate |

"Drop" means stop using and stop building. I left the files and the homepage cards in place, because removing them is your decision.

### Which game for which group

| Group | Good choices | Avoid |
|---|---|---|
| Adults over 50 | Escape Room, Speak Plus City (no phones), Word Drop at slow speed, City Run on Easy, Contact Center Chat if they type comfortably | Stealth Squad, Lantern Island, Trade Gate |
| University students | Contact Center Chat, Escape Room, Cold Trail in pairs, City Run on Hard | Trade Gate |
| Junior high | City Run, Escape Room (A2 and up), Word Drop with verbs; Lantern Island for a regular group | Contact Center Chat below A2, Cold Trail below B1 |
| Young kids | Dress Up Buddy (4 to 8), Beat the Teacher (4 to 10), Catch the Thief (6 to 10) | Everything in the Conversation group |

| Class size | Good choices |
|---|---|
| 2 students | City Run, Escape Room, Contact Center Chat |
| 6 students | Escape Room, Speak Plus City, Contact Center Chat |
| 15 students | Escape Room, Contact Center Chat, Cold Trail, Word Drop; Beat the Teacher if you have the tablets |

---

## 6. Top 3 improvements

Ordered by teaching value for the work involved. None of these is built.

1. **Contact Center Chat: "Now call them" round.** After the chat, the same pair does the same scenario aloud, back to back, with three target phrases on each card. *Work: small*, a button and one new field in `scenarios.json`. You can do it tomorrow without any code: just say "Now do it by phone".
2. **Cold Trail: partner mode.** Two students enter the same case code and choose Partner A or B. Each phone shows only some of the witnesses, so they must tell each other what they read. This turns the best reading game into a speaking game. *Work: small to medium.* The code already gives both phones the same case.
3. **Word Drop: a sentence frame on screen.** You type a frame such as "Yesterday I ___", it stays above the falling words, and the team must say the whole sentence. *Work: small.* You would use it in almost every class.

---

## 7. Bigger proposals, not built

- **City Run for a whole class.** Every pair plays at once: one phone shows the map to the navigator, and the driver marks the route on a printed grid. This fixes its only serious problem, idle students. *Medium.*
- **City Run content file.** Move words, clues and questions to a data file, or a box in the settings, so you can add your own. *Small to medium.*
- **Escape Room, second story.** New rooms with five different puzzle types (a timetable, a menu, a family photo, a recipe, a phone message). This is the only real cure for its low replay value. *Medium to large.*
- **Lantern Island quick start.** A 15-minute mission for new groups with three abilities, no monster and no inventory. If students like that, move on to the full game. *Medium.*
- **Word Catapult: more English per throw.** Load a saved word list instead of typing each round, use two or three words per throw, and shorten the battle. *Medium.*
- **Beat the Teacher quiz library.** Ten ready quizzes on common topics (animals, food, colours, family), with pictures you have the right to use. *Medium, mostly pictures.*
- **Dress Up Buddy speaking mode.** The app shows a finished outfit to one child, who describes it so a partner can copy it. *Small to medium.*
- **Trade Gate**, only if you want to keep it: random gate codes, larger text and more levels. The printed sheets would have to change. *Large for what it gives.*
- **Speak Plus City short game.** A 40-minute mode with a time limit and starting properties already dealt. *Small to medium.*

---

## 8. Decisions I made without you

| Decision | Why |
|---|---|
| Put Trade Gate and Stealth Squad under "Conversation" on the homepage | Their design depends on talking, even though I score the result low. |
| Put Cold Trail and Lantern Island under "Mixed" | One is mostly reading; the other mixes vocabulary, reading and talking. |
| Marked only Trade Gate as "unfinished" | It is the only game with clearly too little content to fill a lesson. Beat the Teacher has a note about its single sample quiz. |
| Wrote setup time, group size and "best for" myself | The repository did not have them for every game. Please correct them after real classes. |
| Added content only where a game repeated itself and the format already allowed it | You asked for replayability where it is simple. Rules, scoring and difficulty did not change. |
| Kept Trade Gate's codes fixed | Changing them would break sheets you may already have printed. |
| Did not change Cold Trail's data | A case code must keep giving the same case. |
| Left Stealth Squad's "Test Yard" and unused files in place | You asked me not to delete. |
| Left two teacher pages that are too wide on a phone (Lantern Island's host page, Word Catapult's teacher page) | They are made for a laptop. |
| Did not redraw any art | That is a design choice, not a safe fix. |
| Did not open a pull request | You did not ask for one. |

## 9. Before your next class

1. Look at the new homepage on this branch, then merge it if you like it.
2. Open each online game once and wait for it to load. The free servers sleep after 15 minutes without use, so do this again 2 minutes before class.
3. Read my new content once: 4 chat scenarios, 5 escape games, the City Run clues and the Trade Gate questions. You know your students' level better than I do.
