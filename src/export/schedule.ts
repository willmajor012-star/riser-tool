/**
 * Riser schedule (SPEC 10, Excel): one workbook for the whole project.
 *
 * Tabs: Risers (one row per riser: size, strategy, access, status), Levels
 * (each riser level by level: services on the floor, internal size, the slab
 * opening and any change from the floor below), Services, Slab openings and
 * Checks (every result with its rules, worst first). Every tab starts with
 * the project, the rulebook and the design-aid note.
 *
 * Built as a plain grid model; src/rules/xlsx-io.ts writes the file.
 */
import type { ProjectRun } from '../engine/index.ts';
import { levelGeometry } from '../engine/levels.ts';
import type { CheckResult, RiserResult, ServiceLibrary, SpareResult, Tier } from '../engine/types.ts';
import { branchesText, serviceSizeText } from '../project/describe.ts';
import type { Project, Riser } from '../project/schema.ts';
import type { SheetFormat, SheetModel, WorkbookModel, XCell } from '../rules/excel.ts';
import { DESIGN_AID_NOTE } from '../ui/constants.ts';
import { levelRange } from '../ui/dom.ts';

export const SCHEDULE_SHEETS = ['Risers', 'Levels', 'Services', 'Slab openings', 'Checks'] as const;

const TIER_TEXT: Record<Tier, string> = { red: 'Red', 'needs-value': 'Needs a value', amber: 'Amber', green: 'Green', info: 'Info' };
const TIER_ORDER: Tier[] = ['red', 'needs-value', 'amber', 'green', 'info'];
/** Row fills by status, as on screen (light versions of the tier colours). */
const TIER_FILL: [Tier, string][] = [
  ['red', 'F8DADA'],
  ['needs-value', 'EBDDF3'],
  ['amber', 'FCE8C8'],
  ['green', 'E3F1E4'],
];

/** Rows above the column headings on every tab: title, project line, design-aid note, blank. */
const HEAD_ROWS = 4;

function round(n: number | undefined): XCell {
  return n === undefined || Number.isNaN(n) ? null : Math.round(n);
}

/** A check value: whole mm, or two decimals for other units (m/s, Pa/m, m2). */
function value(n: number | undefined, unit: string): XCell {
  return unit === 'mm' || n === undefined || Number.isNaN(n) ? round(n) : Number(n.toFixed(2));
}

function sheet(name: string, project: Project, title: string, headers: string[], rows: XCell[][], widths: number[], opts: { statusCol?: number; wrap?: number[] } = {}): SheetModel {
  const d = project.details;
  const book = project.rules.rulebook;
  const overrides = project.rules.overrides.length;
  const head: XCell[][] = [
    [`${title} - ${d.name}${d.number ? ` (${d.number})` : ''}`],
    [[d.client && `Client: ${d.client}`, d.date && `Date: ${d.date}`, d.author && `By: ${d.author}`, `Rulebook: ${book.name} ${book.version}${book.layer === 'company' ? ' (company)' : ''}`, overrides ? `${overrides} project override${overrides === 1 ? '' : 's'}` : ''].filter(Boolean).join('  |  ')],
    [DESIGN_AID_NOTE],
    [],
  ];
  const format: SheetFormat = {
    freeze: `B${HEAD_ROWS + 2}`,
    headerRows: [HEAD_ROWS],
    titleRows: [0, 2],
    wrapCols: opts.wrap ?? [],
    lists: [],
    highlights: opts.statusCol === undefined ? [] : TIER_FILL.map(([t, fill]) => ({ col: opts.statusCol!, equals: TIER_TEXT[t], fill })),
  };
  return { name, rows: [...head, headers, ...rows], colWidths: widths, format };
}

function riserLevels(project: Project, r: Riser): string[] {
  const geo = levelGeometry(project);
  const ids = r.levels?.length ? r.levels : project.levels.map((l) => l.id);
  return [...ids].sort((a, b) => (geo.get(a)?.ffl ?? 0) - (geo.get(b)?.ffl ?? 0));
}

function sortedResults(res: RiserResult): CheckResult[] {
  return [...res.results].sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier));
}

/** Spare capacity in a few words per kind: "insulated supply duct 1200 x 600; no insulated LTHW pipes". */
function spareText(items: SpareResult[]): string {
  return items
    .map((x) => (x.size ? `${x.label} ${x.size}${x.incompatible ? ' (only next to a "not adjacent" service)' : x.level === 'prac' ? ' (practical gaps)' : ''}` : `no ${x.label}`))
    .join('; ');
}

/** Spare capacity on one floor: the floor's own result where it differs from the full height. */
function spareAt(res: RiserResult | undefined, level: string): string {
  const all = res?.spare ?? [];
  const probes = [...new Set(all.map((x) => x.probe))];
  return spareText(probes.flatMap((id) => {
    const here = all.find((x) => x.probe === id && !x.whole && x.levels.includes(level)) ?? all.find((x) => x.probe === id && x.whole);
    return here ? [here] : [];
  }));
}

const ARRANGEMENT_TEXT = { row: 'One row, back wall', sides: 'Both side walls, walkway between' } as const;

export function scheduleWorkbook(project: Project, run: ProjectRun, library: ServiceLibrary): WorkbookModel {
  const all = project.levels.map((l) => l.id);
  const geo = levelGeometry(project);
  const pairs = project.risers.map((r) => ({ r, res: run.risers.find((x) => x.riserId === r.id) }));
  const typeOf = (id: string) => library.types.find((t) => t.id === id);

  // Risers: one row each.
  const risers = pairs.map(({ r, res }): XCell[] => {
    const levels = riserLevels(project, r);
    const amber = res?.results.filter((x) => x.tier === 'amber').length ?? 0;
    return [
      r.id,
      r.name,
      r.location,
      levelRange(levels, all),
      r.mode === 'size' ? 'Size it' : 'Check it',
      r.fireStrategy === 'protected-shaft' ? 'Protected shaft' : 'Fire-stopped at every floor',
      r.fireStrategy === 'fire-stopped' ? (r.seals === 'separate' ? 'Separate apertures' : 'Multi-service seal') : '-',
      r.access === 'walk-in' ? 'Walk-in' : r.access === 'front' ? 'Front access' : 'Auto',
      ARRANGEMENT_TEXT[r.arrangement ?? 'row'],
      round(res?.width),
      round(res?.depth),
      round(res?.sizePractical?.width),
      round(res?.sizePractical?.depth),
      round(r.mode === 'size' ? r.maxWidth : undefined),
      round(r.mode === 'size' ? r.maxDepth : undefined),
      r.services.length,
      res ? TIER_TEXT[res.status] : 'Not checked',
      res?.counts.red ?? null,
      res?.counts['needs-value'] ?? null,
      amber,
      res?.counts.green ?? null,
      spareText(res?.spare.filter((x) => x.whole) ?? []),
      r.notes ?? '',
    ];
  });

  // Levels: each riser floor by floor.
  const levelRows: XCell[][] = [];
  for (const { r, res } of pairs) {
    let below = '';
    for (const id of riserLevels(project, r)) {
      const l = geo.get(id);
      const on = res?.services.filter((p) => p.levels.includes(id)).map((p) => p.id) ?? [];
      const o = res?.openings.find((x) => x.levels.includes(id));
      const size = o ? `${Math.round(o.width)} x ${Math.round(o.depth)}` : '';
      const change = o && below && below !== size ? `was ${below} below` : '';
      if (o) below = size;
      levelRows.push([
        r.id,
        id,
        round(l?.ffl),
        round(l?.floorToFloor),
        round(l?.clear),
        round(l?.ceilingVoid),
        on.length,
        on.join(', '),
        round(res?.width),
        round(res?.depth),
        o ? (o.mode === 'shaft' ? 'Whole shaft (protected)' : o.mode === 'multi' ? 'Multi-service seal' : `${o.rects.length} separate apertures`) : on.length ? 'No opening (lowest floor served)' : '',
        round(o?.width),
        round(o?.depth),
        change,
        spareAt(res, id),
      ]);
    }
  }

  // Services.
  const serviceRows: XCell[][] = [];
  for (const { r, res } of pairs) {
    for (const s of r.services) {
      const t = typeOf(s.type);
      const p = res?.services.find((x) => x.id === s.id);
      const lv = p?.levels ?? [];
      serviceRows.push([
        r.id,
        s.id,
        t?.name ?? s.type,
        t?.discipline ?? '',
        serviceSizeText(s, t?.form),
        round(p?.outer.w),
        round(p?.outer.d),
        p && p.envelope.facts.insulation ? round(p.envelope.facts.insulation) : null,
        lv[0] ?? s.firstLevel ?? '',
        lv[lv.length - 1] ?? s.lastLevel ?? '',
        t?.atLevel ? [s.parent ? `Branches off ${s.parent}` : '', s.onLevels?.length ? `on ${s.onLevels.join(', ')} only` : 'on each level', s.height ? `${s.mountHeight ? `${s.mountHeight} to ${s.mountHeight + s.height}` : `0 to ${s.height}`} above the floor` : ''].filter(Boolean).join('; ') : branchesText(s),
        round(p?.cx),
        round(p?.cy),
        p ? { back: 'Back', left: 'Left', right: 'Right' }[p.wall] : '',
        p ? (p.locked ? 'Locked' : 'Placed by the tool') : '',
        s.existing ? 'Existing' : '',
        s.notes ?? '',
      ]);
    }
  }

  // Slab openings.
  const openingRows: XCell[][] = [];
  for (const { r, res } of pairs) {
    for (const o of res?.openings ?? []) {
      openingRows.push([
        r.id,
        levelRange(o.levels, all),
        o.mode === 'shaft' ? 'Whole shaft (protected shaft)' : o.mode === 'multi' ? 'Multi-service seal' : 'Separate apertures',
        Math.round(o.width),
        Math.round(o.depth),
        o.services.join(', '),
        o.mode === 'separate' ? o.rects.map((x) => `${x.serviceId}: ${Math.round(x.rect.w)} x ${Math.round(x.rect.d)}`).join('; ') : '',
      ]);
    }
  }

  // Checks, worst first per riser.
  const checkRows: XCell[][] = [];
  for (const { r, res } of pairs) {
    for (const c of res ? sortedResults(res) : []) {
      checkRows.push([
        r.id,
        TIER_TEXT[c.tier],
        c.check,
        c.title,
        value(c.achieved, c.unit),
        value(c.recommended, c.unit),
        c.practical !== undefined && c.practical !== c.recommended ? value(c.practical, c.unit) : null,
        c.unit === '-' ? '' : c.unit,
        c.ruleIds.join(', '),
        c.levels.length && c.levels.length < all.length ? levelRange(c.levels, all) : c.levels.length ? 'all' : '',
        c.services.join(', '),
        c.tier === 'amber' || c.tier === 'red' ? (c.note ?? '') : '',
      ]);
    }
  }

  return {
    props: { name: `${project.details.name} riser schedule`, subject: 'Riser schedule' },
    sheets: [
      sheet(
        'Risers',
        project,
        'Riser schedule',
        ['Riser', 'Name', 'Location', 'Levels', 'Mode', 'Fire strategy', 'Floor seals', 'Access', 'Arrangement', 'Internal width (mm)', 'Internal depth (mm)', 'Squeezed width (mm)', 'Squeezed depth (mm)', 'Max width (mm)', 'Max depth (mm)', 'Services', 'Status', 'Red', 'Needs a value', 'Amber (squeezes)', 'Green', 'Spare capacity (full height, one more of each)', 'Notes'],
        risers,
        [8, 24, 18, 16, 10, 24, 18, 12, 18, 10, 10, 10, 10, 10, 10, 9, 13, 6, 8, 9, 7, 40, 30],
        { statusCol: 16, wrap: [1, 2, 8, 21, 22] },
      ),
      sheet(
        'Levels',
        project,
        'Riser schedule by level',
        ['Riser', 'Level', 'FFL (mm)', 'Floor to floor (mm)', 'Clear height (mm)', 'Ceiling void (mm)', 'Services', 'Services on this floor', 'Internal width (mm)', 'Internal depth (mm)', 'Slab opening', 'Opening width (mm)', 'Opening depth (mm)', 'Change from the floor below', 'Spare capacity on this floor'],
        levelRows,
        [8, 8, 9, 10, 10, 10, 8, 40, 10, 10, 24, 10, 10, 22, 40],
        { wrap: [7, 14] },
      ),
      sheet(
        'Services',
        project,
        'Services',
        ['Riser', 'Service', 'Type', 'Discipline', 'Size', 'Overall width (mm)', 'Overall depth (mm)', 'Insulation (mm)', 'From level', 'To level', 'Branches', 'Centre x (mm)', 'Centre y (mm)', 'Wall', 'Position', 'Existing', 'Notes'],
        serviceRows,
        [8, 12, 28, 12, 18, 10, 10, 10, 8, 8, 30, 9, 9, 8, 12, 9, 30],
        { wrap: [2, 10, 16] },
      ),
      sheet(
        'Slab openings',
        project,
        'Slab openings',
        ['Riser', 'Levels', 'Type', 'Width (mm)', 'Depth (mm)', 'Services through it', 'Separate apertures'],
        openingRows,
        [8, 20, 26, 10, 10, 40, 50],
        { wrap: [5, 6] },
      ),
      sheet(
        'Checks',
        project,
        'Checks',
        ['Riser', 'Status', 'Check', 'Result', 'Actual', 'Recommended', 'Practical', 'Unit', 'Rules', 'Levels', 'Services', 'What squeezing costs'],
        checkRows,
        [8, 13, 16, 60, 9, 12, 10, 6, 16, 14, 20, 50],
        { statusCol: 1, wrap: [3, 10, 11] },
      ),
    ],
  };
}
