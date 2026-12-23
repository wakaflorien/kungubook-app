import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { TransactionDraft, Txn } from '../../../db/repositories';
import { useAccounts } from '../../../features/accounts/useAccounts';
import { messageCapture, useCapture } from '../../../features/capture/useCapture';
import { finishMessage } from '../../../features/capture/useMessageInbox';
import {
  useCategories,
  useCreateFromMessage,
  useMergeMessage,
  useSimilarTransaction,
} from '../../../features/transactions/useTransactions';
import { authErrorMessage } from '../../../lib/auth/auth-service';
import { differingFields } from '../../../lib/dedupe';
import { formatMoney } from '../../../lib/money';
import { useTheme } from '../../../theme';
import {
  Banner,
  Button,
  Card,
  EmptyState,
  FlowScreen,
  ListRow,
  SectionHeader,
  sourceLabel,
  Text,
  type SourceKind,
} from '../../../ui';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Kigali',
  });

/** Screen 13 · Possible duplicate: the message next to the saved transaction. Merge, keep both or discard. */
export default function Compare() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { read, draft } = useCapture();
  const accounts = useAccounts().data?.data ?? [];
  const categories = useCategories().data ?? [];
  const merge = useMergeMessage();
  const create = useCreateFromMessage();
  const [failure, setFailure] = useState<string | null>(null);

  const account = accounts.find((a) => a.id === draft?.account_id);
  const message = read && account ? messageCapture(read, account.currency ?? 'RWF') : null;
  const similar = useSimilarTransaction(draft, message);
  const match = similar.data?.existing.id === id ? similar.data : null;

  if (!draft || !message || !match) {
    return (
      <FlowScreen title="Possible duplicate" onBack={() => router.back()} backIcon="close">
        {similar.isPending ? null : (
          <EmptyState
            icon="content_copy"
            title="Nothing to compare"
            body="The saved transaction changed or was deleted. Go back and save the message."
          />
        )}
      </FlowScreen>
    );
  }

  const existing = match.existing;
  const certain = match.strength === 'certain';
  const incoming = { ...draft, reference: message.reference };
  const differs = new Set(differingFields(incoming, { ...existing }));
  const busy = merge.isPending || create.isPending;

  const finish = async (work: () => Promise<Txn>) => {
    setFailure(null);
    try {
      const saved = await work();
      finishMessage();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.dismissAll();
      router.push(`/transactions/${saved.id}`);
    } catch (e) {
      setFailure(authErrorMessage(e));
    }
  };

  const accountName = (accountId: string) => accounts.find((a) => a.id === accountId)?.name ?? 'Another account';
  const categoryName = (c?: string | null) => (c && categories.find((x) => x.id === c)?.name) || 'None';
  const row = (x: TransactionDraft | Txn, currency: string) => ({
    amount: formatMoney(x.amount, currency, { sign: x.kind }),
    occurred_at: when(x.occurred_at),
    account_id: accountName(x.account_id),
    counterparty_text: x.counterparty_text?.trim() || 'None',
    reference: x.reference || 'None',
    category_id: categoryName(x.category_id),
  });
  const left = row(incoming, account?.currency ?? 'RWF');
  const right = row(existing, existing.currency);
  const fields: [keyof typeof left, string][] = [
    ['amount', 'Amount'],
    ['occurred_at', 'Date'],
    ['account_id', 'Account'],
    ['counterparty_text', 'Name'],
    ['reference', 'Reference'],
    ['category_id', 'Category'],
  ];

  return (
    <FlowScreen
      title="Possible duplicate"
      onBack={() => router.back()}
      backIcon="close"
      footer={
        <>
          <Button
            block
            label="Merge into one"
            loading={merge.isPending}
            disabled={busy}
            onPress={() => void finish(() => merge.mutateAsync({ id: existing.id, draft, message }))}
          />
          <View style={{ flexDirection: 'row', gap: t.space.s2 }}>
            {certain ? null : (
              <Button
                label="Keep both"
                variant="secondary"
                style={{ flex: 1 }}
                loading={create.isPending}
                disabled={busy}
                onPress={() => void finish(() => create.mutateAsync({ draft, message }))}
              />
            )}
            <Button
              label="Discard new"
              variant="danger"
              style={{ flex: 1 }}
              disabled={busy}
              onPress={() => {
                finishMessage();
                router.dismissAll();
              }}
            />
          </View>
        </>
      }
    >
      {failure ? <Banner tone="danger" title="Couldn't save" body={failure} /> : null}
      <Banner
        tone="warn"
        title={certain ? 'This is already saved' : 'These look like the same payment'}
        body={
          certain
            ? 'It has the same reference or message. Highlighted fields differ.'
            : 'Same amount and account, around the same day. Highlighted fields differ.'
        }
      />

      <Card variant="flush">
        <CompareRow
          label=""
          left={`New · ${sourceLabel(message.source)}`}
          right={`Saved · ${sourceLabel((existing.source ?? 'manual') as SourceKind)}`}
          header
        />
        {fields.map(([key, label]) => (
          <CompareRow key={key} label={label} left={left[key]} right={right[key]} differs={differs.has(key)} />
        ))}
      </Card>

      <View style={{ gap: t.space.s3 }}>
        <SectionHeader title="What each option does" />
        <Card variant="flush">
          <ListRow
            title="Merge"
            subtitle="Fills in what the saved one is missing."
            tile={{ icon: 'merge', tone: 'brand' }}
          />
          {certain ? null : (
            <ListRow
              title="Keep both"
              subtitle="They are two separate payments."
              tile={{ icon: 'filter_none' }}
              divider
            />
          )}
          <ListRow title="Discard new" subtitle="Doesn't save the message." tile={{ icon: 'delete' }} divider />
        </Card>
      </View>
    </FlowScreen>
  );
}

function CompareRow({
  label,
  left,
  right,
  differs,
  header,
}: {
  label: string;
  left: string;
  right: string;
  differs?: boolean;
  header?: boolean;
}) {
  const t = useTheme();
  const cell = { flex: 1, padding: t.space.s3, backgroundColor: differs ? t.colors.warnSoft : undefined };
  return (
    <View
      accessible
      accessibilityLabel={
        header ? `${left}, ${right}` : `${label}. New: ${left}. Saved: ${right}.${differs ? ' Different.' : ''}`
      }
      style={{ flexDirection: 'row', borderTopWidth: header ? 0 : 1, borderTopColor: t.colors.line }}
    >
      <View style={{ width: 92, padding: t.space.s3 }}>
        <Text variant="sub" color="ink2">
          {label}
        </Text>
      </View>
      {[left, right].map((v, i) => (
        <View key={i} style={cell}>
          <Text variant="sub" style={header ? { fontFamily: t.type.title3.fontFamily } : undefined}>
            {v}
          </Text>
        </View>
      ))}
    </View>
  );
}
