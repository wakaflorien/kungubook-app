import { Platform } from 'react-native';
import { ShortcutSetup } from '../../../features/capture/ShortcutSetup';
import { SmsSetup } from '../../../features/capture/SmsSetup';

/** Screens 24 and 24b · Record messages as they arrive: a Shortcuts automation on iPhone, SMS access on Android. */
export default function AutomaticCapture() {
  return Platform.OS === 'ios' ? <ShortcutSetup /> : <SmsSetup />;
}
