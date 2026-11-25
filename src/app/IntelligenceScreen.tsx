import { Link, useSearchParams } from 'react-router';
import { useApiClient } from '../api/ApiProvider';
import { useAssets } from '../api/assets';
import { Button } from '../components/Button/Button';
import buttonStyles from '../components/Button/Button.module.css';
import { PageHeader } from '../components/PageHeader/PageHeader';
import { FactsLedger } from '../features/facts/FactsLedger';
import { EvidenceReview } from '../features/ingestion/EvidenceReview';
import { ConflictsPanel } from '../features/knowledge/ConflictsPanel';
import { ProcessingScreen } from '../features/ingestion/ProcessingScreen';
import { PendingReviewQueue } from '../features/review-queue/ReviewQueue';
import { SelectedSource } from '../features/review-queue/SelectedSource';
import { useCurrentBrand } from './CurrentBrand';
import { assetLibraryPath, brandPath } from './routes';
import styles from './IntelligenceScreen.module.css';

const views = [
  ['reviews', 'Review queue'],
  ['evidence', 'Evidence & facts'],
  ['conflicts', 'Conflicts'],
  ['processing', 'Processing'],
] as const;

export function IntelligenceScreen() {
  const brand = useCurrentBrand();
  return <BrandIntelligence key={brand.id} brandId={brand.id} brandSlug={brand.slug} />;
}

function BrandIntelligence({ brandId, brandSlug }: { brandId: string; brandSlug: string }) {
  const [params, setParams] = useSearchParams();
  const client = useApiClient();
  const requestedTab = params.get('tab');
  const tab = views.find(([view]) => view === requestedTab)?.[0] ?? 'reviews';
  const scoped = tab !== 'conflicts';
  const files = useAssets(client, brandId, false, scoped);
  const archived = useAssets(client, brandId, true, tab === 'evidence');
  const sources = [...(files.data ?? []), ...(tab === 'evidence' ? (archived.data ?? []) : [])];
  const asset = params.get('asset') || '';
  const version = params.get('version');
  const review = tab === 'reviews';
  const library = brandPath(brandSlug, assetLibraryPath);
  const hasSelectedOption = sources.some((file) => file.id === asset);

  function changeView(nextTab: typeof tab) {
    if (nextTab === tab) return;
    const next = new URLSearchParams(params);
    next.set('tab', nextTab);
    setParams(next, { preventScrollReset: true });
  }

  function changeSource(fileId: string) {
    const next = new URLSearchParams(params);
    if (fileId) next.set('asset', fileId);
    else next.delete('asset');
    next.delete('version');
    setParams(next, { preventScrollReset: true });
  }

  return (
    <>
      <PageHeader
        title="Intelligence"
        description="Track file processing, review findings and manage public-use permissions."
        actions={
          <Link className={[buttonStyles.button, buttonStyles.outline].join(' ')} to={library}>
            Open Asset library
          </Link>
        }
      />
      <div className={styles.views} role="group" aria-label="Intelligence views">
        {views.map(([view, label]) => (
          <Button
            key={view}
            variant={tab === view ? 'primary' : 'outline'}
            aria-pressed={tab === view}
            onClick={() => {
              changeView(view);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {scoped ? (
        <div className={styles.context}>
          <label className={styles.field}>
            Source context
            <select
              value={asset}
              onChange={(event) => {
                changeSource(event.currentTarget.value);
              }}
            >
              <option value="">All sources</option>
              {asset && !hasSelectedOption ? <option value={asset}>Linked source</option> : null}
              {sources.map((file) => (
                <option key={file.id} value={file.id}>
                  {file.name}
                  {file.archived ? ' (archived)' : ''}
                </option>
              ))}
            </select>
          </label>
          {files.isPending ? <p role="status">Loading sources…</p> : null}
          {files.isError ? (
            <div className={styles.sourceError}>
              <p role="alert">Couldn’t load the source selector. {files.error.message}</p>
              <Button disabled={files.isFetching} onClick={() => void files.refetch()}>
                Retry sources
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {scoped && asset ? (
        <SelectedSource
          key={asset}
          brandId={brandId}
          fileId={asset}
          version={version}
          library={library}
          review={review}
          openCurrent={() => {
            changeSource(asset);
          }}
        />
      ) : review ? (
        <PendingReviewQueue brandId={brandId} />
      ) : null}
      {tab === 'conflicts' ? <ConflictsPanel brandId={brandId} /> : null}
      {tab === 'processing' ? (
        <ProcessingScreen
          brandId={brandId}
          brandSlug={brandSlug}
          fileId={asset}
          library={library}
        />
      ) : null}
      {tab === 'evidence' ? (
        <>
          <EvidenceReview
            key={`${asset}:${version ?? ''}`}
            brandId={brandId}
            fileId={asset}
            version={version}
            files={sources}
            library={library}
          />
          {asset ? <p className={styles.factsNote}>Facts cover the whole brand.</p> : null}
          <FactsLedger brandId={brandId} />
        </>
      ) : null}
    </>
  );
}
