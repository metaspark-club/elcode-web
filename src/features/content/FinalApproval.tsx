import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { ApiRequestError } from '../../api/client';
import { designKey, isExportPending, retryDesignRender, useDesignVersion } from '../../api/designs';
import {
  approveFinalPost,
  downloadFinalPost,
  finalApprovalKey,
  useFinalApproval,
  type ApproveFinalPost,
  type FinalApprovalReview,
} from '../../api/finalApproval';
import { postQueryKey, postsQueryKey, type Post } from '../../api/posts';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { assetLibraryPath, brandPath, factsLedgerPath, postDesignPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { RefreshNotice } from '../../components/RefreshNotice/RefreshNotice';
import { storageUrl } from '../assets/assetFiles';
import type { DesignWarning } from '../canvas/checks/designChecks';
import { checksUnavailable, useDesignChecks } from '../canvas/checks/useDesignChecks';
import { createBrowserMeasurer, type MeasureText } from '../canvas/layout';
import { DesignScene } from '../canvas/render/DesignScene';
import { useDesignResources } from '../canvas/render/useDesignResources';
import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import contentStyles from './Content.module.css';
import styles from './FinalApproval.module.css';

type Candidate = NonNullable<FinalApprovalReview['candidate']>;
type Action =
  | { kind: 'approve'; body: ApproveFinalPost }
  | { kind: 'retry'; version: number }
  | { kind: 'download' };

export function FinalApproval({
  post,
  hasDesign,
  openCaptions,
  openCanvas,
}: {
  post: Post;
  hasDesign: boolean;
  openCaptions: () => void;
  openCanvas?: () => void;
}) {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const cache = useQueryClient();
  const timeZone = useDisplayTimeZone();
  const heading = useId();
  const target = { brandId: brand.id, postId: post.id };
  const query = useFinalApproval(client, target);
  const { data } = query;
  const candidate = data?.candidate;
  const version = useDesignVersion(client, target, candidate?.version_number);
  const resources = useDesignResources(brand.id, version.data);
  const [measure] = useState(() => {
    let browserMeasure: MeasureText | undefined;
    const measure: MeasureText = (text, props) => {
      browserMeasure ??= createBrowserMeasurer();
      return browserMeasure(text, props);
    };
    return measure;
  });
  const scene = version.data
    ? { document: version.data, images: resources.images, fonts: resources.fonts, measure }
    : undefined;
  const { warnings, svgRef } = useDesignChecks(
    scene,
    resources.assets,
    [],
    resources.fontsPending || resources.imagesPending,
  );
  const candidateWarnings = version.isError && !version.data ? [checksUnavailable] : warnings;
  const render = candidate?.render;
  const url = render?.state === 'succeeded' ? render.download_url : undefined;
  const [preview, setPreview] = useState<{ url: string; loaded: boolean }>();
  const [pending, setPending] = useState<Action['kind'] | null>(null);
  const [error, setError] = useState('');
  const [reviewAttempt, setReviewAttempt] = useState(0);
  const previewFailed = preview?.url === url && preview?.loaded === false;
  const previewReady = preview?.url === url && preview?.loaded === true;
  const approved = data?.status === 'approved' ? data.approval : null;
  const canEdit =
    (!('can_edit' in post) || post.can_edit !== false) &&
    (!('can_edit' in brand) || brand.can_edit !== false);
  const captionIsCurrent = !data?.blockers.some(
    ({ code }) => code === 'CAPTION_CHANGED' || code === 'CAPTION_NOT_APPROVED',
  );

  async function run(action: Action) {
    if (pending) return;
    setPending(action.kind);
    setError('');
    const postKey = postQueryKey(brand.id, post.id);
    const approvalKey = finalApprovalKey(target);
    try {
      switch (action.kind) {
        case 'approve': {
          const result = await approveFinalPost(client, target, action.body);
          await cache.cancelQueries({ queryKey: approvalKey, exact: true });
          cache.setQueryData(approvalKey, result);
          await Promise.all([
            cache.invalidateQueries({ queryKey: postKey, exact: true }),
            cache.invalidateQueries({ queryKey: postsQueryKey(brand.id), exact: true }),
          ]);
          break;
        }
        case 'retry':
          await retryDesignRender(client, target, action.version);
          await Promise.all([
            query.refetch(),
            cache.invalidateQueries({ queryKey: designKey(target), exact: true }),
          ]);
          break;
        case 'download': {
          const download = await downloadFinalPost(client, target);
          const link = document.createElement('a');
          link.href = storageUrl(download.download_url);
          link.download = download.file_name;
          link.referrerPolicy = 'no-referrer';
          link.click();
          break;
        }
      }
    } catch (failure) {
      if (failure instanceof ApiRequestError && failure.status === 409) {
        if (action.kind === 'approve') setReviewAttempt((attempt) => attempt + 1);
        const message =
          action.kind === 'download'
            ? 'Final approval changed before the download started.'
            : action.kind === 'retry'
              ? 'The export state changed before it could be retried.'
              : failure.message;
        setError(`${message} Check the latest review below.`);
        await cache.invalidateQueries({ queryKey: postKey });
      } else {
        setError(failure instanceof Error ? failure.message : 'The request failed. Try again.');
      }
    } finally {
      setPending(null);
    }
  }

  const openEditor =
    hasDesign || candidate ? (
      <Link to={postDesignPath(brand.slug, post.id, 'approval')}>Open editor</Link>
    ) : openCanvas ? (
      <Button onClick={openCanvas}>Go to editable canvas</Button>
    ) : null;
  const blockerActions: Record<FinalApprovalReview['blockers'][number]['code'], ReactNode> = {
    NO_VERSION: openEditor ?? <Button onClick={openCaptions}>Go to caption review</Button>,
    UNSAVED_DESIGN_CHANGES: openEditor,
    CAPTION_NOT_APPROVED: <Button onClick={openCaptions}>Go to caption review</Button>,
    CAPTION_CHANGED: openEditor,
    RENDER_NOT_READY: isExportPending(render) ? 'Wait for the export to finish.' : null,
    INELIGIBLE_SOURCE: (
      <>
        <p>Review the permissions, or replace the fact or file in the post.</p>
        <div className={contentStyles.actions}>
          <Link to={factsLedgerPath(brand.slug)}>Review facts</Link>
          <Link to={brandPath(brand.slug, assetLibraryPath)}>Review files</Link>
        </div>
      </>
    ),
  };

  return (
    <section className={[contentStyles.card, styles.review].join(' ')} aria-labelledby={heading}>
      <h2 id={heading}>Final approval</h2>
      {query.isPending ? <p role="status">Loading final approval…</p> : null}
      {query.error ? (
        <RefreshNotice
          subject="final approval"
          error={query.error}
          checking={query.isFetching}
          polling={isExportPending(render)}
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {error ? (
        <p role="alert" className={contentStyles.notice}>
          {error}
        </p>
      ) : null}
      {approved ? (
        <div className={styles.approved}>
          <p role="status">
            Approved on{' '}
            <time dateTime={approved.approved_at}>
              {new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone }).format(
                new Date(approved.approved_at),
              )}
            </time>
          </p>
          {approved.tags.length ? (
            <ul className={styles.tags} aria-label="Tags">
              {approved.tags.map((tag, index) => (
                <li key={`${String(index)}-${tag}`}>{tag}</li>
              ))}
            </ul>
          ) : null}
          <Button
            variant="primary"
            disabled={!!pending}
            onClick={() => void run({ kind: 'download' })}
          >
            {pending === 'download' ? 'Preparing download…' : 'Download PNG'}
          </Button>
        </div>
      ) : data?.status === 'cancelled' ? (
        <p className={styles.status} role="status">
          A later change cancelled the previous final approval.
        </p>
      ) : null}
      {candidate ? (
        <div className={styles.comparison}>
          <div className={styles.detail}>
            <h3>Exported PNG · Version {candidate.version_number}</h3>
            {url && !previewFailed ? (
              <img
                className={styles.poster}
                src={url}
                width={1080}
                height={1350}
                alt={`Exported poster for ${post.name}`}
                referrerPolicy="no-referrer"
                onLoad={() => {
                  setPreview({ url, loaded: true });
                }}
                onError={() => {
                  setPreview({ url, loaded: false });
                }}
              />
            ) : render?.state === 'queued' ? (
              <p role="status">PNG export is queued.</p>
            ) : render?.state === 'running' ? (
              <p role="status">Exporting PNG…</p>
            ) : render?.state === 'failed' ? (
              <p role="status">PNG export failed. {render.failure}</p>
            ) : (
              <>
                <p role="status">Couldn’t load the exported PNG.</p>
                <Button
                  disabled={query.isFetching}
                  onClick={() => {
                    setPreview(undefined);
                    void query.refetch();
                  }}
                >
                  Reload PNG preview
                </Button>
              </>
            )}
          </div>
          <div className={styles.detail}>
            <h3>{captionIsCurrent ? 'Approved caption' : 'Caption saved with this version'}</h3>
            <p className={styles.exactText} dir="auto">
              {candidate.caption.text}
            </p>
          </div>
        </div>
      ) : null}
      {candidate ? (
        <section
          className={styles.detail}
          aria-label="Design checks"
          aria-busy={candidateWarnings === undefined}
        >
          {scene ? (
            <div hidden>
              <DesignScene {...scene} svgRef={svgRef} />
            </div>
          ) : null}
          {candidateWarnings === undefined && <p>Checking the saved design…</p>}
          {!!candidateWarnings?.length && (
            <>
              <h3>Design warnings</h3>
              <ul className={styles.blockers}>
                {candidateWarnings.map(({ code, layerId, message }) => (
                  <li key={code + (layerId ?? '')}>{message}</li>
                ))}
              </ul>
            </>
          )}
          {candidateWarnings?.length === 0 && <p>No design warnings.</p>}
        </section>
      ) : null}
      {!approved && data?.blockers.length ? (
        <div className={styles.detail}>
          <h3>Before you approve</h3>
          <ul className={styles.blockers}>
            {data.blockers.map(({ code, message }) => (
              <li key={code}>
                <p>{message}</p>
                {blockerActions[code]}
                {code === 'RENDER_NOT_READY' &&
                render?.state === 'failed' &&
                candidate &&
                canEdit ? (
                  <Button
                    disabled={!!pending || query.isError}
                    onClick={() => void run({ kind: 'retry', version: candidate.version_number })}
                  >
                    {pending === 'retry' ? 'Retrying export…' : 'Try export again'}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {data && !approved && canEdit ? (
        <ApprovalForm
          key={JSON.stringify([
            candidate?.version_number,
            candidate?.caption.revision_id,
            candidate?.caption.text,
            reviewAttempt,
          ])}
          candidate={candidate}
          warnings={candidateWarnings}
          blocked={
            !!data.blockers.length ||
            !!pending ||
            query.isError ||
            query.isFetching ||
            !previewReady
          }
          pending={pending === 'approve'}
          onApprove={(body) => void run({ kind: 'approve', body })}
        />
      ) : null}
    </section>
  );
}

function ApprovalForm({
  candidate,
  warnings,
  blocked,
  pending,
  onApprove,
}: {
  candidate: Candidate | null | undefined;
  warnings: readonly DesignWarning[] | undefined;
  blocked: boolean;
  pending: boolean;
  onApprove: (body: ApproveFinalPost) => void;
}) {
  const tagId = useId();
  const factCheckNote = useId();
  const [captionChecked, setCaptionChecked] = useState(false);
  const [designChecked, setDesignChecked] = useState(false);
  const [seenWarnings, setSeenWarnings] = useState<string>();
  const warningKey = JSON.stringify(
    warnings?.map(({ code, layerId, message }) => [code, layerId, message]),
  );
  const [layers, setLayers] = useState<string[]>([]);
  const [tagText, setTagText] = useState('');
  const tags = tagText
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
  const tagError =
    tags.length > 10
      ? 'Use up to 10 tags.'
      : tags.some(
            (tag) =>
              Array.from(tag).length > 40 || tag.includes('\0') || /[\uD800-\uDFFF]/u.test(tag),
          )
        ? 'Each tag must be 1–40 characters long and contain valid text.'
        : '';
  const canApprove =
    candidate &&
    !blocked &&
    !pending &&
    captionChecked &&
    designChecked &&
    warnings !== undefined &&
    (!warnings.length || seenWarnings === warningKey) &&
    candidate.changed_text.every(({ layer_id }) => layers.includes(layer_id)) &&
    !tagError;

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!canApprove) return;
        onApprove({
          version_number: candidate.version_number,
          caption_revision_id: candidate.caption.revision_id,
          caption_checked: true,
          design_checked: true,
          acknowledged_layer_ids: layers,
          tags,
        });
      }}
    >
      <fieldset className={styles.checks} disabled={!candidate || pending}>
        <legend>Confirm your review</legend>
        <label>
          <input
            type="checkbox"
            checked={captionChecked}
            onChange={(event) => {
              setCaptionChecked(event.currentTarget.checked);
            }}
          />
          The caption and claims are OK
        </label>
        <label>
          <input
            type="checkbox"
            checked={designChecked}
            onChange={(event) => {
              setDesignChecked(event.currentTarget.checked);
            }}
          />
          The design, text and logo are OK
        </label>
        {!!warnings?.length && (
          <label>
            <input
              type="checkbox"
              checked={seenWarnings === warningKey}
              onChange={(event) => {
                setSeenWarnings(event.currentTarget.checked ? warningKey : undefined);
              }}
            />
            I have seen these warnings
          </label>
        )}
      </fieldset>
      {candidate?.changed_text.length ? (
        <fieldset className={styles.checks} disabled={pending} aria-describedby={factCheckNote}>
          <legend>Hand-typed poster text</legend>
          <p id={factCheckNote}>
            Nobody has fact-checked this text. Check each item before approving.
          </p>
          {candidate.changed_text.map(({ layer_id, text }, index) => (
            <label key={layer_id}>
              <input
                type="checkbox"
                aria-label={`Confirm poster text ${String(index + 1)}: ${text}`}
                checked={layers.includes(layer_id)}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setLayers((previous) =>
                    checked ? [...previous, layer_id] : previous.filter((id) => id !== layer_id),
                  );
                }}
              />
              <mark className={styles.exactText} dir="auto">
                {text}
              </mark>
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className={contentStyles.field}>
        <label htmlFor={tagId}>Tags (optional)</label>
        <input
          id={tagId}
          value={tagText}
          disabled={pending}
          aria-describedby={`${tagId}-hint${tagError ? ` ${tagId}-error` : ''}`}
          aria-invalid={!!tagError}
          onChange={(event) => {
            setTagText(event.currentTarget.value);
          }}
        />
        <p className={contentStyles.hint} id={`${tagId}-hint`}>
          Separate up to 10 tags with commas. Use 1–40 characters per tag.
        </p>
        {tagError ? (
          <p className={contentStyles.fieldError} id={`${tagId}-error`} role="alert">
            {tagError}
          </p>
        ) : null}
      </div>
      <Button type="submit" variant="primary" disabled={!canApprove}>
        {pending ? 'Approving…' : 'Approve post'}
      </Button>
    </form>
  );
}
