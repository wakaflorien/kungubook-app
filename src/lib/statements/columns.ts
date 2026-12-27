import type { ColumnMapping, StatementField, Table } from './types';

/** Header words, most specific first, in English and French. */
const NAMES: Record<StatementField, RegExp[]> = {
  date: [
    /^(?:transaction|trans|txn|posting|booking|operation) ?(?:date|time)/,
    /^date(?: ?(?:and|&|\/)? ?time| op.*)?$/,
    /date/,
  ],
  description: [
    /description|narrat|particular|libelle|designation/,
    /detail|remark|motif/,
    /counterpart|beneficiar|payee|merchant|^(?:to|from|name)\b/,
    /message|note|\btype\b/,
  ],
  out: [/money out|paid out|withdraw|debit|sorties?\b/, /^(?:out|dr)$/],
  in: [/money in|paid in|deposit|credit|entrees?\b/, /^(?:in|cr)$/],
  reference: [/reference|\bref\b/, /(?:transaction|trans|txn|tx|receipt|ft) ?(?:id|no|number)\b/, /cheque|\bid\b/],
  fee: [/\bfees?\b|charge|commission|frais/],
  balance: [/balance|solde/],
};
const AMOUNT = /amount|montant|\bvalue\b(?! date)/;

const fold = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[._:()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Which column looks like which field, from the header names. Each column is used once, except one signed amount. */
export function guessColumns(header: readonly string[]): ColumnMapping {
  const cells = header.map(fold);
  const map: ColumnMapping = {};
  const used = new Set<number>();
  // Fees and balances first: "Balance after debit" isn't the money-out column.
  for (const field of ['balance', 'fee', 'date', 'out', 'in', 'reference', 'description'] as const) {
    for (const name of NAMES[field]) {
      const at = cells.findIndex((c, i) => !used.has(i) && c.length <= 40 && name.test(c));
      if (at < 0) continue;
      map[field] = at;
      used.add(at);
      break;
    }
  }
  if (map.out === undefined || map.in === undefined) {
    const amount = cells.findIndex((c, i) => !used.has(i) && AMOUNT.test(c));
    if (amount >= 0) {
      map.out = amount;
      map.in = amount;
    }
  }
  return map;
}

export const isUsable = (m: ColumnMapping) => m.date !== undefined && (m.out !== undefined || m.in !== undefined);

/** The row with the column names. Statements often start with the bank's address and the account's details. */
export function findHeader(table: Table): number {
  let best = 0;
  let most = 0;
  for (const [i, row] of table.slice(0, 60).entries()) {
    const map = guessColumns(row);
    if (!isUsable(map)) continue;
    const found = Object.keys(map).length;
    if (found > most) [best, most] = [i, found];
  }
  return best;
}
