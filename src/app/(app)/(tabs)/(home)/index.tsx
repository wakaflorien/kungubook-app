import { useRouter } from 'expo-router';
import { ActionSheetIOS, Alert, Platform, Pressable, View } from 'react-native';
import { env } from '../../../../config/env';
import { Balance, BalanceToggle } from '../../../../features/accounts/Balance';
import { useAccounts } from '../../../../features/accounts/useAccounts';
import { ShortcutOffer } from '../../../../features/capture/ShortcutOffer';
import { useCapture } from '../../../../features/capture/useCapture';
import { useWaitingMessages } from '../../../../features/capture/useMessageInbox';
import { ExpoGoBanner } from '../../../../features/security/ExpoGoBanner';
import { SyncBanner } from '../../../../features/sync/SyncBanner';
import { TransactionRow } from '../../../../features/transactions/TransactionRow';
import { useTransactions } from '../../../../features/transactions/useTransactions';
import { isQuietBook } from '../../../../lib/first-run/quiet-book';
import { formatMoney } from '../../../../lib/money';
import { useBalances } from '../../../../state/balances';
import { greetingName, useSession } from '../../../../state/session';
import { useTheme } from '../../../../theme';
import { Banner, Button, Card, EmptyState, Icon, Screen, SectionHeader, Text } from '../../../../ui';
import { HeaderActions } from '../../../../ui/nativeHeader';

function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function longDate(now = new Date()) {
  return now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Account menu (Settings arrives in M6): a native action sheet on iOS, a Material dialog on Android. */
function useAccountMenu() {
  const { profile, signOut } = useSession();
  const message = isQuietBook(profile?.email)
    ? 'This test book has no password, so signing out erases it for good.'
    : `${profile?.email ?? 'You'} will need the password to sign in again. Data saved on this phone is removed.`;
  const leave = () =>
    void signOut().catch(() => Alert.alert("Couldn't sign out", 'Close KunguBook, open it again and retry.'));
  return () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: profile?.name,
          message,
          options: ['Sign out', 'Cancel'],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
        },
        (i) => {
          if (i === 0) leave();
        },
      );
    } else {
      Alert.alert('Sign out of KunguBook?', message, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: () => leave() },
      ]);
    }
  };
}

/**
 * The total, hidden until the eye is tapped. The card opens Accounts, where each balance is listed.
 * The eye sits beside the card's button, not inside it, so screen readers reach both.
 */
function HeroCard({ total, count, currency }: { total: number; count: number; currency: string }) {
  const t = useTheme();
  const router = useRouter();
  const shown = useBalances((s) => s.shown);
  const from = count === 0 ? 'No accounts in the total' : `From ${count} ${count === 1 ? 'account' : 'accounts'}`;
  return (
    <View>
      <Card
        variant="hero"
        accessibilityLabel={`Total balance, ${shown ? formatMoney(total, currency) : 'hidden'}. ${from}. Opens accounts`}
        onPress={() => router.push('/accounts')}
      >
        <Text variant="label" color="onNavy2" style={{ paddingRight: 44 }}>
          Total balance
        </Text>
        <View style={{ marginTop: t.space.s3 }}>
          <Balance value={total} currency={currency} variant="hero" color="onNavy" />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: t.space.s3 }}>
          <Text variant="sub" color="onNavy2" style={{ flexShrink: 1 }}>
            {from}
          </Text>
          <Icon name="chevron_right" size={20} color="onNavy2" />
        </View>
      </Card>
      <View style={{ position: 'absolute', top: t.space.s2, right: t.space.s2 }}>
        <BalanceToggle color="onNavy2" pressedColor="navy2" />
      </View>
    </View>
  );
}

/** Screen 06 · loading: grey blocks shaped like the rows that are coming. */
function RowsSkeleton({ rows = 3 }: { rows?: number }) {
  const t = useTheme();
  return (
    <Card variant="flush" accessibilityLabel="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <View
          key={i}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: t.space.s3,
            padding: t.space.s4,
            borderTopWidth: i ? 1 : 0,
            borderTopColor: t.colors.line,
          }}
        >
          <View style={{ width: 40, height: 40, borderRadius: t.radius.md, backgroundColor: t.colors.surface2 }} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ width: '60%', height: 14, borderRadius: t.radius.sm, backgroundColor: t.colors.surface2 }} />
            <View style={{ width: '40%', height: 12, borderRadius: t.radius.sm, backgroundColor: t.colors.surface2 }} />
          </View>
          <View style={{ width: 72, height: 14, borderRadius: t.radius.sm, backgroundColor: t.colors.surface2 }} />
        </View>
      ))}
    </Card>
  );
}

/** Home's "Recent": the latest five, transfers shown once. A book with nothing in it yet offers the first one. */
function Recent({ hasAccounts }: { hasAccounts: boolean }) {
  const t = useTheme();
  const router = useRouter();
  const { data, isPending, refetch } = useTransactions({ limit: 5 });
  // Without an account there is nothing to add to: "Add your first account" above is the one next step.
  if (!hasAccounts && !data?.length) return null;
  return (
    <View style={{ gap: t.space.s3 }}>
      <SectionHeader
        title="Recent"
        action={
          data?.length ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.navigate('/activity')}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text variant="row" color="brand" style={{ fontFamily: t.type.title3.fontFamily }}>
                See all
              </Text>
            </Pressable>
          ) : undefined
        }
      />
      {isPending ? (
        <RowsSkeleton />
      ) : data?.length ? (
        <Card variant="flush">
          {data.slice(0, 5).map((item, i) => (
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
          {data ? (
            <EmptyState
              icon="receipt_long"
              title="No activities yet"
              body="The latest ones you add, paste or import show up here."
              action={{ label: 'Add an activity', onPress: () => router.push('/add') }}
            />
          ) : (
            <EmptyState
              icon="error"
              tone="danger"
              title="Couldn't load your activities"
              body="They are still saved on this phone. Try again, or close KunguBook and open it again."
              action={{ label: 'Try again', onPress: () => void refetch() }}
            />
          )}
        </Card>
      )}
    </View>
  );
}

/** Received messages the app wouldn't record by itself. Opens them one at a time on "Check details". */
function WaitingMessages() {
  const router = useRouter();
  const waiting = useWaitingMessages((s) => s.waiting);
  const first = waiting[0];
  if (!first) return null;
  return (
    <Banner
      tone="warn"
      title={waiting.length === 1 ? 'Check a payment message' : `Check ${waiting.length} payment messages`}
      body="We weren't sure enough to record it."
      action={{
        label: 'Check',
        onPress: () => {
          useCapture.setState({ read: first, draft: null });
          router.push('/transactions/new?capture=1');
        },
      }}
    />
  );
}

function HeroSkeleton() {
  const t = useTheme();
  return (
    <Card variant="hero" accessibilityLabel="Loading balance">
      <View style={{ width: 110, height: 14, borderRadius: t.radius.sm, backgroundColor: t.colors.navy2 }} />
      <View
        style={{
          width: 220,
          height: 36,
          borderRadius: t.radius.sm,
          backgroundColor: t.colors.navy2,
          marginTop: t.space.s4,
        }}
      />
    </Card>
  );
}

export default function HomeScreen() {
  const t = useTheme();
  const router = useRouter();
  const { data, isPending, isError, error, refetch, isRefetching } = useAccounts();

  const profile = useSession((s) => s.profile);
  const name = greetingName(profile);
  const openAccountMenu = useAccountMenu();

  return (
    <Screen title={name ? `Hi, ${name}` : 'Home'} refreshing={isRefetching} onRefresh={() => void refetch()}>
      <HeaderActions
        left={[
          { sf: 'person.crop.circle', icon: 'account_circle', label: 'Account and sign out', onPress: openAccountMenu },
        ]}
      />
      <Text variant="sub" color="ink2" style={{ marginBottom: -t.space.s4 }}>
        {greeting()} · {longDate()}
      </Text>
      <ExpoGoBanner />
      <SyncBanner />
      <WaitingMessages />
      <ShortcutOffer />
      {isPending ? (
        <>
          <HeroSkeleton />
          <RowsSkeleton />
        </>
      ) : isError && !data ? (
        <Card>
          <View style={{ gap: t.space.s3 }}>
            <View style={{ flexDirection: 'row', gap: t.space.s2, alignItems: 'center' }}>
              <Icon name="cloud_off" color="danger" />
              <Text variant="row" style={{ flex: 1 }}>
                Couldn&apos;t load your balances
              </Text>
            </View>
            <Text variant="sub" color="ink2">
              {env.appEnv === 'mock'
                ? `Start the mock server with “pnpm mock”, then try again. (${error.message})`
                : 'Check your connection and try again.'}
            </Text>
            <Button label="Try again" variant="secondary" size="sm" onPress={() => void refetch()} />
          </View>
        </Card>
      ) : data ? (
        <>
          {data.data.length ? (
            <HeroCard
              total={data.total.amount}
              currency={data.total.currency}
              count={data.data.filter((a) => a.include_in_total).length}
            />
          ) : (
            <Card>
              <EmptyState
                icon="account_balance_wallet"
                title="Add your first account"
                body="Mobile money, bank, card or cash: add where you keep money to see your total here."
                action={{ label: 'Add account', onPress: () => router.push('/accounts/new') }}
              />
            </Card>
          )}
          <Recent hasAccounts={data.data.length > 0} />
        </>
      ) : null}
    </Screen>
  );
}
