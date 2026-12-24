import { View } from 'react-native';
import Svg, { Path, Polygon } from 'react-native-svg';
import { mark } from '../theme/mark';

/** The zigzag K on a transparent background. Needs a dark surface behind it. */
export function Logo({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="227 212 600 600">
      <Polygon points="378,512 646,244 806,244 806,250 544,512 806,774 806,780 646,780" fill={mark.letter} />
      <Path d="M284 244H402V780H284Q248 780 248 744V280Q248 244 284 244Z" fill={mark.letter} />
      <Polygon points="598,512 806,304 806,434 728,512 806,590 806,720" fill={mark.ridge} />
    </Svg>
  );
}

/** The mark on its own tile, for light surfaces. */
export function LogoTile({ size }: { size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.23,
        backgroundColor: mark.tile,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Logo size={size * 0.62} />
    </View>
  );
}
