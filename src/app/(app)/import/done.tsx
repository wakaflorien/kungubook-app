import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { countRows, useImport } from '../../../features/import/useImport';
import { DEFAULT_FILTERS, useActivityFilters } from '../../../features/transactions/useTransactions';
import { useTheme } from '../../../theme';
import { Amount, Button, Card, FlowScreen, Text, Tile } from '../../../ui';

/** Screen 18 · What the import did. */
export default function ImportDone() {
  const t = useTheme();
  const router = useRouter();
  // Leaving clears the import, and this screen shouldn't flash empty on its way out.
  const [{ rows, account }] = useState(() => useImport.getState());
  const count = countRows(rows);
  const sum = (kind: 'in' | 'out') =>
    rows.filter((r) => r.state === 'new' && r.kind === kind).reduce((s, r) => s + r.amount, 0);
  const currency = account?.currency ?? 'RWF';

  const line = (label: string, value: React.ReactNode) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.space.s3 }}>
      <Text variant="body" color="ink2">
        {label}
      </Text>
      {typeof value === 'number' ? <Text variant="row">{value}</Text> : value}
    </View>
  );

  return (
    <FlowScreen
      title="Import complete"
      onBack={() => router.dismissTo('/')}
      backIcon="close"
      footer={
        <>
          {count.review ? (
            <Button
              block
              label={`Check ${count.review} in Activity`}
              onPress={() => {
                useActivityFilters.setState({ ...DEFAULT_FILTERS, period: 'all', statuses: ['pending_review'] });
                router.dismissTo('/activity');
              }}
            />
          ) : null}
          <Button
            block
            variant={count.review ? 'ghost' : 'primary'}
            label="Go to Activity"
            onPress={() => {
              // Statements are often older than this month, which Activity shows first.
              useActivityFilters.setState({ ...DEFAULT_FILTERS, period: 'all' });
              router.dismissTo('/activity');
            }}
          />
        </>
      }
    >
      <View style={{ alignItems: 'center', gap: t.space.s3, paddingTop: t.space.s4 }}>
        <Tile icon="task_alt" tone="brand" size={72} round />
        <Text variant="title2" accessibilityRole="header" style={{ textAlign: 'center' }}>
          {count.new === 1 ? '1 payment added' : `${count.new} payments added`}
        </Text>
        <Text variant="sub" color="ink2">
          To {account?.name}
        </Text>
      </View>
      <Card>
        <View style={{ gap: t.space.s3 }}>
          {count.review ? line('Needs review', count.review) : null}
          {count.recorded ? line('Already recorded, skipped', count.recorded) : null}
          {line('Money in', <Amount value={sum('in')} currency={currency} kind="in" />)}
          {line('Money out', <Amount value={sum('out')} currency={currency} kind="out" />)}
        </View>
      </Card>
    </FlowScreen>
  );
}
