import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState, type SubmitEvent } from 'react';
import { Link, useBlocker } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { postQueryKey, useSaveBrief, type Post } from '../../api/posts';
import type { CustomerAction } from '../../api/settings';
import {
  getStrategyVersion,
  strategyVersionQueryKey,
  useStrategyVersion,
  useStrategyVersions,
} from '../../api/strategy';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { strategyVersionPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { formatAddedDate } from '../facts/facts';
import { customerActionLabels } from '../settings/settings';
import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import {
  briefOptions,
  draftFromBrief,
  isDraftChanged,
  rowSources,
  rowsMissingIn,
  saveBody,
  validatePrices,
  type BriefDraft,
  type MissingRow,
  type RowField,
  type RowOption,
} from './brief';
import { BriefStatusBadge, missingSentence } from './BriefStatus';
import { PricesFieldset } from './PricesFieldset';
import styles from './Content.module.css';

const required: ReadonlySet<RowField> = new Set(['objective_id', 'segment_id', 'pillar_id']);

/** The brief form and its status card; every save is one new brief revision (D-33, D-34). */
export function BriefEditor({ post }: { post: Post }) {
  const id = useId();
  const client = useApiClient();
  const cache = useQueryClient();
  const brand = useCurrentBrand();
  const timeZone = useDisplayTimeZone();
  const save = useSaveBrief(client, brand.id, post.id);
  const versions = useStrategyVersions(client, brand.id);
  const form = useRef<HTMLFormElement>(null);

  const savedDraft = useMemo(() => draftFromBrief(post.brief), [post.brief]);
  // The user's choices and the revision they started from. Until they change something, the
  // form follows the saved brief. A save sends that base revision, so a newer revision that
  // loads in the background while they edit gives a conflict instead of being overwritten.
  const [edits, setEdits] = useState<{ draft: BriefDraft; base: number } | null>(null);
  const draft = edits?.draft ?? savedDraft;
  const changed = edits !== null && isDraftChanged(edits.draft, post.brief);
  const [saved, setSaved] = useState(false);
  const [showPriceErrors, setShowPriceErrors] = useState(false);
  const [checkingVersion, setCheckingVersion] = useState(false);
  const [versionError, setVersionError] = useState<string | null>(null);
  const [move, setMove] = useState<{ number: number; missing: MissingRow[] } | null>(null);

  const version = useStrategyVersion(client, brand.id, draft.package_version);
  const options = useMemo(() => (version.data ? briefOptions(version.data) : null), [version.data]);
  const priceProblems = validatePrices(draft.prices);
  const busy = save.isPending || checkingVersion;

  const blocker = useBlocker(changed || save.isPending);
  useEffect(() => {
    if (!changed && !save.isPending) return;
    function preventUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener('beforeunload', preventUnload);
    return () => {
      window.removeEventListener('beforeunload', preventUnload);
    };
  }, [changed, save.isPending]);

  function update(patch: Partial<BriefDraft>) {
    setEdits({ draft: { ...draft, ...patch }, base: edits?.base ?? post.brief.revision });
    setSaved(false);
    setVersionError(null);
    save.reset();
  }

  async function chooseVersion(number: number) {
    if (number === draft.package_version || !options) return;
    setCheckingVersion(true);
    setVersionError(null);
    try {
      const target = await cache.query({
        queryKey: strategyVersionQueryKey(brand.id, number),
        queryFn: () => getStrategyVersion(client, brand.id, number),
        staleTime: Infinity,
      });
      const missing = rowsMissingIn(draft, options, briefOptions(target));
      if (missing.length === 0) update({ package_version: number });
      else setMove({ number, missing });
    } catch (error) {
      setVersionError(
        `Couldn’t load version ${String(number)}. ${error instanceof Error ? error.message : ''}`,
      );
    } finally {
      setCheckingVersion(false);
    }
  }

  function moveAndClear() {
    if (!move) return;
    const cleared = Object.fromEntries(move.missing.map(({ field }) => [field, null]));
    update({ ...cleared, package_version: move.number });
    setMove(null);
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edits || !changed || busy) return;
    const first = priceProblems.findIndex((problem) => problem !== null);
    if (first !== -1) {
      setShowPriceErrors(true);
      const control = form.current?.querySelector<HTMLElement>(
        `#${CSS.escape(`${id}-price-${String(first)}-${priceProblems[first]?.field ?? 'item'}`)}`,
      );
      control?.focus();
      return;
    }
    setSaved(false);
    save.mutate(saveBody(draft, edits.base), {
      onSuccess: () => {
        setEdits(null);
        setShowPriceErrors(false);
        setSaved(true);
      },
      onError: (error) => {
        if (error.status !== 409) return;
        // The current brief has loaded (useSaveBrief refetches it on a conflict); the user's
        // choices now apply on top of it.
        const current = cache.getQueryData<Post>(postQueryKey(brand.id, post.id));
        if (current)
          setEdits((previous) => previous && { ...previous, base: current.brief.revision });
      },
    });
  }

  const conflict = save.error?.status === 409 && save.error.code === 'REVISION_CONFLICT';
  const versionLabel = `version ${String(draft.package_version)}`;

  return (
    <div className={styles.grid}>
      <section className={styles.card} aria-labelledby={id + '-brief'}>
        <h2 id={id + '-brief'}>Content brief</h2>
        <form ref={form} className={styles.form} onSubmit={submit} noValidate>
          <div className={styles.field}>
            <label htmlFor={id + '-version'}>Strategy version</label>
            <select
              id={id + '-version'}
              aria-describedby={id + '-version-hint'}
              value={draft.package_version}
              disabled={busy || !versions.data || !options}
              onChange={(event) => {
                void chooseVersion(Number(event.currentTarget.value));
              }}
            >
              {(versions.data ?? [{ id: 'current', number: draft.package_version }]).map(
                (item, index) => (
                  <option key={item.id} value={item.number}>
                    {`Version ${String(item.number)}${index === 0 && versions.data ? ' (latest)' : ''}`}
                  </option>
                ),
              )}
            </select>
            <p id={id + '-version-hint'} className={styles.hint}>
              {checkingVersion
                ? 'Checking the version…'
                : 'The choices below come from this published version.'}
            </p>
            {versionError ? (
              <p role="alert" className={styles.fieldError}>
                {versionError}
              </p>
            ) : null}
          </div>

          {version.error ? (
            <div role="alert" className={styles.notice}>
              <p>
                Couldn’t load {versionLabel}. {version.error.message}
              </p>
              <Button
                onClick={() => {
                  void version.refetch();
                }}
              >
                Try again
              </Button>
            </div>
          ) : null}

          <div className={styles.pair}>
            {rowSources.slice(0, 2).map((source) => (
              <RowSelect
                key={source.field}
                id={`${id}-${source.field}`}
                label={source.label}
                field={source.field}
                options={options?.[source.field] ?? null}
                value={draft[source.field]}
                versionLabel={versionLabel}
                disabled={busy}
                onChange={(value) => {
                  update({ [source.field]: value });
                }}
              />
            ))}
          </div>
          <div className={styles.pair}>
            {rowSources.slice(2, 4).map((source) => (
              <RowSelect
                key={source.field}
                id={`${id}-${source.field}`}
                label={source.label}
                field={source.field}
                options={options?.[source.field] ?? null}
                value={draft[source.field]}
                versionLabel={versionLabel}
                disabled={busy}
                onChange={(value) => {
                  update({ [source.field]: value });
                }}
              />
            ))}
          </div>
          <div className={styles.pair}>
            <div className={styles.field}>
              <label htmlFor={id + '-action'}>Customer action</label>
              <select
                id={id + '-action'}
                aria-describedby={id + '-action-hint'}
                value={draft.customer_action}
                disabled={busy}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  const action = Object.keys(customerActionLabels).find(
                    (key): key is CustomerAction => key === value,
                  );
                  if (action) update({ customer_action: action });
                }}
              >
                {Object.entries(customerActionLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <p id={id + '-action-hint'} className={styles.hint}>
                What you want people to do after seeing the post.
              </p>
            </div>
            {rowSources.slice(4).map((source) => (
              <RowSelect
                key={source.field}
                id={`${id}-${source.field}`}
                label={source.label}
                field={source.field}
                options={options?.[source.field] ?? null}
                value={draft[source.field]}
                versionLabel={versionLabel}
                disabled={busy}
                onChange={(value) => {
                  update({ [source.field]: value });
                }}
              />
            ))}
          </div>
          <dl className={styles.fixed}>
            <div>
              <dt>Language</dt>
              <dd>English</dd>
            </div>
            <div>
              <dt>Format</dt>
              <dd>Instagram portrait · 1080 × 1350</dd>
            </div>
          </dl>

          <PricesFieldset
            id={id}
            prices={draft.prices}
            problems={showPriceErrors ? priceProblems : null}
            disabled={busy}
            onChange={(prices) => {
              update({ prices });
            }}
          />

          <div className={styles.actions}>
            <Button variant="primary" type="submit" disabled={busy || !changed}>
              {save.isPending ? 'Saving…' : 'Save brief'}
            </Button>
            {changed ? <p className={styles.muted}>You have unsaved changes.</p> : null}
            <p className={styles.muted} role="status">
              {saved ? `Saved as revision ${String(post.brief.revision)}.` : ''}
            </p>
          </div>
          {save.error ? (
            <p role="alert" className={styles.notice}>
              {conflict && changed
                ? `Someone else saved this brief. Revision ${String(post.brief.revision)} has loaded; your choices are kept. Save again to apply them.`
                : conflict
                  ? `Someone else saved this brief with the same choices. Revision ${String(post.brief.revision)} has loaded.`
                  : save.error.code === 'BRIEF_REFERENCE_NOT_FOUND'
                    ? `Some choices aren’t in this strategy version. ${save.error.message}`
                    : `Couldn’t save the brief. ${save.error.message}`}
            </p>
          ) : null}
        </form>
      </section>

      <aside className={styles.card} aria-labelledby={id + '-status'}>
        <h2 id={id + '-status'}>Saved brief</h2>
        <div className={styles.status}>
          <BriefStatusBadge brief={post.brief} />
          {post.brief.complete ? (
            <p className={styles.muted}>Captions can be written from this brief.</p>
          ) : (
            <p className={styles.muted}>
              Still needed before captions can be written: {missingSentence(post.brief)}.
            </p>
          )}
          <p className={styles.muted}>
            Revision {post.brief.revision}, saved {formatAddedDate(post.brief.created_at, timeZone)}
            . Strategy version {post.brief.package_version.number}.
          </p>
          <p className={styles.muted}>
            <Link to={strategyVersionPath(brand.slug, post.brief.package_version.number)}>
              View strategy version {post.brief.package_version.number}
            </Link>
          </p>
        </div>
        <p className={styles.note}>
          Saving the brief doesn’t approve anything. You approve the exact caption in the next
          stage.
        </p>
      </aside>

      {move ? (
        <MoveVersionDialog
          from={draft.package_version}
          to={move.number}
          missing={move.missing}
          onMove={moveAndClear}
          onStay={() => {
            setMove(null);
          }}
        />
      ) : null}
      {blocker.state === 'blocked' ? (
        <Dialog
          open
          title="Leave without saving?"
          onClose={() => {
            blocker.reset();
          }}
        >
          <p>
            {save.isPending
              ? 'Your brief is still saving. If you leave now, it may still be saved.'
              : 'Your changes to this brief aren’t saved.'}
          </p>
          <div className={styles.dialogActions}>
            <Button
              onClick={() => {
                blocker.reset();
              }}
            >
              Stay
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                blocker.proceed();
              }}
            >
              Leave without saving
            </Button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

function RowSelect({
  id,
  label,
  field,
  options,
  value,
  versionLabel,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  field: RowField;
  options: RowOption[] | null;
  value: string | null;
  versionLabel: string;
  disabled: boolean;
  onChange: (value: string | null) => void;
}) {
  const optional = !required.has(field);
  const chosen = options?.find((option) => option.id === value);
  const hint = !options
    ? 'Loading the choices…'
    : options.length === 0
      ? `There are none in ${versionLabel}. Add them in Brand strategy and publish a new version.`
      : value !== null && !chosen
        ? `This choice isn’t in ${versionLabel}.`
        : (chosen?.detail ?? null);
  return (
    <div className={styles.field}>
      <label htmlFor={id}>
        {label}
        {optional ? ' (optional)' : ''}
      </label>
      <select
        id={id}
        value={value ?? ''}
        aria-describedby={hint ? id + '-hint' : undefined}
        disabled={disabled || !options || (options.length === 0 && value === null)}
        onChange={(event) => {
          onChange(event.currentTarget.value || null);
        }}
      >
        <option value="">{optional ? 'None' : 'Choose…'}</option>
        {options?.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
        {value !== null && options && !chosen ? <option value={value}>Removed entry</option> : null}
      </select>
      {hint ? (
        <p id={id + '-hint'} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function MoveVersionDialog({
  from,
  to,
  missing,
  onMove,
  onStay,
}: {
  from: number;
  to: number;
  missing: MissingRow[];
  onMove: () => void;
  onStay: () => void;
}) {
  return (
    <Dialog open title={`Move to version ${String(to)}?`} onClose={onStay}>
      <div className={styles.dialogBody}>
        <p>
          {missing.length === 1 ? 'This choice isn’t' : 'These choices aren’t'} in version {to}:
        </p>
        <ul className={styles.missingList}>
          {missing.map((row) => (
            <li key={row.field}>
              {row.fieldLabel}: {row.rowLabel}
            </li>
          ))}
        </ul>
        <p className={styles.muted}>
          Moving clears {missing.length === 1 ? 'it' : 'them'}. Nothing is saved until you save the
          brief.
        </p>
      </div>
      <div className={styles.dialogActions}>
        <Button onClick={onStay}>Stay on version {from}</Button>
        <Button variant="primary" onClick={onMove}>
          Move and clear
        </Button>
      </div>
    </Dialog>
  );
}
