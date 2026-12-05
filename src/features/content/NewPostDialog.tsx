import { useId, useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useCreatePost } from '../../api/posts';
import type { StrategyVersionSummary } from '../../api/strategy';
import { postPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import styles from './Content.module.css';

const maxName = 120;

/** Names a new post and pins it to a published version, the latest by default (D-34). */
export function NewPostDialog({
  brandId,
  slug,
  versions,
  onClose,
}: {
  brandId: string;
  slug: string;
  /** Published versions, newest first. */
  versions: StrategyVersionSummary[];
  onClose: () => void;
}) {
  const id = useId();
  const client = useApiClient();
  const create = useCreatePost(client, brandId);
  const navigate = useNavigate();
  const nameInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [version, setVersion] = useState(versions[0]?.number ?? 1);
  const [nameError, setNameError] = useState<string | null>(null);
  const busy = create.isPending;

  useLayoutEffect(() => {
    nameInput.current?.focus();
  }, []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    const problem = !trimmed
      ? 'Give the post a name.'
      : trimmed.length > maxName
        ? 'Keep the name to 120 characters or fewer.'
        : null;
    setNameError(problem);
    if (problem) {
      nameInput.current?.focus();
      return;
    }
    create.mutate(
      { name: trimmed, package_version: version },
      {
        onSuccess: (post) => {
          void navigate(postPath(slug, post.id));
        },
      },
    );
  }

  return (
    <Dialog open title="New post" onClose={onClose} dismissDisabled={busy}>
      <form className={styles.form} onSubmit={submit} noValidate>
        <div className={styles.field}>
          <label htmlFor={id + '-name'}>Post name</label>
          <input
            ref={nameInput}
            id={id + '-name'}
            value={name}
            maxLength={maxName + 20}
            autoComplete="off"
            placeholder="For example: Spring trial week"
            aria-invalid={nameError ? true : undefined}
            aria-describedby={id + (nameError ? '-name-error' : '-name-hint')}
            disabled={busy}
            onChange={(event) => {
              setName(event.currentTarget.value);
              setNameError(null);
            }}
          />
          {nameError ? (
            <p id={id + '-name-error'} className={styles.fieldError}>
              {nameError}
            </p>
          ) : (
            <p id={id + '-name-hint'} className={styles.hint}>
              Only your team sees this name.
            </p>
          )}
        </div>
        <div className={styles.field}>
          <label htmlFor={id + '-version'}>Strategy version</label>
          <select
            id={id + '-version'}
            aria-describedby={id + '-version-hint'}
            value={version}
            disabled={busy}
            onChange={(event) => {
              setVersion(Number(event.currentTarget.value));
            }}
          >
            {versions.map((item, index) => (
              <option key={item.id} value={item.number}>
                {`Version ${String(item.number)}${index === 0 ? ' (latest)' : ''}`}
              </option>
            ))}
          </select>
          <p id={id + '-version-hint'} className={styles.hint}>
            The brief chooses its objective, audience and pillar from this version.
          </p>
        </div>
        {create.error ? (
          <p role="alert" className={styles.notice}>
            Couldn’t create the post. {create.error.message}
          </p>
        ) : null}
        <div className={styles.dialogActions}>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={busy}>
            {busy ? 'Creating…' : 'Create post'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
