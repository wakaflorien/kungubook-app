import Constants, { ExecutionEnvironment } from 'expo-constants';
import { getRandomBytes } from 'expo-crypto';
import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import type { SqlDriver, SqlValue } from '../db/driver';
import { DB_KEY, openLedger, type DatabaseHost } from '../db/open';
import type { KeyValueStore } from '../lib/storage';

/**
 * The local database: SQLite encrypted with SQLCipher (TRD §8). The 256-bit key is generated on first use
 * and kept in secure storage. SQLCipher needs a development or store build (`useSQLCipher` in app.config.ts).
 * An installed build refuses to open without it; Expo Go uses plain SQLite, for sample data only.
 */
const DB_NAME = 'kungubook.db';

/** Expo Go: the database isn't encrypted, so screens say to use sample data only. */
export const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

let opening: Promise<SQLite.SQLiteDatabase> | null = null;

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** The directory is a plain path, and Expo Go's has a literal "%" in it, so it is escaped to make a URL. */
const databaseFile = () => new File(`file://${encodeURI(`${SQLite.defaultDatabaseDirectory}/${DB_NAME}`)}`);

const host: DatabaseHost<SQLite.SQLiteDatabase> = {
  exists: () => databaseFile().exists,
  async cipherVersion() {
    const db = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
    try {
      const row = await db.getFirstAsync<{ cipher_version?: string }>('PRAGMA cipher_version;');
      return row?.cipher_version ?? null;
    } finally {
      await db.closeAsync();
    }
  },
  async open(key) {
    const db = await SQLite.openDatabaseAsync(DB_NAME);
    // A raw hex key ("x'…'") skips SQLCipher's own key derivation; it must run before anything else.
    if (key) await db.execAsync(`PRAGMA key = "x'${key}'";`);
    return db;
  },
  async check(db) {
    await db.execAsync(`
      SELECT count(*) FROM sqlite_master;
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS cache (
        key TEXT PRIMARY KEY NOT NULL,
        json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
  },
  close: (db) => db.closeAsync(),
};

export function database(store: KeyValueStore) {
  opening ??= openLedger(host, { store, allowPlain: inExpoGo, newKey: () => toHex(getRandomBytes(32)) }).catch(
    (e: unknown) => {
      opening = null;
      throw e;
    },
  );
  return opening;
}

export function createCache(store: KeyValueStore) {
  return {
    async get<T>(key: string): Promise<T | null> {
      try {
        const db = await database(store);
        const row = await db.getFirstAsync<{ json: string }>('SELECT json FROM cache WHERE key = ?', key);
        return row ? (JSON.parse(row.json) as T) : null;
      } catch {
        return null; // A cache miss never breaks a screen.
      }
    },
    async set(key: string, value: unknown) {
      try {
        const db = await database(store);
        await db.runAsync(
          'INSERT OR REPLACE INTO cache (key, json, updated_at) VALUES (?, ?, ?)',
          key,
          JSON.stringify(value),
          Date.now(),
        );
      } catch {
        // Ignore: the API stays the source of truth.
      }
    },
    /** Sign-out: delete the database file and its key. */
    async wipe() {
      try {
        const db = await opening;
        await db?.closeAsync();
      } catch {
        // already closed
      }
      opening = null;
      // The key goes last, and only once the file is gone: a file without its key can never be opened.
      if (databaseFile().exists) await SQLite.deleteDatabaseAsync(DB_NAME);
      await store.deleteItem(DB_KEY);
    },
  };
}

export type Cache = ReturnType<typeof createCache>;

/** The local database (src/db) on expo-sqlite. Each call reopens the file if sign-out deleted it. */
export function sqliteDriver(store: KeyValueStore): SqlDriver {
  const db = () => database(store);
  return {
    exec: async (sql) => (await db()).execAsync(sql),
    all: async <T>(sql: string, params: readonly SqlValue[] = []) => (await db()).getAllAsync<T>(sql, [...params]),
    get: async <T>(sql: string, params: readonly SqlValue[] = []) =>
      (await (await db()).getFirstAsync<T>(sql, [...params])) ?? null,
    run: async (sql, params = []) => {
      await (await db()).runAsync(sql, [...params]);
    },
  };
}
