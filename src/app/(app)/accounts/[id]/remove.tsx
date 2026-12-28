import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { removeAccount } from '../../../../features/accounts/removeAccount';
import { useAccount, useAccountContents } from '../../../../features/accounts/useAccounts';
import { useTheme } from '../../../../theme';
import { Button, Icon, Sheet, Text } from '../../../../ui';

const activitiesText = (n: number) => (n === 1 ? '1 activity' : `${n.toLocaleString('en-US')} activities`);

/** One of two answers to "What about its activities?". */
function Choice({
  title,
  body,
  selected,
  onPress,
}: {
  title: string;
  body: string;
  selected: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${body}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: t.space.s3,
        // The thicker border takes its extra pixel from the padding, so nothing moves.
        padding: t.space.s4 - (selected ? 1 : 0),
        borderRadius: t.radius.lg,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? t.colors.brand : t.colors.line,
        backgroundColor: selected ? t.colors.brandSoft : pressed ? t.colors.surface2 : t.colors.surface,
      })}
    >
      <Icon
        name={selected ? 'radio_button_checked' : 'radio_button_unchecked'}
        color={selected ? 'brandStrong' : 'ink2'}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="row" style={{ fontFamily: t.type.title3.fontFamily }}>
          {title}
        </Text>
        <Text variant="sub" color="ink2">
          {body}
        </Text>
      </View>
    </Pressable>
  );
}

/** Remove an account (US-04): keep its activities, or delete them too. Also deletes one that was removed before. */
export default function RemoveAccount() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: account } = useAccount(id);
  const { data: contents } = useAccountContents(id);
  const [choice, setChoice] = useState<'keep' | 'delete'>('keep');
  const [done, setDone] = useState(false);

  if (!account || !contents) {
    return (
      <Sheet title="Remove account" onClose={() => router.back()}>
        {null}
      </Sheet>
    );
  }

  const { activities, shared } = contents;
  const own = activities - shared;
  // Nothing to choose when there is nothing to delete, or when it was removed before and only deleting is left.
  const asks = !account.archived && own > 0;
  const action = asks ? choice : account.archived || !activities ? 'delete' : 'keep';
  const sharedText = shared
    ? ` ${shared === 1 ? 'Its transfer with another account stays' : `Its ${shared.toLocaleString('en-US')} transfers with your other accounts stay`}, so no other balance changes.`
    : '';
  const lost = 'You can only undo this right away.';

  const confirm = () => {
    setDone(true);
    // Leaves first, so the account's own page doesn't show it as missing.
    router.dismissTo('/accounts');
    void removeAccount(account, action);
  };

  return (
    <Sheet
      title={account.archived ? 'Delete account' : 'Remove account'}
      onClose={() => router.back()}
      footer={
        <Button
          block
          variant={action === 'keep' ? 'primary' : 'danger'}
          label={
            action === 'keep' || !own
              ? account.archived
                ? 'Delete account'
                : 'Remove account'
              : `Delete account and ${activitiesText(own)}`
          }
          disabled={done}
          onPress={confirm}
        />
      }
    >
      <Text variant="body">
        {account.archived
          ? own
            ? `${account.name} and ${activitiesText(own)} will be deleted from this phone and from your reports.${sharedText}`
            : `${account.name} will be deleted from this phone.${sharedText}`
          : `${account.name} leaves your accounts and your total. New payment messages for it won't be recorded.`}
      </Text>
      {asks ? (
        <View accessibilityRole="radiogroup" style={{ gap: t.space.s3 }}>
          <Text variant="label" color="ink2">
            {`What about its ${activitiesText(activities)}?`}
          </Text>
          <Choice
            title={activities === 1 ? 'Keep it' : 'Keep them'}
            body={`${activities === 1 ? 'It stays' : 'They stay'} in Activity and your reports, and you can bring the account back.`}
            selected={choice === 'keep'}
            onPress={() => setChoice('keep')}
          />
          <Choice
            title={activities === 1 ? 'Delete it too' : 'Delete them too'}
            body={`${activities === 1 ? 'It leaves' : 'They leave'} Activity and your reports. ${lost}${sharedText}`}
            selected={choice === 'delete'}
            onPress={() => setChoice('delete')}
          />
        </View>
      ) : (
        <Text variant="body" color="ink2">
          {account.archived
            ? lost
            : activities
              ? 'Its transfers with your other accounts stay in Activity, and you can bring the account back.'
              : 'It has no activities, so nothing else changes.'}
        </Text>
      )}
    </Sheet>
  );
}
