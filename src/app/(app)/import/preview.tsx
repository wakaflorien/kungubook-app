import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView } from 'react-native';
import type { ImportState } from '../../../db/repositories';
import { countRows, saveImport, useImport } from '../../../features/import/useImport';
import { useLocalMutation } from '../../../features/ledger/useLocalQuery';
import { dayLabel } from '../../../features/transactions/TransactionRow';
import { dayKey } from '../../../lib/ledger';
import { useTheme } from '../../../theme';
import { Amount, Badge, Banner, Button, Card, Chip, FlowScreen, ListRow, Text } from '../../../ui';

const SHOWN = 50;
const LABEL: Record<ImportState, string> = { new: 'New', recorded: 'Already recorded', review: 'Need you' };

/** Screen 17 · What the import will do, before anything is saved. */
export default function ImportPreview() {
  const t = useTheme();
  const router = useRouter();
  const { rows, account, fileName, unreadable } = useImport();
  const count = useMemo(() => countRows(rows), [rows]);
  const [filter, setFilter] = useState<ImportState | null>(null);
  const save = useLocalMutation(saveImport);

  const shown = filter ? rows.filter((r) => r.state === filter) : rows;
  const adding = count.new + count.review;

  return (
    <FlowScreen
      title="Preview"
      footer={
        adding ? (
          <Button
            block
            label={`Import ${adding} ${adding === 1 ? 'payment' : 'payments'}`}
            disabled={save.isPending}
            onPress={() => save.mutate(undefined, { onSuccess: () => router.replace('/import/done') })}
          />
        ) : (
          <Button block label="Done" onPress={() => router.dismissTo('/')} />
        )
      }
    >
      <Text variant="sub" color="ink2">
        {fileName} into {account?.name}
      </Text>
      {save.isError ? (
        <Banner tone="danger" title="Nothing was imported" body="Something went wrong while saving. Try again." />
      ) : null}
      {adding ? null : <Banner title="Everything is already recorded" body="There is nothing to add from this file." />}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        // Without this it stretches to fill the screen above a short list.
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: t.space.s2 }}
      >
        {(['new', 'recorded', 'review'] as const)
          .filter((s) => count[s])
          .map((s) => (
            <Chip
              key={s}
              label={LABEL[s]}
              count={count[s]}
              selected={filter === s}
              onPress={() => setFilter(filter === s ? null : s)}
            />
          ))}
      </ScrollView>
      {count.review ? (
        <Text variant="sub" color="ink2">
          “Need you” means a similar payment is already recorded. These are added as Needs review, and don&apos;t count
          until you confirm them.
        </Text>
      ) : null}
      {unreadable ? (
        <Banner
          tone="warn"
          title={unreadable === 1 ? '1 row was left out' : `${unreadable} rows were left out`}
          body={
            unreadable === 1
              ? "We couldn't read it as a payment. It may be a total. If not, go back and check the columns."
              : "We couldn't read them as payments. They may be totals. If not, go back and check the columns."
          }
        />
      ) : null}
      <Card variant="flush">
        {shown.slice(0, SHOWN).map((r, i) => (
          <ListRow
            key={r.source_hash}
            divider={i > 0}
            title={r.description || (r.kind === 'in' ? 'Money in' : 'Money out')}
            subtitle={dayLabel(dayKey(r.occurred_at))}
            end={
              <>
                <Amount value={r.amount} currency={account?.currency ?? 'RWF'} kind={r.kind} />
                {r.state === 'new' ? null : (
                  <Badge label={LABEL[r.state]} tone={r.state === 'review' ? 'warn' : undefined} />
                )}
              </>
            }
          />
        ))}
      </Card>
      {shown.length > SHOWN ? (
        <Text variant="sub" color="ink2" style={{ textAlign: 'center' }}>
          Showing {SHOWN} of {shown.length}
        </Text>
      ) : null}
    </FlowScreen>
  );
}
