import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api, kv } from '../../../config/api';
import { StepScreen } from '../../../features/first-run/StepScreen';
import { registerDevice, requestNotificationPermission } from '../../../platform/push';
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

/** Screen 25 · Reminders (step 4 of 5): ask for notification permission, register the device for push. */
export default function Reminders() {
  const t = useTheme();
  const router = useRouter();
  const goToStep = useSession((s) => s.goToStep);
  const [busy, setBusy] = useState(false);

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
        Money you owe and money owed to you: a week before, the day before, and on the day.
      </Text>
      <Card style={{ padding: t.space.s2 }}>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel="Example: a payment due Wednesday 18 November, with reminders on the 11th, 17th and 18th"
          style={{ flexDirection: 'row', gap: 2 }}
        >
          {WEEK.map((d) => (
            <View
              key={d.date}
              style={{
                flex: 1,
                minHeight: 76,
                paddingVertical: 6,
                alignItems: 'center',
                gap: 4,
                borderRadius: t.radius.sm,
                backgroundColor: d.due ? t.colors.brand : d.bell ? t.colors.brandSoft : 'transparent',
              }}
            >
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
              {d.bell ? <Icon name="notifications" size={16} color={d.due ? 'onBrand' : 'brandStrong'} filled /> : null}
            </View>
          ))}
        </View>
      </Card>
      <View style={{ gap: 6 }}>
        <Text variant="sub" color="ink2">
          What it looks like
        </Text>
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
      </View>
      <Text variant="sub" color="ink2">
        You&apos;ll also hear when a budget reaches 80%.
      </Text>
    </StepScreen>
  );
}
