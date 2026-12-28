import { useRef, useState, type ComponentRef } from 'react';
import { useRouter } from 'expo-router';
import { View, type TextInput } from 'react-native';
import { CURRENCIES } from '../../../features/accounts/meta';
import { LabelPlate } from '../../../features/first-run/LabelPlate';
import { StepScreen } from '../../../features/first-run/StepScreen';
import { NEW_PROFILE } from '../../../lib/profile';
import { haptic } from '../../../platform/haptics';
import { useSession } from '../../../state/session';
import { useTheme } from '../../../theme';
import { cover } from '../../../theme/cover';
import { Banner, Button, Input, Select, Text } from '../../../ui';

const COUNTRIES = [
  { value: 'RW', label: 'Rwanda' },
  { value: 'BI', label: 'Burundi' },
  { value: 'CD', label: 'DR Congo' },
  { value: 'KE', label: 'Kenya' },
  { value: 'TZ', label: 'Tanzania' },
  { value: 'UG', label: 'Uganda' },
];
const WEEK_STARTS = [
  { value: '1', label: 'Monday' },
  { value: '0', label: 'Sunday' },
  { value: '6', label: 'Saturday' },
];
const labelOf = (options: { value: string; label: string }[], value: string) =>
  options.find((o) => o.value === value)?.label ?? value;

/** A strip of the cover with the label on it. */
function LabelledCover({ name }: { name: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        backgroundColor: cover.ground,
        padding: t.space.s4,
      }}
    >
      <LabelPlate name={name} />
    </View>
  );
}

/** Screen 22 · Whose book is this? (step 1 of 4): the name goes on the label as it's typed, and stays on this phone. */
export default function ProfileStep() {
  const t = useTheme();
  const router = useRouter();
  const { setProfile, goToStep } = useSession();
  const [initial] = useState(() => useSession.getState().profile ?? NEW_PROFILE);
  const [name, setName] = useState(initial.name);
  const [country, setCountry] = useState(initial.country);
  const [currency, setCurrency] = useState(initial.currency);
  const [weekStart, setWeekStart] = useState(String(initial.weekStartsOn));
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  // The last letters typed: Next can come before the screen has redrawn with them.
  const typed = useRef(initial.name);

  const next = async () => {
    setFailed(false);
    const latest = typed.current.trim();
    if (!latest) {
      setError('Type your name first.');
      field.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await setProfile({ name: latest, country, currency, weekStartsOn: Number(weekStart) });
      haptic.snap();
      await goToStep('accounts');
      router.push('/setup/accounts');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <StepScreen
      step="profile"
      title="Whose book is this?"
      cover={<LabelledCover name={name} />}
      footer={<Button label="Put my name on it" block loading={busy} onPress={() => void next()} />}
    >
      {failed ? <Banner tone="danger" title="Couldn't save your name" body="Try again." /> : null}
      <Input
        ref={field}
        label="Your name"
        value={name}
        onChangeText={(v) => {
          typed.current = v;
          setName(v);
          setError(undefined);
        }}
        placeholder="For example, Keza"
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={40}
        returnKeyType="next"
        onSubmitEditing={() => void next()}
        error={error}
      />
      {changing ? (
        <>
          <Select label="Country" value={country} options={COUNTRIES} onChange={setCountry} />
          <Select
            label="Main currency"
            value={currency}
            options={CURRENCIES.map((c) => ({ ...c, label: `${c.label} · ${c.detail}` }))}
            onChange={setCurrency}
            help="Totals and reports use this currency. You can add others later."
          />
          <Select label="Week starts on" value={weekStart} options={WEEK_STARTS} onChange={setWeekStart} />
        </>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.s3 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="row">
              {labelOf(COUNTRIES, country)}, in {currency}
            </Text>
            <Text variant="sub" color="ink2">
              Weeks start on {labelOf(WEEK_STARTS, weekStart)}
            </Text>
          </View>
          <Button label="Change" variant="ghost" size="sm" onPress={() => setChanging(true)} />
        </View>
      )}
    </StepScreen>
  );
}
