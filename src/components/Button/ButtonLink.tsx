import type { ReactNode } from 'react';
import { Link, type To } from 'react-router';
import { Icon, type IconName } from '../Icon/Icon';
import type { ButtonVariant } from './Button';
import styles from './Button.module.css';

interface ButtonLinkProps {
  to: To;
  variant?: ButtonVariant;
  icon?: IconName;
  className?: string;
  children: ReactNode;
}

/** A link styled as a button, in any `Button` variant. Like `Button`, it defaults to `outline`. */
export function ButtonLink({
  to,
  variant = 'outline',
  icon,
  className = '',
  children,
}: ButtonLinkProps) {
  return (
    <Link to={to} className={[styles.button, styles[variant], className].filter(Boolean).join(' ')}>
      {icon ? (
        <span className={styles.icon}>
          <Icon name={icon} />
        </span>
      ) : null}
      {children}
    </Link>
  );
}
