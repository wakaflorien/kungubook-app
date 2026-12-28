import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Balance, BalanceHeading } from '../../../features/accounts/Balance';
import { accountSubtitle, accountTile } from '../../../features/accounts/meta';
import { useAccounts, useRemovedAccounts } from '../../../features/accounts/useAccounts';
import { Badge, Card, EmptyState, HeaderActions, ListRow, Screen, SectionHeader } from '../../../ui';
import { useTheme } from '../../../theme';

/** Screen 31 · Accounts (US-04). */
export default function AccountsScreen() {
  const router = useRouter();
  const t = useTheme();
  const { data } = useAccounts();
  const removed = useRemovedAccounts().data ?? [];
  const accounts = data?.data ?? [];
  const totalCount = data?.total.counted ?? 0;

  return (
    <Screen title="Accounts">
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
                  ) : !a.include_in_total || a.balance_base === null ? (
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

      {data && removed.length ? (
        <View style={{ gap: t.space.s3 }}>
          <SectionHeader title="Removed" />
          <Card variant="flush">
            {removed.map((a, i) => (
              <ListRow
                key={a.id}
                divider={i > 0}
                title={a.name ?? ''}
                subtitle="Activities kept"
                tile={accountTile(a)}
                navigates
                onPress={() => router.push(`/accounts/${a.id}`)}
              />
            ))}
          </Card>
        </View>
      ) : null}
    </Screen>
  );
}
