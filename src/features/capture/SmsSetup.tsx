import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Linking, PermissionsAndroid, View } from 'react-native';
import { useTheme } from '../../theme';
import { Banner, Button, Card, FlowScreen, Text, Tile } from '../../ui';
import { clearInbox, inboxIsOpen, openInbox } from './inbox';
import { useWaitingMessages } from './useMessageInbox';

const SMS = PermissionsAndroid.PERMISSIONS.RECEIVE_SMS;

const POINTS = [
  {
    icon: 'filter_alt',
    title: 'Only money messages are kept',
    body: 'From mobile money and your banks. Messages with no amount, or from a personal number, are ignored.',
  },
  {
    icon: 'lock',
    title: 'The message stays on your phone',
    body: 'Only the amount, date, other party, balance and reference are saved to your account.',
  },
  {
    icon: 'toggle_on',
    title: 'You stay in control',
    body: 'Turn it off here or in Android settings at any time. Signing out turns it off too.',
  },
];

/**
 * Screen 24b · Android SMS. Says what is read and what is kept before Android asks, as Google Play requires
 * for SMS access.
 */
export function SmsSetup() {
  const t = useTheme();
  const [on, setOn] = useState(false);
  /** Android won't ask again, so only its settings can allow it. */
  const [blocked, setBlocked] = useState(false);

  const refresh = useCallback(
    () =>
      PermissionsAndroid.check(SMS).then((allowed) => {
        setOn(allowed && inboxIsOpen());
        if (allowed) setBlocked(false);
      }),
    [],
  );

  useEffect(() => {
    void refresh();
    // Coming back from Android's settings.
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => app.remove();
  }, [refresh]);

  const turnOn = async () => {
    const answer = await PermissionsAndroid.request(SMS);
    if (answer === PermissionsAndroid.RESULTS.GRANTED) openInbox();
    setBlocked(answer === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN);
    await refresh();
  };

  const waiting = useWaitingMessages((s) => s.waiting.length);
  const close = () => {
    clearInbox();
    useWaitingMessages.setState({ waiting: [] });
    setOn(false);
  };
  const turnOff = () => {
    if (!waiting) return close();
    Alert.alert(
      'Turn off recording?',
      `${waiting === 1 ? 'A message is' : `${waiting} messages are`} waiting for you to check on Home. Turning off removes ${waiting === 1 ? 'it' : 'them'} from KunguBook.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Turn off', style: 'destructive', onPress: close },
      ],
    );
  };

  return (
    <FlowScreen
      title="Record automatically"
      footer={
        on ? (
          <Button block variant="secondary" label="Turn off" onPress={turnOff} />
        ) : blocked ? (
          <Button block label="Open Android settings" onPress={() => void Linking.openSettings()} />
        ) : (
          <Button block label="Allow SMS access" onPress={() => void turnOn()} />
        )
      }
    >
      {on ? (
        <Banner title="Recording is on" body="New payment messages are recorded when you open the app." />
      ) : blocked ? (
        <Banner
          tone="warn"
          title="SMS access is off"
          body="In Android settings, open Permissions, then SMS, and choose Allow. Then come back here and turn it on."
        />
      ) : null}
      <Text variant="body" color="ink2">
        {on
          ? 'KunguBook gets each new SMS as it arrives, even when the app is closed.'
          : 'Android will ask to let KunguBook “send and view” SMS. It only receives new messages as they arrive, even when the app is closed. It can’t send any or open your old ones.'}
      </Text>
      <Card>
        <View style={{ gap: t.space.s5 }}>
          {POINTS.map((p) => (
            <View key={p.title} style={{ flexDirection: 'row', gap: t.space.s3 }}>
              <Tile icon={p.icon} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="row">{p.title}</Text>
                <Text variant="sub" color="ink2">
                  {p.body}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </Card>
      <Text variant="sub" color="ink2">
        If KunguBook isn&apos;t sure about a message, it asks you on Home instead of recording it.
      </Text>
    </FlowScreen>
  );
}
