import type { ReactNode } from 'react';
import { Button } from '../Button/Button';
import styles from './RefreshNotice.module.css';

export interface RefreshNoticeProps {
  /** What couldn't be refreshed, in a sentence: "captions", "the processing status". */
  subject: string;
  error: Error | null;
  /** A check is running: Try again waits for it. */
  checking: boolean;
  /** The work is still running, so the screen keeps checking by itself. */
  polling: boolean;
  onRetry: () => void;
  /** What waits meanwhile, if anything: "Saving waits until …". */
  children?: ReactNode;
}

/**
 * A non-blocking notice for work being followed by polling whose refresh keeps failing (D-42).
 * The screen keeps what it last loaded; polling carries on, and Try again checks at once.
 */
export function RefreshNotice({
  subject,
  error,
  checking,
  polling,
  onRetry,
  children,
}: RefreshNoticeProps) {
  return (
    <div className={styles.notice} role="status">
      <p>
        Couldn’t refresh {subject}.{error ? ` ${error.message}` : ''}{' '}
        {polling ? 'It keeps trying, and what' : 'Try again to check now. What'} you see may be out
        of date.{children ? <> {children}</> : null}
      </p>
      <Button disabled={checking} onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
