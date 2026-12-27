import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { PIN_LENGTH } from '../../lib/security/pin-lock';
import { authenticateWithBiometrics, biometricInfo, type BiometricInfo } from '../../platform/biometrics';
import type { OnboardingStep } from '../../state/session';
import { useTheme } from '../../theme';
import { Button, FlowScreen, Icon, PinPad, Text } from '../../ui';
import { StepScreen } from '../first-run/StepScreen';

export interface CreatePinProps {
  /** Header title when this isn't a step of the first run. */
  title: string;
  heading?: string;
  hint?: string;
  /** Set during the first run: shows the step count and the ridge strip. */
  step?: OnboardingStep;
  /** Shows a ✕ that calls this (e.g. cancel a sign-in). Otherwise the native back button is used. */
  onClose?: () => void;
  onFinish: (pin: string, biometrics: boolean) => Promise<void>;
}

/**
 * Screen 26 · Create a 4-digit PIN. Like the system passcode screens: enter it, then enter it again (no confirm
 * button). A mismatch shakes with a haptic. Face ID or a fingerprint is its own question, once the PIN matches.
 */
export function CreatePin({
  title,
  heading = `Create a ${PIN_LENGTH}-digit PIN`,
  hint = "You'll use it to open the app.",
  step,
  onClose,
  onFinish,
}: CreatePinProps) {
  const t = useTheme();
  const [first, setFirst] = useState<string | null>(null);
  const [entry, setEntry] = useState('');
  const [mismatch, setMismatch] = useState(0);
  const [bio, setBio] = useState<BiometricInfo | null>(null);
  /** The PIN, once entered twice, while the biometric question is open. */
  const [matched, setMatched] = useState<string | null>(null);
  const [bioFailed, setBioFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void biometricInfo()
      .then(setBio)
      .catch(() => setBio(null));
  }, []);

  const finish = async (pin: string, biometrics: boolean) => {
    setBusy(true);
    try {
      await onFinish(pin, biometrics);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } finally {
      setBusy(false);
    }
  };

  const change = async (value: string) => {
    setEntry(value);
    if (value.length < PIN_LENGTH) return;
    setEntry('');
    if (first === null) {
      setFirst(value);
      return;
    }
    if (value !== first) {
      setMismatch((n) => n + 1);
      setFirst(null);
      return;
    }
    if (bio?.available) setMatched(value);
    else await finish(value, false);
  };

  const turnOnBiometrics = async () => {
    if (!matched || !bio) return;
    setBioFailed(false);
    // Asks once now, so the permission prompt comes with the question and not at the next unlock.
    if (await authenticateWithBiometrics(`Use ${bio.label} for KunguBook`)) await finish(matched, true);
    else setBioFailed(true);
  };

  const frame = (heading: string, children: ReactNode, footer?: ReactNode) =>
    step ? (
      <StepScreen step={step} title={heading} footer={footer}>
        {children}
      </StepScreen>
    ) : (
      <FlowScreen title={title} onBack={onClose} backIcon={onClose ? 'close' : 'back'} footer={footer}>
        <Text variant="title1" accessibilityRole="header">
          {heading}
        </Text>
        {children}
      </FlowScreen>
    );

  if (matched && bio) {
    return frame(
      `Open it with ${bio.label} too?`,
      <>
        <Text variant="body" color="ink2">
          Your PIN always works as well.
        </Text>
        <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: t.space.s8 }}>
          <SymbolView
            name={bio.icon === 'face' ? 'faceid' : 'touchid'}
            size={88}
            tintColor={t.colors.brand}
            fallback={<Icon name={bio.icon} size={72} color="brand" style={{ height: 88, lineHeight: 88 }} />}
          />
        </View>
        {bioFailed ? (
          <Text variant="body" color="danger" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
            {`${bio.label[0]!.toUpperCase()}${bio.label.slice(1)} didn't work. Try again, or use only your PIN.`}
          </Text>
        ) : null}
      </>,
      <>
        <Button label={`Use ${bio.label}`} block loading={busy} onPress={() => void turnOnBiometrics()} />
        <Button
          label="Use only my PIN"
          variant="ghost"
          block
          disabled={busy}
          onPress={() => void finish(matched, false)}
        />
      </>,
    );
  }

  const message = busy
    ? { text: 'Saving your PIN…', tone: 'ink2' as const }
    : mismatch && first === null
      ? { text: "Those PINs don't match. Start again.", tone: 'danger' as const }
      : undefined;

  return frame(
    first === null ? heading : 'Enter it again',
    <>
      <Text variant="body" color="ink2" accessibilityLiveRegion="polite">
        {first === null ? hint : 'The same 4 digits.'}
      </Text>
      {/* Pinned to the bottom, so the keys stay put when the text above changes between the two entries. */}
      <View style={{ flexGrow: 1, justifyContent: 'flex-end' }}>
        <PinPad value={entry} onChange={(v) => void change(v)} message={message} shakeKey={mismatch} disabled={busy} />
      </View>
    </>,
  );
}
