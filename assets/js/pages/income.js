/* pages/income.js — income form and income history. */
(function (MT) {
  'use strict';
  const { el, button, filter, card, stat, empty } = MT.ui;

  /* "+ New" button placed beside a category dropdown. */
  MT.forms.categoryAddon = (kind) => (select) => button('New', () => {
    MT.ui.formModal({
      title: 'New ' + kind + ' category',
      fields: [{ name: 'name', label: 'Category name' }],
      submitText: 'Add category',
      onSubmit(values) {
        const created = MT.db.addCategory(kind, values.name);
        select.append(el('option', { value: created.id, text: created.name }));
        select.value = created.id;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  }, '', 'plus');

  MT.forms.categoryOptions = (kind) => MT.db.state().categories.filter((c) => c.kind === kind).map((c) => ({ value: c.id, label: c.name }));

  MT.forms.income = (existing) => {
    const t = existing || {};
    const today = MT.dates.today();
    MT.ui.formModal({
      title: existing ? 'Edit income' : 'Add income',
      submitText: existing ? 'Save changes' : 'Add income',
      fields: [
        { name: 'title', label: 'Title', value: t.title, placeholder: 'e.g. December pocket money' },
        { name: 'amount', label: 'Amount (₹)', type: 'amount', half: true, value: existing ? MT.money.toInput(t.amountPaise) : '' },
        { name: 'date', label: 'Date', type: 'date', half: true, value: t.date || today, max: today },
        { name: 'categoryId', label: 'Category', type: 'select', options: MT.forms.categoryOptions('income'), value: t.categoryId, addon: MT.forms.categoryAddon('income') },
        { name: 'source', label: 'Source (optional)', half: true, value: t.source, placeholder: 'e.g. Dad, client name' },
        { name: 'paymentMethod', label: 'Payment method', type: 'select', half: true, options: MT.db.PAYMENT_METHODS.map((m) => ({ value: m, label: m })), value: t.paymentMethod || 'UPI' },
        { name: 'notes', label: 'Description (optional)', type: 'textarea', value: t.notes }
      ],
      onSubmit(input) {
        const result = MT.validation.transaction('income', input, MT.db.state());
        if (!result.ok) return result.errors;
        if (existing) MT.db.updateTransaction(existing.id, result.value);
        else MT.db.addTransaction(result.value);
        MT.ui.toast(existing ? 'Income updated' : 'Income added');
        return null;
      }
    });
  };

  const view = { q: '', category: '', source: '', from: '', to: '', sort: 'newest' };

  MT.pages.income = {
    title: 'Income',
    render(root) {
      const state = MT.db.state();
      const all = MT.calc.ofType(state.transactions, 'income');
      const month = MT.dates.today().slice(0, 7);
      const results = el('div');
      const sources = Array.from(new Set(all.map((t) => t.source).filter(Boolean))).sort();
      if (view.source && !sources.includes(view.source)) view.source = '';

      function draw() {
        const q = view.q.toLowerCase();
        const list = MT.calc.inRange(all, view.from, view.to).filter((t) =>
          (!view.category || t.categoryId === view.category) &&
          (!view.source || t.source === view.source) &&
          (!q || (t.title + ' ' + t.source + ' ' + t.notes).toLowerCase().includes(q)));
        list.sort({
          newest: MT.calc.byDateDesc,
          oldest: (a, b) => MT.calc.byDateDesc(b, a),
          high: (a, b) => b.amountPaise - a.amountPaise,
          low: (a, b) => a.amountPaise - b.amountPaise
        }[view.sort]);
        results.textContent = '';
        results.append(card('History — ' + list.length + ' record' + (list.length === 1 ? '' : 's') + ', ' + MT.money.format(MT.calc.sum(list)),
          list.length ? MT.ui.txTable(list)
            : empty(all.length ? 'Nothing matches' : 'No income yet', all.length ? 'Try changing the filters.' : 'Add your first income to get started.',
              all.length ? null : button('Add income', () => MT.forms.income(), 'primary', 'plus'))));
      }
      const set = (key) => (value) => { view[key] = value; draw(); };

      root.append(
        MT.ui.pageHead('Income', 'Money you have received', button('Add income', () => MT.forms.income(), 'primary', 'plus')),
        el('div', { class: 'stats three' },
          stat('Total income', MT.money.format(MT.calc.sum(all)), 'income'),
          stat('This month', MT.money.format(MT.calc.sum(MT.calc.inRange(all, month + '-01', MT.dates.monthEnd(month)))), 'income'),
          stat('Records', String(all.length))),
        el('div', { class: 'toolbar' },
          filter('Search', 'search', view.q, set('q')),
          filter('Category', 'select', view.category, set('category'), [['', 'All']].concat(MT.forms.categoryOptions('income').map((o) => [o.value, o.label]))),
          filter('Source', 'select', view.source, set('source'), [['', 'All']].concat(sources.map((s) => [s, s]))),
          filter('From', 'date', view.from, set('from')),
          filter('To', 'date', view.to, set('to')),
          filter('Sort', 'select', view.sort, set('sort'), [['newest', 'Newest'], ['oldest', 'Oldest'], ['high', 'Amount: high to low'], ['low', 'Amount: low to high']])),
        results);
      draw();
    }
  };
})(window.MT);
