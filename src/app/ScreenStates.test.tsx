import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { ScreenError, ScreenLoading } from './ScreenStates';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('shows loading, then a reload action when a screen’s code fails to load', async () => {
  const reload = vi.fn();
  vi.stubGlobal('location', { reload });
  let fail: (error: Error) => void = () => undefined;
  const router = createMemoryRouter([
    {
      errorElement: <ScreenError />,
      hydrateFallbackElement: <ScreenLoading />,
      children: [
        {
          path: '/',
          lazy: () =>
            new Promise((_, reject) => {
              fail = reject;
            }),
        },
      ],
    },
  ]);
  render(<RouterProvider router={router} />);
  expect(await screen.findByRole('status')).toHaveTextContent('Loading…');
  fail(new TypeError('Failed to fetch dynamically imported module'));
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Couldn’t open this page' }),
  ).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Reload' }));
  expect(reload).toHaveBeenCalledOnce();
});
