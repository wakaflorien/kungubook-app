import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { minorUnits } from '../money/currency';
import { parseProviderDate } from '../parsers';
import type { ColumnMapping, StatementRow, Table } from './types';

interface Figure {
  /** Minor units, never negative. */
  value: number;
  /** What the cell itself says about the direction. */
  side: 'in' | 'out' | null;
}

/** "1,250,000.00", "(4,500)", "-4500", "RWF 4 500", "4,500 DR". Null when the cell isn't an amount. */
export function readFigure(cell: string | undefined, currency: string): Figure | null {
  let s = (cell ?? '').toUpperCase().replace(/[−–]/g, '-').trim();
  let side: Figure['side'] = null;
  const word = /(?:^|[\d\s)])(DR|CR|DEBIT|CREDIT)\.?$/.exec(s)?.[1];
  if (word) {
    side = word.startsWith('D') ? 'out' : 'in';
    s = s.replace(/(?:DR|CR|DEBIT|CREDIT)\.?$/, '');
  }
  s = s.replace(/\b(?:RWF|FRW|USD|EUR|KES|UGX|TZS|GBP)\b\.?/g, '').trim();
  // "4 500" is one number; "100 499,000" is two columns run together.
  if (/^[-+(]?\s?\d{1,3}(?:[\s']\d{3})+(?:\.\d+)?\s?[-)]?$/.test(s)) s = s.replace(/[\s']/g, '');
  s = s.replace(/^([-+(])\s/, '$1');
  if (/^\(.*\)$/.test(s) || /^-|-$/.test(s)) side = 'out';
  else if (s.startsWith('+')) side = 'in';
  s = s.replace(/^[-+(]+|[-)]+$/g, '');
  if (!/^\d+(?:,\d{3})*(?:\.\d+)?$/.test(s)) return null;
  // Francs have no cents, but some banks print them.
  const value = Math.round(Number(s.replace(/,/g, '')) * 10 ** minorUnits(currency));
  return Number.isSafeInteger(value) ? { value, side } : null;
}

/** Whether a column of 11/15/2026 dates puts the month first. */
function monthFirst(cells: readonly string[]): boolean {
  let day = false;
  let month = false;
  for (const c of cells) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(c);
    if (!m) continue;
    if (Number(m[1]) > 12) day = true;
    if (Number(m[2]) > 12) month = true;
  }
  return month && !day;
}

function readDate(cell: string, swap: boolean): string | null {
  let s = cell.trim().replace(/^(\d{4})\/(\d{2})\/(\d{2})/, '$1-$2-$3');
  if (swap) s = s.replace(/^(\d{1,2})([/.-])(\d{1,2})/, '$3$2$1');
  const iso = parseProviderDate(s);
  const pm = /\b(\d{1,2}):\d{2}(?::\d{2})?\s*([AP])M\b/i.exec(s);
  if (!iso || !pm) return iso;
  const hour = Number(pm[1]);
  const add = /p/i.test(pm[2]!) ? (hour < 12 ? 12 : 0) : hour === 12 ? -12 : 0;
  return new Date(Date.parse(iso) + add * 3_600_000).toISOString();
}

export interface ReadRows {
  /** In the file's order. */
  rows: StatementRow[];
  /** Rows with an amount or a date that couldn't be read as a payment. Totals and page footers count too. */
  unreadable: number;
}

/** Turns the rows under the header into payments. `accountId` keeps the same row in two accounts apart. */
export function readRows(
  table: Table,
  header: number,
  map: ColumnMapping,
  ctx: { currency: string; accountId: string },
): ReadRows {
  const body = table.slice(header + 1);
  const cell = (row: string[], at: number | undefined) => (at === undefined ? '' : (row[at] ?? '').trim());
  const swap = monthFirst(body.map((r) => cell(r, map.date)));
  const oneColumn = map.out !== undefined && map.out === map.in;

  const figures = body.map((r) => readFigure(cell(r, map.balance), ctx.currency));
  /** Where the balance before a row is: the row above (-1) when the file is oldest first, below (1) when newest first. */
  const moved = (i: number, step: -1 | 1) => {
    const [now, before] = [signed(figures[i]), signed(figures[i + step])];
    return now === null || before === null ? null : now - before;
  };
  const fits = (step: -1 | 1) =>
    body.filter((r, i) => {
      const f = readFigure(cell(r, map.out), ctx.currency);
      return !!f?.value && Math.abs(moved(i, step) ?? 0) === f.value;
    }).length;
  const [above, below] = oneColumn ? [fits(-1), fits(1)] : [0, 0];
  /** Which way the balance moved. The row at the end of the file has nothing to compare with. */
  const byBalance = (i: number, amount: number): 'in' | 'out' | null => {
    if (above === below) return null;
    const change = moved(i, above > below ? -1 : 1);
    return change === amount ? 'in' : change === -amount ? 'out' : null;
  };

  const rows: StatementRow[] = [];
  let unreadable = 0;
  const seen = new Map<string, number>();
  for (const [i, r] of body.entries()) {
    const occurred_at = readDate(cell(r, map.date), swap);
    const out = readFigure(cell(r, map.out), ctx.currency);
    const inn = oneColumn ? null : readFigure(cell(r, map.in), ctx.currency);
    const description = cell(r, map.description).replace(/\s+/g, ' ');
    let kind: 'in' | 'out' | null = null;
    let amount = 0;
    if (oneColumn && out?.value) {
      amount = out.value;
      kind = out.side ?? byBalance(i, amount) ?? sideFromWords(r);
      // A column that marks money out with a minus leaves money in without a sign.
      if (!kind && body.some((b) => readFigure(cell(b, map.out), ctx.currency)?.side === 'out')) kind = 'in';
    } else if (out?.value) [kind, amount] = ['out', out.value];
    else if (inn?.value) [kind, amount] = ['in', inn.value];

    if (!occurred_at || !kind) {
      // Opening balances and empty lines aren't payments.
      if (amount || (occurred_at && !/balance|solde/i.test(description) && !figures[i])) unreadable++;
      continue;
    }
    const reference = cell(r, map.reference).replace(/\s+/g, '') || undefined;
    const balance = signed(figures[i]);
    const fee = readFigure(cell(r, map.fee), ctx.currency)?.value ?? 0;
    const key = [ctx.accountId, occurred_at, kind, amount, reference ?? '', description.toLowerCase(), balance].join(
      '|',
    );
    const nth = (seen.get(key) ?? 0) + 1;
    seen.set(key, nth);
    rows.push({
      kind,
      amount,
      fee,
      occurred_at,
      description,
      ...(reference ? { reference } : {}),
      ...(balance !== null ? { balance_after: balance } : {}),
      source_hash: bytesToHex(sha256(utf8ToBytes(`statement|${key}|${nth}`))),
    });
  }
  return { rows, unreadable };
}

/** A balance can be overdrawn. */
const signed = (f: Figure | null | undefined) => (f ? (f.side === 'out' ? -f.value : f.value) : null);

/** A "Type" column: Debit, Credit, DR, CR, IN, OUT. */
function sideFromWords(row: readonly string[]): 'in' | 'out' | null {
  for (const c of row) {
    if (/^(?:dr|debit|out|sent|payment|withdrawal|cash out)$/i.test(c.trim())) return 'out';
    if (/^(?:cr|credit|in|received|deposit|cash in)$/i.test(c.trim())) return 'in';
  }
  return null;
}
