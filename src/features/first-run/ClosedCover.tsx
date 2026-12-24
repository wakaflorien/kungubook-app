import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing } from 'react-native';
import { useReduceMotion } from '../../platform/useReduceMotion';
import { greetingName, useSession } from '../../state/session';
import { useTheme } from '../../theme';
import { Button, Text } from '../../ui';
import { useAccounts } from '../accounts/useAccounts';
import { CoverPage } from './CoverPage';

/** The last page of the first run: the owner's book, closed over Home. Opening it swings the cover away. */
export function ClosedCover() {
  const t = useTheme();
  const profile = useSession((s) => s.profile);
  const openCover = useSession((s) => s.openCover);
  const count = useAccounts().data?.data.length ?? 0;
  const reduce = useReduceMotion();
  const [arrive] = useState(() => new Animated.Value(0));
  const [swing] = useState(() => new Animated.Value(0));
  const opened = useRef(false);

  useEffect(() => {
    Animated.timing(arrive, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [arrive]);

  const open = useCallback(() => {
    if (opened.current) return;
    opened.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.timing(swing, {
      toValue: 1,
      duration: reduce ? 180 : 400,
      // Something leaving may speed up on its way out.
      easing: Easing.bezier(0.3, 0, 0.8, 0.6),
      useNativeDriver: true,
    }).start(openCover);
  }, [swing, reduce, openCover]);

  // Android back opens the book too: Home is what's behind it.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      open();
      return true;
    });
    return () => sub.remove();
  }, [open]);

  const leaving = reduce
    ? { opacity: Animated.multiply(arrive, swing.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })) }
    : {
        opacity: arrive,
        transformOrigin: 'left center',
        transform: [
          { perspective: 1100 },
          { rotateY: swing.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-100deg'] }) },
        ],
      };

  return (
    <Animated.View
      accessibilityViewIsModal
      style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backfaceVisibility: 'hidden' }, leaving]}
    >
      <StatusBar style="light" />
      <CoverPage name={profile?.name ?? ''}>
        <Text variant="hero" accessibilityRole="header">
          It&apos;s yours, {greetingName(profile)}.
        </Text>
        <Text variant="body" color="ink2">
          {count
            ? `${count} ${count === 1 ? 'account' : 'accounts'} written on the first page.`
            : 'The first page is empty. Tap + inside to write on it.'}
        </Text>
        <Button label="Open my book" block onPress={open} style={{ marginTop: t.space.s2 }} />
      </CoverPage>
    </Animated.View>
  );
}
