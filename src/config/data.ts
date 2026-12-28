import { createRepositories } from '../db/repositories';
import { createLocalStore } from '../db/store';
import { sqliteDriver } from '../platform/db';
import { kv, queryClient } from './api';

/** The ledger: screens read and write the encrypted SQLite database through the repositories, and nothing else (TRD §1). */
export const localStore = createLocalStore(sqliteDriver(kv));
export const repos = createRepositories(localStore, {});

/** Query keys for local reads start with this; any local write refreshes them. */
export const LOCAL = 'local';
localStore.subscribe(() => void queryClient.invalidateQueries({ queryKey: [LOCAL] }));
