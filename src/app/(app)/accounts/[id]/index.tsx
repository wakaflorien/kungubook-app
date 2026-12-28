import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { formatMoney } from '../../../../lib/money';
import { Balance, BalanceHeading } from '../../../../features/accounts/Balance';
import { useBalances } from '../../../../state/balances';
import { PROVIDERS, typeLabel } from '../../../../features/accounts/meta';
import { bringBackAccount } from '../../../../features/accounts/removeAccount';
import { useAccount, useAccounts } from '../../../../features/accounts/useAccounts';
import { TransactionRow } from '../../../../features/transactions/TransactionRow';
import { useTransactions } from '../../../../features/transactions/useTransactions';
import { useTheme } from '../../../../theme';
import { Banner, Button, Card, EmptyState, HeaderActions, Screen, SectionHeader, Text } from '../../../../ui';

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
        alignContent: 'center',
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
        {isError ? <Banner tone="danger" title="Couldn't load this account" body="It may have been deleted." /> : null}
      </Screen>
    );
  }

  const removed = !!account.archived;
  const mismatch =
    !removed && typeof account.last_reported_balance === 'number' && account.last_reported_balance !== account.balance;

  const inTotal =
    removed || !account.include_in_total
      ? 'No'
      : account.balance_base === null
        ? `No, there is no ${account.currency} exchange rate yet`
        : 'Yes';

  return (
    <Screen title={account.name ?? 'Account'}>
      <HeaderActions
        right={
          removed
            ? []
            : [
                {
                  sf: 'pencil',
                  icon: 'edit',
                  label: 'Edit account',
                  onPress: () => router.push(`/accounts/${id}/edit`),
                },
              ]
        }
      />
      <View style={{ gap: t.space.s2 }}>
        <BalanceHeading
          label={`Balance${account.number_last ? ` · •••• ${account.number_last}` : ''}`}
          value={account.balance}
          currency={account.currency}
        />
      </View>

      {removed ? (
        <Banner
          title="You removed this account"
          body="Its activities are kept. It isn't in your total, and new payment messages for it aren't recorded."
        />
      ) : null}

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
        <Row divider label="In total balance" value={inTotal} />
      </Card>

      {removed ? (
        <View style={{ gap: t.space.s3 }}>
          <Button label="Bring back" variant="secondary" block onPress={() => void bringBackAccount(account)} />
          <Button
            label="Delete account"
            variant="danger"
            block
            onPress={() => router.push(`/accounts/${id}/remove?only=delete`)}
          />
        </View>
      ) : null}

      <AccountTransactions id={id} />

      {removed ? null : (
        <Button label="Remove account" variant="danger" block onPress={() => router.push(`/accounts/${id}/remove`)} />
      )}
    </Screen>
  );
}
