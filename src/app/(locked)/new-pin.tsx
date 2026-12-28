import { Redirect } from 'expo-router';
import { CreatePin } from '../../features/security/CreatePin';
import { useSession } from '../../state/session';

/** Screen 26 after Forgot PIN: choose a new PIN, then straight into Home. A link here goes to the lock screen. */
export default function NewPin() {
  const { status, pinResetAllowed, finishWithPin } = useSession();
  if (status === 'locked' && !pinResetAllowed) return <Redirect href="/lock" />;
  return <CreatePin title="New PIN" onFinish={finishWithPin} />;
}
