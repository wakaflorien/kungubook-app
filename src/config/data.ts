import { createRepositories } from '../db/repositories';
import { createLocalStore } from '../db/store';
import { sqliteDriver } from '../platform/db';
import { kv, queryClient } from './api';

/** The ledger: screens read and write the encrypted SQLite database through the repositories, and nothing else (TRD §1). */
export const localStore = createLocalStore(sqliteDriver(kv));
/** Set by the session store from the saved profile. */
export const ledgerSettings = { baseCurrency: 'RWF' };
export const repos = createRepositories(localStore, { baseCurrency: () => ledgerSettings.baseCurrency });

/** Query keys for local reads start with this; any local write refreshes them. */
export const LOCAL = 'local';
localStore.subscribe(() => void queryClient.invalidateQueries({ queryKey: [LOCAL] }));
