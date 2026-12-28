import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { findHeader, guessColumns, readCsv, readRows, readXlsx, tableFromWords, type Table, type Word } from './index';

const RWF = { currency: 'RWF', accountId: 'a1' };
const read = (table: Table, ctx = RWF) => {
  const at = findHeader(table);
  return readRows(table, at, guessColumns(table[at]!), ctx);
};

// Layouts here are made up from common statement columns; no bank has confirmed them.
const BANK = `BANK OF KIGALI,,,,,
Account,100000005521,,,,
,,,,,
Date,Description,Reference,Debit,Credit,Balance
01/11/2026,Opening balance,,,,"100,000"
15/11/2026,"SIMBA SUPERMARKET, KIGALI",FT001,"18,500",,"81,500"
16/11/2026,INYANGE INDUSTRIES,FT002,,"650,000.00","731,500"
,Total,,"18,500","650,000",
`;

describe('CSV', () => {
  it('finds the table under the bank details, and leaves out balances and totals', () => {
    const { rows, unreadable } = read(readCsv(BANK));
    expect(rows).toMatchObject([
      {
        kind: 'out',
        amount: 18_500,
        occurred_at: '2026-11-15T10:00:00.000Z',
        description: 'SIMBA SUPERMARKET, KIGALI',
        reference: 'FT001',
        balance_after: 81_500,
      },
      { kind: 'in', amount: 650_000, reference: 'FT002' },
    ]);
    expect(unreadable).toBe(1);
  });

  it('reads semicolons, quoted line breaks and a byte order mark', () => {
    expect(readCsv('\uFEFFDate;Details;Out\r\n2026-11-15;"a ""b""\nc";5\r\n')).toEqual([
      ['Date', 'Details', 'Out'],
      ['2026-11-15', 'a "b"\nc', '5'],
    ]);
  });

  it('takes the direction from the sign, the balance or a type column when there is one amount column', () => {
    const signed = read(readCsv('Date,Details,Amount\n15/11/2026,Lunch,-4500\n16/11/2026,Salary,650000'));
    expect(signed.rows.map((r) => r.kind)).toEqual(['out', 'in']);
    const typed = read(readCsv('Date,Type,Amount\n15/11/2026,Debit,4500\n16/11/2026,Credit,650000'));
    expect(typed.rows.map((r) => r.kind)).toEqual(['out', 'in']);
    const balance = read(
      readCsv('Date,Details,Amount,Balance\n15/11/2026,A,500,9500\n16/11/2026,B,500,9000\n17/11/2026,C,200,9200'),
    );
    // Nothing says which way the first one went, so it isn't imported.
    expect(balance.rows.map((r) => [r.description, r.kind])).toEqual([
      ['B', 'out'],
      ['C', 'in'],
    ]);
    expect(balance.unreadable).toBe(1);
  });

  it('never guesses a direction', () => {
    const { rows, unreadable } = read(readCsv('Date,Details,Amount\n15/11/2026,Lunch,4500'));
    expect(rows).toEqual([]);
    expect(unreadable).toBe(1);
  });

  it('notices dates with the month first, and afternoon times', () => {
    const { rows } = read(readCsv('Date,Details,Out\n11/02/2026 2:05 PM,A,5\n11/15/2026 9:00 AM,B,5'));
    expect(rows.map((r) => r.occurred_at)).toEqual(['2026-11-02T12:05:00.000Z', '2026-11-15T07:00:00.000Z']);
  });

  it('keeps identical rows apart, and gives a row the same hash every time', () => {
    const table = readCsv('Date,Details,Out\n15/11/2026,Bus,500\n15/11/2026,Bus,500');
    const first = read(table).rows.map((r) => r.source_hash);
    expect(new Set(first).size).toBe(2);
    expect(read(table).rows.map((r) => r.source_hash)).toEqual(first);
    expect(read(table, { ...RWF, accountId: 'a2' }).rows[0]!.source_hash).not.toBe(first[0]);
  });

  it('reads 500 rows quickly', () => {
    const lines = Array.from({ length: 500 }, (_, i) => `15/11/2026,Shop ${i},"${i + 1},000",,`);
    const start = performance.now();
    expect(read(readCsv(`Date,Description,Debit,Credit,Balance\n${lines.join('\n')}`)).rows).toHaveLength(500);
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});

describe('column names', () => {
  it('reads English and French', () => {
    expect(
      guessColumns(['Transaction Date', 'Value Date', 'Narration', 'Money Out', 'Money In', 'Ref', 'Balance']),
    ).toEqual({ date: 0, description: 2, out: 3, in: 4, reference: 5, balance: 6 });
    expect(guessColumns(['Date', 'Libellé', 'Débit', 'Crédit', 'Solde', 'Frais'])).toEqual({
      date: 0,
      description: 1,
      out: 2,
      in: 3,
      balance: 4,
      fee: 5,
    });
  });
});

describe('Excel', () => {
  const sheet = (rows: string) => `<?xml version="1.0"?><worksheet><sheetData>${rows}</sheetData></worksheet>`;
  const file = zipSync({
    'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="A" sheetId="1" r:id="rId7"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships><Relationship Id="rId7" Target="worksheets/data.xml"/></Relationships>',
    ),
    'xl/sharedStrings.xml': strToU8(
      '<sst><si><t>Date</t></si><si><r><t>Det</t></r><r><t>ails &amp; more</t></r></si></sst>',
    ),
    'xl/styles.xml': strToU8('<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>'),
    'xl/worksheets/data.xml': strToU8(
      sheet(
        `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>Debit</t></is></c></row>
         <row r="2"><c r="A2" s="1"><v>46341</v></c><c r="B2" t="str"><v>Simba</v></c><c r="C2"/><c r="D2"><v>1.85E4</v></c></row>`,
      ),
    ),
  });

  it('reads shared text, dates stored as numbers, and gaps between cells', () => {
    expect(readXlsx(file)).toEqual([
      ['Date', 'Details & more', '', 'Debit'],
      ['2026-11-15', 'Simba', '', '18500'],
    ]);
    expect(read(readXlsx(file)).rows).toMatchObject([{ kind: 'out', amount: 18_500 }]);
  });

  it('refuses a file that is not one', () => {
    expect(() => readXlsx(strToU8('hello'))).toThrow();
  });
});

describe('PDF', () => {
  const at = (page: number, y: number, ...cells: [number, string][]): Word[] =>
    cells.flatMap(([x, text]) => {
      let left = x;
      return text.split(' ').map((w) => {
        const word = { text: w, x: left, y, w: w.length * 0.008, h: 0.01, page };
        left += word.w + 0.004;
        return word;
      });
    });
  const header: [number, string][] = [
    [0.05, 'Date'],
    [0.2, 'Description'],
    [0.6, 'Money out'],
    [0.75, 'Money in'],
    [0.9, 'Balance'],
  ];

  it('rebuilds the columns, joins wrapped text and skips repeated headers', () => {
    const table = tableFromWords([
      ...at(0, 0.05, [0.05, 'MTN MoMo statement']),
      ...at(0, 0.1, ...header),
      ...at(0, 0.13, [0.05, '15/11/2026'], [0.2, 'Payment to SIMBA'], [0.62, '18,500'], [0.9, '81,500']),
      ...at(0, 0.145, [0.2, 'SUPERMARKET']),
      ...at(1, 0.1, ...header),
      ...at(1, 0.13, [0.05, '16/11/2026'], [0.2, 'ALINE UMUTONI'], [0.77, '30,000'], [0.89, '111,500']),
      ...at(1, 0.95, [0.45, 'Page 2 of 2']),
    ]);
    expect(table?.slice(0, 3)).toEqual([
      ['Date', 'Description', 'Money out', 'Money in', 'Balance'],
      ['15/11/2026', 'Payment to SIMBA SUPERMARKET', '18,500', '', '81,500'],
      ['16/11/2026', 'ALINE UMUTONI', '', '30,000', '111,500'],
    ]);
  });

  it('ignores page footers', () => {
    const table = tableFromWords([
      ...at(0, 0.1, ...header),
      ...at(0, 0.13, [0.05, '15/11/2026'], [0.2, 'Lunch'], [0.62, '4,500'], [0.9, '81,500']),
      ...at(0, 0.95, [0.45, 'Page 1 of 1']),
    ])!;
    expect(read(table)).toMatchObject({ rows: [{ amount: 4_500 }], unreadable: 0 });
  });

  it('says so when there is no table', () => {
    expect(tableFromWords(at(0, 0.1, [0.1, 'Dear customer']))).toBeNull();
    expect(tableFromWords([])).toBeNull();
  });
});
