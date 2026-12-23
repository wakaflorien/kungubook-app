import { describe, expect, it } from 'vitest';
import { memoryStore } from '../lib/storage';
import { DB_KEY, openLedger, type DatabaseHost } from './open';

/** One database file, as SQLCipher treats it: only the key that created it can read it. */
function phone(init: { cipher?: boolean; file?: { key: string | null } } = {}) {
  const state = { file: init.file ?? null, opened: 0, closed: 0, failWith: null as Error | null };
  const host: DatabaseHost<{ key: string | null }> = {
    exists: () => !!state.file,
    cipherVersion: async () => ((init.cipher ?? true) ? '4.6.1 community' : null),
    open: async (key) => {
      state.opened++;
      state.file ??= { key };
      return { key };
    },
    check: async (db) => {
      if (state.failWith) throw state.failWith;
      if (db.key !== state.file?.key) throw new Error('file is not a database');
    },
    close: async () => void state.closed++,
  };
  return { host, state };
}

const NEW = 'a'.repeat(64);
const OLD = 'b'.repeat(64);
const options = (store = memoryStore(), allowPlain = false) => ({ store, allowPlain, newKey: () => NEW });

describe('openLedger', () => {
  it('makes a key for a new database and uses it again', async () => {
    const { host } = phone();
    const o = options();
    expect(await openLedger(host, o)).toEqual({ key: NEW });
    expect(await openLedger(host, { ...o, newKey: () => OLD })).toEqual({ key: NEW });
  });

  it('refuses a build without SQLCipher before creating a file or a key', async () => {
    const { host, state } = phone({ cipher: false });
    const o = options();
    await expect(openLedger(host, o)).rejects.toMatchObject({ problem: 'not_encrypted' });
    expect(state.file).toBeNull();
    expect(o.store.dump()).toEqual({});
  });

  it('opens a plain database in Expo Go, without a key', async () => {
    const { host } = phone({ cipher: false });
    const o = options(memoryStore(), true);
    expect(await openLedger(host, o)).toEqual({ key: null });
    expect(o.store.dump()).toEqual({});
  });

  it('never makes a new key for a database that has lost its own', async () => {
    const { host, state } = phone({ file: { key: OLD } });
    const o = options();
    await expect(openLedger(host, o)).rejects.toMatchObject({ problem: 'key_missing' });
    expect(o.store.dump()).toEqual({});
    expect(state).toMatchObject({ file: { key: OLD }, opened: 0 });
  });

  it('reports a wrong key, and leaves the file and the saved key alone', async () => {
    const { host, state } = phone({ file: { key: OLD } });
    const o = options(memoryStore({ [DB_KEY]: NEW }));
    await expect(openLedger(host, o)).rejects.toMatchObject({ problem: 'unreadable' });
    expect(state).toMatchObject({ file: { key: OLD }, closed: 1 });
    expect(o.store.dump()).toEqual({ [DB_KEY]: NEW });
  });

  it('passes on other errors, so opening can be tried again', async () => {
    const { host, state } = phone({ file: { key: OLD } });
    const o = options(memoryStore({ [DB_KEY]: OLD }));
    state.failWith = new Error('database is locked');
    await expect(openLedger(host, o)).rejects.toThrow('database is locked');
    state.failWith = null;
    expect(await openLedger(host, o)).toEqual({ key: OLD });
  });
});
