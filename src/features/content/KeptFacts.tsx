import { Link } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useFacts } from '../../api/facts';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { factsLedgerPath } from '../../app/routes';
import styles from './Content.module.css';

/** The facts a saved caption states (D-37), checked again when it is approved. */
export function KeptFacts({ factIds }: { factIds: string[] }) {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const facts = useFacts(client, brand.id, factIds.length > 0);
  if (factIds.length === 0) return null;
  const byId = new Map((facts.data ?? []).map((fact) => [fact.id, fact]));
  const found = factIds.flatMap((id) => byId.get(id) ?? []);
  const count = factIds.length === 1 ? '1 fact' : `${String(factIds.length)} facts`;
  const ledger = (
    <Link className={styles.inlineLink} to={factsLedgerPath(brand.slug)}>
      Open facts
    </Link>
  );
  return (
    <div className={styles.keptFacts}>
      <h3>Facts this caption states</h3>
      {facts.isPending ? <p className={styles.muted}>Loading facts…</p> : null}
      {facts.data && found.length > 0 ? (
        <ul className={styles.missingList}>
          {found.map((fact) => (
            <li key={fact.id}>
              {fact.statement}
              {fact.eligible_now ? null : (
                <p className={styles.fieldError}>
                  Can’t be used in posts now. Approval will be refused.
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {facts.error || (facts.data && found.length < factIds.length) ? (
        <p className={styles.muted}>
          {facts.error
            ? `This caption states ${count}. Couldn’t load them.`
            : `${String(factIds.length - found.length)} of ${count} could not be found.`}
        </p>
      ) : null}
      <p className={styles.hint}>Approving checks these facts again. {ledger}</p>
    </div>
  );
}
