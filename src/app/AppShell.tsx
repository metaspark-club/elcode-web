import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Outlet, ScrollRestoration, useLocation, useMatches, useParams } from 'react-router';
import { useApiClient } from '../api/ApiProvider';
import { useStrategyQuestions } from '../api/strategy';
import { versionNumberPattern } from '../features/strategy/review';
import { IconButton } from '../components/Button/Button';
import { Icon } from '../components/Icon/Icon';
import { AppHeader } from './AppHeader';
import { MobileDrawer, mobileDrawerId } from './MobileDrawer';
import { notFoundTitle, screens } from './routes';
import { Sidebar } from './Sidebar';
import styles from './AppShell.module.css';

const mobileQuery = '(max-width: 999px)';

function subscribeToViewport(onChange: () => void) {
  const media = window.matchMedia(mobileQuery);
  media.addEventListener('change', onChange);
  return () => {
    media.removeEventListener('change', onChange);
  };
}

function isMobileViewport() {
  return window.matchMedia(mobileQuery).matches;
}

function hasScreen(handle: unknown): handle is { screen: string } {
  return (
    typeof handle === 'object' &&
    handle !== null &&
    'screen' in handle &&
    typeof handle.screen === 'string'
  );
}

export function AppShell() {
  const { key: locationKey, pathname } = useLocation();
  const match = useMatches().at(-1);
  const routeId = hasScreen(match?.handle) ? match.handle.screen : match?.id;
  const { sectionId, versionNumber } = useParams();
  const catalog = useStrategyQuestions(useApiClient(), sectionId !== undefined);
  const sectionTitle = catalog.data?.sections.find((section) => section.id === sectionId)?.title;
  const activeScreen = screens.find(({ path }) => path === routeId);
  const title = activeScreen?.title ?? notFoundTitle;
  const mobile = useSyncExternalStore(subscribeToViewport, isMobileViewport);
  const [drawerLocation, setDrawerLocation] = useState<string | null>(null);
  const drawerOpen = mobile && drawerLocation === locationKey;
  // Discard an open drawer when the viewport or route changes, including browser Back.
  if (drawerLocation !== null && !drawerOpen) setDrawerLocation(null);

  const previousLocation = useRef(locationKey);
  const previousPathname = useRef(pathname);
  const wasDrawerOpen = useRef(false);
  const app = useRef<HTMLDivElement>(null);
  const workspace = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const versionTitle =
      versionNumber === undefined
        ? null
        : versionNumberPattern.test(versionNumber)
          ? `Strategy v${versionNumber} · Brand strategy`
          : notFoundTitle;
    document.title = `${versionTitle ?? (sectionTitle ? `${sectionTitle} · Brand strategy` : title)} · Brandloom`;
    const heading = workspace.current?.querySelector('h1');
    const navigated = previousLocation.current !== locationKey;
    // A new page, or a choice made in the drawer, moves focus to the page heading.
    // Query-only changes (tabs, filters) keep focus where the user is.
    if (navigated && (previousPathname.current !== pathname || wasDrawerOpen.current)) {
      heading?.focus({ preventScroll: true });
    } else if (wasDrawerOpen.current && !drawerOpen) {
      const desktopLink = app.current?.querySelector<HTMLAnchorElement>(
        'nav [aria-current="page"]',
      );
      (mobile ? menuButton.current : (desktopLink ?? heading))?.focus();
    }
    previousLocation.current = locationKey;
    previousPathname.current = pathname;
    wasDrawerOpen.current = drawerOpen;
  }, [drawerOpen, locationKey, mobile, pathname, title, sectionTitle, versionNumber]);

  return (
    <>
      <div className={styles.shell} ref={app} inert={drawerOpen}>
        <a
          className={styles.skipLink}
          href="#workspace"
          onClick={(event) => {
            event.preventDefault();
            workspace.current?.focus();
          }}
        >
          Skip to content
        </a>
        {mobile ? null : <Sidebar activePath={activeScreen?.path} />}
        <div className={styles.body}>
          <AppHeader
            title={title}
            menu={
              mobile ? (
                <IconButton
                  ref={menuButton}
                  label="Open navigation"
                  icon={<Icon name="menu" />}
                  aria-controls={mobileDrawerId}
                  aria-expanded={drawerOpen}
                  onClick={() => {
                    setDrawerLocation(locationKey);
                  }}
                />
              ) : null
            }
          />
          <main id="workspace" className={styles.workspace} ref={workspace} tabIndex={-1}>
            <div className={styles.route} key={pathname}>
              <Outlet />
            </div>
          </main>
        </div>
      </div>
      {/* Scrolls to the top on new pages and restores the position on Back and Forward. */}
      <ScrollRestoration />
      {mobile ? (
        <MobileDrawer
          open={drawerOpen}
          activePath={activeScreen?.path}
          onClose={() => {
            setDrawerLocation(null);
          }}
        />
      ) : null}
    </>
  );
}
