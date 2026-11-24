import type { ReactNode } from 'react';
import { Link } from 'react-router';
import styles from '../components/Button/Button.module.css';
import { Icon, type IconName } from '../components/Icon/Icon';

interface ButtonLinkProps {
  to: string;
  variant: 'primary' | 'secondary' | 'outline';
  icon?: IconName;
  className?: string;
  children: ReactNode;
}

export function ButtonLink({ to, variant, icon, className = '', children }: ButtonLinkProps) {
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
