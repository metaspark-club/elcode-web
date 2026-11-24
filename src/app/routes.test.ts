import { expect, it } from 'vitest';
import { brandPath, strategySectionPath } from './routes';

it('builds brand dashboard and screen paths', () => {
  expect(brandPath('el-os')).toBe('/b/el-os');
  expect(brandPath('el-os', '/')).toBe('/b/el-os');
  expect(brandPath('el-os', '/settings')).toBe('/b/el-os/settings');
  expect(brandPath('a/b', '/settings')).toBe('/b/a%2Fb/settings');
});

it('builds a strategy section path', () => {
  expect(strategySectionPath('el-os', 'basics')).toBe('/b/el-os/brand-strategy/basics');
});
