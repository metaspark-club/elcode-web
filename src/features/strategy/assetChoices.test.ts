import { expect, it } from 'vitest';
import type { SourceFile } from '../../api/assets';
import {
  assetChoices,
  assetNote,
  archivedLinks,
  assetSaveError,
  linkedAsset,
} from './assetChoices';
import { testQuestion } from '../../test/testCatalog';

const logo: SourceFile = {
  id: 'logo',
  brand_id: 'brand',
  kind: 'photo',
  name: 'Logo.png',
  archived: false,
  current_revision: 2,
  created_at: '2026-11-28T00:00:00Z',
  updated_at: '2026-11-28T00:00:00Z',
};
const font: SourceFile = { ...logo, id: 'font', kind: 'font', name: 'Brand.ttf' };
const archived = { ...logo, id: 'old', name: 'Old.png', archived: true };
const second = { ...archived, id: 'second', name: 'Other.png' };
const question = {
  ...testQuestion('X1'),
  fields: [
    {
      key: 'rows',
      label: 'Rows',
      required: true,
      kind: 'list' as const,
      min_items: 0,
      max_items: 8,
      count: 'complete_rows' as const,
      fields: [
        {
          key: 'group',
          label: 'Group',
          kind: 'group' as const,
          required: true,
          fields: [
            {
              key: 'asset',
              label: 'File',
              kind: 'asset' as const,
              accepts: 'image' as const,
              required: true,
            },
          ],
        },
      ],
    },
  ],
};
const value = {
  rows: [
    { id: '1', group: { asset: 'old' } },
    { id: '2', group: { asset: 'second' } },
    { id: '3', group: { asset: 'old' } },
  ],
};

it('lists current stored files of the accepted kind only', () => {
  const files = [font, { ...logo, id: 'pending', current_revision: null }, archived, logo];
  expect(assetChoices(files, [], 'image', '')).toEqual([{ id: logo.id, label: logo.name }]);
  expect(assetChoices(files, [], 'font', '')).toEqual([{ id: font.id, label: font.name }]);
});
it('keeps an archived link first, marked Archived', () => {
  expect(assetChoices([logo], [archived], 'image', 'old')).toEqual([
    { id: 'old', label: 'Old.png · Archived' },
    { id: 'logo', label: 'Logo.png' },
  ]);
  expect(linkedAsset([logo], [archived], 'old')).toEqual({ file: archived, archived: true });
});
it('keeps a missing link first as File not in the library', () => {
  for (const id of ['missing', 'font', 'pending']) {
    expect(
      assetChoices(
        [logo, font, { ...logo, id: 'pending', current_revision: null }],
        [],
        'image',
        id,
      )[0],
    ).toEqual({ id, label: 'File not in the library' });
  }
});
it('notes archived and missing links, and none for a current file', () => {
  expect(assetNote(linkedAsset([logo], [], 'logo'))).toBeNull();
  expect(assetNote(undefined)).toBe('This file is no longer in the library. Pick another file.');
  expect(assetNote(linkedAsset([], [archived], 'old'))).toBe(
    'This file is archived, so this answer can’t be saved or published. Restore it in the Asset library, or pick another file.',
  );
});
it('finds archived links inside list rows, each once', () => {
  expect(archivedLinks(question, value, [second, archived])).toEqual([archived, second]);
});
it('names one archived file in the save error', () => {
  expect(assetSaveError(question, value, [archived])).toBe(
    '“Old.png” is archived. Restore it in the Asset library, or pick another file, then save.',
  );
});
it('names several archived files', () => {
  expect(assetSaveError(question, value, [second, archived])).toBe(
    'These files are archived: “Old.png”, “Other.png”. Restore them in the Asset library, or pick other files, then save.',
  );
});
it('returns no save error without archived links', () => {
  expect(assetSaveError(question, value, [])).toBeNull();
  expect(assetSaveError(question, {}, [archived])).toBeNull();
});
