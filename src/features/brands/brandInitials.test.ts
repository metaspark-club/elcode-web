import { expect, it } from 'vitest';
import { brandInitials } from './brandInitials';

it.each([
  ['EL-OS', 'EL'],
  ['EL-OS Sport', 'ES'],
  ['ELCODER', 'EL'],
  ['acme', 'AC'],
])('shows the initials for %s', (name, initials) => {
  expect(brandInitials(name)).toBe(initials);
});
