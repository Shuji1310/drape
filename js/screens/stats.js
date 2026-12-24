// Stats answers: am I wearing what I own?
import { h, titleRow, backLink, fmt, photo, empty, icon } from '../ui.js';
import { state, wornOf, daysBetween, today } from '../db.js';
import { CATEGORIES, COLORS } from '../taxonomy.js';

export function render() {
  const items = state.items, n = items.length;
  if (!n) return h('div', null, backLink('#/today', 'Today'), titleRow('Stats', 'Nothing to count yet'), empty('Stats appear once your closet has pieces in it.', h('a', { class: 'btn primary', href: '#/scan' }, icon('camera'), 'Scan a piece')));

  const WINDOW = 90; // one fact, used by the headline figure, its caption and the idle list
  const worn = items.map((i) => ({ i, ...wornOf(i.id) }));
  const active = worn.filter((w) => w.last && daysBetween(w.last) <= WINDOW).length;
  const priced = items.filter((i) => i.price > 0), value = priced.reduce((s, i) => s + i.price, 0);
  const pricedWears = priced.reduce((s, i) => s + wornOf(i.id).count, 0);
  const idle = worn.filter((w) => !w.last || daysBetween(w.last) > WINDOW).sort((a, b) => (a.last || '').localeCompare(b.last || ''));
  const top = worn.filter((w) => w.count).sort((a, b) => b.count - a.count).slice(0, 5);

  // wears per week, the last 12 weeks, Monday to Sunday; the current week carries the one hue
  const monday = new Date(); monday.setHours(12, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const weeks = Array.from({ length: 12 }, (_, k) => { const d = new Date(monday); d.setDate(d.getDate() - (11 - k) * 7); return d; });
  const perWeek = weeks.map((start) => { const a = today(start), e = new Date(start); e.setDate(e.getDate() + 6); const b = today(e); return state.wears.filter((w) => w.date >= a && w.date <= b).length; });
  const byColor = COLORS.map((c) => ({ c, n: items.filter((i) => i.colors?.[0] === c.id).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const byCat = CATEGORIES.map((c) => ({ c, n: items.filter((i) => i.category === c.id).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const chart = h('div');
  requestAnimationFrame(() => { if (chart.isConnected && window.Charts) window.Charts.bars(chart, { colour: '#1d5fbf', mutedColour: '#2b2b2b', labels: weeks.map((d) => fmt.day(today(d))), values: perWeek, highlight: 11, height: innerWidth >= 900 ? Math.max(180, Math.min(320, byCat.length * 35)) : 180, minTop: 4, format: (v) => `${v} outfit${v === 1 ? '' : 's'}`, tickFormat: (v) => String(v) }); });

  const row = (w, right) => h('a', { class: 'list-row', href: `#/item/${w.i.id}` }, h('span', { class: 'thumb' }, photo(w.i)), h('span', { class: 'clip', style: { fontWeight: 500 } }, w.i.name), h('span', { class: 'v muted' }, right));

  return h('div', null, backLink('#/today', 'Today'),
    titleRow('Stats', `${active} of ${fmt.plural(n, 'piece')} worn in the last ${WINDOW} days.${idle.length ? ` ${idle.length} ${idle.length === 1 ? 'is' : 'are'} waiting.` : ''}`),
    h('div', { class: 'kpis' },
      h('div', null, h('div', { class: 'l' }, `Worn in ${WINDOW} days`), h('div', { class: 'v lead' }, `${Math.round((active / n) * 100)}%`), h('div', { class: 's' }, `${active} of ${n}`)),
      h('div', null, h('div', { class: 'l' }, 'Pieces'), h('div', { class: 'v' }, fmt.int(n)), h('div', { class: 's' }, fmt.plural(state.outfits.length, 'outfit'))),
      h('div', null, h('div', { class: 'l' }, 'Closet value'), h('div', { class: 'v' }, priced.length ? fmt.money(value) : h('span', { class: 'muted' }, '–')), h('div', { class: 's' }, priced.length === n ? 'every piece priced' : `${priced.length} of ${n} priced`)),
      h('div', null, h('div', { class: 'l' }, 'Cost per wear'), h('div', { class: 'v' }, pricedWears ? fmt.money(value / pricedWears) : h('span', { class: 'muted' }, '–')), h('div', { class: 's' }, pricedWears ? `over ${fmt.plural(pricedWears, 'wear')}` : 'log wears to see it'))),
    h('div', { class: 'stats-grid' },
      h('div', { class: 'card', style: { gridColumn: '1 / -1' } }, h('div', { class: 'spread', style: { marginBottom: '12px' } }, h('h2', null, 'Your closet by colour'), h('span', { class: 'muted small' }, 'Each piece by its main colour')),
        h('div', { class: 'spectrum', role: 'img', 'aria-label': byColor.map((x) => `${x.c.label} ${x.n}`).join(', ') }, byColor.map((x) => h('span', { style: { flex: x.n, background: x.c.hex || '#9a9a9a' }, title: `${x.c.label}: ${x.n}` }))),
        h('div', { class: 'legend' }, byColor.slice(0, 10).map((x) => h('span', null, h('span', { class: `swatch${x.c.hex ? '' : ' multi'}`, style: x.c.hex ? { background: x.c.hex } : null }), `${x.c.label} ${x.n}`)))),
      h('div', { class: 'card' }, h('div', { class: 'spread', style: { marginBottom: '8px' } }, h('h2', null, 'Outfits logged per week'), h('span', { class: 'muted small' }, 'Last 12 weeks')), chart),
      h('div', { class: 'card' }, h('h2', { style: { marginBottom: '12px' } }, 'By category'),
        h('div', { class: 'rank' }, byCat.map((x) => h('a', { class: 'rank-row', href: '#/closet' }, h('span', null, x.c.label), h('span', { class: 'num' }, x.n), h('span', { class: 't' }, h('span', { style: { width: `${(x.n / byCat[0].n) * 100}%` } })))))),
      h('div', { class: 'card' }, h('h2', { style: { marginBottom: '4px' } }, 'Most worn'),
        top.length ? top.map((w) => row(w, `${w.count}×`)) : h('p', { class: 'muted' }, 'Nothing logged yet. Tap “Wear this today” on an outfit to start counting.')),
      idle.length ? h('div', { class: 'card' }, h('div', { class: 'spread', style: { marginBottom: '4px' } }, h('h2', null, 'Waiting to be worn'), h('span', { class: 'muted small' }, `Over ${WINDOW} days`)),
        idle.slice(0, 5).map((w) => row(w, w.last ? fmt.day(w.last) : 'Never')), idle.length > 5 ? h('p', { class: 'muted small', style: { marginTop: '8px' } }, `And ${idle.length - 5} more.`) : null) : null));
}
