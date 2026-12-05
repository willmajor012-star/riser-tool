/**
 * One rule (SPEC 5.1, 5.2): every field with the layer its value comes from,
 * and the actions - edit in the company rulebook, override for this project
 * (reason required), turn off or on, reset to the built-in, delete a rule you
 * added - plus where the rule is used in the open project and its change log.
 */
import { whereUsed } from '../engine/moves.ts';
import { addRule, cellFromInput, createCompany, deleteRule, editRule, nextRuleId, resetRule, type RuleEdit } from '../rules/company.ts';
import { formatParams } from '../rules/excel.ts';
import { createOverride, type EffectiveRule } from '../rules/layers.ts';
import type { Confidence, Fixed, Issue, Rule, RuleEditableField, RuleStatus, RulebookDoc } from '../rules/schema.ts';
import { CONFIDENCE_VALUES, FIXED_VALUES, STATUS_VALUES } from '../rules/schema.ts';
import { validateRulebook } from '../rules/validate.ts';
import { describeValue, makeValue, parseValue } from '../rules/values.ts';
import { el, levelRange } from './dom.ts';
import { layerBadge } from './badges.ts';
import { exportLog } from './rulebook-files.ts';
import { tierChip } from './risers-tab.ts';
import { baseRules, builtIn, changeRules, currentRulebook, getRun, state, view } from './state.ts';

const FIELD_LABEL: Record<RuleEditableField, string> = {
  topic: 'Topic',
  rule: 'Rule',
  recommended: 'Recommended',
  practical: 'Practical min',
  fixed: 'Fixed',
  unit: 'Unit',
  applies: 'Applies when',
  note: 'Basis / what squeezing costs',
  source: 'Source',
  clause: 'Clause',
  confidence: 'Confidence',
  engine: 'Engine use',
  status: 'Status',
  params: 'Parameters',
};

const SHOWN: RuleEditableField[] = ['rule', 'recommended', 'practical', 'fixed', 'unit', 'applies', 'note', 'source', 'clause', 'confidence', 'engine', 'status', 'topic'];

function show(r: Rule, f: RuleEditableField): string {
  if (f === 'recommended' || f === 'practical') return String(r[f].text);
  if (f === 'applies') return r.applies.text;
  if (f === 'params') return formatParams(r.params);
  return String(r[f]);
}

function close(): void {
  view((s) => {
    s.rules.form = null;
    s.rules.error = null;
  });
}

function showErrors(box: HTMLElement, issues: Issue[] | string): void {
  const list = typeof issues === 'string' ? [issues] : issues.filter((i) => i.severity === 'error').map((i) => i.message);
  box.replaceChildren(...list.map((m) => el('div', {}, m)));
}

/** The company rulebook to edit (started from the built-in if there isn't one), holding the rule. */
function companyFor(id: string): RulebookDoc {
  const doc = state.company ?? createCompany(builtIn);
  if (doc.rules.some((r) => r.id === id)) return doc;
  const b = builtIn.rules.find((r) => r.id === id);
  return b ? { ...doc, rules: [...doc.rules, structuredClone(b)] } : doc;
}

function warnText(issues: Issue[]): string | null {
  const w = issues.filter((i) => i.severity === 'warning').map((i) => i.message);
  return w.length ? w.join(' ') : null;
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

function input(field: string, value: string, attrs: Record<string, unknown> = {}): HTMLInputElement {
  return el('input', { type: 'text', value, 'data-field': field, ...attrs });
}

function area(field: string, value: string, rows = 2): HTMLTextAreaElement {
  return el('textarea', { 'data-field': field, rows, value });
}

function choose(field: string, value: string, options: readonly string[]): HTMLSelectElement {
  const s = el('select', { 'data-field': field }, ...options.map((o) => el('option', { value: o }, o)));
  s.value = value;
  return s;
}

function field(label: string, control: HTMLElement, hint?: HTMLElement | string): HTMLElement {
  return el('label', { class: 'field' }, el('span', {}, label), control, hint ?? null);
}

/** A value box with a live "the tool reads this as" line under it. */
function valueBox(name: string, value: string): HTMLElement {
  const i = input(name, value);
  const read = el('small', { class: 'read-as' });
  const upd = () => (read.textContent = `Read as: ${describeValue(parseValue(cellFromInput(i.value)))}`);
  i.addEventListener('input', upd);
  upd();
  return field(name === 'recommended' ? 'Recommended' : 'Practical min', i, read);
}

function val(form: HTMLElement, name: string): string {
  const e = form.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[data-field="${name}"]`);
  return e ? e.value : '';
}

function reasonBox(placeholder = 'Why? (goes in the change log)', value = ''): HTMLElement {
  return field('Reason (required)', el('textarea', { 'data-field': 'reason', rows: 2, placeholder, value }));
}

function formButtons(label: string, onSave: () => void, testId = 'save-rule'): HTMLElement {
  return el('div', { class: 'buttons' }, el('button', { class: 'primary', onclick: onSave, 'data-testid': testId }, label), el('button', { onclick: close }, 'Cancel'));
}

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------

function editForm(id: string): HTMLElement {
  const r = baseRules().byId.get(id)!.rule;
  const err = el('div', { class: 'error', 'data-testid': 'form-error' });
  const form = el('div', { class: 'rule-form', 'data-testid': 'rule-form' });
  const params = r.params.map((p) => field(`${p.key} (${p.unit})`, el('input', { type: 'number', value: p.value, 'data-param': p.key }), p.label));
  const save = () => {
    const reason = val(form, 'reason');
    if (!reason.trim()) return showErrors(err, 'Give a reason for the change: it goes in the change log.');
    const edit: RuleEdit = {
      topic: val(form, 'topic'),
      rule: val(form, 'rule'),
      recommended: cellFromInput(val(form, 'recommended')),
      practical: cellFromInput(val(form, 'practical')),
      fixed: val(form, 'fixed') as Fixed,
      unit: val(form, 'unit'),
      applies: val(form, 'applies'),
      note: val(form, 'note'),
      source: val(form, 'source'),
      clause: val(form, 'clause'),
      confidence: val(form, 'confidence') as Confidence,
      engine: val(form, 'engine'),
      status: val(form, 'status') as RuleStatus,
      params: {},
    };
    for (const p of form.querySelectorAll<HTMLInputElement>('[data-param]')) {
      const n = Number(p.value);
      if (p.value.trim() === '' || Number.isNaN(n)) return showErrors(err, `Parameter ${p.dataset.param} needs a number.`);
      edit.params![p.dataset.param!] = n;
    }
    const res = editRule(companyFor(id), id, edit, reason, { builtIn });
    if (!res.ok) return showErrors(err, res.issues);
    if (!res.changed.length) return showErrors(err, 'Nothing has changed.');
    const warn = warnText(res.issues);
    changeRules(`editing ${id} in the company rulebook`, (s) => {
      s.company = res.doc;
      s.rules.form = null;
      if (warn) s.message = { kind: 'warning', text: `${id} saved, with a warning: ${warn}` };
    });
  };
  form.append(
    el('h3', {}, `Edit ${id} in the company rulebook`),
    el('p', { class: 'help' }, state.company ? 'Applies to every project opened in this browser. For this project only, use an override instead.' : 'Saving starts your company rulebook: a copy of the built-in one, saved in this browser. The built-in rulebook stays as it is.'),
    field('Rule', area('rule', r.rule, 3)),
    el('div', { class: 'grid2' }, valueBox('recommended', String(r.recommended.text)), valueBox('practical', String(r.practical.text))),
    el('div', { class: 'grid2' }, field('Fixed', choose('fixed', r.fixed, FIXED_VALUES)), field('Unit', input('unit', r.unit))),
    field('Applies when', input('applies', r.applies.text)),
    field('Basis / what squeezing costs', area('note', r.note, 3)),
    el('div', { class: 'grid2' }, field('Source', input('source', r.source)), field('Clause', input('clause', r.clause))),
    el('div', { class: 'grid2' }, field('Confidence', choose('confidence', r.confidence, CONFIDENCE_VALUES)), field('Status', choose('status', r.status, STATUS_VALUES))),
    field('Topic', input('topic', r.topic)),
    field('Engine use', area('engine', r.engine, 2)),
    params.length ? el('div', { class: 'grid2' }, ...params) : '',
    reasonBox(),
    err,
    formButtons('Save to company rulebook', save),
  );
  return form;
}

function overrideForm(e: EffectiveRule): HTMLElement {
  const id = e.rule.id;
  const base = baseRules().byId.get(id)!.rule;
  const err = el('div', { class: 'error', 'data-testid': 'form-error' });
  const form = el('div', { class: 'rule-form', 'data-testid': 'override-form' });
  const opts: [string, string][] = [
    ['recommended', `Recommended (now ${base.recommended.text || 'blank'})`],
    ['practical', `Practical min (now ${base.practical.text || 'blank'})`],
    ['status', `Status (now ${base.status})`],
    ...base.params.map((p): [string, string] => [`param:${p.key}`, `${p.key} (now ${p.value} ${p.unit})`]),
  ];
  const which = el('select', { 'data-field': 'which' }, ...opts.map(([v, l]) => el('option', { value: v }, l)));
  const value = input('value', String(base.recommended.text));
  const status = choose('status', base.status === 'active' ? 'off' : 'active', STATUS_VALUES);
  const valueField = field('Value for this project', value);
  const statusField = field('Status for this project', status);
  const sync = () => {
    const w = which.value;
    statusField.style.display = w === 'status' ? '' : 'none';
    valueField.style.display = w === 'status' ? 'none' : '';
    if (w === 'recommended' || w === 'practical') value.value = String(base[w].text);
    else if (w.startsWith('param:')) value.value = String(base.params.find((p) => p.key === w.slice(6))?.value ?? '');
  };
  which.addEventListener('change', sync);
  const save = () => {
    const reason = val(form, 'reason');
    if (!reason.trim()) return showErrors(err, 'Every project override needs a reason.');
    const reference = val(form, 'reference').trim() || undefined;
    const w = which.value;
    try {
      let o;
      if (w === 'status') o = createOverride(baseRules(), { ruleId: id, field: 'status', value: status.value as RuleStatus, reason, reference });
      else if (w.startsWith('param:')) {
        const n = Number(value.value);
        if (value.value.trim() === '' || Number.isNaN(n)) return showErrors(err, 'A parameter needs a number.');
        o = createOverride(baseRules(), { ruleId: id, field: 'param', key: w.slice(6), value: n, reason, reference });
      } else {
        const f = w as 'recommended' | 'practical';
        // Check the rule still makes sense with this value (and any other override on it).
        const tmp = structuredClone(currentRulebook());
        const i = tmp.rules.findIndex((r) => r.id === id);
        tmp.rules[i] = { ...structuredClone(e.rule), [f]: makeValue(cellFromInput(value.value)) };
        const problems = validateRulebook(tmp).filter((x) => x.ruleId === id && x.severity === 'error');
        if (problems.length) return showErrors(err, problems);
        o = createOverride(baseRules(), { ruleId: id, field: f, value: cellFromInput(value.value), reason, reference });
      }
      const same = (x: typeof o) => x.ruleId === o.ruleId && x.field === o.field && (x.field !== 'param' || o.field !== 'param' || x.key === o.key);
      changeRules(`overriding ${id} for this project`, (s) => {
        s.project.rules.overrides = [...s.project.rules.overrides.filter((x) => !same(x)), o];
        s.rules.form = null;
      });
    } catch (ex) {
      showErrors(err, (ex as Error).message);
    }
  };
  form.append(
    el('h3', {}, `Override ${id} for this project only`),
    el('p', { class: 'help' }, 'Saved in the project file with the default it replaces and your reason. The company and built-in rulebooks are not changed.'),
    field('What to override', which),
    valueField,
    statusField,
    field('Reference (optional)', input('reference', '', { placeholder: 'e.g. tested fire-stopping system and report number' })),
    reasonBox('Why does this project depart from the rulebook?'),
    err,
    formButtons('Save override', save, 'save-override'),
  );
  sync();
  return form;
}

function reasonForm(title: string, help: string, defaultReason: string, label: string, act: (reason: string) => void): HTMLElement {
  const err = el('div', { class: 'error', 'data-testid': 'form-error' });
  const form = el('div', { class: 'rule-form', 'data-testid': 'reason-form' });
  const save = () => {
    const reason = val(form, 'reason');
    if (!reason.trim()) return showErrors(err, 'Give a reason: it goes in the change log.');
    try {
      act(reason);
    } catch (ex) {
      showErrors(err, (ex as Error).message);
    }
  };
  form.append(el('h3', {}, title), el('p', { class: 'help' }, help), reasonBox(undefined, defaultReason), err, formButtons(label, save, 'confirm-reason'));
  return form;
}

function newRuleForm(): HTMLElement {
  const book = currentRulebook();
  const near = state.rules.selected ? book.rules.find((r) => r.id === state.rules.selected) : undefined;
  const prefix = near?.id.split('-')[0] ?? 'GEN';
  const err = el('div', { class: 'error', 'data-testid': 'form-error' });
  const form = el('div', { class: 'rule-form', 'data-testid': 'new-rule-form' });
  const topics = el('datalist', { id: 'topics' }, ...[...new Set(book.rules.map((r) => r.topic))].map((t) => el('option', { value: t })));
  const save = () => {
    const reason = val(form, 'reason');
    if (!reason.trim()) return showErrors(err, 'Give a reason for the new rule: it goes in the change log.');
    const draft = {
      id: val(form, 'id'),
      topic: val(form, 'topic'),
      rule: val(form, 'rule'),
      recommended: cellFromInput(val(form, 'recommended')),
      practical: cellFromInput(val(form, 'practical')),
      fixed: val(form, 'fixed') as Fixed,
      unit: val(form, 'unit') || '-',
      applies: val(form, 'applies'),
      note: val(form, 'note'),
      source: val(form, 'source'),
      clause: val(form, 'clause'),
      confidence: val(form, 'confidence') as Confidence,
    };
    if (!draft.topic.trim() || !draft.rule.trim()) return showErrors(err, 'A new rule needs a topic and its wording.');
    const res = addRule(state.company ?? createCompany(builtIn), draft, reason, { builtIn });
    if (!res.ok) return showErrors(err, res.issues);
    const id = draft.id.trim().toUpperCase();
    changeRules(`adding ${id}`, (s) => {
      s.company = res.doc;
      s.rules.form = null;
      s.rules.selected = id;
    });
  };
  form.append(
    el('h3', {}, 'Add a rule to the company rulebook'),
    el('p', { class: 'help' }, 'The engine only checks the rules it was built for, so a new rule is shown for information (in the rulebook and exports) and not checked.'),
    topics,
    el('div', { class: 'grid2' }, field('ID', input('id', nextRuleId(book, prefix))), field('Topic', input('topic', near?.topic ?? '', { list: 'topics' }))),
    field('Rule', area('rule', '', 3)),
    el('div', { class: 'grid2' }, valueBox('recommended', ''), valueBox('practical', '')),
    el('div', { class: 'grid2' }, field('Fixed', choose('fixed', 'No', FIXED_VALUES)), field('Unit', input('unit', 'mm'))),
    field('Applies when', input('applies', '')),
    field('Basis / what squeezing costs', area('note', '', 2)),
    el('div', { class: 'grid2' }, field('Source', input('source', '')), field('Clause', input('clause', ''))),
    field('Confidence', choose('confidence', 'B', CONFIDENCE_VALUES)),
    reasonBox(),
    err,
    formButtons('Add rule', save, 'save-new-rule'),
  );
  return form;
}

// ---------------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------------

function fieldsTable(e: EffectiveRule): HTMLElement {
  const r = e.rule;
  const b = e.builtIn;
  const rows = SHOWN.map((f) => {
    const now = show(r, f);
    const def = b ? show(b, f) : '';
    return el(
      'tr',
      { 'data-field-row': f },
      el('th', {}, FIELD_LABEL[f]),
      el('td', {}, e.needsValue && !now && (f === 'recommended' || f === 'practical') ? el('em', {}, 'needs a value') : now, b && def !== now ? el('div', { class: 'muted' }, `built-in: ${def || '(blank)'}`) : null),
      el('td', {}, layerBadge(e.origin[f])),
    );
  });
  for (const p of r.params) {
    const bp = b?.params.find((x) => x.key === p.key);
    rows.push(
      el(
        'tr',
        { 'data-param-row': p.key },
        el('th', {}, p.key),
        el('td', {}, `${p.value} ${p.unit}`, el('div', { class: 'muted' }, p.label), bp && bp.value !== p.value ? el('div', { class: 'muted' }, `built-in: ${bp.value}`) : null),
        el('td', {}, layerBadge(e.paramOrigin[p.key] ?? 'built-in')),
      ),
    );
  }
  return el('table', { class: 'fields', 'data-testid': 'rule-fields' }, el('tbody', {}, ...rows));
}

function overridesOn(id: string): HTMLElement | null {
  const list = state.project.rules.overrides.filter((o) => o.ruleId === id);
  if (!list.length) return null;
  return el(
    'div',
    { 'data-testid': 'rule-overrides' },
    el('h3', {}, 'Overrides in this project'),
    el(
      'ul',
      { class: 'plain' },
      ...list.map((o) => {
        const what = o.field === 'param' ? o.key : o.field;
        const from = o.field === 'recommended' || o.field === 'practical' ? String(o.defaultValue.text) : String(o.defaultValue);
        const to = o.field === 'recommended' || o.field === 'practical' ? String(o.value.text) : String(o.value);
        return el(
          'li',
          {},
          el('strong', {}, `${what}: ${from} → ${to}`),
          ` (${o.when.slice(0, 10)}) ${o.reason}`,
          o.reference ? el('span', { class: 'muted' }, ` Ref: ${o.reference}`) : null,
          ' ',
          el(
            'button',
            {
              class: 'danger',
              'data-testid': 'remove-override',
              onclick: () => {
                if (!confirm(`Remove the ${id} ${what} override from this project?`)) return;
                changeRules(`removing the ${id} ${what} override`, (s) => (s.project.rules.overrides = s.project.rules.overrides.filter((x) => x !== o)));
              },
            },
            'Remove',
          ),
        );
      }),
    ),
  );
}

function usedIn(e: EffectiveRule): HTMLElement {
  const run = getRun().run;
  const uses = run ? whereUsed(run.risers, e.rule.id) : [];
  const levels = state.project.levels.map((l) => l.id);
  const note = e.rule.status === 'off' ? 'Turned off: not checked.' : e.rule.infoOnly ? 'Information only: shown in the rulebook and reports, not checked by the engine.' : !state.project.risers.length ? 'No risers in the open project yet.' : uses.length ? '' : 'Not used by any check in the open project.';
  return el(
    'div',
    { 'data-testid': 'where-used' },
    el('h3', {}, `Where used in this project${uses.length ? ` (${uses.length})` : ''}`),
    note ? el('p', { class: 'muted' }, note) : null,
    uses.length
      ? el(
          'ul',
          { class: 'plain' },
          ...uses.slice(0, 40).map((u) =>
            el('li', {}, tierChip(u.check.tier), ` ${u.riserId}: ${u.check.title}`, u.check.levels.length && u.check.levels.length < levels.length ? el('span', { class: 'muted' }, ` (${levelRange(u.check.levels, levels)})`) : null),
          ),
          uses.length > 40 ? el('li', {}, `and ${uses.length - 40} more`) : null,
        )
      : null,
  );
}

function ruleLog(id: string): HTMLElement {
  const entries = currentRulebook().changeLog.filter((x) => x.target === id).reverse();
  return el(
    'div',
    { 'data-testid': 'rule-log' },
    el('h3', {}, `Change log (${entries.length})`, entries.length ? el('button', { class: 'small', onclick: () => exportLog(id) }, 'Export') : null),
    entries.length
      ? el('ul', { class: 'plain log' }, ...entries.slice(0, 50).map((x) => el('li', {}, el('span', { class: 'muted' }, `${x.when.slice(0, 10)} `), el('strong', {}, x.field), `: ${x.old || '(blank)'} → ${x.new || '(blank)'}`, el('div', { class: 'muted' }, x.reason))))
      : el('p', { class: 'muted' }, 'No changes recorded.'),
  );
}

export function ruleDetail(e: EffectiveRule | null): HTMLElement {
  if (!e) return el('aside', { class: 'rule-detail panel', 'data-testid': 'rule-detail' }, newRuleForm());
  const r = e.rule;
  const id = r.id;
  const base = baseRules().byId.get(id);
  const companyChanged = !!base && !!e.builtIn && Object.values(base.origin).concat(Object.values(base.paramOrigin)).includes('company');
  const added = !e.builtIn;
  const form = state.rules.form;
  const turnOff = base?.rule.status === 'active';
  const actions = el(
    'div',
    { class: 'buttons wrap' },
    el('button', { class: 'primary', 'data-testid': 'edit-rule', onclick: () => view((s) => (s.rules.form = 'edit')) }, 'Edit...'),
    el('button', { 'data-testid': 'override-rule', onclick: () => view((s) => (s.rules.form = 'override')) }, 'Override for this project...'),
    el('button', { 'data-testid': 'toggle-rule', onclick: () => view((s) => (s.rules.form = 'toggle')) }, turnOff ? 'Turn off...' : 'Turn on...'),
    companyChanged ? el('button', { 'data-testid': 'reset-rule', onclick: () => view((s) => (s.rules.form = 'reset')) }, 'Reset to built-in...') : null,
    added ? el('button', { class: 'danger', 'data-testid': 'delete-rule', onclick: () => view((s) => (s.rules.form = 'delete')) }, 'Delete...') : null,
  );
  let formEl: HTMLElement | null = null;
  if (form === 'edit') formEl = editForm(id);
  else if (form === 'override') formEl = overrideForm(e);
  else if (form === 'toggle')
    formEl = reasonForm(
      `${turnOff ? 'Turn off' : 'Turn on'} ${id} in the company rulebook`,
      turnOff ? 'A rule that is off is kept in the rulebook but not checked. To turn it off for this project only, use an override.' : 'The rule is checked again.',
      '',
      turnOff ? 'Turn off' : 'Turn on',
      (reason) => {
        const res = editRule(companyFor(id), id, { status: turnOff ? 'off' : 'active' }, reason, { builtIn });
        changeRules(`turning ${id} ${turnOff ? 'off' : 'on'}`, (s) => {
          s.company = res.doc;
          s.rules.form = null;
        });
      },
    );
  else if (form === 'reset')
    formEl = reasonForm(`Reset ${id} to the built-in values`, 'Your company changes to this rule are undone (they stay in the change log).', 'Back to the built-in value', 'Reset', (reason) => {
      const doc = resetRule(companyFor(id), builtIn, id, reason);
      changeRules(`resetting ${id} to the built-in value`, (s) => {
        s.company = doc;
        s.rules.form = null;
      });
    });
  else if (form === 'delete')
    formEl = reasonForm(`Delete ${id}`, 'Only rules you added can be deleted. The deletion stays in the change log.', '', 'Delete', (reason) => {
      const doc = deleteRule(companyFor(id), builtIn, id, reason);
      changeRules(`deleting ${id}`, (s) => {
        s.company = doc;
        s.rules.form = null;
        s.rules.selected = null;
      });
    });

  return el(
    'aside',
    { class: 'rule-detail panel', 'data-testid': 'rule-detail' },
    el('button', { class: 'icon close', 'aria-label': 'Close', onclick: () => view((s) => ((s.rules.selected = null), (s.rules.form = null))) }, '✕'),
    el(
      'h2',
      {},
      id,
      ' ',
      r.status === 'off' ? el('span', { class: 'tag off' }, 'off') : null,
      e.needsValue ? el('span', { class: 'tag nv' }, 'needs a value') : null,
      r.fixed === 'Yes' ? el('span', { class: 'tag' }, 'Fixed') : null,
      added ? el('span', { class: 'tag' }, 'added by you') : null,
    ),
    el('p', { class: 'muted' }, `How the tool reads it: ${describeValue(r.recommended.parsed)}${String(r.practical.text) !== String(r.recommended.text) ? ` / ${describeValue(r.practical.parsed)}` : ''}`),
    actions,
    formEl,
    fieldsTable(e),
    overridesOn(id),
    usedIn(e),
    ruleLog(id),
  );
}
