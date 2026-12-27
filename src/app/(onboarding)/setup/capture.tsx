import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, View, useWindowDimensions } from 'react-native';
import { useAccounts } from '../../../features/accounts/useAccounts';
import { settle } from '../../../features/first-run/motion';
import { StepScreen } from '../../../features/first-run/StepScreen';
import { haptic } from '../../../platform/haptics';
import { useReduceMotion } from '../../../platform/useReduceMotion';
import { useSession } from '../../../state/session';
import { useTheme } from '../../../theme';
import { Amount, Button, Card, Text, Tile } from '../../../ui';

/** Sample messages with made-up people. `parts`: the amount and the name are the words that move. */
const MOMO = {
  from: 'MTN MoMo',
  parts: ['', '1,500 RWF', ' transferred to ', 'Jean Bosco MUGABO', ' at 2026-11-17 09:34. Fee: 100 RWF.'],
  who: 'Jean Bosco Mugabo',
  where: 'MTN MoMo, 17 Nov',
  amount: 1500,
};
const BANK = {
  from: 'your bank',
  parts: ['Your account ****5521 has been debited ', 'RWF 152,500', ' on 18-Oct-2026 at ', 'LOAN REPAYMENT', '.'],
  who: 'Loan repayment',
  where: 'Bank account, 18 Oct',
  amount: 152_500,
};

/**
 * Step 3 of 5 · Messages: shows what a payment message turns into. Nothing to set up here: recording automatically
 * is offered later from +, when there's a payment to record.
 */
export default function Capture() {
  const router = useRouter();
  const goToStep = useSession((s) => s.goToStep);
  const accounts = useAccounts().data?.data ?? [];
  const named = accounts.filter((a) => a.type === 'mobile_money' || a.type === 'bank').map((a) => a.name ?? '');
  const hasMomo = accounts.some((a) => a.type === 'mobile_money');
  const sample = !hasMomo && accounts.some((a) => a.type === 'bank') ? BANK : MOMO;
  const who = named.length === 0 || named.length > 2 ? 'your messages' : named.join(' and ');

  const next = async () => {
    await goToStep('reminders');
    router.push('/setup/reminders');
  };

  return (
    <StepScreen
      step="capture"
      title={`Let ${who} do the writing`}
      footer={<Button label="Continue" block onPress={() => void next()} />}
    >
      <MessageToLine sample={sample} />
      <Text variant="body" color="ink2">
        Tap + and paste a payment message, and KunguBook fills in the rest. You can also set it up there to record new
        messages by itself.
      </Text>
      <Text variant="sub" color="ink2">
        Message text stays on your phone. Only the amount, date and account are saved.
      </Text>
    </StepScreen>
  );
}

function MessageToLine({ sample }: { sample: typeof MOMO }) {
  const t = useTheme();
  const { fontScale } = useWindowDimensions();
  const reduce = useReduceMotion();
  const [write] = useState(() => new Animated.Value(0));

  const running = useRef<Animated.CompositeAnimation | null>(null);

  const play = useCallback(
    (delay: number) => {
      write.setValue(0);
      running.current = Animated.timing(write, {
        toValue: 1,
        duration: reduce ? 0 : 420,
        delay: reduce ? 0 : delay,
        easing: settle,
        useNativeDriver: true,
      });
      running.current.start();
    },
    [reduce, write],
  );

  useEffect(() => {
    if (reduce === null) return;
    // Long enough to see the message first, once the screen has slid in.
    play(620);
    return () => running.current?.stop();
  }, [reduce, play]);

  const replay = () => {
    haptic.tick();
    play(0);
  };

  // The words leave the message above and land on their place in the line.
  const from = (x: number, y: number) => ({
    opacity: write.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1] }),
    transform: [
      { translateX: write.interpolate({ inputRange: [0, 1], outputRange: [x, 0] }) },
      { translateY: write.interpolate({ inputRange: [0, 1], outputRange: [y, 0] }) },
    ],
  });
  const later = { opacity: write.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, 1] }) };
  const marked = { fontFamily: t.type.title3.fontFamily, color: t.colors.brandStrong };

  return (
    <View style={{ gap: t.space.s3 }}>
      <View style={{ gap: 6 }}>
        <Text variant="sub" color="ink2">
          Example from {sample.from}.{reduce === false ? ' Tap to replay.' : ''}
        </Text>
        <Pressable
          accessibilityRole={reduce === false ? 'button' : 'text'}
          disabled={reduce !== false}
          onPress={replay}
          style={({ pressed }) => ({
            backgroundColor: pressed ? t.colors.brandSoft : t.colors.surface2,
            borderRadius: t.radius.lg,
            borderBottomLeftRadius: 5,
            paddingVertical: 11,
            paddingHorizontal: 14,
            maxWidth: 330,
          })}
        >
          <Text variant="row">
            {sample.parts.map((part, i) => (
              <Text key={i} variant="row" style={i % 2 ? marked : undefined}>
                {part}
              </Text>
            ))}
          </Text>
        </Pressable>
      </View>
      <Card>
        <View
          accessible
          accessibilityLabel={`Becomes: ${sample.who}, out, ${sample.amount} RWF, ${sample.where}`}
          style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: t.space.s3 }}
        >
          <Animated.View style={later}>
            <Tile icon="north_east" tone="out" />
          </Animated.View>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 130 * Math.max(1, fontScale), gap: 2 }}>
            <Animated.View style={from(20, -70)}>
              <Text variant="row">{sample.who}</Text>
            </Animated.View>
            <Animated.View style={later}>
              <Text variant="sub" color="ink2">
                {sample.where}
              </Text>
            </Animated.View>
          </View>
          <Animated.View style={from(-170, -90)}>
            <Amount value={sample.amount} kind="out" arrow={false} />
          </Animated.View>
        </View>
      </Card>
    </View>
  );
}
