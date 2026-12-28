import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { DatabaseProblem } from '../../db/open';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme';
import { Button, EmptyState } from '../../ui';

const TEXT: Record<DatabaseProblem, { title: string; body: string }> = {
  not_encrypted: {
    title: "This copy of KunguBook isn't safe to use",
    body: "It can't encrypt your records, so it won't open them. Install KunguBook from the App Store or Google Play.",
  },
  key_missing: {
    title: "Your records can't be opened",
    body: 'The key that unlocks them is not on this phone. This can happen after moving to a new phone.',
  },
  unreadable: {
    title: "Your records can't be opened",
    body: 'The file on this phone is damaged, or its key has changed. Nothing has been deleted.',
  },
};

/** Shown instead of the app when the ledger can't be opened safely (TRD §8). Restoring a backup joins it in L2. */
export function DatabaseProblemScreen({ problem }: { problem: DatabaseProblem }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { boot, eraseBook } = useSession();
  const [busy, setBusy] = useState(false);

  const run = (work: () => Promise<void>) => {
    setBusy(true);
    void work()
      .catch(() => Alert.alert("That didn't work", 'Close KunguBook, open it again and retry.'))
      .finally(() => setBusy(false));
  };
  const startAgain = () =>
    Alert.alert('Erase and start again?', "The records on this phone will be deleted. This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Erase', style: 'destructive', onPress: () => run(eraseBook) },
    ]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: t.colors.bg,
        justifyContent: 'center',
        padding: t.space.s4,
        paddingTop: insets.top,
        paddingBottom: Math.max(insets.bottom, t.space.s4),
        gap: t.space.s2,
      }}
    >
      <EmptyState icon="lock" tone="warn" {...TEXT[problem]} />
      <Button label="Try again" block disabled={busy} onPress={() => run(boot)} />
      {problem === 'not_encrypted' ? null : (
        <Button label="Erase and start again" variant="ghost" block disabled={busy} onPress={startAgain} />
      )}
    </View>
  );
}
