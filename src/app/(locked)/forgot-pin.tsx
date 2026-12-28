import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { authenticateWithBiometrics, biometricInfo, type BiometricInfo } from '../../platform/biometrics';
import { useSession } from '../../state/session';
import { Banner, Button, FlowScreen, Text } from '../../ui';

/**
 * Screen 74 · Forgot PIN: Face ID or a fingerprint, then a new PIN (US-02). Only when it already opens this book:
 * someone who chose "only my PIN" may share the phone. Without it, the only way on is to erase (backups: L2).
 */
export default function ForgotPin() {
  const router = useRouter();
  const { biometricsEnabled, allowPinReset, eraseBook } = useSession();
  const [bio, setBio] = useState<BiometricInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void biometricInfo()
      .catch(() => ({ available: false, label: '', icon: '' }))
      .then(setBio);
  }, []);

  const confirm = async () => {
    setFailed(false);
    setBusy(true);
    try {
      if (await authenticateWithBiometrics('Choose a new PIN', 'Cancel')) {
        allowPinReset();
        router.replace('/new-pin');
      } else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const erase = () =>
    Alert.alert(
      'Erase this book?',
      "Every account and payment in it will be deleted. This phone has the only copy, so this can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Erase',
          style: 'destructive',
          onPress: () => {
            setBusy(true);
            void eraseBook().catch(() => {
              setBusy(false);
              Alert.alert("Couldn't erase your book", 'Close KunguBook, open it again and retry.');
            });
          },
        },
      ],
    );

  // Nothing to say until the phone has answered, a moment later.
  if (!bio) return <FlowScreen title="Forgot PIN">{null}</FlowScreen>;

  if (biometricsEnabled && bio.available) {
    return (
      <FlowScreen
        title="Forgot PIN"
        footer={
          <>
            <Button label={`Continue with ${bio.label}`} block loading={busy} onPress={() => void confirm()} />
            <Button label="Erase this book instead" variant="ghost" block disabled={busy} onPress={erase} />
          </>
        }
      >
        <Text variant="title1" accessibilityRole="header">
          Choose a new PIN
        </Text>
        <Text variant="body" color="ink2">
          First show it&apos;s you with {bio.label}. Everything in your book stays as it is.
        </Text>
        {failed ? (
          <Banner tone="danger" title={`${sentence(bio.label)} didn't work`} body="Try again when you're ready." />
        ) : null}
      </FlowScreen>
    );
  }

  return (
    <FlowScreen
      title="Forgot PIN"
      footer={
        <>
          <Button label="Try my PIN again" block disabled={busy} onPress={() => router.back()} />
          <Button label="Erase this book" variant="danger" block loading={busy} onPress={erase} />
        </>
      }
    >
      <Text variant="title1" accessibilityRole="header">
        Only your PIN opens this book
      </Text>
      <Text variant="body" color="ink2">
        KunguBook keeps no copy of it, so nobody can send you a new one. Take your time: wrong PINs never delete
        anything.
      </Text>
      <Text variant="body" color="ink2">
        If you can&apos;t remember it, you can erase this book and start a new one.
      </Text>
    </FlowScreen>
  );
}

const sentence = (label: string) => `${label.charAt(0).toUpperCase()}${label.slice(1)}`;
