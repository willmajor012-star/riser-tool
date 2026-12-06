/**
 * Riser tool - app shell: header, file menu, tabs and the design-aid note.
 * Project and levels, risers (with the Excel schedule), riser editor (plan,
 * section and checks) for ductwork, pipework, refrigerant and electrical, and
 * the rulebook (editor, company rulebook, project overrides,
 * import and export).
 */
import './ui/styles.css';
import { projectFromJson, projectToJson } from './project/io.ts';
import { DESIGN_AID_NOTE } from './ui/constants.ts';
import { download, el } from './ui/dom.ts';
import { EXAMPLES } from './ui/examples.ts';
import { projectTab } from './ui/project-tab.ts';
import { riserTab } from './ui/riser-tab.ts';
import { risersTab } from './ui/risers-tab.ts';
import { rulebookTab } from './ui/rulebook-tab.ts';
import { APP_VERSION } from './ui/version.ts';
import { blankProject, currentRulebook, getRun, library, openProject, projectIssues, setRenderer, state, view, type Tab } from './ui/state.ts';

export { DESIGN_AID_NOTE };

const version = APP_VERSION;

function fileName(): string {
  const d = state.project.details;
  const base = [d.number, d.name].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'riser-project';
  return `${base}.riser.json`;
}

function openFile(): void {
  const input = el('input', { type: 'file', accept: '.json,application/json', 'data-testid': 'open-input' });
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    input.remove();
    if (!f) return;
    const { project, issues } = projectFromJson(await f.text(), library);
    if (!project) view((s) => (s.message = { kind: 'error', text: `Couldn't open ${f.name}.`, issues }));
    else openProject(project, issues.length ? { kind: 'warning', text: `Opened ${f.name}, with warnings.`, issues } : { kind: 'info', text: `Opened ${f.name}.` });
  });
  input.style.display = 'none';
  document.body.append(input);
  input.click();
}

function header(): HTMLElement {
  const examples = el(
    'select',
    {
      'aria-label': 'Open an example',
      'data-testid': 'examples',
      onchange: (e: Event) => {
        const sel = e.target as HTMLSelectElement;
        const ex = EXAMPLES.find((x) => x.id === sel.value);
        sel.value = '';
        if (!ex) return;
        if (!confirm(`Open the example "${ex.label}"? It replaces the project on screen (save it first if you need it).`)) return;
        const { project, issues } = projectFromJson(JSON.stringify(ex.data), library);
        if (project) {
          const c = currentRulebook().meta;
          project.rules.rulebook = { name: c.name, version: c.version, layer: c.layer }; // examples are checked against whatever is in use
          openProject(project, { kind: 'info', text: `Opened example: ${ex.label}.` });
        }
        else view((s) => (s.message = { kind: 'error', text: 'The example could not be opened.', issues }));
      },
    },
    el('option', { value: '' }, 'Examples...'),
    ...EXAMPLES.map((x) => el('option', { value: x.id }, x.label)),
  );
  return el(
    'header',
    {},
    el('h1', {}, 'Riser tool'),
    el('span', { class: 'version', 'data-testid': 'version' }, version),
    el('span', { class: 'project-name', 'data-testid': 'project-name' }, state.project.details.name),
    el(
      'div',
      { class: 'file-menu' },
      el('button', { onclick: () => confirm('Start a new, empty project? Save the current one first if you need it.') && openProject(blankProject(), { kind: 'info', text: 'New project started.' }) }, 'New'),
      el('button', { onclick: openFile, 'data-testid': 'open' }, 'Open...'),
      el('button', { class: 'primary', onclick: () => download(fileName(), projectToJson(state.project)), 'data-testid': 'save' }, 'Save'),
      examples,
    ),
  );
}

function messageBar(): HTMLElement | null {
  const m = state.message;
  const warnings = [...projectIssues(), ...(getRun().run?.rules.issues ?? [])];
  if (!m && !warnings.length) return null;
  const list = [...(m?.issues ?? []), ...(m?.issues ? [] : warnings)];
  return el(
    'div',
    { class: `message m-${m?.kind ?? 'warning'}`, 'data-testid': 'message' },
    el('span', {}, m?.text ?? 'Check these project inputs:'),
    list.length ? el('ul', {}, ...list.map((i) => el('li', {}, `${i.where}: ${i.message}`))) : null,
    m ? el('button', { class: 'icon', 'aria-label': 'Dismiss', onclick: () => view((s) => (s.message = null)) }, '✕') : null,
  );
}

/** Everyday screens first; the rulebook sits at the far end as an advanced screen (D80). */
const TABS: [Tab, string][] = [
  ['project', 'Project'],
  ['risers', 'Risers'],
  ['riser', 'Riser editor'],
  ['rules', 'Rulebook (advanced)'],
];

function render(root: HTMLElement): void {
  document.title = `Riser tool ${version} - ${state.project.details.name}`;
  const tabs = el('nav', { class: 'tabs', role: 'tablist' }, ...TABS.map(([id, label]) => el('button', { role: 'tab', 'aria-selected': String(state.tab === id), class: `${state.tab === id ? 'on' : ''}${id === 'rules' ? ' advanced' : ''}`, onclick: () => view((s) => (s.tab = id)) }, label)));
  const content = state.tab === 'project' ? projectTab() : state.tab === 'risers' ? risersTab() : state.tab === 'riser' ? riserTab() : rulebookTab();
  const book = currentRulebook().meta;
  const footer = el('footer', {}, `${DESIGN_AID_NOTE} Riser tool ${version}, rulebook: ${book.name} ${book.version}${book.layer === 'company' ? ' (company)' : ''}. Ductwork, pipework, refrigerant, electrical, fire, slab openings and access checks, sizing from airflow and flow, outline check, drag-and-lock layout, spare capacity, and Excel, Bluebeam PDF and DXF exports.`);
  const scroll = { x: window.scrollX, y: window.scrollY };
  root.replaceChildren(header(), el('p', { class: 'disclaimer', 'data-testid': 'design-aid' }, DESIGN_AID_NOTE), tabs, messageBar() ?? '', el('main', { class: `tab-${state.tab}` }, content), footer);
  window.scrollTo(scroll.x, scroll.y);
}

const root = document.getElementById('app');
if (root) {
  setRenderer(() => {
    try {
      render(root);
    } catch (e) {
      root.textContent = `The tool hit a problem: ${(e as Error).message}`;
      console.error(e);
    }
  });
  try {
    render(root);
  } catch (e) {
    root.textContent = `The tool could not start: ${(e as Error).message}`;
  }
}
