import { useLocalSearchParams, useRouter } from 'expo-router';
import { AccountForm } from '../../../features/accounts/AccountForm';
import type { AccountType } from '../../../features/accounts/meta';
import { useAccounts } from '../../../features/accounts/useAccounts';
import { useMe } from '../../../features/me/useMe';

/** Screen 75 from onboarding: "Add another account", or with `id` a balance just added, to correct it. */
export default function SetupAddAccount() {
  const router = useRouter();
  const { type, id } = useLocalSearchParams<{ type?: AccountType; id?: string }>();
  const account = useAccounts().data?.data.find((a) => a.id === id);
  const currency = useMe().data?.base_currency ?? 'RWF';
  if (id && !account) return null;
  return (
    <AccountForm
      account={account}
      initialType={type ?? 'mobile_money'}
      baseCurrency={currency}
      onDone={() => router.back()}
      onCancel={() => router.back()}
    />
  );
}
