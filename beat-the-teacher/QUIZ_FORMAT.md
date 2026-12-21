# Quiz format — Beat the Teacher

A quiz is **one `quiz.json` file + its pictures**, in one folder. On the teacher page (`/host`) you drop the whole folder (or pick the files), the page checks everything, shrinks the pictures and sends them to the game. Nothing is saved on the server: load the quiz again for each class.

```
food-words/
├── quiz.json
├── fork.jpg
├── spoon.jpg
├── banana.jpg
└── …
```

The players are young English learners in Japan (about 4 to 10 years old), some can't read yet. **Use single words, never sentences**: a question is just the word ("play") and 4 pictures.

**Read aloud:** by default only questions with no word on screen (`listen-to-picture`) are read aloud. When the word is written (like "play"), the children read it themselves: it is not read and there is no 🔊 button. The teacher can change this on `/host` (*Read aloud*: only when there is no word · every question · never).

## The file

```json
{
  "title": "Food Words",
  "defaultTime": 20,
  "voice": "en-US",
  "questions": [
    { "type": "word-to-picture", "prompt": "fork", "answer": "fork.jpg" },
    { "type": "picture-to-word", "image": "spoon.jpg", "answer": "spoon" },
    { "type": "listen-to-picture", "say": "banana", "answer": "banana.jpg" },
    { "type": "text", "prompt": "What do you say to the waiter?", "image": "waiter.jpg",
      "answers": ["Can I have the menu, please?", "Give menu!", "Menu me.", "I am menu."], "correct": 0 }
  ]
}
```

| Field | Required | What it is |
| --- | --- | --- |
| `title` | recommended | Shown on the projector. |
| `defaultTime` | no (20) | Seconds per question, 5–120. |
| `voice` | no (`"en-US"`) | Language of the voice that reads aloud: `"en-US"`, `"en-GB"`, `"en-AU"`… |
| `questions` | **yes** | The list of questions, played in this order (1 to 300). |

## The 4 question types

Every question has 4 answer buttons (red ▲, blue ◆, yellow ●, green ■), shuffled every time.

### `word-to-picture` — read a word, tap the picture

```json
{ "type": "word-to-picture", "prompt": "play", "answer": "play.jpg" }
```

- `prompt` (required): **just the word**, shown on screen. The children read it (it is not read aloud unless the teacher picks *Read aloud: every question*).
- `say` (optional): what is read aloud in that case, if different from the prompt.
- `answer` (required): the picture file of the right answer.
- The 3 wrong pictures are picked at random from **all the other pictures you uploaded** with this quiz (never the same picture twice).

### `picture-to-word` — look at a picture, tap the word

```json
{ "type": "picture-to-word", "image": "spoon.jpg", "answer": "spoon" }
```

- `image` (required): the picture the children look at.
- `answer` (required): the right word.
- `prompt` (optional): leave it out for young learners (nothing but the picture is shown).
- The 3 wrong words are taken at random from the other questions' words (the `answer` of other picture-to-word questions and short `say` words), unless you give `"wrong"`.
- This type needs reading, so it suits the older children.

### `listen-to-picture` — hear a word, tap the picture (no text at all)

```json
{ "type": "listen-to-picture", "say": "banana", "answer": "banana.jpg" }
```

- `say` (required): what the tablet and the projector read aloud. Nothing is written on screen, so non-readers can play. A big 🔊 button repeats it.
- `answer` (required): the right picture. Wrong pictures as in word-to-picture.
- Don't add a `prompt`: it is never shown.

### `text` — a question with 2 to 4 written answers (older readers only)

Not for young beginners: it needs reading sentences. The prompt maker never uses it.

```json
{ "type": "text", "prompt": "What do you say to the waiter?", "image": "waiter.jpg",
  "answers": ["Can I have the menu, please?", "Give menu!", "Menu me.", "I am menu."], "correct": 0 }
```

- `prompt` (required): the question.
- `answers` (required): 2 to 4 different answers.
- `correct` (required): the number of the right answer, **counting from 0** (0 = the first one). You can also write the answer itself: `"correct": "Can I have the menu, please?"`.
- `image` (optional): a picture shown with the question.
- Answer positions are shuffled anyway, so you can always put the right one first.

## Optional fields for any question

| Field | Example | What it does |
| --- | --- | --- |
| `"time"` | `"time": 30` | Seconds for this question (overrides `defaultTime`). |
| `"wrong"` | `"wrong": ["spoon.jpg", "knife.jpg"]` | Fix some wrong answers (1 to 3). Picture files for word-to-picture and listen-to-picture, words for picture-to-word. The rest is still picked at random. Good for tricky pairs (fork / spoon). |
| `"say"` | `"say": "fork"` | Extra words read aloud (all types). |

## Pictures

- Any `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif` or `.svg` (iPhone `.heic` photos work only in Safari: convert them to JPG).
- **The names in the JSON must match the file names.** Capital letters don't matter (`Fork.JPG` = `fork.jpg`), folders don't matter, and a name without extension (`"fork"`) finds `fork.jpg`.
- Use simple names: lowercase, no spaces, `-` between words: `ice-cream.jpg`. With no `say`, the game reads the file name aloud at the reveal ("ice cream").
- Upload **at least 4 pictures** if the quiz has picture questions. Pictures not named in the JSON are fine: they become extra wrong-answer pictures, so 10–20 pictures on the same topic make better questions.
- Big photos are fine: the teacher page shrinks them (600 px, WebP) before sending.
- The validation panel shows ✅ pictures found, ❌ missing pictures (named in the JSON but not uploaded, with the question numbers) and ⚠️ unused pictures. The game can't start while something is ❌.

## Checklist (the panel checks all this)

- The file is valid JSON: double quotes `"…"`, commas between items, no comma after the last item, no comments.
- Every question has a `type` from the 4 above.
- `word-to-picture`: `prompt` + `answer` (picture). `listen-to-picture`: `say` + `answer` (picture). `picture-to-word`: `image` + `answer` (word). `text`: `prompt` + `answers` (2–4) + `correct`.
- Times between 5 and 120 seconds.
- Every picture named in the JSON is uploaded.
- Unknown fields (typos like `"anwser"`) are reported as ⚠️ and ignored.

Errors name the question: *Question 7: "correct" is missing: the number of the right answer, starting at 0 (0 = the first answer).*

## Asking Claude to write a quiz

**Easiest:** open the **prompt maker** (`/prompt`, or **✨ Make a quiz with AI** on the teacher page). It writes the whole prompt for you (class, topic, mix of questions, your picture names) and checks the AI's answer before you save `quiz.json`.

Or paste this into a chat with Claude, with your topic and your list of pictures:

> Write a quiz.json for my classroom game "Beat the Teacher" (format below). Topic: **animals at the zoo**. Children are 4–10 years old, English learners in Japan; some can't read. 12 questions, mixing all four types, with more `listen-to-picture` and `word-to-picture` than reading questions. Use only these picture files: **lion.jpg, elephant.jpg, giraffe.jpg, monkey.jpg, zebra.jpg, penguin.jpg, bear.jpg, snake.jpg**. Short, common words; simple sentences for `text` questions with one clearly right answer and silly-but-kind wrong ones. Give only the JSON.
>
> *(then paste this whole file)*

Tips for good quizzes:

- Start easy (listen-to-picture, word-to-picture), finish with `text` questions for the older children.
- 8–15 questions is about 10 minutes with the laser events. For **Play for a time** games, even 6–10 questions work: they repeat with new wrong answers.
- `text` answers: one right, the others clearly wrong or funny. Never trick questions.
- Give `"time": 25`–`30` to long `text` questions.

## A full example

`quizzes/sample-restaurant/` has 10 questions using every type and option (`wrong`, `time`, `correct` as text) and 13 pictures (4 of them unused on purpose). Press **Try the sample quiz** on `/host` to play it.
