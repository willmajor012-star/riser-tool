/** Small DOM helpers: build elements without a framework. */
export type Child = Node | string | number | null | undefined | false;
export type Attrs = Record<string, unknown>;

function apply(e: Element, attrs: Attrs, children: Child[]): void {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'value' && (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement)) e.value = String(v);
    else if (k === 'checked' && e instanceof HTMLInputElement) e.checked = !!v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) e.append(typeof c === 'number' ? String(c) : c);
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  apply(e, attrs, children);
  return e;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, tag);
  apply(e, attrs, children);
  return e;
}

/** Round to whole millimetres for display. */
export function mm(n: number | undefined | null): string {
  return n === undefined || n === null || Number.isNaN(n) ? '' : String(Math.round(n));
}

/** "L00-L03, L05" from level IDs in project order. */
export function levelRange(ids: string[], all: string[]): string {
  if (!ids.length) return '';
  if (ids.length === all.length && all.length > 1) return `all levels (${all[0]}-${all[all.length - 1]})`;
  const idx = ids.map((id) => all.indexOf(id)).filter((i) => i >= 0).sort((a, b) => a - b);
  const runs: string[] = [];
  let start = idx[0]!;
  let prev = start;
  for (const i of [...idx.slice(1), Number.NaN]) {
    if (i === prev + 1) {
      prev = i;
      continue;
    }
    runs.push(start === prev ? all[start]! : `${all[start]}-${all[prev]}`);
    start = i;
    prev = i;
  }
  return runs.join(', ');
}

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function download(name: string, data: string | Uint8Array, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A safe file name from a title. */
export function fileSafe(text: string, fallback: string): string {
  return text.replace(/[\\/:*?"<>|]+/g, '-').trim() || fallback;
}

/** Ask for a file and hand back its name and bytes. */
export function pickFile(accept: string, testId: string, onFile: (name: string, bytes: Uint8Array) => void): void {
  const input = el('input', { type: 'file', accept, 'data-testid': testId });
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    input.remove();
    if (f) onFile(f.name, new Uint8Array(await f.arrayBuffer()));
  });
  input.style.display = 'none';
  document.body.append(input);
  input.click();
}

/** A small "?" that explains on hover (desktop), so help text stays out of the way. */
export function tip(text: string): HTMLElement {
  return el('span', { class: 'tip', title: text, 'aria-label': text, tabindex: 0, role: 'note' }, '?');
}

/** Fold-away panels keep their open / closed state across redraws. */
const openFolds = new Set<string>();

/** A section folded away under a one-line summary; remembers whether it was opened. */
export function fold(key: string, summary: Child | Child[], body: Child, attrs: Attrs = {}): HTMLDetailsElement {
  const d = el('details', { class: 'fold', ...attrs, open: openFolds.has(key) }, el('summary', {}, ...(Array.isArray(summary) ? summary : [summary])), body);
  d.addEventListener('toggle', () => (d.open ? openFolds.add(key) : openFolds.delete(key)));
  return d;
}
