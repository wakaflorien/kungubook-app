import { Easing } from 'react-native';

/** Material's standard curve: quick to start, soft to land. */
export const settle = Easing.bezier(0.2, 0, 0, 1);

/** The opening, in ms from the first frame. It plays once and a tap skips it. */
export const OPENING = {
  /** The splash screen draws back until it is the cover of a book. */
  pullBack: { delay: 60, duration: 620 },
  /** The name and the empty label appear on the cover. */
  label: { delay: 420, duration: 200 },
  /** The words and buttons under the book. */
  words: { delay: 480, duration: 280 },
} as const;
