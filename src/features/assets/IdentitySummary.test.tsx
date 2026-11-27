import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { SourceFile } from '../../api/assets';
import type { StrategyAnswer, StrategyCatalog } from '../../api/strategy';
import { testBrand, testQuestion } from '../strategy/testCatalog';
import { IdentitySummary } from './IdentitySummary';

const catalog: StrategyCatalog = {
  sections: [
    {
      id: 's6',
      title: 'Visual identity',
      questions: [
        {
          ...testQuestion('X1'),
          id: '6.2',
          fields: [
            {
              key: 's6.logos',
              label: 'Logos',
              required: true,
              kind: 'list',
              min_items: 0,
              max_items: 8,
              count: 'complete_rows',
              fields: [
                {
                  key: 'asset_id',
                  label: 'Logo file',
                  required: true,
                  kind: 'asset',
                  accepts: 'image',
                },
              ],
            },
          ],
        },
        {
          ...testQuestion('X1'),
          id: '6.3',
          fields: [
            {
              key: 'colour',
              label: 'Colour',
              required: true,
              kind: 'text',
              max_length: 7,
              multiline: false,
              format: 'hex_colour',
            },
          ],
        },
        {
          ...testQuestion('X1'),
          id: '6.4',
          fields: [
            {
              key: 's6.fonts',
              label: 'Fonts',
              required: true,
              kind: 'list',
              min_items: 0,
              max_items: 8,
              count: 'complete_rows',
              fields: [
                {
                  key: 'asset_id',
                  label: 'Font file',
                  required: false,
                  kind: 'asset',
                  accepts: 'font',
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};
const logo: SourceFile = {
  id: 'logo',
  brand_id: testBrand.id,
  kind: 'photo',
  name: 'Logo.png',
  archived: false,
  current_revision: 2,
  created_at: '2026-11-28T00:00:00Z',
  updated_at: '2026-11-28T00:00:00Z',
};
const font: SourceFile = { ...logo, id: 'font', kind: 'font', name: 'Brand.ttf' };
const answers: StrategyAnswer[] = [
  {
    question_id: '6.2',
    state: 'answered',
    revision: 1,
    updated_at: null,
    value: { 's6.logos': [{ id: 'row', asset_id: 'logo' }] },
  },
  {
    question_id: '6.3',
    state: 'empty',
    revision: 1,
    updated_at: null,
    value: { colour: '#123456' },
  },
  {
    question_id: '6.4',
    state: 'decide_later',
    revision: 1,
    updated_at: null,
    value: { 's6.fonts': [{ id: 'row', asset_id: 'font' }] },
  },
];
function setup(saved = answers, files = [logo, font], failure = false) {
  let failing = failure;
  const calls: string[] = [];
  const fetcher = vi.fn<typeof fetch>((input) => {
    if (!(input instanceof Request)) throw new Error('Expected request');
    const url = new URL(input.url);
    calls.push(url.pathname);
    if (failing)
      return Promise.resolve(
        Response.json(
          { error: { code: 'ERROR', message: 'Offline', request_id: 'identity' } },
          { status: 500 },
        ),
      );
    if (url.pathname.endsWith('/questions')) return Promise.resolve(Response.json(catalog));
    if (url.pathname.endsWith('/answers'))
      return Promise.resolve(Response.json({ answers: saved }));
    if (url.pathname.endsWith('/download'))
      return Promise.resolve(
        Response.json({ download_url: 'https://storage.test/logo.png', expires_in: 300 }),
      );
    expect(url.pathname).toBe(`/brands/${testBrand.id}/files`);
    return Promise.resolve(
      Response.json({
        files: files.filter(
          (file) => file.archived === (url.searchParams.get('archived') === 'true'),
        ),
      }),
    );
  });
  render(
    <ApiProvider client={createApiClient('http://api.test', fetcher)}>
      <MemoryRouter>
        <IdentitySummary brandId={testBrand.id} brandSlug={testBrand.slug} />
      </MemoryRouter>
    </ApiProvider>,
  );
  return {
    calls,
    recover: () => {
      failing = false;
    },
  };
}
it('summarises logos, colours and fonts with their states', async () => {
  setup();
  expect(screen.getByRole('status')).toHaveTextContent('Loading visual identity…');
  const logos = within(await screen.findByRole('region', { name: 'Logos' }));
  expect(logos.getByText('Answered')).toBeVisible();
  expect(logos.getByText('Logo.png')).toBeVisible();
  fireEvent.load(await logos.findByAltText('Logo.png'));
  expect(logos.getByRole('img', { name: 'Logo.png' })).toBeVisible();
  const colours = within(screen.getByRole('region', { name: 'Brand colours' }));
  expect(colours.getByText('In progress')).toBeVisible();
  expect(colours.getByText('#123456')).toBeVisible();
  const fonts = within(screen.getByRole('region', { name: 'Brand fonts' }));
  expect(fonts.getByText('Left for later')).toBeVisible();
  expect(fonts.getByText('Brand.ttf')).toBeVisible();
  expect(fonts.getByText('TTF')).toBeVisible();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});
it('marks an archived logo and a file not in the library', async () => {
  setup(answers, [{ ...logo, archived: true }]);
  expect(await screen.findByText('Archived')).toBeVisible();
  expect(screen.getByText('File not in the library')).toBeVisible();
});
it('links Edit visual identity and each block to section 6', async () => {
  setup();
  expect(await screen.findByRole('link', { name: 'Edit visual identity' })).toHaveAttribute(
    'href',
    '/b/el-os/brand-strategy/s6',
  );
  for (const [label, id] of [
    ['logos', '6.2'],
    ['brand colours', '6.3'],
    ['brand fonts', '6.4'],
  ] as const) {
    expect(screen.getByRole('link', { name: `Edit ${label}` })).toHaveAttribute(
      'href',
      `/b/el-os/brand-strategy/s6#question-${id}`,
    );
  }
});
it('shows Not added yet for unanswered questions', async () => {
  setup([]);
  expect(await screen.findAllByText('Not added yet.')).toHaveLength(3);
  expect(screen.getAllByText('Not started')).toHaveLength(3);
});
it('shows an error with Try again', async () => {
  const { calls, recover } = setup(answers, [logo, font], true);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Couldn’t load the visual identity. Offline',
  );
  recover();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('region', { name: 'Brand fonts' })).toBeVisible();
  expect(calls.filter((path) => path.endsWith('/questions'))).toHaveLength(2);
  expect(calls.filter((path) => path.endsWith('/answers'))).toHaveLength(2);
  expect(calls.filter((path) => path.endsWith('/files'))).toHaveLength(4);
});
