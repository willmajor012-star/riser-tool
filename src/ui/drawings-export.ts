/**
 * Drawing exports (SPEC 10): Bluebeam PDF and DXF, for every riser (Risers
 * tab) or the one being edited (riser editor).
 */
import { drawingsDxf } from '../export/dxf.ts';
import { drawingsPdf } from '../export/pdf.ts';
import { download, fileSafe } from './dom.ts';
import { fail } from './rulebook-files.ts';
import { getRun, library, state, view } from './state.ts';
import { APP_VERSION } from './version.ts';

export async function exportDrawings(kind: 'pdf' | 'dxf', riserIds?: string[]): Promise<void> {
  const { run, error } = getRun();
  const what = kind === 'pdf' ? 'PDF' : 'DXF';
  if (!run) return view((s) => (s.message = { kind: 'error', text: `There are no drawings to export: the checks could not run (${error ?? 'no result'}).` }));
  const ids = riserIds ?? state.project.risers.map((r) => r.id);
  const d = state.project.details;
  const base = fileSafe([d.number, d.name, ids.length === 1 ? `riser ${ids[0]}` : 'risers', 'drawings'].filter(Boolean).join(' '), 'riser drawings');
  const input = { project: state.project, run, library, riserIds: ids, version: APP_VERSION };
  try {
    if (kind === 'pdf') download(`${base}.pdf`, await drawingsPdf(input), 'application/pdf');
    else download(`${base}.dxf`, drawingsDxf(input), 'application/dxf');
  } catch (e) {
    fail(`The ${what} couldn't be made.`, e);
  }
}
