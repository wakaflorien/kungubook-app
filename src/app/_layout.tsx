import '../platform/polyfills';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import {
  MaterialSymbolsRounded_400Regular,
  MaterialSymbolsRounded_500Medium_Filled,
} from '@expo-google-fonts/material-symbols-rounded';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider as NavigationThemeProvider,
  Stack,
  usePathname,
  useRootNavigationState,
  useRouter,
  useSegments,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, LogBox, Platform, View } from 'react-native';
import { queryClient } from '../config/api';
import { ClosedCover } from '../features/first-run/ClosedCover';
import { skipOpening, useOpeningPending } from '../features/first-run/opening';
import { DatabaseProblemScreen } from '../features/security/DatabaseProblemScreen';
import { useSyncLoop } from '../features/sync/useSyncLoop';
import { createAutoLock } from '../lib/security/auto-lock';
import { useBalances } from '../state/balances';
import { useSession, type OnboardingStep } from '../state/session';
import { ThemeProvider, useTheme } from '../theme';
import { brandMark, splashSize } from '../theme/brandMark';
import { Button, EmptyState, Logo, SnackbarHost } from '../ui';

void SplashScreen.preventAutoHideAsync();

// Dev-only React Navigation notice when a protected group mounts (sign-in, unlock). Each group's layout
// routes itself once mounted, so nothing is lost; hiding it keeps the toast off the pinned buttons.
LogBox.ignoreLogs(["The action 'ROUTE_NAMES_CHANGED'"]);

/** Where each status lives. Groups don't change URLs, so onboarding screens sit under /setup. */
const GROUP = { signedOut: '(auth)', onboarding: '(onboarding)', locked: '(locked)', ready: '(app)' } as const;
const target = (status: keyof typeof GROUP, step: OnboardingStep) =>
  ({ signedOut: '/welcome', onboarding: `/setup/${step}`, locked: '/lock', ready: '/' })[status];
// (The onboarding layout re-checks the step once its navigator has mounted.)

/** Sends the user to the right group whenever the session status changes (sign-in, lock, sign-out…). */
function useStatusRoute() {
  const status = useSession((s) => s.status);
  const step = useSession((s) => s.step);
  const segments = useSegments();
  const pathname = usePathname();
  const router = useRouter();
  const ready = !!useRootNavigationState()?.key;
  const routedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || status === 'booting') return;
    // On every status change go to that status's screen (e.g. the saved onboarding step),
    // and also whenever the user ends up outside the allowed group.
    if (routedFor.current !== status || segments[0] !== GROUP[status]) {
      routedFor.current = status;
      // Already there on a cold start: replacing it would slide a second copy in over the opening.
      if (segments[0] === GROUP[status] && pathname === target(status, step)) return;
      router.replace(target(status, step));
    }
    // Only react to status and group changes, not to every step change inside onboarding.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, status, segments[0]]);
}

/** Locks after the idle time in the background, and hides the screen in the app switcher (TRD §8). */
function useAutoLockAndCover() {
  const [covered, setCovered] = useState(false);
  const [autoLock] = useState(createAutoLock);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const { status, lock } = useSession.getState();
      if (state === 'active') {
        setCovered(false);
        if (autoLock.onForeground()) lock();
      } else {
        if (status === 'ready' || status === 'locked') setCovered(true);
        if (state === 'background') {
          autoLock.onBackground();
          // Balances are hidden each time the app is opened again, even before it locks.
          useBalances.getState().hide();
        }
      }
    });
    return () => sub.remove();
  }, [autoLock]);
  return covered;
}

function PrivacyCover() {
  const t = useTheme();
  return (
    <View
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: t.scheme === 'dark' ? brandMark.forestDark : brandMark.forest,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Logo size={splashSize} />
    </View>
  );
}

function UpgradeRequired() {
  const t = useTheme();
  const store =
    Platform.OS === 'ios'
      ? 'https://apps.apple.com/app/kungubook'
      : 'https://play.google.com/store/apps/details?id=app.kungubook.mobile';
  return (
    <View
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: t.colors.bg,
        justifyContent: 'center',
        padding: t.space.s4,
      }}
    >
      <EmptyState
        icon="system_update"
        title="Update KunguBook"
        body="This version is too old to talk to KunguBook. Update the app to keep your money in sync."
      />
      <Button label="Open the store" block onPress={() => void Linking.openURL(store)} />
    </View>
  );
}

function Navigator() {
  const t = useTheme();
  const status = useSession((s) => s.status);
  const upgradeRequired = useSession((s) => s.upgradeRequired);
  const coverClosed = useSession((s) => s.coverClosed) && status === 'ready';
  const onSplash = useOpeningPending();
  useStatusRoute();
  const covered = useAutoLockAndCover();

  // Locking or signing out hides balances too.
  useEffect(() => {
    if (status !== 'ready') useBalances.getState().hide();
  }, [status]);
  useSyncLoop(status === 'ready' || status === 'onboarding');

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(t.colors.bg);
  }, [t.colors.bg]);

  // React Navigation's theme drives native headers: its `dark` flag sets the header's light/dark style
  // (glass buttons, search field) and `card` paints opaque headers. Left at the default, headers stay
  // light (white) in dark mode.
  const navigationTheme = useMemo(() => {
    const base = t.scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: t.colors.brand,
        background: t.colors.bg,
        card: t.colors.bg,
        text: t.colors.ink,
        border: t.colors.line,
        notification: t.colors.danger,
      },
    };
  }, [t]);

  const statusBar = t.scheme === 'dark' || coverClosed || onSplash ? 'light' : 'dark';

  return (
    <NavigationThemeProvider value={navigationTheme}>
      <StatusBar style={statusBar} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: t.colors.bg },
          // On Android a screen without its own style can fall back to white icons, whatever the theme.
          statusBarStyle: Platform.OS === 'android' ? statusBar : undefined,
        }}
      >
        <Stack.Protected guard={status === 'signedOut'}>
          {/* On a cold start Welcome takes over from the splash screen in place, with no slide. */}
          <Stack.Screen name="(auth)" options={{ animation: onSplash ? 'none' : 'default' }} />
        </Stack.Protected>
        <Stack.Protected guard={status === 'onboarding'}>
          {/* The same book on both sides, so it stays put while the page around it changes. */}
          <Stack.Screen name="(onboarding)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={status === 'locked'}>
          <Stack.Screen name="(locked)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={status === 'ready'}>
          <Stack.Screen
            name="(app)"
            options={{
              animation: 'fade',
              statusBarStyle: Platform.OS === 'android' ? statusBar : coverClosed ? 'light' : 'auto',
            }}
          />
        </Stack.Protected>
      </Stack>
      {coverClosed ? <ClosedCover /> : null}
      <SnackbarHost />
      {upgradeRequired ? <UpgradeRequired /> : null}
      {covered ? <PrivacyCover /> : null}
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    MaterialSymbolsRounded_400Regular,
    MaterialSymbolsRounded_500Medium_Filled,
  });
  const status = useSession((s) => s.status);
  const databaseProblem = useSession((s) => s.databaseProblem);

  useEffect(() => {
    void useSession.getState().boot();
  }, []);

  const ready = (fontsLoaded || !!fontError) && status !== 'booting';
  useEffect(() => {
    if (!ready) return;
    const session = useSession.getState();
    if (session.status !== 'signedOut' || session.databaseProblem) {
      skipOpening();
      // Coming back: the splash screen melts into the lock screen instead of cutting to it.
      SplashScreen.setOptions({ fade: true, duration: 220 });
      void SplashScreen.hideAsync();
      return;
    }
    // Welcome hides the splash screen itself, once its opening is measured and ready to take over.
    // If something else opened (a password-reset link), don't leave the splash up.
    const id = setTimeout(() => void SplashScreen.hideAsync(), 1200);
    return () => clearTimeout(id);
  }, [ready]);

  if (!ready) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider appearance="system">
        {databaseProblem ? <DatabaseProblemScreen problem={databaseProblem} /> : <Navigator />}
      </ThemeProvider>
    </QueryClientProvider>
  );
}
