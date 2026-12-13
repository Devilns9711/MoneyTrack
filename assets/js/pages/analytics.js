/* pages/analytics.js — daily, weekly, monthly, yearly and custom reports. */
(function (MT) {
  'use strict';
  const { el, card, stat, empty, filter } = MT.ui;

  const view = { period: 'monthly', anchor: '', from: '', to: '' };

  function range() {
    const anchor = view.anchor || MT.dates.today();
    const month = anchor.slice(0, 7);
    const year = anchor.slice(0, 4);
    if (view.period === 'daily') return [anchor, anchor];
    if (view.period === 'weekly') return [MT.dates.weekStart(anchor), MT.dates.addDays(MT.dates.weekStart(anchor), 6)];
    if (view.period === 'yearly') return [year + '-01-01', year + '-12-31'];
    if (view.period === 'custom') return [view.from || MT.dates.monthStart(month), view.to || MT.dates.today()];
    return [MT.dates.monthStart(month), MT.dates.monthEnd(month)];
  }

  function breakdown(title, groups, labelOf, total, tone) {
    return card(title, groups.length ? groups.map((g) => el('div', { class: 'bar-row' },
      el('div', { class: 'row-between' }, el('span', { text: labelOf(g.key) }), el('span', { text: MT.money.format(g.total) + ' · ' + MT.calc.percent(g.total, total) + '%' })),
      MT.ui.progress(MT.calc.percent(g.total, total), tone, labelOf(g.key)))) : empty('No data', 'Nothing recorded in this period.'));
  }

  function totalsTable(title, rows) {
    const used = rows.filter((r) => r.income || r.expense);
    return card(title, used.length ? el('div', {}, used.map((r) => el('div', { class: 'ledger-row' },
      el('span', { text: r.label }),
      el('span', {}, el('span', { class: 'amount income', text: '+' + MT.money.format(r.income) }), ' ',
        el('span', { class: 'amount expense', text: '−' + MT.money.format(r.expense) }))))) : empty('No data', 'Nothing recorded in this period.'));
  }

  MT.pages.analytics = {
    title: 'Analytics & Reports',
    render(root) {
      const state = MT.db.state();
      const f = MT.money.format;
      const controls = el('div', { class: 'toolbar' });
      const output = el('div', { class: 'stack' });

      function draw() {
        MT.ui.destroyCharts();
        output.textContent = '';
        const [from, to] = range();
        if (from > to) { output.append(card(null, empty('Check the dates', '"From" must be on or before "To".'))); return; }
        const days = MT.dates.daysBetween(from, to);
        if (days > 3700) { output.append(card(null, empty('Range too long', 'Choose a range of 10 years or less.'))); return; }
        const r = MT.calc.report(state, from, to);
        const unit = days <= 31 ? 'day' : days <= 120 ? 'week' : 'month';
        const buckets = MT.calc.series(state, from, to, unit);
        // Monthly line always shows at least six months so there is a trend to read.
        const toMonth = to.slice(0, 7);
        const firstMonth = MT.dates.addMonths(toMonth, -5) < from.slice(0, 7) ? MT.dates.addMonths(toMonth, -5) : from.slice(0, 7);
        const monthly = MT.calc.series(state, MT.dates.monthStart(firstMonth), MT.dates.monthEnd(toMonth), 'month');
        let running = 0;
        const cumulative = buckets.map((b) => (running += b.expense));
        const allocations = state.allocations.filter((a) => a.status === 'active')
          .map((a) => ({ name: a.title, value: MT.calc.allocationStats(state, a).remaining })).filter((x) => x.value > 0);
        const extreme = (t) => (t ? f(t.amountPaise) : '—');

        output.append(
          el('p', { class: 'muted', text: MT.dates.format(from) + ' – ' + MT.dates.format(to) }),
          el('div', { class: 'stats three' },
            stat('Income', f(r.income), 'income'), stat('Expenses', f(r.expense), 'expense'), stat('Net', f(r.net), r.net < 0 ? 'expense' : 'income'),
            stat('Daily average spend', f(r.dailyAverage), 'expense'),
            stat('Highest expense', extreme(r.highest), 'expense', r.highest ? r.highest.title : ''),
            stat('Lowest expense', extreme(r.lowest), 'expense', r.lowest ? r.lowest.title : '')),
          el('div', { class: 'grid two' },
            MT.ui.chartCard('Income vs expense', { type: 'bar', labels: buckets.map((b) => b.label), datasets: [
              { label: 'Income', data: buckets.map((b) => b.income), color: '--income' },
              { label: 'Expense', data: buckets.map((b) => b.expense), color: '--expense' }] }),
            MT.ui.chartCard('Monthly expenses', { type: 'line', labels: monthly.map((b) => b.label), datasets: [
              { label: 'Expense', data: monthly.map((b) => b.expense), color: '--expense' }] }),
            MT.ui.chartCard('Expense by category', { type: 'doughnut', labels: r.expenseByCategory.map((g) => MT.ui.categoryName(g.key)), datasets: [
              { label: 'Spent', data: r.expenseByCategory.map((g) => g.total) }] }),
            MT.ui.chartCard('Allocation distribution (now)', { type: 'doughnut', labels: allocations.map((a) => a.name), datasets: [
              { label: 'Reserved', data: allocations.map((a) => a.value) }] }),
            MT.ui.chartCard('Spending trend (running total)', { type: 'line', labels: buckets.map((b) => b.label), datasets: [
              { label: 'Spent so far', data: cumulative, color: '--expense' }] })),
          el('div', { class: 'grid two' },
            breakdown('Expenses by category', r.expenseByCategory, MT.ui.categoryName, r.expense, 'expense'),
            breakdown('Income by source', r.incomeBySource, (k) => k || 'Not specified', r.income, 'income'),
            breakdown('Income by category', r.incomeByCategory, MT.ui.categoryName, r.income, 'income'),
            totalsTable('Weekly totals', MT.calc.series(state, from, to, 'week').map((b) => Object.assign(b, { label: 'Week from ' + b.label }))),
            totalsTable('Monthly totals', MT.calc.series(state, from, to, 'month'))));
      }

      function buildControls() {
        controls.textContent = '';
        controls.append(filter('Report', 'select', view.period, (v) => { view.period = v; buildControls(); draw(); },
          [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly'], ['custom', 'Custom range']]));
        const [from, to] = range();
        if (view.period === 'custom') {
          controls.append(
            filter('From', 'date', from, (v) => { if (MT.dates.valid(v)) { view.from = v; draw(); } }),
            filter('To', 'date', to, (v) => { if (MT.dates.valid(v)) { view.to = v; draw(); } }));
        } else {
          controls.append(filter('Any date in the period', 'date', view.anchor || MT.dates.today(), (v) => { if (MT.dates.valid(v)) { view.anchor = v; draw(); } }));
        }
      }

      root.append(MT.ui.pageHead('Analytics & Reports', 'Built only from your records'), controls, output);
      buildControls();
      draw();
    }
  };
})(window.MT);
