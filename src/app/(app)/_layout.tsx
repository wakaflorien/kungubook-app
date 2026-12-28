import { Stack } from 'expo-router';
import { useMessageInbox } from '../../features/capture/useMessageInbox';
import { useTheme } from '../../theme';
import { nativeHeaderOptions } from '../../ui/nativeHeader';

/** Bottom-sheet heights (fraction of the screen): opens tall, can be dragged down to the smaller one. */
const SHEET_DETENTS = [0.6, 0.94];

/** The signed-in, unlocked app: native tabs, sheets and sub-pages with native headers. */
export default function AppLayout() {
  const t = useTheme();
  useMessageInbox();
  return (
    <Stack screenOptions={nativeHeaderOptions(t)}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="add"
        options={{
          // Native bottom sheet: slides in and out, drag between heights, swipe down to close.
          headerShown: false,
          presentation: 'formSheet',
          sheetAllowedDetents: SHEET_DETENTS,
          sheetInitialDetentIndex: 'last',
          sheetGrabberVisible: true,
          sheetCornerRadius: t.radius.xl,
          contentStyle: { backgroundColor: t.colors.surface },
        }}
      />
      <Stack.Screen
        name="activity-filters"
        options={{
          headerShown: false,
          presentation: 'formSheet',
          sheetAllowedDetents: SHEET_DETENTS,
          sheetInitialDetentIndex: 'last',
          sheetGrabberVisible: true,
          sheetCornerRadius: t.radius.xl,
          contentStyle: { backgroundColor: t.colors.surface },
        }}
      />
      <Stack.Screen
        name="accounts/[id]/remove"
        options={({ route }) => ({
          headerShown: false,
          presentation: 'formSheet',
          // Tall enough for both choices, or for the few lines about deleting one that was removed before.
          sheetAllowedDetents: [(route.params as { only?: string } | undefined)?.only ? 0.45 : 0.7, 0.94],
          sheetInitialDetentIndex: 0,
          sheetGrabberVisible: true,
          sheetCornerRadius: t.radius.xl,
          contentStyle: { backgroundColor: t.colors.surface },
        })}
      />
      <Stack.Screen name="transactions/new" options={{ presentation: 'modal', headerTransparent: false }} />
      <Stack.Screen name="capture/compare" options={{ presentation: 'modal', headerTransparent: false }} />
      <Stack.Screen name="transactions/[id]/split" options={{ presentation: 'modal', headerTransparent: false }} />
      <Stack.Screen name="accounts/index" options={nativeHeaderOptions(t, { large: true })} />
      <Stack.Screen name="accounts/new" options={{ presentation: 'modal', headerTransparent: false }} />
      <Stack.Screen name="accounts/[id]/edit" options={{ presentation: 'modal', headerTransparent: false }} />
    </Stack>
  );
}
