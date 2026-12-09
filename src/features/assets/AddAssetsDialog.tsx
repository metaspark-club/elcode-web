import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type SubmitEvent } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { createAsset, createAssetNote, createAssetRevision, getAsset } from '../../api/assets';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import {
  acceptFor,
  isUploadKind,
  materialTypes,
  maxNameLength,
  maxNoteLength,
  uploadAsset,
  uploadError,
  uploadSteps,
  validateFile,
  validateNote,
  type UploadKind,
  type UploadStep,
} from './assetFiles';
import styles from './Assets.module.css';
import { queryKeys } from '../../api/queryKeys';

interface Entry {
  file: File;
  key: string;
  step?: UploadStep | 'stored';
  error?: string;
}

function uniqueEntries(files: FileList | null) {
  const entries = new Map<string, Entry>();
  for (const file of Array.from(files ?? [])) {
    const key = JSON.stringify([file.name, file.size, file.lastModified]);
    if (!entries.has(key)) entries.set(key, { file, key });
  }
  return [...entries.values()];
}

export function AddAssetsDialog({
  brandId,
  onClose,
  onSaved,
  fixed,
}: {
  brandId: string;
  onClose: () => void;
  onSaved: (count: number, fileIds: string[]) => void;
  fixed?: { kind: UploadKind; title: string; help: string; submit: string };
}) {
  const client = useApiClient();
  const cache = useQueryClient();
  const id = useId();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [kind, setKind] = useState<UploadKind>(fixed?.kind ?? 'document');
  const [duplicates, setDuplicates] = useState(0);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [checked, setChecked] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteStored, setNoteStored] = useState(false);
  const [noteError, setNoteError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempts] = useState(() => new Map<string, { fileId: string; revision: number }>());
  const pending = entries.filter((entry) => entry.step !== 'stored');
  const wantsNote = !noteStored && Boolean(name || text);
  const noteValidation = checked && wantsNote ? validateNote(name, text) : undefined;

  function updateEntry(key: string, changes: Partial<Entry>) {
    setEntries((previous) =>
      previous.map((entry) => (entry.key === key ? { ...entry, ...changes } : entry)),
    );
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setChecked(true);
    setFormError('');
    if (!pending.length && !wantsNote) {
      setFormError(
        fixed ? 'Choose a file to upload.' : 'Choose a file or paste a note to add to the library.',
      );
      return;
    }
    if (
      pending.some(({ file }) => validateFile(file, kind)) ||
      (wantsNote && validateNote(name, text))
    ) {
      setFormError('Correct the marked entries, then try again.');
      return;
    }

    setBusy(true);
    let failed = 0;
    // Keep hashing and uploading bounded when many large originals are selected.
    for (const { file, key } of pending) {
      updateEntry(key, { error: undefined });
      try {
        const previous = attempts.get(key);
        if (previous) {
          const detail = await getAsset(client, brandId, previous.fileId);
          if (
            detail.revisions.some(
              (revision) =>
                revision.revision === previous.revision && revision.processing_state === 'stored',
            )
          ) {
            updateEntry(key, { step: 'stored' });
            continue;
          }
          if (detail.file.archived || detail.file.current_revision !== null) {
            throw new Error('This file changed in the library. Open its file details to continue.');
          }
        }

        await uploadAsset(
          client,
          brandId,
          file,
          async (sha256) => {
            const metadata = { original_filename: file.name, size_bytes: file.size, sha256 };
            const upload = previous
              ? await createAssetRevision(client, brandId, previous.fileId, {
                  ...metadata,
                  expected_revision: null,
                })
              : await createAsset(client, brandId, { ...metadata, name: file.name, kind });
            attempts.set(key, { fileId: upload.file.id, revision: upload.revision.revision });
            return upload;
          },
          (step) => {
            updateEntry(key, { step });
          },
        );
        updateEntry(key, { step: 'stored' });
      } catch (error) {
        failed++;
        updateEntry(key, { step: undefined, error: uploadError(error) });
      }
    }

    if (wantsNote) {
      setNoteSaving(true);
      setNoteError('');
      try {
        await createAssetNote(client, brandId, { name: name.trim(), text });
        setNoteStored(true);
      } catch (error) {
        failed++;
        setNoteError(uploadError(error));
      } finally {
        setNoteSaving(false);
      }
    }

    await cache.invalidateQueries({ queryKey: queryKeys.assets(brandId) });
    setBusy(false);
    if (!failed)
      onSaved(
        entries.length + Number(wantsNote || noteStored),
        entries.flatMap(({ key }) => {
          const attempt = attempts.get(key);
          return attempt ? [attempt.fileId] : [];
        }),
      );
  }

  return (
    <Dialog title={fixed?.title ?? 'Add files or notes'} onClose={onClose} dismissDisabled={busy}>
      <form
        className={styles.stack}
        onSubmit={(event) => {
          void submit(event);
        }}
      >
        <p className={styles.help} id={`${id}-file-help`}>
          {fixed?.help ??
            'Choose one or more files of the same material type, up to 20 MiB each. Documents can be PDF, DOCX or TXT. Photos can be JPEG or PNG. Fonts can be TTF, OTF, WOFF or WOFF2.'}
        </p>
        <div className={styles.formFields}>
          <label className={styles.field}>
            Choose files
            <input
              type="file"
              multiple={!fixed}
              accept={acceptFor(fixed?.kind)}
              aria-describedby={`${id}-file-help`}
              disabled={busy}
              onChange={(event) => {
                const next = uniqueEntries(event.currentTarget.files);
                const stored = entries.filter(({ step }) => step === 'stored');
                const selected = next.filter(
                  ({ key }) => !stored.some((entry) => entry.key === key),
                );
                setEntries([...stored, ...selected]);
                setDuplicates((event.currentTarget.files?.length ?? 0) - selected.length);
                setChecked(false);
                setFormError('');
              }}
            />
          </label>
          {!fixed ? (
            <label className={styles.field}>
              Material type
              <select
                value={kind}
                disabled={busy || pending.some(({ key }) => attempts.has(key))}
                onChange={(event) => {
                  if (isUploadKind(event.currentTarget.value)) setKind(event.currentTarget.value);
                  setFormError('');
                }}
              >
                <option value="document">{materialTypes.document}</option>
                <option value="photo">{materialTypes.photo}</option>
                <option value="font">{materialTypes.font}</option>
              </select>
            </label>
          ) : null}
        </div>
        {duplicates ? (
          <p className={styles.help} role="status">
            {duplicates} {duplicates === 1 ? 'duplicate skipped' : 'duplicates skipped'}.
          </p>
        ) : null}
        {entries.length ? (
          <ul className={styles.rows} aria-label="Selected files">
            {entries.map(({ file, key, step, error }) => {
              const validation =
                checked && step !== 'stored' ? validateFile(file, kind) : undefined;
              const problem = validation ?? error;
              return (
                <li className={styles.uploadRow} key={key}>
                  <strong>{file.name}</strong>
                  {problem ? (
                    <span className={styles.errorText} role="alert">
                      {problem}
                    </span>
                  ) : (
                    <span className={styles.help} role="status">
                      {step === 'stored' ? 'Stored' : step ? uploadSteps[step] : 'Ready to upload'}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
        {!fixed ? (
          <details className={styles.disclosure}>
            <summary>Paste a note</summary>
            <div className={styles.stack}>
              <label className={styles.field}>
                Note title
                <input
                  maxLength={maxNameLength}
                  value={name}
                  disabled={busy || noteStored}
                  onChange={(event) => {
                    setName(event.currentTarget.value);
                    setNoteError('');
                    setFormError('');
                  }}
                />
              </label>
              <label className={styles.field}>
                Original reference text
                <textarea
                  rows={4}
                  maxLength={maxNoteLength}
                  value={text}
                  disabled={busy || noteStored}
                  onChange={(event) => {
                    setText(event.currentTarget.value);
                    setNoteError('');
                    setFormError('');
                  }}
                />
              </label>
              {noteValidation || noteError ? (
                <p className={styles.errorText} role="alert">
                  {noteValidation || noteError}
                </p>
              ) : null}
              {noteSaving || noteStored ? (
                <p className={styles.help} role="status">
                  {noteStored ? 'Note stored' : 'Saving note…'}
                </p>
              ) : null}
            </div>
          </details>
        ) : null}
        {formError ? (
          <p className={styles.error} role="alert">
            {formError}
          </p>
        ) : null}
        <div className={styles.actions}>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy
              ? fixed
                ? 'Uploading…'
                : 'Adding to library…'
              : (fixed?.submit ?? 'Add to library')}
          </Button>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
