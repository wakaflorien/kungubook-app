import { Stack } from 'expo-router';
import { Platform } from 'react-native';
import { useOpeningPending } from '../../features/first-run/opening';
import { useNativeHeaderOptions } from '../../ui/nativeHeader';

export const unstable_settings = { anchor: 'welcome' };

/** Signed out: Welcome (no header) and the sign-in flows under native headers. */
export default function AuthLayout() {
  const onSplash = useOpeningPending();
  // Android takes its style from the root stack (app/_layout): there a screen's 'auto' means white icons.
  const ios = Platform.OS === 'ios';
  return (
    <Stack screenOptions={{ ...useNativeHeaderOptions(), statusBarStyle: ios ? 'auto' : undefined }}>
      {/* Light on the green splash screen, then the theme's own (iOS reads it from the screen, see also app/_layout). */}
      <Stack.Screen
        name="welcome"
        options={{
          headerShown: false,
          title: 'Welcome',
          statusBarStyle: ios ? (onSplash ? 'light' : 'auto') : undefined,
          animation: 'none',
        }}
      />
    </Stack>
  );
}
