import { useId } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { usePhotoDescription } from '../../api/assets';
import { Button } from '../../components/Button/Button';
import styles from './PhotoProposal.module.css';

const uses = {
  background: 'Background',
  cutout: 'Cutout',
  proof: 'Proof',
  gallery: 'Gallery',
} as const;
const flags: Record<string, string> = {
  consent_needed: 'Consent needed',
  minors_possible: 'Minors may be present',
  poor_quality: 'Poor image quality',
};

export function PhotoProposal({
  brandId,
  fileId,
  version,
}: {
  brandId: string;
  fileId: string;
  version: number;
}) {
  const query = usePhotoDescription(useApiClient(), brandId, fileId, version);
  const id = useId();
  const photo = query.data;
  const details = photo
    ? [
        ['Subjects', photo.subjects.join(', ')],
        ['Setting', photo.setting],
        ['Mood', photo.mood.join(', ')],
        ['Occasions', photo.occasions.join(', ')],
        ['Tags', photo.tags.join(', ')],
      ]
    : [];

  return (
    <section className={styles.proposal} aria-labelledby={id}>
      <header>
        <p className={styles.badge}>AI proposal</p>
        <h3 id={id}>Photo description · v{version}</h3>
      </header>
      {query.isPending ? <p role="status">Loading photo description…</p> : null}
      {query.isError ? (
        <div className={styles.error}>
          <p role="alert">Couldn’t load the photo description. {query.error.message}</p>
          <Button disabled={query.isFetching} onClick={() => void query.refetch()}>
            Try again
          </Button>
        </div>
      ) : null}
      {query.isSuccess && !photo ? (
        <p>No AI description is available for this version yet.</p>
      ) : null}
      {photo ? (
        <>
          <p>{photo.description}</p>
          <dl className={styles.details}>
            {details.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value || 'None suggested'}</dd>
              </div>
            ))}
          </dl>
          <div>
            <h4>Suggested uses</h4>
            {photo.suggested_uses.length ? (
              <ul className={styles.list}>
                {photo.suggested_uses.map(({ pillar, use, reason }, index) => (
                  <li key={`${use}-${String(index)}`}>
                    <strong>
                      {uses[use]} · {pillar}
                    </strong>{' '}
                    — {reason}
                  </li>
                ))}
              </ul>
            ) : (
              <p>None suggested.</p>
            )}
          </div>
          <div>
            <h4>Review flags</h4>
            {photo.review_flags.length ? (
              <ul className={styles.flags}>
                {photo.review_flags.map((flag, index) => (
                  <li key={`${flag}-${String(index)}`}>
                    {Object.hasOwn(flags, flag) ? flags[flag] : flag.replaceAll('_', ' ')}
                  </li>
                ))}
              </ul>
            ) : (
              <p>None flagged.</p>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
