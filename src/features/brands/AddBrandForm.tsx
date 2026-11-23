import { useId, useRef, useState, type SubmitEvent } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { useCreateBrand, type ApiBrand } from '../../api/brands';
import { Button } from '../../components/Button/Button';
import styles from './AddBrandForm.module.css';

export function AddBrandForm({ onCreated }: { onCreated: (brand: ApiBrand) => void }) {
  const nameId = useId();
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const create = useCreateBrand(useApiClient());

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (create.isPending) return;
    const form = event.currentTarget;
    const value = new FormData(form).get('name');
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name) {
      setError('Enter a brand name.');
      input.current?.focus();
      return;
    }
    setError(null);
    create.mutate(name, {
      onError: (failure) => {
        setError(failure.message);
        input.current?.focus();
      },
      onSuccess: (brand) => {
        form.reset();
        onCreated(brand);
      },
    });
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.field}>
        <label htmlFor={nameId}>Brand name</label>
        <input
          ref={input}
          id={nameId}
          name="name"
          maxLength={80}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={() => {
            setError(null);
          }}
        />
        {error ? (
          <p id={errorId} role="alert" className={styles.error}>
            {error}
          </p>
        ) : null}
      </div>
      <Button type="submit" variant="primary" disabled={create.isPending}>
        {create.isPending ? 'Adding…' : 'Add brand'}
      </Button>
    </form>
  );
}
