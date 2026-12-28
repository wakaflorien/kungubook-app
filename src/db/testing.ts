/** Test-only driver on Node's built-in SQLite, so repository tests run the real SQL. */
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { MIGRATIONS, type SqlDriver, type SqlValue } from './driver';

export function nodeDriver(path = ':memory:'): SqlDriver {
  const db = new DatabaseSync(path);
  const args = (params?: readonly SqlValue[]) => (params ?? []) as SQLInputValue[];
  return {
    exec: async (sql) => {
      db.exec(sql);
    },
    all: async <T>(sql: string, params?: readonly SqlValue[]) => db.prepare(sql).all(...args(params)) as T[],
    get: async <T>(sql: string, params?: readonly SqlValue[]) =>
      (db.prepare(sql).get(...args(params)) as T | undefined) ?? null,
    run: async (sql, params) => {
      db.prepare(sql).run(...args(params));
    },
  };
}

/** A row as the version that synced with the server saved it. */
type OldRow = { id: string; deleted_at?: string | null; [field: string]: unknown };

/**
 * A database as the version that synced with the server left it (schema step 2): the server's balances on the accounts,
 * and local changes waiting in the outbox. Opening it with `createLocalStore` runs the real upgrade.
 */
export async function databaseBeforeLocalBalances(rows: {
  accounts: readonly OldRow[];
  categories?: readonly OldRow[];
  transactions?: readonly OldRow[];
  /** Balance changes not on the server yet, per outbox entry. */
  waiting?: readonly Record<string, number>[];
}): Promise<SqlDriver> {
  const driver = nodeDriver();
  await driver.exec(`${MIGRATIONS[0]} ${MIGRATIONS[1]} PRAGMA user_version = 2;`);
  for (const a of rows.accounts)
    await driver.run('INSERT INTO accounts (id, json, sort_order, deleted_at) VALUES (?, ?, ?, ?)', [
      a.id,
      JSON.stringify(a),
      Number(a.sort_order ?? 0),
      a.deleted_at ?? null,
    ]);
  for (const c of rows.categories ?? [])
    await driver.run('INSERT INTO categories (id, json, direction, name, sort_order) VALUES (?, ?, ?, ?, ?)', [
      c.id,
      JSON.stringify(c),
      String(c.direction),
      String(c.name).toLowerCase(),
      Number(c.sort_order ?? 0),
    ]);
  for (const t of rows.transactions ?? [])
    await driver.run(
      `INSERT INTO transactions (id, json, account_id, kind, status, source, category_id, occurred_at,
         transfer_group_id, split_parent_id, search, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        t.id,
        JSON.stringify(t),
        String(t.account_id),
        String(t.kind),
        String(t.status ?? 'confirmed'),
        String(t.source ?? 'manual'),
        (t.category_id as string | null | undefined) ?? null,
        String(t.occurred_at),
        (t.transfer_group_id as string | null | undefined) ?? null,
        (t.split_parent_id as string | null | undefined) ?? null,
        [t.counterparty_text, t.note, t.reference, t.amount].filter(Boolean).join(' ').toLowerCase(),
        t.deleted_at ?? null,
      ],
    );
  for (const effect of rows.waiting ?? [])
    await driver.run(
      `INSERT INTO outbox (tbl, row_id, op, row, effect, created_at) VALUES (?, ?, 'upsert', '{}', ?, ?)`,
      ['transactions', 'any', JSON.stringify(effect), '2026-11-18T08:00:00.000Z'],
    );
  await driver.run(`INSERT INTO meta (key, value) VALUES ('sync.cursor', '30'), ('kept', 'yes')`);
  return driver;
}
