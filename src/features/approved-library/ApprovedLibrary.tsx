import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { downloadFinalPost } from '../../api/finalApproval';
import { useApprovedLibrary, useNewLibraryDraft, type LibraryItem } from '../../api/library';
import { ButtonLink } from '../../components/Button/ButtonLink';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { brandPath, contentStudioPath, postPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { downloadStorageFile } from '../assets/assetFiles';
import { formatAddedDate } from '../../lib/dates';
import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import styles from './ApprovedLibrary.module.css';
import { LibraryPostDialog } from './LibraryPostDialog';
import { LibraryPreview } from './LibraryPreview';

export function ApprovedLibrary() {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const navigate = useNavigate();
  const searchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [q, setQuery] = useState('');
  const [tag, setTag] = useState<string>();
  const [dialog, setDialog] = useState<{ post: LibraryItem; showHistory: boolean }>();
  const query = useApprovedLibrary(client, brand.id, { q: q || undefined, tag });
  const draft = useNewLibraryDraft(client, brand.id);
  const summary = query.data?.pages.at(-1);
  const posts = query.data?.pages.flatMap((page) => page.items) ?? [];
  const trimmedSearch = search.trim();
  const loading = trimmedSearch !== q || query.isPending || query.isPlaceholderData;

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setQuery(trimmedSearch);
    }, 300);
    return () => {
      window.clearTimeout(timeout);
    };
  }, [trimmedSearch]);

  function clearFilters() {
    setSearch('');
    setQuery('');
    setTag(undefined);
    searchInput.current?.focus();
  }

  return (
    <>
      <PageHeader title="Approved. Ready to go." />
      <div className={styles.toolbar}>
        <input
          ref={searchInput}
          type="search"
          aria-label="Search approved posts"
          placeholder="Search by name or tag"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
        />
        {summary ? (
          <span className={styles.count} role="status">
            {summary.total} {summary.total === 1 ? 'approved post' : 'approved posts'}
          </span>
        ) : null}
      </div>
      {summary?.tags.length ? (
        <div className={styles.filters} role="group" aria-label="Filter by tag">
          <Button
            className={styles.chip}
            aria-pressed={tag === undefined}
            onClick={() => {
              setTag(undefined);
            }}
          >
            All tags
          </Button>
          {summary.tags.map((name) => (
            <Button
              className={styles.chip}
              key={name}
              aria-pressed={tag === name}
              onClick={() => {
                setTag(tag === name ? undefined : name);
              }}
            >
              {name}
            </Button>
          ))}
        </div>
      ) : null}
      {draft.isError ? (
        <p className={styles.notice} role="alert">
          Couldn’t create a new draft. {draft.error.message}
        </p>
      ) : null}
      {loading ? (
        <p role="status">Loading approved posts…</p>
      ) : query.isLoadingError ? (
        <EmptyState
          title="Couldn’t load approved posts"
          action={
            <div className={styles.notice}>
              <Button onClick={() => void query.refetch()}>Try again</Button>
              {q || tag ? <Button onClick={clearFilters}>Clear filters</Button> : null}
            </div>
          }
        >
          <p role="alert">{query.error.message}</p>
        </EmptyState>
      ) : summary?.total === 0 ? (
        <EmptyState
          title="No approved posts yet"
          action={
            <ButtonLink variant="primary" to={brandPath(brand.slug, contentStudioPath)}>
              Open Content studio
            </ButtonLink>
          }
        >
          <p>Posts appear here after final approval in Content studio.</p>
        </EmptyState>
      ) : posts.length === 0 ? (
        <EmptyState
          title="No posts match your filters"
          action={<Button onClick={clearFilters}>Clear filters</Button>}
        >
          <p>Try a different name or tag, or clear your filters to see all approved posts.</p>
        </EmptyState>
      ) : (
        <>
          {query.isRefetchError ? (
            <div className={styles.notice}>
              <p role="alert">Couldn’t refresh approved posts. {query.error.message}</p>
              <Button onClick={() => void query.refetch()} disabled={query.isFetching}>
                Try again
              </Button>
            </div>
          ) : null}
          <ul role="list" className={styles.grid} aria-label="Approved posts">
            {posts.map((post) => (
              <LibraryCard
                key={post.post_id}
                post={post}
                brandId={brand.id}
                onOpen={(showHistory) => {
                  setDialog({ post, showHistory });
                }}
                onDraft={() => {
                  draft.mutate(post.post_id, {
                    onSuccess: (copy) => void navigate(postPath(brand.slug, copy.id)),
                  });
                }}
                draftPending={draft.isPending}
                creatingDraft={draft.isPending && draft.variables === post.post_id}
              />
            ))}
          </ul>
          {query.hasNextPage ? (
            <div className={styles.pagination}>
              {query.isFetchNextPageError ? (
                <p role="alert">Couldn’t load more posts. {query.error.message}</p>
              ) : null}
              <Button disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>
                {query.isFetchingNextPage ? 'Loading more…' : 'Load more'}
              </Button>
            </div>
          ) : null}
        </>
      )}
      {dialog ? (
        <LibraryPostDialog
          {...dialog}
          brandId={brand.id}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      ) : null}
    </>
  );
}

function LibraryCard({
  post,
  brandId,
  draftPending,
  creatingDraft,
  onDraft,
  onOpen,
}: {
  post: LibraryItem;
  brandId: string;
  draftPending: boolean;
  creatingDraft: boolean;
  onDraft: () => void;
  onOpen: (showHistory: boolean) => void;
}) {
  const client = useApiClient();
  const timeZone = useDisplayTimeZone();
  const download = useMutation({
    mutationFn: async () => {
      const file = await downloadFinalPost(client, { brandId, postId: post.post_id });
      downloadStorageFile(file.download_url, file.file_name);
    },
  });

  return (
    <li className={styles.card}>
      <LibraryPreview
        post={post}
        brandId={brandId}
        onOpen={() => {
          onOpen(false);
        }}
      />
      <div className={styles.cardBody}>
        <h2>{post.name}</h2>
        <div className={styles.meta}>
          <p>
            Approved{' '}
            <time dateTime={post.approved_at}>{formatAddedDate(post.approved_at, timeZone)}</time>
            {' · '}Strategy version {post.package_version.number}
          </p>
          {post.tags.length ? <p>Tags · {post.tags.join(', ')}</p> : null}
        </div>
        <div className={styles.actions}>
          <Button
            variant="primary"
            disabled={download.isPending}
            onClick={() => {
              download.mutate();
            }}
          >
            {download.isPending ? 'Getting PNG…' : 'Download PNG'}
          </Button>
          <Button disabled={draftPending} onClick={onDraft}>
            {creatingDraft ? 'Creating draft…' : 'New draft'}
          </Button>
        </div>
        <Button
          variant="quiet"
          className={styles.historyAction}
          onClick={() => {
            onOpen(true);
          }}
        >
          View approval history
        </Button>
        {download.isError ? (
          <p role="alert">Couldn’t download the PNG. {download.error.message}</p>
        ) : null}
      </div>
    </li>
  );
}
