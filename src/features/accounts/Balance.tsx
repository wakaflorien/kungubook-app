import { View } from 'react-native';
import { useBalances } from '../../state/balances';
import { useTheme, type ColorName } from '../../theme';
import { Amount, IconButton, Text, type AmountProps } from '../../ui';

/** A balance that follows the show/hide switch. Movements (transactions) use `Amount` directly. */
export function Balance(props: Pick<AmountProps, 'value' | 'currency' | 'variant' | 'color'>) {
  const shown = useBalances((s) => s.shown);
  return <Amount {...props} hidden={!shown} />;
}

/** The show/hide switch for every balance. */
export function BalanceToggle({ color = 'ink2', pressedColor }: { color?: ColorName; pressedColor?: ColorName }) {
  const { shown, toggle } = useBalances();
  return (
    <IconButton
      icon={shown ? 'visibility_off' : 'visibility'}
      label={shown ? 'Hide balances' : 'Show balances'}
      color={color}
      pressedColor={pressedColor}
      onPress={toggle}
    />
  );
}

/** The large balance at the top of a screen. The switch sits by the label, so a long amount has the full width. */
export function BalanceHeading({ label, value, currency }: { label: string; value: number; currency?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.space.s2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.s2 }}>
        <Text variant="sub" color="ink2" style={{ flex: 1 }}>
          {label}
        </Text>
        {/* Keeps the 44px target without making the row taller, and lines the icon up with the edge. */}
        <View style={{ marginVertical: -10, marginRight: -10 }}>
          <BalanceToggle />
        </View>
      </View>
      <Balance value={value} currency={currency} variant="hero" />
    </View>
  );
}
