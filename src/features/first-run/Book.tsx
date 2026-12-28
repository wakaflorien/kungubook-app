import { Animated, View, useWindowDimensions } from 'react-native';
import { cover } from '../../theme/cover';
import { Logo, Text } from '../../ui';
import { LabelPlate } from './LabelPlate';

/** The K on the phone's own splash screen (`imageWidth` in app.config.ts): the opening starts from that picture. */
const SPLASH_LOGO = 120;
/** How far the pages and the back cover show past the front one. */
const EDGE = 5;
export const SPINE = 12;

export interface BookOpening {
  /** 0: the cover fills the screen, as the splash screen. 1: the whole book is in view. */
  pullBack: Animated.Value;
  label: Animated.Value;
  /** From where the K rests on the book to the middle of the screen. */
  offset: { x: number; y: number };
  dark: boolean;
}

const bookSize = (height: number) => ({
  width: Math.round(height * 0.76),
  logo: Math.round(height * 0.27),
  /** Middle of the K, from the top of the cover. */
  middle: Math.round(height * 0.265),
});

/** Where the middle of the K sits on a book this tall. */
export function bookLogoCentre(height: number) {
  const { width, middle } = bookSize(height);
  return { x: (width + SPINE) / 2, y: middle };
}

/** Steps for a zoom that looks even: each step shrinks by the same ratio. */
const STEPS = [0, 0.2, 0.4, 0.6, 0.8, 1];
const zoom = (value: Animated.Value, from: number, to = 1) =>
  value.interpolate({ inputRange: STEPS, outputRange: STEPS.map((s) => from * (to / from) ** s) });

/** The closed book: the K and an empty label on the cover, pages and back cover behind it. */
export function Book({ height, name, opening }: { height: number; name: string; opening?: BookOpening }) {
  const screen = useWindowDimensions();
  const { width, logo, middle } = bookSize(height);
  const shape = {
    borderTopLeftRadius: 5,
    borderBottomLeftRadius: 5,
    borderTopRightRadius: 12,
    borderBottomRightRadius: 12,
  };
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
  // Big enough to cover the screen from the K outwards, rounded corners included.
  const full = 1.12 * Math.max(screen.width / (width - SPINE), screen.height / 2 / middle);

  return (
    <Animated.View
      style={[
        { width: width + EDGE * 2, height: height + EDGE * 2 },
        opening && {
          transform: [
            {
              translateX: opening.pullBack.interpolate({ inputRange: [0, 1], outputRange: [opening.offset.x, 0] }),
            },
            {
              translateY: opening.pullBack.interpolate({ inputRange: [0, 1], outputRange: [opening.offset.y, 0] }),
            },
          ],
        },
      ]}
    >
      <View style={[fill, shape, { top: EDGE * 2, left: EDGE, backgroundColor: cover.back }]} />
      <View style={[fill, shape, { top: EDGE, left: EDGE, right: EDGE, bottom: EDGE, backgroundColor: cover.paper }]} />
      <Animated.View
        style={[
          { position: 'absolute', top: 0, left: 0, width, height, backgroundColor: cover.ground, overflow: 'hidden' },
          shape,
          opening && {
            transformOrigin: [(width + SPINE) / 2, middle, 0],
            transform: [{ scale: zoom(opening.pullBack, full) }],
          },
        ]}
      >
        <View style={[fill, { right: undefined, width: SPINE, backgroundColor: cover.spine }]} />
        {opening?.dark ? (
          <Animated.View
            style={[
              fill,
              {
                backgroundColor: cover.groundDark,
                opacity: opening.pullBack.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 0, 0] }),
              },
            ]}
          />
        ) : null}
      </Animated.View>
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: (width + SPINE - SPLASH_LOGO) / 2,
            top: middle - SPLASH_LOGO / 2,
          },
          // Drawn at its splash size and scaled down, so it's sharp from the first frame.
          { transform: [{ scale: opening ? zoom(opening.pullBack, 1, logo / SPLASH_LOGO) : logo / SPLASH_LOGO }] },
        ]}
      >
        <Logo size={SPLASH_LOGO} />
      </Animated.View>
      <Animated.View
        style={{
          position: 'absolute',
          top: middle + logo / 2 + 10,
          left: SPINE,
          right: EDGE * 2,
          bottom: EDGE * 2 + 16,
          paddingHorizontal: 14,
          alignItems: 'center',
          justifyContent: 'space-between',
          opacity: opening?.label ?? 1,
        }}
      >
        <Text variant="title2" maxFontSizeMultiplier={1} accessible={false} style={{ color: cover.label }}>
          KunguBook
        </Text>
        <LabelPlate name={name} on="book" />
      </Animated.View>
    </Animated.View>
  );
}
