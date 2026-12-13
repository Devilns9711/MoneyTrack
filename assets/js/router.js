/* router.js — hash routing: #/page?key=value */
(function (MT) {
  'use strict';
  let currentName = '';

  function parse() {
    const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
    const name = MT.pages[path] ? path : 'dashboard';
    return { name, params: Object.fromEntries(new URLSearchParams(query)) };
  }

  /* navigating=true animates and scrolls up; a data refresh keeps your place. */
  function render(navigating) {
    const { name, params } = parse();
    const view = document.getElementById('view');
    const y = window.scrollY;
    currentName = name;
    MT.ui.destroyCharts();
    view.textContent = '';
    view.classList.remove('enter');
    MT.pages[name].render(view, params);
    document.title = MT.pages[name].title + ' · MoneyTrack';
    document.querySelectorAll('[data-route]').forEach((link) => {
      if (link.dataset.route === name) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (navigating) {
      void view.offsetWidth; // restart the animation
      view.classList.add('enter');
      window.scrollTo(0, 0);
    } else window.scrollTo(0, y);
  }

  MT.router = {
    start() {
      window.addEventListener('hashchange', () => { MT.ui.closeAll(); render(true); });
      render(true);
    },
    refresh() { if (currentName) render(false); },
    go(path) {
      const target = '#/' + path;
      if (location.hash === target) render(false);
      else location.hash = target;
    }
  };
})(window.MT);
