/* database.js — collections, atomic commits, and every write operation. */
(function (MT) {
  'use strict';
  const SCHEMA_VERSION = 1;
  const BACKUP_VERSION = 1;
  const COLLECTIONS = ['settings', 'transactions', 'allocations', 'allocationHistory', 'notes', 'budgets', 'categories'];
  const PAYMENT_METHODS = ['Cash', 'UPI', 'Bank Transfer', 'Debit Card', 'Credit Card', 'Other'];
  const PRIORITIES = ['low', 'medium', 'high'];

  const DEFAULTS = {
    income: ['Pocket Money', 'Freelancing', 'Salary', 'Business', 'Gifts', 'Refunds', 'Other'],
    expense: ['Food & Drinks', 'Transportation', 'Shopping', 'Education', 'Entertainment', 'Mobile Recharge', 'Bills', 'Health', 'Personal', 'Travel', 'Other']
  };

  const now = () => new Date().toISOString(); // timestamps only, never calendar dates
  const uid = (prefix) => prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  function defaultCategories() {
    const stamp = '2025-01-01T00:00:00.000Z';
    const out = [];
    Object.keys(DEFAULTS).forEach((kind) => DEFAULTS[kind].forEach((name) => {
      out.push({ id: kind + '-' + slug(name), name, kind, isDefault: true, createdAt: stamp, updatedAt: stamp });
    }));
    return out;
  }

  function emptyState() {
    const t = now();
    return {
      settings: { id: 'settings', openingBalancePaise: 0, theme: 'dark', onboarded: false, createdAt: t, updatedAt: t },
      transactions: [], allocations: [], allocationHistory: [], notes: [], budgets: [],
      categories: defaultCategories()
    };
  }

  /* Reads everything. Damaged data is reported, never overwritten. */
  function read() {
    const state = emptyState();
    const problems = [];
    let found = false;
    const meta = MT.storage.get('meta');
    if (meta !== null) {
      try {
        if (JSON.parse(meta).schemaVersion > SCHEMA_VERSION) problems.push('Data was saved by a newer version of MoneyTrack.');
      } catch (e) { problems.push('The version information is unreadable.'); }
    }
    COLLECTIONS.forEach((name) => {
      const raw = MT.storage.get(name);
      if (raw === null) return;
      found = true;
      try { state[name] = JSON.parse(raw); } catch (e) { problems.push('"' + name + '" is not valid JSON.'); }
    });
    if (found && !problems.length) {
      const result = MT.validation.checkData(state);
      if (result.errors.length) problems.push(...result.errors.slice(0, 5));
    }
    // Keep the UI usable while damaged by showing an empty view.
    const view = problems.length ? emptyState() : state;
    view.problems = problems;
    return view;
  }

  let cache = null;
  const listeners = [];
  const notify = () => listeners.forEach((fn) => fn());

  /* Writes all changed collections, rolling back if any single write fails. */
  function persist(next) {
    const writes = COLLECTIONS.map((name) => [name, JSON.stringify(next[name])]);
    writes.push(['meta', JSON.stringify({ schemaVersion: SCHEMA_VERSION })]);
    const changed = writes.filter(([name, value]) => MT.storage.get(name) !== value);
    const old = changed.map(([name]) => [name, MT.storage.get(name)]);
    try {
      changed.forEach(([name, value]) => MT.storage.set(name, value));
    } catch (error) {
      old.forEach(([name]) => MT.storage.remove(name));
      old.forEach(([name, value]) => { if (value !== null) MT.storage.set(name, value); });
      throw error;
    }
  }

  /* Keeps one "expense" history event per allocation-linked expense. */
  function syncExpenseEvents(state) {
    const existing = new Map();
    state.allocationHistory.forEach((h) => { if (h.type === 'expense') existing.set(h.transactionId, h); });
    const events = state.allocationHistory.filter((h) => h.type !== 'expense');
    state.transactions.forEach((t) => {
      if (t.type !== 'expense' || !t.allocationId) return;
      const prev = existing.get(t.id);
      events.push({
        id: prev ? prev.id : uid('evt'), type: 'expense', allocationId: t.allocationId, transactionId: t.id,
        amountPaise: t.amountPaise, date: t.date, note: t.title,
        createdAt: prev ? prev.createdAt : t.createdAt, updatedAt: t.updatedAt
      });
    });
    state.allocationHistory = events;
  }

  /* Every change goes through here: copy → change → check money rules → save. */
  function commit(mutator) {
    const prev = read();
    if (prev.problems.length) {
      throw new Error('Saved data looks damaged, so changes are blocked to avoid overwriting it. Go to Settings to download it, restore a backup, or reset.');
    }
    const next = clone(prev);
    delete next.problems;
    const result = mutator(next, prev);
    syncExpenseEvents(next);
    const error = MT.calc.checkState(next, prev);
    if (error) throw new Error(error);
    persist(next);
    next.problems = [];
    cache = next;
    notify();
    return result;
  }

  const find = (list, id, what) => {
    const item = list.find((x) => x.id === id);
    if (!item) throw new Error(what + ' no longer exists.');
    return item;
  };
  const stamped = (prefix, data) => { const t = now(); return Object.assign({ id: uid(prefix) }, data, { createdAt: t, updatedAt: t }); };
  const touch = (record, data) => Object.assign(record, data, { updatedAt: now() });
  const event = (allocationId, type, amountPaise, note) =>
    stamped('evt', { allocationId, type, amountPaise, date: MT.dates.today(), note: note || '', transactionId: null });

  function activeAllocation(state, id) {
    const a = find(state.allocations, id, 'Allocation');
    if (a.status !== 'active') throw new Error('This allocation is ' + a.status + ' and can no longer be changed.');
    return a;
  }

  MT.db = {
    SCHEMA_VERSION, BACKUP_VERSION, COLLECTIONS, PAYMENT_METHODS, PRIORITIES,
    emptyState, uid,
    state() { if (!cache) cache = read(); return cache; },
    reload() { cache = read(); notify(); return cache; },
    subscribe(fn) { listeners.push(fn); },

    /* ---- income & expense ---- */
    addTransaction(data) {
      return commit((s) => {
        const keys = ['type', 'title', 'amountPaise', 'categoryId', 'date', 'allocationId'];
        const duplicate = s.transactions.some((t) =>
          Date.now() - Date.parse(t.createdAt) < 3000 && keys.every((k) => t[k] === data[k]));
        if (duplicate) throw new Error('This looks like a duplicate submission, so it was not saved twice.');
        const record = stamped('txn', data);
        s.transactions.push(record);
        return record;
      });
    },
    updateTransaction(id, data) {
      return commit((s) => touch(find(s.transactions, id, 'Transaction'), data));
    },
    deleteTransaction(id) {
      return commit((s) => {
        find(s.transactions, id, 'Transaction');
        s.transactions = s.transactions.filter((t) => t.id !== id);
      });
    },

    /* ---- allocations ---- */
    createAllocation(data) {
      return commit((s) => {
        const record = stamped('alc', Object.assign({}, data, { status: 'active' }));
        s.allocations.push(record);
        const e = event(record.id, 'created', record.amountPaise, record.title);
        e.date = record.date;
        s.allocationHistory.push(e);
        return record;
      });
    },
    editAllocation(id, details) {
      return commit((s) => {
        const a = find(s.allocations, id, 'Allocation');
        const { title, purpose, date, targetDate, priority, notes } = details;
        s.allocationHistory.forEach((h) => { if (h.allocationId === id && h.type === 'created') { h.date = date; h.note = title; } });
        return touch(a, { title, purpose, date, targetDate, priority, notes });
      });
    },
    changeAllocationAmount(id, newAmountPaise, note) {
      return commit((s) => {
        const a = activeAllocation(s, id);
        const delta = newAmountPaise - MT.calc.allocationStats(s, a).amount;
        if (delta === 0) throw new Error('The new amount is the same as the current amount.');
        s.allocationHistory.push(event(id, 'changed', delta, note));
        touch(a, {});
      });
    },
    releaseAllocation(id, amountPaise, note) {
      return commit((s) => {
        const a = activeAllocation(s, id);
        const { remaining } = MT.calc.allocationStats(s, a);
        if (amountPaise <= 0 || amountPaise > remaining) throw new Error('You can release at most ' + MT.money.format(remaining) + '.');
        s.allocationHistory.push(event(id, 'released', amountPaise, note));
        touch(a, {});
      });
    },
    closeAllocation(id, status) {
      return commit((s) => {
        if (status !== 'completed' && status !== 'cancelled') throw new Error('Unknown status.');
        const a = activeAllocation(s, id);
        const { remaining } = MT.calc.allocationStats(s, a);
        s.allocationHistory.push(event(id, status, remaining, a.title));
        touch(a, { status });
      });
    },

    /* ---- notes, budgets, categories, settings ---- */
    saveNote(id, data) {
      return commit((s) => {
        if (id) return touch(find(s.notes, id, 'Note'), data);
        const record = stamped('note', Object.assign({ pinned: false }, data));
        s.notes.push(record);
        return record;
      });
    },
    togglePin(id) { return commit((s) => { const n = find(s.notes, id, 'Note'); n.pinned = !n.pinned; }); },
    deleteNote(id) { return commit((s) => { s.notes = s.notes.filter((n) => n.id !== id); }); },

    saveBudget(id, data) {
      return commit((s) => {
        if (id) return touch(find(s.budgets, id, 'Budget'), data);
        const record = stamped('bud', data);
        s.budgets.push(record);
        return record;
      });
    },
    deleteBudget(id) { return commit((s) => { s.budgets = s.budgets.filter((b) => b.id !== id); }); },

    addCategory(kind, name) {
      return commit((s) => {
        const clean = String(name || '').trim();
        if (!clean || clean.length > 40) throw new Error('Category name must be 1–40 characters.');
        if (s.categories.some((c) => c.kind === kind && c.name.toLowerCase() === clean.toLowerCase())) {
          throw new Error('That category already exists.');
        }
        const record = stamped('cat', { name: clean, kind, isDefault: false });
        s.categories.push(record);
        return record;
      });
    },
    deleteCategory(id) {
      return commit((s) => {
        const c = find(s.categories, id, 'Category');
        if (c.isDefault) throw new Error('Default categories cannot be deleted.');
        if (s.transactions.some((t) => t.categoryId === id) || s.budgets.some((b) => b.categoryId === id)) {
          throw new Error('"' + c.name + '" is used by a transaction or budget, so it cannot be deleted.');
        }
        s.categories = s.categories.filter((x) => x.id !== id);
      });
    },
    saveSettings(patch) { return commit((s) => { touch(s.settings, patch); }); },

    /* ---- backup, restore, reset ---- */
    buildBackup() {
      const s = MT.db.state();
      const data = {};
      COLLECTIONS.forEach((name) => { data[name] = clone(s[name]); });
      return { app: 'MoneyTrack', backupVersion: BACKUP_VERSION, schemaVersion: SCHEMA_VERSION, exportedAt: now(), data };
    },
    /* Raw dump of whatever is stored, for rescuing damaged data. */
    rawDump() {
      const dump = {};
      COLLECTIONS.concat('meta').forEach((name) => { dump[name] = MT.storage.get(name); });
      return JSON.stringify({ app: 'MoneyTrack', rawDump: true, exportedAt: now(), data: dump }, null, 2);
    },
    /* "data" must come from MT.validation.backup(), which has already verified it. */
    replaceAll(data) {
      const next = clone(data);
      syncExpenseEvents(next);
      persist(next);
      MT.db.reload();
    },
    reset() {
      COLLECTIONS.concat('meta').forEach((name) => MT.storage.remove(name));
      MT.db.reload();
    },

    buildCSV(state) {
      const cell = (value) => {
        let text = String(value == null ? '' : value);
        if (/^[=+\-@\t\r]/.test(text)) text = "'" + text; // stop spreadsheet formula injection
        return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
      };
      const catName = (id) => (state.categories.find((c) => c.id === id) || {}).name || '';
      const allocName = (id) => (state.allocations.find((a) => a.id === id) || {}).title || '';
      const rows = [['date', 'type', 'title', 'amount', 'category', 'payment method', 'allocation', 'notes']];
      state.transactions.slice().sort(MT.calc.byDateDesc).forEach((t) => {
        rows.push([t.date, t.type, t.title, MT.money.toInput(t.amountPaise), catName(t.categoryId), t.paymentMethod, allocName(t.allocationId), t.notes]);
      });
      return rows.map((r) => r.map(cell).join(',')).join('\r\n');
    }
  };
})(window.MT);
