import { useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Book, bookLogoCentre } from '../../features/first-run/Book';
import { OPENING, settle } from '../../features/first-run/motion';
import { isOpeningPending, skipOpening } from '../../features/first-run/opening';
import { useStartBook } from '../../features/first-run/useStartBook';
import { ExpoGoBanner } from '../../features/security/ExpoGoBanner';
import { useReduceMotion } from '../../platform/useReduceMotion';
import { useTheme } from '../../theme';
import { Banner, Button, Text } from '../../ui';

/** Screen 20 · Welcome: one closed book, and one thing to do. */
export default function Welcome() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const { start, busy, failure } = useStartBook();
  const [playing, setPlaying] = useState(isOpeningPending);
  // With large text the words need the room more than the book does.
  const bookHeight = Math.round(Math.min(340, height * (fontScale > 1.5 ? 0.3 : 0.38)));
  const { bookRef, onLayout, skip, book, words } = useOpening(playing, bookHeight, () => setPlaying(false));

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <ScrollView
        alwaysBounceVertical={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + t.space.s5,
          paddingBottom: Math.max(insets.bottom, t.space.s4),
          paddingHorizontal: t.space.s4,
          gap: t.space.s6,
        }}
      >
        {/* Above the words while it still fills the screen. */}
        <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', zIndex: 1 }}>
          <View ref={bookRef} collapsable={false} onLayout={onLayout}>
            <Book height={bookHeight} opening={playing ? book : undefined} />
          </View>
        </View>
        <Animated.View style={[{ gap: t.space.s3 }, playing && words]}>
          <Text variant="hero" accessibilityRole="header">
            Every franc in one book.
          </Text>
          <Text variant="body" color="ink2">
            What you have, what you owe and who owes you. KunguBook can write down your MoMo and bank messages for you.
          </Text>
          <ExpoGoBanner />
          {failure ? <Banner tone="danger" title="Couldn't start your book" body={failure} /> : null}
          <Button
            label="Start my book"
            block
            loading={busy}
            onPress={() => void start()}
            style={{ marginTop: t.space.s2 }}
          />
          <Button
            label="I already have an account"
            variant="ghost"
            block
            disabled={busy}
            onPress={() => router.push('/sign-in')}
          />
        </Animated.View>
      </ScrollView>
      {playing ? (
        <Pressable
          accessible={false}
          onPress={skip}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        />
      ) : null}
    </View>
  );
}

/**
 * The opening: the splash screen draws back and turns out to be the cover of a book. One movement around the K, which
 * never leaves the cover. The splash screen stays up until the book is measured, so nothing jumps.
 */
function useOpening(playing: boolean, bookHeight: number, onDone: () => void) {
  const { width, height } = useWindowDimensions();
  const t = useTheme();
  const reduce = useReduceMotion();
  const bookRef = useRef<ComponentRef<typeof View>>(null);
  const running = useRef<Animated.CompositeAnimation | null>(null);
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const [motion] = useState(() => ({
    pullBack: new Animated.Value(0),
    title: new Animated.Value(0),
    words: new Animated.Value(0),
  }));
  const ready = spot !== null;

  // Measured again if the layout settles late: the book is retargeted, the opening is not restarted.
  const onLayout = useCallback(() => {
    bookRef.current?.measureInWindow((x, y) => setSpot({ x, y }));
  }, []);

  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (!playing || !ready || reduce === null) return;
    skipOpening();
    if (reduce) {
      // Straight to the finished page: the splash screen fades into it with no travel.
      SplashScreen.setOptions({ fade: true, duration: 220 });
      done.current();
      void SplashScreen.hideAsync();
      return;
    }
    const to = (value: Animated.Value, m: { delay: number; duration: number }) =>
      Animated.timing(value, { toValue: 1, ...m, easing: settle, useNativeDriver: true });
    const show = Animated.parallel([
      to(motion.pullBack, OPENING.pullBack),
      to(motion.title, OPENING.title),
      to(motion.words, OPENING.words),
    ]);
    running.current = show;
    void SplashScreen.hideAsync().finally(() => show.start(() => done.current()));
    return () => show.stop();
  }, [playing, ready, reduce, motion]);

  const k = bookLogoCentre(bookHeight);
  return {
    onLayout,
    bookRef,
    skip: () => running.current?.stop(),
    book: {
      pullBack: motion.pullBack,
      title: motion.title,
      offset: spot ? { x: width / 2 - spot.x - k.x, y: height / 2 - spot.y - k.y } : { x: 0, y: 0 },
      dark: t.scheme === 'dark',
    },
    words: {
      opacity: motion.words,
      transform: [{ translateY: motion.words.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
    },
  };
}
