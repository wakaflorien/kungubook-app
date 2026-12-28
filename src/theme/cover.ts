import { brandMark } from './brandMark';

/** The owner's book, drawn the same in light and dark: it's an object, like the logo, not a surface. */
export const cover = {
  ground: brandMark.forest,
  /** The splash screen's ground in dark mode, where the opening starts. */
  groundDark: brandMark.forestDark,
  /** Steps still to come in the setup strip, tone on tone. */
  pressed: '#124C3C',
  pressedShade: '#0F4435',
  spine: '#082E23',
  back: '#062219',
  paper: '#EFE7D3',
  label: brandMark.cream,
  labelInk: brandMark.forest,
  labelInk2: '#456459',
  labelLine: '#8A9E93',
} as const;
