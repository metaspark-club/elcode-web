import type { JSX } from 'react';
import type { StrategyVersion } from '../../api/strategy';
import { factTypes, publicUses } from '../facts/facts';
import { formatDateValue } from './review';
import styles from './VersionView.module.css';

/** The confirmed facts frozen into a published version, at the revision it published. */
export function FrozenFacts({ facts }: { facts: StrategyVersion['facts'] }): JSX.Element {
  return (
    <section className={styles.card} aria-labelledby="version-facts">
      <header className={styles.cardHeader}>
        <h2 id="version-facts">Facts in this version</h2>
        {facts.length ? (
          <span className={styles.count}>
            {facts.length} {facts.length === 1 ? 'fact' : 'facts'}
          </span>
        ) : null}
      </header>
      {facts.length ? (
        <ul className={styles.facts}>
          {facts.map((fact) => (
            <li key={fact.fact_id}>
              <p className={styles.factStatement}>{fact.statement}</p>
              <p className={styles.factDetails}>
                <span>{factTypes[fact.type]}</span>
                <span>
                  {publicUses[fact.public_use]}
                  {fact.public_use === 'conditional' && fact.condition
                    ? `: ${fact.condition}`
                    : null}
                </span>
                {fact.valid_from ? (
                  <span>
                    From <time dateTime={fact.valid_from}>{formatDateValue(fact.valid_from)}</time>
                  </span>
                ) : null}
                {fact.valid_to ? (
                  <span>
                    Until <time dateTime={fact.valid_to}>{formatDateValue(fact.valid_to)}</time>
                  </span>
                ) : null}
              </p>
              {fact.needs_recheck ? (
                <span className={styles.recheck}>Needed a re-check</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>No confirmed facts were frozen into this version.</p>
      )}
    </section>
  );
}
