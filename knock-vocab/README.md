# Knock Vocab — Eiken word practice

A small web app for one young learner (or a few) to practise Eiken 5 and Eiken 4
words on an iPad, about 15 minutes a day. A Google Sheet is the database, and
Google Apps Script (attached to that Sheet) runs the app. There is no other server.

**How a card works**
1. The word appears very large. The child taps **I can read!** (green ✓), **Almost!** (yellow ~) or **Not yet** (coral ✗).
2. A big **▶ Play** button says the word (US English voice, a bit slower than normal). The child thinks about the meaning and taps **I know it!**, **A little** or **New word!**.
3. A short "Great! ★" message. If the setting is on (it is at first), the Japanese meaning appears so a parent can check, and the child taps **Next**.

A session is: words that are due first (oldest first), then up to `daily_new` new words, and it ends after 25 cards or 15 minutes with **Done for today! ★**.

## Files

| File | What it is |
|---|---|
| `Code.gs` | Server code: `setup()`, `importSeed()`, login, today's cards, saving answers, parent numbers. |
| `Tests.gs` | `runAllTests()` checks the spaced-repetition rules. Run it from the Apps Script editor. |
| `index.html`, `css.html`, `js.html` | The app page, its styles, and its script (all UI text is in the `T` dictionary at the top of `js.html`). |
| `words_seed.csv` | Starter list: 692 Eiken 5 words and 763 Eiken 4 words, with Japanese and a phonics pattern. |
| `appsscript.json` | Apps Script settings (time zone Asia/Tokyo, web app access). |
| `.clasp.json.example`, `.claspignore` | Settings for clasp, the tool that copies these files to Google. |
| `tests/` | Optional checks you can run on a computer with Node (not sent to Google). |

## One-time setup

You need a Google account and a computer (Mac or Windows) for the setup. After that, the iPad only needs the web address.

### 1. Install Node.js and clasp

1. Install Node.js (the "LTS" version) from <https://nodejs.org>.
2. Open Terminal (Mac) or Command Prompt (Windows) and install clasp:

```bash
npm install -g @google/clasp
```

3. Turn on the Apps Script API for your account: open <https://script.google.com/home/usersettings> and switch **Google Apps Script API** to **On**.

### 2. Log in to clasp

```bash
clasp login
```

A browser window opens. Choose your Google account and click **Allow**. When it says you are logged in, close the tab.

### 3. Create the Sheet and its script

1. Go to <https://sheets.new> to make a new Google Sheet. Name it, for example, "Knock Vocab".
2. In the Sheet, open **Extensions → Apps Script**. A new tab opens with the script editor (this script is "bound" to the Sheet).
3. In the script editor, click the gear icon (**Project Settings**) and copy the **Script ID**.
4. In this folder, copy `.clasp.json.example` to a new file called `.clasp.json` and paste your Script ID in place of `PASTE_YOUR_SCRIPT_ID_HERE`.

(`.clasp.json` stays only on your computer: it is listed in `.gitignore`.)

### 4. Send the code to Google

In Terminal, go to this folder and push:

```bash
cd knock-vocab
```

```bash
clasp push
```

If it asks whether to overwrite the manifest, answer **yes**. Reload the script editor tab: you should see `Code.gs`, `Tests.gs`, `index`, `css`, `js`, `words_seed` and `appsscript.json`.

`words_seed.csv` arrives in Apps Script as a file called `words_seed` (the `htmlExtensions` line in `.clasp.json` does that). Don't use `clasp pull`: it would bring it back as `words_seed.html`.

### 5. Build the Sheet and load the words

In the script editor:

1. Choose **setup** in the function menu at the top and click **Run**. The first time, Google asks for permission: click **Review permissions**, choose your account, then **Advanced → Go to (project name)** and **Allow**. (Google shows this warning for every script you write yourself.)
2. Choose **importSeed** and click **Run**. The Words tab fills with about 1,450 words.
3. Choose **runAllTests** and click **Run**. The Execution log should show four `PASS` lines.

`setup()` only adds missing tabs and missing header columns. It never deletes anything, so you can run it again at any time (for example after adding a user, so the Summary tab gets a row for them).

`importSeed()` skips any `word_id` that is already in Words, so running it again never makes duplicates and never overwrites your edits.

### 6. Add the child

In the **Users** tab add one row:

| code | pin | display_name | level | daily_new | active |
|---|---|---|---|---|---|
| sky7 | 2580 | Sky | 5 | 5 | TRUE |

* `code`: a made-up login code, **not** the child's real name.
* `pin`: 4 or more digits. (The column is plain text, so a PIN like `0123` keeps its zero.)
* `display_name`: a nickname only.
* `level`: `5` or `4`. A level-4 child gets the unseen level-5 words first, then level-4 words (change `INCLUDE_EASIER_LEVEL` in `Code.gs` to `false` to get only level-4 words).
* `daily_new`: new words per day (5 to start).
* `active`: `TRUE`. Set `FALSE` to block the login.

Then run **setup** once more so the **Summary** tab gets a row for this user.

Never store names, emails or birthdays in the Sheet.

### 7. Deploy as a web app

In the script editor: **Deploy → New deployment** → gear icon → **Web app**.

* Description: anything, for example "v1".
* **Execute as: Me**
* **Who has access: Anyone**

Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).

You can also deploy from Terminal:

```bash
clasp create-deployment --description "v1"
```

**Updating later:** after `clasp push`, the `/exec` address still runs the old version until you update the deployment: **Deploy → Manage deployments** → pencil icon → **Version: New version** → **Deploy**. The address stays the same.

"Anyone" means anyone with the address can open the login page, but they can't see any data without a code and PIN. After 5 wrong PINs, that code is locked for 10 minutes.

### 8. Put it on the iPad

1. Open the `/exec` address in **Safari**.
2. Log in with the code and PIN. The iPad remembers the login.
3. Tap the Share button → **Add to Home Screen**. Now it opens like an app.

## Everyday use

* The child opens the app and plays until **Done for today! ★**.
* **Parents** (bottom right): press and hold for about one second. It shows today's session, the streak, the number of words in each category, and the list of words the child knows but can't read yet, grouped by phonics pattern. It also has the Japanese-meaning setting, **Practice again now**, and **Log out**.
* **EN / 日本語** at the top switches the language of the buttons and menus. The English word on the card always stays in English.
* The coloured dot at the top shows saving: green = saved, yellow = saving, red = offline (the answers wait on the iPad and are sent in order when the connection comes back).

## The Sheet

| Tab | What it holds |
|---|---|
| Users | Logins (see above). |
| Words | The word list. Edit freely. New words are taught **in this order** (top to bottom, within each level), so move rows to change the order. Set `active` to `FALSE` to skip a word. Keep each `word_id` unique and don't change it once the word is in use. |
| Progress | One row per child and word: last answers, category, Leitner box, next due date, times seen. |
| Reviews | Every answer, with time and session. |
| Sessions | One row per session: start, end, cards, new words, minutes. |
| Summary | Formulas per child: words in each category, words due today, current streak (days in a row). |

**Categories**

| Category | Read | Meaning |
|---|---|---|
| mastered | green | green |
| knows_cant_read (the phonics practice list) | not green | green |
| reads_new_meaning | green | not green |
| new | not green | not green |

**Spaced repetition (Leitner boxes 1–5, waiting 1, 2, 4, 8, 16 days)**

* Both answers green → one box up (top is box 5) and wait that box's number of days.
* Any yellow (and no coral) → same box, back tomorrow.
* Any coral → back to box 1, back tomorrow.
* A brand-new word starts in box 1, so a new word with two greens goes to box 2 (back in 2 days).

The numbers are at the top of `Code.gs` (`INTERVALS`, `MAX_CARDS`, `SESSION_MINUTES`).

**About the word list.** It was written from general knowledge of common beginner English, not copied from any book, app or website. The `phonics_pattern` values were set by simple spelling rules, so some will be wrong: please check them. Patterns used: `sight` (learn by sight), `short_a` … `short_u`, `a_e` `i_e` `o_e` `u_e` (magic e), vowel teams (`ee` `ea` `ai` `ay` `oa` `oo` `ou` `ow` …), r-controlled (`ar` `or` `er` `ir` `ur`), digraphs (`sh` `ch` `th` `ck` `ng` …), `multi` (longer words) and `phrase`.

## Checking changes on a computer (optional)

With Node installed, from this folder:

```bash
node tests/local-test.mjs
```

```bash
node tests/browser-test.mjs
```

The first runs `Code.gs` and `Tests.gs` against a pretend Sheet. The second plays a session in a browser (needs Playwright). Neither touches your real Sheet.

## Good to know

* The app needs the internet to open. If the Wi-Fi drops during a session, it keeps going and saves later.
* Safari may clear saved website data if the app isn't opened for several weeks; then just log in again.
* Speech uses the iPad's own voices. For a better voice: **Settings → Accessibility → Spoken Content → Voices → English** and download a US voice (for example "Samantha").
