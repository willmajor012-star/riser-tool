/** Rulebook sections: combinations, this project's overrides, and the change log. */
import type { CombinationKind } from '../rules/schema.ts';
import { el } from './dom.ts';
import { exportLog } from './rulebook-files.ts';
import { effectiveRules } from './rules-list.ts';
import { changeRules, currentRulebook, getRun, state, view } from './state.ts';

const KIND: Record<CombinationKind, string> = {
  'not-adjacent': 'Not next to each other',
  'min-separation': 'Minimum separation',
  'needs-justification': 'Needs justification (amber)',
  prohibited: 'Prohibited (red)',
  permitted: 'Permitted',
  advisory: 'Advice only',
};

function openRule(id: string): void {
  view((s) => {
    s.rules.section = 'rules';
    s.rules.selected = id;
    s.rules.form = null;
    s.rulesFilter = '';
  });
}

export function combinationsPage(): HTMLElement {
  const list = effectiveRules().combinations;
  return el(
    'div',
    { class: 'page' },
    el('p', { class: 'help' }, 'Which services may sit next to each other. The tool reads each row as shown in "How the tool treats it". These rows are edited in the Excel rulebook (Combinations tab) and imported.'),
    el(
      'div',
      { class: 'table-wrap' },
      el(
        'table',
        { 'data-testid': 'combinations-table' },
        el('thead', {}, el('tr', {}, ...['ID', 'Service A', 'Service B', 'Rule', 'Min separation (mm)', 'How the tool treats it', 'Note', 'Source'].map((h) => el('th', {}, h)))),
        el(
          'tbody',
          {},
          ...list.map((c) =>
            el('tr', {}, el('td', { class: 'id' }, c.id), el('td', {}, c.serviceA), el('td', {}, c.serviceB), el('td', {}, c.rule), el('td', {}, String(c.minSeparation.text)), el('td', {}, KIND[c.kind]), el('td', { class: 'read' }, c.note), el('td', { class: 'read' }, [c.source, c.clause].filter(Boolean).join(', '))),
          ),
        ),
      ),
    ),
  );
}

export function overridesPage(): HTMLElement {
  const list = state.project.rules.overrides;
  const issues = getRun().run?.rules.issues ?? [];
  const show = (v: unknown) => (v && typeof v === 'object' && 'text' in v ? String((v as { text: unknown }).text) : String(v));
  return el(
    'div',
    { class: 'page' },
    el('p', { class: 'help' }, `Overrides apply to this project only ("${state.project.details.name}") and are saved in its project file, each with the default it replaced and the reason. To add one, open a rule and choose "Override for this project".`),
    issues.length ? el('div', { class: 'notice', 'data-testid': 'override-issues' }, el('strong', {}, 'Check these overrides:'), el('ul', {}, ...issues.map((i) => el('li', {}, `${i.where}: ${i.message}`)))) : null,
    list.length
      ? el(
          'div',
          { class: 'table-wrap' },
          el(
            'table',
            { 'data-testid': 'overrides-table' },
            el('thead', {}, el('tr', {}, ...['Rule', 'What', 'Default', 'Override', 'Reason', 'Reference', 'When', ''].map((h) => el('th', {}, h)))),
            el(
              'tbody',
              {},
              ...list.map((o) =>
                el(
                  'tr',
                  {},
                  el('td', { class: 'id' }, el('a', { href: '#', onclick: (e: Event) => (e.preventDefault(), openRule(o.ruleId)) }, o.ruleId)),
                  el('td', {}, o.field === 'param' ? o.key : o.field),
                  el('td', {}, show(o.defaultValue)),
                  el('td', {}, el('strong', {}, show(o.value))),
                  el('td', {}, o.reason),
                  el('td', {}, o.reference ?? ''),
                  el('td', {}, o.when.slice(0, 10)),
                  el(
                    'td',
                    { class: 'actions' },
                    el(
                      'button',
                      {
                        class: 'danger',
                        onclick: () => {
                          if (!confirm(`Remove the ${o.ruleId} override from this project?`)) return;
                          changeRules(`removing the ${o.ruleId} override`, (s) => (s.project.rules.overrides = s.project.rules.overrides.filter((x) => x !== o)));
                        },
                      },
                      'Remove',
                    ),
                  ),
                ),
              ),
            ),
          ),
        )
      : el('p', { class: 'muted', 'data-testid': 'no-overrides' }, 'No overrides in this project.'),
  );
}

const LOG_LIMIT = 300;

export function changeLogPage(): HTMLElement {
  const doc = currentRulebook();
  const q = state.rules.logFilter.trim().toLowerCase();
  const all = [...doc.changeLog].reverse();
  const hits = q ? all.filter((e) => `${e.target} ${e.field} ${e.old} ${e.new} ${e.reason}`.toLowerCase().includes(q)) : all;
  const search = el('input', { type: 'search', 'aria-label': 'Filter the change log', placeholder: 'Filter by rule, field or reason', value: state.rules.logFilter });
  search.addEventListener('change', () => view((s) => (s.rules.logFilter = search.value)));
  return el(
    'div',
    { class: 'page' },
    el('p', { class: 'help' }, `Every change to ${doc.meta.name} ${doc.meta.version}: when, old to new, and why, newest first. Project overrides are listed under Project overrides.`),
    el('div', { class: 'toolbar' }, search, el('span', { class: 'count' }, `${hits.length} of ${all.length} entries`), el('button', { 'data-testid': 'export-log', onclick: () => exportLog() }, 'Export change log (Excel)')),
    el(
      'div',
      { class: 'table-wrap' },
      el(
        'table',
        { 'data-testid': 'log-table' },
        el('thead', {}, el('tr', {}, ...['When', 'What', 'Field', 'Old', 'New', 'Reason'].map((h) => el('th', {}, h)))),
        el(
          'tbody',
          {},
          ...hits.slice(0, LOG_LIMIT).map((e) =>
            el('tr', {}, el('td', {}, e.when.slice(0, 16).replace('T', ' ')), el('td', { class: 'id' }, /^[A-Z]{2,4}-\d/.test(e.target) ? el('a', { href: '#', onclick: (ev: Event) => (ev.preventDefault(), openRule(e.target)) }, e.target) : e.target), el('td', {}, e.field), el('td', { class: 'read' }, e.old), el('td', {}, e.new), el('td', { class: 'read' }, e.reason)),
          ),
        ),
      ),
    ),
    hits.length > LOG_LIMIT ? el('p', { class: 'muted' }, `Showing the newest ${LOG_LIMIT}; export for the full log.`) : null,
  );
}
