import { expect, it, vi } from 'vitest';
import { fontKey, loadFonts, type FontRequirement } from './index';

const bundled: FontRequirement = { family: 'DM Sans', weight: 550, italic: false };
const brand: FontRequirement = { ...bundled, family: 'Example Brand', assetId: 'asset_brand' };
const broken: FontRequirement = { ...brand, assetId: 'asset_broken' };
const missing: FontRequirement = { ...brand, assetId: 'asset_missing' };
const unbundled: FontRequirement = { ...bundled, family: 'Other family' };

class FakeFontFace {
  constructor(
    readonly family: string,
    readonly source: string,
    readonly descriptors: FontFaceDescriptors,
  ) {}

  load() {
    return this.source.includes('invalid')
      ? Promise.reject(new Error('Invalid font data'))
      : Promise.resolve(this as unknown as FontFace);
  }
}

it('loads and registers unique usable faces and reports individual failures', async () => {
  const createFace = vi.fn(
    (family: string, source: string, descriptors: FontFaceDescriptors) =>
      new FakeFontFace(family, source, descriptors),
  );
  const add = vi.fn();
  const italic = { ...brand, italic: true, weight: 700 };
  const fonts = await loadFonts(
    [bundled, brand, italic, broken, missing, unbundled, brand],
    new Map([
      ['asset_brand', 'https://assets.example/brand.ttf'],
      ['asset_broken', '/invalid.ttf'],
    ]),
    { createFace, fontSet: { add } },
  );

  expect(createFace).toHaveBeenCalledTimes(3);
  expect(createFace).toHaveBeenCalledWith('DM Sans', expect.stringContaining('dm-sans-2.ttf'), {
    weight: '600',
  });
  expect(createFace).toHaveBeenCalledWith(
    'elcode-brand-asset_brand',
    'url("https://assets.example/brand.ttf")',
    { weight: 'normal' },
  );
  expect(add).toHaveBeenCalledTimes(2);
  expect(fonts.size).toBe(6);
  for (const font of [bundled, brand, italic]) {
    expect(fonts.get(fontKey(font))).toEqual({ font, status: 'loaded' });
  }
  for (const [font, error] of [
    [broken, 'Invalid font data'],
    [missing, 'Missing font asset asset_missing'],
    [unbundled, 'No bundled font for Other family'],
  ] as const) {
    expect(fonts.get(fontKey(font))).toEqual({ font, status: 'failed', error });
  }
});
