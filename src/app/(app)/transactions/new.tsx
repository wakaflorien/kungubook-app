import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useAccounts, useGoneAccounts } from '../../../features/accounts/useAccounts';
import { finishMessage } from '../../../features/capture/useMessageInbox';
import {
  leaveCapture,
  messageCapture,
  tidyName,
  useCapture,
  type ReadMessage,
} from '../../../features/capture/useCapture';
import {
  useCategories,
  useCreateFromMessage,
  useCreateTransaction,
  useCreateTransfer,
  useSimilarTransaction,
  useTransaction,
  useUpdateTransaction,
  useUpdateTransfer,
} from '../../../features/transactions/useTransactions';
import { repos } from '../../../config/data';
import type { Category, SavedAcct, TransactionDraft, TransactionItem } from '../../../db/repositories';
import { itemTitle } from '../../../features/transactions/TransactionRow';
import { authErrorMessage } from '../../../lib/auth/auth-service';
import { formatMoney } from '../../../lib/money';
import { isForRemoved, matchAccount } from '../../../lib/parsers';
import { useTheme } from '../../../theme';
import {
  Banner,
  Button,
  DateTimeField,
  EmptyState,
  FlowScreen,
  Icon,
  Input,
  MoneyInput,
  Segmented,
  Select,
  Text,
  amountFromText,
  textFromAmount,
} from '../../../ui';

type Kind = 'out' | 'in' | 'transfer';
const KIND_LABEL: Record<Kind, string> = { out: 'Expense', in: 'Income', transfer: 'Transfer' };

/** The form's starting values: empty, or from the transaction being edited or copied. */
interface Initial {
  kind: Kind;
  amount: string;
  fee: string;
  received: string;
  accountId: string;
  toAccountId: string;
  payee: string;
  categoryId: string | null;
  note: string;
  when: Date;
}

/** The accounts a saved transaction is in: two for a transfer. */
const accountsOf = (item: TransactionItem) =>
  (item.transfer ? [item.transfer.from, item.transfer.to] : [item.account]).filter((a) => a !== null);

function initialFrom(kind: Kind, accounts: SavedAcct[], source: TransactionItem | null, copy: boolean): Initial {
  const first = accounts[0]?.id ?? '';
  if (!source) {
    return {
      kind,
      amount: '',
      fee: '',
      received: '',
      accountId: first,
      toAccountId: accounts.find((a) => a.id !== first)?.id ?? '',
      payee: '',
      categoryId: null,
      note: '',
      when: new Date(),
    };
  }
  const t = source.txn;
  const cur = t.currency;
  // A copy of something in a removed account goes to another account in the same currency, if there is one.
  const from = accounts.find((a) => a.id === t.account_id) ?? accounts.find((a) => a.currency === cur);
  return {
    kind: source.transfer ? 'transfer' : t.kind,
    amount: textFromAmount(t.amount, cur),
    fee: t.fee ? textFromAmount(t.fee, cur) : '',
    received: source.transfer ? textFromAmount(source.transfer.in.amount, source.transfer.in.currency) : '',
    accountId: from?.id ?? first,
    toAccountId: source.transfer ? source.transfer.in.account_id : '',
    payee: source.transfer ? '' : (t.counterparty_text ?? ''),
    categoryId: t.category_id ?? null,
    note: t.note ?? '',
    // "Copy as new transaction": same details, today's date (screen 71).
    when: copy ? new Date() : new Date(t.occurred_at),
  };
}

/** Screen 15: the form filled in from a message. The amount is left out when it's in another currency. */
function initialFromMessage({ parsed }: ReadMessage, accounts: SavedAcct[], matched: SavedAcct | null): Initial {
  const account = matched ?? accounts[0]!;
  const same = account.currency === parsed.currency;
  return {
    kind: parsed.kind,
    amount: same ? textFromAmount(parsed.amount, parsed.currency) : '',
    fee: same && parsed.fee ? textFromAmount(parsed.fee, parsed.currency) : '',
    received: '',
    accountId: account.id,
    toAccountId: '',
    payee: tidyName(parsed.counterparty_text),
    categoryId: null,
    note: '',
    when: new Date(parsed.occurred_at),
  };
}

/**
 * Screen 11 · Quick add: expense, income or transfer. Also edits a transaction, copies one as new, or checks the
 * details read from a pasted message (15).
 */
export default function QuickAdd() {
  const params = useLocalSearchParams<{ kind?: string; edit?: string; copy?: string; capture?: string }>();
  const read = useCapture((s) => s.read);
  const message = params.capture ? read : null;
  const sourceId = params.edit ?? params.copy ?? '';
  const source = useTransaction(sourceId);
  const accounts = useAccounts();
  const router = useRouter();

  const gone = useGoneAccounts();
  const inUse = accounts.data?.data ?? [];
  // Something already in a removed account can still be edited there.
  const removed =
    params.edit && source.data ? accountsOf(source.data).filter((a) => !inUse.some((u) => u.id === a.id)) : [];
  const list: SavedAcct[] = [...inUse, ...removed.map((a) => ({ ...a, name: `${a.name ?? 'Account'} (removed)` }))];
  if (!accounts.data || (message && !gone.data) || (sourceId && source.isPending))
    return <FlowScreen title="New transaction">{null}</FlowScreen>;
  if (!list.length) {
    return (
      <FlowScreen title="New transaction" onBack={() => router.back()} backIcon="close">
        <EmptyState
          icon="account_balance_wallet"
          title="Add an account first"
          body="Transactions belong to an account, like MoMo, a bank account or cash."
          action={{ label: 'Add account', onPress: () => router.replace('/accounts/new') }}
        />
      </FlowScreen>
    );
  }
  const kind: Kind = params.kind === 'in' || params.kind === 'transfer' ? params.kind : 'out';
  const matched =
    message && !isForRemoved(message.parsed, inUse, gone.data ?? []) ? matchAccount(message.parsed, list) : null;
  return (
    <QuickAddForm
      matched={!!matched}
      initial={
        message
          ? initialFromMessage(message, list, matched)
          : initialFrom(kind, list, source.data ?? null, !!params.copy)
      }
      message={message}
      accounts={list}
      editing={params.edit ? (source.data ?? null) : null}
    />
  );
}

function QuickAddForm({
  initial,
  accounts,
  editing,
  message,
  matched,
}: {
  initial: Initial;
  /** Set when the form was filled in from a message. */
  message: ReadMessage | null;
  /** Whether the message says which account it's for. */
  matched: boolean;
  accounts: SavedAcct[];
  editing: TransactionItem | null;
}) {
  const t = useTheme();
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<Initial>) => {
    setF((x) => ({ ...x, ...patch }));
    // An edit clears the message about that field.
    setErrors((e) => {
      const keys: Record<string, string> = { amount: 'amount', fee: 'fee', received: 'received', toAccountId: 'to' };
      const next = { ...e };
      for (const k of Object.keys(patch)) delete next[keys[k] ?? k];
      return next;
    });
  };

  const categories = useCategories(f.kind === 'in' ? 'in' : 'out').data ?? [];
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  const transfer = useCreateTransfer();
  const updateTransfer = useUpdateTransfer();
  const createFromMessage = useCreateFromMessage();
  const saving =
    createFromMessage.isPending ||
    create.isPending ||
    update.isPending ||
    transfer.isPending ||
    updateTransfer.isPending;

  const from = accounts.find((a) => a.id === f.accountId) ?? accounts[0]!;
  const to = accounts.find((a) => a.id === f.toAccountId);
  const currency = from.currency ?? 'RWF';
  const crossCurrency = f.kind === 'transfer' && !!to && to.currency !== from.currency;
  const options = accounts.map((a) => ({ value: a.id, label: a.name ?? 'Account' }));

  // A message is saved as money in or out; "Transfer" would drop its reference.
  const kinds: Kind[] = editing?.transfer
    ? ['transfer']
    : editing || message
      ? ['out', 'in']
      : ['out', 'in', 'transfer'];

  const amountNow = amountFromText(f.amount, currency);
  const capture = message ? messageCapture(message, currency) : null;
  const similar = useSimilarTransaction(
    message && amountNow && f.kind !== 'transfer'
      ? {
          account_id: from.id,
          kind: f.kind,
          amount: amountNow,
          occurred_at: f.when.toISOString(),
          counterparty_text: f.payee,
        }
      : null,
    capture,
  ).data;
  const otherCurrency = !!message && message.parsed.currency !== currency;

  /** Screen 13. Needs a valid form, because Keep both saves it. */
  const compare = (draft: TransactionDraft, existingId: string) => {
    useCapture.setState({ draft });
    router.push(`/capture/compare?id=${existingId}`);
  };

  const save = async (thenCompare = false) => {
    const amount = amountFromText(f.amount, currency);
    const fee = f.fee ? amountFromText(f.fee, currency) : 0;
    const received = crossCurrency ? amountFromText(f.received, to?.currency ?? currency) : undefined;
    const next: Record<string, string> = {};
    if (!amount || amount < 1) next.amount = 'Enter an amount.';
    if (fee === null) next.fee = 'Enter the fee as a number, or leave it empty.';
    if (f.kind === 'transfer' && (!to || to.id === from.id)) next.to = 'Choose a different account to move money to.';
    if (crossCurrency && !received) next.received = `Enter how much arrived in ${to?.currency}.`;
    setErrors(next);
    if (Object.keys(next).length) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    setFailure(null);
    const occurred_at = f.when.toISOString();
    try {
      if (f.kind === 'transfer') {
        const draft = {
          from_account_id: from.id,
          to_account_id: to!.id,
          amount: amount!,
          received_amount: received ?? undefined,
          fee: fee ?? 0,
          occurred_at,
          note: f.note,
        };
        if (editing?.transfer) await updateTransfer.mutateAsync({ group: editing.txn.transfer_group_id!, draft });
        else await transfer.mutateAsync(draft);
      } else {
        const draft: TransactionDraft = {
          account_id: from.id,
          kind: f.kind,
          amount: amount!,
          fee: f.kind === 'out' ? (fee ?? 0) : 0,
          occurred_at,
          category_id: f.categoryId,
          counterparty_text: f.payee,
          note: f.note,
        };
        if (capture) {
          const match = await repos.transactions.findSimilar(draft, capture);
          // The same message or reference can't be saved twice, so go to the comparison instead.
          if (match && (thenCompare || match.strength === 'certain')) {
            compare(draft, match.existing.id);
            return;
          }
          const saved = await createFromMessage.mutateAsync({ draft, message: capture });
          finishMessage();
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          leaveCapture(router, saved.id);
          return;
        }
        if (editing) await update.mutateAsync({ id: editing.txn.id, patch: draft });
        else await create.mutateAsync(draft);
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
      if (!editing) router.navigate('/activity');
    } catch (e) {
      setFailure(authErrorMessage(e));
    }
  };

  const title = message ? 'Check details' : editing ? `Edit ${KIND_LABEL[f.kind].toLowerCase()}` : 'New transaction';
  return (
    <FlowScreen
      title={title}
      onBack={() => router.back()}
      backIcon="close"
      footer={
        <>
          <Button
            block
            loading={saving}
            label={editing ? 'Save changes' : `Save ${KIND_LABEL[f.kind].toLowerCase()}`}
            onPress={() => void save()}
          />
          {message ? (
            <Button
              block
              variant="ghost"
              label="Discard"
              onPress={() => {
                finishMessage();
                leaveCapture(router);
              }}
            />
          ) : null}
        </>
      }
    >
      {failure ? <Banner tone="danger" title="Couldn't save" body={failure} /> : null}
      {similar ? (
        <Banner
          tone="warn"
          title={similar.strength === 'certain' ? 'Already in your ledger' : 'Already in your ledger?'}
          body={`${itemTitle(similar.item)}, ${formatMoney(similar.existing.amount, similar.existing.currency)} on ${new Date(
            similar.existing.occurred_at,
          ).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Kigali' })}.`}
          action={{ label: 'Compare', onPress: () => void save(true) }}
        />
      ) : null}
      {otherCurrency ? (
        <Banner
          tone="warn"
          title={`This message is in ${message.parsed.currency}`}
          body={`It says ${formatMoney(message.parsed.amount, message.parsed.currency)}. Enter the amount in ${currency}, or choose another account.`}
        />
      ) : null}
      {kinds.length > 1 ? (
        <Segmented
          options={kinds.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          value={f.kind}
          onChange={(k) => set({ kind: k, categoryId: null })}
        />
      ) : null}

      <MoneyInput
        label={f.kind === 'in' ? 'Money in' : f.kind === 'out' ? 'Money out' : 'Amount to move'}
        currency={currency}
        text={f.amount}
        onChangeText={(amount) => set({ amount })}
        error={errors.amount}
        autoFocus={!editing && !message}
      />

      <Select
        label={f.kind === 'in' ? 'To account' : 'From account'}
        value={from.id}
        options={options}
        onChange={(accountId) => set({ accountId })}
        help={message && !matched ? "The message doesn't say which account. Check this one." : undefined}
      />
      {f.kind === 'transfer' ? (
        <>
          <Select
            label="To account"
            value={to?.id ?? ''}
            options={options.filter((o) => o.value !== from.id)}
            onChange={(toAccountId) => set({ toAccountId })}
            help={errors.to}
          />
          {crossCurrency ? (
            <MoneyInput
              label="Amount received"
              currency={to!.currency ?? 'RWF'}
              text={f.received}
              onChangeText={(received) => set({ received })}
              error={errors.received}
            />
          ) : null}
        </>
      ) : (
        <Input
          label={f.kind === 'in' ? 'Received from' : 'Paid to'}
          placeholder={f.kind === 'in' ? 'Who paid you' : 'Shop, person or service'}
          value={f.payee}
          onChangeText={(payee) => set({ payee })}
          autoCapitalize="words"
          maxLength={120}
        />
      )}

      <DateTimeField label="Date" value={f.when} max={new Date()} onChange={(when) => set({ when })} />
      {message?.parsed.date_guessed ? (
        <Text variant="sub" color="ink2" style={{ marginTop: -t.space.s3 }}>
          The message has no date, so this is today.
        </Text>
      ) : null}

      {f.kind !== 'transfer' ? (
        <View style={{ gap: t.space.s2 }}>
          <Text variant="label" color="ink2">
            Category
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.s2 }}>
            {categories.map((c) => (
              <CategoryTile
                key={c.id}
                category={c}
                selected={f.categoryId === c.id}
                onPress={() => set({ categoryId: f.categoryId === c.id ? null : c.id })}
              />
            ))}
          </View>
        </View>
      ) : null}

      {f.kind !== 'in' ? (
        <MoneyInput
          label="Fee (optional)"
          currency={currency}
          text={f.fee}
          onChangeText={(fee) => set({ fee })}
          error={errors.fee}
          help="Charged by MoMo, Airtel or the bank."
        />
      ) : null}

      <Input
        label="Why? (optional)"
        placeholder="Add a note"
        value={f.note}
        onChangeText={(note) => set({ note })}
        maxLength={500}
        multiline
      />
      {capture?.reference || capture?.balance_after !== undefined ? (
        <Text variant="sub" color="ink2">
          {[
            capture?.reference ? `Reference ${capture.reference}` : null,
            capture?.balance_after !== undefined
              ? `Balance after ${formatMoney(capture.balance_after, currency)}`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      ) : null}
    </FlowScreen>
  );
}

/** A category choice: icon tile and name, 4 per row. */
function CategoryTile({ category, selected, onPress }: { category: Category; selected: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={category.name ?? 'Category'}
      onPress={onPress}
      style={({ pressed }) => ({
        width: '23%',
        minHeight: 76,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        paddingVertical: t.space.s2,
        paddingHorizontal: 2,
        borderRadius: t.radius.lg,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? t.colors.brand : t.colors.line,
        backgroundColor: selected ? t.colors.brandSoft : pressed ? t.colors.surface2 : t.colors.surface,
      })}
    >
      <Icon name={category.icon ?? 'category'} color={selected ? 'brandStrong' : 'ink'} />
      <Text
        variant="sub"
        numberOfLines={2}
        style={{ fontSize: 12, textAlign: 'center' }}
        color={selected ? 'brandStrong' : 'ink'}
      >
        {category.name}
      </Text>
    </Pressable>
  );
}
