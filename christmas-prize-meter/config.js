/* =====================================================================
   CHRISTMAS PRIZE METER — CONFIG
   Every number, name and text you may want to change lives in this file.
   After editing: save, then reload BOTH windows (display + teacher panel).

   Tips
   - Points: positive = add, negative = subtract.  value: 0 is allowed.
   - drainEverySec: how often the bar loses `drainAmount` points while a
     stage is running.  Set drainAmount: 0 for no drain.
   - key: keyboard shortcut (one letter or digit).  Keys only need to be
     unique inside ONE stage (+ the global keys listed below), because the
     panel only shows the buttons of the current stage.
     Do not use the global keys: F, M, U, H, N, I, P and Space.
   - Emoji work as icons.  Images: put files in assets/ and write the path.
   ===================================================================== */

var PRIZE_CONFIG = {
  school: {
    name: 'Knock',                       // shown if the logo image is missing
    logo: 'assets/logo.png',             // put your logo file here (PNG/SVG/JPG)
    eventTitle: { en: 'Christmas Party', ja: 'クリスマスパーティー' }
  },

  storageKey: 'knock-prize-meter-v1',    // localStorage key (change = fresh start)

  /* Rehearsal: demo mode speeds up drain, cooldowns and timers. */
  demoSpeed: 10,

  /* Session plan (minutes).  Stage phases use `planned` in each stage. */
  schedule: {
    opening: { en: 'Opening', ja: 'オープニング', planned: 10 },
    closing: { en: 'Closing', ja: 'クロージング', planned: 5 }
  },

  /* Penalties: available in every stage. */
  penalties: [
    { id: 'rule',  icon: '🚨', label: { en: 'Rule Breaker', ja: 'ルール違反' }, value: -10, key: '9' },
    { id: 'cheat', icon: '🙅', label: { en: 'Cheating',     ja: 'ズル' },      value: -20, key: '0' }
  ],

  /* "Free teacher steals": added to every station of a stations stage
     (set steal: false on a station to hide it there). */
  steal: { icon: '🦹', label: { en: 'Free teacher steals', ja: '先生がうばう' }, value: -3, cooldownSec: 60 },

  /* ----------------------------- STAGES ------------------------------ */
  stages: [
    {
      id: 'craft',
      icon: '✂️',
      name: { en: 'Craft Workshop', ja: 'クラフト工作' },
      instruction: { en: 'Make something beautiful and speak English!', ja: 'きれいに作って、英語で話そう！' },
      target: 100,
      drainAmount: 1,
      drainEverySec: 30,
      planned: 30,                       // minutes
      reward: { icon: '💵', image: '', en: 'Knock Dollars!', ja: 'ノックドル！' },
      buttons: [
        { icon: '🎨', label: { en: 'Craft finished (beautiful!)', ja: '作品完成（きれい！）' }, value: 15, key: '1' },
        { icon: '🤝', label: { en: 'Great teamwork / English',     ja: 'チームワーク／英語' },   value: 5,  key: '2' }
      ]
    },
    {
      id: 'games',
      icon: '🎮',
      name: { en: 'Game Stations', ja: 'ゲームステーション' },
      instruction: { en: 'Choose a station and beat the teacher!', ja: 'ステーションを選んで、先生に勝とう！' },
      target: 100,
      drainAmount: 1,
      drainEverySec: 30,
      planned: 45,                       // 35 play + 10 diplomas
      reward: { icon: '📜', image: '', en: 'Diplomas!', ja: '賞状！' },
      /* Stations: add, remove, rename or reorder freely.
         timer: optional countdown shown on the station card (minutes). */
      stations: [
        {
          id: 'cotton', icon: '🌬️', name: { en: 'Cotton Blow', ja: 'わたあめ吹き' },
          buttons: [
            { label: { en: 'Kid wins', ja: '勝ち' },  value: 5,  key: '1' },
            { label: { en: 'Kid loses', ja: '負け' }, value: -2, key: 'q' }
          ],
          stealKey: 'z'
        },
        {
          id: 'pingpong', icon: '🎯', name: { en: 'Ping-pong Toss', ja: 'ピンポン投げ' },
          buttons: [
            { label: { en: 'Kid wins', ja: '勝ち' },  value: 10, key: '2' },
            { label: { en: 'Kid loses', ja: '負け' }, value: -3, key: 'w' }
          ],
          stealKey: 'x'
        },
        {
          id: 'cuprace', icon: '🥤', name: { en: 'Cup Race', ja: 'カップレース' },
          buttons: [
            { label: { en: 'Kid wins', ja: '勝ち' },  value: 10, key: '3' },
            { label: { en: 'Kid loses', ja: '負け' }, value: -3, key: 'e' }
          ],
          stealKey: 'c'
        },
        {
          id: 'password', icon: '🎅', name: { en: "Santa's Password", ja: 'サンタのパスワード' },
          buttons: [
            { label: { en: 'Kid wins', ja: '勝ち' },     value: 20, key: '4' },
            { label: { en: "Time's up", ja: '時間切れ' }, value: 0,  key: 'r' }
          ],
          stealKey: 'v',
          timer: { minutes: 6, key: 't' }    // T = start/pause, Shift+T = reset
        },
        {
          id: 'hanging', icon: '🪢', name: { en: 'Hanging Cups', ja: 'ぶら下がりカップ' },
          note: { en: 'Wild card', ja: 'ワイルドカード' },
          buttons: [
            { label: { en: '+10', ja: '' }, value: 10, key: '5' },
            { label: { en: '+5',  ja: '' }, value: 5,  key: '6' },
            { label: { en: '+3',  ja: '' }, value: 3,  key: '7' },
            { label: { en: '−5',  ja: '' }, value: -5, key: 'y' }
          ],
          stealKey: 'b'
        }
      ]
    },
    {
      id: 'goals',
      icon: '🌅',
      name: { en: "New Year's Goals", ja: '新年の目標' },
      instruction: { en: 'Write your goal for next year and post it on the board!', ja: '来年の目標を書いて、ボードに貼ろう！' },
      target: 100,
      drainAmount: 1,
      drainEverySec: 60,                 // very gentle: this stage is made to WIN
      planned: 15,
      reward: { icon: '🎁', image: '', en: 'Gifts!', ja: 'プレゼント！' },
      /* Bonus zone above the target (only on the last stage). */
      bonus: {
        max: 130,
        milestones: [110, 120, 130],     // a small "BONUS GIFT!" pops at each
        text: { en: 'BONUS ZONE – extra gifts!', ja: 'ボーナスゾーン – おまけのプレゼント！' }
      },
      buttons: [
        { icon: '📌', label: { en: 'Goal posted on the board', ja: '目標をボードに貼った' }, value: 10, key: '1' },
        { icon: '✍️', label: { en: 'Beautiful writing',        ja: 'きれいな字' },          value: 5,  key: '2' }
      ]
    }
  ],

  /* ----------------------------- TEXTS ------------------------------- */
  texts: {
    stageClear:   { en: 'STAGE CLEAR!', ja: 'ステージクリア！' },
    allClear:     { en: 'ALL STAGES CLEAR!', ja: 'ぜんぶクリア！' },
    yourReward:   { en: 'Your reward', ja: 'ごほうび' },
    bonusGift:    { en: 'BONUS GIFT!', ja: 'ボーナスプレゼント！' },
    waiting:      { en: 'Get ready…', ja: 'じゅんびしてね…' },
    paused:       { en: 'PAUSED', ja: 'いちじていし' },
    nextLocked:   { en: 'Next stage coming soon…', ja: 'つぎのステージはもうすぐ…' },
    closing:      { en: 'Merry Christmas! Thank you!', ja: 'メリークリスマス！ありがとう！' },
    drainLabel:   { en: 'Points melt in', ja: 'ポイントがとけるまで' },
    custom:       { en: 'Teacher', ja: '先生' }
  },

  /* Sound volume 0–1 */
  volume: 0.6
};

if (typeof module !== 'undefined') module.exports = PRIZE_CONFIG;
