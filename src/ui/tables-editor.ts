/**
 * Rulebook tables (SPEC 5.2: "editable the same way"): insulation, pipe data,
 * pipe spacing, duct data, electrical data. Edits go to the company rulebook
 * with a reason; every changed cell is logged.
 */
import { cellFromInput, createCompany, editTable, resetTable } from '../rules/company.ts';
import type { RuleTable, RulebookDoc, TableCell } from '../rules/schema.ts';
import { deepEqual } from '../rules/equal.ts';
import { parseTableCell } from '../rules/values.ts';
import { ruleChip } from './checks.ts';
import { el } from './dom.ts';
import { layerBadge } from './badges.ts';
import { builtIn, changeRules, currentRulebook, state, view } from './state.ts';

function companyWithTable(id: string): RulebookDoc {
  const doc = state.company ?? createCompany(builtIn);
  if (doc.tables.some((t) => t.id === id)) return doc;
  const b = builtIn.tables.find((t) => t.id === id)!;
  return { ...doc, tables: [...doc.tables, structuredClone(b)] };
}

function shown(c: TableCell | undefined): string {
  return c === null || c === undefined ? '' : String(c);
}

function grid(t: RuleTable, onSaved: (rows: TableCell[][], reason: string, err: HTMLElement) => void): HTMLElement {
  const draft: TableCell[][] = structuredClone(t.rows);
  const tbody = el('tbody');
  const err = el('div', { class: 'error', 'data-testid': 'form-error' });
  const changedCount = el('span', { class: 'muted', 'data-testid': 'table-changes' });

  const countChanges = () => {
    let n = 0;
    const rows = Math.max(draft.length, t.rows.length);
    for (let r = 0; r < rows; r++) {
      if (!draft[r] || !t.rows[r]) n++;
      else for (let c = 0; c < t.columns.length; c++) if (shown(draft[r]![c]) !== shown(t.rows[r]![c])) n++;
    }
    changedCount.textContent = n ? `${n} unsaved change${n === 1 ? '' : 's'}` : '';
  };

  const paint = () => {
    tbody.replaceChildren(
      ...draft.map((row, ri) =>
        el(
          'tr',
          {},
          el('td', { class: 'muted' }, String(ri + 1)),
          ...t.columns.map((col, ci) => {
            const i = el('input', { type: 'text', value: shown(row[ci]), 'data-cell': `${ri}:${ci}`, 'aria-label': `Row ${ri + 1}, ${col.label}` });
            const mark = () => {
              const v = i.value.trim() === '' ? null : cellFromInput(i.value);
              draft[ri]![ci] = v;
              i.classList.toggle('changed', shown(v) !== shown(t.rows[ri]?.[ci]));
              i.classList.toggle('invalid', parseTableCell(v, col.type) === null);
              countChanges();
            };
            i.addEventListener('input', mark);
            i.classList.toggle('changed', shown(row[ci]) !== shown(t.rows[ri]?.[ci]));
            return el('td', {}, i);
          }),
          el(
            'td',
            { class: 'actions' },
            el(
              'button',
              {
                class: 'icon',
                title: 'Delete this row',
                'aria-label': `Delete row ${ri + 1}`,
                onclick: () => {
                  draft.splice(ri, 1);
                  paint();
                  countChanges();
                },
              },
              '✕',
            ),
          ),
        ),
      ),
    );
  };
  paint();
  countChanges();

  const reason = el('textarea', { rows: 2, 'data-field': 'reason', placeholder: 'Why? (goes in the change log)' });
  return el(
    'div',
    { class: 'table-editor' },
    el(
      'div',
      { class: 'table-wrap' },
      el(
        'table',
        { class: 'grid cells', 'data-testid': 'table-grid' },
        el('thead', {}, el('tr', {}, el('th', {}, '#'), ...t.columns.map((c) => el('th', { title: `${c.type} column` }, c.label)), el('th', {}, ''))),
        tbody,
      ),
    ),
    el(
      'div',
      { class: 'buttons' },
      el(
        'button',
        {
          'data-testid': 'add-table-row',
          onclick: () => {
            draft.push(t.columns.map(() => null));
            paint();
            countChanges();
          },
        },
        'Add row',
      ),
      changedCount,
    ),
    el('label', { class: 'field' }, el('span', {}, 'Reason (required)'), reason),
    err,
    el(
      'div',
      { class: 'buttons' },
      el('button', { class: 'primary', 'data-testid': 'save-table', onclick: () => onSaved(draft, reason.value, err) }, 'Save to company rulebook'),
      el('button', { onclick: () => view(() => {}) }, 'Discard changes'),
    ),
  );
}

export function tablesPage(): HTMLElement {
  const book = currentRulebook();
  const tables = book.tables;
  const id = state.rules.tableId && tables.some((t) => t.id === state.rules.tableId) ? state.rules.tableId : tables[0]?.id;
  const t = tables.find((x) => x.id === id);
  const sheets = [...new Set(tables.map((x) => x.sheet))];
  const changed = (x: RuleTable) => {
    const b = builtIn.tables.find((y) => y.id === x.id);
    return !b || !deepEqual(b.rows, x.rows);
  };
  const list = el(
    'nav',
    { class: 'table-list', 'data-testid': 'table-list' },
    ...sheets.map((sh) =>
      el(
        'div',
        {},
        el('div', { class: 'sheet' }, sh),
        ...tables
          .filter((x) => x.sheet === sh)
          .map((x) =>
            el(
              'button',
              { class: x.id === id ? 'on' : '', 'data-table': x.id, onclick: () => view((s) => (s.rules.tableId = x.id)) },
              x.title.length > 70 ? `${x.title.slice(0, 68)}...` : x.title,
              changed(x) ? el('span', { class: 'tag' }, 'changed') : null,
            ),
          ),
      ),
    ),
  );
  if (!t) return el('div', { class: 'page' }, el('p', {}, 'No tables in the rulebook.'));
  const users = book.rules.filter((r) => r.tables.includes(t.id)).map((r) => r.id);
  const isChanged = changed(t);
  const save = (rows: TableCell[][], reason: string, err: HTMLElement) => {
    if (!reason.trim()) return (err.textContent = 'Give a reason for the change: it goes in the change log.');
    const res = editTable(companyWithTable(t.id), t.id, rows, reason);
    if (!res.ok) return err.replaceChildren(...res.issues.filter((i) => i.severity === 'error').map((i) => el('div', {}, i.message)));
    if (!res.changed) return (err.textContent = 'Nothing has changed.');
    changeRules(`editing the table "${t.title.slice(0, 60)}"`, (s) => (s.company = res.doc));
  };
  return el(
    'div',
    { class: 'tables-layout' },
    list,
    el(
      'div',
      { class: 'panel', 'data-testid': 'table-panel' },
      el('h2', {}, t.title, ' ', layerBadge(isChanged && state.company ? 'company' : 'built-in')),
      el('p', { class: 'muted' }, `${t.sheet} tab · ${t.rows.length} rows · used by `, ...(users.length ? users.map(ruleChip) : ['no rule'])),
      t.note ? el('p', { class: 'help' }, t.note) : null,
      el('p', { class: 'help' }, `Changes are saved to the company rulebook${state.company ? '' : ' (started from the built-in when you save)'}. Blank cells are allowed; red cells don't match the column type.`),
      isChanged && state.company
        ? el(
            'button',
            {
              'data-testid': 'reset-table',
              onclick: () => {
                const reason = prompt(`Put "${t.title}" back to the built-in values?\n\nReason (for the change log):`, 'Back to the built-in table');
                if (reason === null) return;
                changeRules(`resetting the table "${t.title.slice(0, 60)}"`, (s) => (s.company = resetTable(companyWithTable(t.id), builtIn, t.id, reason || 'Back to the built-in table')));
              },
            },
            'Reset table to built-in...',
          )
        : null,
      grid(t, save),
    ),
  );
}
