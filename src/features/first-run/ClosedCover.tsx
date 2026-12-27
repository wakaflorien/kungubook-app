import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { haptic } from '../../platform/haptics';
import { useReduceMotion } from '../../platform/useReduceMotion';
import { greetingName, useSession } from '../../state/session';
import { useTheme } from '../../theme';
import { Button, Text } from '../../ui';
import { useAccounts } from '../accounts/useAccounts';
import { CoverPage } from './CoverPage';
import { settle } from './motion';

/** The eye is this many cover widths away; the angles below are worked out for it. */
const EYE = 6;
/** Pulled this far across (0 closed, 1 gone), the cover turns until its free edge is right under the finger. */
const TURN = {
  inputRange: [0, 0.04, 0.1, 0.25, 0.5, 0.75, 1],
  outputRange: ['0deg', '-27deg', '-35deg', '-48deg', '-65deg', '-78deg', '-90deg'],
};

/**
 * The last page of the first run: the owner's book, closed over Home. It opens like a book: drag the cover to the
 * left, or tap the button. The drag is the phone's own paging scroll, so it follows the finger, takes a flick and can
 * be caught half-way; the cover stays pinned to its left edge and turns by as much as it was pulled.
 */
export function ClosedCover() {
  const t = useTheme();
  const profile = useSession((s) => s.profile);
  const openCover = useSession((s) => s.openCover);
  const count = useAccounts().data?.data.length ?? 0;
  const reduce = useReduceMotion();
  const [arrive] = useState(() => new Animated.Value(0));
  const [swing] = useState(() => new Animated.Value(0));
  const [pulled] = useState(() => new Animated.Value(0));
  const { width } = useWindowDimensions();
  const opened = useRef(false);

  useEffect(() => {
    Animated.timing(arrive, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [arrive]);

  // The cover lifts once and settles, to show that it opens.
  useEffect(() => {
    if (reduce !== false) return;
    const lift = Animated.sequence([
      Animated.timing(swing, { toValue: 0.02, duration: 320, delay: 900, easing: settle, useNativeDriver: true }),
      Animated.timing(swing, { toValue: 0, duration: 380, easing: settle, useNativeDriver: true }),
    ]);
    lift.start();
    return () => lift.stop();
  }, [reduce, swing]);

  const open = useCallback(() => {
    if (opened.current) return;
    opened.current = true;
    haptic.snap();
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

  // The finger takes over from the hint.
  const grab = () =>
    Animated.timing(swing, { toValue: 0, duration: 120, easing: settle, useNativeDriver: true }).start();
  const settled = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (opened.current || nativeEvent.contentOffset.x < width - 1) return;
    opened.current = true;
    haptic.snap();
    openCover();
  };

  const turned = Animated.add(swing, Animated.multiply(pulled, 1 / width));
  const leaving = reduce
    ? { opacity: Animated.multiply(arrive, swing.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })) }
    : {
        opacity: arrive,
        transformOrigin: 'left center',
        transform: [
          { translateX: pulled },
          { perspective: width * EYE },
          { rotateY: turned.interpolate({ ...TURN, extrapolate: 'clamp' }) },
        ],
      };

  return (
    <Animated.ScrollView
      accessibilityViewIsModal
      horizontal
      pagingEnabled
      bounces={false}
      overScrollMode="never"
      showsHorizontalScrollIndicator={false}
      contentInsetAdjustmentBehavior="never"
      // With Reduce Motion the button fades the cover away instead.
      scrollEnabled={reduce === false}
      scrollEventThrottle={16}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: pulled } } }], { useNativeDriver: true })}
      onScrollBeginDrag={grab}
      onScrollEndDrag={settled}
      onMomentumScrollEnd={settled}
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
    >
      <Animated.View style={[{ width, backfaceVisibility: 'hidden' }, leaving]}>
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
      <View style={{ width }} />
    </Animated.ScrollView>
  );
}
