import { useRouter } from 'expo-router';
import { AccountForm } from '../../../features/accounts/AccountForm';
import { useMainCurrency } from '../../../state/session';

/** Screen 75 · Add account. */
export default function NewAccount() {
  const router = useRouter();
  const currency = useMainCurrency();
  return (
    <AccountForm
      baseCurrency={currency}
      onDone={(a) => router.replace(`/accounts/${a.id}`)}
      onCancel={() => router.back()}
    />
  );
}
