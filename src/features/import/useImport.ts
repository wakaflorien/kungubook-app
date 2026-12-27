import { create } from 'zustand';
import { repos } from '../../config/data';
import type { Acct, CheckedRow } from '../../db/repositories';
import { findHeader, guessColumns, readRows, type ColumnMapping, type Table } from '../../lib/statements';

/** The import in progress (screens 16 → 17 → 18). Held in memory only: the file and its rows are never stored. */
interface ImportState {
  fileName: string;
  table: Table | null;
  header: number;
  map: ColumnMapping;
  /** Where the same kind of file went last time. */
  lastAccountId?: string;
  account: Acct | null;
  rows: CheckedRow[];
  unreadable: number;
}

const EMPTY: ImportState = {
  fileName: '',
  table: null,
  header: 0,
  map: {},
  lastAccountId: undefined,
  account: null,
  rows: [],
  unreadable: 0,
};

export const useImport = create<ImportState>()(() => EMPTY);
export const clearImport = () => useImport.setState(EMPTY);

/** Starts from the columns and account chosen for the same kind of file last time, or from the column names. */
export async function openTable(fileName: string, table: Table) {
  const header = findHeader(table);
  const names = table[header] ?? [];
  const last = await repos.statementColumns.get(names);
  useImport.setState({
    ...EMPTY,
    fileName,
    table,
    header,
    map: last?.map ?? guessColumns(names),
    lastAccountId: last?.account_id,
  });
}

/** Reads the rows with the chosen columns and compares them with the account. */
export async function checkImport(account: Acct) {
  const { table, header, map } = useImport.getState();
  if (!table) return 0;
  const { rows, unreadable } = readRows(table, header, map, {
    currency: account.currency ?? 'RWF',
    accountId: account.id,
  });
  useImport.setState({ account, unreadable, rows: await repos.transactions.checkRows(account.id, rows) });
  return rows.length;
}

/** Saves the rows shown in the preview, and remembers the columns and account for next time. */
export async function saveImport() {
  const { account, rows, table, header, map } = useImport.getState();
  if (!account || !table) return;
  // Checked again: a message may have been recorded while the preview was open.
  const checked = await repos.transactions.checkRows(account.id, rows);
  await repos.transactions.importRows(account.id, checked);
  await repos.statementColumns.remember(table[header] ?? [], map, account.id);
  useImport.setState({ rows: checked });
}

export function countRows(rows: readonly CheckedRow[]) {
  const count = (state: CheckedRow['state']) => rows.filter((r) => r.state === state).length;
  return { new: count('new'), recorded: count('recorded'), review: count('review') };
}
