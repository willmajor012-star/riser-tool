/**
 * Help and keyboard shortcuts (D84): how to use the tool in a few steps, what
 * the colours mean, the shortcuts, and what version and rulebook are in use.
 * Opened from the header (or the ? key); Esc closes it.
 */
import { DESIGN_AID_NOTE } from './constants.ts';
import { el } from './dom.ts';
import { currentRulebook, view } from './state.ts';
import { APP_VERSION } from './version.ts';

const STEPS: [string, string][] = [
  ['Set up the levels', 'On the Project tab, Quick start makes every level from the number of floors, floor-to-floor height and slab depth. Change any level afterwards; changing a floor-to-floor height moves the levels above it. You can also paste levels from Excel.'],
  ['Add the services', 'In the Riser editor, the buttons add common services (flow and return pairs together). Type each size straight into the list. "Other service" has every type and option: insulation, joints, levels served, branches, dampers and valves.'],
  ['Branches', 'Edit a pipe or duct (✎) and set where it branches: the branch size, valves, meter or damper, and whether it tees off at high level (set in the horizontal) or low beside the main (set in a vertical leg in the riser). A low branch shows as its own service (-BR) beside the main, spaced and checked, and both kinds are drawn in the section.'],
  ['Read the checks', 'The panel on the right lists what to look at first. Click a check to show its services on the plan. Each check says which rules drove it and why ("Why").'],
  ['Arrange', 'The tool lays the services out for you, at the recommended gaps or "Squeezed" to the practical minimums. Drag a service to move it (it locks there and the rest fit round it), or click any gap dimension and type the gap you want. Click the overall width or depth to type the riser size: the services are fitted into it. Arrow keys nudge the selected service (Shift for bigger steps). Undo takes back any change.'],
  ['Tighter on site?', 'Under the plan, "Clearances in this riser" lists the rules that set the gaps. Type a different value for this project (with a reason) and the layout follows.'],
  ['Size it or check it', 'In Riser settings, "Size it" works out the internal size and slab openings; "Check it" tests an existing riser size and shows what is squeezed and what spare room is left.'],
  ['Export', 'From the Riser editor or the Risers tab: Bluebeam PDF (services, zones, walls and dimensions are all markups you can move, restyle and count; dimensions re-measure when stretched), DXF for CAD, and the Excel riser schedule.'],
  ['Save', 'Save writes a .riser.json project file. This browser also keeps your latest work, and the header shows when there are changes you have not saved to a file.'],
];

const TIERS: [string, string, string][] = [
  ['t-green', 'Green', 'Meets the recommended value.'],
  ['t-amber', 'Amber', 'Squeezed: between the practical minimum and the recommended value. The check says what squeezing costs.'],
  ['t-red', 'Red', 'Below the practical minimum, or something that must be fixed.'],
  ['t-needs-value', 'Needs a value', 'The rulebook has no value for this yet (confidence C). Enter one in the Rulebook tab or as a project override.'],
];

const SHORTCUTS: [string, string][] = [
  ['Ctrl + S', 'Save the project file'],
  ['Ctrl + Z', 'Undo a change to the project (company rulebook edits are reset in the Rulebook tab)'],
  ['Ctrl + Y or Ctrl + Shift + Z', 'Redo'],
  ['Arrow keys', 'Nudge the selected service 5 mm (Shift: 50 mm)'],
  ['Delete', 'Remove the selected service (Undo brings it back)'],
  ['Esc', 'Deselect on the plan, or close this panel'],
  ['Click a check', 'Show its services on the plan (and switch to its floors)'],
  ['Click a service ID', 'Select it and list only its checks'],
  ['Click a dimension', 'Type the gap (or the riser width or depth); Enter applies it, Esc leaves it'],
  ['Ctrl + mouse wheel', 'Zoom the plan (or use − Fit + above it)'],
  ['?', 'Open this help'],
];

export function helpPanel(): HTMLElement {
  const close = () => view((s) => (s.help = false));
  const book = currentRulebook().meta;
  return el(
    'div',
    { class: 'overlay', 'data-testid': 'help', onclick: (e: Event) => e.target === e.currentTarget && close() },
    el(
      'div',
      { class: 'help-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Help' },
      el('div', { class: 'help-head' }, el('h2', {}, 'How to use the riser tool'), el('button', { class: 'icon', 'aria-label': 'Close help', 'data-testid': 'help-close', onclick: close }, '✕')),
      el('ol', { class: 'help-steps' }, ...STEPS.map(([h, t]) => el('li', {}, el('strong', {}, h), ' - ', t))),
      el('h3', {}, 'What the colours mean'),
      el('ul', { class: 'help-tiers' }, ...TIERS.map(([c, h, t]) => el('li', {}, el('span', { class: `chip ${c}` }, h), ' ', t))),
      el('h3', {}, 'Where the numbers come from'),
      el('p', {}, 'Every clearance, spacing and size table comes from the rulebook. The built-in rulebook is read-only; editing a rule starts your company rulebook (kept in this browser, exported as Excel or JSON). A project override changes a value for this project only, with a reason, and is saved in the project file.'),
      el('h3', {}, 'Keyboard shortcuts'),
      el('table', { class: 'grid shortcuts' }, el('tbody', {}, ...SHORTCUTS.map(([k, t]) => el('tr', {}, el('td', {}, el('kbd', {}, k)), el('td', {}, t))))),
      el('h3', {}, 'About'),
      el('p', {}, `Riser tool ${APP_VERSION}. Rulebook: ${book.name} ${book.version}${book.layer === 'company' ? ' (company)' : ''}. It runs entirely in this file: nothing is sent anywhere, and it works offline.`),
      el('p', { class: 'note' }, DESIGN_AID_NOTE),
    ),
  );
}
