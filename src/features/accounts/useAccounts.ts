import { repos } from '../../config/data';
import type { AccountInput, AccountsTotal, Acct } from '../../db/repositories';
import { useLocalMutation, useLocalQuery } from '../ledger/useLocalQuery';

export type AccountList = { data: Acct[]; total: AccountsTotal };

/** Accounts and the Home total. Balances are worked out from the transactions, so they move as soon as one is saved. */
export function useAccounts() {
  return useLocalQuery(['accounts'], async (): Promise<AccountList> => {
    const [data, total] = await Promise.all([repos.accounts.list(), repos.accounts.total()]);
    return { data, total };
  });
}

/** Accounts removed with their activities kept. */
export const useRemovedAccounts = () => useLocalQuery(['accounts', 'removed'], () => repos.accounts.removed());

/** Every account no longer in use, deleted ones included. */
export const useGoneAccounts = () => useLocalQuery(['accounts', 'gone'], () => repos.accounts.gone());

export const useAccountContents = (id: string) =>
  useLocalQuery(['account', id, 'contents'], () => repos.accounts.contents(id));

export function useAccount(id: string) {
  const q = useLocalQuery(['account', id], () => repos.accounts.get(id));
  return { data: q.data ?? undefined, isError: q.isSuccess && !q.data, isPending: q.isPending };
}

export function useCreateAccount() {
  return useLocalMutation((body: AccountInput & { id?: string; type: Acct['type']; name: string; currency: string }) =>
    repos.accounts.create(body),
  );
}

export function useUpdateAccount(id: string) {
  // The repository counts the version itself.
  return useLocalMutation(({ version: _version, ...body }: AccountInput & { version?: number }) =>
    repos.accounts.update(id, body),
  );
}
