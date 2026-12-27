import { Easing } from 'react-native';

/** Material's standard curve: quick to start, soft to land. */
export const settle = Easing.bezier(0.2, 0, 0, 1);

/** The opening, in ms from the first frame. It plays once and a tap skips it. */
export const OPENING = {
  ground: { delay: 0, duration: 200 },
  band: { stagger: 45, duration: 380, lastOrder: 9 },
  logo: { delay: 180, duration: 380 },
  plate: { delay: 400, duration: 200 },
  panel: { delay: 550, duration: 350 },
} as const;
