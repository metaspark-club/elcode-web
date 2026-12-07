import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { RefreshNotice } from './RefreshNotice';

it('says what could not be refreshed, that it keeps trying, and offers a check now', async () => {
  const onRetry = vi.fn();
  render(
    <RefreshNotice
      subject="captions"
      error={new Error('Network error.')}
      checking={false}
      polling
      onRetry={onRetry}
    />,
  );
  const notice = screen.getByRole('status');
  expect(notice).toHaveTextContent('Couldn’t refresh captions. Network error.');
  expect(notice).toHaveTextContent('It keeps trying');
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(onRetry).toHaveBeenCalledOnce();
});

it('disables Try again while a check is running', () => {
  render(<RefreshNotice subject="captions" error={null} checking polling onRetry={vi.fn()} />);
  expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Couldn’t refresh captions.');
});

it('asks for a check when nothing keeps checking by itself', () => {
  render(
    <RefreshNotice
      subject="captions"
      error={null}
      checking={false}
      polling={false}
      onRetry={vi.fn()}
    />,
  );
  const notice = screen.getByRole('status');
  expect(notice).toHaveTextContent('Try again to check now.');
  expect(notice).not.toHaveTextContent('It keeps trying');
});
