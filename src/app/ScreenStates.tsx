import { Button } from '../components/Button/Button';
import { PageHeader } from '../components/PageHeader/PageHeader';

/** Shown in the shell while the first screen's code loads (lazy routes). */
export function ScreenLoading() {
  return <p role="status">Loading…</p>;
}

/**
 * Shown in the shell when a screen fails to load or render. The usual cause is a screen's
 * code that can't be fetched: the network dropped, or a new release replaced it while this
 * tab was open. Reloading fetches the current release.
 */
export function ScreenError() {
  return (
    <PageHeader
      title="Couldn’t open this page"
      description="Check your connection, then reload the page. Unsaved changes on this page are lost."
      actions={
        <Button
          variant="primary"
          onClick={() => {
            window.location.reload();
          }}
        >
          Reload
        </Button>
      }
    />
  );
}
