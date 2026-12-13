/* pages/budgets.js — spending limits. Budgets never change balances. */
(function (MT) {
  'use strict';
  const { el, button, card, stat, badge, empty, progress } = MT.ui;
  const LEVEL = { ok: ['On track', 'income', ''], warn: ['75% used', 'warn', 'warn'], high: ['90% used', 'warn', 'warn'], over: ['Limit reached', 'expense', 'expense'] };

  MT.forms.budget = (existing) => {
    const b = existing || {};
    const month = MT.dates.today().slice(0, 7);
    let previousType = b.type || 'monthly';
    MT.ui.formModal({
      title: existing ? 'Edit budget' : 'New budget',
      fields: [
        { name: 'name', label: 'Name', value: b.name, placeholder: 'e.g. Food this month' },
        { name: 'type', label: 'Budget type', type: 'select', value: previousType, options: [{ value: 'monthly', label: 'Monthly' }, { value: 'category', label: 'Category' }, { value: 'custom', label: 'Custom period' }] },
        { name: 'amount', label: 'Limit (₹)', type: 'amount', half: true, value: existing ? MT.money.toInput(b.amountPaise) : '' },
        { name: 'categoryId', label: 'Category', type: 'select', half: true, value: b.categoryId || '', options: [{ value: '', label: 'All categories' }].concat(MT.forms.categoryOptions('expense')) },
        { name: 'start', label: 'Start date', type: 'date', half: true, value: b.start || MT.dates.monthStart(month) },
        { name: 'end', label: 'End date', type: 'date', half: true, value: b.end || MT.dates.monthEnd(month) },
        { name: 'description', label: 'Description (optional)', type: 'textarea', value: b.description }
      ],
      onChange(values, controls) {
        if (values.type === 'monthly' && previousType !== 'monthly') {
          const key = (values.start || MT.dates.today()).slice(0, 7);
          controls.start.input.value = MT.dates.monthStart(key);
          controls.end.input.value = MT.dates.monthEnd(key);
        }
        previousType = values.type;
      },
      onSubmit(input) {
        const result = MT.validation.budget(input);
        if (!result.ok) return result.errors;
        MT.db.saveBudget(existing ? existing.id : null, result.value);
        MT.ui.toast('Budget saved');
        return null;
      }
    });
  };

  async function remove(b) {
    const ok = await MT.ui.confirm({ title: 'Delete budget?', message: '"' + b.name + '" will be deleted. Your transactions are not affected.', confirmText: 'Delete', danger: true });
    if (ok) MT.ui.attempt(() => MT.db.deleteBudget(b.id), 'Budget deleted');
  }

  MT.pages.budgets = {
    title: 'Budgets',
    render(root) {
      const state = MT.db.state();
      const f = MT.money.format;
      const list = state.budgets.slice().sort((a, b) => b.start.localeCompare(a.start));
      root.append(
        MT.ui.pageHead('Budgets', 'Warnings at 75%, 90% and 100%', button('New budget', () => MT.forms.budget(), 'primary', 'plus')),
        list.length ? el('div', { class: 'grid cards' }, list.map((b) => {
          const s = MT.calc.budgetStats(state, b);
          const [label, badgeTone, barTone] = LEVEL[s.level];
          return el('article', { class: 'card budget ' + s.level },
            el('div', { class: 'row-between' }, el('h2', { text: b.name }), badge(s.percent > 100 ? 'Over budget' : label, badgeTone)),
            el('p', { class: 'muted small', text: (b.categoryId ? MT.ui.categoryName(b.categoryId) : 'All categories') + ' · ' + MT.dates.format(b.start) + ' – ' + MT.dates.format(b.end) }),
            el('div', { class: 'mini-stats' }, stat('Limit', f(b.amountPaise)), stat('Spent', f(s.spent), 'expense'), stat('Remaining', f(s.remaining), s.remaining < 0 ? 'expense' : 'income')),
            progress(s.percent, barTone, b.name + ' ' + s.percent + '% used'),
            el('p', { class: 'muted small', text: s.percent + '% used' }),
            b.description ? el('p', { class: 'pre', text: b.description }) : null,
            el('div', { class: 'actions' }, button('Edit', () => MT.forms.budget(b)), button('Delete', () => remove(b), 'danger-text')));
        })) : card(null, empty('No budgets yet', 'Set a monthly, category or custom-period limit.', button('New budget', () => MT.forms.budget(), 'primary', 'plus'))));
    }
  };
})(window.MT);
