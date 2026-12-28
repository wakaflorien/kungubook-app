import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { formatMoney } from '../../../../lib/money';
import { Balance, BalanceHeading } from '../../../../features/accounts/Balance';
import { useBalances } from '../../../../state/balances';
import { PROVIDERS, typeLabel } from '../../../../features/accounts/meta';
import { useAccount, useAccounts } from '../../../../features/accounts/useAccounts';
import { TransactionRow } from '../../../../features/transactions/TransactionRow';
import { useTransactions } from '../../../../features/transactions/useTransactions';
import { useTheme } from '../../../../theme';
import { Banner, Card, EmptyState, HeaderActions, Screen, SectionHeader, Text } from '../../../../ui';

function Row({ label, value, divider }: { label: string; value: ReactNode; divider?: boolean }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        // An amount can't break across lines, so at large text sizes it moves under its label.
        flexWrap: typeof value === 'string' ? 'nowrap' : 'wrap',
        alignItems: 'center',
        gap: t.space.s3,
        minHeight: 52,
        paddingHorizontal: t.space.s4,
        borderTopWidth: divider ? 1 : 0,
        borderTopColor: t.colors.line,
      }}
    >
      <Text variant="row" color="ink2">
        {label}
      </Text>
      {typeof value === 'string' ? (
        <Text variant="row" style={{ flexShrink: 1, textAlign: 'right' }}>
          {value}
        </Text>
      ) : (
        value
      )}
    </View>
  );
}

/** The account's latest transactions (transfers in and out included). */
function AccountTransactions({ id }: { id: string }) {
  const t = useTheme();
  const router = useRouter();
  const { data } = useTransactions({ accountIds: [id], limit: 20 });
  return (
    <View style={{ gap: t.space.s3 }}>
      <SectionHeader title="Transactions" />
      {data?.length ? (
        <Card variant="flush">
          {data.map((item, i) => (
            <TransactionRow
              key={item.txn.id}
              item={item}
              divider={i > 0}
              onPress={() => router.push(`/transactions/${item.txn.id}`)}
            />
          ))}
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon="receipt_long"
            title="No transactions yet"
            body="Money you add, paste or import for this account shows up here."
            action={{ label: 'Add a transaction', onPress: () => router.push('/transactions/new?kind=out') }}
          />
        </Card>
      )}
    </View>
  );
}

/** Screen 32 · Account detail. The balance chart arrives with insights (M6). */
export default function AccountDetail() {
  const t = useTheme();
  const router = useRouter();
  const shown = useBalances((s) => s.shown);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: account, isError } = useAccount(id);
  const linked = useAccounts().data?.data.find((a) => a.id === account?.linked_account_id);

  if (!account) {
    return (
      <Screen title="Account">
        {isError ? <Banner tone="danger" title="Couldn't load this account" body="Pull down to try again." /> : null}
      </Screen>
    );
  }

  const mismatch =
    typeof account.last_reported_balance === 'number' && account.last_reported_balance !== account.balance;

  return (
    <Screen title={account.name ?? 'Account'}>
      <HeaderActions
        right={[
          { sf: 'pencil', icon: 'edit', label: 'Edit account', onPress: () => router.push(`/accounts/${id}/edit`) },
        ]}
      />
      <View style={{ gap: t.space.s2 }}>
        <BalanceHeading
          label={`Balance${account.number_last ? ` · •••• ${account.number_last}` : ''}`}
          value={account.balance}
          currency={account.currency}
        />
        {shown && account.currency !== 'RWF' && account.balance_base !== account.balance ? (
          <Text variant="sub" color="ink2">
            ≈ {formatMoney(account.balance_base, 'RWF')}
          </Text>
        ) : null}
      </View>

      {mismatch ? (
        <Banner
          tone="warn"
          title={
            shown
              ? `${account.name} is ${formatMoney(Math.abs((account.last_reported_balance as number) - account.balance), account.currency ?? 'RWF')} off`
              : `${account.name} doesn't match your last message`
          }
          body={
            shown
              ? `Your last message says ${formatMoney(account.last_reported_balance as number, account.currency ?? 'RWF')}. A transaction may be missing.`
              : 'A transaction may be missing. Show balances to see the difference.'
          }
        />
      ) : null}

      <Card variant="flush">
        <Row label="Type" value={typeLabel(account.type)} />
        {account.provider && account.provider !== 'cash' ? (
          <Row divider label="Provider" value={PROVIDERS[account.provider].name} />
        ) : null}
        <Row divider label="Currency" value={account.currency ?? ''} />
        {linked ? <Row divider label="Paid from" value={linked.name ?? ''} /> : null}
        <Row
          divider
          label="Opening balance"
          value={<Balance value={account.opening_balance ?? 0} currency={account.currency} />}
        />
        <Row divider label="In total balance" value={account.include_in_total ? 'Yes' : 'No'} />
      </Card>

      <AccountTransactions id={id} />
    </Screen>
  );
}
