import { Linking, View } from 'react-native';
import { useTheme } from '../../../theme';
import { Button, Card, FlowScreen, SectionHeader, Text } from '../../../ui';

const STEPS = [
  'In Shortcuts, create a new automation and choose Message.',
  'Under Message Contains, type RWF. Leave the sender empty.',
  'Let it run without asking: choose Run Immediately, or turn off Confirm Before Run.',
  'Add the KunguBook action called Record message.',
  'Set its Message to Shortcut Input, then save.',
];

/** Screen 24 · iPhone Shortcut: iOS doesn't let apps read SMS, so an automation hands each payment message over. */
export default function AutomaticCapture() {
  const t = useTheme();
  return (
    <FlowScreen
      title="Record automatically"
      footer={<Button block label="Open Shortcuts" onPress={() => void Linking.openURL('shortcuts://')} />}
    >
      <Text variant="body" color="ink2">
        Set this up once. Your iPhone then passes each payment message to KunguBook as it arrives, and it&apos;s in your
        activity the next time you open the app.
      </Text>
      <View style={{ gap: t.space.s3 }}>
        <SectionHeader title="Set it up" />
        <Card>
          <View style={{ gap: t.space.s4 }}>
            {STEPS.map((step, i) => (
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
      </View>
      <Text variant="sub" color="ink2">
        Messages stay on this phone. If KunguBook isn&apos;t sure about one, it asks you on Home instead of recording
        it.
      </Text>
    </FlowScreen>
  );
}
