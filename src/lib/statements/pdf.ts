import { guessColumns, isUsable } from './columns';
import type { ColumnMapping, Table, Word } from './types';

interface Cell {
  text: string;
  x: number;
  end: number;
  words: Word[];
}
interface Line {
  page: number;
  /** The middle of the text. */
  y: number;
  h: number;
  cells: Cell[];
}

const middle = (w: Word) => w.y + w.h / 2;
const textOf = (l: Line) => l.cells.map((c) => c.text).join(' ');

/** Groups words into lines, and a line's words into cells where the gap is wider than a space. */
function linesOf(words: readonly Word[]): Line[] {
  const sorted = [...words].sort((a, b) => a.page - b.page || middle(a) - middle(b));
  const groups: Word[][] = [];
  for (const w of sorted) {
    const last = groups.at(-1);
    const first = last?.[0];
    if (last && first && first.page === w.page && middle(w) - middle(first) < Math.min(first.h, w.h) * 0.5)
      last.push(w);
    else groups.push([w]);
  }
  return groups.map((g) => {
    g.sort((a, b) => a.x - b.x);
    const cells: Cell[] = [];
    for (const w of g) {
      const last = cells.at(-1);
      const letter = w.w / Math.max(w.text.length, 1);
      if (last && w.x - last.end < letter * 0.9) {
        last.text += ` ${w.text}`;
        last.end = Math.max(last.end, w.x + w.w);
        last.words.push(w);
      } else cells.push({ text: w.text, x: w.x, end: w.x + w.w, words: [w] });
    }
    return {
      page: g[0]!.page,
      y: g.reduce((sum, w) => sum + middle(w), 0) / g.length,
      h: Math.max(...g.map((w) => w.h)),
      cells,
    };
  });
}

/** Column names can wrap: puts the cells above each other together. */
function stack(lines: readonly Line[]): Cell[] {
  const out: Cell[] = [];
  for (const c of lines.flatMap((l) => l.cells)) {
    const over = out.find((o) => Math.min(o.end, c.end) > Math.max(o.x, c.x));
    if (!over) out.push({ ...c });
    else {
      over.text += ` ${c.text}`;
      over.x = Math.min(over.x, c.x);
      over.end = Math.max(over.end, c.end);
    }
  }
  return out.sort((a, b) => a.x - b.x);
}

interface Header {
  cells: Cell[];
  map: ColumnMapping;
  /** Index of the first line and of the one after the last. */
  from: number;
  to: number;
}

/** The line, or up to four close lines, with the most column names. */
function findHeaderLines(lines: readonly Line[]): Header | null {
  let best: Header | null = null;
  for (let from = 0; from < lines.length; from++) {
    for (let to = from + 1; to <= Math.min(from + 4, lines.length); to++) {
      const [last, before] = [lines[to - 1]!, lines[to - 2]];
      if (to - 1 > from && before && (last.page !== before.page || last.y - before.y > last.h * 2.5)) break;
      // Column names have no figures in them.
      if (/\d{3}/.test(textOf(last))) break;
      const cells = stack(lines.slice(from, to));
      const map = guessColumns(cells.map((c) => c.text));
      if (isUsable(map) && Object.keys(map).length > Object.keys(best?.map ?? {}).length)
        best = { cells, map, from, to };
    }
  }
  return best;
}

/** The column a piece of text belongs to: the header it overlaps most, or else the closest one. */
function columnAt(header: readonly Cell[], x: number, end: number): number {
  let best = 0;
  let score = -Infinity;
  for (const [i, h] of header.entries()) {
    const overlap = Math.min(end, h.end) - Math.max(x, h.x);
    if (overlap > score) [best, score] = [i, overlap];
  }
  return best;
}

/** A line's text by column. */
function split(line: Line, header: readonly Cell[]): string[] {
  const row = header.map(() => '');
  const put = (at: number, text: string) => (row[at] = row[at] ? `${row[at]} ${text}` : text);
  for (const c of line.cells) {
    // Two columns printed close together look like one cell.
    const spans = header.filter((h) => Math.min(c.end, h.end) > Math.max(c.x, h.x)).length > 1;
    if (spans) for (const w of c.words) put(columnAt(header, w.x, w.x + w.w), w.text);
    else put(columnAt(header, c.x, c.end), c.text);
  }
  return row;
}

const DATE = /^(?:\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}|\d{1,2}[ -][a-z]{3,9}[ -]\d{2,4})\b/i;
const FIGURE = /\d/;

/**
 * Rebuilds the table of a PDF statement from where its words sit, header first. Each date starts a row, and the
 * text around it belongs to it up to the widest gap before the next date, so descriptions can wrap above or below.
 * Null when no line looks like a statement's column names.
 */
export function tableFromWords(words: readonly Word[]): Table | null {
  const all = linesOf(words);
  const found = findHeaderLines(all);
  if (!found) return null;
  const { cells: header, map } = found;
  const titles = new Set(all.slice(found.from, found.to).map(textOf));
  const lines = all
    .slice(found.to)
    .filter((l) => !titles.has(textOf(l)))
    .map((l) => ({ ...l, row: split(l, header) }));

  const isStart = (l: (typeof lines)[number]) => DATE.test(l.row[map.date!] ?? '');
  const starts = lines.flatMap((l, i) => (isStart(l) ? [i] : []));
  /** The space above line `i`. */
  const gap = (i: number) => {
    const [a, b] = [lines[i - 1], lines[i]];
    return !a || !b || a.page !== b.page ? Infinity : b.y - a.y;
  };
  const figures = (['out', 'in', 'fee', 'balance'] as const).flatMap((f) => (map[f] === undefined ? [] : [map[f]]));

  /** The first line of each row: after the widest gap since the last date. When equal, text belongs to the row above. */
  const tops = starts.map((start, n) => {
    const floor = n ? starts[n - 1]! + 1 : 0;
    let top = start;
    for (let i = start - 1; i >= floor && gap(i + 1) !== Infinity; i--) {
      if (!n && gap(i + 1) > lines[i]!.h * 2.5) break;
      if (!n) top = i;
      else if (gap(i) > gap(top) * 1.1) top = i;
    }
    return top;
  });

  const table: Table = [header.map((c) => c.text)];
  for (const [n, start] of starts.entries()) {
    const anchor = lines[start]!;
    const row = header.map(() => '');
    const block: typeof lines = [];
    for (let i = tops[n]!; i < (tops[n + 1] ?? lines.length); i++) {
      // Page footers sit further away.
      if (i > start && gap(i) > lines[i]!.h * 3) break;
      block.push(lines[i]!);
    }
    // Figures sit level with the date. The ones on another line are a total below the table.
    const level = (l: Line) => Math.abs(l.y - anchor.y);
    const reach = anchor.h * 1.6;
    const total = block.findIndex(
      (l) => l.y > anchor.y && level(l) > reach && figures.some((f) => FIGURE.test(l.row[f]!)),
    );
    for (const l of total < 0 ? block : block.slice(0, total)) {
      for (const [i, text] of l.row.entries()) {
        if (!text || (figures.includes(i) && (level(l) > reach || row[i]))) continue;
        row[i] = row[i] ? `${row[i]} ${text}` : text;
      }
    }
    table.push(row);
  }
  return table;
}
