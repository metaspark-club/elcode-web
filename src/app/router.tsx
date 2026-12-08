import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { AppShell } from './AppShell';
import { BrandsHome } from './BrandsHome';
import { BrandScope } from './BrandScope';
import {
  approvedLibraryPath,
  assetLibraryPath,
  brandRoutePath,
  contentStudioPath,
  dashboardPath,
  intelligencePath,
  screens,
  settingsPath,
  strategyPath,
  type ScreenPath,
} from './routes';
import { NotFound, StandaloneNotFound } from './NotFound';
import { ScreenError, ScreenLoading } from './ScreenStates';
import { SettingsScreen } from './SettingsScreen';
import { Dashboard } from '../features/knowledge/Dashboard';

type ScreenRoute = Pick<RouteObject, 'element' | 'lazy'>;

/**
 * Loads a screen's code on first visit. The router waits for it before it commits the
 * navigation, so the page heading exists when the shell moves focus to it. On the first
 * page load the shell shows `ScreenLoading` meanwhile.
 */
function lazyScreen(load: () => Promise<ComponentType>): ScreenRoute {
  return { lazy: async () => ({ Component: await load() }) };
}

/**
 * Each sidebar screen's route. Keyed by path, so a screen without a route (or a route
 * without a screen) fails the typecheck. The dashboard (the landing page) and settings
 * (small) stay in the main bundle; every other screen is its own chunk.
 */
const screenRoutes = {
  [dashboardPath]: { element: <Dashboard /> },
  [strategyPath]: lazyScreen(
    async () => (await import('../features/strategy/StrategyHome')).StrategyHome,
  ),
  [assetLibraryPath]: lazyScreen(
    async () => (await import('../features/assets/AssetLibrary')).AssetLibrary,
  ),
  [intelligencePath]: lazyScreen(
    async () => (await import('./IntelligenceScreen')).IntelligenceScreen,
  ),
  [contentStudioPath]: lazyScreen(
    async () => (await import('../features/content/PostList')).PostList,
  ),
  [approvedLibraryPath]: lazyScreen(
    async () => (await import('../features/approved-library/ApprovedLibrary')).ApprovedLibrary,
  ),
  [settingsPath]: {
    element: (
      <SettingsScreen title={screens.find(({ path }) => path === settingsPath)?.title ?? ''} />
    ),
  },
} satisfies Record<ScreenPath, ScreenRoute>;

export const appRoutes: RouteObject[] = [
  { path: '/', element: <BrandsHome /> },
  {
    path: '/render/design',
    lazy: async () => {
      const { DesignRenderPage, loadDesignRender } =
        await import('../features/canvas/render/DesignRenderPage');
      return { Component: DesignRenderPage, loader: loadDesignRender, HydrateFallback: () => null };
    },
  },
  {
    path: brandRoutePath,
    element: <BrandScope />,
    children: [
      {
        element: <AppShell />,
        children: [
          {
            // Keeps the shell around a screen that fails to load, and around the
            // first screen while its code loads.
            id: 'screen',
            errorElement: <ScreenError />,
            hydrateFallbackElement: <ScreenLoading />,
            children: [
              ...screens.map(({ path }): RouteObject => {
                const route = { id: path, ...screenRoutes[path] };
                return path === dashboardPath
                  ? { ...route, index: true }
                  : { ...route, path: path.slice(1) };
              }),
              {
                id: '/brand-strategy/:sectionId',
                path: 'brand-strategy/:sectionId',
                ...lazyScreen(
                  async () => (await import('../features/strategy/SectionEditor')).SectionEditor,
                ),
                handle: { screen: strategyPath },
              },
              {
                id: '/brand-strategy/versions/:versionNumber',
                path: 'brand-strategy/versions/:versionNumber',
                ...lazyScreen(
                  async () => (await import('../features/strategy/VersionView')).VersionView,
                ),
                handle: { screen: strategyPath },
              },
              {
                id: '/content-studio/posts/:postId',
                path: 'content-studio/posts/:postId',
                ...lazyScreen(async () => (await import('../features/content/PostPage')).PostPage),
                handle: { screen: contentStudioPath },
              },
              {
                id: '/content-studio/posts/:postId/design',
                path: 'content-studio/posts/:postId/design',
                ...lazyScreen(
                  async () => (await import('../features/canvas/DesignEditor')).DesignEditor,
                ),
                handle: { screen: contentStudioPath },
              },
              { path: '*', element: <NotFound /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <StandaloneNotFound /> },
];
