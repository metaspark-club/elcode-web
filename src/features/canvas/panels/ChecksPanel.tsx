import { Button } from '../../../components/Button/Button';
import type { DesignWarning } from '../checks/designChecks';
import type { CanvasStore } from '../store';
import styles from './ReviewPanels.module.css';

export function ChecksPanel({
  warnings,
  store,
  editable,
}: {
  warnings: readonly DesignWarning[] | undefined;
  store: CanvasStore;
  editable: boolean;
}) {
  return (
    <section className={styles.body} aria-label="Checks">
      {warnings === undefined ? <p role="status">Checking design…</p> : null}
      {warnings?.length === 0 ? <p role="status">No design warnings.</p> : null}
      {!!warnings?.length && (
        <ul className={styles.checks}>
          {warnings.map(({ message, code, layerId, fix }) => (
            <li key={code + (layerId ?? '')} className={styles.check}>
              {layerId ? (
                <Button
                  onClick={() => {
                    store.setSelection([layerId]);
                  }}
                >
                  {message}
                </Button>
              ) : (
                <p>{message}</p>
              )}
              {editable && fix ? (
                <Button
                  onClick={() => {
                    if (layerId) store.setSelection([layerId]);
                    store.apply(fix.apply);
                  }}
                >
                  {fix.label}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
