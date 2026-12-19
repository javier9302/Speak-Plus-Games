# Speak Plus · Contact Center Chat

A chat app for contact center role-plays in class. Students use their phones as
**Agents** and **Customers**; you watch every room live from your Mac, play the
customer yourself when needed, put any chat on the projector, and export the
transcripts after class.

It runs in two ways:
- **Online** on Render, with the Speak Plus Games hub: students join from any
  Wi-Fi or mobile data (see **6. Online on Render**).
- **On your Mac, on the classroom Wi-Fi, with no internet** (sections 1–3).

Students install nothing and make no accounts: they scan a QR code and type a PIN.

---

## 1. Install (one time only, needs internet)

1. **Install Node.js.** Go to <https://nodejs.org>, download the **LTS** version
   for macOS (it works on Apple Silicon M1/M2), open the `.pkg` file and click
   *Continue* until it finishes.
2. **Check it.** Open the **Terminal** app (press ⌘ Space, type `Terminal`, Enter)
   and type:
   ```bash
   node -v
   ```
   You should see a version like `v22.x.x`.
3. **Install the app's parts.** In Terminal, go to this folder. Easiest way: type
   `cd ` (with a space), drag the `contact-center-chat` folder from Finder into the
   Terminal window, and press Enter. Then:
   ```bash
   npm install
   ```
   This downloads three small packages into a `node_modules` folder. After this,
   **no internet is needed**: fonts, the chat library and the QR maker are all inside
   the folder.

## 2. Start it in class

**Option A, double-click:** double-click **`start.command`** in this folder.
(The first time, macOS may say it is from an unidentified developer: right-click
the file → **Open** → **Open**.) It opens the teacher dashboard for you.

**Option B, Terminal:** go to this folder (step 3 above) and type:
```bash
npm start
```

The Terminal window shows something like:

```
  ✅  Speak Plus Contact Center Chat is running.
  Teacher dashboard (on this Mac):  http://localhost:3000/teacher
  Teacher password:                 speakplus
  Students open:  http://192.168.1.23:3000/
```

**Keep this window open during class.** To stop the app: click the window and
press **Ctrl + C** (or just close it).

## 3. Steps in class

1. Open **<http://localhost:3000/teacher>** in Chrome or Safari and log in with
   the teacher password.
2. Click **+ New room** for each pair: give a name ("Line 1") and pick a
   scenario or **Free chat**. Each room gets a 4-digit **PIN**.
3. Students scan the **QR code** at the top of the dashboard (click it to make it
   big), or type the address under it. They type their **name** and the room
   **PIN**, then tap **Agent** or **Customer**. A role that is taken shows
   *"Taken by …"*.
4. If no student is the Customer, **you are the customer**: click the room tile
   (or **Open**) and type in the box at the bottom.
5. Watch the tiles. Each shows **Waiting for players**, **Active**, or a red
   **Idle** (no messages for 2 minutes: go and help).
6. **Projector:** click **Open projector window**, drag that window to the
   projector screen and double-click it (or press **F**) for full screen. Then
   choose the room with the **Projector:** menu, or click **Project** on a tile.
   With no room chosen, the projector shows the big join QR code.
   Keys on the projector window: **+** / **−** change the text size.
7. After class: **Export** on a tile (one chat) or **Export all** (a zip of all
   chats). Open a file and click **Print / Save as PDF**.

In the full-size room you can also: change a student's role, **Remove** a
student, change the scenario, **Reset chat** (clears messages, same PIN and
students), and **End room**.

### Phones that sleep or lose Wi-Fi
Nothing to do. The phone shows *"Reconnecting…"* and comes back by itself to the
same room, role and full chat. Messages typed while offline are sent when the
connection returns. Reloading the page is also safe.

### Where are the exports?
Every export is also saved in the **`exports/`** folder inside this folder, with
the date in the name (e.g. `2026-12-19_Line-1_PIN4821.html`). When you **End** or
**Reset** a room, its chat is saved there automatically first, so nothing is lost.
The transcripts use **no filled background colours** (only lines, borders and
coloured text), so they print well in black and white.

If the Mac or the app restarts in the middle of class, the rooms and chats come
back (they are kept in `data/state.json`).

---

## 4. Change things

All settings are in **`config.json`** (open it with TextEdit). After a change,
stop the app (Ctrl + C) and start it again.

| Setting | What it does |
|---|---|
| `teacherPassword` | Password for the dashboard. Change `"speakplus"` to your own. |
| `port` | `3000` by default. Change it only if 3000 is busy. |
| `idleMinutes` | After how many quiet minutes a room shows **Idle**. |
| `brand.schoolName`, `brand.appTitle` | Names shown on the pages and transcripts. |
| `brand.logo` | Path to your logo file (see below). |
| `brand.colors` | `background`, `primary` (text, agent), `accent` (customer, the "+"), `soft` (details). |

Keep the quotes `"` and commas exactly as they are. If the app says
*"config.json has a mistake"*, look for a missing or extra comma.

### Your logo
The logo now is a **placeholder** (`public/brand/logo.svg`).
Put your logo file in the **`public/brand/`** folder, for example
`public/brand/speakplus-logo.png`, and change the line in `config.json`:
```json
"logo": "public/brand/speakplus-logo.png",
```
SVG, PNG, JPG or WebP all work. A wide logo about 3:1 looks best. It is also
built into every transcript, so exported files show it even offline.

### Your own scenarios
Scenarios are in **`scenarios.json`**. To add one, copy a whole block from
`{` to `},` and change the text. Give it a new `id` (short, no spaces). The new
scenario appears the next time you click **+ New room** (no restart needed).

```json
{
  "id": "lost-card",
  "title": "Lost credit card",
  "level": "Easy",
  "customer": {
    "who": "You are ...",
    "problem": "...",
    "want": "...",
    "complication": "Halfway through, say: ..."
  },
  "agent": {
    "company": "...",
    "about": "...",
    "policies": ["...", "..."],
    "phrases": ["...", "...", "...", "...", "..."]
  }
},
```
The **Customer** only sees the customer part and the **Agent** only the agent
part. You see both.

---

## 5. Common problems

**macOS asks "Do you want the application node to accept incoming network connections?"**
Click **Allow**. If you clicked *Deny*: System Settings → Network → Firewall →
Options → find `node` → set it to *Allow incoming connections*. Restart the app.

**Phones can't open the address (it loads forever or "can't connect").**
- The phones must be on the **same Wi-Fi** as the Mac. Not mobile data (4G/5G),
  and not a "guest" Wi-Fi.
- Some school or guest Wi-Fi networks block phones from talking to each other
  ("client isolation"). Then use your phone's **Personal Hotspot**: connect the
  Mac and the students' phones to it (no internet is used for the chat).
  Restart the app so it shows the new address.
- Type the address exactly, with `http://` and the `:3000` at the end.
- If the Terminal shows more than one address, try the other one.
- Turn off any VPN on the Mac.

**"Port 3000 is already in use".** The app is already running in another
Terminal window. Close that window, or change `port` in `config.json`.

**"This Mac is not on a network".** Connect the Mac to the Wi-Fi first, then
start the app again.

**`npm: command not found`.** Node.js is not installed (step 1), or the Terminal
was open before you installed it: close Terminal and open it again.

**I forgot the teacher password.** It is in `config.json` (`teacherPassword`).

**A student joined the wrong room.** They tap **Leave** (top right) and join again,
or you **Remove** them in the full-size room.

**The Mac goes to sleep.** Keep it plugged in, or in System Settings → Lock Screen
set "Turn display off" to a longer time during class.

---

## 6. Online on Render

The app is the `contact-center-chat` service in `render.yaml` (in the main
folder of the repository), next to the hub and the other games.

**First time:**
1. In the Render dashboard, open the **Blueprint** of this repository and click
   **Sync** (or **Manual sync**). Render sees the new `contact-center-chat` service.
2. Render asks for **TEACHER_PASSWORD**: type the password you want for the
   dashboard. Online, the password in `config.json` is **not used**, because
   anybody can read that file in the repository. Without TEACHER_PASSWORD
   the app does not start (the log says so).
3. When the deploy is green, copy the service address from the top of its page
   (like `https://contact-center-chat-xxxx.onrender.com`) and check that it is
   the same as the `contact-center-chat` line in `shared/online.js`. If not, fix
   that line: the hub card uses it for its buttons.

**In class:** open the hub → *Contact Center Chat* → **Open teacher dashboard**.
The QR code on the dashboard now shows the online address. **Projector screen**
on the card opens the projector window (log in on the dashboard first, in the
same browser).

**Good to know about the free plan:**
- It **sleeps after 15 minutes** without visits. The first visit then takes
  about a minute. Open the dashboard a few minutes before class.
- Rooms and chats live **in memory**: if the service sleeps, restarts or you
  deploy a new version, they are gone. **Export all before the end of class.**
  (The `exports/` folder online is not kept either: use the downloads.)
  The paid "Starter" plan stays awake.
- Wrong passwords and wrong PINs are limited (10 passwords / 15 PINs per
  10 minutes from one device), so nobody can guess them by trying.
- To change the password later: the service → **Environment** →
  TEACHER_PASSWORD → Save (Render restarts the app).

---

## For developers

- `server/index.js`: start, web pages, exports. `server/sockets.js`: live
  messages. `server/classroom.js`: all the rules (rooms, PINs, roles, messages),
  no network code. `server/transcript.js`: printable transcript.
  `server/zip.js`: tiny zip writer.
- `public/student`, `public/teacher`, `public/projector`: the three pages.
  `public/js/common.js` and `public/css/app.css`: shared parts.
- Tests: `npm test` (rules), `npm run test:browser` (full class in Chromium with
  Playwright: teacher, 4 phones, projector, reconnect, exports; needs Playwright
  installed).
