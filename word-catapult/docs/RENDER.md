# Word Catapult on Render

With this setup the game runs on the internet: tablets join from **any Wi‑Fi or mobile data**.
No need for the same network as the teacher's computer, no firewall, no `npm start` before class.

Time needed: about 10 minutes, once.

---

## Before you start: which branch?

Render builds the game from a branch of the GitHub repository. Word Catapult is in the branch
`ccr-c613f606-o5c9u8` until it is merged into `main`.

- **Best:** merge it into `main` first (pull request on GitHub). Then every push to `main` updates the game.
- **Or:** create the service with the branch `ccr-c613f606-o5c9u8` (option B below). You can switch it to
  `main` later in the service's **Settings → Build & Deploy → Branch**.

## Option A: with the Blueprint (`render.yaml`)

Use this if Word Catapult is already in `main` **and** you already created the other games with the Blueprint.

1. <https://dashboard.render.com> → **Blueprints** → your `Speak-Plus-Games` blueprint → **Manual sync**
   (or wait for the automatic sync after the merge).
2. Render shows the new service `word-catapult`. It asks for **TEACHER_PIN**: write the PIN you want
   for the teacher panel (e.g. 6 digits). Press **Apply**.
3. Wait for the first deploy (2–3 minutes). Go to step "Open the game" below.

## Option B: by hand (works with any branch)

1. Go to <https://dashboard.render.com> (sign in with GitHub) → **New +** → **Web Service**.
2. Choose the repository **javier9302/Speak-Plus-Games**. If it is not listed, press
   *Configure account* and give Render access to it.
3. Fill in:

   | Field | Value |
   |---|---|
   | Name | `word-catapult` (it becomes the address: `https://word-catapult….onrender.com`) |
   | Region | **Singapore** (closest to Japan) |
   | Branch | `main`, or `ccr-c613f606-o5c9u8` if it is not merged yet |
   | Root Directory | `word-catapult` |
   | Runtime / Language | **Node** |
   | Build Command | `npm ci --omit=dev` |
   | Start Command | `npm start` |
   | Instance Type | **Free** |

4. **Environment Variables** → *Add Environment Variable*:

   | Key | Value |
   |---|---|
   | `TEACHER_PIN` | the PIN for the teacher panel (make one up, e.g. 6 digits) |
   | `NODE_VERSION` | `22` |

5. **Advanced** → **Health Check Path**: `/health`.
6. Press **Deploy Web Service** and wait until the log says **Live** (2–3 minutes).

## Open the game

At the top of the service page there is the address, e.g. `https://word-catapult-ab12.onrender.com`.

| Page | Address |
|---|---|
| Teacher panel | `https://…onrender.com/teacher` → asks for the PIN once per browser |
| Projector | `https://…onrender.com/screen` (or the 📺 button in the panel) |
| Tablets | `https://…onrender.com` → scan the QR code on the projector |

The QR code and the address in the panel use the Render address on their own.

## Good to know (free plan)

- **It sleeps after 15 minutes without visits.** The first visit then takes about a minute.
  Open the teacher panel **5 minutes before class**.
- **Everything is in memory.** When the service sleeps, restarts or deploys a new version, the game,
  the Record and the Stats are lost. Download the **CSV** and **Stats CSV** at the end of the class.
  Don't push changes to the branch during a class: each push restarts the game.
- **One game at a time.** Two teachers using the same address at the same time share one game.
  For two classes at once, create a second service (e.g. `word-catapult-2`) with the same settings.
- The paid plan **Starter** never sleeps.
- **Keep one instance.** Never scale the service to more than one instance: each would have its own game.

## Change the PIN

Service → **Environment** → edit `TEACHER_PIN` → **Save changes**. Render restarts the service
(the current game is lost). Browsers that remembered the old PIN ask for the new one.

## Problems

| What you see | What to do |
|---|---|
| The page loads for a long time | It is waking up: wait a minute and reload. |
| "Wrong PIN" | Check `TEACHER_PIN` in Render → Environment. |
| Tablets say "Connecting…" all the time | Reload the page. If it stays, open Render → **Logs** and look for errors. |
| Deploy failed | Render → **Events** → the failed deploy → read the log. Check Root Directory = `word-catapult`. |
