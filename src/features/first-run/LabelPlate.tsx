import { View } from 'react-native';
import { useTheme } from '../../theme';
import { cover } from '../../theme/cover';
import { Text } from '../../ui';

/** The paper label on the book's cover: whose book it is. Only for places where the name is known or being typed. */
export function LabelPlate({ name }: { name: string }) {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={name ? `KunguBook. This book belongs to ${name}` : 'KunguBook. Your name goes on this label'}
      style={{
        width: '100%',
        paddingHorizontal: 14,
        paddingVertical: t.space.s3,
        borderRadius: t.radius.sm,
        backgroundColor: cover.label,
      }}
    >
      <Text variant="sub" maxFontSizeMultiplier={1.6} style={{ color: cover.labelInk2 }}>
        This book belongs to
      </Text>
      <View
        style={{
          minHeight: 34,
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
          maxFontSizeMultiplier={1.4}
          style={{ paddingBottom: 4, color: name ? cover.labelInk : cover.labelInk2 }}
        >
          {name || 'Your name'}
        </Text>
      </View>
    </View>
  );
}
