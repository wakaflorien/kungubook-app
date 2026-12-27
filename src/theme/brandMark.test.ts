import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { brandMark, letter, ridge } from './brandMark';

const layer = (name: string) => readFileSync(`assets/app.icon/Assets/${name}.svg`, 'utf8');

it('keeps the iOS icon layers in step with the logo in the app', () => {
  expect(layer('letter')).toContain(`d="${letter}" fill="${brandMark.cream}"`);
  expect(layer('ridge')).toContain(`d="${ridge}" fill="${brandMark.gold}"`);
});
