/**
 * Rulebook screen (SPEC 5): which rulebook is in use, export and import, what
 * moved after a change, and the sections - rules, tables, combinations,
 * project overrides and the change log.
 */
import { createCompany, isOutOfDate, rebaseCompany, resetAll, setIdentity } from '../rules/company.ts';
import { layerBadge } from './badges.ts';
import { el } from './dom.ts';
import { exportExcel, exportJson, fail, startImport } from './rulebook-files.ts';
import { changeLogPage, combinationsPage, overridesPage } from './rule-pages.ts';
import { rulesPage } from './rules-list.ts';
import { tierChip } from './risers-tab.ts';
import { builtIn, changeRules, currentRulebook, state, view, type RulesSection } from './state.ts';
import { tablesPage } from './tables-editor.ts';

function identityForm(): HTMLElement {
  const c = state.company;
  const name = el('input', { type: 'text', value: c?.meta.name ?? 'Company rulebook', 'data-field': 'rulebook-name', 'aria-label': 'Rulebook name' });
  const version = el('input', { type: 'text', value: c?.meta.version ?? '1', 'data-field': 'rulebook-version', 'aria-label': 'Rulebook version' });
  const err = el('div', { class: 'error' });
  const save = () => {
    try {
      if (!c) {
        const doc = setIdentity(createCompany(builtIn, name.value.trim() || 'Company rulebook'), name.value, version.value);
        changeRules('starting a company rulebook', (s) => {
          s.company = doc;
          s.rules.identity = false;
        });
      } else {
        const doc = setIdentity(c, name.value, version.value);
        changeRules('renaming the company rulebook', (s) => {
          s.company = doc;
          s.rules.identity = false;
        });
      }
    } catch (e) {
      err.textContent = (e as Error).message;
    }
  };
  return el(
    'div',
    { class: 'identity-form' },
    el('label', { class: 'field' }, el('span', {}, 'Name'), name),
    el('label', { class: 'field' }, el('span', {}, 'Version'), version),
    el('div', { class: 'buttons' }, el('button', { class: 'primary', onclick: save, 'data-testid': 'save-identity' }, c ? 'Save' : 'Start company rulebook'), el('button', { onclick: () => view((s) => (s.rules.identity = false)) }, 'Cancel')),
    err,
  );
}

function rulebookBar(): HTMLElement {
  const c = state.company;
  const meta = currentRulebook().meta;
  const overrides = state.project.rules.overrides.length;
  const lines: (HTMLElement | string)[] = [
    el('div', { class: 'in-use', 'data-testid': 'rulebook-in-use' }, el('strong', {}, `${meta.name} ${meta.version}`), ' ', layerBadge(c ? 'company' : 'built-in'), overrides ? el('span', { class: 'muted' }, ` + ${overrides} project override${overrides === 1 ? '' : 's'}`) : null),
    el(
      'p',
      { class: 'help' },
      c
        ? `Your company rulebook, saved in this browser and used for every project opened here. Based on built-in ${c.meta.basedOn?.version ?? '?'}. Project overrides (this project only) are saved in the project file.`
        : `The built-in rulebook (read-only). Edit a rule and the tool starts your company rulebook: your own copy, saved in this browser, which you can export, share and import. Project overrides apply to this project only and are saved in the project file.`,
    ),
  ];
  if (c && isOutOfDate(c, builtIn)) {
    lines.push(
      el(
        'div',
        { class: 'notice', 'data-testid': 'out-of-date' },
        `This tool has a newer built-in rulebook (${builtIn.meta.version}) than the one your company rulebook was made from (${c.meta.basedOn?.version ?? '?'}). New rules are already used. `,
        el(
          'button',
          {
            onclick: () => {
              const r = rebaseCompany(c, builtIn);
              changeRules(`updating to built-in ${builtIn.meta.version}`, (s) => {
                s.company = r.doc;
                s.message = { kind: 'info', text: `Updated ${r.updated.length} rule(s) and table(s) you hadn't changed; kept your own changes to ${r.kept.length ? r.kept.join(', ') : 'none'}.` };
              });
            },
          },
          'Update the rules you have not changed',
        ),
      ),
    );
  }
  const actions = el(
    'div',
    { class: 'buttons wrap' },
    el('button', { onclick: exportExcel, 'data-testid': 'export-excel' }, 'Export Excel'),
    el('button', { onclick: exportJson, 'data-testid': 'export-json' }, 'Export JSON'),
    el('button', { onclick: startImport, 'data-testid': 'import-rulebook' }, 'Import JSON or Excel...'),
    el('button', { onclick: () => view((s) => (s.rules.identity = !s.rules.identity)), 'data-testid': 'identity' }, c ? 'Name and version...' : 'Start a company rulebook...'),
    c
      ? el(
          'button',
          {
            class: 'danger',
            'data-testid': 'reset-all',
            onclick: () => {
              const reason = prompt('Put every rule and table back to the built-in values? Rules you added are removed; the change log is kept.\n\nReason (for the change log):', 'Back to the built-in rulebook');
              if (reason === null) return;
              try {
                const doc = resetAll(c, builtIn, reason);
                changeRules('resetting everything to the built-in values', (s) => (s.company = doc));
              } catch (e) {
                fail('Not reset.', e);
              }
            },
          },
          'Reset all to built-in...',
        )
      : null,
    c
      ? el(
          'button',
          {
            class: 'danger',
            'data-testid': 'stop-company',
            onclick: () => {
              if (!confirm(`Delete "${c.meta.name}" from this browser and go back to the built-in rulebook? Export it first if you want to keep it.`)) return;
              changeRules('going back to the built-in rulebook', (s) => (s.company = null));
            },
          },
          'Stop using company rulebook...',
        )
      : null,
  );
  return el('div', { class: 'panel rulebook-bar' }, ...lines, actions, state.rules.identity ? identityForm() : null);
}

function movesPanel(): HTMLElement | null {
  const m = state.rules.moves;
  if (!m) return null;
  const openRiser = (id: string) =>
    view((s) => {
      s.tab = 'riser';
      s.riserId = id;
      s.configIndex = 0;
      s.selected = null;
    });
  return el(
    'div',
    { class: 'panel moves', 'data-testid': 'moves' },
    el('button', { class: 'icon close', 'aria-label': 'Dismiss', onclick: () => view((s) => (s.rules.moves = null)) }, '✕'),
    el('strong', {}, `Project re-checked after ${m.label}: `),
    m.moves.length ? `${m.moves.length} check${m.moves.length === 1 ? '' : 's'} changed.` : 'no check changed colour.',
    m.moves.length
      ? el(
          'ul',
          {},
          ...m.moves.slice(0, 40).map((x) =>
            el(
              'li',
              {},
              el('a', { href: '#', onclick: (e: Event) => (e.preventDefault(), openRiser(x.riserId)) }, x.riserId),
              ` ${x.title}: `,
              x.from ? tierChip(x.from) : el('em', {}, 'new'),
              ' → ',
              x.to ? tierChip(x.to) : el('em', {}, 'no longer applies'),
            ),
          ),
          m.moves.length > 40 ? el('li', {}, `and ${m.moves.length - 40} more`) : null,
        )
      : null,
  );
}

function importPanel(): HTMLElement | null {
  const p = state.rules.importPreview;
  if (!p) return null;
  const errors = p.issues.filter((i) => i.severity === 'error');
  const warnings = p.issues.filter((i) => i.severity === 'warning');
  const changes = p.changes;
  const accept = () => {
    if (!p.doc || p.blocked) return;
    const doc = p.doc;
    changeRules(`importing ${p.fileName}`, (s) => {
      s.company = doc;
      s.rules.importPreview = null;
      s.message = { kind: 'info', text: `Imported ${p.fileName}: "${doc.meta.name}" ${doc.meta.version} is now your company rulebook (${changes.length} change${changes.length === 1 ? '' : 's'}).` };
    });
  };
  const list = (items: typeof errors, id: string) => el('ul', { 'data-testid': id }, ...items.slice(0, 200).map((i) => el('li', {}, el('strong', {}, `${i.where}: `), i.message)), items.length > 200 ? el('li', {}, `and ${items.length - 200} more`) : null);
  return el(
    'div',
    { class: `panel import-preview ${p.blocked ? 'blocked' : ''}`, 'data-testid': 'import-preview' },
    el('h2', {}, `Import ${p.fileName}`),
    p.blocked
      ? el('p', { class: 'error' }, `Nothing has been imported: the file has ${errors.length} error${errors.length === 1 ? '' : 's'}. Correct them in the file and import it again.`)
      : el('p', {}, `This file would become your company rulebook${p.doc ? ` ("${p.doc.meta.name}" ${p.doc.meta.version})` : ''}, with ${changes.length} change${changes.length === 1 ? '' : 's'} from the rulebook in use. Nothing changes until you import it.`),
    errors.length ? el('div', {}, el('h3', {}, `Errors (${errors.length})`), list(errors, 'import-errors')) : null,
    warnings.length ? el('div', {}, el('h3', {}, `Warnings (${warnings.length}) - check these before importing`), list(warnings, 'import-warnings')) : null,
    changes.length
      ? el(
          'details',
          { open: changes.length <= 30 },
          el('summary', {}, `What changes (${changes.length})`),
          el(
            'div',
            { class: 'table-wrap short' },
            el(
              'table',
              { 'data-testid': 'import-changes' },
              el('thead', {}, el('tr', {}, ...['What', 'Field', 'Now', 'After import'].map((h) => el('th', {}, h)))),
              el('tbody', {}, ...changes.slice(0, 500).map((c) => el('tr', {}, el('td', { class: 'id' }, c.target), el('td', {}, c.field), el('td', {}, c.old), el('td', {}, c.new)))),
            ),
          ),
        )
      : null,
    el(
      'div',
      { class: 'buttons' },
      el('button', { class: 'primary', disabled: p.blocked || !p.doc, onclick: accept, 'data-testid': 'import-accept' }, warnings.length ? 'Accept the warnings and import' : 'Import'),
      el('button', { onclick: () => view((s) => (s.rules.importPreview = null)), 'data-testid': 'import-cancel' }, 'Cancel'),
    ),
  );
}

const SECTIONS: [RulesSection, string][] = [
  ['rules', 'Rules'],
  ['tables', 'Tables'],
  ['combinations', 'Combinations'],
  ['overrides', 'Project overrides'],
  ['log', 'Change log'],
];

export function rulebookTab(): HTMLElement {
  const n = state.project.rules.overrides.length;
  const nav = el(
    'nav',
    { class: 'subtabs', 'data-testid': 'rule-sections' },
    ...SECTIONS.map(([id, label]) =>
      el(
        'button',
        {
          class: state.rules.section === id ? 'on' : '',
          'aria-pressed': String(state.rules.section === id),
          onclick: () =>
            view((s) => {
              s.rules.section = id;
              s.rules.error = null;
            }),
        },
        id === 'overrides' && n ? `${label} (${n})` : label,
      ),
    ),
  );
  const s = state.rules.section;
  const content = s === 'rules' ? rulesPage() : s === 'tables' ? tablesPage() : s === 'combinations' ? combinationsPage() : s === 'overrides' ? overridesPage() : changeLogPage();
  return el('div', { class: 'page rulebook' }, rulebookBar(), importPanel() ?? '', movesPanel() ?? '', nav, content);
}
