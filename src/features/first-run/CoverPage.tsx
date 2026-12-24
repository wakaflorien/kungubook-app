import type { ComponentRef, ReactNode, Ref } from 'react';
import { Animated, ScrollView, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';
import { CoverPattern } from './CoverPattern';
import { LabelPlate } from './LabelPlate';

export interface CoverPageProps {
  name: string;
  /** The panel under the cover: heading, a line or two, and the buttons. */
  children: ReactNode;
  logoRef?: Ref<ComponentRef<typeof View>>;
  hideLogo?: boolean;
  /** Set only while the opening plays. */
  motion?: { bands: Animated.Value[]; plate: Animated.Value; panel: Animated.Value };
  onLayout?: (e: LayoutChangeEvent) => void;
}

/** The closed book: the zigzag cover edge to edge, the label plate, and a panel at the bottom. */
export function CoverPage({ name, children, logoRef, hideLogo, motion, onLayout }: CoverPageProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  return (
    <View onLayout={onLayout} style={{ flex: 1, backgroundColor: t.colors.navy }}>
      <CoverPattern width={width} height={height} centre={height < 700 ? 120 : 190} reveal={motion?.bands} />
      <Animated.View
        style={{
          flex: 1,
          justifyContent: 'flex-end',
          alignItems: 'flex-start',
          padding: t.space.s4,
          paddingTop: insets.top,
          opacity: motion?.plate ?? 1,
        }}
      >
        <LabelPlate name={name} logoRef={logoRef} hideLogo={hideLogo} />
      </Animated.View>
      <Animated.View
        style={{
          maxHeight: '74%',
          backgroundColor: t.colors.bg,
          transform: [{ translateY: motion?.panel.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) ?? 0 }],
        }}
      >
        <ScrollView
          alwaysBounceVertical={false}
          contentContainerStyle={{
            padding: t.space.s4,
            paddingTop: t.space.s6,
            paddingBottom: Math.max(insets.bottom, t.space.s4),
            gap: t.space.s3,
          }}
        >
          {children}
        </ScrollView>
      </Animated.View>
    </View>
  );
}
