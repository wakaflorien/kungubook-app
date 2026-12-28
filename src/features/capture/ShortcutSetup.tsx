import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { env } from '../../config/env';
import { repos } from '../../config/data';
import { useTheme } from '../../theme';
import { Banner, Button, Card, FlowScreen, SectionHeader, Text } from '../../ui';
import { useLocalQuery } from '../ledger/useLocalQuery';

/** From iOS 27 an automation is part of its shortcut, so a shared one brings it along. */
const IOS_27 = parseInt(String(Platform.Version), 10) >= 27;

const READY_MADE = [
  'Tap Add to Shortcuts below, then Add Shortcut.',
  'In Shortcuts, open Record Payments and make sure Automation is on.',
  'If your iPhone asks to let it run or share the message with KunguBook, choose Always Allow.',
];
const BY_HAND = IOS_27
  ? [
      'In Shortcuts, create a new shortcut, search for Record message and add the KunguBook action.',
      'Tap its Message, choose Select Variable, then Shortcut Input.',
      'Add an automation for when you receive a message. Change Sender to Message, and type RWF after “contains”.',
      'Keep Automation on and Confirm Before Run off.',
    ]
  : [
      'In Shortcuts, open Automation, create a new one and choose Message.',
      'Under Message Contains, type RWF. Leave the sender empty.',
      'Choose Run Immediately, then Next.',
      'Add the KunguBook action called Record message.',
      'Set its Message to Shortcut Input, then save.',
    ];

function Steps({ steps }: { steps: readonly string[] }) {
  const t = useTheme();
  return (
    <Card>
      <View style={{ gap: t.space.s4 }}>
        {steps.map((step, i) => (
          <View key={step} style={{ flexDirection: 'row', gap: t.space.s3 }}>
            <Text variant="row" color="brand" style={{ width: 20 }}>
              {i + 1}
            </Text>
            <Text variant="body" style={{ flex: 1 }}>
              {step}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** Screen 24 · iPhone Shortcut: iOS doesn't let apps read SMS, so an automation hands each payment message over. */
export function ShortcutSetup() {
  const t = useTheme();
  const link = IOS_27 ? env.shortcutUrl : null;
  const [byHand, setByHand] = useState(!link);
  const { data: working } = useLocalQuery(['shortcut-working'], () => repos.transactions.hasSource('shortcut'));

  return (
    <FlowScreen
      title="Record automatically"
      footer={
        <>
          {link && !byHand ? (
            <Button block label="Add to Shortcuts" onPress={() => void Linking.openURL(link)} />
          ) : (
            <Button block label="Open Shortcuts" onPress={() => void Linking.openURL('shortcuts://')} />
          )}
          {link ? (
            <Button
              block
              variant="ghost"
              label={byHand ? 'Use the ready-made shortcut' : 'Set it up by hand'}
              onPress={() => setByHand(!byHand)}
            />
          ) : null}
        </>
      }
    >
      {working ? <Banner title="It's working" body="Payments have been recorded from your messages." /> : null}
      <Text variant="body" color="ink2">
        Set this up once. Your iPhone then passes each payment message to KunguBook as it arrives, and it&apos;s in your
        activity the next time you open the app.
      </Text>
      <View style={{ gap: t.space.s3 }}>
        <SectionHeader title="Set it up" />
        <Steps steps={byHand ? BY_HAND : READY_MADE} />
      </View>
      <Text variant="sub" color="ink2">
        Messages stay on this phone. If KunguBook isn&apos;t sure about one, it asks you on Home instead of recording
        it.
      </Text>
    </FlowScreen>
  );
}
