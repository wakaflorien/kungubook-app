import { useEffect, useState } from 'react';
import { Animated, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useReduceMotion } from '../../platform/useReduceMotion';
import { useTheme } from '../../theme';
import { cover } from '../../theme/cover';

const HEIGHT = 40;
const PEAK = 78;
const facets = (i: number): [string, string] => {
  const x = i * PEAK;
  const mid = x + PEAK / 2;
  const end = x + PEAK;
  return [`M${x} 32L${mid} 8V20L${x} 44Z`, `M${mid} 8L${end} 32V44L${mid} 20Z`];
};

function Peaks({ from, to, total, lit }: { from: number; to: number; total: number; lit?: boolean }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  return (
    <Svg width={width} height={HEIGHT} viewBox={`0 0 ${PEAK * total} ${HEIGHT}`} preserveAspectRatio="none">
      {Array.from({ length: to - from }, (_, k) => {
        const [a, b] = facets(from + k);
        return [
          <Path key={`a${k}`} d={a} fill={lit ? t.colors.ridgeLit : cover.pressed} />,
          <Path key={`b${k}`} d={b} fill={lit ? t.colors.ridgeLitShade : cover.pressedShade} />,
        ];
      })}
    </Svg>
  );
}

/** Setup progress as a ridge: one peak per step, and the newest lights up when the step arrives. */
export function StepStrip({ step, total }: { step: number; total: number }) {
  const reduce = useReduceMotion();
  const [glow] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduce === null) return;
    const light = Animated.timing(glow, {
      toValue: 1,
      duration: reduce ? 0 : 250,
      delay: reduce ? 0 : 300,
      useNativeDriver: true,
    });
    light.start();
    return () => light.stop();
  }, [glow, reduce]);

  const layer = { position: 'absolute', top: 0, left: 0 } as const;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Setup"
      accessibilityValue={{ min: 0, max: total, now: step, text: `Step ${step} of ${total}` }}
      style={{ height: HEIGHT, backgroundColor: cover.ground, overflow: 'hidden' }}
    >
      <View style={layer}>
        <Peaks from={0} to={total} total={total} />
      </View>
      <View style={layer}>
        <Peaks from={0} to={step - 1} total={total} lit />
      </View>
      <Animated.View style={[layer, { opacity: glow }]}>
        <Peaks from={step - 1} to={step} total={total} lit />
      </Animated.View>
    </View>
  );
}
