/* storage.js — thin, safe wrapper around LocalStorage. */
window.MT = window.MT || {};
(function (MT) {
  'use strict';
  const PREFIX = 'moneytrack:';
  let memory = null; // used when LocalStorage is blocked, and by tests.html

  try {
    window.localStorage.getItem(PREFIX + 'meta');
  } catch (e) {
    memory = new Map();
  }

  MT.storage = {
    PREFIX,
    useMemory() { memory = new Map(); },
    isPersistent() { return memory === null; },

    get(name) {
      if (memory) return memory.has(name) ? memory.get(name) : null;
      return window.localStorage.getItem(PREFIX + name);
    },

    set(name, value) {
      if (memory) { memory.set(name, value); return; }
      try {
        window.localStorage.setItem(PREFIX + name, value);
      } catch (e) {
        throw new Error('Browser storage is full or blocked, so nothing was saved. Export a backup and free up some space.');
      }
    },

    remove(name) {
      if (memory) { memory.delete(name); return; }
      window.localStorage.removeItem(PREFIX + name);
    },

    /* Approximate size of MoneyTrack data (UTF-16 = 2 bytes per character). */
    usageBytes() {
      let chars = 0;
      if (memory) {
        memory.forEach((v, k) => { chars += k.length + v.length; });
      } else {
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          if (key.startsWith(PREFIX)) chars += key.length + (window.localStorage.getItem(key) || '').length;
        }
      }
      return chars * 2;
    }
  };
})(window.MT);
