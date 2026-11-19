import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { EmptyState } from './EmptyState';

it('defaults to a level-two heading and accepts an explanation without an action', () => {
  render(<EmptyState title="No files">Files appear here once added.</EmptyState>);

  expect(screen.getByRole('heading', { level: 2, name: 'No files' })).toBeInTheDocument();
  expect(screen.getByText('Files appear here once added.')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('honours the requested heading level and provides a keyboard-operable action', async () => {
  const user = userEvent.setup();
  const onClick = vi.fn();
  render(
    <EmptyState
      title="No matching files"
      headingLevel={3}
      action={
        <button type="button" onClick={onClick}>
          Clear filters
        </button>
      }
    >
      Clear the filters to see all files.
    </EmptyState>,
  );

  expect(screen.getByRole('heading', { level: 3, name: 'No matching files' })).toBeInTheDocument();
  expect(screen.getByText('Clear the filters to see all files.')).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Clear filters' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(onClick).toHaveBeenCalledOnce();
});
