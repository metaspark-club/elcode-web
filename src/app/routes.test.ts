import { expect, it } from 'vitest';
import {
  brandPath,
  parseDesignEditorOrigin,
  parsePostStage,
  postDesignPath,
  postPath,
  strategySectionPath,
} from './routes';

it('builds brand dashboard and screen paths', () => {
  expect(brandPath('el-os')).toBe('/b/el-os');
  expect(brandPath('el-os', '/')).toBe('/b/el-os');
  expect(brandPath('el-os', '/settings')).toBe('/b/el-os/settings');
  expect(brandPath('a/b', '/settings')).toBe('/b/a%2Fb/settings');
});

it('builds a strategy section path', () => {
  expect(strategySectionPath('el-os', 'basics')).toBe('/b/el-os/brand-strategy/basics');
});

it('puts every post stage but the brief in the query', () => {
  const base = '/b/el-os/content-studio/posts/p1';
  expect(postPath('el-os', 'p1')).toBe(base);
  expect(postPath('el-os', 'p1', 'brief')).toBe(base);
  expect(postPath('el-os', 'p1', 'caption')).toBe(`${base}?stage=caption`);
  expect(postPath('el-os', 'p1', 'canvas')).toBe(`${base}?stage=canvas`);
  expect(postPath('el-os', 'p1', 'approval')).toBe(`${base}?stage=approval`);
});

it('reads a post stage, opening the brief for anything unknown', () => {
  expect(parsePostStage('caption')).toBe('caption');
  expect(parsePostStage('approval')).toBe('approval');
  expect(parsePostStage(null)).toBe('brief');
  expect(parsePostStage('captions')).toBe('brief');
});

it('builds the design editor path with the stage it returns to', () => {
  const base = '/b/el-os/content-studio/posts/p1/design';
  expect(postDesignPath('el-os', 'p1')).toBe(base);
  expect(postDesignPath('el-os', 'p1', 'approval')).toBe(`${base}?from=approval`);
  expect(parseDesignEditorOrigin('approval')).toBe('approval');
  expect(parseDesignEditorOrigin(null)).toBe('canvas');
  expect(parseDesignEditorOrigin('brief')).toBe('canvas');
});
