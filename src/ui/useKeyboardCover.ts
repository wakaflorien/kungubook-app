import { useSyncExternalStore } from 'react';
import { Keyboard, LayoutAnimation, Platform, useWindowDimensions, type KeyboardEvent } from 'react-native';

// Followed once for the whole app, not by each page. A page that opens while the keyboard is closing would miss the
// event, and React Native's own `Keyboard.metrics()` still reports the keyboard until it's gone: the page kept the gap.
let top: number | undefined;
const pages = new Set<() => void>();

function moveTo(next: number | undefined, event: KeyboardEvent) {
  if (next === top) return;
  top = next;
  if (pages.size) follow(event);
  pages.forEach((update) => update());
}

const ios = Platform.OS === 'ios';
Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => moveTo(e.endCoordinates.screenY, e));
Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', (e) => moveTo(undefined, e));

function subscribe(update: () => void) {
  pages.add(update);
  return () => {
    pages.delete(update);
  };
}

/**
 * How much of the bottom of the screen the keyboard covers; undefined while it's closed.
 *
 * For pages that reach the bottom of the screen, also in a sheet, this is the room to leave at the end of the page.
 * React Native's KeyboardAvoidingView works that out from the page's own size, which it doesn't know yet when a field
 * opens the keyboard by itself: the pinned button then stayed behind the keyboard.
 */
export function useKeyboardCover(): number | undefined {
  const { height: screen } = useWindowDimensions();
  const keyboardTop = useSyncExternalStore(subscribe, () => top);

  if (keyboardTop === undefined) return undefined;
  // With the "Prefer Cross-Fade Transitions" setting, iOS can report 0 instead of a position.
  return keyboardTop === 0 ? 0 : Math.max(0, screen - keyboardTop);
}

/** Moves the page together with the keyboard. Android gives no duration: the keyboard has already settled there. */
function follow({ duration, easing }: KeyboardEvent) {
  if (!duration || !easing) return;
  LayoutAnimation.configureNext({ duration, update: { duration, type: LayoutAnimation.Types[easing] ?? 'keyboard' } });
}
