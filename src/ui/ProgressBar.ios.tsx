import { ProgressView } from '@expo/ui/swift-ui';
import { tint } from '@expo/ui/swift-ui/modifiers';
import { View } from 'react-native';
import { useTheme } from '../theme';
import type { ProgressBarProps } from './ProgressBar';
import { SwiftHost } from './SwiftHost';

/** iOS: a native linear ProgressView in the brand colour. */
export function ProgressBar({ value, accessibilityLabel }: ProgressBarProps) {
  const t = useTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={accessibilityLabel}>
      <SwiftHost matchContents={{ vertical: true }} style={{ alignSelf: 'stretch' }}>
        <ProgressView value={value} modifiers={[tint(t.colors.brand)]} />
      </SwiftHost>
    </View>
  );
}
