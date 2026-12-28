import { useRouter } from 'expo-router';
import { useState } from 'react';
import { auth } from '../../config/api';
import { env } from '../../config/env';
import { authErrorMessage } from '../../lib/auth/auth-service';
import { quietEmail } from '../../lib/first-run/quiet-book';
import { newId } from '../../lib/id';
import { useSession } from '../../state/session';

/**
 * "Start my book". The ledger still needs a server account behind it, so mock builds open a throwaway one and go
 * straight to the name step; staging and production go through sign-up until the phone-only ledger replaces it.
 */
export function useStartBook() {
  const router = useRouter();
  const signedIn = useSession((s) => s.signedIn);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const start = async () => {
    if (env.appEnv !== 'mock') {
      router.push('/sign-up');
      return;
    }
    setFailure(null);
    setBusy(true);
    try {
      await signedIn(await auth.signUp({ email: quietEmail(newId()), password: newId() }));
    } catch (e) {
      setFailure(authErrorMessage(e));
      setBusy(false);
    }
  };
  return { start, busy, failure };
}
