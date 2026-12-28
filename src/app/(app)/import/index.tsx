import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAccounts } from '../../../features/accounts/useAccounts';
import { FileProblem, forget, pickStatement, readStatement, type PickedFile } from '../../../features/import/files';
import { checkImport, clearImport, openTable, useImport } from '../../../features/import/useImport';
import { isUsable, type StatementField } from '../../../lib/statements';
import { useTheme } from '../../../theme';
import { Banner, Button, Card, EmptyState, FlowScreen, Input, ListRow, SectionHeader, Select, Text } from '../../../ui';

const FIELDS: { field: StatementField; label: string }[] = [
  { field: 'date', label: 'Date' },
  { field: 'description', label: 'Description' },
  { field: 'out', label: 'Money out' },
  { field: 'in', label: 'Money in' },
  { field: 'reference', label: 'Reference' },
  { field: 'fee', label: 'Fee' },
  { field: 'balance', label: 'Balance' },
];
const NONE = 'none';

/** Screen 16 · Import a statement: the account, the file and its columns. */
export default function ImportSource() {
  const t = useTheme();
  const router = useRouter();
  const { data: accounts } = useAccounts();
  const { fileName, table, header, map, lastAccountId } = useImport();
  const [accountId, setAccountId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  /** A PDF waiting for its password. */
  const [locked, setLocked] = useState<{ file: PickedFile; wrong: boolean } | null>(null);
  const [password, setPassword] = useState('');
  const [editing, setEditing] = useState(false);
  const waiting = useRef<PickedFile | null>(null);

  // Nothing from the file stays once this flow is closed.
  useEffect(
    () => () => {
      if (waiting.current) forget(waiting.current.file);
      clearImport();
    },
    [],
  );

  const list = accounts?.data ?? [];
  // The person's own choice first, then where this kind of file went last time.
  const account = list.find((a) => a.id === accountId) ?? list.find((a) => a.id === lastAccountId) ?? list[0];

  const open = async (file: PickedFile, secret?: string) => {
    setBusy(true);
    setProblem(undefined);
    let keep = false;
    try {
      const result = await readStatement(file, secret);
      if (result === 'locked') {
        keep = true;
        waiting.current = file;
        setLocked({ file, wrong: secret !== undefined });
        return;
      }
      setLocked(null);
      await openTable(file.name, result);
      setEditing(!isUsable(useImport.getState().map));
    } catch (e) {
      setLocked(null);
      setProblem(e instanceof FileProblem ? e.message : "We couldn't read this file. Try a CSV or Excel file.");
    } finally {
      // The password is used once and never kept.
      setPassword('');
      if (!keep) {
        forget(file.file);
        waiting.current = null;
      }
      setBusy(false);
    }
  };

  const choose = async () => {
    const file = await pickStatement().catch(() => null);
    if (!file) return;
    if (waiting.current) forget(waiting.current.file);
    waiting.current = null;
    setLocked(null);
    clearImport();
    await open(file);
  };

  const preview = async () => {
    if (!account) return;
    setBusy(true);
    setProblem(undefined);
    try {
      if (await checkImport(account)) router.push('/import/preview');
      else {
        setEditing(true);
        setProblem("We couldn't find any payments with these columns. Check them below.");
      }
    } catch {
      setProblem("We couldn't compare this file with your records. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (accounts && !list.length) {
    return (
      <FlowScreen title="Import a statement" centered>
        <EmptyState
          icon="account_balance_wallet"
          title="Add an account first"
          body="Payments in a statement belong to an account."
          action={{ label: 'Add account', onPress: () => router.push('/accounts/new') }}
        />
      </FlowScreen>
    );
  }

  const names = table?.[header] ?? [];
  const columns = [
    { value: NONE, label: 'None' },
    ...names.map((n, i) => ({ value: String(i), label: n || `Column ${i + 1}` })),
  ];
  const matched = FIELDS.filter((f) => map[f.field] !== undefined);

  return (
    <FlowScreen
      title="Import a statement"
      footer={
        table ? (
          <Button block label="Preview" onPress={() => void preview()} disabled={busy || !isUsable(map)} />
        ) : locked ? (
          <Button block label="Open" onPress={() => void open(locked.file, password)} disabled={busy || !password} />
        ) : (
          <Button block label="Choose file" onPress={() => void choose()} disabled={busy || !account} />
        )
      }
    >
      <Text variant="body" color="ink2">
        Choose a CSV, Excel or PDF statement from your bank or mobile money. It&apos;s read on this phone and never
        uploaded.
      </Text>
      {problem ? <Banner tone="danger" title="Check this file" body={problem} /> : null}
      {account ? (
        <Select
          label="Import into"
          value={account.id}
          options={list.map((a) => ({ value: a.id, label: a.name ?? 'Account' }))}
          onChange={setAccountId}
        />
      ) : null}
      {busy ? <ActivityIndicator accessibilityLabel="Reading the file" color={t.colors.brand} /> : null}
      {locked ? (
        <Input
          label="PDF password"
          secure
          value={password}
          onChangeText={setPassword}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          error={locked.wrong && !password ? "That password didn't open the file. Try again." : undefined}
          help="Your bank sets it, often your phone or account number. It's used once and not saved."
        />
      ) : null}
      {table ? (
        <>
          <Card variant="flush">
            <ListRow
              title={fileName}
              subtitle={`${table.length - header - 1} rows`}
              tile={{ icon: 'description', tone: 'brand' }}
              end={<Button size="sm" variant="secondary" label="Replace" onPress={() => void choose()} />}
            />
          </Card>
          <View style={{ gap: t.space.s3 }}>
            <SectionHeader title="Columns" />
            {editing ? (
              FIELDS.map(({ field, label }) => (
                <Select
                  key={field}
                  label={label}
                  value={map[field] === undefined ? NONE : String(map[field])}
                  options={columns}
                  onChange={(v) => useImport.setState({ map: { ...map, [field]: v === NONE ? undefined : Number(v) } })}
                />
              ))
            ) : (
              <Card>
                <View style={{ gap: t.space.s3 }}>
                  {matched.map(({ field, label }) => (
                    <View key={field} style={{ flexDirection: 'row', gap: t.space.s3 }}>
                      <Text variant="body" color="ink2" style={{ flex: 1 }}>
                        {label}
                      </Text>
                      <Text variant="row" style={{ flex: 1, textAlign: 'right' }} numberOfLines={1}>
                        {names[map[field]!]}
                      </Text>
                    </View>
                  ))}
                  <Button size="sm" variant="secondary" label="Change columns" onPress={() => setEditing(true)} />
                </View>
              </Card>
            )}
            <Text variant="sub" color="ink2">
              If one column holds both directions, choose it for money out and money in. Your columns and account are
              remembered for this kind of file.
            </Text>
          </View>
        </>
      ) : null}
    </FlowScreen>
  );
}
