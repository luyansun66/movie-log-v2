import { navIcon } from './dom.js?v=20261226-118';
import { createLiquidGlassLens } from './liquid-glass-lens.js?v=20261226-118';

export const NAV_ITEMS = [
  { route: 'home', label: '片库', icon: 'library' },
  { route: 'add', label: '添加', icon: 'add' },
  { route: 'history', label: '观影', icon: 'viewings' }
];

export function createNavigationState(initial = 'home') {
  let active = initial;
  let requestId = 0;
  return {
    begin(route) {
      active = route;
      requestId += 1;
      return requestId;
    },
    isCurrent(id) {
      return id === requestId;
    },
    get active() {
      return active;
    }
  };
}

export function navigationMarkup() {
  return NAV_ITEMS.map(item =>
      '<button class="tab-action" type="button" data-route="' + item.route + '" data-tab-option aria-label="' + item.label + '">' +
        navIcon(item.icon) +
        '<span class="tab-label">' + item.label + '</span>' +
      '</button>'
    ).join('');
}

export function createNavigation({ root, onNavigate }) {
  root.innerHTML = navigationMarkup();
  let lens = null;
  let activeRoute = null;
  root.addEventListener('click', event => {
    const route = event.target.closest('[data-route]')?.dataset.route;
    if (route) onNavigate(route);
  });
  return {
    setActive(route) {
      const next = NAV_ITEMS.some(item => item.route === route) ? route : 'home';
      if (next !== activeRoute) {
        activeRoute = next;
        root.dataset.active = next;
        root.querySelectorAll('[data-tab-option]').forEach(button => {
          const selected = button.dataset.route === next;
          if (selected) {
            if (!button.querySelector('[data-glass-highlight]')) {
              button.insertAdjacentHTML('afterbegin', '<span class="tab-highlight" data-glass-highlight aria-hidden="true"></span>');
            }
            button.setAttribute('aria-current', 'page');
          } else {
            button.querySelector('[data-glass-highlight]')?.remove();
            button.removeAttribute('aria-current');
          }
        });
      }
      if (!lens) lens = createLiquidGlassLens(root, next);
      else lens.setValue(next);
    }
  };
}
