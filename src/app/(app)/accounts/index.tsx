import { useRouter } from 'expo-router';
import { Balance, BalanceHeading } from '../../../features/accounts/Balance';
import { accountSubtitle, accountTile } from '../../../features/accounts/meta';
import { useAccounts } from '../../../features/accounts/useAccounts';
import { Badge, Card, EmptyState, HeaderActions, ListRow, Screen } from '../../../ui';

/** Screen 31 · Accounts (US-04). */
export default function AccountsScreen() {
  const router = useRouter();
  const { data, refetch, isRefetching } = useAccounts();
  const accounts = data?.data ?? [];
  const totalCount = accounts.filter((a) => a.include_in_total).length;

  return (
    <Screen title="Accounts" refreshing={isRefetching} onRefresh={() => void refetch()}>
      <HeaderActions
        right={[{ sf: 'plus', icon: 'add', label: 'Add account', onPress: () => router.push('/accounts/new') }]}
      />
      {data ? (
        <BalanceHeading
          label={`Total in ${totalCount} ${totalCount === 1 ? 'account' : 'accounts'}`}
          value={data.total.amount}
          currency={data.total.currency}
        />
      ) : null}

      {accounts.length ? (
        <Card variant="flush">
          {accounts.map((a, i) => {
            const mismatch = typeof a.last_reported_balance === 'number' && a.last_reported_balance !== a.balance;
            return (
              <ListRow
                key={a.id}
                divider={i > 0}
                title={a.name ?? ''}
                subtitle={accountSubtitle(a)}
                tile={accountTile(a)}
                end={<Balance value={a.balance} currency={a.currency} />}
                note={
                  mismatch ? (
                    <Badge label="Check balance" tone="warn" icon="error" />
                  ) : !a.include_in_total ? (
                    <Badge label="Not in total" />
                  ) : undefined
                }
                navigates
                onPress={() => router.push(`/accounts/${a.id}`)}
              />
            );
          })}
        </Card>
      ) : data ? (
        <EmptyState
          icon="account_balance_wallet"
          title="No accounts yet"
          body="Add mobile money, bank, card or cash accounts to see your total balance."
          action={{ label: 'Add account', onPress: () => router.push('/accounts/new') }}
        />
      ) : null}
    </Screen>
  );
}
