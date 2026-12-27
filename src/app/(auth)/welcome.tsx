import { useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, Pressable, View, useWindowDimensions } from 'react-native';
import { CoverPage } from '../../features/first-run/CoverPage';
import { PLATE_LOGO } from '../../features/first-run/LabelPlate';
import { OPENING, settle } from '../../features/first-run/motion';
import { isOpeningPending, skipOpening } from '../../features/first-run/opening';
import { useStartBook } from '../../features/first-run/useStartBook';
import { useReduceMotion } from '../../platform/useReduceMotion';
import { useTheme } from '../../theme';
import { brandMark } from '../../theme/brandMark';
import { Banner, Button, Logo, Text } from '../../ui';

/** The K on the phone's own splash screen (`imageWidth` in app.config.ts): the opening starts from that picture. */
const SPLASH_LOGO = 120;
/** The logo's tile at that size, with LogoTile's proportions. */
const TILE = SPLASH_LOGO / 0.56;

/** Screen 20 · Welcome: the closed book, with an empty label waiting for a name. */
export default function Welcome() {
  const t = useTheme();
  const router = useRouter();
  const { start, busy, failure } = useStartBook();
  const [playing, setPlaying] = useState(isOpeningPending);
  const opening = useOpening(playing, () => setPlaying(false));

  return (
    <View style={{ flex: 1 }}>
      <CoverPage
        name=""
        logoRef={opening.logoRef}
        hideLogo={playing}
        motion={playing ? opening.motion : undefined}
        onLayout={opening.onLayout}
      >
        <Text variant="hero" accessibilityRole="header">
          Every franc in one book.
        </Text>
        <Text variant="body" color="ink2">
          What you have, what you owe and who owes you. KunguBook can write down your MoMo and bank messages for you.
        </Text>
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
      </CoverPage>
      {playing ? (
        <Pressable
          accessible={false}
          onPress={opening.skip}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        >
          {/* The splash screen's forest ground gives way to the cover, and stays behind only as the logo's tile. */}
          <Animated.View
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: t.scheme === 'dark' ? brandMark.forestDark : brandMark.forest,
              opacity: opening.ground,
            }}
          />
          <Animated.View style={opening.logoStyle}>
            <View
              style={{
                position: 'absolute',
                width: TILE,
                height: TILE,
                borderRadius: TILE * 0.225,
                backgroundColor: brandMark.forest,
              }}
            />
            <Logo size={SPLASH_LOGO} />
          </Animated.View>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * The opening: the ridges are cut outward from the centre, the logo travels from the splash screen to the label,
 * and the panel rises. The splash screen stays up until everything is measured, so nothing jumps.
 */
function useOpening(playing: boolean, onDone: () => void) {
  const { width, height } = useWindowDimensions();
  const reduce = useReduceMotion();
  const logoRef = useRef<ComponentRef<typeof View>>(null);
  const running = useRef<Animated.CompositeAnimation | null>(null);
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const [motion] = useState(() => ({
    bands: Array.from({ length: OPENING.band.lastOrder + 1 }, () => new Animated.Value(0)),
    plate: new Animated.Value(0),
    panel: new Animated.Value(0),
  }));
  // Measured again if the layout settles late: the logo is retargeted, the opening is not restarted.
  const ready = spot !== null;
  const [travel] = useState(() => new Animated.Value(0));
  const [ground] = useState(() => new Animated.Value(1));

  const onLayout = useCallback(() => {
    logoRef.current?.measureInWindow((x, y) => setSpot({ x: x + PLATE_LOGO / 2, y: y + PLATE_LOGO / 2 }));
  }, []);

  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (!playing || !ready || reduce === null) return;
    skipOpening();
    if (reduce) {
      // Straight to the finished page: the splash screen gives way to it with no travel.
      done.current();
      void SplashScreen.hideAsync();
      return;
    }
    const to = (value: Animated.Value, m: { delay: number; duration: number }) =>
      Animated.timing(value, { toValue: 1, ...m, easing: settle, useNativeDriver: true });
    const show = Animated.parallel([
      ...motion.bands.map((v, i) => to(v, { delay: i * OPENING.band.stagger, duration: OPENING.band.duration })),
      Animated.timing(ground, { toValue: 0, ...OPENING.ground, useNativeDriver: true }),
      to(travel, OPENING.logo),
      to(motion.plate, OPENING.plate),
      to(motion.panel, OPENING.panel),
    ]);
    running.current = show;
    void SplashScreen.hideAsync().finally(() => show.start(() => done.current()));
    return () => show.stop();
  }, [playing, ready, reduce, motion, travel, ground]);

  const from = { x: width / 2, y: height / 2 };
  const target = spot ?? from;
  return {
    onLayout,
    logoRef,
    motion,
    ground,
    skip: () => running.current?.stop(),
    logoStyle: {
      position: 'absolute' as const,
      left: from.x - TILE / 2,
      top: from.y - TILE / 2,
      width: TILE,
      height: TILE,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      transform: [
        { translateX: travel.interpolate({ inputRange: [0, 1], outputRange: [0, target.x - from.x] }) },
        { translateY: travel.interpolate({ inputRange: [0, 1], outputRange: [0, target.y - from.y] }) },
        { scale: travel.interpolate({ inputRange: [0, 1], outputRange: [1, PLATE_LOGO / TILE] }) },
      ],
    },
  };
}
