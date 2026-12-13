/* pages/settings.js — theme, categories, backup, restore, CSV and reset. */
(function (MT) {
  'use strict';
  const { el, button, iconButton, card, facts, badge } = MT.ui;
  const fileStamp = () => MT.dates.today();

  function exportJSON(prefix) {
    MT.ui.download((prefix || 'moneytrack-backup') + '-' + fileStamp() + '.json', JSON.stringify(MT.db.buildBackup(), null, 2), 'application/json');
  }

  /* validate → preview → confirm → safety backup → restore */
  async function importFile(file) {
    if (file.size > 10 * 1024 * 1024) { MT.ui.toast('That file is too large to be a MoneyTrack backup.', 'error'); return; }
    let text;
    try { text = await file.text(); } catch (e) { MT.ui.toast('Could not read the file.', 'error'); return; }
    const result = MT.validation.backup(text);
    if (!result.ok) {
      MT.ui.modal({ title: 'Import rejected', body: [el('p', { text: 'Nothing was changed. Problems found:' }), el('ul', {}, result.errors.map((e) => el('li', { text: e })))] });
      return;
    }
    const c = result.counts;
    const s = result.summary;
    const damaged = MT.db.state().problems.length > 0;
    const ok = await MT.ui.confirm({
      title: 'Replace all current data?',
      message: 'This backup will replace everything on this device. Data is not merged. A safety backup of your current data downloads first.',
      details: facts([
        ['Backup created', new Date(result.exportedAt).toLocaleString('en-IN')],
        ['Transactions', String(c.transactions)], ['Allocations', String(c.allocations)], ['Notes', String(c.notes)],
        ['Budgets', String(c.budgets)], ['Categories', String(c.categories)], ['History entries', String(c.allocationHistory)],
        ['Total / Reserved / Available', MT.money.format(s.total) + ' / ' + MT.money.format(s.reserved) + ' / ' + MT.money.format(s.available)]
      ]),
      confirmText: 'Replace', danger: true
    });
    if (!ok) return;
    MT.ui.attempt(() => {
      if (damaged) MT.ui.download('moneytrack-safety-raw-' + fileStamp() + '.json', MT.db.rawDump(), 'application/json');
      else exportJSON('moneytrack-safety');
      MT.db.replaceAll(result.data);
    }, 'Backup restored');
  }

  async function reset() {
    const ok = await MT.ui.confirm({
      title: 'Reset all data?',
      message: 'Every transaction, allocation, note, budget and custom category on this device will be deleted. This cannot be undone. Export a backup first if you might need it.',
      confirmText: 'Delete everything', danger: true, requireText: 'RESET'
    });
    if (ok && MT.ui.attempt(() => MT.db.reset(), 'All data was reset')) MT.router.go('dashboard');
  }

  function categoryList(kind, title) {
    const list = MT.db.state().categories.filter((c) => c.kind === kind);
    return el('div', {},
      el('h3', { text: title }),
      el('ul', { class: 'chips' }, list.map((c) => el('li', {},
        el('span', { text: c.name }),
        c.isDefault ? null : iconButton('close', 'Delete category ' + c.name, async () => {
          if (await MT.ui.confirm({ title: 'Delete category?', message: c.name, confirmText: 'Delete', danger: true })) {
            MT.ui.attempt(() => MT.db.deleteCategory(c.id), 'Category deleted');
          }
        }, 'ghost')))),
      button('Add ' + kind + ' category', () => MT.ui.formModal({
        title: 'New ' + kind + ' category',
        fields: [{ name: 'name', label: 'Category name' }],
        onSubmit(v) { MT.db.addCategory(kind, v.name); MT.ui.toast('Category added'); }
      }), '', 'plus'));
  }

  MT.pages.settings = {
    title: 'Settings',
    render(root) {
      const state = MT.db.state();
      const used = MT.storage.usageBytes();
      const limit = 5 * 1024 * 1024;
      const size = used < 1024 ? used + ' B' : used < 1048576 ? (used / 1024).toFixed(1) + ' KB' : (used / 1048576).toFixed(2) + ' MB';
      const picker = el('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true', onChange: (e) => { const file = e.target.files[0]; e.target.value = ''; if (file) importFile(file); } });

      root.append(
        MT.ui.pageHead('Settings', 'Preferences and your data'),
        el('div', { class: 'grid two' },
          card('Appearance',
            el('p', { class: 'muted', text: 'Current theme: ' + (document.documentElement.dataset.theme || 'dark') }),
            button('Switch theme', () => MT.app.toggleTheme())),
          card('Opening balance',
            el('p', {}, el('strong', { text: MT.money.format(state.settings.openingBalancePaise) }), el('span', { class: 'muted', text: ' — money you already had. Not counted as income.' })),
            button('Edit', () => MT.forms.openingBalance(false))),
          card('Backup and restore',
            el('p', { class: 'muted', text: 'Your data lives only in this browser. Export a backup regularly.' }),
            el('div', { class: 'actions' },
              button('Export JSON', () => { if (state.problems.length) MT.ui.download('moneytrack-raw-' + fileStamp() + '.json', MT.db.rawDump(), 'application/json'); else exportJSON(); }, 'primary'),
              button('Import JSON', () => picker.click()),
              button('Export CSV', () => MT.ui.download('moneytrack-' + fileStamp() + '.csv', '﻿' + MT.db.buildCSV(MT.db.state()), 'text/csv;charset=utf-8'))),
            picker),
          card('Storage',
            el('p', { text: 'About ' + size + ' used of a typical 5 MB browser limit.' }),
            MT.ui.progress(Math.ceil((used / limit) * 100), '', 'Storage used'),
            MT.storage.isPersistent() ? null : badge('Storage blocked: data will be lost on refresh', 'expense'),
            el('p', { class: 'muted small', text: 'LocalStorage is not encrypted. Anyone with access to this browser profile can read it, so never store bank passwords, PINs or card numbers here.' })),
          card('Categories', categoryList('income', 'Income'), categoryList('expense', 'Expense')),
          card('Danger zone',
            el('p', { class: 'muted', text: 'Delete all MoneyTrack data from this browser.' }),
            button('Reset all data', reset, 'danger'))));
    }
  };
})(window.MT);
