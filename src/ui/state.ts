/**
 * App state: the open project, which screen is showing, and the engine run.
 * Every change goes through update(), which re-runs the engine, autosaves to
 * this browser and redraws.
 */
import { runProject, type ProjectRun } from '../engine/index.ts';
import type { ServiceLibrary } from '../engine/types.ts';
import { checkProject, newProject, projectFromJson, projectToJson } from '../project/io.ts';
import { loadLibrary } from '../project/library.ts';
import type { Project } from '../project/schema.ts';
import { loadBuiltIn } from '../rules/builtin.ts';
import type { Issue, RulebookDoc } from '../rules/schema.ts';

export type Tab = 'project' | 'risers' | 'riser' | 'rules';

export interface Message {
  kind: 'info' | 'warning' | 'error';
  text: string;
  issues?: Issue[];
}

export interface UiState {
  project: Project;
  tab: Tab;
  riserId: string | null;
  /** Index into the riser's level configurations. */
  configIndex: number;
  /** Size mode plan: recommended or squeezed (practical) layout. */
  view: 'rec' | 'prac';
  /** Service being edited: index in the riser's list, or 'new'. */
  editing: number | 'new' | null;
  rulesFilter: string;
  message: Message | null;
}

const STORAGE_KEY = 'riser-tool.project';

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

const start = restore();
export const state: UiState = {
  project: start.project,
  tab: start.project.risers.length ? 'risers' : 'project',
  riserId: start.project.risers[0]?.id ?? null,
  configIndex: 0,
  view: 'rec',
  editing: null,
  rulesFilter: '',
  message: start.message,
};

let run: ProjectRun | null = null;
let runError: string | null = null;

export function getRun(): { run: ProjectRun | null; error: string | null } {
  if (!run && !runError) {
    try {
      run = runProject(state.project, builtIn, library);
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

/** Change the state; the project is re-checked, autosaved and redrawn. */
export function update(fn: (s: UiState) => void, opts: { projectChanged?: boolean } = { projectChanged: true }): void {
  fn(state);
  if (opts.projectChanged !== false) {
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

export function openProject(project: Project, message: Message | null): void {
  update((s) => {
    s.project = project;
    s.riserId = project.risers[0]?.id ?? null;
    s.tab = project.risers.length ? 'risers' : 'project';
    s.configIndex = 0;
    s.view = 'rec';
    s.editing = null;
    s.message = message;
  });
}
