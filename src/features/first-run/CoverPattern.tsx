import { memo, useMemo } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  BAND_HEIGHT,
  COVER_WIDTH,
  LOZENGE_HEIGHT,
  bandPaths,
  coverBands,
  lozengePath,
  type BandTone,
} from '../../lib/first-run/pattern';
import { useTheme, type ColorName } from '../../theme';

const TONE: Record<BandTone, [ColorName, ColorName]> = {
  pale: ['onNavy2', 'onNavy'],
  quiet: ['navy2', 'navyMid'],
  emerald: ['ridge', 'ridgeShade'],
};

export interface CoverPatternProps {
  width: number;
  height: number;
  /** Where the centre line sits, in points from the top. */
  centre: number;
  /** One value per band, innermost first (0 hidden, 1 in place). Leave out for a still cover. */
  reveal?: Animated.Value[];
}

/** The zigzag cover on navy. Each band is its own small drawing, so the opening moves only native layers. */
export const CoverPattern = memo(function CoverPattern({ width, height, centre, reveal }: CoverPatternProps) {
  const t = useTheme();
  const scale = width / COVER_WIDTH;
  const bands = useMemo(() => coverBands(height / scale, centre / scale), [height, centre, scale]);
  const down = useMemo(() => bandPaths(COVER_WIDTH, true), []);
  const up = useMemo(() => bandPaths(COVER_WIDTH, false), []);

  const motion = (order: number, from: number) => {
    const value = reveal?.[Math.min(order, reveal.length - 1)];
    if (!value) return undefined;
    return {
      opacity: value,
      transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }],
    };
  };

  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width,
        height,
        overflow: 'hidden',
        backgroundColor: t.colors.navy,
      }}
    >
      {bands.map((b) => {
        const [first, second] = b.down ? down : up;
        const [a, c] = TONE[b.tone];
        return (
          <Animated.View
            key={b.key}
            style={[{ position: 'absolute', left: 0, top: b.top * scale }, motion(b.order, b.down ? -14 : 14)]}
          >
            <Svg
              width={width}
              height={BAND_HEIGHT * scale}
              viewBox={`0 0 ${COVER_WIDTH} ${BAND_HEIGHT}`}
              preserveAspectRatio="none"
            >
              <Path d={first} fill={t.colors[a]} />
              <Path d={second} fill={t.colors[c]} />
            </Svg>
          </Animated.View>
        );
      })}
      <Animated.View
        style={[{ position: 'absolute', left: 0, top: centre - (LOZENGE_HEIGHT / 2) * scale }, motion(0, 0)]}
      >
        <Svg
          width={width}
          height={LOZENGE_HEIGHT * scale}
          viewBox={`0 0 ${COVER_WIDTH} ${LOZENGE_HEIGHT}`}
          preserveAspectRatio="none"
        >
          <Path d={lozengePath(COVER_WIDTH)} fill={t.colors.ridgeLit} />
        </Svg>
      </Animated.View>
    </View>
  );
});
