/* calculations.js — every calculation lives here. Nothing derived is ever stored. */
(function (MT) {
  'use strict';

  /* ---------- local dates (YYYY-MM-DD, never via toISOString) ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const dates = {
    ymd, parse,
    today: () => ymd(new Date()),
    valid(s) {
      if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
      const year = Number(s.slice(0, 4));
      return year >= 1970 && year <= 2100 && ymd(parse(s)) === s;
    },
    addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); },
    addMonths(key, n) { const [y, m] = key.split('-').map(Number); return ymd(new Date(y, m - 1 + n, 1)).slice(0, 7); },
    monthStart: (key) => key + '-01',
    monthEnd(key) { const [y, m] = key.split('-').map(Number); return ymd(new Date(y, m, 0)); },
    weekStart(s) { return dates.addDays(s, -((parse(s).getDay() + 6) % 7)); }, // Monday
    daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 86400000) + 1; },
    format: (s) => parse(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
    monthLabel: (key, long) => parse(key + '-01').toLocaleDateString('en-IN', { month: long ? 'long' : 'short', year: long ? 'numeric' : '2-digit' })
  };

  /* ---------- core engine ---------- */
  const sum = (list) => list.reduce((total, x) => total + x.amountPaise, 0);
  const ofType = (list, type) => list.filter((x) => x.type === type);
  const inRange = (list, from, to) => list.filter((x) => (!from || x.date >= from) && (!to || x.date <= to));
  const percent = (part, whole) => (whole > 0 ? Math.floor((part * 100) / whole) : 0);
  const byDateDesc = (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

  function allocationStats(state, allocation) {
    const events = state.allocationHistory.filter((h) => h.allocationId === allocation.id);
    const changes = sum(ofType(events, 'changed'));
    const partial = sum(ofType(events, 'released'));
    const spent = sum(state.transactions.filter((t) => t.type === 'expense' && t.allocationId === allocation.id));
    const amount = allocation.amountPaise + changes;
    const active = allocation.status === 'active';
    const unspent = amount - spent - partial;
    return {
      original: allocation.amountPaise,
      changes, amount, spent, active, unspent,
      released: active ? partial : amount - spent, // closed: everything unspent went back
      remaining: active ? unspent : 0,
      percent: percent(spent, amount)
    };
  }

  function summary(state) {
    const opening = state.settings.openingBalancePaise;
    const income = sum(ofType(state.transactions, 'income'));
    const expense = sum(ofType(state.transactions, 'expense'));
    const total = opening + income - expense;
    const active = state.allocations.filter((a) => a.status === 'active');
    const reserved = active.reduce((t, a) => t + allocationStats(state, a).remaining, 0);
    return { opening, income, expense, total, reserved, available: total - reserved, net: income - expense, activeCount: active.length };
  }

  /* Returns an explanation if "next" breaks a money rule, otherwise null. */
  function checkState(next, prev) {
    const f = (p) => MT.money.format(p);
    for (const a of next.allocations) {
      const s = allocationStats(next, a);
      const before = prev && prev.allocations.find((x) => x.id === a.id);
      const old = before ? allocationStats(prev, before) : null;
      if (!s.active && old && !old.active && s.spent > old.spent) {
        return '"' + a.title + '" is ' + a.status + ', so no new spending can be charged to it.';
      }
      const left = s.active ? s.unspent : s.amount - s.spent;
      if (left < 0) {
        const had = old ? ' It has ' + f(old.remaining) + ' remaining.' : '';
        return 'This would overspend the allocation "' + a.title + '" by ' + f(-left) + '.' + had;
      }
    }
    const now = summary(next);
    const was = prev ? summary(prev).available : 0;
    if (now.available < 0 && (!prev || now.available < was)) {
      return 'Not enough Available Balance. This change would leave it at ' + f(now.available) +
        (prev ? ' (currently ' + f(was) + ')' : '') +
        ' because that money is already spent or reserved. Add income, release allocation money or remove an expense first.';
    }
    return null;
  }

  /* ---------- summaries used by the pages ---------- */
  function periodExpenses(state) {
    const today = dates.today();
    const expenses = ofType(state.transactions, 'expense');
    return {
      today: sum(inRange(expenses, today, today)),
      week: sum(inRange(expenses, dates.weekStart(today), dates.addDays(dates.weekStart(today), 6))),
      month: sum(inRange(expenses, dates.monthStart(today.slice(0, 7)), dates.monthEnd(today.slice(0, 7))))
    };
  }

  /* [{ key, total }] sorted by total, grouped by any field. */
  function groupTotals(list, field) {
    const map = new Map();
    list.forEach((x) => map.set(x[field] || '', (map.get(x[field] || '') || 0) + x.amountPaise));
    return Array.from(map, ([key, total]) => ({ key, total })).sort((a, b) => b.total - a.total);
  }

  /* Income/expense per bucket between two dates. unit: "day" | "week" | "month" */
  function series(state, from, to, unit) {
    const buckets = [];
    let cursor = from;
    while (cursor <= to) {
      let end;
      let label;
      if (unit === 'month') {
        end = dates.monthEnd(cursor.slice(0, 7));
        label = dates.monthLabel(cursor.slice(0, 7));
      } else if (unit === 'week') {
        end = dates.addDays(dates.weekStart(cursor), 6);
        label = parse(cursor).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      } else {
        end = cursor;
        label = parse(cursor).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      }
      if (end > to) end = to;
      const items = inRange(state.transactions, cursor, end);
      buckets.push({ label, from: cursor, to: end, income: sum(ofType(items, 'income')), expense: sum(ofType(items, 'expense')) });
      cursor = dates.addDays(end, 1);
    }
    return buckets;
  }

  function lastMonths(state, count) {
    const current = dates.today().slice(0, 7);
    return series(state, dates.monthStart(dates.addMonths(current, -(count - 1))), dates.monthEnd(current), 'month');
  }

  function report(state, from, to) {
    const items = inRange(state.transactions, from, to);
    const income = ofType(items, 'income');
    const expense = ofType(items, 'expense');
    const today = dates.today();
    const lastDay = to > today && from <= today ? today : to; // don't average over future days
    const days = dates.daysBetween(from, lastDay);
    const ordered = expense.slice().sort((a, b) => a.amountPaise - b.amountPaise);
    return {
      items, days,
      income: sum(income), expense: sum(expense), net: sum(income) - sum(expense),
      dailyAverage: days > 0 ? Math.round(sum(expense) / days) : 0,
      highest: ordered[ordered.length - 1] || null,
      lowest: ordered[0] || null,
      expenseByCategory: groupTotals(expense, 'categoryId'),
      incomeByCategory: groupTotals(income, 'categoryId'),
      incomeBySource: groupTotals(income, 'source')
    };
  }

  function budgetStats(state, budget) {
    const spent = sum(inRange(ofType(state.transactions, 'expense'), budget.start, budget.end)
      .filter((t) => !budget.categoryId || t.categoryId === budget.categoryId));
    const pct = percent(spent, budget.amountPaise);
    const level = spent >= budget.amountPaise ? 'over' : pct >= 90 ? 'high' : pct >= 75 ? 'warn' : 'ok';
    return { spent, remaining: budget.amountPaise - spent, percent: pct, level };
  }

  /* Calendar: { date: { income, expense, net, items, events } } */
  function dayMap(state, monthKey) {
    const map = {};
    const day = (d) => map[d] || (map[d] = { income: 0, expense: 0, net: 0, items: [], events: [] });
    const from = dates.monthStart(monthKey);
    const to = dates.monthEnd(monthKey);
    inRange(state.transactions, from, to).forEach((t) => {
      const d = day(t.date);
      d[t.type] += t.amountPaise;
      d.net = d.income - d.expense;
      d.items.push(t);
    });
    inRange(state.allocationHistory, from, to).filter((h) => h.type !== 'expense').forEach((h) => day(h.date).events.push(h));
    return map;
  }

  /* Rule-based insights from real records. */
  function insights(state) {
    const f = (p) => MT.money.format(p);
    const out = [];
    const today = dates.today();
    const month = today.slice(0, 7);
    const last = dates.addMonths(month, -1);
    const expenses = ofType(state.transactions, 'expense');
    const thisMonth = inRange(expenses, dates.monthStart(month), today);
    const sameDay = last + '-' + today.slice(8);
    const lastPart = inRange(expenses, dates.monthStart(last), sameDay < dates.monthEnd(last) ? sameDay : dates.monthEnd(last));
    const a = sum(thisMonth);
    const b = sum(lastPart);

    if (b > 0) {
      const change = Math.round(((a - b) * 100) / b);
      out.push({
        tone: change > 0 ? 'expense' : 'income',
        text: change === 0 ? 'Spending matches the same days last month (' + f(a) + ').'
          : 'Spending is ' + (change > 0 ? 'up ' : 'down ') + Math.abs(change) + '% compared with the same days last month (' + f(a) + ' vs ' + f(b) + ').'
      });
    }
    const top = groupTotals(thisMonth, 'categoryId')[0];
    if (top) {
      const name = (state.categories.find((c) => c.id === top.key) || {}).name || 'Uncategorised';
      out.push({ tone: 'neutral', text: name + ' is your top category this month at ' + f(top.total) + ' (' + percent(top.total, a) + '% of spending).' });
    }
    if (a > 0) out.push({ tone: 'neutral', text: 'You are spending about ' + f(Math.round(a / Number(today.slice(8)))) + ' a day this month.' });
    const s = summary(state);
    if (s.activeCount) out.push({ tone: 'alloc', text: f(s.reserved) + ' is reserved across ' + s.activeCount + ' active allocation' + (s.activeCount > 1 ? 's' : '') + '.' });
    state.budgets.filter((x) => x.start <= today && x.end >= today).forEach((x) => {
      const st = budgetStats(state, x);
      out.push({ tone: st.level === 'ok' ? 'neutral' : 'warn', text: 'Budget "' + x.name + '" is ' + st.percent + '% used (' + f(st.spent) + ' of ' + f(x.amountPaise) + ').' });
    });
    state.allocations.filter((x) => x.status === 'active' && x.targetDate && x.targetDate < today).forEach((x) => {
      out.push({ tone: 'warn', text: 'Allocation "' + x.title + '" is past its target date (' + dates.format(x.targetDate) + ').' });
    });
    return out;
  }

  MT.dates = dates;
  MT.calc = { sum, ofType, inRange, percent, byDateDesc, allocationStats, summary, checkState, periodExpenses, groupTotals, series, lastMonths, report, budgetStats, dayMap, insights };
})(window.MT);
