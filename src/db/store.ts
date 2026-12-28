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

/** The indexed columns stored next to each row's JSON. */
function columns(table: LedgerTable, row: StoredRow): Record<string, SqlValue> {
  const deleted_at = row.deleted_at ?? null;
  switch (table) {
    case 'accounts':
      return { sort_order: Number(row.sort_order ?? 0), deleted_at };
    case 'categories':
      return {
        direction: String(row.direction ?? 'out'),
        name: String(row.name ?? '').toLowerCase(),
        sort_order: Number(row.sort_order ?? 0),
        deleted_at,
      };
    case 'transactions':
      return {
        account_id: String(row.account_id),
        kind: String(row.kind),
        status: String(row.status ?? 'confirmed'),
        source: String(row.source ?? 'manual'),
        category_id: (row.category_id as string | null | undefined) ?? null,
        occurred_at: String(row.occurred_at),
        transfer_group_id: (row.transfer_group_id as string | null | undefined) ?? null,
        split_parent_id: (row.split_parent_id as string | null | undefined) ?? null,
        // Text the Activity search looks in (category names are matched through a join).
        search: [row.counterparty_text, row.note, row.reference, row.amount]
          .filter((v) => v !== undefined && v !== null && v !== '')
          .join(' ')
          .toLowerCase(),
        deleted_at,
      };
  }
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
    const r = await driver.get<{ json: string }>(`SELECT json FROM ${table} WHERE id = ?`, [id]);
    return r ? (JSON.parse(r.json) as T) : null;
  }

  async function putRow(table: LedgerTable, row: StoredRow) {
    const cols = columns(table, row);
    const names = ['id', 'json', ...Object.keys(cols)];
    await driver.run(
      `INSERT OR REPLACE INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
      [row.id, JSON.stringify(row), ...Object.values(cols)],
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
