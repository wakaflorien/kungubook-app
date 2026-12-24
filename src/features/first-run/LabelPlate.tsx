import type { ComponentRef, Ref } from 'react';
import { View } from 'react-native';
import { useTheme } from '../../theme';
import { LogoTile, Text } from '../../ui';

export const PLATE_LOGO = 28;

/** The label on the book's cover: whose book it is. */
export function LabelPlate({
  name,
  logoRef,
  hideLogo,
}: {
  name: string;
  logoRef?: Ref<ComponentRef<typeof View>>;
  hideLogo?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={name ? `KunguBook. This book belongs to ${name}` : 'KunguBook. No name on the label yet'}
      style={{
        width: 236,
        maxWidth: '100%',
        paddingHorizontal: 14,
        paddingVertical: t.space.s3,
        borderRadius: t.radius.sm,
        backgroundColor: t.colors.surface,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.s2 }}>
        <View ref={logoRef} collapsable={false} style={{ opacity: hideLogo ? 0 : 1 }}>
          <LogoTile size={PLATE_LOGO} />
        </View>
        <Text variant="title3" maxFontSizeMultiplier={1.6}>
          KunguBook
        </Text>
      </View>
      <Text variant="sub" color="ink2" maxFontSizeMultiplier={1.6} style={{ marginTop: 10 }}>
        This book belongs to
      </Text>
      <View
        style={{
          minHeight: 34,
          justifyContent: 'flex-end',
          borderBottomWidth: 1,
          borderBottomColor: t.colors.lineStrong,
        }}
      >
        <Text
          variant="title2"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          maxFontSizeMultiplier={1.4}
          style={{ paddingBottom: 4 }}
        >
          {name || ' '}
        </Text>
      </View>
    </View>
  );
}
