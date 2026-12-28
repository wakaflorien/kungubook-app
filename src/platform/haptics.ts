import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const api = Platform.OS === 'android' ? Number(Platform.Version) : 0;
const A = Haptics.AndroidHaptics;
/** Feedback never blocks or fails an action. */
const run = (p: Promise<void>) => void p.catch(() => {});
/** The newer Android constants throw on older phones. */
const android = (type: Haptics.AndroidHaptics, minApi: number, fallback: Haptics.AndroidHaptics) =>
  run(Haptics.performAndroidHapticsAsync(api >= minApi ? type : fallback));

export const haptic = {
  /** A value or a small state changed. */
  tick: () => (api ? android(A.Segment_Tick, 34, A.Clock_Tick) : run(Haptics.selectionAsync())),
  /** Something landed in its place. */
  snap: () =>
    api ? android(A.Gesture_End, 30, A.Context_Click) : run(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
};
