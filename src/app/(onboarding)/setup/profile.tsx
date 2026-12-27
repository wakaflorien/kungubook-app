import { useState } from 'react';
import { useRouter } from 'expo-router';
import { View, useWindowDimensions } from 'react-native';
import { CURRENCIES } from '../../../features/accounts/meta';
import { CoverPattern } from '../../../features/first-run/CoverPattern';
import { LabelPlate } from '../../../features/first-run/LabelPlate';
import { StepScreen } from '../../../features/first-run/StepScreen';
import { useMe, useUpdateMe } from '../../../features/me/useMe';
import { authErrorMessage } from '../../../lib/auth/auth-service';
import { typedName } from '../../../lib/first-run/quiet-book';
import { haptic } from '../../../platform/haptics';
import { useSession } from '../../../state/session';
import { useTheme } from '../../../theme';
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

/** Screen 22 · Whose book is this? (step 1 of 5): the name goes on the label as it's typed. */
export default function Profile() {
  const me = useMe();
  const profile = useSession((s) => s.profile);
  // Wait for GET /me so the form starts from the server's values (keyed: mounts once with them).
  if (me.isPending)
    return (
      <StepScreen step="profile" title="Whose book is this?">
        {null}
      </StepScreen>
    );
  const u = me.data;
  return (
    <ProfileForm
      key={u?.id ?? 'new'}
      initial={{
        name: typedName(u?.display_name ?? profile?.name, u?.email ?? profile?.email),
        country: u?.country ?? 'RW',
        currency: u?.base_currency ?? 'RWF',
        weekStart: String(u?.week_starts_on ?? 1),
      }}
    />
  );
}

/** A strip of the cover with the label on it. */
function LabelledCover({ name }: { name: string }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const [height, setHeight] = useState(180);
  return (
    <View
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      style={{
        backgroundColor: t.colors.navy,
        marginTop: t.space.s1,
        padding: t.space.s4,
        paddingVertical: t.space.s6,
        overflow: 'hidden',
      }}
    >
      <CoverPattern width={width} height={height} centre={height / 2} />
      <LabelPlate name={name} />
    </View>
  );
}

function ProfileForm({ initial }: { initial: { name: string; country: string; currency: string; weekStart: string } }) {
  const t = useTheme();
  const router = useRouter();
  const { setProfile, goToStep } = useSession();
  const update = useUpdateMe();
  const [name, setName] = useState(initial.name);
  const [country, setCountry] = useState(initial.country);
  const [currency, setCurrency] = useState(initial.currency);
  const [weekStart, setWeekStart] = useState(initial.weekStart);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);

  const next = async () => {
    setFailure(null);
    if (!name.trim()) {
      setError("Add a name so the label isn't blank.");
      return;
    }
    try {
      const user = await update.mutateAsync({
        display_name: name.trim(),
        country,
        base_currency: currency,
        week_starts_on: Number(weekStart),
      });
      await setProfile({ name: user.display_name ?? name.trim(), email: user.email });
      haptic.snap();
      await goToStep('accounts');
      router.push('/setup/accounts');
    } catch (e) {
      setFailure(authErrorMessage(e));
    }
  };

  return (
    <StepScreen
      step="profile"
      title="Whose book is this?"
      cover={<LabelledCover name={name} />}
      footer={<Button label="Put my name on it" block loading={update.isPending} onPress={() => void next()} />}
    >
      {failure ? <Banner tone="danger" title="Couldn't save your name" body={failure} /> : null}
      <Input
        label="Your name"
        value={name}
        onChangeText={(v) => {
          setName(v);
          setError(undefined);
        }}
        placeholder="Keza"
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
