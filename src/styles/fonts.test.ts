// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('declares the eight local WOFF2 faces with swap and the correct family and weight', () => {
  const source = new URL('./fonts.css', import.meta.url);
  const css = readFileSync(source, 'utf8');
  const faces = [...css.matchAll(/@font-face\s*\{([^}]+)\}/g)];
  const families = [
    ['DM Sans', 'dm-sans'],
    ['Bricolage Grotesque', 'bricolage-grotesque'],
  ] as const;

  expect(faces).toHaveLength(8);
  for (const [family, filename] of families) {
    for (const [index, weight] of [400, 500, 600, 700].entries()) {
      const face = faces.find(
        ([, block]) =>
          block?.includes("font-family: '" + family + "';") &&
          block.includes('font-weight: ' + String(weight) + ';'),
      )?.[1];
      const url = /\bsrc:\s*url\(['"]?([^'")]+)['"]?\)\s+format\(['"]woff2['"]\);/.exec(
        face ?? '',
      )?.[1];
      const expectedUrl = '../assets/fonts/' + filename + '-' + String(index) + '.woff2';

      expect(face, family + ' ' + String(weight)).toBeDefined();
      expect(face).toMatch(/font-style:\s*normal;/);
      expect(face).toMatch(/font-display:\s*swap;/);
      expect(url).toBe(expectedUrl);
      expect(existsSync(new URL(expectedUrl, source))).toBe(true);
    }
  }
  expect(css.match(/\burl\(/g)).toHaveLength(8);
});

it('preloads the body and heading faces that every screen shows first', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const preloads = [...html.matchAll(/<link\s+rel="preload"\s+href="([^"]+)"([^>]*)>/g)];
  expect(preloads.map(([, href]) => href)).toEqual([
    '/src/assets/fonts/dm-sans-0.woff2',
    '/src/assets/fonts/bricolage-grotesque-2.woff2',
  ]);
  for (const [, , attributes] of preloads) {
    expect(attributes).toMatch(/as="font"/);
    expect(attributes).toMatch(/type="font\/woff2"/);
    expect(attributes).toMatch(/crossorigin/);
  }
});
