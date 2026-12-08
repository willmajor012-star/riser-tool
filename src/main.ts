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
import { helpPanel } from './ui/help.ts';
import { projectTab } from './ui/project-tab.ts';
import { riserTab } from './ui/riser-tab.ts';
import { risersTab } from './ui/risers-tab.ts';
import { rulebookTab } from './ui/rulebook-tab.ts';
import { APP_VERSION } from './ui/version.ts';
import { blankProject, canRedo, canUndo, currentRulebook, getRun, isDirty, library, markSaved, openProject, projectIssues, redo, redoLabel, setRenderer, state, undo, undoLabel, view, type Tab } from './ui/state.ts';

export { DESIGN_AID_NOTE };

const version = APP_VERSION;

function fileName(): string {
  const d = state.project.details;
  const base = [d.number, d.name].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'riser-project';
  return `${base}.riser.json`;
}

function save(): void {
  // A value still being typed (Ctrl+S straight after typing) goes in first: leaving the box commits it.
  const typingIn = document.activeElement as HTMLElement | null;
  if (typingIn && ['INPUT', 'TEXTAREA'].includes(typingIn.tagName)) typingIn.blur();
  download(fileName(), projectToJson(state.project));
  markSaved();
}

/** Ask before replacing a project that has changes not saved to a file (D83). */
function okToReplace(action: string): boolean {
  if (!isDirty()) return true;
  return confirm(`"${state.project.details.name}" has changes you haven't saved to a file. ${action} anyway? (Cancel, then Save, to keep them.)`);
}

function openFile(): void {
  if (!okToReplace('Open another project')) return;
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
      title: 'Open an example project',
      'data-testid': 'examples',
      onchange: (e: Event) => {
        const sel = e.target as HTMLSelectElement;
        const ex = EXAMPLES.find((x) => x.id === sel.value);
        sel.value = '';
        if (!ex || !okToReplace(`Open the example "${ex.label}"`)) return;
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
  const u = undoLabel();
  const r = redoLabel();
  const dirty = isDirty();
  return el(
    'header',
    {},
    el('h1', {}, 'Riser tool'),
    el('span', { class: 'version', 'data-testid': 'version' }, version),
    el('span', { class: 'project-name', 'data-testid': 'project-name' }, state.project.details.name),
    dirty ? el('span', { class: 'unsaved', 'data-testid': 'unsaved', title: 'This browser keeps your latest work, but it is not in a project file yet. Save to keep a copy.' }, 'Unsaved changes') : null,
    el(
      'div',
      { class: 'file-menu' },
      el('button', { class: 'icon-text', disabled: !canUndo(), title: u ? `Undo: ${u} (Ctrl+Z)` : 'Nothing to undo', 'aria-label': 'Undo', onclick: undo, 'data-testid': 'undo' }, '↶ Undo'),
      el('button', { class: 'icon-text', disabled: !canRedo(), title: r ? `Redo: ${r} (Ctrl+Y)` : 'Nothing to redo', 'aria-label': 'Redo', onclick: redo, 'data-testid': 'redo' }, '↷ Redo'),
      el('span', { class: 'sep' }),
      el('button', { onclick: () => okToReplace('Start a new project') && openProject(blankProject(), { kind: 'info', text: 'New project started.' }), 'data-testid': 'new' }, 'New'),
      el('button', { onclick: openFile, 'data-testid': 'open' }, 'Open...'),
      el('button', { class: 'primary', onclick: save, title: 'Save the project file (Ctrl+S)', 'data-testid': 'save' }, 'Save'),
      examples,
      el('button', { onclick: () => view((s) => (s.help = true)), title: 'How to use the tool, and keyboard shortcuts (?)', 'data-testid': 'help-open' }, 'Help'),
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
    m?.action ? el('button', { class: 'msg-action', 'data-testid': 'message-action', onclick: () => m.action!.run() }, m.action.label) : null,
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
  document.title = `${isDirty() ? '• ' : ''}${state.project.details.name} - Riser tool ${version}`;
  const tabs = el('nav', { class: 'tabs', role: 'tablist' }, ...TABS.map(([id, label]) => el('button', { role: 'tab', 'aria-selected': String(state.tab === id), class: `${state.tab === id ? 'on' : ''}${id === 'rules' ? ' advanced' : ''}`, onclick: () => view((s) => (s.tab = id)) }, label)));
  const content = state.tab === 'project' ? projectTab() : state.tab === 'risers' ? risersTab() : state.tab === 'riser' ? riserTab() : rulebookTab();
  const book = currentRulebook().meta;
  const footer = el('footer', {}, `${DESIGN_AID_NOTE} Riser tool ${version} · rulebook ${book.name} ${book.version}${book.layer === 'company' ? ' (company)' : ''} · works offline, nothing leaves this computer.`);
  const scroll = { x: window.scrollX, y: window.scrollY };
  const active = document.activeElement as HTMLElement | null;
  const focusKey = active?.getAttribute('data-testid') ?? active?.getAttribute('data-field') ?? active?.getAttribute('aria-label');
  root.replaceChildren(header(), el('p', { class: 'disclaimer', 'data-testid': 'design-aid' }, DESIGN_AID_NOTE), tabs, messageBar() ?? '', el('main', { class: `tab-${state.tab}` }, content), footer, state.help ? helpPanel() : '');
  window.scrollTo(scroll.x, scroll.y);
  // Keep the keyboard where it was (e.g. on the plan after a nudge, or the box Tab moved to), when the same control is still there.
  if (!focusKey || active === document.body) return;
  const key = CSS.escape(focusKey);
  const again = root.querySelector(`[data-testid="${key}"], [data-field="${key}"], [aria-label="${key}"]`) as HTMLElement | null;
  if (!again) return;
  again.focus({ preventScroll: true });
  // The cursor or selection in a text box stays put; a number box is selected, as Tab does, so typing replaces it.
  if (again instanceof HTMLInputElement && active instanceof HTMLInputElement) {
    if (again.type === 'number') again.select();
    else if (active.selectionStart !== null) again.setSelectionRange(active.selectionStart, active.selectionEnd);
  }
}

/**
 * A typed value goes in when its box loses the cursor: a click elsewhere, Tab
 * or Enter. Redrawing the page at that moment would swallow the click (the
 * button under the mouse is replaced mid-click) and lose the cursor, so a
 * redraw caused by a typed change waits until the click or Tab has landed
 * (QA, D92). A held mouse button still gets the redraw after a moment.
 */
function redrawAfterTyping(draw: () => void): () => void {
  let changing = false;
  let pointerDown = false;
  let waiting = false;
  const flush = () => waiting && drawNow();
  const drawNow = () => {
    waiting = false;
    draw();
  };
  document.addEventListener('change', () => (changing = true), true);
  document.addEventListener('change', () => (changing = false));
  document.addEventListener('pointerdown', () => (pointerDown = true), true);
  for (const ev of ['pointerup', 'pointercancel'] as const)
    window.addEventListener(ev, () => {
      pointerDown = false;
      if (waiting) setTimeout(flush, 0);
    }, true);
  return () => {
    if (!changing) return drawNow();
    waiting = true;
    setTimeout(flush, pointerDown ? HELD_CLICK_MS : 0);
  };
}
/** How long a held mouse button can keep a typed change's redraw waiting. Screen behaviour, not a rule value. */
const HELD_CLICK_MS = 1500;

/** Typing in a box keeps the browser's own undo and keys. */
function typing(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

/** Keyboard shortcuts (D84): save, undo, redo, help. The plan handles its own keys (nudge, delete). */
function shortcuts(e: KeyboardEvent): void {
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 's') {
    e.preventDefault();
    save();
    return;
  }
  if (e.key === 'Escape' && state.help) {
    view((s) => (s.help = false));
    return;
  }
  if (typing(e)) return;
  if (mod && k === 'z' && !e.shiftKey) {
    e.preventDefault();
    undo();
  } else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) {
    e.preventDefault();
    redo();
  } else if (e.key === '?' && !mod) {
    e.preventDefault();
    view((s) => (s.help = true));
  }
}

/** If drawing a screen fails, keep the work: offer Undo, Save and a fresh start rather than a blank page. */
function recovery(root: HTMLElement, e: unknown): void {
  console.error(e);
  root.replaceChildren(
    el(
      'div',
      { class: 'recovery', 'data-testid': 'recovery' },
      el('h1', {}, 'Riser tool hit a problem'),
      el('p', {}, `Your project is safe in this browser. The screen could not be drawn: ${(e as Error)?.message ?? String(e)}`),
      el(
        'div',
        { class: 'buttons' },
        canUndo() ? el('button', { class: 'primary', onclick: undo }, 'Undo the last change') : null,
        el('button', { onclick: save }, 'Save the project file'),
        el('button', { onclick: () => view((s) => ((s.tab = 'project'), (s.editing = null), (s.selected = null), (s.help = false))) }, 'Go to the Project tab'),
        el('button', { onclick: () => confirm('Start a new, empty project? Save the current one first if you need it.') && openProject(blankProject(), { kind: 'info', text: 'New project started.' }) }, 'Start a new project'),
      ),
      el('p', { class: 'note' }, DESIGN_AID_NOTE),
    ),
  );
}

const root = document.getElementById('app');
if (root) {
  const draw = () => {
    try {
      render(root);
    } catch (e) {
      recovery(root, e);
    }
  };
  const redraw = redrawAfterTyping(draw);
  setRenderer(redraw);
  redraw();
  document.addEventListener('keydown', shortcuts);
  // Closing the tab with changes not in a file: the browser asks first (the work is also kept in this browser).
  window.addEventListener('beforeunload', (e) => {
    if (!isDirty()) return;
    e.preventDefault();
    e.returnValue = '';
  });
}
