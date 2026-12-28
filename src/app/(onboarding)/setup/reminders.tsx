import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import { api, kv } from '../../../config/api';
import { settle } from '../../../features/first-run/motion';
import { StepScreen } from '../../../features/first-run/StepScreen';
import { registerDevice, requestNotificationPermission } from '../../../platform/push';
import { useReduceMotion } from '../../../platform/useReduceMotion';
import { useSession } from '../../../state/session';
import { useTheme } from '../../../theme';
import { Amount, Button, Card, Icon, LogoTile, Text } from '../../../ui';

/** An example week: a payment due on the last day, and the three days KunguBook would speak up. */
const WEEK = ['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed'].map((day, i) => ({
  day,
  date: 11 + i,
  bell: i === 0 || i >= 6,
  due: i === 7,
}));

const RINGS = WEEK.filter((d) => d.bell).map((d) => d.date);

/** The three days ring in order, as the sentence above says, and then the notification drops in. Plays once. */
function useReminderDemo() {
  const reduce = useReduceMotion();
  const [bells] = useState(() => RINGS.map(() => new Animated.Value(0)));
  const [notice] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduce === null) return;
    const show = (value: Animated.Value, delay: number, duration: number) =>
      Animated.timing(value, {
        toValue: 1,
        delay: reduce ? 0 : delay,
        duration: reduce ? 0 : duration,
        easing: settle,
        useNativeDriver: true,
      });
    // Starts once the screen has slid in.
    const play = Animated.parallel([
      ...bells.map((bell, i) => show(bell, 550 + i * 240, 220)),
      show(notice, 550 + bells.length * 240, 320),
    ]);
    play.start();
    return () => play.stop();
  }, [reduce, bells, notice]);
  return { bells, notice };
}

/** Screen 25 · Reminders (step 4 of 5): ask for notification permission, register the device for push. */
export default function Reminders() {
  const t = useTheme();
  const router = useRouter();
  const goToStep = useSession((s) => s.goToStep);
  const [busy, setBusy] = useState(false);
  const { bells, notice } = useReminderDemo();

  const next = async () => {
    await goToStep('pin');
    router.push('/setup/pin');
  };

  const turnOn = async () => {
    setBusy(true);
    try {
      await requestNotificationPermission();
      // Registers this phone (POST /me/devices) with its push token when there is one.
      await registerDevice(api, kv).catch(() => undefined);
    } finally {
      setBusy(false);
      await next();
    }
  };

  return (
    <StepScreen
      step="reminders"
      title="Know before it's due"
      footer={
        <>
          <Button label="Turn on reminders" block loading={busy} onPress={() => void turnOn()} />
          <Button label="Not now" variant="ghost" block disabled={busy} onPress={() => void next()} />
        </>
      }
    >
      <Text variant="body" color="ink2">
        For money you owe and money owed to you, KunguBook reminds you a week before, the day before and on the day.
      </Text>
      <Card style={{ padding: t.space.s2 }}>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel="Example: a payment due Wednesday 18 November, with reminders on the 11th, 17th and 18th"
          style={{ flexDirection: 'row', gap: 2 }}
        >
          {WEEK.map((d) => {
            const ring = d.bell ? bells[RINGS.indexOf(d.date)] : undefined;
            return (
              <View
                key={d.date}
                style={{
                  flex: 1,
                  minHeight: 76,
                  paddingVertical: 6,
                  alignItems: 'center',
                  gap: 4,
                  borderRadius: t.radius.sm,
                  overflow: 'hidden',
                  backgroundColor: d.due ? t.colors.brand : 'transparent',
                }}
              >
                {ring && !d.due ? (
                  <Animated.View
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      backgroundColor: t.colors.brandSoft,
                      opacity: ring,
                    }}
                  />
                ) : null}
                <Text
                  variant="sub"
                  color={d.due ? 'onBrand' : 'ink2'}
                  maxFontSizeMultiplier={1.2}
                  style={{ fontSize: 12 }}
                >
                  {d.day}
                </Text>
                <Text variant="label" color={d.due ? 'onBrand' : 'ink'} maxFontSizeMultiplier={1.3} tabular>
                  {d.date}
                </Text>
                {ring ? (
                  <Animated.View
                    style={{
                      opacity: ring,
                      transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
                    }}
                  >
                    <Icon name="notifications" size={16} color={d.due ? 'onBrand' : 'brandStrong'} filled />
                  </Animated.View>
                ) : null}
              </View>
            );
          })}
        </View>
      </Card>
      <View style={{ gap: 6 }}>
        <Text variant="sub" color="ink2">
          What it looks like
        </Text>
        <Animated.View
          style={{
            opacity: notice,
            transform: [{ translateY: notice.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }],
          }}
        >
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.s3 }}>
              <LogoTile size={40} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="row">Term loan is due tomorrow</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 4 }}>
                  <Amount value={152_500} variant="sub" />
                  <Text variant="sub" color="ink2">
                    from your bank account
                  </Text>
                </View>
              </View>
            </View>
          </Card>
        </Animated.View>
      </View>
      <Text variant="sub" color="ink2">
        You&apos;ll also hear when a budget reaches 80%.
      </Text>
    </StepScreen>
  );
}
