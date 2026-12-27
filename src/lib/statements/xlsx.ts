import { strFromU8, unzipSync } from 'fflate';
import type { Table } from './types';

/** More than any real statement; stops a small file that unpacks to gigabytes. */
const MAX_PART = 60 * 1024 * 1024;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex?: string, dec?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

function each(xml: string, tag: string, visit: (open: string, body: string) => void) {
  const re = new RegExp(`<((?:\\w+:)?${tag})(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</\\1>)`, 'g');
  for (let m = re.exec(xml); m; m = re.exec(xml)) visit(m[2] ?? '', m[3] ?? '');
}

/** All the text in a cell or shared string, without phonetic hints. */
function textOf(xml: string): string {
  let s = '';
  each(xml.replace(/<rPh[\s\S]*?<\/rPh>/g, ''), 't', (_, body) => (s += decode(body)));
  return s;
}

/** "C7" → 2. */
function columnOf(ref: string): number {
  let n = 0;
  for (const c of ref.replace(/[^A-Z]/g, '')) n = n * 26 + c.charCodeAt(0) - 64;
  return n - 1;
}

/** Which cell styles show a date. Excel stores dates as numbers, so the style is the only sign. */
function dateStyles(xml: string): boolean[] {
  const custom = new Map<string, string>();
  each(xml, 'numFmt', (open) => custom.set(attr(open, 'numFmtId') ?? '', decode(attr(open, 'formatCode') ?? '')));
  const styles: boolean[] = [];
  each(xml, 'cellXfs', (_, body) =>
    each(body, 'xf', (open) => {
      const id = attr(open, 'numFmtId') ?? '0';
      const code = custom.get(id)?.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
      styles.push(code !== undefined ? /[dy]/i.test(code) : (+id >= 14 && +id <= 17) || +id === 22);
    }),
  );
  return styles;
}

/** 46341.5 → "2026-11-15 12:00:00". Older Mac files count from 1904. */
function serialDate(serial: number, from1904: boolean): string {
  const days = serial - (from1904 ? 24_107 : 25_569);
  const iso = new Date(Math.round(days * 86_400) * 1000).toISOString();
  return Number.isInteger(serial) ? iso.slice(0, 10) : iso.slice(0, 19).replace('T', ' ');
}

/** Reads the first visible sheet of an .xlsx file. Throws when it isn't one. */
export function readXlsx(bytes: Uint8Array): Table {
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (!/^xl\/(?:workbook|sharedStrings|styles|worksheets\/[^/]+|_rels\/workbook)\.xml(?:\.rels)?$/.test(f.name))
        return false;
      if (f.originalSize > MAX_PART) throw new Error('This file is too large');
      return true;
    },
  });
  const part = (name: string) => (files[name] ? strFromU8(files[name]) : '');
  const workbook = part('xl/workbook.xml');

  const sheets: string[] = [];
  each(workbook, 'sheet', (open) => {
    if (!attr(open, 'state') || attr(open, 'state') === 'visible') sheets.push(attr(open, 'r:id') ?? '');
  });
  let path = 'xl/worksheets/sheet1.xml';
  each(part('xl/_rels/workbook.xml.rels'), 'Relationship', (open) => {
    if (attr(open, 'Id') === sheets[0]) path = `xl/${(attr(open, 'Target') ?? '').replace(/^\/?(?:xl\/)?/, '')}`;
  });
  if (!files[path]) throw new Error('No sheet in this file');

  const strings: string[] = [];
  each(part('xl/sharedStrings.xml'), 'si', (_, body) => strings.push(textOf(body)));
  const isDate = dateStyles(part('xl/styles.xml'));
  const from1904 = /date1904="(?:1|true)"/.test(workbook);

  const rows: Table = [];
  each(part(path), 'row', (_, body) => {
    const row: string[] = [];
    each(body, 'c', (open, cell) => {
      const ref = attr(open, 'r');
      const at = ref ? columnOf(ref) : row.length;
      const type = attr(open, 't');
      const raw = decode(/<(?:\w+:)?v[^>]*>([\s\S]*?)<\//.exec(cell)?.[1] ?? '');
      let value = raw;
      if (type === 's') value = strings[Number(raw)] ?? '';
      else if (type === 'inlineStr') value = textOf(cell);
      else if (!type || type === 'n') {
        const n = Number(raw);
        if (raw && isDate[Number(attr(open, 's') ?? 0)] && n > 0 && n < 2_958_466) value = serialDate(n, from1904);
        // 1.25E6, and sums stored as 1249.9999999999998.
        else if (raw && Number.isFinite(n) && Math.abs(n) < 1e15) value = String(Number(n.toFixed(4)));
      }
      while (row.length < at) row.push('');
      row[at] = value.trim();
    });
    if (row.some(Boolean)) rows.push(row);
  });
  return rows;
}
