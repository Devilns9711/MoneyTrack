/* pages/calendar.js — monthly view with daily totals. */
(function (MT) {
  'use strict';
  const { el, button, iconButton, card, stat, empty } = MT.ui;
  let month = '';

  /* Short form for tiny calendar cells, e.g. 1.5k, 2L */
  function short(paise) {
    const rupees = Math.round(Math.abs(paise) / 100);
    const sign = paise < 0 ? '−' : '';
    if (rupees >= 100000) return sign + +(rupees / 100000).toFixed(1) + 'L';
    if (rupees >= 1000) return sign + +(rupees / 1000).toFixed(1) + 'k';
    return sign + rupees;
  }

  function openDay(date, data) {
    const rows = data ? data.items.concat(data.events).sort(MT.calc.byDateDesc) : [];
    MT.ui.modal({
      title: MT.dates.format(date),
      wide: true,
      body: rows.length ? [
        el('div', { class: 'mini-stats' },
          stat('Income', MT.money.format(data.income), 'income'),
          stat('Expense', MT.money.format(data.expense), 'expense'),
          stat('Net change', MT.money.format(data.net), data.net < 0 ? 'expense' : 'income')),
        MT.ui.txTable(rows)
      ] : empty('Nothing on this day', 'No income, expense or allocation activity.')
    });
  }

  MT.pages.calendar = {
    title: 'Calendar',
    render(root) {
      const state = MT.db.state();
      const today = MT.dates.today();
      if (!month) month = today.slice(0, 7);
      const holder = el('div', { class: 'stack' });

      function draw() {
        const map = MT.calc.dayMap(state, month);
        const days = Object.values(map);
        const income = days.reduce((t, d) => t + d.income, 0);
        const expense = days.reduce((t, d) => t + d.expense, 0);
        const first = MT.dates.monthStart(month);
        const last = Number(MT.dates.monthEnd(month).slice(8));
        const offset = (MT.dates.parse(first).getDay() + 6) % 7;
        const grid = el('div', { class: 'calendar' },
          ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => el('div', { class: 'cal-head', text: d })),
          Array.from({ length: offset }, () => el('div', { class: 'cal-blank' })));
        for (let n = 1; n <= last; n++) {
          const date = month + '-' + String(n).padStart(2, '0');
          const data = map[date];
          const label = MT.dates.format(date) + (data ? ', income ' + MT.money.format(data.income) + ', expense ' + MT.money.format(data.expense) + ', net ' + MT.money.format(data.net) : ', no activity');
          grid.append(el('button', { type: 'button', class: 'cal-day' + (date === today ? ' today' : ''), 'aria-label': label, 'aria-current': date === today ? 'date' : null, onClick: () => openDay(date, data) },
            el('span', { class: 'cal-num', text: n }),
            data ? el('span', { class: 'dots' },
              data.income ? el('i', { class: 'dot income' }) : null,
              data.expense ? el('i', { class: 'dot expense' }) : null,
              data.events.length ? el('i', { class: 'dot alloc' }) : null) : null,
            data && data.income ? el('span', { class: 'cal-amt amount income', text: '+' + short(data.income) }) : null,
            data && data.expense ? el('span', { class: 'cal-amt amount expense', text: '−' + short(data.expense) }) : null,
            data && data.income && data.expense ? el('span', { class: 'cal-amt muted', text: '= ' + short(data.net) }) : null));
        }
        const move = (step) => { month = MT.dates.addMonths(month, step); draw(); };
        holder.textContent = '';
        holder.append(
          el('div', { class: 'cal-nav' },
            iconButton('left', 'Previous month', () => move(-1)),
            el('h2', { text: MT.dates.monthLabel(month, true), 'aria-live': 'polite' }),
            iconButton('right', 'Next month', () => move(1)),
            button('Today', () => { month = today.slice(0, 7); draw(); })),
          el('div', { class: 'stats three' },
            stat('Income', MT.money.format(income), 'income'),
            stat('Expense', MT.money.format(expense), 'expense'),
            stat('Net change', MT.money.format(income - expense), income - expense < 0 ? 'expense' : 'income')),
          card(null, grid));
      }

      root.append(MT.ui.pageHead('Calendar', 'Tap a date to see its transactions'), holder);
      draw();
    }
  };
})(window.MT);
