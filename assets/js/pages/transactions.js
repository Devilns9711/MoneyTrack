/* pages/transactions.js — one timeline of income, expenses and allocation activity. */
(function (MT) {
  'use strict';
  const { el, button, filter, card, empty, facts } = MT.ui;

  MT.actions.deleteTransaction = async (tx) => {
    const ok = await MT.ui.confirm({
      title: 'Delete ' + tx.type + '?',
      message: '"' + tx.title + '" (' + MT.money.format(tx.amountPaise) + ') will be deleted and all balances recalculated.',
      confirmText: 'Delete', danger: true
    });
    if (!ok) return false;
    return MT.ui.attempt(() => MT.db.deleteTransaction(tx.id), 'Deleted');
  };

  MT.actions.viewTransaction = (id) => {
    const tx = MT.db.state().transactions.find((t) => t.id === id);
    if (!tx) return;
    const pairs = [
      ['Type', tx.type === 'income' ? 'Income' : 'Expense'],
      ['Amount', MT.money.format(tx.amountPaise)],
      ['Category', MT.ui.categoryName(tx.categoryId)],
      ['Date', MT.dates.format(tx.date)],
      ['Payment method', tx.paymentMethod]
    ];
    if (tx.type === 'income') pairs.push(['Source', tx.source || '—']);
    else pairs.push(['Allocation', tx.allocationId ? MT.ui.allocationName(tx.allocationId) : 'None']);
    pairs.push(['Description', tx.notes || '—']);
    const m = MT.ui.modal({
      title: tx.title,
      body: facts(pairs),
      footer: [
        button('Delete', async () => { if (await MT.actions.deleteTransaction(tx)) m.close(); }, 'danger-text'),
        button('Edit', () => { m.close(); MT.forms[tx.type](tx); }, 'primary')
      ]
    });
  };

  MT.actions.viewEvent = (h) => {
    const m = MT.ui.modal({
      title: MT.ui.allocationName(h.allocationId),
      body: [facts([['Activity', MT.ui.EVENT_LABELS[h.type]], ['Amount', MT.ui.eventAmount(h)], ['Date', MT.dates.format(h.date)], ['Note', h.note || '—']]),
        el('p', { class: 'muted small', text: 'Allocation activity is managed from the Allocations page.' })],
      footer: button('Open allocation', () => { m.close(); MT.router.go('allocations?id=' + h.allocationId); }, 'primary')
    });
  };

  const blank = () => ({ q: '', type: '', category: '', allocation: '', method: '', from: '', to: '', min: '', max: '', sort: 'newest' });
  let view = blank();

  MT.pages.transactions = {
    title: 'Transactions',
    render(root) {
      const state = MT.db.state();
      // Allocation expenses already appear as expense transactions, so skip those events.
      const all = state.transactions.concat(state.allocationHistory.filter((h) => h.type !== 'expense'));
      const results = el('div');
      const toolbar = el('div', { class: 'toolbar' });

      function draw() {
        const q = view.q.toLowerCase();
        const min = view.min ? MT.money.parse(view.min) : null;
        const max = view.max ? MT.money.parse(view.max) : null;
        const list = MT.calc.inRange(all, view.from, view.to).filter((r) => {
          const isEvent = !('title' in r);
          const amount = Math.abs(r.amountPaise);
          if (view.type && (view.type === 'allocation' ? !isEvent : isEvent || r.type !== view.type)) return false;
          if (view.category && r.categoryId !== view.category) return false;
          if (view.allocation && r.allocationId !== view.allocation) return false;
          if (view.method && r.paymentMethod !== view.method) return false;
          if (min !== null && amount < min) return false;
          if (max !== null && amount > max) return false;
          if (!q) return true;
          const hay = isEvent
            ? MT.ui.allocationName(r.allocationId) + ' ' + MT.ui.EVENT_LABELS[r.type] + ' ' + r.note
            : r.title + ' ' + r.notes + ' ' + r.source + ' ' + MT.ui.categoryName(r.categoryId) + ' ' + MT.ui.allocationName(r.allocationId);
          return hay.toLowerCase().includes(q);
        });
        list.sort(view.sort === 'newest' ? MT.calc.byDateDesc : (a, b) => MT.calc.byDateDesc(b, a));
        results.textContent = '';
        results.append(card(list.length + ' entr' + (list.length === 1 ? 'y' : 'ies'),
          list.length ? MT.ui.txTable(list) : empty(all.length ? 'Nothing matches' : 'No transactions yet', all.length ? 'Clear the filters to see everything.' : 'Income, expenses and allocations will appear here.')));
      }

      function buildFilters() {
        const set = (key) => (value) => { view[key] = value; draw(); };
        toolbar.textContent = '';
        toolbar.append(
          filter('Search', 'search', view.q, set('q')),
          filter('Type', 'select', view.type, set('type'), [['', 'All'], ['income', 'Income'], ['expense', 'Expense'], ['allocation', 'Allocation']]),
          filter('Category', 'select', view.category, set('category'), [['', 'All']].concat(state.categories.map((c) => [c.id, c.name + ' (' + c.kind + ')']))),
          filter('Allocation', 'select', view.allocation, set('allocation'), [['', 'All']].concat(state.allocations.map((a) => [a.id, a.title]))),
          filter('Payment', 'select', view.method, set('method'), [['', 'All']].concat(MT.db.PAYMENT_METHODS.map((m) => [m, m]))),
          filter('From', 'date', view.from, set('from')),
          filter('To', 'date', view.to, set('to')),
          filter('Min ₹', 'text', view.min, set('min')),
          filter('Max ₹', 'text', view.max, set('max')),
          filter('Sort', 'select', view.sort, set('sort'), [['newest', 'Newest first'], ['oldest', 'Oldest first']]),
          button('Clear all', () => { view = blank(); buildFilters(); draw(); }));
      }

      root.append(MT.ui.pageHead('Transactions', 'Everything that happened to your money'), toolbar, results);
      buildFilters();
      draw();
    }
  };
})(window.MT);
