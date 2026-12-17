// WebSocket that reconnects on its own (Wi-Fi drops, tablet sleeps, server restarts).

/**
 * @param {object} h
 * @param {() => void} h.onOpen      called on every (re)connection: send "hello" here
 * @param {(msg: object) => void} h.onMessage
 * @param {(online: boolean) => void} [h.onStatus]
 */
export function connect({ onOpen, onMessage, onStatus = () => {} }) {
  let ws = null;
  let delay = 500;
  let retry = null;
  let clockOffset = 0; // serverTime - localTime
  // Each message gives "server time − local time − network delay". The largest recent
  // value has the smallest delay, so it is the best guess (a few ms on a school Wi-Fi).
  let samples = [];

  function open() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const me = new WebSocket(`${proto}://${location.host}/ws`);
    ws = me;
    ws.onopen = () => {
      delay = 500;
      samples = []; // the server may have restarted
      onStatus(true);
      onOpen();
    };
    ws.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (typeof msg.now === 'number') {
        const local = Date.now();
        samples.push({ v: msg.now - local, at: local });
        samples = samples.filter((s) => local - s.at < 20000).slice(-40);
        clockOffset = Math.max(...samples.map((s) => s.v));
      }
      onMessage(msg);
    };
    ws.onclose = () => {
      if (ws !== me) return; // an older socket closing late
      onStatus(false);
      clearTimeout(retry);
      retry = setTimeout(open, delay);
      delay = Math.min(delay * 2, 4000);
    };
    ws.onerror = () => me.close();
  }

  // Coming back to the tab (iPad wakes up): reconnect at once if needed.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ws && ws.readyState > 1) {
      clearTimeout(retry);
      delay = 500;
      open();
    }
  });

  open();
  return {
    send(msg) {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
    },
    /** Server clock, so every screen shows the same countdown. */
    serverNow: () => Date.now() + clockOffset,
  };
}

/** Seconds left in the round, from the state the server sent. */
export function secondsLeft(round, serverNow) {
  if (!round) return 0;
  const ms = round.paused ? round.remainingMs : round.endsAt - serverNow;
  return Math.max(0, ms / 1000);
}

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
