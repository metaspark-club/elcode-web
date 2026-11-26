import { useLayoutEffect, useRef, useState } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { useWriteFact, type Fact } from '../../api/facts';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import styles from './FactDialog.module.css';

/** Asks before retiring a fact, then retires it at the revision the ledger showed. */
export function RetireFactDialog({
  brandId,
  fact,
  onClose,
  onRetired,
  onStale,
}: {
  brandId: string;
  fact: Fact;
  onClose: () => void;
  onRetired: () => void;
  /** The fact changed since the ledger loaded it (409). */
  onStale: () => void;
}) {
  const client = useApiClient();
  const mutation = useWriteFact(client, brandId);
  const [failure, setFailure] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const busy = mutation.isPending;

  useLayoutEffect(() => {
    cancel.current?.focus();
  }, []);

  function retire() {
    setFailure(null);
    mutation.mutate(
      { kind: 'retire', fact },
      {
        onSuccess: onRetired,
        onError: (error) => {
          if (error.status === 409) onStale();
          else setFailure(`Couldn’t retire this fact. ${error.message}`);
        },
      },
    );
  }

  return (
    <Dialog open title="Retire this fact?" onClose={onClose} dismissDisabled={busy}>
      <div className={styles.statement}>
        <p>{fact.statement}</p>
        <p className={styles.hint}>
          A retired fact stays in the ledger, but it can’t be used in posts, edited or confirmed,
          and it isn’t included in the next published strategy version. If a strategy answer links
          to it, publishing is blocked.
        </p>
        <p className={styles.hint}>You can restore it later. It comes back unconfirmed.</p>
      </div>
      {failure ? (
        <p role="alert" className={styles.notice}>
          {failure}
        </p>
      ) : null}
      <div className={styles.actions}>
        <Button ref={cancel} onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="primary" onClick={retire} disabled={busy}>
          {busy ? 'Retiring…' : 'Retire fact'}
        </Button>
      </div>
    </Dialog>
  );
}
