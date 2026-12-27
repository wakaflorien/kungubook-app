import type { Table } from './types';

/** The separator that splits the first lines most often, outside quotes. */
function separator(text: string): string {
  const sample = text.slice(0, 5_000).replace(/"[^"]*"/g, '');
  const count = (s: string) => sample.split(s).length;
  return [',', ';', '\t', '|'].reduce((best, s) => (count(s) > count(best) ? s : best));
}

/** Reads CSV text: quoted cells, doubled quotes, line breaks in cells, and comma, semicolon, tab or bar separators. */
export function readCsv(input: string): Table {
  const text = input.replace(/^\uFEFF/, '');
  const sep = separator(text);
  const rows: Table = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += c;
        i++;
      } else quoted = false;
    } else if (c === '"' && !cell.trim()) quoted = true;
    else if (c === sep) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  endRow();
  return rows;
}
