import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { PageHeader } from './PageHeader';

it('renders one H1 and omits the optional description and actions by default', () => {
  const { container } = render(<PageHeader title="Design tokens" />);

  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 1, name: 'Design tokens' })).toBeInTheDocument();
  expect(container.querySelector('p')).not.toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('renders the description and preserves the keyboard order of supplied actions', async () => {
  const user = userEvent.setup();
  render(
    <PageHeader
      title="Design tokens"
      description="Explore the type and colour roles."
      actions={
        <>
          <button type="button">View buttons</button>
          <button type="button">View typography</button>
        </>
      }
    />,
  );

  expect(screen.getByText('Explore the type and colour roles.')).toBeInTheDocument();
  await user.tab();
  expect(screen.getByRole('button', { name: 'View buttons' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: 'View typography' })).toHaveFocus();
});
