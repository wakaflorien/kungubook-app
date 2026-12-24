import { Alert } from 'react-native';
import { CreatePin } from '../../../features/security/CreatePin';
import { isQuietBook } from '../../../lib/first-run/quiet-book';
import { useSession } from '../../../state/session';

/** Screen 26 · Lock your book (step 5 of 5). After a sign-in on a new phone, the only step. */
export default function SetupPin() {
  const { mode, profile, finishWithPin, signOut } = useSession();
  const returning = mode === 'returning';
  const wayBack = isQuietBook(profile?.email)
    ? "There's no way back in without them in this test build, so pick ones you'll remember."
    : 'If you forget them, your account password gets you back in.';

  return (
    <CreatePin
      title="Lock KunguBook"
      heading="Lock your book"
      hint={`Choose 4 digits. ${wayBack}`}
      step={returning ? undefined : 'pin'}
      onClose={
        returning
          ? () =>
              Alert.alert('Cancel sign-in?', 'You need a PIN to use KunguBook on this phone.', [
                { text: 'Keep going', style: 'cancel' },
                { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
              ])
          : undefined
      }
      onFinish={finishWithPin}
    />
  );
}
