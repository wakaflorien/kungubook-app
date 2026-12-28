import { Alert } from 'react-native';
import { CreatePin } from '../../../features/security/CreatePin';
import { isQuietBook } from '../../../lib/first-run/quiet-book';
import { useSession } from '../../../state/session';

/** Screen 26 · Lock your book (step 4 of 4). After a sign-in on a new phone, the only step. */
export default function SetupPin() {
  const { mode, profile, finishWithPin, eraseBook } = useSession();
  const returning = mode === 'returning';
  const wayBack = isQuietBook(profile?.email)
    ? "Pick one you'll remember, because this test build can't reset it."
    : 'If you forget it, your account password gets you back in.';

  return (
    <CreatePin
      title="Lock KunguBook"
      heading="Lock your book"
      hint={`Choose a 4-digit PIN. ${wayBack}`}
      step={returning ? undefined : 'pin'}
      onClose={
        returning
          ? () =>
              Alert.alert('Cancel sign-in?', 'You need a PIN to use KunguBook on this phone.', [
                { text: 'Keep going', style: 'cancel' },
                { text: 'Sign out', style: 'destructive', onPress: () => void eraseBook() },
              ])
          : undefined
      }
      onFinish={finishWithPin}
    />
  );
}
