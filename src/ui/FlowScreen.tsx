import { Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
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
  const { scroll, onScroll, typing } = useKeyboardRoom(Platform.OS === 'ios' ? headerHeight : 0);
  // In a sheet the page starts lower than the screen does, which the keyboard's height has to be corrected for.
  const { height: screen } = useWindowDimensions();
  const [page, setPage] = useState(screen);
  const close = backIcon === 'close' && onBack;

  return (
    <KeyboardAvoidingView
      // On Android too: the app draws edge to edge, so the system no longer shrinks the page for the keyboard.
      behavior="padding"
      keyboardVerticalOffset={Math.max(0, screen - page)}
      onLayout={(e) => setPage(e.nativeEvent.layout.height)}
      style={{ flex: 1, backgroundColor: t.colors.bg }}
    >
      <Stack.Screen options={{ title, headerBackVisible: !close }} />
      {close ? <HeaderActions left={[{ sf: 'xmark', icon: 'close', label: 'Close', onPress: close }]} /> : null}
      <ScrollView
        ref={scroll}
        onScroll={onScroll}
        scrollEventThrottle={32}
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
            // The keyboard covers the home indicator, so its room goes to the page.
            paddingBottom: typing ? t.space.s3 : Math.max(insets.bottom, t.space.s4),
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

/** Room under a field for its error message, when the page scrolls to show the field above the keyboard. */
const UNDER_FIELD = 40;

/** Keeps the field being typed in above the keyboard and the pinned button. */
function useKeyboardRoom(headerHeight: number) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const showField = () => {
      const page = scroll.current;
      const field = TextInput.State.currentlyFocusedInput();
      if (!page || !field) return;
      page.getNativeScrollRef()?.measureInWindow((_x, pageTop, _w, pageHeight) => {
        field.measureInWindow((_fx, top, _fw, height) => {
          const hidden = top + height + UNDER_FIELD - (pageTop + pageHeight);
          // A tall field stops under the header, so its first line stays in view.
          const room = top - pageTop - headerHeight;
          const by = Math.min(hidden, room);
          if (by > 0) page.scrollTo({ y: offset.current + by });
        });
      });
    };
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setTyping(true)),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false)),
      Keyboard.addListener('keyboardDidShow', () => {
        // Android sends this while the page is still shrinking, so measure once it has settled.
        if (ios) showField();
        else timer = setTimeout(showField, 120);
      }),
    ];
    return () => {
      clearTimeout(timer);
      subs.forEach((s) => s.remove());
    };
  }, [headerHeight]);

  return {
    scroll,
    typing,
    onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
      offset.current = e.nativeEvent.contentOffset.y;
    },
  };
}
