import { inExpoGo } from '../../platform/db';
import { Banner } from '../../ui';

/** Only in Expo Go, where the database can't be encrypted (TRD §2). */
export function ExpoGoBanner() {
  if (!inExpoGo) return null;
  return <Banner tone="warn" title="Sample data only" body="Records aren't encrypted in Expo Go." />;
}
