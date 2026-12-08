/** Checks panel (SPEC 8.3): every result, worst first, with its rules and "why". */
import type { CheckResult, Tier } from '../engine/types.ts';
import { el, levelRange, mm } from './dom.ts';
import { TIER_LABEL, tierChip } from './risers-tab.ts';
import { view } from './state.ts';

const GROUPS: Tier[] = ['red', 'needs-value', 'amber', 'green', 'info'];

export function ruleChip(id: string): HTMLElement {
  return el(
    'button',
    {
      class: 'rule-chip',
      title: `Show ${id} in the rulebook`,
      onclick: () =>
        view((s) => {
          s.tab = 'rules';
          s.rulesFilter = id;
          s.rules.section = 'rules';
          s.rules.selected = id;
          s.rules.form = null;
          s.rules.error = null;
        }),
    },
    id,
  );
}

function values(r: CheckResult): string {
  const u = r.unit === '%' ? '%' : r.unit === 'mm' ? ' mm' : r.unit === '-' ? '' : ` ${r.unit}`;
  // Millimetres and percentages to the whole number; m/s, Pa/m and m2 as worked out (to 2 places).
  const n = (x: number) => (r.unit === 'mm' || r.unit === '%' ? mm(x) : Number(x.toFixed(2)));
  const parts: string[] = [];
  if (r.achieved !== undefined) parts.push(`actual ${n(r.achieved)}${u}`);
  if (r.recommended !== undefined) parts.push(`recommended ${n(r.recommended)}`);
  if (r.practical !== undefined && r.practical !== r.recommended) parts.push(`practical ${n(r.practical)}`);
  return parts.join(' · ');
}

export interface ChecksOptions {
  /** The check picked to show on the plan (its key). */
  focus?: string | null;
  /** Clicking a check (D88): show its services and floors on the plan. */
  onPick?: (r: CheckResult) => void;
  /** Only the checks about this service (the one selected on the plan). */
  only?: string | null;
  onShowAll?: () => void;
}

export function checksPanel(all: CheckResult[], allLevels: string[], highlight: (ids: string[]) => void, opts: ChecksOptions = {}): HTMLElement {
  const results = opts.only ? all.filter((r) => r.services.includes(opts.only!)) : all;
  const focused = all.find((r) => r.key === opts.focus);
  const rest = () => highlight(focused?.services ?? []);
  const groups = GROUPS.map((t) => {
    const items = results.filter((r) => r.tier === t);
    if (!items.length) return null;
    const list = items.map((r) =>
      el(
        'div',
        {
          class: `check t-${t}${r.key === opts.focus ? ' focus' : ''}${opts.onPick && r.services.length ? ' pickable' : ''}`,
          'data-key': r.key,
          title: opts.onPick && r.services.length ? (r.key === opts.focus ? 'Click again to stop showing it' : 'Click to show it on the plan') : undefined,
          onmouseenter: () => highlight(r.services),
          onmouseleave: rest,
          tabindex: opts.onPick && r.services.length ? 0 : undefined,
          onclick: (e: Event) => {
            if (!opts.onPick || !r.services.length || (e.target as Element).closest('button, summary, a, details.why')) return;
            opts.onPick(r);
          },
          onkeydown: (e: KeyboardEvent) => {
            if (e.key !== 'Enter' || e.target !== e.currentTarget || !opts.onPick || !r.services.length) return;
            e.preventDefault();
            opts.onPick(r);
          },
        },
        el('div', { class: 'check-title' }, r.title),
        values(r) ? el('div', { class: 'check-values' }, values(r)) : null,
        el(
          'div',
          { class: 'check-meta' },
          ...r.ruleIds.map(ruleChip),
          r.levels.length && r.levels.length < allLevels.length ? el('span', { class: 'levels' }, levelRange(r.levels, allLevels)) : null,
        ),
        r.note && (t === 'amber' || t === 'red') ? el('div', { class: 'check-note' }, el('strong', {}, 'What squeezing costs: '), r.note) : null,
        r.why.length ? el('details', { class: 'why' }, el('summary', {}, 'Why'), el('ul', {}, ...r.why.map((w) => el('li', {}, w)))) : null,
      ),
    );
    return el('details', { class: `group g-${t}`, open: (t !== 'green' && t !== 'info') || (!!opts.only && items.length <= 12) || items.some((r) => r.key === opts.focus), 'data-testid': `group-${t}` }, el('summary', {}, tierChip(t), ` ${items.length} ${items.length === 1 ? 'item' : 'items'}`), ...list);
  });
  const counts = GROUPS.filter((t) => t !== 'info').map((t) => tierChip(t, `${results.filter((r) => r.tier === t).length} ${TIER_LABEL[t].toLowerCase()}`));
  // One plain line first: is there anything to deal with? (D80)
  const todo = results.filter((r) => r.tier === 'red' || r.tier === 'amber' || r.tier === 'needs-value').length;
  const checked = results.filter((r) => r.tier !== 'info').length;
  const headline = todo
    ? el('p', { class: 'checks-headline todo', 'data-testid': 'checks-headline' }, `${todo} ${todo === 1 ? 'item' : 'items'} to look at`, el('span', { class: 'muted' }, ' - listed first; green checks and notes are folded below.'))
    : el('p', { class: 'checks-headline ok', 'data-testid': 'checks-headline' }, `Nothing to fix: all ${checked} checks meet the recommended values.`, el('span', { class: 'muted' }, ' Open the groups below for each check and why.'));
  const filter = opts.only
    ? el('p', { class: 'checks-filter', 'data-testid': 'checks-filter' }, `Showing the ${results.length} checks for ${opts.only}. `, el('button', { class: 'link', onclick: () => opts.onShowAll?.(), 'data-testid': 'checks-show-all' }, 'Show all checks'))
    : null;
  return el('div', { class: 'checks', 'data-testid': 'checks' }, filter, headline, el('div', { class: 'check-counts' }, ...counts), ...groups);
}
