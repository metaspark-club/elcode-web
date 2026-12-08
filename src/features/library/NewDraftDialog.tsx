import { useId, useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useNewDraftFromLibrary, type LibraryItem } from '../../api/library';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { postPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import styles from './ApprovedLibrary.module.css';

const maxName = 120;

/** Copies an approved post's caption and design into a new, unapproved draft (product §7). */
export function NewDraftDialog({ item, onClose }: { item: LibraryItem; onClose: () => void }) {
  const id = useId();
  const client = useApiClient();
  const brand = useCurrentBrand();
  const create = useNewDraftFromLibrary(client, brand.id);
  const navigate = useNavigate();
  const nameInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(item.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const busy = create.isPending;

  useLayoutEffect(() => {
    nameInput.current?.select();
  }, []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    const problem = !trimmed
      ? 'Give the draft a name.'
      : trimmed.length > maxName
        ? 'Keep the name to 120 characters or fewer.'
        : null;
    setNameError(problem);
    if (problem) {
      nameInput.current?.focus();
      return;
    }
    create.mutate(
      { postId: item.post_id, name: trimmed },
      {
        onSuccess: (post) => {
          void navigate(postPath(brand.slug, post.id));
        },
      },
    );
  }

  return (
    <Dialog open title={`New draft from ${item.name}`} onClose={onClose} dismissDisabled={busy}>
      <form className={styles.form} onSubmit={submit} noValidate>
        <p>
          The draft gets this post’s brief, caption and editable design. It starts without any
          approvals, and the approved post stays unchanged.
        </p>
        <div className={styles.field}>
          <label htmlFor={id + '-name'}>Draft name</label>
          <input
            ref={nameInput}
            id={id + '-name'}
            value={name}
            maxLength={maxName + 20}
            autoComplete="off"
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? id + '-name-error' : undefined}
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
          ) : null}
        </div>
        {create.error ? (
          <p role="alert" className={styles.error}>
            {create.error.status === 404
              ? 'This post is no longer approved, so a draft can’t be made from it.'
              : `Couldn’t create the draft. ${create.error.message}`}
          </p>
        ) : null}
        <div className={styles.dialogActions}>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={busy}>
            {busy ? 'Creating…' : 'Create draft'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
