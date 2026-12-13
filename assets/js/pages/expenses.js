/* pages/expenses.js — expense form plus list, daily, monthly and category views. */
(function (MT) {
  'use strict';
  const { el, button, filter, card, stat, empty } = MT.ui;
  const fmt = (p) => MT.money.format(p);

  MT.forms.expense = (existing, preset) => {
    const t = existing || preset || {};
    const state = MT.db.state();
    const today = MT.dates.today();
    const options = [{ value: '', label: 'None — pay from Available Balance' }];
    state.allocations.forEach((a) => {
      const s = MT.calc.allocationStats(state, a);
      if (s.active) options.push({ value: a.id, label: a.title + ' (' + fmt(s.remaining) + ' left)' });
      else if (existing && existing.allocationId === a.id) options.push({ value: a.id, label: a.title + ' (' + a.status + ')' });
    });
    MT.ui.formModal({
      title: existing ? 'Edit expense' : 'Add expense',
      submitText: existing ? 'Save changes' : 'Add expense',
      fields: [
        { name: 'title', label: 'Title', value: t.title, placeholder: 'e.g. Lunch' },
        { name: 'amount', label: 'Amount (₹)', type: 'amount', half: true, value: existing ? MT.money.toInput(t.amountPaise) : '' },
        { name: 'date', label: 'Date', type: 'date', half: true, value: t.date || today, max: today },
        { name: 'categoryId', label: 'Category', type: 'select', options: MT.forms.categoryOptions('expense'), value: t.categoryId, addon: MT.forms.categoryAddon('expense') },
        { name: 'paymentMethod', label: 'Payment method', type: 'select', half: true, options: MT.db.PAYMENT_METHODS.map((m) => ({ value: m, label: m })), value: t.paymentMethod || 'UPI' },
        { name: 'allocationId', label: 'Allocation (optional)', type: 'select', options, value: t.allocationId || '' },
        { name: 'notes', label: 'Description (optional)', type: 'textarea', value: t.notes }
      ],
      onChange(values, controls) {
        const now = MT.db.state();
        const own = existing && (existing.allocationId || '') === values.allocationId ? existing.amountPaise : 0;
        const a = now.allocations.find((x) => x.id === values.allocationId);
        const limit = a ? MT.calc.allocationStats(now, a).remaining + own : MT.calc.summary(now).available + own;
        controls.allocationId.hint.textContent = a && a.status !== 'active'
          ? 'This allocation is closed: you can lower this expense, not raise it.'
          : 'You can spend up to ' + fmt(limit) + (a ? ' from this allocation.' : ' from Available Balance.');
      },
      onSubmit(input) {
        const result = MT.validation.transaction('expense', input, MT.db.state());
        if (!result.ok) return result.errors;
        if (existing) MT.db.updateTransaction(existing.id, result.value);
        else MT.db.addTransaction(result.value);
        MT.ui.toast(existing ? 'Expense updated' : 'Expense added');
        return null;
      }
    });
  };

  const view = { mode: 'list', q: '', category: '', method: '', from: '', to: '', sort: 'newest' };

  function grouped(list, keyOf, labelOf) {
    const groups = new Map();
    list.slice().sort(MT.calc.byDateDesc).forEach((t) => {
      const key = keyOf(t);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    });
    return Array.from(groups, ([key, items]) => card(labelOf(key) + ' — ' + fmt(MT.calc.sum(items)), MT.ui.txTable(items)));
  }

  MT.pages.expenses = {
    title: 'Expenses',
    render(root) {
      const state = MT.db.state();
      const all = MT.calc.ofType(state.transactions, 'expense');
      const periods = MT.calc.periodExpenses(state);
      const results = el('div', { class: 'stack' });

      function draw() {
        const q = view.q.toLowerCase();
        const list = MT.calc.inRange(all, view.from, view.to).filter((t) =>
          (!view.category || t.categoryId === view.category) &&
          (!view.method || t.paymentMethod === view.method) &&
          (!q || (t.title + ' ' + t.notes + ' ' + MT.ui.categoryName(t.categoryId)).toLowerCase().includes(q)));
        list.sort({
          newest: MT.calc.byDateDesc,
          oldest: (a, b) => MT.calc.byDateDesc(b, a),
          high: (a, b) => b.amountPaise - a.amountPaise,
          low: (a, b) => a.amountPaise - b.amountPaise
        }[view.sort]);
        results.textContent = '';
        if (!list.length) {
          results.append(card(null, empty(all.length ? 'Nothing matches' : 'No expenses yet', all.length ? 'Try changing the filters.' : 'Add an expense to see it here.')));
        } else if (view.mode === 'daily') {
          results.append(...grouped(list, (t) => t.date, MT.dates.format));
        } else if (view.mode === 'monthly') {
          results.append(...grouped(list, (t) => t.date.slice(0, 7), (k) => MT.dates.monthLabel(k, true)));
        } else if (view.mode === 'category') {
          const total = MT.calc.sum(list);
          results.append(card('Total ' + fmt(total), MT.calc.groupTotals(list, 'categoryId').map((g) => el('div', { class: 'bar-row' },
            el('div', { class: 'row-between' }, el('span', { text: MT.ui.categoryName(g.key) }), el('strong', { text: fmt(g.total) + ' · ' + MT.calc.percent(g.total, total) + '%' })),
            MT.ui.progress(MT.calc.percent(g.total, total), 'expense', MT.ui.categoryName(g.key))))));
        } else {
          results.append(card(list.length + ' record' + (list.length === 1 ? '' : 's') + ', ' + fmt(MT.calc.sum(list)), MT.ui.txTable(list)));
        }
      }
      const set = (key) => (value) => { view[key] = value; draw(); };

      root.append(
        MT.ui.pageHead('Expenses', 'Money you have spent', button('Add expense', () => MT.forms.expense(), 'primary', 'plus')),
        el('div', { class: 'stats' },
          stat('Total expenses', fmt(MT.calc.sum(all)), 'expense'),
          stat('Today', fmt(periods.today), 'expense'),
          stat('This week', fmt(periods.week), 'expense'),
          stat('This month', fmt(periods.month), 'expense')),
        MT.ui.tabs([['list', 'List'], ['daily', 'Daily'], ['monthly', 'Monthly'], ['category', 'By category']], view.mode, set('mode')),
        el('div', { class: 'toolbar' },
          filter('Search', 'search', view.q, set('q')),
          filter('Category', 'select', view.category, set('category'), [['', 'All']].concat(MT.forms.categoryOptions('expense').map((o) => [o.value, o.label]))),
          filter('Payment', 'select', view.method, set('method'), [['', 'All']].concat(MT.db.PAYMENT_METHODS.map((m) => [m, m]))),
          filter('From', 'date', view.from, set('from')),
          filter('To', 'date', view.to, set('to')),
          filter('Sort', 'select', view.sort, set('sort'), [['newest', 'Newest'], ['oldest', 'Oldest'], ['high', 'Amount: high to low'], ['low', 'Amount: low to high']])),
        results);
      draw();
    }
  };
})(window.MT);
