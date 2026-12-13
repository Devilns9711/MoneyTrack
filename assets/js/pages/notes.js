/* pages/notes.js — notes with tags, pins and allocation links. */
(function (MT) {
  'use strict';
  const { el, button, iconButton, filter, badge, empty, card } = MT.ui;
  const stamp = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const TONE = { high: 'warn', medium: '', low: '' };

  MT.forms.note = (existing, preset) => {
    const n = existing || preset || {};
    const allocations = [{ value: '', label: 'None' }].concat(MT.db.state().allocations.map((a) => ({ value: a.id, label: a.title })));
    MT.ui.formModal({
      title: existing ? 'Edit note' : 'Create note',
      fields: [
        { name: 'title', label: 'Title', value: n.title },
        { name: 'content', label: 'Content', type: 'textarea', rows: 6, value: n.content },
        { name: 'allocationId', label: 'Related allocation', type: 'select', options: allocations, value: n.allocationId || '' },
        { name: 'tags', label: 'Tags (comma separated)', value: (n.tags || []).join(', ') },
        { name: 'priority', label: 'Priority', type: 'select', half: true, options: MT.db.PRIORITIES.map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) })), value: n.priority || 'medium' },
        { name: 'date', label: 'Date', type: 'date', half: true, value: n.date || MT.dates.today() }
      ],
      onSubmit(input) {
        const result = MT.validation.note(input);
        if (!result.ok) return result.errors;
        MT.db.saveNote(existing ? existing.id : null, result.value);
        MT.ui.toast('Note saved');
        return null;
      }
    });
  };

  async function remove(note) {
    const ok = await MT.ui.confirm({ title: 'Delete note?', message: '"' + note.title + '" will be permanently deleted.', confirmText: 'Delete', danger: true });
    if (!ok) return false;
    return MT.ui.attempt(() => MT.db.deleteNote(note.id), 'Note deleted');
  }

  const meta = (n) => 'Created ' + stamp(n.createdAt) + ' · Modified ' + stamp(n.updatedAt);
  const allocationLink = (n) => n.allocationId ? el('a', { class: 'badge alloc', href: '#/allocations?id=' + n.allocationId, text: MT.ui.allocationName(n.allocationId) }) : null;

  MT.actions.viewNote = (id) => {
    const note = MT.db.state().notes.find((n) => n.id === id);
    if (!note) return;
    const m = MT.ui.modal({
      title: note.title,
      body: [
        el('p', { class: 'muted small', text: MT.dates.format(note.date) + ' · ' + note.priority + ' priority' }),
        el('p', { class: 'pre', text: note.content || 'No content.' }),
        el('div', { class: 'badges' }, allocationLink(note), note.tags.map((t) => badge('#' + t))),
        el('p', { class: 'muted small', text: meta(note) })
      ],
      footer: [
        button('Delete', async () => { if (await remove(note)) m.close(); }, 'danger-text'),
        button('Edit', () => { m.close(); MT.forms.note(note); }, 'primary')
      ]
    });
  };

  const view = { q: '', tag: '' };

  MT.pages.notes = {
    title: 'Notes',
    render(root, params) {
      const state = MT.db.state();
      const tags = Array.from(new Set(state.notes.flatMap((n) => n.tags))).sort();
      if (view.tag && !tags.includes(view.tag)) view.tag = '';
      const grid = el('div', { class: 'grid cards' });

      function draw() {
        const q = view.q.toLowerCase();
        const list = state.notes
          .filter((n) => (!view.tag || n.tags.includes(view.tag)) && (!q || (n.title + ' ' + n.content + ' ' + n.tags.join(' ')).toLowerCase().includes(q)))
          .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
        grid.textContent = '';
        if (!list.length) {
          grid.append(card(null, empty(state.notes.length ? 'Nothing matches' : 'No notes yet', state.notes.length ? 'Try another search or tag.' : 'Keep reminders and plans next to your money.')));
          return;
        }
        grid.append(...list.map((n) => el('article', { class: 'card note-card' + (n.pinned ? ' pinned' : '') },
          el('div', { class: 'row-between' },
            el('h2', {}, el('button', { type: 'button', class: 'link', text: n.title, onClick: () => MT.actions.viewNote(n.id) })),
            iconButton('pin', n.pinned ? 'Unpin note' : 'Pin note', () => MT.ui.attempt(() => MT.db.togglePin(n.id)), n.pinned ? 'pressed' : 'ghost')),
          el('p', { class: 'note-content', text: n.content }),
          el('div', { class: 'badges' }, badge(n.priority, TONE[n.priority]), allocationLink(n), n.tags.map((t) => badge('#' + t))),
          el('p', { class: 'muted small', text: MT.dates.format(n.date) }),
          el('p', { class: 'muted small', text: meta(n) }),
          el('div', { class: 'actions' }, button('Edit', () => MT.forms.note(n)), button('Delete', () => remove(n), 'danger-text')))));
      }

      root.append(
        MT.ui.pageHead('Notes', 'Pinned notes stay on top', button('Create note', () => MT.forms.note(), 'primary', 'plus')),
        el('div', { class: 'toolbar' },
          filter('Search', 'search', view.q, (v) => { view.q = v; draw(); }),
          filter('Tag', 'select', view.tag, (v) => { view.tag = v; draw(); }, [['', 'All tags']].concat(tags.map((t) => [t, t])))),
        grid);
      draw();
      if (params.open) {
        history.replaceState(null, '', '#/notes');
        MT.actions.viewNote(params.open);
      }
    }
  };
})(window.MT);
