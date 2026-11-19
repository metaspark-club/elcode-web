import type { ComponentPropsWithRef, ReactElement, ReactNode } from 'react';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'outline' | 'quiet';

export type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant;
  icon?: ReactNode;
};

export function Button({
  variant = 'outline',
  type = 'button',
  className = '',
  icon,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={[styles.button, styles[variant], className].filter(Boolean).join(' ')}
    >
      {icon ? (
        <span aria-hidden="true" className={styles.icon}>
          {icon}
        </span>
      ) : null}
      {children}
    </button>
  );
}

export type IconButtonProps = Omit<
  ButtonProps,
  'children' | 'icon' | 'aria-label' | 'aria-labelledby' | 'dangerouslySetInnerHTML'
> & {
  label: string;
  icon: ReactElement;
};

export function IconButton({ label, className = '', ...props }: IconButtonProps) {
  return (
    <Button
      {...props}
      aria-label={label}
      className={[styles.iconOnly, className].filter(Boolean).join(' ')}
    />
  );
}
