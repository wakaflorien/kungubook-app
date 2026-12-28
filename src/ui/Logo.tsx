import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { brandMark, letter, ridge, viewBox } from '../theme/brandMark';

const TONES = {
  /** Forest, navy and other dark grounds. */
  onDark: { letter: brandMark.cream, ridge: brandMark.gold },
  /** App background, white and other light grounds. */
  onLight: { letter: brandMark.forest, ridge: brandMark.goldDeep },
} as const;

export interface LogoProps {
  /** Width and height. The mark fills the square, so leave clear space around it. */
  size: number;
  tone?: keyof typeof TONES;
}

/**
 * The zigzag K on a transparent ground. Same crop as assets/splash-icon.png, so at the splash's
 * imageWidth it lines up with the launch screen. Hidden from screen readers: name the app in text.
 */
export function Logo({ size, tone = 'onDark' }: LogoProps) {
  const c = TONES[tone];
  return (
    <Svg
      width={size}
      height={size}
      viewBox={viewBox}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path d={letter} fill={c.letter} />
      <Path d={ridge} fill={c.ridge} />
    </Svg>
  );
}

/** The mark on its forest tile, like the app icon. Works on any ground in both themes. */
export function LogoTile({ size }: { size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.225,
        borderCurve: 'continuous',
        backgroundColor: brandMark.forest,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Logo size={size * 0.56} />
    </View>
  );
}
