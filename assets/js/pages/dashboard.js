/* pages/dashboard.js */
(function (MT) {
  'use strict';
  const { el, button, card, stat, empty, progress } = MT.ui;

  MT.pages.dashboard = {
    title: 'Dashboard',
    render(root) {
      const state = MT.db.state();
      const f = MT.money.format;
      const s = MT.calc.summary(state);
      const p = MT.calc.periodExpenses(state);
      const months = MT.calc.lastMonths(state, 6);
      const month = MT.dates.today().slice(0, 7);
      const monthExpenses = MT.calc.inRange(MT.calc.ofType(state.transactions, 'expense'), month + '-01', MT.dates.monthEnd(month));
      const categories = MT.calc.groupTotals(monthExpenses, 'categoryId');
      const recent = state.transactions.slice().sort(MT.calc.byDateDesc).slice(0, 8);
      const active = state.allocations.filter((a) => a.status === 'active');
      const insights = MT.calc.insights(state);
      const labels = months.map((m) => m.label);

      root.append(
        MT.ui.pageHead('Dashboard', new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })),
        el('div', { class: 'stats three' },
          stat('Total Balance', f(s.total), 'hero'),
          stat('Available', f(s.available), 'income'),
          stat('Reserved', f(s.reserved), 'alloc'),
          stat('Total Income', f(s.income), 'income'),
          stat('Total Expenses', f(s.expense), 'expense'),
          stat("This Month's Expenses", f(p.month), 'expense')),
        el('div', { class: 'quick' },
          button('Add Income', () => MT.forms.income(), 'primary', 'income'),
          button('Add Expense', () => MT.forms.expense(), 'primary', 'expense'),
          button('Allocate Money', () => MT.forms.allocation(), '', 'alloc'),
          button('Create Note', () => MT.forms.note(), '', 'note'),
          button('View Transactions', () => MT.router.go('transactions'), '', 'list')),
        insights.length ? card('Insights', el('ul', { class: 'insights' }, insights.map((i) => el('li', { class: i.tone, text: i.text })))) : '',
        card('Recent transactions',
          recent.length ? MT.ui.txTable(recent) : empty('No transactions yet', 'Start by adding income or an expense.'),
          el('div', { class: 'actions' }, button('View all', () => MT.router.go('transactions')))),
        el('div', { class: 'grid two' },
          card('Spending',
            el('div', { class: 'mini-stats' }, stat('Today', f(p.today), 'expense'), stat('This week', f(p.week), 'expense'), stat('This month', f(p.month), 'expense')),
            categories.slice(0, 5).map((g) => el('div', { class: 'bar-row' },
              el('div', { class: 'row-between' }, el('span', { text: MT.ui.categoryName(g.key) }), el('span', { text: f(g.total) })),
              progress(MT.calc.percent(g.total, p.month), 'expense', MT.ui.categoryName(g.key))))),
          card('Active allocations',
            active.length ? active.map((a) => {
              const st = MT.calc.allocationStats(state, a);
              return el('div', { class: 'bar-row' },
                el('div', { class: 'row-between' }, el('a', { href: '#/allocations?id=' + a.id, text: a.title }), el('strong', { class: 'amount alloc', text: f(st.remaining) + ' left' })),
                progress(st.percent, 'alloc', a.title + ' ' + st.percent + '% spent'),
                el('p', { class: 'muted small', text: 'Original ' + f(st.original) + ' · Spent ' + f(st.spent) }));
            }) : empty('Nothing reserved', 'Allocate money for upcoming needs.'))),
        el('div', { class: 'grid three' },
          MT.ui.chartCard('Income vs expense', { type: 'bar', labels, datasets: [
            { label: 'Income', data: months.map((m) => m.income), color: '--income' },
            { label: 'Expense', data: months.map((m) => m.expense), color: '--expense' }] }),
          MT.ui.chartCard('Monthly trend (net)', { type: 'line', labels, datasets: [
            { label: 'Net', data: months.map((m) => m.income - m.expense), color: '--alloc' }] }),
          MT.ui.chartCard('Categories this month', { type: 'doughnut', labels: categories.map((g) => MT.ui.categoryName(g.key)), datasets: [
            { label: 'Spent', data: categories.map((g) => g.total) }] })));
    }
  };
})(window.MT);
