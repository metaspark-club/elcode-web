import type { DisplayState } from './progress';
import type { CardState } from './review';
import styles from './StateBadge.module.css';
export function StateBadge({ state, label }: { state: DisplayState | CardState; label: string }) {
  return (
    <span className={styles.badge} data-state={state}>
      {label}
    </span>
  );
}
