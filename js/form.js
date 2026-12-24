// The fields that describe one piece. Used when reviewing a scan and when editing an item; it edits `data` in place.
import { h, chips, field } from './ui.js';
import { CATEGORIES, CAT, COLORS, FABRICS, PATTERNS, SEASONS, OCCASIONS, FORMALITY, WARMTH } from './taxonomy.js';

const select = (options, value, onchange) => h('select', { class: 'input', value, onchange: (e) => onchange(e.target.value) },
  options.map((o) => (typeof o === 'string' ? h('option', { value: o }, o) : h('option', { value: o.id }, o.label))));
const group = (label, control) => h('div', { class: 'field', role: 'group', 'aria-label': label }, h('span', { class: 'label' }, label), control);

export function itemForm(data, { compact = false } = {}) {
  const types = h('datalist', { id: `types-${Math.random().toString(36).slice(2, 7)}` });
  const fillTypes = () => types.replaceChildren(...(CAT[data.category]?.types || []).map((t) => h('option', { value: t })));
  fillTypes();
  const text = (key, attrs = {}) => h('input', { class: 'input', value: data[key] ?? '', oninput: (e) => { data[key] = attrs.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value; }, ...attrs });
  return h('div', { class: 'form' },
    !compact && field('Name', text('name', { placeholder: 'Navy wool blazer' })),
    !compact && field('Category', select(CATEGORIES, data.category, (v) => { data.category = v; fillTypes(); })),
    field('Type', h('span', null, text('type', { list: types.id, placeholder: 'Blazer' }), types)),
    group('Colours', chips(COLORS, data.colors, (v) => { data.colors = v; }, { swatches: true })),
    h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '12px', flexWrap: 'nowrap' } },
      h('div', { class: 'grow' }, field('Fabric', select(FABRICS, data.fabric || 'Other', (v) => { data.fabric = v; }))),
      h('div', { class: 'grow' }, field('Pattern', select(PATTERNS, data.pattern || 'Solid', (v) => { data.pattern = v; })))),
    group('Seasons', chips(SEASONS, data.seasons, (v) => { data.seasons = v; })),
    group('Occasions', chips(OCCASIONS, data.occasions, (v) => { data.occasions = v; })),
    h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '12px', flexWrap: 'nowrap' } },
      h('div', { class: 'grow' }, field('Formality', select(FORMALITY.map((l, i) => ({ id: String(i + 1), label: l })), String(data.formality || 3), (v) => { data.formality = Number(v); }))),
      h('div', { class: 'grow' }, field('Warmth', select(WARMTH.map((l, i) => ({ id: String(i + 1), label: l })), String(data.warmth || 3), (v) => { data.warmth = Number(v); })))),
    h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '12px', flexWrap: 'nowrap' } },
      h('div', { class: 'grow' }, field('Brand', text('brand'))),
      h('div', { class: 'grow' }, field('Size', text('size')))),
    field('Price paid', text('price', { type: 'number', min: '0', step: '0.01', inputmode: 'decimal', placeholder: '0.00' }), 'Used to work out the cost per wear.'),
    !compact && field('Notes', h('textarea', { class: 'input', value: data.notes ?? '', oninput: (e) => { data.notes = e.target.value; }, placeholder: 'Care, fit, where it came from' })),
  );
}
export const blankItem = () => ({ name: '', category: 'tops', type: '', colors: [], hex: null, pattern: 'Solid', fabric: 'Other', seasons: [], occasions: [], formality: 2, warmth: 3, brand: '', size: '', price: null, notes: '' });
