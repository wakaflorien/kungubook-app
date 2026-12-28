import { useRouter } from 'expo-router';
import { Platform, View } from 'react-native';
import { localStore, repos } from '../../config/data';
import { inExpoGo } from '../../platform/db';
import { useTheme } from '../../theme';
import { Button, Card, Text, Tile } from '../../ui';
import { useLocalQuery } from '../ledger/useLocalQuery';

const DISMISSED = 'shortcut_offer_dismissed';
const dismiss = () => localStore.write(() => localStore.setMeta(DISMISSED, '1'));

/** iPhone, on Home: offers automatic recording once there is a first payment, until it's set up or turned down. */
export function ShortcutOffer() {
  const t = useTheme();
  const router = useRouter();
  const { data: show } = useLocalQuery(['shortcut-offer'], async () => {
    if (Platform.OS !== 'ios' || inExpoGo || (await localStore.getMeta(DISMISSED))) return false;
    return (
      !(await repos.transactions.hasSource('shortcut')) && (await repos.transactions.list({ limit: 1 })).length > 0
    );
  });
  if (!show) return null;
  return (
    <Card>
      <View style={{ gap: t.space.s3 }}>
        <View style={{ flexDirection: 'row', gap: t.space.s3 }}>
          <Tile icon="bolt" tone="brand" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="row">Record the next one automatically</Text>
            <Text variant="sub" color="ink2">
              Your iPhone can pass payment messages to KunguBook as they arrive.
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: t.space.s2 }}>
          <Button size="sm" label="Set it up" onPress={() => router.push('/capture/automatic')} />
          <Button size="sm" variant="ghost" label="Not now" onPress={() => void dismiss()} />
        </View>
      </View>
    </Card>
  );
}
