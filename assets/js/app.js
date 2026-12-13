/* app.js — shell (sidebar, header, bottom nav), theme, global search, startup. */
(function (MT) {
  'use strict';
  const { el, icon, button, iconButton } = MT.ui;
  const $ = (id) => document.getElementById(id);

  const NAV = [
    ['dashboard', 'Dashboard', 'dashboard'], ['money', 'My Money', 'wallet'], ['income', 'Income', 'income'],
    ['expenses', 'Expenses', 'expense'], ['allocations', 'Allocations', 'alloc'], ['transactions', 'Transactions', 'list'],
    ['notes', 'Notes', 'note'], ['budgets', 'Budgets', 'budget'], ['analytics', 'Analytics & Reports', 'chart'],
    ['calendar', 'Calendar', 'calendar'], ['settings', 'Settings', 'settings']
  ];
  const BOTTOM = ['dashboard', 'income', 'expenses', 'allocations'];

  const link = ([route, label, iconName]) => el('a', { href: '#/' + route, class: 'nav-link', 'data-route': route }, icon(iconName), el('span', { text: label }));
  const logo = () => el('a', { class: 'logo', href: '#/dashboard' }, el('span', { class: 'logo-mark', 'aria-hidden': 'true', text: '₹' }), el('span', { text: 'MoneyTrack' }));

  /* ---------- theme ---------- */
  let theme = 'dark';
  function applyTheme(value) {
    theme = value === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll('.theme-toggle').forEach((b) => {
      b.textContent = '';
      b.append(icon(theme === 'dark' ? 'sun' : 'moon'));
      const label = 'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' theme';
      b.setAttribute('aria-label', label);
      b.title = label;
    });
  }
  function toggleTheme() {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
    try { MT.db.saveSettings({ theme }); } catch (e) { /* damaged storage: theme lasts for this visit */ }
    MT.router.refresh();
  }

  /* ---------- global search ---------- */
  function openSearch() {
    if (document.querySelector('.search-input')) return;
    const results = el('div', { class: 'search-results', 'aria-live': 'polite' });
    const input = el('input', { type: 'search', class: 'search-input', 'aria-label': 'Search everything', placeholder: 'Transactions, categories, allocations, notes…', autocomplete: 'off' });
    const m = MT.ui.modal({ title: 'Search', body: [input, results], wide: true });
    input.focus();
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      results.textContent = '';
      if (!q) return;
      const state = MT.db.state();
      const has = (s) => s.toLowerCase().includes(q);
      const hit = (title, sub, run) => el('button', { type: 'button', class: 'search-hit', onClick: () => { m.close(); run(); } }, el('strong', { text: title }), el('span', { class: 'muted small', text: sub }));
      const groups = [
        ['Transactions', state.transactions.filter((t) => has(t.title) || has(MT.ui.categoryName(t.categoryId))).sort(MT.calc.byDateDesc)
          .map((t) => hit(t.title, MT.ui.categoryName(t.categoryId) + ' · ' + MT.dates.format(t.date) + ' · ' + MT.money.format(t.amountPaise), () => MT.actions.viewTransaction(t.id)))],
        ['Categories', state.categories.filter((c) => has(c.name)).map((c) => hit(c.name, c.kind + ' category', () => MT.router.go(c.kind === 'income' ? 'income' : 'expenses')))],
        ['Allocations', state.allocations.filter((a) => has(a.title)).map((a) => hit(a.title, a.status, () => MT.router.go('allocations?id=' + a.id)))],
        ['Notes', state.notes.filter((n) => has(n.title) || has(n.content)).map((n) => hit(n.title, n.content.slice(0, 80), () => MT.actions.viewNote(n.id)))]
      ].filter(([, items]) => items.length);
      if (!groups.length) results.append(MT.ui.empty('No matches', 'Try a different word.'));
      groups.forEach(([name, items]) => results.append(el('h3', { text: name }), ...items.slice(0, 8)));
    });
  }

  /* ---------- shell ---------- */
  function buildShell() {
    $('sidebar').append(
      logo(),
      button('Search', openSearch, 'search-btn', 'search'),
      el('nav', { 'aria-label': 'Main' }, NAV.map(link)),
      el('div', { class: 'side-summary', id: 'side-summary' }),
      el('button', { type: 'button', class: 'btn icon-btn theme-toggle', onClick: toggleTheme }));

    $('topbar').append(logo(), el('div', { class: 'row' },
      iconButton('search', 'Search', openSearch, 'ghost'),
      el('button', { type: 'button', class: 'btn icon-btn ghost theme-toggle', onClick: toggleTheme })));

    const more = el('button', { type: 'button', class: 'nav-link', id: 'more-btn', 'aria-expanded': 'false', 'aria-controls': 'drawer' }, icon('menu'), el('span', { text: 'More' }));
    $('bottomnav').append(...NAV.filter((n) => BOTTOM.includes(n[0])).map(link), more);
    $('drawer').append(...NAV.filter((n) => !BOTTOM.includes(n[0])).map(link));

    const setDrawer = (open) => { $('drawer').hidden = !open; more.setAttribute('aria-expanded', String(open)); };
    more.addEventListener('click', () => setDrawer($('drawer').hidden));
    window.addEventListener('hashchange', () => setDrawer(false));
    document.addEventListener('click', (e) => { if (!$('drawer').contains(e.target) && !more.contains(e.target)) setDrawer(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') setDrawer(false);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
    });
  }

  function updateChrome() {
    const state = MT.db.state();
    const s = MT.calc.summary(state);
    const box = $('side-summary');
    box.textContent = '';
    [['Total', s.total, ''], ['Available', s.available, 'income'], ['Reserved', s.reserved, 'alloc']].forEach(([label, value, tone]) => {
      box.append(el('div', { class: 'row-between' }, el('span', { class: 'muted', text: label }), el('strong', { class: 'amount ' + tone, text: MT.money.format(value) })));
    });

    const banner = $('banner');
    banner.textContent = '';
    if (state.problems.length) {
      banner.append(el('div', { class: 'banner', role: 'alert' },
        el('strong', { text: 'Your saved data could not be read. ' }),
        el('span', { text: 'Nothing has been erased, and changes are blocked. ' + state.problems[0] + ' ' }),
        el('a', { href: '#/settings', text: 'Open Settings' }), el('span', { text: ' to export it, restore a backup or reset.' })));
    } else if (!MT.storage.isPersistent()) {
      banner.append(el('div', { class: 'banner', role: 'alert', text: 'This browser is blocking storage, so your data will be lost when you close the page.' }));
    }
  }

  function start() {
    buildShell();
    const state = MT.db.state();
    applyTheme(state.settings.theme);
    MT.db.subscribe(() => { applyTheme(MT.db.state().problems.length ? theme : MT.db.state().settings.theme); updateChrome(); MT.router.refresh(); });
    updateChrome();
    MT.router.start();
    // Another tab changed the data: reload so nothing stale is shown.
    window.addEventListener('storage', (e) => { if (!e.key || e.key.startsWith(MT.storage.PREFIX)) MT.db.reload(); });
    const current = MT.db.state();
    if (!current.problems.length && !current.settings.onboarded) MT.forms.openingBalance(true);
  }

  MT.app = { toggleTheme };
  start();
})(window.MT);
