// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = () => readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const declarations = (block: string) =>
  new Map(
    Array.from(block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g), ([, name, value]) => [
      name,
      value?.trim(),
    ]),
  );

const colours = {
  // §4.1 Core
  '--bg': '#E9E8E2',
  '--surface': '#F7F7F2',
  '--ink': '#000000',
  '--muted': '#55554F',
  '--border': '#85857D',
  '--grid-line': '#C5C5BC',
  '--dark-muted': '#B9B9B0',
  '--surface-hover': '#E2E2D8',
  '--surface-pressed': '#D3D3C7',
  '--lime': '#D5F400',
  '--violet': '#5830D9',
  '--violet-wash': '#EAE5FA',
  '--accent': '#000000',
  '--on-accent': '#FFFFFF',
  '--tint': '#D5F400',

  // §4.2 Actions
  '--color-primary': '#000000',
  '--color-primary-hover': '#242424',
  '--color-primary-pressed': '#383838',
  '--on-primary': '#FFFFFF',
  '--color-secondary': '#D5F400',
  '--color-secondary-hover': '#BEDB00',
  '--color-secondary-pressed': '#A9C300',
  '--on-secondary': '#000000',
  '--color-tertiary': '#5830D9',
  '--color-tertiary-hover': '#4520B5',
  '--color-tertiary-pressed': '#35178F',
  '--on-tertiary': '#FFFFFF',
  '--color-outline': '#F7F7F2',
  '--color-outline-hover': '#E2E2D8',
  '--color-outline-pressed': '#D3D3C7',
  '--on-outline': '#000000',
  '--color-quiet': 'transparent',
  '--color-quiet-hover': '#E2E2D8',
  '--color-quiet-pressed': '#D3D3C7',
  '--on-quiet': '#55554F',
  '--on-quiet-hover': '#000000',
  '--on-quiet-pressed': '#000000',
  '--selected-tab-bg': '#000000',
  '--selected-tab-ink': '#F7F7F2',

  // §4.3 Disabled, readonly, selection and focus
  '--disabled-bg': '#DFDFD6',
  '--disabled-ink': '#64645C',
  '--disabled-border': '#B4B4AB',
  '--readonly-bg': '#E9E8E2',
  '--readonly-ink': '#55554F',
  '--placeholder-ink': '#55554F',
  '--selection-bg': '#D5F400',
  '--selection-ink': '#000000',
  '--focus-color': '#5830D9',
  '--focus-on-violet': '#000000',
  '--focus-inverse': '#D5F400',

  // §4.4 Semantic states
  '--confirmed-bg': '#D5F400',
  '--confirmed-ink': '#000000',
  '--confirmed-border': '#000000',
  '--proposal-bg': '#EAE5FA',
  '--proposal-ink': '#4520B5',
  '--proposal-border': '#5830D9',
  '--review-bg': '#FFE08A',
  '--review-ink': '#594000',
  '--review-border': '#A37700',
  '--conflict-bg': '#FFE0DC',
  '--conflict-ink': '#981F26',
  '--conflict-border': '#B32630',
  '--missing-bg': '#DEDED4',
  '--missing-ink': '#4B4B44',
  '--missing-border': '#77776D',
  '--neutral-bg': 'transparent',
  '--neutral-ink': '#55554F',
  '--neutral-border': '#85857D',
};

function rootTokens(source: string) {
  const root = /^:root\s*\{([^}]+)\}/m.exec(source)?.[1];
  expect(root).toBeDefined();
  return declarations(root ?? '');
}

describe('design tokens', () => {
  it('matches the colour tables in §§4.1–4.4', () => {
    const tokens = rootTokens(css());

    for (const [token, expected] of Object.entries(colours)) {
      let value = tokens.get(token);
      const visited = new Set([token]);
      let alias = /^var\((--[\w-]+)\)$/.exec(value ?? '')?.[1];
      while (alias && !visited.has(alias)) {
        visited.add(alias);
        value = tokens.get(alias);
        alias = /^var\((--[\w-]+)\)$/.exec(value ?? '')?.[1];
      }
      expect(value?.toLowerCase(), token).toBe(expected.toLowerCase());
    }
  });

  it('uses square corners, 140 ms control motion and the bundled families', () => {
    const tokens = rootTokens(css());

    expect(tokens.get('--radius')).toBe('0px');
    expect(tokens.get('--duration-control')).toBe('140ms');
    expect(tokens.get('--font')).toMatch(/^['"]DM Sans['"],/);
    expect(tokens.get('--detail')).toMatch(/^['"]DM Sans['"],|^var\(--font\)$/);
    expect(tokens.get('--display')).toMatch(/^['"]Bricolage Grotesque['"],/);
  });

  it('sets every duration to 0ms for reduced motion', () => {
    const source = css();
    const regular = rootTokens(source);
    const reduced = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*:root\s*\{([^}]+)\}/.exec(
      source,
    )?.[1];
    expect(reduced).toBeDefined();
    const overrides = declarations(reduced ?? '');
    const durationNames = [...regular.keys()].filter((name) => name?.startsWith('--duration-'));

    expect(durationNames.length).toBeGreaterThan(1);
    for (const duration of durationNames) expect(overrides.get(duration), duration).toBe('0ms');
  });
});
