import type { ReactNode } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';
import { cover } from '../../theme/cover';
import { Logo, Text } from '../../ui';
import { SPINE } from './Book';
import { LabelPlate } from './LabelPlate';

/** The closed book up close: the cover edge to edge, its label, and a panel with the words and buttons. */
export function CoverPage({ name, children }: { name: string; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  return (
    <View style={{ flex: 1, backgroundColor: cover.ground }}>
      <View
        style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: SPINE * 1.5, backgroundColor: cover.spine }}
      />
      <View
        style={{
          flex: 1,
          overflow: 'hidden',
          padding: t.space.s6,
          paddingLeft: t.space.s6 + SPINE * 1.5,
          paddingTop: insets.top + t.space.s4,
        }}
      >
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: t.space.s3 }}>
          <Logo size={Math.min(132, height * 0.13)} />
          <Text variant="title1" maxFontSizeMultiplier={1.2} accessible={false} style={{ color: cover.label }}>
            KunguBook
          </Text>
        </View>
        {name.trim() ? <LabelPlate name={name} onCover /> : null}
      </View>
      <View style={{ maxHeight: '74%', backgroundColor: t.colors.bg }}>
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
      </View>
    </View>
  );
}
