/* pages/allocations.js — reserve money, spend from it, release, complete, cancel. */
(function (MT) {
  'use strict';
  const { el, button, card, stat, badge, empty, progress, facts } = MT.ui;
  const f = (p) => MT.money.format(p);
  const STATUS_TONE = { active: 'alloc', completed: 'income', cancelled: 'expense' };

  MT.forms.allocation = (existing) => {
    const a = existing || {};
    const available = MT.calc.summary(MT.db.state()).available;
    MT.ui.formModal({
      title: existing ? 'Edit allocation details' : 'Allocate money',
      intro: existing ? '' : 'Available to allocate: ' + f(available),
      submitText: existing ? 'Save changes' : 'Allocate',
      fields: [
        { name: 'title', label: 'Title', value: a.title, placeholder: 'e.g. College' },
        existing ? null : { name: 'amount', label: 'Amount (₹)', type: 'amount' },
        { name: 'purpose', label: 'Purpose', value: a.purpose },
        { name: 'date', label: 'Creation date', type: 'date', half: true, value: a.date || MT.dates.today() },
        { name: 'targetDate', label: 'Target date (optional)', type: 'date', half: true, value: a.targetDate },
        { name: 'priority', label: 'Priority', type: 'select', options: MT.db.PRIORITIES.map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) })), value: a.priority || 'medium' },
        { name: 'notes', label: 'Notes (optional)', type: 'textarea', value: a.notes }
      ].filter(Boolean),
      onSubmit(input) {
        const result = MT.validation.allocation(input, !existing);
        if (!result.ok) return result.errors;
        if (existing) MT.db.editAllocation(existing.id, result.value);
        else MT.db.createAllocation(result.value);
        MT.ui.toast(existing ? 'Allocation updated' : 'Money allocated');
        return null;
      }
    });
  };

  function amountForm(title, intro, label, initial, submitText, apply) {
    MT.ui.formModal({
      title, intro, submitText,
      fields: [{ name: 'amount', label, type: 'amount', value: initial }, { name: 'note', label: 'Reason (optional)' }],
      onSubmit(values) {
        const paise = MT.money.parse(values.amount);
        if (paise === null || paise <= 0) return { amount: 'Enter an amount more than zero.' };
        apply(paise, values.note.trim().slice(0, 200));
        return null;
      }
    });
  }

  function changeAmount(a) {
    const s = MT.calc.allocationStats(MT.db.state(), a);
    const available = MT.calc.summary(MT.db.state()).available;
    amountForm('Change amount · ' + a.title,
      'Current ' + f(s.amount) + '. You can raise it by up to ' + f(available) + ' or lower it by up to ' + f(s.remaining) + '.',
      'New allocation amount (₹)', MT.money.toInput(s.amount), 'Update',
      (paise, note) => { MT.db.changeAllocationAmount(a.id, paise, note); MT.ui.toast('Amount changed'); });
  }

  function release(a) {
    const s = MT.calc.allocationStats(MT.db.state(), a);
    amountForm('Release money · ' + a.title, 'Unused money goes back to Available. Remaining: ' + f(s.remaining) + '.',
      'Amount to release (₹)', MT.money.toInput(s.remaining), 'Release',
      (paise, note) => { MT.db.releaseAllocation(a.id, paise, note); MT.ui.toast(f(paise) + ' released to Available'); });
  }

  async function close(a, status) {
    const state = MT.db.state();
    const s = MT.calc.allocationStats(state, a);
    const sum = MT.calc.summary(state);
    const cancel = status === 'cancelled';
    const ok = await MT.ui.confirm({
      title: (cancel ? 'Cancel' : 'Complete') + ' "' + a.title + '"?',
      message: 'Only the unspent money is released. History is kept and no new expenses can be added.',
      details: facts([
        ['Spent (stays spent)', f(s.spent)],
        ['Remaining to release', f(s.remaining)],
        ['Reserved', f(sum.reserved) + ' → ' + f(sum.reserved - s.remaining)],
        ['Available', f(sum.available) + ' → ' + f(sum.available + s.remaining)],
        ['Total (unchanged)', f(sum.total)]
      ]),
      confirmText: cancel ? 'Cancel allocation' : 'Complete allocation',
      cancelText: 'Keep it',
      danger: cancel
    });
    if (ok) MT.ui.attempt(() => MT.db.closeAllocation(a.id, status), 'Allocation ' + status);
  }

  function actions(a) {
    if (a.status !== 'active') return [button('Edit details', () => MT.forms.allocation(a))];
    const s = MT.calc.allocationStats(MT.db.state(), a);
    const releaseBtn = button('Release', () => release(a));
    releaseBtn.disabled = s.remaining <= 0;
    const spendBtn = button('Add expense', () => MT.forms.expense(null, { allocationId: a.id }), 'primary');
    spendBtn.disabled = s.remaining <= 0;
    return [spendBtn, button('Change amount', () => changeAmount(a)), releaseBtn,
      button('Complete', () => close(a, 'completed')), button('Cancel', () => close(a, 'cancelled'), 'danger-text'),
      button('Edit details', () => MT.forms.allocation(a))];
  }

  function allocationCard(state, a) {
    const s = MT.calc.allocationStats(state, a);
    return el('article', { class: 'card alloc-card ' + a.status },
      el('div', { class: 'row-between' },
        el('h2', {}, el('a', { href: '#/allocations?id=' + a.id, text: a.title })),
        badge(a.status, STATUS_TONE[a.status])),
      a.purpose ? el('p', { class: 'muted', text: a.purpose }) : null,
      el('div', { class: 'mini-stats' },
        stat('Original', f(s.original)), stat('Spent', f(s.spent), 'expense'), stat('Remaining', f(s.remaining), 'alloc')),
      progress(s.percent, 'alloc', s.percent + '% spent'),
      el('p', { class: 'muted small', text: s.percent + '% spent' + (s.changes ? ' · now ' + f(s.amount) : '') + (s.released ? ' · ' + f(s.released) + ' released' : '') }),
      el('p', { class: 'muted small', text: 'Created ' + MT.dates.format(a.date) + (a.targetDate ? ' · Target ' + MT.dates.format(a.targetDate) : '') + ' · ' + a.priority + ' priority' }),
      el('div', { class: 'actions' }, button('Details', () => MT.router.go('allocations?id=' + a.id)), actions(a)));
  }

  function detail(root, state, a) {
    const s = MT.calc.allocationStats(state, a);
    const linked = state.transactions.filter((t) => t.allocationId === a.id).sort(MT.calc.byDateDesc);
    const history = state.allocationHistory.filter((h) => h.allocationId === a.id)
      .sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    const notes = state.notes.filter((n) => n.allocationId === a.id);
    root.append(
      el('a', { class: 'back', href: '#/allocations', text: '← All allocations' }),
      MT.ui.pageHead(a.title, a.purpose, badge(a.status, STATUS_TONE[a.status])),
      el('div', { class: 'stats' },
        stat('Original', f(s.original)), stat('Spent', f(s.spent), 'expense'),
        stat('Remaining', f(s.remaining), 'alloc'), stat('Released', f(s.released), 'income')),
      card(null,
        progress(s.percent, 'alloc', s.percent + '% spent'),
        facts([
          ['Current amount', f(s.amount)], ['Created', MT.dates.format(a.date)],
          ['Target date', a.targetDate ? MT.dates.format(a.targetDate) : '—'], ['Priority', a.priority], ['Status', a.status]
        ]),
        a.notes ? el('p', { class: 'pre', text: a.notes }) : null,
        el('div', { class: 'actions' }, actions(a))),
      card('Related transactions', linked.length ? MT.ui.txTable(linked) : empty('No expenses yet', 'Expenses paid from this allocation show up here.')),
      card('History', el('ul', { class: 'timeline' }, history.map((h) => el('li', {},
        el('div', {}, el('strong', { text: MT.ui.EVENT_LABELS[h.type] }), el('span', { class: 'muted small', text: ' · ' + MT.dates.format(h.date) + (h.note ? ' · ' + h.note : '') })),
        el('span', { class: 'amount ' + (h.type === 'expense' ? 'expense' : 'alloc'), text: MT.ui.eventAmount(h) }))))),
      card('Linked notes',
        notes.length ? el('ul', { class: 'plain' }, notes.map((n) => el('li', {}, el('a', { href: '#/notes?open=' + n.id, text: n.title })))) : el('p', { class: 'muted', text: 'No notes linked to this allocation.' }),
        el('div', { class: 'actions' }, button('New note', () => MT.forms.note(null, { allocationId: a.id }), '', 'plus'))));
  }

  let tab = 'active';

  MT.pages.allocations = {
    title: 'Allocations',
    render(root, params) {
      const state = MT.db.state();
      const selected = params.id && state.allocations.find((a) => a.id === params.id);
      if (selected) { detail(root, state, selected); return; }
      const sum = MT.calc.summary(state);
      const grid = el('div', { class: 'grid cards' });
      function draw() {
        const rank = { high: 0, medium: 1, low: 2 };
        const list = state.allocations.filter((a) => tab === 'all' || a.status === tab)
          .sort((a, b) => rank[a.priority] - rank[b.priority] || b.createdAt.localeCompare(a.createdAt));
        grid.textContent = '';
        if (!list.length) {
          grid.append(card(null, empty(tab === 'all' || tab === 'active' ? 'No active allocations' : 'Nothing ' + tab + ' yet', 'Reserve money for college, rent or an emergency so you do not spend it by mistake.', button('Allocate money', () => MT.forms.allocation(), 'primary', 'plus'))));
        } else grid.append(...list.map((a) => allocationCard(state, a)));
      }
      root.append(
        MT.ui.pageHead('Allocations', 'Money set aside for a purpose', button('Allocate money', () => MT.forms.allocation(), 'primary', 'plus')),
        el('div', { class: 'stats three' },
          stat('Reserved', f(sum.reserved), 'alloc'), stat('Available to allocate', f(sum.available), 'income'), stat('Active', String(sum.activeCount))),
        MT.ui.tabs([['active', 'Active'], ['completed', 'Completed'], ['cancelled', 'Cancelled'], ['all', 'All']], tab, (v) => { tab = v; draw(); }),
        grid);
      draw();
    }
  };
})(window.MT);
