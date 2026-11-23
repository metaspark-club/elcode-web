import { useLayoutEffect, useRef, type JSX, type ReactNode } from 'react';
import { Button } from '../components/Button/Button';
import { PageHeader } from '../components/PageHeader/PageHeader';
import styles from './StandalonePage.module.css';

export function StandalonePage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): JSX.Element {
  const page = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    document.title = `${title} · Brandloom`;
    page.current?.querySelector('h1')?.focus();
  }, [title]);
  return (
    <main id="workspace" tabIndex={-1} ref={page} className={styles.page}>
      <div className={styles.brand}>
        <span className={styles.symbol} aria-hidden="true">
          b
        </span>
        <span className={styles.wordmark} translate="no">
          Brandloom
        </span>
      </div>
      {children}
    </main>
  );
}

export function LoadingBrands(): JSX.Element {
  return (
    <StandalonePage title="Brands">
      <PageHeader title="Brands" />
      <p role="status">Loading brands…</p>
    </StandalonePage>
  );
}

export function BrandsError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}): JSX.Element {
  return (
    <StandalonePage title="Couldn’t load brands">
      <PageHeader
        title="Couldn’t load brands"
        description={message}
        actions={
          <Button variant="primary" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    </StandalonePage>
  );
}
