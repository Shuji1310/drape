// Boot, navigation and the hash router.
import { load, onChange, state } from './db.js';
import { h, icon, fill } from './ui.js';
import { setRefresh } from './app.js';
import { inApp } from './native.js';

const ROUTES = [
  [/^\/today$/, () => import('./screens/today.js')],
  [/^\/closet$/, () => import('./screens/closet.js')],
  [/^\/item\/([\w-]+)(\/edit)?$/, () => import('./screens/item.js')],
  [/^\/scan$/, () => import('./screens/scan.js')],
  [/^\/outfits$/, () => import('./screens/outfits.js')],
  [/^\/outfit\/([\w-]+)$/, () => import('./screens/outfits.js')],
  [/^\/build(?:\/([\w-]+))?$/, () => import('./screens/builder.js')],
  [/^\/plan$/, () => import('./screens/plan.js')],
  [/^\/stats$/, () => import('./screens/stats.js')],
  [/^\/settings$/, () => import('./screens/settings.js')],
];
const NAV = [
  { href: '#/today', label: 'Today', icon: 'sun' },
  { href: '#/closet', label: 'Closet', icon: 'hanger', also: /^#\/item/ },
  { href: '#/scan', label: 'Scan', icon: 'camera', cls: 'scan' },
  { href: '#/outfits', label: 'Outfits', icon: 'layers', also: /^#\/(outfit|build)/ },
  { href: '#/plan', label: 'Plan', icon: 'calendar' },
  { href: '#/stats', label: 'Stats', icon: 'chart', cls: 'nav-extra push' },
  { href: '#/settings', label: 'Settings', icon: 'sliders', cls: 'nav-extra' },
];

const screen = document.getElementById('screen'), nav = document.getElementById('nav');
let current = null, token = 0;

function drawNav() {
  const here = location.hash || '#/today';
  fill(nav,
    h('a', { class: 'brand', href: '#/today', 'aria-label': 'Drape' }, icon('hanger', 26)),
    NAV.map((n) => h('a', { href: n.href, class: n.cls || null, 'aria-current': here.startsWith(n.href) || n.also?.test(here) ? 'page' : null }, icon(n.icon, n.cls === 'scan' ? 20 : 22), h('span', null, n.label))),
  );
}

// screens ask for a redraw through app.js (after a filter change, a save, a new photo)
setRefresh(() => route(true));

async function route(keepScroll = false) {
  const hash = location.hash.slice(1) || '/today', [path, query = ''] = hash.split('?');
  const my = ++token, y = window.scrollY;
  for (const [re, loader] of ROUTES) {
    const m = path.match(re); if (!m) continue;
    const mod = await loader(); if (my !== token) return;
    if (!keepScroll || current?.mod !== mod) current?.mod.leave?.();
    document.body.classList.toggle('immersive', Boolean(mod.immersive));
    const el = await mod.render({ params: m.slice(1), query: new URLSearchParams(query), path });
    if (my !== token) return;
    screen.replaceChildren(el);
    current = { mod, path };
    drawNav();
    if (keepScroll) window.scrollTo(0, y); else { window.scrollTo(0, 0); }
    return;
  }
  location.replace('#/today');
}

window.addEventListener('hashchange', () => route(false));
onChange(() => { if (state.ready && current && !current.mod.manual) route(true); });

// photos shared into the Android app from another app: straight to the scan screen
if (inApp) {
  const shared = () => { if (window.DrapeAndroid.hasShared()) location.hash = `#/scan?shared=${Date.now()}`; };
  window.addEventListener('drape-android', (e) => { if (e.detail.type === 'shared') shared(); });
  shared();
}

load().then(async () => {
  // ?sample opens the app with the sample closet already in it (for trying it out and for automated checks)
  if (!location.hash) history.replaceState(null, '', '#/today');
  await route();
  if (location.search === '?sample' && !state.items.length) (await import('./sample.js')).loadSample().catch(() => {}); // the screen redraws when it lands
});

// Offline shell: only off localhost, so a stale cache never hides a change while developing.
if ('serviceWorker' in navigator && !inApp && !['localhost', '127.0.0.1'].includes(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
