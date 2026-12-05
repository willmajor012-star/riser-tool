/**
 * Rulebook screen: read-only preview of the rules in use, showing how each
 * value was read. The rules editor, company rulebook and overrides editor
 * arrive in Phase 2.
 */
import { needsValue } from '../rules/validate.ts';
import { describeValue } from '../rules/values.ts';
import type { Rule } from '../rules/schema.ts';
import { el } from './dom.ts';
import { builtIn, state, view } from './state.ts';

function howRead(r: Rule): string {
  const rec = describeValue(r.recommended.parsed);
  const same = String(r.practical.text) === String(r.recommended.text);
  const parts = [same ? rec : `${rec} / ${describeValue(r.practical.parsed)}`];
  if (r.applies.conditions.length) parts.push(`applies when ${r.applies.conditions.map((c) => `${c.subject} ${c.op} ${c.prefix ?? ''}${c.value}${c.suffix ? ` ${c.suffix}` : ''}`).join(', ')}`);
  if (r.tighter === 'larger') parts.push('larger is tighter');
  return parts.join('; ');
}

export function rulebookTab(): HTMLElement {
  const book = builtIn;
  const active = book.rules.filter((r) => r.status === 'active').length;
  const needing = book.rules.filter(needsValue);
  const withParams = book.rules.filter((r) => r.params.length).length;
  const card = (n: number | string, l: string, id: string) => el('div', { class: 'card', 'data-testid': id }, el('div', { class: 'n' }, String(n)), el('div', { class: 'l' }, l));
  const cards = el(
    'div',
    { class: 'cards' },
    card(book.rules.length, `rules (${active} active)`, 'rule-count'),
    card(book.tables.length, 'tables', 'table-count'),
    card(book.combinations.length, 'combination rows', 'combination-count'),
    card(withParams, 'rules with parameters from their wording', 'param-count'),
    card(needing.length, `rules that need a value${needing.length ? `: ${needing.map((r) => r.id).join(', ')}` : ''}`, 'needs-value-count'),
  );

  const filter = el('input', { type: 'search', placeholder: 'Filter by ID, topic or wording', 'aria-label': 'Filter rules', value: state.rulesFilter });
  const count = el('span', { class: 'count' });
  const tbody = el('tbody');
  const cols = ['ID', 'Topic', 'Rule', 'Recommended', 'Practical min', 'Unit', 'Fixed', 'Conf.', 'How the tool reads it', 'Parameters', 'Note'];
  const table = el('table', { 'data-testid': 'rules-table' }, el('thead', {}, el('tr', {}, ...cols.map((c) => el('th', {}, c)))), tbody);

  const rows = book.rules.map((r) => {
    const nv = needsValue(r);
    const params = el('td', {}, ...r.params.map((p) => el('span', { class: 'tag', title: p.label }, `${p.key} = ${p.value}${p.unit && p.unit !== '-' ? ` ${p.unit}` : ''}`)));
    const tr = el(
      'tr',
      { class: nv ? 'needs-value' : r.fixed === 'Yes' ? 'fixed-yes' : '' },
      el('td', { class: 'id' }, r.id),
      el('td', {}, r.topic),
      el('td', {}, r.rule),
      el('td', {}, nv && !String(r.recommended.text) ? el('em', {}, 'needs a value') : String(r.recommended.text)),
      el('td', {}, String(r.practical.text)),
      el('td', {}, r.unit),
      el('td', {}, r.fixed),
      el('td', {}, r.confidence),
      el('td', { class: 'read' }, howRead(r)),
      params,
      el('td', { class: 'read' }, r.note),
    );
    tbody.append(tr);
    return { tr, id: r.id.toLowerCase(), text: `${r.id} ${r.topic} ${r.rule} ${r.note}`.toLowerCase() };
  });

  const applyFilter = () => {
    const q = filter.value.trim().toLowerCase();
    let shown = 0;
    const exact = rows.some((x) => x.id === q);
    for (const { tr, id, text } of rows) {
      const show = !q || (exact ? id === q : text.includes(q));
      tr.style.display = show ? '' : 'none';
      if (show) shown++;
    }
    count.textContent = `${shown} of ${rows.length} rules shown`;
  };
  filter.addEventListener('input', () => {
    state.rulesFilter = filter.value;
    applyFilter();
  });
  applyFilter();

  return el(
    'div',
    { class: 'page' },
    el('p', { class: 'help' }, `Built-in rulebook: ${book.meta.name}, version ${book.meta.version}. Read-only here: the rules editor, company rulebook and project overrides come in Phase 2. Pink rows are Fixed = Yes; yellow rows need a value from you.`),
    cards,
    el('div', { class: 'toolbar' }, filter, count, state.rulesFilter ? el('button', { onclick: () => view((s) => (s.rulesFilter = '')) }, 'Show all') : null),
    el('div', { class: 'table-wrap' }, table),
  );
}
