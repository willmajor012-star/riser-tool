/**
 * "Clearances in this riser" (D95): the rules that set the gaps on this plan,
 * with their recommended and practical values, each changeable for this
 * project in place (a project override, with a reason, saved in the project
 * file). For when site practice on a job is tighter than the rulebook.
 */
import type { CheckResult } from '../engine/types.ts';
import type { Riser } from '../project/schema.ts';
import { cellFromInput } from '../rules/company.ts';
import { createOverride, type EffectiveRule } from '../rules/layers.ts';
import { validateRulebook } from '../rules/validate.ts';
import { makeValue } from '../rules/values.ts';
import { ruleChip } from './checks.ts';
import { el, fold } from './dom.ts';
import { baseRules, changeRules, currentRulebook, getRun, view } from './state.ts';

/** The reason typed once for this panel's changes (screen state only). */
let reason = '';

const GAP_CHECKS = new Set(['service gap', 'wall gap', 'access to each service']);

/** A plain number of mm, or null when the value is a table, a formula or words. */
function plainNumber(text: unknown): number | null {
  if (typeof text === 'number') return text;
  if (typeof text === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(text)) return Number(text);
  return null;
}

function setValue(e: EffectiveRule, field: 'recommended' | 'practical', raw: string, input: HTMLInputElement): void {
  const id = e.rule.id;
  const fail = (text: string) => {
    input.value = String(e.rule[field].text);
    view((s) => (s.message = { kind: 'error', text }));
  };
  if (!reason.trim()) return fail(`${id}: type a reason first (in the box above the list), e.g. "site practice on this job". It is saved in the project file with the value it replaces.`);
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(n) || n < 0) return fail(`${id}: ${field} needs a number of mm, 0 or more.`);
  const tmp = structuredClone(currentRulebook());
  const i = tmp.rules.findIndex((r) => r.id === id);
  if (i >= 0) {
    tmp.rules[i] = { ...structuredClone(e.rule), [field]: makeValue(cellFromInput(raw)) };
    const problems = validateRulebook(tmp).filter((x) => x.ruleId === id && x.severity === 'error');
    if (problems.length) return fail(`${id}: ${problems.map((p) => p.message).join(' ')}`);
  }
  try {
    const o = createOverride(baseRules(), { ruleId: id, field, value: n, reason: reason.trim() });
    changeRules(`${id} ${field} ${n} for this project`, (s) => {
      s.project.rules.overrides = [...s.project.rules.overrides.filter((x) => !(x.ruleId === id && x.field === field)), o];
    });
  } catch (ex) {
    fail((ex as Error).message);
  }
}

function resetValue(id: string, field: 'recommended' | 'practical'): void {
  changeRules(`${id} ${field} back to the rulebook`, (s) => {
    s.project.rules.overrides = s.project.rules.overrides.filter((x) => !(x.ruleId === id && x.field === field));
  });
}

export function clearancesPanel(r: Riser, results: CheckResult[]): HTMLElement | null {
  const run = getRun().run;
  if (!run) return null;
  const count = new Map<string, number>();
  for (const x of results) if (GAP_CHECKS.has(x.check)) for (const id of x.ruleIds) count.set(id, (count.get(id) ?? 0) + 1);
  const rules = [...count.keys()].map((id) => run.rules.byId.get(id)).filter((e): e is EffectiveRule => !!e);
  if (!rules.length) return null;
  rules.sort((a, b) => (count.get(b.rule.id) ?? 0) - (count.get(a.rule.id) ?? 0));

  const cell = (e: EffectiveRule, field: 'recommended' | 'practical') => {
    const v = e.rule[field];
    const n = plainNumber(v.text);
    const over = e.overrides.find((o) => o.field === field);
    const box =
      n === null
        ? el('span', { class: 'muted', title: 'A table or formula: change it in the Rulebook tab' }, String(v.text || '-'))
        : el('input', {
            type: 'number',
            min: 0,
            step: 'any',
            value: n,
            class: over ? 'overridden' : '',
            'aria-label': `${e.rule.id} ${field}`,
            'data-testid': `clear-${e.rule.id}-${field}`,
            onchange: (ev: Event) => setValue(e, field, (ev.target as HTMLInputElement).value, ev.target as HTMLInputElement),
          });
    return el(
      'td',
      {},
      box,
      over
        ? el('button', { class: 'icon', title: `Project value (${over.reason}). Click to go back to the rulebook value ${String(over.defaultValue && typeof over.defaultValue === 'object' && 'text' in over.defaultValue ? over.defaultValue.text : '')}.`, 'aria-label': `Reset ${e.rule.id} ${field}`, 'data-testid': `clear-reset-${e.rule.id}-${field}`, onclick: () => resetValue(e.rule.id, field) }, '↺')
        : null,
    );
  };

  const rows = rules.map((e) =>
    el(
      'tr',
      { 'data-rule': e.rule.id },
      el('td', {}, ruleChip(e.rule.id)),
      el('td', { class: 'rule-text' }, e.rule.rule.length > 110 ? `${e.rule.rule.slice(0, 107)}...` : e.rule.rule, el('div', { class: 'muted sub' }, `${count.get(e.rule.id)} gap${count.get(e.rule.id) === 1 ? '' : 's'} here`)),
      cell(e, 'recommended'),
      cell(e, 'practical'),
    ),
  );
  const overrides = rules.reduce((n, e) => n + e.overrides.filter((o) => o.field === 'recommended' || o.field === 'practical').length, 0);
  return fold(
    `clearances-${r.id}`,
    [el('strong', {}, 'Clearances in this riser'), el('span', { class: 'muted' }, ` - the rules that set these gaps${overrides ? `; ${overrides} changed for this project` : ''}. Tighter on site? Change them here.`)],
    el(
      'div',
      { class: 'clearances' },
      el('p', { class: 'help' }, `Values in mm. "Squeezed" lays the riser out at the practical values. A value changed here applies to this project only and is saved in the project file with your reason and the value it replaces (↺ puts it back). To change it for every project, use the Rulebook tab.`),
      el(
        'label',
        { class: 'field' },
        el('span', {}, 'Reason for changes here'),
        el('input', { type: 'text', value: reason, placeholder: 'e.g. site practice on this job, agreed with the contractor', 'data-testid': 'clear-reason', oninput: (ev: Event) => (reason = (ev.target as HTMLInputElement).value) }),
      ),
      el('table', { class: 'grid clearances-table', 'data-testid': 'clearances' }, el('thead', {}, el('tr', {}, el('th', {}, 'Rule'), el('th', {}, 'What it sets'), el('th', {}, 'Recommended'), el('th', {}, 'Practical'))), el('tbody', {}, ...rows)),
    ),
    { 'data-testid': 'clearances-panel' },
  );
}

