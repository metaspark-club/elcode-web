import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { createMemoryRouter, Link, RouterProvider, useLocation } from 'react-router';
import { beforeAll, expect, it } from 'vitest';
import {
  LeaveWithoutSavingDialog,
  UnsavedChangesScope,
  useUnsavedChangesGuard,
  useUnsavedWarning,
  type SameRoute,
} from './UnsavedChanges';

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
});

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search + location.hash}</p>;
}

function Links() {
  return (
    <nav>
      <Link to="/other">Other page</Link>
      <Link to="/page?stage=captions">Same page, new query</Link>
      <Link to="/page#question-2">Same page, new hash</Link>
    </nav>
  );
}

function Guarded({ sameRoute }: { sameRoute: SameRoute }) {
  const [dirty, setDirty] = useState(true);
  const blocker = useUnsavedChangesGuard(dirty, sameRoute);
  return (
    <>
      <Links />
      <Where />
      <button
        type="button"
        onClick={() => {
          setDirty(false);
        }}
      >
        Save
      </button>
      <LeaveWithoutSavingDialog blocker={blocker}>
        <p>Your changes aren’t saved.</p>
      </LeaveWithoutSavingDialog>
    </>
  );
}

function renderAt(element: React.ReactNode) {
  const router = createMemoryRouter(
    [
      { path: '/page', element },
      { path: '/other', element: <Where /> },
    ],
    { initialEntries: ['/page'] },
  );
  render(<RouterProvider router={router} />);
  return userEvent.setup();
}

it('asks before leaving the page with unsaved changes; Stay keeps it and Leave goes', async () => {
  const user = renderAt(<Guarded sameRoute="allow" />);
  await user.click(screen.getByRole('link', { name: 'Other page' }));
  const dialog = screen.getByRole('dialog', { name: 'Leave without saving?' });
  expect(dialog).toHaveTextContent('Your changes aren’t saved.');
  await user.click(within(dialog).getByRole('button', { name: 'Stay' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByTestId('where')).toHaveTextContent('/page');
  await user.click(screen.getByRole('link', { name: 'Other page' }));
  await user.click(screen.getByRole('button', { name: 'Leave without saving' }));
  expect(screen.getByTestId('where')).toHaveTextContent('/other');
});

it('on a page, lets a query- or hash-only change through, since the editor stays', async () => {
  const user = renderAt(<Guarded sameRoute="allow" />);
  await user.click(screen.getByRole('link', { name: 'Same page, new query' }));
  expect(screen.getByTestId('where')).toHaveTextContent('/page?stage=captions');
  await user.click(screen.getByRole('link', { name: 'Same page, new hash' }));
  expect(screen.getByTestId('where')).toHaveTextContent('/page#question-2');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('in a dialog, blocks every navigation, since any of them closes it', async () => {
  const user = renderAt(<Guarded sameRoute="block" />);
  await user.click(screen.getByRole('link', { name: 'Same page, new query' }));
  expect(screen.getByRole('dialog', { name: 'Leave without saving?' })).toBeInTheDocument();
  expect(screen.getByTestId('where')).toHaveTextContent(/^\/page$/);
});

it('lets navigation through and stops the tab-close warning once changes are saved', async () => {
  const user = renderAt(<Guarded sameRoute="allow" />);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  await user.click(screen.getByRole('link', { name: 'Other page' }));
  expect(screen.getByTestId('where')).toHaveTextContent('/other');
});

function Part({ warning }: { warning: string | null }) {
  useUnsavedWarning(warning);
  return null;
}

it('a scope guards the warnings its parts register, and lists them in one dialog', async () => {
  function Page() {
    const [captionWarning, setCaptionWarning] = useState<string | null>(null);
    return (
      <UnsavedChangesScope>
        <Links />
        <Where />
        <Part warning="Your brief changes aren’t saved." />
        <Part warning={captionWarning} />
        <button
          type="button"
          onClick={() => {
            setCaptionWarning('Your caption changes aren’t saved.');
          }}
        >
          Edit caption
        </button>
      </UnsavedChangesScope>
    );
  }
  const user = renderAt(<Page />);
  await user.click(screen.getByRole('button', { name: 'Edit caption' }));
  await user.click(screen.getByRole('link', { name: 'Other page' }));
  const dialog = screen.getByRole('dialog', { name: 'Leave without saving?' });
  expect(within(dialog).getByText('Your brief changes aren’t saved.')).toBeInTheDocument();
  expect(within(dialog).getByText('Your caption changes aren’t saved.')).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: 'Stay' }));
  await act(async () => {
    await user.click(screen.getByRole('link', { name: 'Same page, new query' }));
  });
  expect(screen.getByTestId('where')).toHaveTextContent('/page?stage=captions');
});

it('a scope with no warnings guards nothing', async () => {
  const user = renderAt(
    <UnsavedChangesScope>
      <Links />
      <Part warning={null} />
    </UnsavedChangesScope>,
  );
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  await user.click(screen.getByRole('link', { name: 'Other page' }));
  expect(screen.getByTestId('where')).toHaveTextContent('/other');
});
