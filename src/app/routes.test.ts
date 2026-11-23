import { expect, it } from 'vitest';
import { brandPath } from './routes';

it('builds brand dashboard and screen paths', () => {
  expect(brandPath('el-os')).toBe('/b/el-os');
  expect(brandPath('el-os', '/')).toBe('/b/el-os');
  expect(brandPath('el-os', '/settings')).toBe('/b/el-os/settings');
  expect(brandPath('a/b', '/settings')).toBe('/b/a%2Fb/settings');
});
