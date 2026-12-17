/* Messages between the display window and the teacher panel.
   Uses BroadcastChannel, plus a localStorage fallback (some browsers do
   not share BroadcastChannel between file:// pages). */
(function () {
  'use strict';
  function Bus(name) {
    var self = this;
    var me = Math.random().toString(36).slice(2);
    var seen = {};
    var seenList = [];
    var listeners = [];
    var bc = null;
    try { bc = new BroadcastChannel(name); } catch (e) { bc = null; }

    function deliver(msg) {
      if (!msg || msg._from === me || seen[msg._id]) return;
      seen[msg._id] = 1; seenList.push(msg._id);
      if (seenList.length > 300) delete seen[seenList.shift()];
      listeners.forEach(function (fn) { fn(msg); });
    }
    if (bc) bc.onmessage = function (ev) { deliver(ev.data); };
    window.addEventListener('storage', function (ev) {
      if (ev.key !== name + ':msg' || !ev.newValue) return;
      try { deliver(JSON.parse(ev.newValue)); } catch (e) { /* ignore */ }
    });

    /* light = BroadcastChannel only (for the frequent state messages). */
    self.send = function (msg, light) {
      msg._from = me;
      msg._id = me + ':' + Date.now() + ':' + Math.random().toString(36).slice(2, 7);
      if (bc) { try { bc.postMessage(msg); } catch (e) { /* ignore */ } }
      if (!light || !bc) {
        try { localStorage.setItem(name + ':msg', JSON.stringify(msg)); } catch (e) { /* ignore */ }
      }
    };
    self.on = function (fn) { listeners.push(fn); };
  }
  window.Bus = Bus;
})();
