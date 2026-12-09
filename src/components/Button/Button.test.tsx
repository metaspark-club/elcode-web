import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { Button, IconButton, type IconButtonProps } from './Button';
import { ButtonLink } from './ButtonLink';
import styles from './Button.module.css';

function variantClass(variant: string) {
  const className = styles[variant];
  if (!className) throw new Error(`Missing CSS Module class for ${variant}`);
  return className;
}

describe('Button', () => {
  it('renders a native outline button that does not submit by default', () => {
    render(<Button>Save details</Button>);

    const button = screen.getByRole('button', { name: 'Save details' });
    expect(button).toBeInstanceOf(HTMLButtonElement);
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveClass(variantClass('outline'));
  });

  it.each(['primary', 'secondary', 'tertiary', 'outline', 'quiet'] as const)(
    'applies the %s variant class',
    (variant) => {
      render(<Button variant={variant}>Save details</Button>);

      expect(screen.getByRole('button')).toHaveClass(variantClass(variant));
    },
  );

  it('activates by click, Enter and Space, and receives Tab focus', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save details</Button>);
    const button = screen.getByRole('button', { name: 'Save details' });

    await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
    await user.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);
    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it('skips a disabled button during Tab and blocks activation', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <>
        <Button disabled onClick={onClick}>
          Unavailable
        </Button>
        <Button>Continue</Button>
      </>,
    );
    const disabled = screen.getByRole('button', { name: 'Unavailable' });

    expect(disabled).toBeDisabled();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus();
    await user.click(disabled);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('passes native props and a ref to the button element', () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button
        ref={ref}
        type="submit"
        name="intent"
        value="save"
        className="form-action"
        aria-describedby="hint"
      >
        Save details
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Save details' });

    expect(ref.current).toBe(button);
    expect(button).toHaveAttribute('type', 'submit');
    expect(button).toHaveAttribute('name', 'intent');
    expect(button).toHaveAttribute('value', 'save');
    expect(button).toHaveAttribute('aria-describedby', 'hint');
    expect(button).toHaveClass('form-action', variantClass('outline'));
  });

  it('hides the decorative icon from the accessible name', () => {
    render(<Button icon={<svg role="img" aria-label="Decorative icon" />}>Save details</Button>);

    const button = screen.getByRole('button', { name: 'Save details' });
    expect(within(button).queryByRole('img')).not.toBeInTheDocument();
  });
});

describe('IconButton', () => {
  it('requires a label in its props type', () => {
    // @ts-expect-error A decorative icon alone cannot name this button.
    const unnamed: IconButtonProps = { icon: <svg /> };
    expect(unnamed.icon).toBeDefined();
  });

  it('uses its label as the accessible name and supports keyboard activation', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <IconButton label="Move up" icon={<svg role="img" data-testid="icon" />} onClick={onClick} />,
    );
    const button = screen.getByRole('button', { name: 'Move up' });

    expect(button).toHaveAttribute('aria-label', 'Move up');
    expect(screen.getByTestId('icon').closest('[aria-hidden="true"]')).toBeInTheDocument();
    expect(within(button).queryByRole('img')).not.toBeInTheDocument();
    await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
    await user.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);
  });
});

describe('ButtonLink', () => {
  it('renders a link in any button variant, outline by default', () => {
    render(
      <MemoryRouter>
        <ButtonLink to={{ pathname: '/library', search: '?tab=reviews' }}>Open library</ButtonLink>
        <ButtonLink to="/posts" variant="tertiary">
          Posts
        </ButtonLink>
      </MemoryRouter>,
    );

    const library = screen.getByRole('link', { name: 'Open library' });
    expect(library).toHaveAttribute('href', '/library?tab=reviews');
    expect(library).toHaveClass(variantClass('button'), variantClass('outline'));
    expect(screen.getByRole('link', { name: 'Posts' })).toHaveClass(variantClass('tertiary'));
  });
});
