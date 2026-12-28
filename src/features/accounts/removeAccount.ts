import * as Haptics from 'expo-haptics';
import { Alert } from 'react-native';
import { repos } from '../../config/data';
import type { SavedAcct } from '../../db/repositories';
import { showSnackbar } from '../../ui';
import { useActivityFilters } from '../transactions/useTransactions';

const buzz = (type: Haptics.NotificationFeedbackType) => void Haptics.notificationAsync(type).catch(() => {});

function failed(title: string) {
  buzz(Haptics.NotificationFeedbackType.Error);
  Alert.alert(title, 'Nothing has changed. Try again, or close KunguBook and open it again.');
}

/** Removes an account, with or without its activities, and offers Undo. */
export async function removeAccount({ id, name }: SavedAcct, activities: 'keep' | 'delete') {
  try {
    let undo: () => Promise<unknown>;
    if (activities === 'keep') {
      await repos.accounts.archive(id);
      undo = () => repos.accounts.bringBack(id);
    } else {
      const deleted = await repos.accounts.remove(id);
      if (!deleted) return;
      undo = () => repos.accounts.undoDelete(deleted);
    }
    // Activity would keep showing only an account that can no longer be unticked.
    const { accountIds, set } = useActivityFilters.getState();
    if (accountIds.includes(id)) set({ accountIds: accountIds.filter((a) => a !== id) });

    buzz(Haptics.NotificationFeedbackType.Warning);
    showSnackbar({
      message: `${name} ${activities === 'keep' ? 'removed' : 'deleted'}`,
      action: {
        label: 'Undo',
        onPress: () =>
          void undo().then(
            () => buzz(Haptics.NotificationFeedbackType.Success),
            () => failed(`Couldn't bring ${name} back`),
          ),
      },
    });
  } catch {
    failed(`Couldn't remove ${name}`);
  }
}

/** Puts a removed account back in the list, the total and message matching. */
export async function bringBackAccount({ id, name }: SavedAcct) {
  try {
    await repos.accounts.bringBack(id);
    buzz(Haptics.NotificationFeedbackType.Success);
    showSnackbar({ message: `${name} is back in your accounts` });
  } catch {
    failed(`Couldn't bring ${name} back`);
  }
}
