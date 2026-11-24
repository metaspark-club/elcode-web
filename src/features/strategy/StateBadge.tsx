import type { DisplayState, SectionState } from './progress';
import styles from './StateBadge.module.css';
export function StateBadge({
  state,
  label,
}: {
  state: DisplayState | SectionState;
  label: string;
}) {
  return (
    <span className={styles.badge} data-state={state}>
      {label}
    </span>
  );
}
