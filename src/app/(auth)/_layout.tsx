import { Stack } from 'expo-router';
import { useNativeHeaderOptions } from '../../ui/nativeHeader';

export const unstable_settings = { anchor: 'welcome' };

/** Signed out: Welcome (no header) and the sign-in flows under native headers. */
export default function AuthLayout() {
  return (
    <Stack screenOptions={{ ...useNativeHeaderOptions(), statusBarStyle: 'auto' }}>
      {/* The navy cover runs behind the status bar (iOS reads its style from the screen, see also app/_layout). */}
      <Stack.Screen
        name="welcome"
        options={{ headerShown: false, title: 'Welcome', statusBarStyle: 'light', animation: 'none' }}
      />
    </Stack>
  );
}
