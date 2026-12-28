import { create } from 'zustand';
import type { Session } from '../api';
import { api, apiEvents, auth, cache, kv, pinLock, queryClient } from '../config/api';
import { localStore } from '../config/data';
import { initialStatus, type AppStatus } from '../lib/security/auto-lock';
import { clearInbox } from '../features/capture/inbox';
import { getJson, setJson } from '../lib/storage';
import { DatabaseProblemError, type DatabaseProblem } from '../db/open';
import { database } from '../platform/db';
import { registerDevice } from '../platform/push';

/** The first run (US-01): name, accounts, messages, PIN. */
export const ONBOARDING_STEPS = ['profile', 'accounts', 'capture', 'pin'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];
/** "Step N of 4" for a step. */
export const stepNumber = (step: OnboardingStep) => ONBOARDING_STEPS.indexOf(step) + 1;

export interface Profile {
  name: string;
  email: string;
}

const KEYS = {
  step: 'onboarding.step',
  mode: 'onboarding.mode',
  profile: 'profile',
  biometrics: 'security.biometrics',
} as const;

/** `new`: the full onboarding. `returning`: signed in on this phone, so only the PIN is needed. */
export type OnboardingMode = 'new' | 'returning';

interface SessionState {
  status: AppStatus;
  profile: Profile | null;
  step: OnboardingStep;
  mode: OnboardingMode;
  biometricsEnabled: boolean;
  upgradeRequired: boolean;
  /** A new book's closed cover, shown over Home until its owner opens it. */
  coverClosed: boolean;
  /** Set when the ledger can't be opened safely. The app shows only that until it's fixed. */
  databaseProblem: DatabaseProblem | null;

  boot(): Promise<void>;
  signedIn(session: Session): Promise<void>;
  setProfile(profile: Profile): Promise<void>;
  goToStep(step: OnboardingStep): Promise<void>;
  /** Saves the PIN (and biometrics choice) and opens Home. Also used by Forgot PIN. */
  finishWithPin(pin: string, biometrics: boolean): Promise<void>;
  openCover(): void;
  setBiometrics(enabled: boolean): Promise<void>;
  lock(): void;
  unlock(): void;
  /** Deletes the ledger, its key and the PIN. This phone has the only copy, so it must only follow a clear yes. */
  eraseBook(): Promise<void>;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export const useSession = create<SessionState>()((set, get) => ({
  status: 'booting',
  profile: null,
  step: 'profile',
  mode: 'new',
  biometricsEnabled: false,
  upgradeRequired: false,
  coverClosed: false,
  databaseProblem: null,

  async boot() {
    // Before anything reads or writes. Other errors aren't about safety; the first screen that reads tries again.
    const databaseProblem = await database(kv).then(
      () => null,
      (e: unknown) => (e instanceof DatabaseProblemError ? e.problem : null),
    );
    const [step, mode, profile, hasPin, biometrics] = await Promise.all([
      kv.getItem(KEYS.step),
      kv.getItem(KEYS.mode),
      getJson<Profile>(kv, KEYS.profile),
      pinLock.hasPin(),
      kv.getItem(KEYS.biometrics),
    ]);
    const onboarded = step === 'done';
    // Reminders used to be a step before the PIN: someone who stopped there carries on at the PIN.
    const saved = (step === 'reminders' ? 'pin' : step) as OnboardingStep;
    set({
      databaseProblem,
      status: initialStatus({ started: !!step, onboarded, hasPin }),
      profile,
      step: !onboarded && ONBOARDING_STEPS.includes(saved) ? saved : 'profile',
      mode: mode === 'returning' ? 'returning' : 'new',
      biometricsEnabled: biometrics === '1',
    });
  },

  async signedIn(session) {
    const profile = {
      name: session.user.display_name ?? session.user.email.split('@')[0] ?? '',
      email: session.user.email,
    };
    await setJson(kv, KEYS.profile, profile);
    // A new account goes through onboarding; an existing one only sets a PIN on this phone.
    const mode: OnboardingMode = session.is_new_user ? 'new' : 'returning';
    const step: OnboardingStep = mode === 'new' ? 'profile' : 'pin';
    await Promise.all([kv.setItem(KEYS.mode, mode), kv.setItem(KEYS.step, step)]);
    queryClient.clear();
    set({ profile, mode, step, status: 'onboarding' });
  },

  async setProfile(profile) {
    await setJson(kv, KEYS.profile, profile);
    set({ profile });
  },

  async goToStep(step) {
    await kv.setItem(KEYS.step, step);
    set({ step });
  },

  async finishWithPin(pin, biometrics) {
    const newBook = get().status === 'onboarding' && get().mode === 'new';
    await pinLock.setPin(pin);
    await kv.setItem(KEYS.biometrics, biometrics ? '1' : '0');
    await kv.setItem(KEYS.step, 'done');
    set({ biometricsEnabled: biometrics, status: 'ready', coverClosed: newBook });
    void registerDevice(api, kv).catch(() => undefined);
  },

  openCover() {
    set({ coverClosed: false });
  },

  async setBiometrics(enabled) {
    await kv.setItem(KEYS.biometrics, enabled ? '1' : '0');
    set({ biometricsEnabled: enabled });
  },

  lock() {
    if (get().status === 'ready') set({ status: 'locked', coverClosed: false });
  },

  unlock() {
    if (get().status !== 'locked') return;
    set({ status: 'ready' });
    void registerDevice(api, kv).catch(() => undefined);
  },

  async eraseBook() {
    await auth.signOut();
    // First and alone: if the file can't be deleted, the PIN must stay on it.
    await cache.wipe();
    await Promise.all([pinLock.clear(), ...Object.values(KEYS).map((k) => kv.deleteItem(k))]);
    // The database file is gone; the next read makes a new one.
    localStore.reset();
    clearInbox();
    queryClient.clear();
    set({
      databaseProblem: null,
      status: 'signedOut',
      profile: null,
      step: 'profile',
      mode: 'new',
      biometricsEnabled: false,
      coverClosed: false,
    });
  },
}));

export const greetingName = (p: Profile | null) => (p ? firstName(p.name) : '');

// When the API refuses the refresh token, the client forgets it and nothing else happens: the book on this phone is the
// only copy, so a problem with the account must never close or delete it (docs/07, step 3).
apiEvents.onUpgradeRequired = () => useSession.setState({ upgradeRequired: true });
