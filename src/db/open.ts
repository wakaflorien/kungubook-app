import type { KeyValueStore } from '../lib/storage';

/** Why the ledger can't be opened. The app shows a screen for it and never carries on with an empty ledger. */
export type DatabaseProblem =
  /** This build has no SQLCipher, so `PRAGMA key` would silently store everything unencrypted. */
  | 'not_encrypted'
  /** There is a database on this phone but not its key, e.g. after moving to a new phone from an iCloud backup. */
  | 'key_missing'
  /** The key doesn't open the database, or the file is damaged. */
  | 'unreadable';

export class DatabaseProblemError extends Error {
  constructor(readonly problem: DatabaseProblem) {
    super(`The database can't be opened: ${problem}`);
    this.name = 'DatabaseProblemError';
  }
}

export const DB_KEY = 'db.key';

/** What opening needs from SQLite and the file system. The app's version is in src/platform/db.ts. */
export interface DatabaseHost<Db> {
  /** Whether the database file is already on this phone. */
  exists(): boolean;
  /** SQLCipher's version, or null when the build doesn't include it. Must not create the database file. */
  cipherVersion(): Promise<string | null>;
  /** Opens the file, creating it if needed. `key` is 64 hex characters, or null for plain SQLite. */
  open(key: string | null): Promise<Db>;
  /** Reads something from the file. SQLCipher only notices a wrong key on the first read. */
  check(db: Db): Promise<void>;
  close(db: Db): Promise<void>;
}

export interface OpenOptions {
  store: KeyValueStore;
  /** A new random 256-bit key as hex. */
  newKey(): string;
  /** Expo Go has no SQLCipher. It opens a plain database, for sample data only (TRD §2). */
  allowPlain: boolean;
}

/** SQLite's messages for a wrong key or a damaged file. Anything else (a busy file, a full disk) can be tried again. */
const UNREADABLE = /not a database|malformed|hmac/i;

/** Opens the ledger, or throws `DatabaseProblemError` when carrying on could lose or expose data (TRD §8). */
export async function openLedger<Db>(host: DatabaseHost<Db>, o: OpenOptions): Promise<Db> {
  const plain = !(await host.cipherVersion());
  if (plain && !o.allowPlain) throw new DatabaseProblemError('not_encrypted');

  let key: string | null = null;
  if (!plain) {
    key = await o.store.getItem(DB_KEY);
    if (!key) {
      // A new key can't open an existing file, and saving one would hide that the real key is gone.
      if (host.exists()) throw new DatabaseProblemError('key_missing');
      key = o.newKey();
      // Saved before the file exists: a key without a file is harmless, a file without its key is lost.
      await o.store.setItem(DB_KEY, key);
    }
  }

  let db: Db | null = null;
  try {
    db = await host.open(key);
    await host.check(db);
    return db;
  } catch (e) {
    if (db) await host.close(db).catch(() => undefined);
    if (e instanceof Error && UNREADABLE.test(e.message)) throw new DatabaseProblemError('unreadable');
    throw e;
  }
}
