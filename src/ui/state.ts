/**
 * App state: the open project, which screen is showing, and the engine run.
 * Every change goes through update(), which re-runs the engine, autosaves to
 * this browser and redraws.
 */
import { runProject, type ProjectRun } from '../engine/index.ts';
import { compareSnapshots, snapshot, type Move } from '../engine/moves.ts';
import type { ServiceLibrary } from '../engine/types.ts';
import { checkProject, newProject, projectFromJson, projectToJson } from '../project/io.ts';
import { loadLibrary } from '../project/library.ts';
import type { Project, ServiceWall } from '../project/schema.ts';
import { loadBuiltIn } from '../rules/builtin.ts';
import type { ImportPreview } from '../rules/import.ts';
import { rulebookFromJson, rulebookToJson } from '../rules/json-io.ts';
import { resolveRules, type EffectiveRulebook } from '../rules/layers.ts';
import type { Confidence, Fixed, Issue, RulebookDoc } from '../rules/schema.ts';

export type Tab = 'project' | 'risers' | 'riser' | 'rules';

export interface Message {
  kind: 'info' | 'warning' | 'error';
  text: string;
  issues?: Issue[];
  /** A button in the message, e.g. Undo after a delete. */
  action?: { label: string; run: () => void };
}

export type RulesSection = 'rules' | 'tables' | 'combinations' | 'overrides' | 'log';

export interface RuleFilters {
  topic: string;
  confidence: '' | Confidence;
  fixed: '' | Fixed;
  layer: '' | 'built-in' | 'company' | 'project';
  status: '' | 'active' | 'off';
  changed: boolean;
  needsValue: boolean;
}

export const NO_FILTERS: RuleFilters = { topic: '', confidence: '', fixed: '', layer: '', status: '', changed: false, needsValue: false };

export interface RulesUi {
  section: RulesSection;
  /** Rule open in the detail panel. */
  selected: string | null;
  /** Form open in the detail panel. */
  form: 'edit' | 'override' | 'toggle' | 'reset' | 'delete' | 'new' | null;
  filters: RuleFilters;
  tableId: string | null;
  logFilter: string;
  /** Checks that moved after the last rule change (SPEC 5.2). */
  moves: { label: string; moves: Move[] } | null;
  /** An import waiting for accept or cancel (SPEC 5.3). */
  importPreview: ImportPreview | null;
  /** A form's error, shown until the next change. */
  error: Issue[] | null;
  /** The rulebook name and version form is open. */
  identity: boolean;
}

export interface UiState {
  project: Project;
  tab: Tab;
  riserId: string | null;
  /** Index into the riser's level configurations. */
  configIndex: number;
  /** Size mode plan: recommended or squeezed (practical) layout. */
  view: 'rec' | 'prac';
  /** Riser editor drawing: plan per floor configuration, or the section up the building. */
  drawing: 'plan' | 'section';
  /** Section: whole height on screen (true) or full column width, scrolling (false). */
  sectionFit: boolean;
  /** Which wall the section looks at (side walls when services are on them). */
  sectionLook: ServiceWall;
  /** Service being edited: index in the riser's list, or 'new'. */
  editing: number | 'new' | null;
  /** Service selected on the plan (sandbox). */
  selected: string | null;
  /** Plan: draw where the spare capacity would go. */
  showSpare: boolean;
  /** Riser settings panel open (null: open only while the riser has no services). */
  settingsOpen: boolean | null;
  rulesFilter: string;
  message: Message | null;
  /** Layer 2: the company rulebook saved in this browser (null: the built-in is used). */
  company: RulebookDoc | null;
  rules: RulesUi;
  /** The help panel is open. */
  help: boolean;
  /** Check picked in the checks panel, shown on the plan (its key). */
  focusCheck: string | null;
  /** Plan zoom: 1 fits the panel. */
  zoom: number;
}

const STORAGE_KEY = 'riser-tool.project';
const COMPANY_KEY = 'riser-tool.company-rulebook';
/** Fingerprint of the project as last saved to (or opened from) a file, to tell whether there are unsaved changes. */
const SAVED_KEY = 'riser-tool.saved';

export const builtIn: RulebookDoc = loadBuiltIn();
export const library: ServiceLibrary = loadLibrary();

export function blankProject(): Project {
  return newProject({ name: builtIn.meta.name, version: builtIn.meta.version, layer: 'built-in' });
}

function restore(): { project: Project; message: Message | null } {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (text) {
      const { project } = projectFromJson(text, library);
      if (project) return { project, message: { kind: 'info', text: `Reopened "${project.details.name}" from this browser's autosave.` } };
    }
  } catch {
    // Storage blocked or damaged: start blank.
  }
  return { project: blankProject(), message: null };
}

function restoreCompany(): { company: RulebookDoc | null; message: Message | null } {
  try {
    const text = localStorage.getItem(COMPANY_KEY);
    if (!text) return { company: null, message: null };
    const { doc, issues } = rulebookFromJson(text, { builtIn });
    if (doc && !issues.some((i) => i.severity === 'error')) return { company: { ...doc, meta: { ...doc.meta, layer: 'company' } }, message: null };
    return { company: null, message: { kind: 'warning', text: "The company rulebook saved in this browser couldn't be read, so the built-in rulebook is in use.", issues } };
  } catch {
    return { company: null, message: null };
  }
}

const start = restore();
const startCompany = restoreCompany();

/** A short fingerprint of a project file's text (FNV-1a), so the saved state needn't be stored twice. */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5; // not-a-rule: FNV offset basis
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193); // not-a-rule: FNV prime
  }
  return `${text.length}:${(h >>> 0).toString(16)}`;
}

function readSaved(): string {
  try {
    return localStorage.getItem(SAVED_KEY) ?? fingerprint(projectToJson(start.project));
  } catch {
    return fingerprint(projectToJson(start.project));
  }
}
let savedPrint = readSaved();
export const state: UiState = {
  project: start.project,
  tab: start.project.risers.length ? 'risers' : 'project',
  riserId: start.project.risers[0]?.id ?? null,
  configIndex: 0,
  view: 'rec',
  drawing: 'plan',
  sectionFit: false,
  sectionLook: 'back',
  editing: null,
  selected: null,
  showSpare: false,
  settingsOpen: null,
  rulesFilter: '',
  message: startCompany.message ?? start.message,
  company: startCompany.company,
  rules: { section: 'rules', selected: null, form: null, filters: { ...NO_FILTERS }, tableId: null, logFilter: '', moves: null, importPreview: null, error: null, identity: false },
  help: false,
  focusCheck: null,
  zoom: 1,
};

/** The rulebook in use before project overrides: the company rulebook, else the built-in. */
export function currentRulebook(): RulebookDoc {
  return state.company ?? builtIn;
}

/** Built-in + company, without this project's overrides (what an override replaces). */
export function baseRules(): EffectiveRulebook {
  return resolveRules({ builtIn, company: state.company ?? undefined });
}

function stampRulebook(): void {
  const c = currentRulebook();
  state.project.rules.rulebook = { name: c.meta.name, version: c.meta.version, layer: c.meta.layer };
}

let run: ProjectRun | null = null;
let runError: string | null = null;

export function getRun(): { run: ProjectRun | null; error: string | null } {
  if (!run && !runError) {
    try {
      run = runProject(state.project, builtIn, library, state.company ?? undefined);
    } catch (e) {
      runError = (e as Error).message;
    }
  }
  return { run, error: runError };
}

export function projectIssues(): Issue[] {
  return checkProject(state.project, library);
}

let renderer: () => void = () => {};
export function setRenderer(fn: () => void): void {
  renderer = fn;
}

function autosave(): void {
  try {
    localStorage.setItem(STORAGE_KEY, projectToJson(state.project));
  } catch {
    // Storage full or blocked: the user still has Save.
  }
}

function saveCompany(): string | null {
  try {
    if (state.company) localStorage.setItem(COMPANY_KEY, rulebookToJson(state.company));
    else localStorage.removeItem(COMPANY_KEY);
    return null;
  } catch {
    return "The company rulebook couldn't be saved in this browser (storage full or blocked). Export it to keep your changes.";
  }
}

/**
 * Change the rules (company rulebook or project overrides): re-run the
 * project and record which checks moved between green, amber and red.
 */
export function changeRules(label: string, fn: (s: UiState) => void): void {
  const before = snapshot(getRun().run?.risers ?? []);
  const beforeJson = projectToJson(state.project);
  fn(state);
  stampRulebook();
  if (beforeJson !== projectToJson(state.project)) record(beforeJson, label);
  const storageProblem = saveCompany();
  run = null;
  runError = null;
  autosave();
  const after = snapshot(getRun().run?.risers ?? []);
  state.rules.moves = { label, moves: compareSnapshots(before, after) };
  state.rules.error = null;
  if (storageProblem) state.message = { kind: 'warning', text: storageProblem };
  renderer();
}

// ---------------------------------------------------------------------------
// Undo / redo and unsaved changes (D83)
// ---------------------------------------------------------------------------

/** Project snapshots before each change (oldest first), and the ones undone. Screen behaviour, not a rule value. */
const HISTORY = 200;
const past: { json: string; what: string }[] = [];
const future: { json: string; what: string }[] = [];

function record(before: string, what: string): void {
  if (before === projectToJson(state.project)) return;
  past.push({ json: before, what });
  if (past.length > HISTORY) past.shift();
  future.length = 0;
}

export function canUndo(): boolean {
  return past.length > 0;
}
export function canRedo(): boolean {
  return future.length > 0;
}

/** Put a snapshot back and keep the screen pointing at things that still exist. */
function restoreSnapshot(json: string): void {
  const p = JSON.parse(json) as Project;
  state.project = p;
  if (!p.risers.some((r) => r.id === state.riserId)) state.riserId = p.risers[0]?.id ?? null;
  const r = p.risers.find((x) => x.id === state.riserId);
  if (typeof state.editing === 'number' && (!r || state.editing >= r.services.length)) state.editing = null;
  if (state.selected && !r?.services.some((s) => s.id === state.selected)) state.selected = null;
  stampRulebook();
  run = null;
  runError = null;
  autosave();
}

function step(from: typeof past, to: typeof past, verb: string): void {
  const prev = from.pop();
  if (!prev) return;
  to.push({ json: projectToJson(state.project), what: prev.what });
  restoreSnapshot(prev.json);
  state.message = { kind: 'info', text: `${verb}: ${prev.what}.` };
  renderer();
}

export function undo(): void {
  step(past, future, 'Undone');
}
export function redo(): void {
  step(future, past, 'Redone');
}

/** What the next undo would take back, for the button's tooltip. */
export function undoLabel(): string | null {
  return past[past.length - 1]?.what ?? null;
}
export function redoLabel(): string | null {
  return future[future.length - 1]?.what ?? null;
}

/** True when the project differs from the file it was last saved to or opened from. */
export function isDirty(): boolean {
  return fingerprint(projectToJson(state.project)) !== savedPrint;
}

function setSaved(): void {
  savedPrint = fingerprint(projectToJson(state.project));
  try {
    localStorage.setItem(SAVED_KEY, savedPrint);
  } catch {
    // Storage blocked: the indicator is then only right for this visit.
  }
}

/** Remove something with an Undo button in the message bar instead of an "are you sure?" (D83). */
export function removeWithUndo(what: string, fn: (s: UiState) => void): void {
  update(
    (s) => {
      fn(s);
      s.message = { kind: 'info', text: `${what}.`, action: { label: 'Undo', run: undo } };
    },
    { what },
  );
}

/** The project has just been written to a file. */
export function markSaved(): void {
  setSaved();
  renderer();
}

/**
 * Change the state; the project is re-checked, autosaved and redrawn. A change
 * to the project can be undone; `what` names it in the Undo button's tooltip.
 */
export function update(fn: (s: UiState) => void, opts: { projectChanged?: boolean; what?: string } = { projectChanged: true }): void {
  const changes = opts.projectChanged !== false;
  const before = changes ? projectToJson(state.project) : '';
  fn(state);
  if (changes) {
    record(before, opts.what ?? 'last change');
    run = null;
    runError = null;
    autosave();
  }
  renderer();
}

/** Change only what is on screen (no engine run, no autosave). */
export function view(fn: (s: UiState) => void): void {
  update(fn, { projectChanged: false });
}

/** Open a project (a file, an example or a new one): history starts again and it counts as saved. */
export function openProject(project: Project, message: Message | null): void {
  const was = project.rules.rulebook;
  const now = currentRulebook().meta;
  if (project.risers.length && (was.name !== now.name || was.version !== now.version)) {
    const note = `This project was last checked against ${was.name} ${was.version}; it is now checked against ${now.name} ${now.version}.`;
    message = { kind: message?.kind === 'error' ? 'error' : 'warning', text: message ? `${message.text} ${note}` : note, issues: message?.issues };
  }
  update((s) => {
    s.project = project;
    s.riserId = project.risers[0]?.id ?? null;
    s.tab = project.risers.length ? 'risers' : 'project';
    s.configIndex = 0;
    s.view = 'rec';
    s.editing = null;
    s.selected = null;
    s.focusCheck = null;
    s.zoom = 1;
    s.message = message;
    s.rules.moves = null;
    stampRulebook();
  }, { projectChanged: true });
  past.length = 0;
  future.length = 0;
  setSaved();
  renderer();
}
