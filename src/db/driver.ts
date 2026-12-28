/** Values SQLite can bind. */
export type SqlValue = string | number | null;

/**
 * The few SQLite calls the repositories need. The app uses expo-sqlite (src/platform/db.ts);
 * tests use Node's built-in `node:sqlite` (src/db/testing.ts), so the same SQL runs in both.
 */
export interface SqlDriver {
  exec(sql: string): Promise<void>;
  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  get<T>(sql: string, params?: readonly SqlValue[]): Promise<T | null>;
  run(sql: string, params?: readonly SqlValue[]): Promise<void>;
}

/** Schema changes, applied in order and tracked with `PRAGMA user_version`. Never edit a shipped step. */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY NOT NULL,
    json TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT
  );
  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY NOT NULL,
    json TEXT NOT NULL,
    direction TEXT NOT NULL,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT
  );
  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY NOT NULL,
    json TEXT NOT NULL,
    account_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    status TEXT NOT NULL,
    source TEXT NOT NULL,
    category_id TEXT,
    occurred_at TEXT NOT NULL,
    transfer_group_id TEXT,
    split_parent_id TEXT,
    search TEXT NOT NULL DEFAULT '',
    deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS transactions_time ON transactions (occurred_at DESC);
  CREATE INDEX IF NOT EXISTS transactions_group ON transactions (transfer_group_id);
  CREATE INDEX IF NOT EXISTS transactions_parent ON transactions (split_parent_id);
  -- Local changes waiting for /sync/push. One pending entry per row; a row can also have entries in flight.
  CREATE TABLE IF NOT EXISTS outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    tbl TEXT NOT NULL,
    row_id TEXT NOT NULL,
    op TEXT NOT NULL,
    row TEXT NOT NULL,
    effect TEXT NOT NULL DEFAULT '{}',
    is_new INTEGER NOT NULL DEFAULT 0,
    state TEXT NOT NULL DEFAULT 'pending',
    error TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS outbox_row ON outbox (tbl, row_id);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  -- The losing copy of a last-write-wins conflict, kept for debugging (TRD §4).
  CREATE TABLE IF NOT EXISTS sync_conflicts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tbl TEXT NOT NULL,
    row_id TEXT NOT NULL,
    local TEXT NOT NULL,
    server TEXT NOT NULL,
    at TEXT NOT NULL
  );
  `,
  // The text of pasted messages. Never synced (TRD §5.1): it isn't part of the row, so no push can include it.
  `
  CREATE TABLE IF NOT EXISTS raw_messages (
    txn_id TEXT PRIMARY KEY NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  `,
  // The phone holds the only ledger and works out balances itself (docs/05 §4). Each account keeps the balance it showed:
  // the server's last figure plus the changes still waiting to be sent. What its payments don't explain becomes the
  // opening balance. Every row is already in its own table, so the outbox and the sync log can go.
  `
  UPDATE accounts SET json = json_remove(
    json_set(json, '$.opening_balance', CAST(
      COALESCE(json_extract(json, '$.balance'), json_extract(json, '$.opening_balance'), 0)
      + COALESCE((SELECT SUM(e.value) FROM outbox o, json_each(o.effect) e WHERE e.key = accounts.id), 0)
      - COALESCE((
          SELECT SUM(CASE t.kind
            WHEN 'in' THEN json_extract(t.json, '$.amount')
            ELSE -(json_extract(t.json, '$.amount') + COALESCE(json_extract(t.json, '$.fee'), 0))
          END)
          FROM transactions t
          WHERE t.account_id = accounts.id AND t.deleted_at IS NULL AND t.status != 'pending_review'
            AND t.split_parent_id IS NULL
        ), 0)
    AS INTEGER)),
    '$.balance', '$.balance_base');
  DROP TABLE outbox;
  DROP TABLE sync_conflicts;
  DELETE FROM meta WHERE key LIKE 'sync.%';
  CREATE INDEX IF NOT EXISTS transactions_account ON transactions (account_id);
  `,
];

export async function migrate(driver: SqlDriver) {
  const row = await driver.get<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    await driver.exec('BEGIN');
    try {
      await driver.exec(`${MIGRATIONS[v]} PRAGMA user_version = ${v + 1};`);
      await driver.exec('COMMIT');
    } catch (e) {
      // The ledger stays as it was, and the next try starts from there.
      await driver.exec('ROLLBACK');
      throw e;
    }
  }
}
