import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useLibrary, type LibraryItem } from '../../api/library';
import { ButtonLink } from '../../app/ButtonLink';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { brandPath, contentStudioPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { RefreshNotice } from '../../components/RefreshNotice/RefreshNotice';
import { LibraryCard } from './LibraryCard';
import { LibraryDetailsDialog } from './LibraryDetailsDialog';
import { NewDraftDialog } from './NewDraftDialog';
import styles from './ApprovedLibrary.module.css';

const title = 'Approved library';
const description =
  'Finished posts, kept apart from source files. Search, preview, download the PNG or start a new draft.';
/** How long typing pauses before the search is sent. */
export const searchDelay = 300;

type Open = { kind: 'details' | 'draft'; item: LibraryItem } | null;

export function ApprovedLibrary() {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const tag = params.get('tag') ?? '';
  const [text, setText] = useState(q);
  // When the URL's search changes from outside (a link, Back), the box follows it.
  const [syncedQ, setSyncedQ] = useState(q);
  if (syncedQ !== q) {
    setSyncedQ(q);
    if (text.trim() !== q) setText(q);
  }
  const [open, setOpen] = useState<Open>(null);
  const library = useLibrary(client, brand.id, { q, tag });
  const searchId = useId();

  function setFilter(next: { q?: string; tag?: string }) {
    setParams(
      (current) => {
        const result = new URLSearchParams(current);
        for (const [key, value] of Object.entries(next)) {
          if (value) result.set(key, value);
          else result.delete(key);
        }
        return result;
      },
      { replace: true },
    );
  }

  useEffect(() => {
    const trimmed = text.trim();
    if (trimmed === q) return;
    const timer = setTimeout(() => {
      setFilter({ q: trimmed });
    }, searchDelay);
    return () => {
      clearTimeout(timer);
    };
    // setFilter only wraps the stable setParams.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, q]);

  function clearSearch() {
    setText('');
    setFilter({ q: '', tag: '' });
  }

  const pages = library.data?.pages;
  const first = pages?.[0];
  const items = pages?.flatMap((page) => page.items) ?? [];
  const refetch = () => void library.refetch();
  const filtered = Boolean(q || tag);
  // The brand's tags from the last page loaded; a tag from the URL stays selectable even if no
  // post carries it any more.
  const loadedTags = first?.tags ?? [];
  const tags = tag && !loadedTags.includes(tag) ? [tag, ...loadedTags] : loadedTags;
  const tryAgain = (
    <Button variant="primary" disabled={library.isFetching} onClick={refetch}>
      Try again
    </Button>
  );

  return (
    <>
      <PageHeader title={title} description={description} />
      {library.error && !first && !filtered ? (
        <EmptyState title="Couldn’t load the approved library" action={tryAgain}>
          <p role="alert">{library.error.message}</p>
        </EmptyState>
      ) : !first && !filtered ? (
        <p role="status">Loading approved posts…</p>
      ) : first?.total === 0 && !filtered ? (
        <EmptyState
          title="No approved posts yet"
          action={
            <ButtonLink variant="primary" to={brandPath(brand.slug, contentStudioPath)}>
              Open Content studio
            </ButtonLink>
          }
        >
          <p>A post appears here once it passes final approval in the content studio.</p>
        </EmptyState>
      ) : (
        <>
          <search className={styles.filters}>
            <div className={styles.field}>
              <label htmlFor={searchId + '-q'}>Search approved posts</label>
              <input
                id={searchId + '-q'}
                type="search"
                value={text}
                autoComplete="off"
                placeholder="Name or tag"
                onChange={(event) => {
                  setText(event.currentTarget.value);
                }}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor={searchId + '-tag'}>Tag</label>
              <select
                id={searchId + '-tag'}
                value={tag}
                onChange={(event) => {
                  setFilter({ tag: event.currentTarget.value });
                }}
              >
                <option value="">All tags</option>
                {tags.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
            {first ? (
              <p className={styles.count}>
                {first.total === 1 ? '1 approved post' : `${String(first.total)} approved posts`}
              </p>
            ) : null}
          </search>
          {library.error && !first ? (
            <EmptyState title="Couldn’t search the approved library" action={tryAgain}>
              <p role="alert">{library.error.message}</p>
            </EmptyState>
          ) : !first ? (
            <p role="status">Loading approved posts…</p>
          ) : (
            <>
              {library.error ? (
                <RefreshNotice
                  subject="the approved library"
                  error={library.error}
                  checking={library.isFetching}
                  polling={false}
                  onRetry={refetch}
                />
              ) : null}
              {items.length === 0 ? (
                <EmptyState
                  title="No posts match"
                  action={<Button onClick={clearSearch}>Clear search</Button>}
                >
                  <p>Search looks at post names and tags. Try a shorter word or another tag.</p>
                </EmptyState>
              ) : (
                <ul
                  className={styles.grid}
                  aria-label="Approved posts"
                  aria-busy={library.isPlaceholderData ? true : undefined}
                >
                  {items.map((item) => (
                    <LibraryCard
                      key={item.post_id}
                      item={item}
                      onReloadPreviews={refetch}
                      onDetails={() => {
                        setOpen({ kind: 'details', item });
                      }}
                      onNewDraft={() => {
                        setOpen({ kind: 'draft', item });
                      }}
                    />
                  ))}
                </ul>
              )}
              {library.hasNextPage && !library.isPlaceholderData ? (
                <div className={styles.more}>
                  <Button
                    disabled={library.isFetchingNextPage}
                    onClick={() => void library.fetchNextPage()}
                  >
                    {library.isFetchingNextPage ? 'Loading more…' : 'Show more'}
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </>
      )}
      {open?.kind === 'details' ? (
        <LibraryDetailsDialog
          item={open.item}
          onClose={() => {
            setOpen(null);
          }}
          onNewDraft={() => {
            setOpen({ kind: 'draft', item: open.item });
          }}
        />
      ) : open?.kind === 'draft' ? (
        <NewDraftDialog
          item={open.item}
          onClose={() => {
            setOpen(null);
          }}
        />
      ) : null}
    </>
  );
}
