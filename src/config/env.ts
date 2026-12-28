import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type AppEnv = 'mock' | 'staging' | 'production';

interface Extra {
  appEnv?: AppEnv;
  apiBaseUrl?: string;
  shortcutUrl?: string;
}

const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

/** The computer running the dev server, as the phone sees it ("192.168.1.20" from "192.168.1.20:8081"). */
function devServerHost(): string | null {
  const hostUri = Constants.expoConfig?.hostUri;
  const host = hostUri?.split(':')[0];
  return host && host !== 'localhost' && host !== '127.0.0.1' ? host : null;
}

function resolveBaseUrl(): string {
  const url = extra.apiBaseUrl ?? 'http://localhost:4010';
  if (!url.includes('://localhost')) return url;
  // `localhost` on a real phone is the phone itself. In development the mock runs on the same computer as the
  // dev server, so use the address the phone already loads the app from (works on Wi-Fi with Expo Go).
  const host = devServerHost();
  if (host) return url.replace('://localhost', `://${host}`);
  // The Android emulator reaches the host machine at 10.0.2.2, not localhost.
  return Platform.OS === 'android' ? url.replace('://localhost', '://10.0.2.2') : url;
}

export const env = {
  appEnv: extra.appEnv ?? 'mock',
  apiBaseUrl: resolveBaseUrl(),
  appVersion: Constants.expoConfig?.version ?? '0.0.0',
  platform: Platform.OS,
  /** The ready-made iPhone shortcut, when this build has one. */
  shortcutUrl: extra.shortcutUrl || null,
} as const;
