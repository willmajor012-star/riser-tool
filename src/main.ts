/**
 * Phase 0 placeholder page: shows the build version, the design-aid note, and a
 * read-only preview of the built-in rulebook so the migration can be checked.
 * The rules editor itself arrives in Phase 2.
 */
import './ui/styles.css';
import { loadBuiltIn } from './rules/builtin.ts';
import { needsValue } from './rules/validate.ts';
import { describeValue } from './rules/values.ts';
import type { Rule } from './rules/schema.ts';

export const DESIGN_AID_NOTE = "Design aid - verify against current standards and manufacturers' data.";

function displayVersion(v: string): string {
  const [major = '0', minor = '0', patch = '0'] = v.split('.');
  return `v${major}.${minor}${patch !== '0' ? `.${patch}` : ''}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  for (const c of children) e.append(c);
  return e;
}

function howRead(r: Rule): string {
  const rec = describeValue(r.recommended.parsed);
  const same = String(r.practical.text) === String(r.recommended.text);
  const parts = [same ? rec : `${rec} / ${describeValue(r.practical.parsed)}`];
  if (r.applies.conditions.length) parts.push(`applies when ${r.applies.conditions.map((c) => `${c.subject} ${c.op} ${c.prefix ?? ''}${c.value}${c.suffix ? ` ${c.suffix}` : ''}`).join(', ')}`);
  if (r.tighter === 'larger') parts.push('larger is tighter');
  return parts.join('; ');
}

function render(root: HTMLElement): void {
  const book = loadBuiltIn();
  const version = displayVersion(__APP_VERSION__);
  document.title = `Riser tool ${version}`;

  const header = el('header', {}, el('h1', {}, 'Riser tool'), el('span', { class: 'version', 'data-testid': 'version' }, version), el('span', { class: 'phase' }, 'Phase 0 - set-up build (rulebook only, no riser checks yet)'));
  const note = el('p', { class: 'disclaimer', 'data-testid': 'design-aid' }, DESIGN_AID_NOTE);

  const active = book.rules.filter((r) => r.status === 'active').length;
  const needing = book.rules.filter(needsValue).length;
  const withParams = book.rules.filter((r) => r.params.length).length;
  const card = (n: number | string, l: string, id: string) => el('div', { class: 'card', 'data-testid': id }, el('div', { class: 'n' }, String(n)), el('div', { class: 'l' }, l));
  const cards = el(
    'div',
    { class: 'cards' },
    card(book.rules.length, `rules (${active} active)`, 'rule-count'),
    card(book.tables.length, 'tables', 'table-count'),
    card(book.combinations.length, 'combination rows', 'combination-count'),
    card(withParams, 'rules with parameters from their wording', 'param-count'),
    card(needing, 'rules that need a value', 'needs-value-count'),
  );

  const filter = el('input', { type: 'search', placeholder: 'Filter by ID, topic or wording', 'aria-label': 'Filter rules' });
  const count = el('span', { class: 'count' });
  const tbody = el('tbody');
  const cols = ['ID', 'Topic', 'Rule', 'Recommended', 'Practical min', 'Unit', 'Fixed', 'Conf.', 'How the tool reads it', 'Parameters'];
  const table = el('table', { 'data-testid': 'rules-table' }, el('thead', {}, el('tr', {}, ...cols.map((c) => el('th', {}, c)))), tbody);

  const rows = book.rules.map((r) => {
    const params = el('td', {}, ...r.params.map((p) => el('span', { class: 'tag', title: p.label }, `${p.key} = ${p.value}${p.unit && p.unit !== '-' ? ` ${p.unit}` : ''}`)));
    const tr = el(
      'tr',
      { class: r.fixed === 'Yes' ? 'fixed-yes' : '' },
      el('td', { class: 'id' }, r.id),
      el('td', {}, r.topic),
      el('td', {}, r.rule),
      el('td', {}, String(r.recommended.text)),
      el('td', {}, String(r.practical.text)),
      el('td', {}, r.unit),
      el('td', {}, r.fixed),
      el('td', {}, r.confidence),
      el('td', { class: 'read' }, howRead(r)),
      params,
    );
    tbody.append(tr);
    return { tr, text: `${r.id} ${r.topic} ${r.rule} ${r.note}`.toLowerCase() };
  });

  const applyFilter = () => {
    const q = filter.value.trim().toLowerCase();
    let shown = 0;
    for (const { tr, text } of rows) {
      const show = !q || text.includes(q);
      tr.style.display = show ? '' : 'none';
      if (show) shown++;
    }
    count.textContent = `${shown} of ${rows.length} rules shown`;
  };
  filter.addEventListener('input', applyFilter);
  applyFilter();

  const main = el(
    'main',
    {},
    el('p', { class: 'help' }, `Built-in rulebook: ${book.meta.name}, version ${book.meta.version}. Read-only preview so you can check how each value was read. Pink rows are Fixed = Yes. The rules editor, company rulebook and project overrides come in Phase 2.`),
    cards,
    el('h2', {}, 'Rules'),
    el('div', { class: 'toolbar' }, filter, count),
    el('div', { class: 'table-wrap' }, table),
  );
  const footer = el('footer', {}, `${DESIGN_AID_NOTE} Riser tool ${version}, rulebook ${book.meta.version}.`);
  root.replaceChildren(header, note, main, footer);
}

const root = document.getElementById('app');
if (root) {
  try {
    render(root);
  } catch (e) {
    root.textContent = `The tool could not start: ${(e as Error).message}`;
  }
}
