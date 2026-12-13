/* pages/my-money.js — how the balance is made up and where it is held. */
(function (MT) {
  'use strict';
  const { el, card, stat, button } = MT.ui;

  MT.forms.openingBalance = (firstRun) => {
    const current = MT.db.state().settings.openingBalancePaise;
    MT.ui.formModal({
      title: firstRun ? 'Welcome to MoneyTrack' : 'Edit opening balance',
      intro: (firstRun ? 'How much money do you already have? ' : '') + 'This is your starting balance. It is not counted as income.',
      submitText: firstRun ? 'Start tracking' : 'Save',
      fields: [{ name: 'amount', label: 'Opening balance (₹)', type: 'amount', value: firstRun ? '0' : MT.money.toInput(current) }],
      onSubmit(values) {
        const paise = MT.money.parse(values.amount);
        if (paise === null) return { amount: 'Enter zero or a valid amount.' };
        MT.db.saveSettings({ openingBalancePaise: paise, onboarded: true });
        MT.ui.toast('Opening balance saved');
        return null;
      }
    });
  };

  MT.pages.money = {
    title: 'My Money',
    render(root) {
      const state = MT.db.state();
      const s = MT.calc.summary(state);
      const f = MT.money.format;
      const reservedPct = MT.calc.percent(s.reserved, s.total);
      const active = state.allocations.filter((a) => a.status === 'active');
      const line = (label, value, tone, strong) => el('div', { class: 'ledger-row' + (strong ? ' strong' : '') }, el('span', { text: label }), el('span', { class: 'amount ' + (tone || ''), text: value }));

      root.append(
        MT.ui.pageHead('My Money', 'Your full financial picture', button('Edit opening balance', () => MT.forms.openingBalance(false))),
        el('div', { class: 'stats three' },
          stat('Total Balance', f(s.total), 'hero'),
          stat('Available', f(s.available), 'income', 'Free to spend or allocate'),
          stat('Reserved', f(s.reserved), 'alloc', 'Held in ' + s.activeCount + ' allocation(s)')),
        card('How your Total splits',
          el('div', { class: 'split', role: 'img', 'aria-label': 'Reserved ' + reservedPct + ' percent, Available ' + (s.total > 0 ? 100 - reservedPct : 0) + ' percent' },
            el('span', { class: 'alloc', style: 'width:' + reservedPct + '%' }),
            el('span', { class: 'income', style: 'width:' + (s.total > 0 ? 100 - reservedPct : 0) + '%' })),
          line('Available Balance', f(s.available), 'income'),
          active.map((a) => line('Reserved · ' + a.title, f(MT.calc.allocationStats(state, a).remaining), 'alloc')),
          line('Total Balance', f(s.total), '', true)),
        card('How your Total is calculated',
          line('Opening Balance', f(s.opening)),
          line('+ Total Income', f(s.income), 'income'),
          line('− Total Expenses', f(s.expense), 'expense'),
          line('= Total Balance', f(s.total), '', true),
          line('Net Income (income − expenses)', f(s.net), s.net < 0 ? 'expense' : 'income')));
    }
  };
})(window.MT);
