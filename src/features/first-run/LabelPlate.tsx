import { View } from 'react-native';
import { useTheme } from '../../theme';
import { cover } from '../../theme/cover';
import { LogoTile, Text } from '../../ui';

export interface LabelPlateProps {
  name: string;
  /** Where it's stuck: on the small book, on the cover up close, or alone (then it carries the logo itself). */
  on?: 'book' | 'cover';
}

/** The paper label on the book's cover: whose book it is. */
export function LabelPlate({ name, on }: LabelPlateProps) {
  const t = useTheme();
  const small = on === 'book';
  return (
    <View
      accessible
      accessibilityLabel={name ? `KunguBook. This book belongs to ${name}` : 'KunguBook. No name on the label yet'}
      style={{
        width: on ? '100%' : 236,
        maxWidth: '100%',
        paddingHorizontal: small ? t.space.s3 : 14,
        paddingVertical: small ? 10 : t.space.s3,
        borderRadius: small ? 4 : t.radius.sm,
        backgroundColor: cover.label,
      }}
    >
      {on ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.s2, marginBottom: 10 }}>
          <LogoTile size={28} />
          <Text variant="title3" maxFontSizeMultiplier={1.6} style={{ color: cover.labelInk }}>
            KunguBook
          </Text>
        </View>
      )}
      <Text variant="sub" maxFontSizeMultiplier={small ? 1 : 1.6} style={{ color: cover.labelInk2 }}>
        This book belongs to
      </Text>
      <View
        style={{
          minHeight: small ? 26 : 34,
          justifyContent: 'flex-end',
          borderBottomWidth: 1,
          borderBottomColor: cover.labelLine,
        }}
      >
        <Text
          variant="title2"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          maxFontSizeMultiplier={small ? 1 : 1.4}
          style={{ paddingBottom: 4, color: cover.labelInk }}
        >
          {name || ' '}
        </Text>
      </View>
    </View>
  );
}
