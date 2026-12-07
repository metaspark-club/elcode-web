import { expect, it } from 'vitest';
import { hexToHsv, hsvToHex, normalizeHex } from './colour';

it.each([
  ['#000000', { h: 0, s: 0, v: 0 }],
  ['#ffffff', { h: 0, s: 0, v: 1 }],
  ['#ff0000', { h: 0, s: 1, v: 1 }],
  ['#ffff00', { h: 60, s: 1, v: 1 }],
  ['#00ff00', { h: 120, s: 1, v: 1 }],
  ['#00ffff', { h: 180, s: 1, v: 1 }],
  ['#0000ff', { h: 240, s: 1, v: 1 }],
  ['#ff00ff', { h: 300, s: 1, v: 1 }],
  ['#663333', { h: 0, s: 0.5, v: 0.4 }],
] as const)('converts %s to and from HSV', (hex, hsv) => {
  expect(hexToHsv(hex)).toEqual(hsv);
  expect(hsvToHex(hsv)).toBe(hex);
  expect(hsvToHex(hexToHsv('#3d89ac'))).toBe('#3d89ac');
});

it.each([
  [' #ABC ', '#aabbcc'],
  ['Ff0155', '#ff0155'],
  ['#12345678', undefined],
  ['blue', undefined],
  ['#12', undefined],
  ['', undefined],
])('normalizes hex input %j', (input, expected) => {
  expect(normalizeHex(input)).toBe(expected);
});
