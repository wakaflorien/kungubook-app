import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActionSheetIOS, Alert, Platform, View } from 'react-native';
import { itemAmountKind, itemTile, itemTitle } from '../../../../features/transactions/TransactionRow';
import {
  useConfirmTransaction,
  useMessageText,
  useRemoveTransaction,
  useRestoreTransaction,
  useSeparateTransfer,
  useTransaction,
} from '../../../../features/transactions/useTransactions';
import { formatMoney } from '../../../../lib/money';
import { useTheme } from '../../../../theme';
import {
  Amount,
  Badge,
  Button,
  Card,
  EmptyState,
  HeaderActions,
  ListRow,
  Screen,
  SectionHeader,
  showSnackbar,
  SourceTag,
  Text,
  Tile,
  type SourceKind,
} from '../../../../ui';

function Row({ label, value, divider }: { label: string; value: string; divider?: boolean }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: t.space.s3,
        minHeight: 48,
        alignItems: 'center',
        paddingHorizontal: t.space.s4,
        paddingVertical: 10,
        borderTopWidth: divider ? 1 : 0,
        borderTopColor: t.colors.line,
      }}
    >
      <Text variant="sub" color="ink2">
        {label}
      </Text>
      <Text variant="row" style={{ flexShrink: 1, textAlign: 'right' }} selectable>
        {value}
      </Text>
    </View>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Kigali',
  });

/** Screen 03 · Transaction detail, with actions (71) and delete with Undo (72). */
export default function TransactionDetail() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: item, isPending } = useTransaction(id);
  const remove = useRemoveTransaction();
  const restore = useRestoreTransaction();
  const confirm = useConfirmTransaction();
  const separate = useSeparateTransfer();
  const { data: message } = useMessageText(item?.transfer ? [item.transfer.out.id, item.transfer.in.id] : [id]);

  if (!item) {
    return (
      <Screen title="Transaction">
        {isPending ? null : (
          <EmptyState
            icon="receipt_long"
            title="This transaction is gone"
            body="It was deleted, maybe on another phone."
          />
        )}
      </Screen>
    );
  }

  const txn = item.txn;
  const editPath = item.transfer
    ? `/transactions/new?edit=${item.transfer.out.id}&kind=transfer`
    : `/transactions/new?edit=${txn.id}&kind=${txn.kind}`;

  // Deletes at once; the snackbar's Undo puts the rows back (both transfer legs, split parts).
  const deleteNow = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    const label = item.transfer ? 'Transfer deleted' : 'Transaction deleted';
    void remove.mutateAsync(txn.id).then((snapshot) => {
      router.back();
      if (!snapshot.length) return;
      showSnackbar({
        message: label,
        action: {
          label: 'Undo',
          onPress: () =>
            void restore
              .mutateAsync(snapshot)
              .then(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
        },
      });
    });
  };

  // Only a transfer the app linked from two messages can be separated; one added by hand was never two payments.
  const linked = !!item.transfer?.out.source_hash && !!item.transfer.in.source_hash;
  const separateNow = () => {
    void separate.mutateAsync(txn.transfer_group_id!).then(() => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
      showSnackbar({ message: 'Saved as two payments' });
    });
  };

  // Screen 71 · Actions. "Move to a project" (v1.1) and "Create a rule" (M3) arrive later.
  const openActions = () => {
    const copy = () =>
      router.push(
        `/transactions/new?copy=${item.transfer ? item.transfer.out.id : txn.id}&kind=${item.transfer ? 'transfer' : txn.kind}`,
      );
    if (Platform.OS === 'ios') {
      const actions = [
        { label: 'Copy as new transaction', run: copy },
        ...(linked ? [{ label: 'Not a transfer', run: separateNow }] : []),
        { label: item.transfer ? 'Delete transfer' : 'Delete transaction', run: deleteNow },
      ];
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: itemTitle(item),
          options: [...actions.map((a) => a.label), 'Cancel'],
          destructiveButtonIndex: actions.length - 1,
          cancelButtonIndex: actions.length,
        },
        (i) => actions[i]?.run(),
      );
    } else {
      Alert.alert(
        itemTitle(item),
        undefined,
        [
          // Android shows three buttons at most; its Back button cancels.
          linked ? { text: 'Not a transfer', onPress: separateNow } : { text: 'Cancel', style: 'cancel' },
          { text: 'Copy as new', onPress: copy },
          { text: 'Delete', style: 'destructive', onPress: deleteNow },
        ],
        { cancelable: true },
      );
    }
  };

  const currency = txn.currency;
  return (
    <Screen title="Transaction">
      <HeaderActions
        right={[
          { sf: 'pencil', icon: 'edit', label: 'Edit', onPress: () => router.push(editPath) },
          { sf: 'ellipsis', icon: 'more_horiz', label: 'More actions', onPress: openActions },
        ]}
      />

      <View style={{ alignItems: 'center', gap: t.space.s2 }}>
        <Tile {...itemTile(item)} size={72} round />
        <Text variant="title3" style={{ textAlign: 'center' }}>
          {itemTitle(item)}
        </Text>
        <Amount value={txn.amount} currency={currency} kind={itemAmountKind(item)} variant="title1" />
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
          {txn.status === 'pending_review' ? <Badge label="Needs review" tone="warn" icon="pending" /> : null}
          {txn.has_parts ? <Badge label="Split" icon="call_split" /> : null}
          <SourceTag source={(txn.source ?? 'manual') as SourceKind} />
        </View>
      </View>

      <Card variant="flush">
        <Row label="Date" value={when(txn.occurred_at)} />
        {item.transfer ? (
          <>
            <Row divider label="From" value={item.transfer.from?.name ?? '—'} />
            <Row divider label="To" value={item.transfer.to?.name ?? '—'} />
            {item.transfer.in.amount !== txn.amount ? (
              <Row divider label="Received" value={formatMoney(item.transfer.in.amount, item.transfer.in.currency)} />
            ) : null}
          </>
        ) : (
          <>
            <Row divider label="Account" value={item.account?.name ?? '—'} />
            <Row divider label="Category" value={txn.has_parts ? 'Split' : (item.category?.name ?? 'None')} />
            {txn.counterparty_text ? (
              <Row divider label={txn.kind === 'in' ? 'Received from' : 'Paid to'} value={txn.counterparty_text} />
            ) : null}
          </>
        )}
        <Row divider label="Fee" value={formatMoney(txn.fee ?? 0, currency)} />
        {typeof txn.balance_after === 'number' ? (
          <Row divider label="Balance after" value={formatMoney(txn.balance_after, currency)} />
        ) : null}
        {txn.reference ? <Row divider label="Reference" value={txn.reference} /> : null}
        {txn.note ? <Row divider label="Why" value={txn.note} /> : null}
      </Card>

      {item.parts.length ? (
        <View style={{ gap: t.space.s3 }}>
          <SectionHeader title="Split into" />
          <Card variant="flush">
            {item.parts.map((p, i) => (
              <ListRow
                key={p.txn.id}
                divider={i > 0}
                title={p.category?.name ?? 'No category'}
                subtitle={p.txn.note}
                tile={{ icon: p.category?.icon ?? 'category' }}
                end={<Amount value={p.txn.amount} currency={currency} arrow={false} />}
              />
            ))}
          </Card>
        </View>
      ) : null}

      {message ? (
        <View style={{ gap: t.space.s3 }}>
          <SectionHeader title="Original message" />
          <Card>
            <Text variant="sub" selectable>
              {message}
            </Text>
            <Text variant="sub" color="ink2" style={{ marginTop: t.space.s2 }}>
              Kept on this phone only.
            </Text>
          </Card>
        </View>
      ) : null}

      <View style={{ gap: t.space.s3 }}>
        {txn.status === 'pending_review' ? (
          <Button
            label="Confirm transaction"
            block
            loading={confirm.isPending}
            onPress={() => void confirm.mutateAsync(txn.id)}
          />
        ) : null}
        {!item.transfer ? (
          <Button
            label={txn.has_parts ? 'Change split' : 'Split'}
            variant="secondary"
            block
            onPress={() => router.push(`/transactions/${txn.id}/split`)}
          />
        ) : null}
        <Button
          label={item.transfer ? 'Delete transfer' : 'Delete transaction'}
          variant="danger"
          block
          onPress={deleteNow}
        />
      </View>
    </Screen>
  );
}
