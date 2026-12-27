import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { brandMark } from '../theme/brandMark';

const LETTER = [
  'M284 244H402V780H284Q248 780 248 744V280Q248 244 284 244Z',
  'M378 512L646 244H806V250L544 512L806 774V780H646Z',
];
const RIDGE = 'M598 512L806 304V434L728 512L806 590V720Z';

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
      viewBox="248 233 558 558"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {LETTER.map((d) => (
        <Path key={d} d={d} fill={c.letter} />
      ))}
      <Path d={RIDGE} fill={c.ridge} />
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
        backgroundColor: brandMark.forest,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Logo size={size * 0.56} />
    </View>
  );
}
