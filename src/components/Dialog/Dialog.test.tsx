import { render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
});

describe('Dialog', () => {
  it('opens as a modal while mounted and is gone once unmounted', () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    const { rerender } = render(
      <Dialog title="Brands" onClose={vi.fn()}>
        Content
      </Dialog>,
    );
    expect(screen.getByRole('dialog', { name: 'Brands' })).toHaveAttribute('open');
    rerender(
      <Dialog title="Brands, renamed" onClose={vi.fn()}>
        Content
      </Dialog>,
    );
    expect(showModal).toHaveBeenCalledTimes(1);

    rerender(<></>);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
