# 🎄 Christmas Prize Meter

One big shared progress bar for the whole class at the Knock Christmas party.
Teachers add and subtract points from a panel on the laptop; the bar is
projected on the TV. Points **melt** (drain) while a stage runs, so the kids
have to keep going. 3 stages × 100 points, a reward at each checkpoint, and a
golden **bonus zone** (up to 130) on the last stage.

Plain HTML/CSS/JavaScript. No build, no server, no internet needed.
Every number and text is in **`config.js`**.

[日本語は下にあります ↓](#日本語)

---

## Quick start

1. Open **`control.html`** in Chrome (double-click it, or drag it into Chrome).
2. In the panel, click **🖥 Open display**. A second window opens with `index.html`.
3. Drag that window to the projector / TV screen, **click it once** (this turns
   its sound on) and press **F** for fullscreen.
4. Back on the laptop screen, use the panel: **N** starts the session
   (Opening), **N** again starts Stage 1.

Both windows must be in the **same browser** (Chrome recommended; Safari also works).
The panel is the “brain”: keep it open. Key presses in the display window are
sent to the panel, so the shortcuts work in both windows.

Optional local server (if your browser blocks something on `file://`):

```bash
npx serve .
```

Then open `http://localhost:3000/control.html`.

**Rehearsal:** click **🧪 Demo ×10** in the panel. Drain, cooldowns, the Santa
timer and the session clocks run 10× faster, so a full run takes a few minutes.
Click it again to go back to normal speed, then **Reset ALL** before the party.

**Refresh is safe:** everything is saved in `localStorage` after every action.
Reload either window at any time and it comes back where it was.
After a reload of the display, click it once again to re-enable sound
(browser rule).

### How a party runs

| Phase | What the teacher does |
|---|---|
| Opening (10 min) | **N** = Start session (session timer starts) |
| Stage 1 Craft (30 min) | **N** = Start Stage 1, then buttons **1** / **2** |
| Stage clear | Fanfare + gift opens on the display. Drain stops. Next stage stays **locked**. **H** hides the celebration. |
| Stage 2 Games (45 min) | **N** when ready. One card per station. |
| Stage 3 Goals (15 min) | **N**. After 100 points the **bonus zone** opens (up to 130, 🎁 at 110/120/130). |
| Closing (5 min) | **N** = Finish → “Merry Christmas! Thank you!” |

Rules built in:

- **Checkpoints:** a cleared stage can never be lost. Inside a stage, points never go below 0 (in the bonus zone, never below 100).
- **Drain** only runs while a stage is running and not paused.
- **Penalties** (all stages): Rule Breaker −10, Cheating −20 – red flash + buzzer on the display.
- **Free teacher steals** −3: max once per 60 s per station (the button shows the cooldown).
- **Santa's Password** has a 6-minute countdown on its card (beep at the end).
- **Undo** reverses the last action exactly (also a stage clear, as long as the next stage has not started).
- The **timers** card shows session time vs plan (105 min) and each phase vs plan. A red warning appears there (never on the display) when a phase runs over.

## Keyboard shortcuts

Global (every stage):

| Key | Action |
|---|---|
| **Space** or **P** | Pause / resume (drain) |
| **U** or **⌘Z** | Undo last action |
| **N** | Start session → Start stage → next stage → Finish |
| **H** or **Esc** | Hide the STAGE CLEAR screen |
| **M** | Mute / unmute |
| **I** | Type a custom amount (Enter = add; type −5 to subtract) |
| **F** | Fullscreen (press it in the display window) |
| **9** | 🚨 Rule Breaker −10 |
| **0** | 🙅 Cheating −20 |

Stage 1 – Craft Workshop: **1** Craft finished +15 · **2** Great teamwork / English +5

Stage 2 – Game Stations (column = station: win / lose / steal):

| Station | Keys |
|---|---|
| 🌬️ Cotton Blow | **1** win +5 · **Q** lose −2 · **Z** steal −3 |
| 🎯 Ping-pong Toss | **2** win +10 · **W** lose −3 · **X** steal −3 |
| 🥤 Cup Race | **3** win +10 · **E** lose −3 · **C** steal −3 |
| 🎅 Santa's Password | **4** win +20 · **R** time's up 0 · **V** steal −3 · **T** start/pause timer · **Shift+T** reset timer |
| 🪢 Hanging Cups | **5** +10 · **6** +5 · **7** +3 · **Y** −5 · **B** steal −3 |

Stage 3 – New Year's Goals: **1** Goal posted +10 · **2** Beautiful writing +5

The panel also shows each key on its button, and the full list under
“⌨️ Keyboard shortcuts”.

## Changing things in `config.js`

Open `config.js` in any text editor, change a value, save, and reload both
windows. If the page goes blank, a comma or quote is probably missing.

**Numbers of a stage**

```js
target: 100,          // points to clear the stage
drainAmount: 1,       // points lost…
drainEverySec: 30,    // …every 30 seconds (drainAmount: 0 = no drain)
planned: 30,          // minutes, for the timers card
```

**Buttons** (stages 1 and 3): `{ icon: '🎨', label: { en: '…', ja: '…' }, value: 15, key: '1' }`

**Stations** (stage 2): add, delete, rename or reorder entries in `stations: [ … ]`:

```js
{
  id: 'snowball',                       // any unique word
  icon: '⛄',
  name: { en: 'Snowball Throw', ja: '雪玉なげ' },
  buttons: [
    { label: { en: 'Kid wins', ja: '勝ち' },  value: 10, key: '8' },
    { label: { en: 'Kid loses', ja: '負け' }, value: -3, key: 'o' }
  ],
  stealKey: 'k',
  // steal: false,                      // hide the steal button for this station
  // timer: { minutes: 3, key: 'g' },   // optional countdown on the card
}
```

Key rule: inside one stage every key must be different, and do not use the
global keys **F M U H N I P 9 0** or Space. Free keys today in stage 2 include
**8, A, D, G, J, K, L, O, S**. `node tests/engine.test.mjs` checks this for you.

**Steal / penalties:** `steal: { value: -3, cooldownSec: 60 }` and the
`penalties` list (value and key).

**Rewards:** `reward: { icon: '📜', image: '', en: 'Diplomas!', ja: '賞状！' }`.
To show a picture, put it in `assets/` and write `image: 'assets/diploma.png'`.

**Bonus zone** (last stage): `bonus: { max: 130, milestones: [110, 120, 130] }`.

**Logo:** save your logo as `assets/logo.png` (or change `school.logo`).
Without a file the display shows the school name instead.

**Session plan:** `schedule.opening.planned`, `schedule.closing.planned`, and
`planned` in each stage (default 10 + 30 + 45 + 15 + 5 = 105 min).

**Demo speed:** `demoSpeed: 10`. **Volume:** `volume: 0.6`.

**Fresh start:** changing `storageKey` (or Reset ALL in the panel) starts from zero.

## Files

```
index.html     display (projector)
control.html   teacher panel
config.js      ALL settings
js/engine.js   rules (no DOM, tested in Node)
js/control.js  panel: owns the state, saves it, sends it
js/display.js  display: draws, plays sounds, forwards keys
js/bus.js      BroadcastChannel + localStorage link between windows
js/sound.js    Web Audio sounds (no audio files)
css/           styles
assets/        logo and reward images
tests/         engine.test.mjs (rules), browser.mjs (full run in Chromium)
```

Tests: `node tests/engine.test.mjs` · `node tests/browser.mjs` (needs Playwright).

## Troubleshooting

- **No sound:** click the display window once. Check the Mac output (HDMI/TV) and the 🔇 button.
- **Display not updating:** both windows must be in the same browser. The panel shows “● Display connected”.
- **“Another teacher panel is open”:** close the extra `control.html` tab.
- **Points not moving with keys:** click on an empty part of the panel (the custom amount box catches keys while it is focused).

---

## 日本語

クリスマスパーティー用の「クラス全員でひとつのプログレスバー」です。
先生がノートパソコンのパネルでポイントを足したり引いたりし、バーはテレビに映します。
ステージ中はポイントが少しずつ**とける（減る）**ので、子どもたちは活動を続ける必要があります。
3ステージ × 100ポイント、クリアごとにごほうび、最後のステージには金色の**ボーナスゾーン**（130まで）があります。

HTML/CSS/JavaScript のみ。ビルド・サーバー・インターネットは不要です。
数字や文章はすべて **`config.js`** にあります。

### はじめかた

1. Chrome で **`control.html`** を開きます（ダブルクリック、または Chrome にドラッグ）。
2. パネルの **🖥 Open display** をクリック。`index.html` の2つ目のウィンドウが開きます。
3. そのウィンドウをプロジェクター／テレビの画面へ移動し、**一度クリック**（音が出るようになります）して **F** で全画面にします。
4. ノートパソコン側のパネルで、**N** でセッション開始（オープニング）、もう一度 **N** でステージ1開始。

2つのウィンドウは**同じブラウザ**で開いてください（Chrome 推奨、Safari も可）。
パネルが「本体」なので、開いたままにしてください。表示ウィンドウで押したキーもパネルに送られます。

`file://` で何か動かないときは、ローカルサーバーを使えます：

```bash
npx serve .
```

その後 `http://localhost:3000/control.html` を開きます。

**リハーサル：** パネルの **🧪 Demo ×10** をクリックすると、ポイントの減少・クールダウン・サンタのタイマー・時計が10倍速になります。
本番前にもう一度クリックして通常速度に戻し、**Reset ALL** を押してください。

**再読み込みしても大丈夫：** 毎回の操作のあと `localStorage` に保存されます。
表示ウィンドウを再読み込みしたら、音を出すためにもう一度クリックしてください。

### パーティーの流れ

| 時間 | 先生の操作 |
|---|---|
| オープニング（10分） | **N** = セッション開始（タイマー開始） |
| ステージ1 クラフト（30分） | **N** = ステージ1開始、ボタン **1** / **2** |
| ステージクリア | 表示画面でファンファーレとプレゼントが開きます。減少は止まり、次のステージは**ロック**のまま。**H** でお祝い画面を閉じます。 |
| ステージ2 ゲーム（45分） | 準備ができたら **N**。ステーションごとにカードがあります。 |
| ステージ3 目標（15分） | **N**。100ポイントで**ボーナスゾーン**（130まで、110/120/130で🎁）。 |
| クロージング（5分） | **N** = 終了 →「Merry Christmas! Thank you!」 |

ルール：

- **チェックポイント：** クリアしたステージは失われません。ステージ内では0より下がりません（ボーナスゾーンでは100より下がりません）。
- **ポイントの減少**はステージ実行中（一時停止していないとき）だけ。
- **ペナルティ**（全ステージ）：ルール違反 −10、ズル −20（赤いフラッシュとブザー）。
- **先生がうばう** −3：各ステーション60秒に1回まで（ボタンに残り時間を表示）。
- **サンタのパスワード**のカードに6分のカウントダウン（終わるとビープ音）。
- **Undo** は直前の操作を元に戻します。
- **Timers** カードに予定時間（105分）との比較を表示。予定を超えると赤い警告（パネルだけ、表示画面には出ません）。

### キーボードショートカット

| キー | 操作 |
|---|---|
| **Space** / **P** | 一時停止／再開 |
| **U** / **⌘Z** | 元に戻す |
| **N** | セッション開始 → ステージ開始 → 次のステージ → 終了 |
| **H** / **Esc** | ステージクリア画面を閉じる |
| **M** | 音を消す／戻す |
| **I** | 好きな数を入力（Enter = 足す、−5 と入力すると引く） |
| **F** | 全画面（表示ウィンドウで押す） |
| **9** | 🚨 ルール違反 −10 |
| **0** | 🙅 ズル −20 |

ステージ1：**1** 作品完成 +15 · **2** チームワーク／英語 +5

ステージ2（列 = ステーション：勝ち／負け／うばう）：

| ステーション | キー |
|---|---|
| 🌬️ わたあめ吹き | **1** +5 · **Q** −2 · **Z** −3 |
| 🎯 ピンポン投げ | **2** +10 · **W** −3 · **X** −3 |
| 🥤 カップレース | **3** +10 · **E** −3 · **C** −3 |
| 🎅 サンタのパスワード | **4** +20 · **R** 時間切れ 0 · **V** −3 · **T** タイマー開始／停止 · **Shift+T** リセット |
| 🪢 ぶら下がりカップ | **5** +10 · **6** +5 · **7** +3 · **Y** −5 · **B** −3 |

ステージ3：**1** 目標をボードに貼った +10 · **2** きれいな字 +5

### `config.js` の変え方

テキストエディタで `config.js` を開き、値を変えて保存し、両方のウィンドウを再読み込みします。
画面が真っ白になったら、カンマや引用符が抜けている可能性があります。

- **ステージの数字：** `target`（クリアに必要なポイント）、`drainAmount` と `drainEverySec`（何秒ごとに何ポイント減るか。0 で減らない）、`planned`（予定の分）。
- **ボタン：** `{ icon, label: { en, ja }, value, key }`。
- **ステーション：** `stations: [ … ]` の項目を追加・削除・名前変更・並べ替えできます（`id`、`icon`、`name`、`buttons`、`stealKey`、任意で `timer: { minutes, key }`、`steal: false`）。
- **キーのルール：** 同じステージの中で同じキーは使えません。共通キー **F M U H N I P 9 0** と Space も使わないでください。`node tests/engine.test.mjs` でチェックできます。
- **ごほうび：** `reward: { icon, image, en, ja }`。画像は `assets/` に入れて `image: 'assets/diploma.png'` のように書きます。
- **ロゴ：** `assets/logo.png` として保存（または `school.logo` を変更）。ファイルがないときは学校名を表示します。
- **ボーナスゾーン：** `bonus: { max: 130, milestones: [110, 120, 130] }`。
- **リハーサル速度：** `demoSpeed`。**音量：** `volume`。

### 困ったとき

- **音が出ない：** 表示ウィンドウを一度クリック。Mac の出力先（HDMI／テレビ）と 🔇 を確認。
- **表示が変わらない：** 2つのウィンドウが同じブラウザか確認。パネルに「● Display connected」と出ます。
- **「Another teacher panel is open」：** 余分な `control.html` のタブを閉じてください。
