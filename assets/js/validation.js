/* validation.js — form input validation and full data / backup verification. */
(function (MT) {
  'use strict';
  const text = (v) => String(v == null ? '' : v).trim();

  function helper() {
    const errors = {};
    return {
      errors,
      title(v, field = 'title', max = 100) {
        const t = text(v);
        if (!t) errors[field] = 'This field is required.';
        else if (t.length > max) errors[field] = 'Keep it under ' + max + ' characters.';
        return t;
      },
      amount(v, field = 'amount', allowZero = false) {
        const paise = MT.money.parse(v);
        if (paise === null) errors[field] = 'Enter a valid amount, e.g. 250 or 1,500.50.';
        else if (!allowZero && paise <= 0) errors[field] = 'Amount must be more than zero.';
        return paise;
      },
      date(v, field = 'date', optional = false) {
        const d = text(v);
        if (!d && optional) return '';
        if (!MT.dates.valid(d)) errors[field] = 'Enter a valid date.';
        return d;
      },
      choice(v, list, field) {
        if (!list.includes(v)) errors[field] = 'Choose an option.';
        return v;
      },
      result(value) { return { ok: Object.keys(errors).length === 0, errors, value }; }
    };
  }

  const V = {
    transaction(type, input, state) {
      const h = helper();
      const categories = state.categories.filter((c) => c.kind === type).map((c) => c.id);
      const value = {
        type,
        title: h.title(input.title),
        amountPaise: h.amount(input.amount),
        categoryId: h.choice(input.categoryId, categories, 'categoryId'),
        source: type === 'income' ? text(input.source).slice(0, 100) : '',
        date: h.date(input.date),
        paymentMethod: h.choice(input.paymentMethod, MT.db.PAYMENT_METHODS, 'paymentMethod'),
        allocationId: type === 'expense' && input.allocationId ? input.allocationId : null,
        notes: text(input.notes).slice(0, 1000)
      };
      if (!h.errors.date && value.date > MT.dates.today()) h.errors.date = 'Future dates are not allowed for money already received or spent.';
      return h.result(value);
    },

    allocation(input, withAmount) {
      const h = helper();
      const value = {
        title: h.title(input.title),
        purpose: text(input.purpose).slice(0, 200),
        date: h.date(input.date),
        targetDate: h.date(input.targetDate, 'targetDate', true),
        priority: h.choice(input.priority, MT.db.PRIORITIES, 'priority'),
        notes: text(input.notes).slice(0, 1000)
      };
      if (withAmount) value.amountPaise = h.amount(input.amount);
      if (value.targetDate && value.date && value.targetDate < value.date) h.errors.targetDate = 'Target date cannot be before the creation date.';
      return h.result(value);
    },

    note(input) {
      const h = helper();
      const tags = text(input.tags).split(',').map((t) => t.trim().slice(0, 30)).filter(Boolean);
      return h.result({
        title: h.title(input.title),
        content: text(input.content).slice(0, 10000),
        allocationId: input.allocationId || null,
        tags: Array.from(new Set(tags)).slice(0, 10),
        priority: h.choice(input.priority, MT.db.PRIORITIES, 'priority'),
        date: h.date(input.date)
      });
    },

    budget(input) {
      const h = helper();
      const value = {
        name: h.title(input.name, 'name'),
        type: h.choice(input.type, ['monthly', 'category', 'custom'], 'type'),
        amountPaise: h.amount(input.amount),
        categoryId: input.categoryId || null,
        start: h.date(input.start, 'start'),
        end: h.date(input.end, 'end'),
        description: text(input.description).slice(0, 500)
      };
      if (value.type === 'category' && !value.categoryId) h.errors.categoryId = 'Pick a category for a category budget.';
      if (!h.errors.start && !h.errors.end && value.end < value.start) h.errors.end = 'End date cannot be before start date.';
      return h.result(value);
    },

    checkData,
    backup
  };

  /* ---------- deep verification of a full data set ---------- */
  const isStr = (v) => typeof v === 'string';
  const isDate = (v) => MT.dates.valid(v);
  const optDate = (v) => v === '' || MT.dates.valid(v);
  const isPos = (v) => Number.isSafeInteger(v) && v > 0 && v <= MT.money.MAX_PAISE;
  const isAmt = (v) => Number.isSafeInteger(v) && v >= 0 && v <= MT.money.MAX_PAISE;
  const isDelta = (v) => Number.isSafeInteger(v) && v !== 0 && Math.abs(v) <= MT.money.MAX_PAISE;
  const isRef = (v) => v === null || isStr(v);
  const oneOf = (...list) => (v) => list.includes(v);
  const isTags = (v) => Array.isArray(v) && v.every(isStr);
  const isBool = (v) => typeof v === 'boolean';

  const SCHEMA = {
    settings: { openingBalancePaise: isAmt, theme: oneOf('dark', 'light'), onboarded: isBool },
    transactions: { type: oneOf('income', 'expense'), title: isStr, amountPaise: isPos, categoryId: isStr, source: isStr, date: isDate, paymentMethod: isStr, allocationId: isRef, notes: isStr },
    allocations: { title: isStr, amountPaise: isPos, purpose: isStr, date: isDate, targetDate: optDate, priority: oneOf('low', 'medium', 'high'), notes: isStr, status: oneOf('active', 'completed', 'cancelled') },
    allocationHistory: { allocationId: isStr, type: oneOf('created', 'changed', 'expense', 'released', 'completed', 'cancelled'), amountPaise: Number.isSafeInteger, date: isDate, note: isStr, transactionId: isRef },
    notes: { title: isStr, content: isStr, allocationId: isRef, tags: isTags, priority: oneOf('low', 'medium', 'high'), date: isDate, pinned: isBool },
    budgets: { name: isStr, type: oneOf('monthly', 'category', 'custom'), amountPaise: isPos, categoryId: isRef, start: isDate, end: isDate, description: isStr },
    categories: { name: isStr, kind: oneOf('income', 'expense'), isDefault: isBool }
  };

  /* Structure → fields → IDs → references. Returns only known fields in "clean". */
  function checkData(data) {
    const errors = [];
    const clean = {};
    if (!data || typeof data !== 'object') return { errors: ['No data found.'], clean };

    for (const name of Object.keys(SCHEMA)) {
      const single = name === 'settings';
      const list = single ? [data[name]] : data[name];
      if (!Array.isArray(list)) { errors.push('"' + name + '" is missing or not a list.'); continue; }
      const seen = new Set();
      const out = [];
      list.forEach((record, i) => {
        const where = name + (single ? '' : ' #' + (i + 1));
        if (!record || typeof record !== 'object' || Array.isArray(record)) { errors.push(where + ' is not a record.'); return; }
        const copy = {};
        const fields = Object.assign({ id: (v) => isStr(v) && /^[\w-]{1,80}$/.test(v), createdAt: isStr, updatedAt: isStr }, SCHEMA[name]);
        for (const key of Object.keys(fields)) {
          if (!fields[key](record[key])) errors.push(where + ': field "' + key + '" is missing or invalid.');
          copy[key] = record[key];
        }
        if (seen.has(record.id)) errors.push(where + ': duplicate ID "' + record.id + '".');
        seen.add(record.id);
        out.push(copy);
      });
      clean[name] = single ? out[0] : out;
    }
    if (errors.length) return { errors, clean };

    const categories = new Map(clean.categories.map((c) => [c.id, c]));
    const allocations = new Map(clean.allocations.map((a) => [a.id, a]));
    const transactions = new Map(clean.transactions.map((t) => [t.id, t]));

    clean.transactions.forEach((t) => {
      const c = categories.get(t.categoryId);
      if (!c || c.kind !== t.type) errors.push('Transaction "' + t.title + '" has an unknown category.');
      if (t.allocationId && (t.type !== 'expense' || !allocations.has(t.allocationId))) errors.push('Transaction "' + t.title + '" points to a missing allocation.');
    });
    const linked = new Set();
    clean.allocationHistory.forEach((h) => {
      if (!allocations.has(h.allocationId)) errors.push('A history entry points to a missing allocation.');
      const amountOk = h.type === 'changed' ? isDelta(h.amountPaise) : ['completed', 'cancelled'].includes(h.type) ? isAmt(h.amountPaise) : isPos(h.amountPaise);
      if (!amountOk) errors.push('A "' + h.type + '" history entry has an invalid amount.');
      if (h.type === 'expense') {
        const t = transactions.get(h.transactionId);
        if (!t || t.allocationId !== h.allocationId || t.amountPaise !== h.amountPaise || linked.has(t.id)) {
          errors.push('Allocation expense history does not match the transactions.');
        } else linked.add(t.id);
      }
    });
    clean.transactions.forEach((t) => { if (t.allocationId && !linked.has(t.id)) errors.push('Expense "' + t.title + '" is missing its allocation history.'); });
    clean.allocations.forEach((a) => {
      const events = clean.allocationHistory.filter((h) => h.allocationId === a.id);
      const created = events.filter((h) => h.type === 'created');
      const closed = events.filter((h) => h.type === 'completed' || h.type === 'cancelled');
      if (created.length !== 1 || created[0].amountPaise !== a.amountPaise) errors.push('Allocation "' + a.title + '" has an inconsistent creation record.');
      if (a.status === 'active' ? closed.length !== 0 : closed.length !== 1 || closed[0].type !== a.status) errors.push('Allocation "' + a.title + '" has an inconsistent status.');
    });
    clean.notes.forEach((n) => { if (n.allocationId && !allocations.has(n.allocationId)) errors.push('Note "' + n.title + '" points to a missing allocation.'); });
    clean.budgets.forEach((b) => { if (b.categoryId && !categories.has(b.categoryId)) errors.push('Budget "' + b.name + '" points to a missing category.'); });
    return { errors, clean };
  }

  /* Validates the text of a backup file, including financial consistency. */
  function backup(json) {
    const fail = (...errors) => ({ ok: false, errors });
    let file;
    try { file = JSON.parse(json); } catch (e) { return fail('This file is not valid JSON.'); }
    if (!file || file.app !== 'MoneyTrack' || file.rawDump) return fail('This is not a MoneyTrack backup file.');
    if (file.backupVersion !== MT.db.BACKUP_VERSION || file.schemaVersion !== MT.db.SCHEMA_VERSION) return fail('This backup version is not supported.');
    if (!isStr(file.exportedAt) || !file.data) return fail('The backup is missing its timestamp or data.');
    const { errors, clean } = checkData(file.data);
    if (errors.length) return fail(...errors.slice(0, 8));
    const money = MT.calc.checkState(clean, null);
    if (money) return fail('Financial check failed: ' + money);
    const counts = {};
    MT.db.COLLECTIONS.filter((n) => n !== 'settings').forEach((n) => { counts[n] = clean[n].length; });
    return { ok: true, errors: [], data: clean, counts, exportedAt: file.exportedAt, summary: MT.calc.summary(clean) };
  }

  MT.validation = V;
})(window.MT);
