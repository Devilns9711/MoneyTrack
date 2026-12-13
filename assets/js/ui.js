/* ui.js — DOM helpers and shared components. User text only ever goes through textContent. */
(function (MT) {
  'use strict';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
    wallet: 'M20 7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1M16 14h.01',
    income: 'M12 19V5M5 12l7-7 7 7',
    expense: 'M12 5v14M19 12l-7 7-7-7',
    alloc: 'M21 12A9 9 0 1 1 12 3v9zM15 3.5A9 9 0 0 1 20.500 9H15z',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    note: 'M14 3H5v18h14V8zM14 3v5h5M8 13h8M8 17h5',
    budget: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20zM12 18a6 6 0 1 1 0-12 6 6 0 0 1 0 12zM12 14a2 2 0 1 1 0-4 2 2 0 0 1 0 4z',
    chart: 'M3 3v18h18M8 17v-5M13 17V8M18 17v-8',
    calendar: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
    settings: 'M4 6h10M18 6h2M14 4v4M4 12h2M10 12h10M6 10v4M4 18h12M20 18h0M16 16v4',
    search: 'M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16zM21 21l-4.300-4.300',
    plus: 'M12 5v14M5 12h14',
    close: 'M6 6l12 12M18 6L6 18',
    menu: 'M4 6h16M4 12h16M4 18h16',
    sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19',
    moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z',
    pin: 'M12 17v5M8 3h8l-1 7 3 3v2H6v-2l3-3z',
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7'
  };

  /* el('div', { class: 'x', onClick: fn }, child, 'text') */
  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    Object.entries(props || {}).forEach(([key, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'value') node.value = value;
      else node.setAttribute(key, value === true ? '' : value);
    });
    children.flat(Infinity).forEach((child) => {
      if (child === null || child === undefined || child === false) return;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    });
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', ICONS[name] || ICONS.list);
    svg.append(path);
    return svg;
  }

  const button = (label, onClick, variant, iconName) =>
    el('button', { type: 'button', class: 'btn ' + (variant || ''), onClick }, iconName ? icon(iconName) : null, label ? el('span', { text: label }) : null);
  const iconButton = (iconName, label, onClick, variant) =>
    el('button', { type: 'button', class: 'btn icon-btn ' + (variant || ''), 'aria-label': label, title: label, onClick }, icon(iconName));

  /* ---------- toasts ---------- */
  function toast(message, tone) {
    const root = document.getElementById('toasts');
    if (!root) return;
    const node = el('div', { class: 'toast ' + (tone || 'ok'), role: tone === 'error' ? 'alert' : 'status', text: message });
    root.append(node);
    setTimeout(() => node.remove(), tone === 'error' ? 7000 : 3000);
  }

  /* Runs a change and shows the reason if a money rule blocks it. */
  function attempt(fn, success) {
    try {
      fn();
      if (success) toast(success);
      return true;
    } catch (error) {
      toast(error.message, 'error');
      return false;
    }
  }

  /* ---------- modals ---------- */
  const stack = [];
  function modal({ title, body, footer, wide, onClose }) {
    const opener = document.activeElement;
    const titleId = 'modal-title-' + stack.length;
    const dialog = el('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' });
    const overlay = el('div', { class: 'overlay' }, dialog);
    let open = true;
    function close() {
      if (!open) return;
      open = false;
      stack.splice(stack.indexOf(api), 1);
      overlay.remove();
      if (!stack.length) document.body.classList.remove('modal-open');
      if (opener && opener.isConnected) opener.focus();
      if (onClose) onClose();
    }
    const api = { close, dialog };
    dialog.append(
      el('div', { class: 'modal-head' }, el('h2', { id: titleId, text: title }), iconButton('close', 'Close', close, 'ghost')),
      el('div', { class: 'modal-body' }, body),
      footer ? el('div', { class: 'modal-foot' }, footer) : ''
    );
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
    stack.push(api);
    document.body.append(overlay);
    document.body.classList.add('modal-open');
    const first = dialog.querySelector('.modal-body input, .modal-body select, .modal-body textarea');
    (first || dialog).focus();
    return api;
  }

  document.addEventListener('keydown', (e) => {
    const top = stack[stack.length - 1];
    if (!top) return;
    if (e.key === 'Escape') { e.preventDefault(); top.close(); return; }
    if (e.key !== 'Tab') return;
    const items = Array.from(top.dialog.querySelectorAll('button, input, select, textarea, a[href]'))
      .filter((n) => !n.disabled && n.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (!top.dialog.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  const closeAll = () => stack.slice().reverse().forEach((m) => m.close());

  /* Promise<boolean>. requireText forces the user to type a word. */
  function confirmDialog({ title, message, details, confirmText, cancelText, danger, requireText }) {
    return new Promise((resolve) => {
      let answer = false;
      const ok = el('button', { type: 'button', class: 'btn ' + (danger ? 'danger' : 'primary'), text: confirmText || 'Confirm' });
      const body = [el('p', { text: message }), details || null];
      if (requireText) {
        ok.disabled = true;
        const input = el('input', { id: 'confirm-text', autocomplete: 'off', onInput: () => { ok.disabled = input.value.trim() !== requireText; } });
        body.push(el('div', { class: 'field' }, el('label', { for: 'confirm-text', text: 'Type ' + requireText + ' to continue' }), input));
      }
      const m = modal({
        title, body,
        footer: [button(cancelText || 'Cancel', () => m.close()), ok],
        onClose: () => resolve(answer)
      });
      ok.addEventListener('click', () => { answer = true; m.close(); });
    });
  }

  /* ---------- forms ---------- */
  let fieldSeq = 0;
  function control(field) {
    const id = 'f-' + field.name + '-' + (++fieldSeq);
    let input;
    if (field.type === 'select') {
      input = el('select', { id, name: field.name }, field.options.map((o) => el('option', { value: o.value, text: o.label })));
    } else if (field.type === 'textarea') {
      input = el('textarea', { id, name: field.name, rows: field.rows || 3 });
    } else {
      input = el('input', {
        id, name: field.name,
        type: field.type === 'amount' ? 'text' : field.type || 'text',
        inputmode: field.type === 'amount' ? 'decimal' : null,
        autocomplete: 'off', max: field.max, placeholder: field.placeholder
      });
    }
    if (field.value !== undefined && field.value !== null) input.value = field.value;
    const error = el('p', { class: 'field-error', id: id + '-err' });
    input.setAttribute('aria-describedby', id + '-err');
    const hint = el('p', { class: 'hint', text: field.hint || '' });
    const wrap = el('div', { class: 'field' + (field.half ? ' half' : '') },
      el('label', { for: id, text: field.label }),
      field.addon ? el('div', { class: 'with-addon' }, input, field.addon(input)) : input,
      hint, error);
    return { input, wrap, error, hint };
  }

  /* onSubmit(values) returns an errors object, or nothing on success. */
  function formModal({ title, fields, submitText, onSubmit, onChange, intro }) {
    const controls = {};
    const formError = el('p', { class: 'form-error', role: 'alert' });
    const submit = el('button', { type: 'submit', class: 'btn primary', text: submitText || 'Save' });
    const grid = el('div', { class: 'form-grid' });
    fields.forEach((f) => { controls[f.name] = control(f); grid.append(controls[f.name].wrap); });
    let busy = false;
    const values = () => Object.fromEntries(Object.entries(controls).map(([k, c]) => [k, c.input.value]));
    const form = el('form', { novalidate: true }, intro ? el('p', { class: 'muted', text: intro }) : null, grid, formError,
      el('div', { class: 'modal-foot inline' }, button('Cancel', () => m.close()), submit));
    const m = modal({ title, body: form });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (busy) return; // blocks double submission
      busy = true;
      submit.disabled = true;
      formError.textContent = '';
      Object.values(controls).forEach((c) => { c.error.textContent = ''; c.input.removeAttribute('aria-invalid'); });
      try {
        const errors = onSubmit(values());
        if (!errors) { m.close(); return; }
        Object.entries(errors).forEach(([name, message]) => {
          if (controls[name]) {
            controls[name].error.textContent = message;
            controls[name].input.setAttribute('aria-invalid', 'true');
          } else formError.textContent = message;
        });
        const bad = form.querySelector('[aria-invalid="true"]');
        if (bad) bad.focus();
      } catch (error) {
        formError.textContent = error.message;
      }
      busy = false;
      submit.disabled = false;
    });
    if (onChange) {
      const run = () => onChange(values(), controls);
      form.addEventListener('input', run);
      form.addEventListener('change', run);
      run();
    }
    return { modal: m, controls };
  }

  /* ---------- building blocks ---------- */
  const pageHead = (title, subtitle, ...actions) => el('header', { class: 'page-head' },
    el('div', {}, el('h1', { text: title }), subtitle ? el('p', { class: 'muted', text: subtitle }) : null),
    el('div', { class: 'actions' }, actions));
  const card = (title, ...children) => el('section', { class: 'card' }, title ? el('h2', { text: title }) : null, children);
  const stat = (label, value, tone, sub) => el('div', { class: 'stat ' + (tone || '') },
    el('span', { class: 'stat-label', text: label }), el('strong', { class: 'stat-value', text: value }), sub ? el('small', { class: 'muted', text: sub }) : null);
  const badge = (label, tone) => el('span', { class: 'badge ' + (tone || ''), text: label });
  const empty = (title, message, action) => el('div', { class: 'empty' }, el('strong', { text: title }), el('p', { text: message || '' }), action || null);
  const progress = (value, tone, label) => el('div', {
    class: 'progress ' + (tone || ''), role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100',
    'aria-valuenow': String(Math.min(value, 100)), 'aria-label': label || 'Progress'
  }, el('span', { style: 'width:' + Math.min(value, 100) + '%' }));
  const facts = (pairs) => el('dl', { class: 'facts' }, pairs.map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v }))));

  /* A labelled filter control for toolbars. */
  function filter(label, type, value, onChange, options) {
    const id = 'flt-' + (++fieldSeq);
    const input = type === 'select'
      ? el('select', { id }, options.map(([v, t]) => el('option', { value: v, text: t })))
      : el('input', { id, type, inputmode: type === 'text' ? 'decimal' : null });
    input.value = value;
    input.addEventListener(type === 'select' || type === 'date' ? 'change' : 'input', () => onChange(input.value));
    return el('div', { class: 'filter' + (type === 'search' ? ' grow' : '') }, el('label', { for: id, text: label }), input);
  }

  function tabs(options, current, onSelect) {
    const root = el('div', { class: 'tabs', role: 'group' });
    options.forEach(([value, label]) => {
      root.append(el('button', {
        type: 'button', class: 'tab' + (value === current ? ' active' : ''), 'aria-pressed': String(value === current), text: label,
        onClick: (e) => {
          root.querySelectorAll('.tab').forEach((t) => { t.classList.remove('active'); t.setAttribute('aria-pressed', 'false'); });
          e.currentTarget.classList.add('active');
          e.currentTarget.setAttribute('aria-pressed', 'true');
          onSelect(value);
        }
      }));
    });
    return root;
  }

  /* ---------- record lookups and the shared transaction table ---------- */
  const categoryName = (id) => (MT.db.state().categories.find((c) => c.id === id) || {}).name || 'Uncategorised';
  const allocationName = (id) => (MT.db.state().allocations.find((a) => a.id === id) || {}).title || '';
  const EVENT_LABELS = { created: 'Allocated', changed: 'Amount changed', expense: 'Spent', released: 'Released', completed: 'Completed', cancelled: 'Cancelled' };

  function eventAmount(h) {
    const sign = h.type === 'changed' ? (h.amountPaise > 0 ? '+' : '−') : '';
    return sign + MT.money.format(Math.abs(h.amountPaise));
  }

  /* rows: transactions, and allocation events (which have allocationId + no title). */
  function txTable(rows) {
    const head = ['Title', 'Type', 'Category', 'Date', 'Method', 'Amount'];
    const body = rows.map((r) => {
      const isEvent = !('title' in r);
      const open = () => (isEvent ? MT.actions.viewEvent(r) : MT.actions.viewTransaction(r.id));
      const name = isEvent ? allocationName(r.allocationId) : r.title;
      const cells = [
        el('button', { type: 'button', class: 'link', onClick: open, text: name }),
        isEvent ? badge(EVENT_LABELS[r.type], 'alloc')
          : el('span', { class: 'badges' }, badge(r.type === 'income' ? 'Income' : 'Expense', r.type), r.allocationId ? badge(allocationName(r.allocationId), 'alloc') : null),
        isEvent ? 'Allocation' : categoryName(r.categoryId),
        MT.dates.format(r.date),
        isEvent ? '—' : r.paymentMethod,
        el('span', {
          class: 'amount ' + (isEvent ? 'alloc' : r.type),
          text: isEvent ? eventAmount(r) : (r.type === 'income' ? '+' : '−') + MT.money.format(r.amountPaise)
        })
      ];
      return el('tr', { class: isEvent ? 'is-event' : '' }, cells.map((c, i) => el('td', { 'data-label': head[i] }, c)));
    });
    return el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, head.map((h) => el('th', { scope: 'col', text: h })))),
      el('tbody', {}, body));
  }

  /* ---------- charts ---------- */
  const charts = [];
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const PALETTE = ['#3987e5', '#199e70', '#c98500', '#e66767', '#9085e9', '#d95926', '#d55181', '#008300', '#7a8699', '#1baf7a', '#b07cc6', '#8a6d3b'];

  function destroyCharts() { charts.splice(0).forEach((c) => c.destroy()); }

  /* datasets: [{ label, data (paise), color }] — color may be a CSS variable name. */
  function chartCard(title, { type, labels, datasets }) {
    const hasData = datasets.some((d) => d.data.some((v) => v !== 0));
    if (!hasData) return card(title, empty('No data yet', 'This chart fills in once you add records.'));
    if (!window.Chart) return card(title, empty('Chart library missing', 'Put chart.umd.min.js in assets/vendor/.'));
    const canvas = el('canvas', { role: 'img', 'aria-label': title + ' chart' });
    const node = card(title, el('div', { class: 'chart-box' }, canvas));
    const color = (c) => (c && c.startsWith('--') ? cssVar(c) : c);
    const pie = type === 'doughnut';
    // Draw after the node is in the page so Chart.js can measure it.
    requestAnimationFrame(() => {
      if (!canvas.isConnected) return;
      charts.push(new window.Chart(canvas, {
        type,
        data: {
          labels,
          datasets: datasets.map((d) => ({
            label: d.label,
            data: d.data.map((p) => p / 100),
            backgroundColor: pie ? labels.map((_, i) => PALETTE[i % PALETTE.length]) : color(d.color),
            borderColor: pie ? cssVar('--surface') : color(d.color),
            borderWidth: 2,
            borderRadius: type === 'bar' ? 4 : 0,
            tension: 0.3,
            pointRadius: labels.length > 40 ? 0 : 3
          }))
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 400 },
          plugins: {
            legend: { display: pie || datasets.length > 1, position: 'bottom', labels: { color: cssVar('--muted'), boxWidth: 12 } },
            tooltip: {
              callbacks: {
                label: (ctx) => (pie ? ctx.label : ctx.dataset.label) + ': ' + MT.money.format(Math.round(ctx.raw * 100))
              }
            }
          },
          scales: pie ? {} : {
            x: { ticks: { color: cssVar('--muted'), maxRotation: 0, autoSkip: true }, grid: { display: false } },
            y: { beginAtZero: true, ticks: { color: cssVar('--muted'), callback: (v) => '₹' + Number(v).toLocaleString('en-IN') }, grid: { color: cssVar('--border') } }
          }
        }
      }));
    });
    return node;
  }

  function download(filename, content, mime) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = el('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  MT.ui = {
    el, icon, button, iconButton, toast, attempt, modal, closeAll, confirm: confirmDialog, formModal,
    pageHead, card, stat, badge, empty, progress, facts, filter, tabs, txTable,
    categoryName, allocationName, EVENT_LABELS, eventAmount, chartCard, destroyCharts, download
  };
  MT.pages = {};
  MT.forms = {};
  MT.actions = {};
})(window.MT);
