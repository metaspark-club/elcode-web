// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('declares the eight local TrueType faces with swap and the correct family and weight', () => {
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
      const url = /\bsrc:\s*url\(['"]?([^'")]+)['"]?\)\s+format\(['"]truetype['"]\);/.exec(
        face ?? '',
      )?.[1];
      const expectedUrl = '../assets/fonts/' + filename + '-' + String(index) + '.ttf';

      expect(face, family + ' ' + String(weight)).toBeDefined();
      expect(face).toMatch(/font-style:\s*normal;/);
      expect(face).toMatch(/font-display:\s*swap;/);
      expect(url).toBe(expectedUrl);
      expect(existsSync(new URL(expectedUrl, source))).toBe(true);
    }
  }
  expect(css.match(/\burl\(/g)).toHaveLength(8);
});
