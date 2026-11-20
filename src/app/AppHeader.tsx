import type { ReactNode } from 'react';
import { ButtonLink } from './ButtonLink';
import { contentStudioPath } from './routes';
import styles from './AppHeader.module.css';

interface AppHeaderProps {
  title: string;
  menu?: ReactNode;
}

export function AppHeader({ title, menu }: AppHeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.location}>
        {menu}
        <div className={styles.breadcrumb}>
          <span className={styles.parent}>Workspace / </span>
          <strong className={styles.current}>{title}</strong>
        </div>
      </div>
      <ButtonLink to={contentStudioPath} variant="secondary" icon="plus" className={styles.create}>
        Create a post
      </ButtonLink>
    </header>
  );
}
