import { Stack, usePathname, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ONBOARDING_STEPS, useSession } from '../../state/session';
import { useNativeHeaderOptions } from '../../ui/nativeHeader';

export const unstable_settings = { anchor: 'setup/profile' };

/** Onboarding (US-01): the five steps of a new book, or only the PIN after a sign-in on a new phone. */
export default function OnboardingLayout() {
  const headerOptions = useNativeHeaderOptions();
  const router = useRouter();
  const pathname = usePathname();

  const [restoring, setRestoring] = useState(() => useSession.getState().step !== 'profile');

  // The group opens on its anchor. Once this navigator exists, go to the saved step: straight to the PIN after a
  // sign-in, or back where the user left off, with the earlier steps underneath so Back still works.
  useEffect(() => {
    const { step, mode } = useSession.getState();
    if (pathname === `/setup/${step}`) return;
    if (mode === 'returning') router.replace(`/setup/${step}`);
    else for (const s of ONBOARDING_STEPS.slice(1, ONBOARDING_STEPS.indexOf(step) + 1)) router.push(`/setup/${s}`);
    // Only on mount: later steps are pushed by the screens themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // No slide while the saved steps are put back.
  useEffect(() => {
    if (!restoring) return;
    const timer = setTimeout(() => setRestoring(false), 600);
    return () => clearTimeout(timer);
  }, [restoring]);

  return (
    <Stack screenOptions={{ ...headerOptions, animation: restoring ? 'none' : 'default' }}>
      <Stack.Screen name="setup/profile" />
      <Stack.Screen name="setup/accounts" />
      <Stack.Screen name="setup/add-account" options={{ presentation: 'modal', headerTransparent: false }} />
      <Stack.Screen name="setup/capture" />
      <Stack.Screen name="setup/reminders" />
      <Stack.Screen name="setup/pin" />
    </Stack>
  );
}
