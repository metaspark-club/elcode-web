import { useRef, useState, type JSX } from 'react';
import { Link } from 'react-router';
import type { SourceFile } from '../../api/assets';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { AddAssetsDialog } from '../assets/AddAssetsDialog';
import { FileTile } from '../assets/FileTile';
import {
  acceptedKind,
  assetChoices,
  assetNote,
  linkedAsset,
  type AssetAccepts,
} from './assetChoices';
import styles from './FieldControl.module.css';

export interface AssetContext {
  brandId: string;
  current: readonly SourceFile[] | undefined;
  archived: readonly SourceFile[] | undefined;
  error: string | null;
  retry: () => void;
  /** Where a linked file is shown in the Asset library. */
  libraryPath: (fileId: string, archived: boolean) => string;
}
const words = {
  image: {
    upload: 'Upload a logo',
    help: 'Choose one PNG or JPEG file, up to 20 MiB. It’s stored in the Asset library.',
    empty: 'No logo files yet. Upload a PNG or JPEG logo.',
  },
  font: {
    upload: 'Upload a font file',
    help: 'Choose one TTF, OTF, WOFF or WOFF2 file, up to 20 MiB. It’s stored in the Asset library.',
    empty: 'No font files yet. Upload a TTF, OTF, WOFF or WOFF2 file.',
  },
};
export function AssetPicker({
  id,
  label,
  accepts,
  value,
  onChange,
  assets,
}: {
  id: string;
  label: JSX.Element;
  accepts: AssetAccepts;
  value: string;
  onChange: (next: string | null) => void;
  assets: AssetContext | undefined;
}): JSX.Element {
  const [uploading, setUploading] = useState(false);
  const select = useRef<HTMLSelectElement>(null);
  const upload = useRef<HTMLButtonElement>(null);
  if (!assets)
    return (
      <>
        <span>{label}</span>
        <p className={styles.hint}>Link this file in Brand strategy, section 6.</p>
      </>
    );
  if (assets.error && (!assets.current || !assets.archived))
    return (
      <>
        <span>{label}</span>
        <p className={styles.hint} role="alert">
          Couldn’t load files: {assets.error}
        </p>
        <Button onClick={assets.retry}>Try again</Button>
      </>
    );
  if (!assets.current || !assets.archived)
    return (
      <>
        <span>{label}</span>
        <p className={styles.hint} role="status">
          Loading files…
        </p>
      </>
    );
  const choices = assetChoices(assets.current, assets.archived, accepts, value);
  const found = value ? linkedAsset(assets.current, assets.archived, value) : undefined;
  // A file of the wrong kind can't be linked here, so it reads as missing, as in the choices.
  const linked = found?.file.kind === acceptedKind[accepts] ? found : undefined;
  const note = value ? assetNote(linked) : null;
  const copy = words[accepts];
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div className={styles.asset}>
        <select
          ref={select}
          id={id}
          value={value}
          aria-describedby={note ? `${id}-note` : undefined}
          aria-invalid={linked?.archived || undefined}
          onChange={(event) => {
            onChange(event.currentTarget.value || null);
          }}
        >
          <option value="">Not chosen</option>
          {choices.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.label}
            </option>
          ))}
        </select>
        {linked ? (
          <FileTile
            size="thumb"
            name={linked.file.name}
            kind={linked.file.kind}
            preview={{
              brandId: assets.brandId,
              fileId: linked.file.id,
              revision: linked.file.current_revision,
            }}
          />
        ) : null}
      </div>
      {!choices.length && !value ? <p className={styles.hint}>{copy.empty}</p> : null}
      {assets.error ? (
        <div className={styles.refreshError}>
          <p className={styles.hint} role="alert">
            Couldn’t refresh files: {assets.error}
          </p>
          <Button onClick={assets.retry}>Try again</Button>
        </div>
      ) : null}
      {note ? (
        <p id={`${id}-note`} className={styles.hint} data-tone="warning">
          {note}
          {linked?.archived ? (
            <>
              {' '}
              <Link className={styles.hintLink} to={assets.libraryPath(value, true)}>
                Open in Asset library
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      <Button
        className={styles.assetUpload}
        ref={upload}
        icon={<Icon name="plus" />}
        onClick={() => {
          setUploading(true);
        }}
      >
        {copy.upload}
      </Button>
      {uploading ? (
        <AddAssetsDialog
          brandId={assets.brandId}
          fixed={{
            kind: acceptedKind[accepts],
            title: copy.upload,
            help: copy.help,
            submit: 'Upload',
          }}
          onSaved={(_, ids) => {
            if (ids[0]) onChange(ids[0]);
            setUploading(false);
            requestAnimationFrame(() => select.current?.focus());
          }}
          onClose={() => {
            setUploading(false);
            requestAnimationFrame(() => upload.current?.focus());
          }}
        />
      ) : null}
    </>
  );
}
