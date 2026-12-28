import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { repos } from '../../../config/data';
import { canReadScreenshots, checkScreenshots, pickScreenshots } from '../../../features/capture/screenshots';
import { clearCapture, tidyName, useCapture, useScreenshots } from '../../../features/capture/useCapture';
import { useLocalMutation, useLocalQuery } from '../../../features/ledger/useLocalQuery';
import { dayLabel } from '../../../features/transactions/TransactionRow';
import { dayKey } from '../../../lib/ledger';
import { useTheme } from '../../../theme';
import { Amount, Badge, Banner, Button, Card, FlowScreen, ListRow, showSnackbar, Text } from '../../../ui';

/** Screen 14b · Read screenshots: every payment message in them, checked against what's saved, added in one tap. */
export default function Screenshots() {
  const t = useTheme();
  const router = useRouter();
  const found = useScreenshots((s) => s.found);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ title: string; body: string }>();

  // The text is only needed while this flow is open.
  useEffect(
    () => () => {
      clearCapture();
      useScreenshots.setState({ found: [] });
    },
    [],
  );

  // Runs again after each save, so a payment added from the form shows as recorded.
  const { data: payments = [] } = useLocalQuery(['screenshots', found.map((f) => f.parsed.source_hash)], () =>
    checkScreenshots(repos, found),
  );
  const ready = payments.flatMap((p) => (p.state === 'new' ? [p] : []));
  const left = payments.some((p) => p.state === 'check');
  const save = useLocalMutation(() => repos.transactions.createFromMessages(ready));

  const choose = async () => {
    setProblem(undefined);
    setBusy(true);
    try {
      const read = await pickScreenshots();
      if (!read) return;
      useScreenshots.setState({ found: read.map((m) => ({ ...m, screenshot: true })) });
      if (!read.length)
        setProblem({
          title: 'No payments found',
          body: 'Choose screenshots where the whole payment message shows, not just part of it.',
        });
    } catch {
      setProblem({ title: "Couldn't read the screenshots", body: 'Try again, or paste the message instead.' });
    } finally {
      setBusy(false);
    }
  };

  const add = () => {
    const count = ready.length;
    save.mutate(undefined, {
      onSuccess: () => {
        showSnackbar({ message: count === 1 ? '1 payment added' : `${count} payments added` });
        if (!left) router.back();
      },
      onError: () => setProblem({ title: 'Nothing was added', body: 'Something went wrong while saving. Try again.' }),
    });
  };

  const chooseButton = (variant: 'primary' | 'ghost') => (
    <Button
      block
      variant={variant}
      label={found.length ? 'Choose other screenshots' : 'Choose screenshots'}
      onPress={() => void choose()}
      disabled={busy || !canReadScreenshots}
    />
  );

  return (
    <FlowScreen
      title="Read screenshots"
      footer={
        ready.length ? (
          <>
            <Button
              block
              label={ready.length === 1 ? 'Add 1 payment' : `Add ${ready.length} payments`}
              onPress={add}
              disabled={busy || save.isPending}
            />
            {chooseButton('ghost')}
          </>
        ) : (
          chooseButton('primary')
        )
      }
    >
      {canReadScreenshots ? null : (
        <Banner tone="warn" title="Not available in Expo Go" body="Reading screenshots needs the installed app." />
      )}
      {problem ? <Banner tone="warn" title={problem.title} body={problem.body} /> : null}
      {found.length ? null : (
        <Text variant="body" color="ink2">
          Open your payment messages, take a screenshot, and choose it here. One screenshot can hold several payments,
          and you can choose up to 10. They&apos;re read on this phone and never uploaded.
        </Text>
      )}
      {busy ? <ActivityIndicator accessibilityLabel="Reading the screenshots" color={t.colors.brand} /> : null}
      {payments.length ? (
        <View style={{ gap: t.space.s3 }}>
          <Card variant="flush">
            {payments.map((p, i) => {
              const { parsed } = p.read;
              return (
                <ListRow
                  key={parsed.source_hash}
                  divider={i > 0}
                  title={tidyName(parsed.counterparty_text) || (parsed.kind === 'in' ? 'Money in' : 'Money out')}
                  subtitle={[
                    parsed.date_guessed ? 'No date' : dayLabel(dayKey(parsed.occurred_at)),
                    p.account?.name ?? 'Choose account',
                  ].join(' · ')}
                  end={
                    <>
                      <Amount value={parsed.amount} currency={parsed.currency} kind={parsed.kind} />
                      {p.state === 'check' ? <Badge label="Check" tone="warn" /> : null}
                      {p.state === 'recorded' ? <Badge label="Already recorded" /> : null}
                    </>
                  }
                  onPress={
                    p.state === 'recorded'
                      ? undefined
                      : () => {
                          useCapture.setState({ read: p.read, draft: null });
                          router.push('/transactions/new?capture=1');
                        }
                  }
                />
              );
            })}
          </Card>
          <Text variant="sub" color="ink2">
            {left
              ? 'Tap the ones marked Check: something is missing, or a similar payment is already recorded.'
              : 'Tap a payment to change it before adding.'}
          </Text>
        </View>
      ) : null}
    </FlowScreen>
  );
}
