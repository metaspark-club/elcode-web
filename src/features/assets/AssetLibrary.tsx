import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { setAssetArchived, useAssets, type SourceFile } from '../../api/assets';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { Button } from '../../components/Button/Button';
import { useFocusAfterClose } from '../../components/Dialog/useFocusAfterClose';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { Icon } from '../../components/Icon/Icon';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { AddAssetsDialog } from './AddAssetsDialog';
import { AssetDetailsDialog } from './AssetDetailsDialog';
import { assetDate, materialTypes } from './assetFiles';
import { FileTile } from './FileTile';
import { IdentitySummary } from './IdentitySummary';
import styles from './Assets.module.css';
import { queryKeys } from '../../api/queryKeys';

function AssetCard({
  brandId,
  file,
  selected,
  disabled,
  onSelect,
  onOpen,
}: {
  brandId: string;
  file: SourceFile;
  selected: boolean;
  disabled: boolean;
  onSelect: (id: string) => void;
  onOpen: (file: SourceFile, trigger: HTMLButtonElement) => void;
}) {
  const timeZone = useDisplayTimeZone();
  return (
    <li className={styles.card} data-selected={selected}>
      <FileTile
        name={file.name}
        kind={file.kind}
        preview={{ brandId, fileId: file.id, revision: file.current_revision }}
      />
      <label className={styles.selection}>
        <input
          type="checkbox"
          aria-label={`Select ${file.name}`}
          checked={selected}
          disabled={disabled}
          onChange={() => {
            onSelect(file.id);
          }}
        />
      </label>
      <div className={styles.cardCopy}>
        <p className={styles.category}>{materialTypes[file.kind]}</p>
        <h2 title={file.name}>{file.name}</h2>
        <div className={styles.version}>
          {file.current_revision === null ? null : <span>v{file.current_revision}</span>}
          <time dateTime={file.updated_at}>{assetDate(file.updated_at, timeZone)}</time>
          <span className={styles.badge}>
            {file.archived
              ? 'Archived'
              : file.current_revision === null
                ? 'Pending upload'
                : 'Stored'}
          </span>
        </div>
        <Button
          aria-label={`File details for ${file.name}`}
          disabled={disabled}
          onClick={(event) => {
            onOpen(file, event.currentTarget);
          }}
        >
          File details
        </Button>
      </div>
    </li>
  );
}

export function AssetLibrary() {
  const { id, slug } = useCurrentBrand();
  return <BrandAssetLibrary key={id} brandId={id} brandSlug={slug} />;
}

function BrandAssetLibrary({ brandId, brandSlug }: { brandId: string; brandSlug: string }) {
  const client = useApiClient();
  const cache = useQueryClient();
  const [params, setParams] = useSearchParams();
  const identity = params.get('tab') === 'identity';
  const archived = params.get('collection') === 'archived';
  const requestedType = params.get('type') ?? '';
  const material = Object.hasOwn(materialTypes, requestedType) ? requestedType : '';
  const asset = params.get('asset');
  const files = useAssets(client, brandId, archived, !identity);
  const labels = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const batchButton = useRef<HTMLButtonElement>(null);
  const collectionControl = useRef<HTMLSelectElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [dialog, setDialog] = useState<SourceFile | 'add' | null>(null);
  const focusAfterClose = useFocusAfterClose(dialog !== null);
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState<string[]>([]);
  const [selectionScope, setSelectionScope] = useState(params.toString());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Back and Forward clear the selection just as changing a filter directly does.
  if (selectionScope !== params.toString()) {
    setSelectionScope(params.toString());
    setSelection([]);
    if (identity) setSearch('');
  }

  const query = search.trim().toLowerCase();
  const visible = files.data?.filter(
    (file) =>
      (!asset || file.id === asset) &&
      (!material || file.kind === material) &&
      (!query ||
        file.name.toLowerCase().includes(query) ||
        materialTypes[file.kind].toLowerCase().includes(query)),
  );
  const selected = visible?.filter(({ id }) => selection.includes(id)) ?? [];
  const verb = archived ? 'Restore' : 'Archive';

  function changeFilters(updates: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(updates)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setError('');
    setNotice('');
    setParams(next, { preventScrollReset: true });
  }

  function changeSearch(value: string) {
    setSelection([]);
    setSearch(value);
    setError('');
    setNotice('');
  }

  function open(next: SourceFile | 'add', button: HTMLButtonElement) {
    trigger.current = button;
    setNotice('');
    setDialog(next);
  }

  function close(removed = false) {
    const button = trigger.current;
    setDialog(null);
    focusAfterClose(() => (!removed && button?.isConnected ? button : addButton.current));
  }

  async function changeSelected() {
    if (!selected.length || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    const results = await Promise.allSettled(
      selected.map(({ id }) => setAssetArchived(client, brandId, id, !archived)),
    );
    const failed = selected.filter((_, index) => results[index]?.status === 'rejected');
    const changed = selected.length - failed.length;
    if (failed.length)
      setError(
        `Couldn’t ${verb.toLowerCase()} ${failed.map(({ name }) => name).join(', ')}. Try again.`,
      );
    if (changed)
      setNotice(
        `${String(changed)} ${changed === 1 ? 'file' : 'files'} ${archived ? 'restored' : 'archived'}.`,
      );
    setSelection(failed.map(({ id }) => id));
    await cache.invalidateQueries({ queryKey: queryKeys.assets(brandId) });
    // The file's facts may change whether they can be used in posts (D-31).
    void cache.invalidateQueries({ queryKey: queryKeys.facts(brandId) });
    setBusy(false);
    requestAnimationFrame(() => {
      const action = batchButton.current;
      const destination = action && !action.disabled ? action : collectionControl.current;
      destination?.focus({ preventScroll: true });
    });
  }

  return (
    <>
      <PageHeader
        title="Asset library"
        description="Organize your brand’s files and notes, and keep track of earlier versions."
        actions={
          <Button
            variant="primary"
            icon={<Icon name="plus" />}
            ref={addButton}
            disabled={busy}
            onClick={(event) => {
              open('add', event.currentTarget);
            }}
          >
            Add files or notes
          </Button>
        }
      />
      <div className={styles.stack}>
        <p className={styles.storage}>
          Originals are stored in your brand’s library. Archiving keeps the file and its version
          history.
        </p>
        <div className={styles.actions} role="group" aria-label="Asset library views">
          <Button
            variant={identity ? 'outline' : 'primary'}
            aria-pressed={!identity}
            disabled={busy}
            onClick={() => {
              changeFilters({ tab: '' });
            }}
          >
            All files
          </Button>
          <Button
            variant={identity ? 'primary' : 'outline'}
            aria-pressed={identity}
            disabled={busy}
            onClick={() => {
              changeFilters({ tab: 'identity' });
            }}
          >
            Logos, colours &amp; fonts
          </Button>
        </div>
        {identity && notice ? (
          <p role="status" className={styles.help}>
            {notice}
          </p>
        ) : null}
        {identity ? (
          <IdentitySummary brandId={brandId} brandSlug={brandSlug} />
        ) : (
          <>
            <div className={styles.toolbar} role="group" aria-label="File filters">
              <label className={styles.field} htmlFor={`${labels}-search`}>
                Search files and notes
                <input
                  id={`${labels}-search`}
                  type="search"
                  value={search}
                  placeholder="Search by name or type"
                  disabled={busy}
                  onChange={(event) => {
                    changeSearch(event.currentTarget.value);
                  }}
                />
              </label>
              <label className={styles.field}>
                Material type
                <select
                  value={material}
                  disabled={busy}
                  onChange={(event) => {
                    changeFilters({ type: event.currentTarget.value });
                  }}
                >
                  <option value="">All types</option>
                  {Object.entries(materialTypes).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                Collection
                <select
                  ref={collectionControl}
                  value={archived ? 'archived' : ''}
                  disabled={busy}
                  onChange={(event) => {
                    changeFilters({ collection: event.currentTarget.value });
                  }}
                >
                  <option value="">Current</option>
                  <option value="archived">Archived</option>
                </select>
              </label>
            </div>
            {asset ? (
              <div className={styles.resultBar}>
                <p>Showing a linked file</p>
                <Button
                  onClick={() => {
                    changeFilters({ asset: '' });
                  }}
                  disabled={busy}
                >
                  Show all assets
                </Button>
              </div>
            ) : null}
            {files.isPending ? <p role="status">Loading files…</p> : null}
            {files.isError ? (
              <div className={styles.error}>
                <p role="alert">Couldn’t load files. {files.error.message}</p>
                <Button
                  disabled={busy || files.isFetching}
                  onClick={() => {
                    void files.refetch();
                  }}
                >
                  Try again
                </Button>
              </div>
            ) : null}
            <p role="status" className={notice ? styles.help : 'visually-hidden'}>
              {notice}
            </p>
            {error ? (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            ) : null}
            {visible ? (
              <>
                <div className={styles.resultBar}>
                  <p role="status">
                    <strong>{visible.length}</strong> {visible.length === 1 ? 'item' : 'items'}
                    {' / '}
                    <strong>{selected.length}</strong> selected
                  </p>
                  <Button
                    ref={batchButton}
                    disabled={!selected.length || busy}
                    onClick={() => {
                      void changeSelected();
                    }}
                  >
                    {busy ? (archived ? 'Restoring…' : 'Archiving…') : `${verb} selected`}
                  </Button>
                </div>
                {visible.length ? (
                  <ul className={styles.grid} aria-label="Files">
                    {visible.map((file) => (
                      <AssetCard
                        key={file.id}
                        brandId={brandId}
                        file={file}
                        selected={selection.includes(file.id)}
                        disabled={busy}
                        onOpen={open}
                        onSelect={(id) => {
                          setSelection((previous) =>
                            previous.includes(id)
                              ? previous.filter((item) => item !== id)
                              : [...previous, id],
                          );
                        }}
                      />
                    ))}
                  </ul>
                ) : query || material || asset ? (
                  <EmptyState
                    title="No matching files"
                    action={
                      <Button
                        onClick={() => {
                          changeSearch('');
                          changeFilters({ type: '', asset: '' });
                        }}
                      >
                        Clear filters
                      </Button>
                    }
                  >
                    Try a different search or material type.
                  </EmptyState>
                ) : archived ? (
                  <EmptyState title="No archived files">
                    Files you archive appear here and can be restored at any time.
                  </EmptyState>
                ) : (
                  <EmptyState
                    title="No files yet"
                    action={
                      <Button
                        onClick={(event) => {
                          open('add', event.currentTarget);
                        }}
                      >
                        Add files or notes
                      </Button>
                    }
                  >
                    Add a file or paste a note to start your brand’s library.
                  </EmptyState>
                )}
              </>
            ) : null}
          </>
        )}
      </div>
      {dialog === 'add' ? (
        <AddAssetsDialog
          brandId={brandId}
          onClose={() => {
            close();
          }}
          onSaved={(count) => {
            setNotice(`${String(count)} ${count === 1 ? 'item' : 'items'} added to the library.`);
            close();
          }}
        />
      ) : dialog ? (
        <AssetDetailsDialog
          key={dialog.id}
          brandId={brandId}
          file={dialog}
          onClose={() => {
            close();
          }}
          onCollectionChange={(file) => {
            setSelection((previous) => previous.filter((id) => id !== file.id));
            setNotice(file.archived ? 'File archived.' : 'File restored.');
            close(true);
          }}
        />
      ) : null}
    </>
  );
}
