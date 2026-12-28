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
  // Real columns instead of JSON (docs/05 §3). Every row is copied across, deleted ones included, in the order it was
  // added. A payment always has an account, so one whose account is missing gets a deleted stand-in; its category is
  // left empty when that is missing.
  `
  ALTER TABLE accounts RENAME TO old_accounts;
  ALTER TABLE categories RENAME TO old_categories;
  ALTER TABLE transactions RENAME TO old_transactions;

  CREATE TABLE accounts (
    id TEXT PRIMARY KEY NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('mobile_money', 'bank', 'card', 'cash')),
    name TEXT NOT NULL,
    provider TEXT,
    number_last TEXT,
    currency TEXT NOT NULL DEFAULT 'RWF',
    opening_balance INTEGER NOT NULL DEFAULT 0,
    opening_date TEXT,
    include_in_total INTEGER NOT NULL DEFAULT 1 CHECK (include_in_total IN (0, 1)),
    linked_account_id TEXT REFERENCES accounts (id),
    last_reported_balance INTEGER,
    last_reported_at TEXT,
    archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT,
    updated_at TEXT,
    deleted_at TEXT,
    version INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE categories (
    id TEXT PRIMARY KEY NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
    name TEXT NOT NULL,
    icon TEXT,
    is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    -- The name in lower case. SQLite's own lower() only knows A to Z.
    search TEXT NOT NULL DEFAULT '',
    created_at TEXT,
    updated_at TEXT,
    deleted_at TEXT,
    version INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE transactions (
    id TEXT PRIMARY KEY NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts (id),
    kind TEXT NOT NULL CHECK (kind IN ('in', 'out')),
    amount INTEGER NOT NULL CHECK (amount > 0),
    fee INTEGER NOT NULL DEFAULT 0 CHECK (fee >= 0),
    currency TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending_review', 'confirmed')),
    source TEXT NOT NULL DEFAULT 'manual',
    category_id TEXT REFERENCES categories (id),
    contact_id TEXT,
    project_id TEXT,
    counterparty_text TEXT,
    note TEXT,
    reference TEXT,
    balance_after INTEGER,
    source_hash TEXT,
    transfer_group_id TEXT,
    split_parent_id TEXT,
    has_parts INTEGER NOT NULL DEFAULT 0 CHECK (has_parts IN (0, 1)),
    import_id TEXT,
    rule_id TEXT,
    merged_into_id TEXT,
    -- What Activity's search looks in, in lower case.
    search TEXT NOT NULL DEFAULT '',
    created_at TEXT,
    updated_at TEXT,
    deleted_at TEXT,
    version INTEGER NOT NULL DEFAULT 1
  );
  -- Changes for optional sync. Always empty in v1.
  CREATE TABLE sync_outbox (
    id TEXT PRIMARY KEY NOT NULL,
    entity_table TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    op TEXT NOT NULL CHECK (op IN ('upsert', 'delete')),
    payload_json TEXT NOT NULL,
    base_version INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT
  );

  INSERT INTO accounts (id, type, name, provider, number_last, currency, opening_balance, opening_date,
    include_in_total, linked_account_id, last_reported_balance, last_reported_at, archived, sort_order,
    created_at, updated_at, deleted_at, version)
  SELECT id, COALESCE(json ->> '$.type', 'cash'), COALESCE(json ->> '$.name', ''), json ->> '$.provider',
    json ->> '$.number_last', COALESCE(json ->> '$.currency', 'RWF'), COALESCE(json ->> '$.opening_balance', 0),
    json ->> '$.opening_date', COALESCE(json ->> '$.include_in_total', 1),
    (SELECT l.id FROM old_accounts l WHERE l.id = a.json ->> '$.linked_account_id'),
    json ->> '$.last_reported_balance', json ->> '$.last_reported_at', COALESCE(json ->> '$.archived', 0), sort_order,
    json ->> '$.created_at', json ->> '$.updated_at', deleted_at, COALESCE(json ->> '$.version', 1)
  FROM old_accounts a ORDER BY a.rowid;
  INSERT INTO accounts (id, type, name, currency, deleted_at)
  SELECT account_id, 'cash', 'Deleted account', COALESCE(MAX(json ->> '$.currency'), 'RWF'), MAX(occurred_at)
  FROM old_transactions WHERE account_id NOT IN (SELECT id FROM accounts) GROUP BY account_id;

  INSERT INTO categories (id, direction, name, icon, is_system, sort_order, search, created_at, updated_at, deleted_at,
    version)
  SELECT id, direction, COALESCE(json ->> '$.name', name), json ->> '$.icon', COALESCE(json ->> '$.is_system', 0),
    sort_order, name, json ->> '$.created_at', json ->> '$.updated_at', deleted_at, COALESCE(json ->> '$.version', 1)
  FROM old_categories ORDER BY rowid;

  INSERT INTO transactions (id, account_id, kind, amount, fee, currency, occurred_at, status, source, category_id,
    contact_id, project_id, counterparty_text, note, reference, balance_after, source_hash, transfer_group_id,
    split_parent_id, has_parts, import_id, rule_id, merged_into_id, search, created_at, updated_at, deleted_at, version)
  SELECT t.id, t.account_id, t.kind, t.json ->> '$.amount', COALESCE(t.json ->> '$.fee', 0),
    COALESCE(t.json ->> '$.currency', a.currency), t.occurred_at, t.status, t.source, c.id,
    t.json ->> '$.contact_id', t.json ->> '$.project_id', t.json ->> '$.counterparty_text', t.json ->> '$.note',
    t.json ->> '$.reference', t.json ->> '$.balance_after',
    -- One message is saved once. Should a book hold it twice, both payments stay and the first keeps the mark.
    CASE WHEN t.deleted_at IS NOT NULL OR t.split_parent_id IS NOT NULL OR ROW_NUMBER() OVER (
      PARTITION BY t.account_id, t.json ->> '$.source_hash', t.deleted_at IS NULL AND t.split_parent_id IS NULL
      ORDER BY t.rowid
    ) = 1 THEN t.json ->> '$.source_hash' END,
    t.transfer_group_id, t.split_parent_id, COALESCE(t.json ->> '$.has_parts', 0), t.json ->> '$.import_id',
    t.json ->> '$.rule_id', t.json ->> '$.merged_into_id', t.search, t.json ->> '$.created_at',
    t.json ->> '$.updated_at', t.deleted_at, COALESCE(t.json ->> '$.version', 1)
  FROM old_transactions t JOIN accounts a ON a.id = t.account_id LEFT JOIN categories c ON c.id = t.category_id
  ORDER BY t.rowid;

  DROP TABLE old_transactions;
  DROP TABLE old_categories;
  DROP TABLE old_accounts;

  CREATE INDEX transactions_time ON transactions (occurred_at DESC);
  -- Holds everything a balance is added up from, so it never reads the rows themselves.
  CREATE INDEX transactions_balance ON transactions
    (account_id, deleted_at, split_parent_id, status, kind, amount, fee);
  CREATE INDEX transactions_group ON transactions (transfer_group_id) WHERE transfer_group_id IS NOT NULL;
  CREATE INDEX transactions_parent ON transactions (split_parent_id) WHERE split_parent_id IS NOT NULL;
  -- Not unique: a statement can list a payment and its fee under one reference.
  CREATE INDEX transactions_reference ON transactions (upper(reference)) WHERE reference IS NOT NULL;
  -- Split parts carry their parent's mark.
  CREATE UNIQUE INDEX transactions_message ON transactions (source_hash, account_id)
    WHERE source_hash IS NOT NULL AND deleted_at IS NULL AND split_parent_id IS NULL;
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
