/**
 * Rules list (SPEC 5.2): every rule in use with the layer its value comes
 * from, filterable by topic, confidence, fixed, layer, status, "changed from
 * default" and "needs a value". Click a rule to open it.
 */
import type { EffectiveRule } from '../rules/layers.ts';
import { resolveRules } from '../rules/layers.ts';
import type { Rule } from '../rules/schema.ts';
import { CONFIDENCE_VALUES, FIXED_VALUES } from '../rules/schema.ts';
import { describeValue } from '../rules/values.ts';
import { el } from './dom.ts';
import { ruleDetail } from './rule-detail.ts';
import { layerBadge, type Layer } from './badges.ts';
import { builtIn, getRun, NO_FILTERS, state, view, type RuleFilters } from './state.ts';

export function howRead(r: Rule): string {
  const rec = describeValue(r.recommended.parsed);
  const same = String(r.practical.text) === String(r.recommended.text);
  const parts = [same ? rec : `${rec} / ${describeValue(r.practical.parsed)}`];
  if (r.applies.conditions.length) parts.push(`applies when ${r.applies.conditions.map((c) => `${c.subject} ${c.op} ${c.prefix ?? ''}${c.value}${c.suffix ? ` ${c.suffix}` : ''}`).join(', ')}`);
  if (r.tighter === 'larger') parts.push('larger is tighter');
  return parts.join('; ');
}

/** The most specific layer any of the rule's values comes from. */
export function ruleLayer(e: EffectiveRule): Layer {
  const all = [...Object.values(e.origin), ...Object.values(e.paramOrigin)];
  if (all.includes('project')) return 'project';
  if (all.includes('company') || !e.builtIn) return 'company';
  return 'built-in';
}

/** The rules in use, with this project's overrides applied. */
export function effectiveRules() {
  return getRun().run?.rules ?? resolveRules({ builtIn, company: state.company ?? undefined, project: state.project.rules });
}

function matches(e: EffectiveRule, f: RuleFilters): boolean {
  const r = e.rule;
  if (f.topic && r.topic !== f.topic) return false;
  if (f.confidence && r.confidence !== f.confidence) return false;
  if (f.fixed && r.fixed !== f.fixed) return false;
  if (f.status && r.status !== f.status) return false;
  const layer = ruleLayer(e);
  if (f.layer && layer !== f.layer) return false;
  if (f.changed && layer === 'built-in') return false;
  if (f.needsValue && !e.needsValue) return false;
  return true;
}

function filterSelect(label: string, key: keyof RuleFilters, options: [string, string][]): HTMLElement {
  const f = state.rules.filters;
  const sel = el(
    'select',
    {
      'aria-label': label,
      'data-filter': key,
      onchange: (ev: Event) => view((s) => ((s.rules.filters as unknown as Record<string, string>)[key] = (ev.target as HTMLSelectElement).value)),
    },
    el('option', { value: '' }, `${label}: all`),
    ...options.map(([v, l]) => el('option', { value: v }, l)),
  );
  sel.value = String(f[key]);
  return sel;
}

function filterBox(label: string, key: 'changed' | 'needsValue'): HTMLElement {
  return el(
    'label',
    { class: 'check-box' },
    el('input', { type: 'checkbox', checked: state.rules.filters[key], 'data-filter': key, onchange: (ev: Event) => view((s) => (s.rules.filters[key] = (ev.target as HTMLInputElement).checked)) }),
    label,
  );
}

export function rulesPage(): HTMLElement {
  const book = effectiveRules();
  const all = book.rules;
  const f = state.rules.filters;
  const active = all.filter((e) => e.rule.status === 'active').length;
  const needing = all.filter((e) => e.needsValue);
  const changed = all.filter((e) => ruleLayer(e) !== 'built-in').length;
  const card = (n: number | string, l: string, id: string) => el('div', { class: 'card', 'data-testid': id }, el('div', { class: 'n' }, String(n)), el('div', { class: 'l' }, l));
  const cards = el(
    'div',
    { class: 'cards' },
    card(all.length, `rules (${active} active)`, 'rule-count'),
    card(changed, 'changed from the built-in', 'changed-count'),
    card(book.tables.size, 'tables', 'table-count'),
    card(book.combinations.length, 'combination rows', 'combination-count'),
    card(needing.length, `rules that need a value${needing.length ? `: ${needing.map((e) => e.rule.id).join(', ')}` : ''}`, 'needs-value-count'),
  );

  const topics = [...new Set(all.map((e) => e.rule.topic))];
  const search = el('input', { type: 'search', placeholder: 'Filter by ID, topic or wording', 'aria-label': 'Filter rules', value: state.rulesFilter });
  const count = el('span', { class: 'count', 'data-testid': 'rules-shown' });
  const filtersOn = state.rulesFilter || JSON.stringify(f) !== JSON.stringify(NO_FILTERS);
  const toolbar = el(
    'div',
    { class: 'toolbar wrap' },
    search,
    filterSelect('Topic', 'topic', topics.map((t) => [t, t])),
    filterSelect('Confidence', 'confidence', CONFIDENCE_VALUES.map((c) => [c, c])),
    filterSelect('Fixed', 'fixed', FIXED_VALUES.map((x) => [x, x])),
    filterSelect('From', 'layer', [
      ['built-in', 'Built-in'],
      ['company', 'Company'],
      ['project', 'Project override'],
    ]),
    filterSelect('Status', 'status', [
      ['active', 'Active'],
      ['off', 'Off'],
    ]),
    filterBox('Changed from default', 'changed'),
    filterBox('Needs a value', 'needsValue'),
    count,
    filtersOn
      ? el(
          'button',
          {
            onclick: () =>
              view((s) => {
                s.rulesFilter = '';
                s.rules.filters = { ...NO_FILTERS };
              }),
          },
          'Show all',
        )
      : null,
    el(
      'button',
      {
        'data-testid': 'add-rule',
        onclick: () =>
          view((s) => {
            s.rules.form = 'new';
            s.rules.error = null;
          }),
      },
      'Add a rule...',
    ),
  );

  const tbody = el('tbody');
  const cols = ['ID', 'Topic', 'Rule', 'Recommended', 'Practical min', 'Unit', 'Fixed', 'Conf.', 'From', 'How the tool reads it'];
  const table = el('table', { 'data-testid': 'rules-table', class: 'rules' }, el('thead', {}, el('tr', {}, ...cols.map((c) => el('th', {}, c)))), tbody);
  const select = (id: string) =>
    view((s) => {
      s.rules.selected = s.rules.selected === id && !s.rules.form ? null : id;
      s.rules.form = null;
      s.rules.error = null;
    });

  const rows = all.map((e) => {
    const r = e.rule;
    const layer = ruleLayer(e);
    const cls = [e.needsValue ? 'needs-value' : r.fixed === 'Yes' ? 'fixed-yes' : '', r.status === 'off' ? 'off' : '', state.rules.selected === r.id ? 'selected' : ''].filter(Boolean).join(' ');
    const tr = el(
      'tr',
      { class: cls, 'data-rule': r.id, onclick: () => select(r.id) },
      el('td', { class: 'id' }, el('a', { href: '#', onclick: (ev: Event) => ev.preventDefault() }, r.id)),
      el('td', {}, r.topic),
      el('td', {}, r.rule, r.status === 'off' ? el('span', { class: 'tag off' }, 'off') : null),
      el('td', {}, e.needsValue && !String(r.recommended.text) ? el('em', {}, 'needs a value') : String(r.recommended.text)),
      el('td', {}, e.needsValue && !String(r.practical.text) ? el('em', {}, 'needs a value') : String(r.practical.text)),
      el('td', {}, r.unit),
      el('td', {}, r.fixed),
      el('td', {}, r.confidence),
      el('td', {}, layerBadge(layer)),
      el('td', { class: 'read' }, howRead(r)),
    );
    tbody.append(tr);
    return { tr, e, id: r.id.toLowerCase(), text: `${r.id} ${r.topic} ${r.rule} ${r.note} ${r.source}`.toLowerCase() };
  });

  const applyFilter = () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    const exact = rows.some((x) => x.id === q);
    for (const { tr, e, id, text } of rows) {
      const show = (!q || (exact ? id === q : text.includes(q))) && matches(e, f);
      tr.style.display = show ? '' : 'none';
      if (show) shown++;
    }
    count.textContent = `${shown} of ${rows.length} rules shown`;
  };
  search.addEventListener('input', () => {
    state.rulesFilter = search.value;
    applyFilter();
  });
  applyFilter();

  const sel = state.rules.selected ? book.byId.get(state.rules.selected) : undefined;
  const detail = state.rules.form === 'new' ? ruleDetail(null) : sel ? ruleDetail(sel) : null;
  return el(
    'div',
    { class: 'page' },
    cards,
    toolbar,
    el(
      'div',
      { class: `rules-layout ${detail ? 'with-detail' : ''}` },
      el('div', { class: 'table-wrap' }, table),
      detail,
    ),
    el('p', { class: 'help' }, 'Pink rows are Fixed = Yes (no amber band); yellow rows need a value; grey rows are turned off. "From" shows where the value in use comes from: the built-in rulebook, your company rulebook, or an override for this project.'),
  );
}
