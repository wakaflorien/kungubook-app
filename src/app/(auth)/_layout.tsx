import { Stack } from 'expo-router';
import { useOpeningPending } from '../../features/first-run/opening';
import { useNativeHeaderOptions } from '../../ui/nativeHeader';

export const unstable_settings = { anchor: 'welcome' };

/** Signed out: Welcome (no header) and the sign-in flows under native headers. */
export default function AuthLayout() {
  const onSplash = useOpeningPending();
  return (
    <Stack screenOptions={{ ...useNativeHeaderOptions(), statusBarStyle: 'auto' }}>
      {/* Light on the green splash screen, then the theme's own (iOS reads it from the screen, see also app/_layout). */}
      <Stack.Screen
        name="welcome"
        options={{
          headerShown: false,
          title: 'Welcome',
          statusBarStyle: onSplash ? 'light' : 'auto',
          animation: 'none',
        }}
      />
    </Stack>
  );
}
