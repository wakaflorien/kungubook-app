import { create } from 'zustand';
import type { Session } from '../api';
import { api, apiEvents, auth, cache, kv, pinLock, queryClient, tokenStore } from '../config/api';
import { ledgerSettings, localStore } from '../config/data';
import { initialStatus, type AppStatus } from '../lib/security/auto-lock';
import { clearInbox } from '../features/capture/inbox';
import { NEW_PROFILE, readProfile, type Profile } from '../lib/profile';
import { getJson, setJson } from '../lib/storage';
import { DatabaseProblemError, type DatabaseProblem } from '../db/open';
import { database } from '../platform/db';
import { registerDevice } from '../platform/push';

/** The first run (US-01): name, accounts, messages, PIN. */
export const ONBOARDING_STEPS = ['profile', 'accounts', 'capture', 'pin'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];
/** "Step N of 4" for a step. */
export const stepNumber = (step: OnboardingStep) => ONBOARDING_STEPS.indexOf(step) + 1;

const KEYS = {
  step: 'onboarding.step',
  profile: 'profile',
  biometrics: 'security.biometrics',
} as const;

interface SessionState {
  status: AppStatus;
  profile: Profile | null;
  step: OnboardingStep;
  biometricsEnabled: boolean;
  upgradeRequired: boolean;
  /** A new book's closed cover, shown over Home until its owner opens it. */
  coverClosed: boolean;
  /** Someone proved it's their book with Face ID or a fingerprint, so a locked book may get a new PIN. */
  pinResetAllowed: boolean;
  /** Set when the ledger can't be opened safely. The app shows only that until it's fixed. */
  databaseProblem: DatabaseProblem | null;

  boot(): Promise<void>;
  /** "Start my book": straight to the first setup step. Nothing leaves the phone. */
  startBook(name?: string): Promise<void>;
  /** After signing in or up (hidden until premium). The account only adds services: the book stays on the phone. */
  signedIn(session: Session): Promise<void>;
  setProfile(profile: Profile): Promise<void>;
  goToStep(step: OnboardingStep): Promise<void>;
  allowPinReset(): void;
  /** Saves the PIN (and biometrics choice) and opens Home. A locked book needs `allowPinReset` first. */
  finishWithPin(pin: string, biometrics: boolean): Promise<void>;
  openCover(): void;
  setBiometrics(enabled: boolean): Promise<void>;
  lock(): void;
  unlock(): void;
  /** Deletes the ledger, its key and the PIN. This phone has the only copy, so it must only follow a clear yes. */
  eraseBook(): Promise<void>;
}

/** Tells the server about this phone, for push. Only for someone with an account. */
async function registerIfSignedIn() {
  if (await tokenStore.get()) await registerDevice(api, kv);
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export const useSession = create<SessionState>()((set, get) => ({
  status: 'booting',
  profile: null,
  step: 'profile',
  biometricsEnabled: false,
  upgradeRequired: false,
  coverClosed: false,
  pinResetAllowed: false,
  databaseProblem: null,

  async boot() {
    // Before anything reads or writes. Other errors aren't about safety; the first screen that reads tries again.
    const databaseProblem = await database(kv).then(
      () => null,
      (e: unknown) => (e instanceof DatabaseProblemError ? e.problem : null),
    );
    const [step, saved, hasPin, biometrics] = await Promise.all([
      kv.getItem(KEYS.step),
      getJson<Partial<Profile>>(kv, KEYS.profile),
      pinLock.hasPin(),
      kv.getItem(KEYS.biometrics),
    ]);
    const onboarded = step === 'done';
    // Reminders used to be a step before the PIN: someone who stopped there carries on at the PIN.
    const savedStep = (step === 'reminders' ? 'pin' : step) as OnboardingStep;
    const profile = readProfile(saved);
    ledgerSettings.baseCurrency = (profile ?? NEW_PROFILE).currency;
    set({
      databaseProblem,
      status: initialStatus({ started: !!step, onboarded, hasPin }),
      profile,
      step: !onboarded && ONBOARDING_STEPS.includes(savedStep) ? savedStep : 'profile',
      biometricsEnabled: biometrics === '1',
    });
  },

  async startBook(name = '') {
    await get().setProfile({ ...NEW_PROFILE, name });
    await get().goToStep('profile');
    set({ status: 'onboarding' });
  },

  async signedIn(session) {
    // Signing in never touches a book that is already here.
    if (get().status === 'signedOut') await get().startBook(session.user.display_name);
  },

  async setProfile(profile) {
    await setJson(kv, KEYS.profile, profile);
    ledgerSettings.baseCurrency = profile.currency;
    set({ profile });
  },

  async goToStep(step) {
    await kv.setItem(KEYS.step, step);
    set({ step });
  },

  async finishWithPin(pin, biometrics) {
    const { status, pinResetAllowed } = get();
    // A link can open any screen, so the check is here and not only on the screen before it.
    if (status === 'locked' && !pinResetAllowed) throw new Error('This book is locked');
    await pinLock.setPin(pin);
    await kv.setItem(KEYS.biometrics, biometrics ? '1' : '0');
    await kv.setItem(KEYS.step, 'done');
    set({
      biometricsEnabled: biometrics,
      status: 'ready',
      coverClosed: status === 'onboarding',
      pinResetAllowed: false,
    });
    void registerIfSignedIn().catch(() => undefined);
  },

  allowPinReset() {
    set({ pinResetAllowed: true });
  },

  openCover() {
    set({ coverClosed: false });
  },

  async setBiometrics(enabled) {
    await kv.setItem(KEYS.biometrics, enabled ? '1' : '0');
    set({ biometricsEnabled: enabled });
  },

  lock() {
    set({ pinResetAllowed: false });
    if (get().status === 'ready') set({ status: 'locked', coverClosed: false });
  },

  unlock() {
    if (get().status !== 'locked') return;
    set({ status: 'ready', pinResetAllowed: false });
    void registerIfSignedIn().catch(() => undefined);
  },

  async eraseBook() {
    // First and alone: if the file can't be deleted, the PIN must stay on it.
    await cache.wipe();
    // Not waited for: with no connection it would hold up the rest.
    void auth.signOut().catch(() => undefined);
    await Promise.all([pinLock.clear(), ...Object.values(KEYS).map((k) => kv.deleteItem(k))]);
    ledgerSettings.baseCurrency = NEW_PROFILE.currency;
    // The database file is gone; the next read makes a new one.
    localStore.reset();
    clearInbox();
    queryClient.clear();
    set({
      databaseProblem: null,
      status: 'signedOut',
      profile: null,
      step: 'profile',
      biometricsEnabled: false,
      coverClosed: false,
      pinResetAllowed: false,
    });
  },
}));

export const useMainCurrency = () => useSession((s) => (s.profile ?? NEW_PROFILE).currency);

export const greetingName = (p: Profile | null) => (p ? firstName(p.name) : '');

// When the API refuses the refresh token, the client forgets it and nothing else happens: the book on this phone is the
// only copy, so a problem with the account must never close or delete it (docs/07, step 3).
apiEvents.onUpgradeRequired = () => useSession.setState({ upgradeRequired: true });
