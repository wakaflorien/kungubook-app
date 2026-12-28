import { addDefaultCategories } from './categories';
import { migrate, type SqlDriver, type SqlValue } from './driver';

export type LedgerTable = 'accounts' | 'categories' | 'transactions';

/** Every row carries these, plus its own fields. `version` goes up on each change. */
export interface StoredRow {
  id: string;
  version?: number;
  updated_at?: string;
  deleted_at?: string | null;
  [field: string]: unknown;
}

/**
 * How a column's empty value is written and read.
 * - `required`: never empty. A missing value keeps what is saved, or takes the column's default on a new row.
 * - `flag`: a required true or false, saved as 1 or 0.
 * - `nullable`: null when empty.
 * - `optional`: null in the table, left out of the row.
 */
type ColumnType = 'required' | 'flag' | 'nullable' | 'optional';

const META = {
  created_at: 'optional',
  updated_at: 'optional',
  deleted_at: 'nullable',
  version: 'required',
} as const;

/** The columns of each table. A field that isn't here isn't saved. */
const COLUMNS: Record<LedgerTable, Record<string, ColumnType>> = {
  accounts: {
    id: 'required',
    type: 'required',
    name: 'required',
    provider: 'optional',
    number_last: 'optional',
    currency: 'required',
    opening_balance: 'required',
    opening_date: 'optional',
    include_in_total: 'flag',
    linked_account_id: 'nullable',
    last_reported_balance: 'nullable',
    last_reported_at: 'nullable',
    archived: 'flag',
    sort_order: 'required',
    ...META,
  },
  categories: {
    id: 'required',
    direction: 'required',
    name: 'required',
    icon: 'optional',
    is_system: 'flag',
    sort_order: 'required',
    ...META,
  },
  transactions: {
    id: 'required',
    account_id: 'required',
    kind: 'required',
    amount: 'required',
    fee: 'required',
    currency: 'required',
    occurred_at: 'required',
    status: 'required',
    source: 'required',
    category_id: 'nullable',
    contact_id: 'nullable',
    project_id: 'nullable',
    counterparty_text: 'optional',
    note: 'optional',
    reference: 'optional',
    balance_after: 'nullable',
    source_hash: 'nullable',
    transfer_group_id: 'nullable',
    split_parent_id: 'nullable',
    has_parts: 'flag',
    import_id: 'nullable',
    rule_id: 'nullable',
    merged_into_id: 'nullable',
    ...META,
  },
};

/** The text search looks in, in lower case. */
function searchText(table: LedgerTable, row: StoredRow): Record<string, string> {
  if (table === 'accounts') return {};
  const parts = table === 'categories' ? [row.name] : [row.counterparty_text, row.note, row.reference, row.amount];
  return {
    search: parts
      .filter((v) => v !== undefined && v !== null && v !== '')
      .join(' ')
      .toLowerCase(),
  };
}

function toColumns(table: LedgerTable, row: StoredRow): Record<string, SqlValue> {
  const out: Record<string, SqlValue> = {};
  for (const [name, type] of Object.entries(COLUMNS[table])) {
    const v = row[name] as SqlValue | boolean | undefined;
    if (typeof v === 'boolean') out[name] = v ? 1 : 0;
    else if (v !== undefined && v !== null) out[name] = v;
    else if (type === 'nullable' || type === 'optional') out[name] = null;
  }
  return { ...out, ...searchText(table, row) };
}

/** A row as the app uses it. Extra columns in `raw`, such as a sum in the same query, are left out. */
export function fromColumns<T>(table: LedgerTable, raw: object): T {
  const out: Record<string, unknown> = {};
  for (const [name, type] of Object.entries(COLUMNS[table])) {
    const v = (raw as Record<string, unknown>)[name] ?? null;
    if (type === 'flag') out[name] = v === 1;
    else if (v !== null || type === 'nullable') out[name] = v;
  }
  return out as T;
}

export interface LocalStoreOptions {
  now?: () => Date;
}

/**
 * The ledger on this phone, the only copy there is.
 * Writes are serialized through one lock and wrapped in a transaction; listeners hear about every write.
 */
export function createLocalStore(driver: SqlDriver, options: LocalStoreOptions = {}) {
  const now = () => (options.now ?? (() => new Date()))().toISOString();
  const listeners = new Set<() => void>();
  let queue: Promise<unknown> = Promise.resolve();
  let ready: Promise<void> | null = null;

  const init = () =>
    (ready ??= migrate(driver)
      .then(() => addDefaultCategories(driver, now()))
      .catch((e: unknown) => {
        ready = null; // The next read or write tries again.
        throw e;
      }));

  /** Runs `fn` alone, inside one SQLite transaction, then tells listeners (unless `notify` is false). */
  function write<T>(fn: () => Promise<T>, notify = true): Promise<T> {
    const run = async () => {
      await init();
      await driver.exec('BEGIN');
      try {
        const result = await fn();
        await driver.exec('COMMIT');
        return result;
      } catch (e) {
        await driver.exec('ROLLBACK');
        throw e;
      }
    };
    const next = queue.then(run, run);
    queue = next.catch(() => undefined);
    return next.then((r) => {
      if (notify) listeners.forEach((l) => l());
      return r;
    });
  }

  async function read<T>(sql: string, params?: readonly SqlValue[]) {
    await init();
    return driver.all<T>(sql, params);
  }

  async function getRow<T extends StoredRow>(table: LedgerTable, id: string): Promise<T | null> {
    await init();
    const r = await driver.get<object>(`SELECT * FROM ${table} WHERE id = ?`, [id]);
    return r ? fromColumns<T>(table, r) : null;
  }

  /** Adds the row, or changes the saved one with the same id. Must run inside `write`. */
  async function putRow(table: LedgerTable, row: StoredRow) {
    const cols = toColumns(table, row);
    const names = Object.keys(cols);
    await driver.run(
      `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})
       ON CONFLICT (id) DO UPDATE SET ${names.map((n) => `${n} = excluded.${n}`).join(', ')}`,
      Object.values(cols),
    );
  }

  return {
    driver,
    init,
    write,
    read,
    getRow,
    putRow,
    now,

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    async getMeta(key: string) {
      await init();
      return (await driver.get<{ value: string }>('SELECT value FROM meta WHERE key = ?', [key]))?.value ?? null;
    },
    async setMeta(key: string, value: string) {
      await driver.run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [key, value]);
    },

    /** After the database file was deleted (the book was erased): run the migrations again on next use. */
    reset() {
      ready = null;
      queue = Promise.resolve();
    },
  };
}

export type LocalStore = ReturnType<typeof createLocalStore>;
