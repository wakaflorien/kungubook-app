import { useRouter } from 'expo-router';
import { Fragment, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import type { Account } from '../../../api';
import {
  PROVIDERS,
  accountSubtitle,
  accountTile,
  providerOptions,
  type AccountType,
  type Provider,
} from '../../../features/accounts/meta';
import { useAccounts, useCreateAccount } from '../../../features/accounts/useAccounts';
import { StepScreen } from '../../../features/first-run/StepScreen';
import { useMe } from '../../../features/me/useMe';
import { authErrorMessage } from '../../../lib/auth/auth-service';
import { newId } from '../../../lib/id';
import { useSession } from '../../../state/session';
import { useTheme } from '../../../theme';
import { Amount, Banner, Button, Card, Chip, ListRow, Text, amountFromText, formatAmountText } from '../../../ui';

interface QuickRow {
  key: string;
  /** Stable client ID, so a retried POST never creates the account twice. */
  id: string;
  type: AccountType;
  provider: Provider;
  name: string;
  initials?: string;
  icon?: string;
}

const QUICK_ROWS: Omit<QuickRow, 'id'>[] = [
  { key: 'momo', type: 'mobile_money', provider: 'mtn_momo', name: 'MTN MoMo', initials: 'MTN' },
  { key: 'airtel', type: 'mobile_money', provider: 'airtel_money', name: 'Airtel Money', initials: 'AT' },
  { key: 'bank', type: 'bank', provider: 'bk', name: 'Bank of Kigali', initials: 'BK' },
  { key: 'cash', type: 'cash', provider: 'cash', name: 'Cash', icon: 'payments' },
];

/** Inline balance field for a quick row (right-aligned, 44px). */
function RowAmount({
  value,
  onChange,
  label,
  currency,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  currency: string;
}) {
  const t = useTheme();
  return (
    <TextInput
      accessibilityLabel={`${label} balance today`}
      value={value}
      onChangeText={(v) => onChange(formatAmountText(v, currency))}
      keyboardType="number-pad"
      placeholder="0"
      maxFontSizeMultiplier={2}
      placeholderTextColor={t.colors.ink2}
      style={{
        width: 128,
        minHeight: 44,
        borderWidth: 1,
        borderColor: t.colors.lineStrong,
        borderRadius: t.radius.md,
        paddingHorizontal: t.space.s3,
        textAlign: 'right',
        color: t.colors.ink,
        fontFamily: t.type.body.fontFamily,
        fontSize: t.type.body.fontSize,
        fontVariant: ['tabular-nums'],
        backgroundColor: t.colors.surface,
      }}
    />
  );
}

const BANKS = providerOptions('bank');

/** Screen 23 · Where is your money today? (step 2 of 4): today's balance for the usual places, or add any account. */
export default function Accounts() {
  const t = useTheme();
  const router = useRouter();
  const goToStep = useSession((s) => s.goToStep);
  const currency = useMe().data?.base_currency ?? 'RWF';
  const existing = useAccounts();
  const create = useCreateAccount();
  const [quick] = useState<QuickRow[]>(() => QUICK_ROWS.map((r) => ({ ...r, id: newId() })));
  const [bank, setBank] = useState<Provider>('bk');
  const [choosingBank, setChoosingBank] = useState(false);
  const rows = quick.map((r) =>
    r.key === 'bank'
      ? {
          ...r,
          provider: bank,
          name: bank === 'other' ? 'Bank account' : PROVIDERS[bank].name,
          initials: PROVIDERS[bank].initials || undefined,
          icon: 'account_balance',
        }
      : r,
  );
  const [values, setValues] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const created: Account[] = existing.data?.data ?? [];
  // A place already in the book leaves the list, also after the app was closed halfway. A second one is "Add another".
  const inBook = (r: QuickRow) =>
    created.some((a) => (r.type === 'bank' ? a.type === 'bank' : a.provider === r.provider));
  const pending = rows.filter((r) => !inBook(r));
  const typedTotal = pending.reduce((sum, r) => sum + (amountFromText(values[r.key] ?? '', currency) ?? 0), 0);
  const total = (existing.data?.total.amount ?? 0) + typedTotal;

  const next = async () => {
    setFailure(null);
    setBusy(true);
    try {
      for (const r of pending) {
        const amount = amountFromText(values[r.key] ?? '', currency);
        if (amount === null) continue;
        await create.mutateAsync({
          id: r.id,
          type: r.type,
          provider: r.provider,
          name: r.name,
          currency,
          opening_balance: amount,
          include_in_total: true,
        });
      }
      await goToStep('capture');
      router.push('/setup/capture');
    } catch (e) {
      setFailure(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const adding = pending.filter((r) => amountFromText(values[r.key] ?? '', currency) !== null).length;
  const nothingYet = created.length === 0 && adding === 0;
  const action = adding
    ? `Add ${adding} ${adding === 1 ? 'account' : 'accounts'}`
    : created.length
      ? 'Continue'
      : 'Skip for now';

  return (
    <StepScreen
      step="accounts"
      title="Where is your money today?"
      footer={
        <>
          {/* Always here, so nothing jumps when the first balance is typed. */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text variant="sub" color="ink2">
              Total today
            </Text>
            <Amount value={total} currency={currency} />
          </View>
          <Button
            label={action}
            variant={nothingYet ? 'secondary' : 'primary'}
            block
            loading={busy}
            onPress={() => void next()}
          />
        </>
      }
    >
      <Text variant="body" color="ink2">
        Type today&apos;s balance for each one you use. Leave the rest empty.
      </Text>
      {failure ? <Banner tone="danger" title="Couldn't add your accounts" body={failure} /> : null}

      <Card variant="flush">
        {created.map((a, i) => (
          <ListRow
            key={a.id}
            divider={i > 0}
            title={a.name ?? ''}
            subtitle={accountSubtitle(a)}
            tile={accountTile(a)}
            end={<Amount value={a.balance} currency={a.currency} />}
            navigates
            onPress={() => router.push(`/setup/add-account?id=${a.id}`)}
          />
        ))}
        {pending.map((r, i) => (
          <Fragment key={r.key}>
            <ListRow
              divider={created.length + i > 0}
              stackWhenLarge
              title={r.name}
              tile={{
                ...(r.initials ? { initials: r.initials } : { icon: r.icon }),
                // Filled in: this one goes in the book.
                tone: amountFromText(values[r.key] ?? '', currency) === null ? 'neutral' : 'brand',
              }}
              note={
                r.key === 'bank' && !choosingBank ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Change bank, now ${r.name}`}
                    hitSlop={{ top: 10, bottom: 16, right: 24 }}
                    onPress={() => setChoosingBank(true)}
                  >
                    <Text variant="label" color="brand">
                      Change bank
                    </Text>
                  </Pressable>
                ) : undefined
              }
              end={
                <RowAmount
                  label={r.name}
                  currency={currency}
                  value={values[r.key] ?? ''}
                  onChange={(v) => setValues((s) => ({ ...s, [r.key]: v }))}
                />
              }
            />
            {r.key === 'bank' && choosingBank ? (
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel="Bank"
                style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.s2, padding: t.space.s4, paddingTop: 0 }}
              >
                {BANKS.map((b) => (
                  <Chip
                    key={b.value}
                    label={b.label}
                    selected={b.value === bank}
                    onPress={() => {
                      setBank(b.value);
                      setChoosingBank(false);
                    }}
                  />
                ))}
              </View>
            ) : null}
          </Fragment>
        ))}
      </Card>

      <Button
        label="Add another account"
        icon="add"
        variant="secondary"
        block
        onPress={() => router.push('/setup/add-account')}
      />
    </StepScreen>
  );
}
