import { Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { HeaderActions } from './nativeHeader';

export interface FlowScreenProps {
  title: string;
  /**
   * With `backIcon="close"`: a ✕ in the header (glass toolbar on iOS) that calls `onBack`.
   * Otherwise the native back button and swipe-back handle going back.
   */
  onBack?: () => void;
  backIcon?: 'back' | 'close';
  /** Edge-to-edge content above the padded part (the first-run ridge strip). */
  top?: ReactNode;
  children: ReactNode;
  /** The one primary button (and an optional ghost one), pinned to the bottom. */
  footer?: ReactNode;
  /** Center the content vertically (PIN screens). */
  centered?: boolean;
}

/** Flows and forms under a native header: scrolling content, primary action pinned to the bottom. */
export function FlowScreen({ title, onBack, backIcon = 'back', top, children, footer, centered }: FlowScreenProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  // Short pages fill the visible part exactly. On iOS the bar and the home indicator lie over the scroll view,
  // so a page as tall as the scroll view would push its last rows off the screen.
  const [frame, setFrame] = useState(0);
  const overlaid = Platform.OS === 'ios' ? headerHeight + (footer ? 0 : insets.bottom) : 0;
  const close = backIcon === 'close' && onBack;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: t.colors.bg }}
    >
      <Stack.Screen options={{ title, headerBackVisible: !close }} />
      {close ? <HeaderActions left={[{ sf: 'xmark', icon: 'close', label: 'Close', onPress: close }]} /> : null}
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        onLayout={(e) => setFrame(e.nativeEvent.layout.height)}
        contentContainerStyle={{ minHeight: Math.max(0, frame - overlaid) }}
      >
        {top}
        <View
          style={{
            flexGrow: 1,
            gap: t.space.s5,
            padding: t.space.s4,
            paddingBottom: t.space.s6,
            justifyContent: centered ? 'center' : 'flex-start',
          }}
        >
          {children}
        </View>
      </ScrollView>
      {footer ? (
        <View
          style={{
            paddingHorizontal: t.space.s4,
            paddingTop: t.space.s3,
            paddingBottom: Math.max(insets.bottom, t.space.s4),
            gap: t.space.s2,
            borderTopWidth: 1,
            borderTopColor: t.colors.line,
            backgroundColor: t.colors.bg,
          }}
        >
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
