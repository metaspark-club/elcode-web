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
} from './routes';
import { NotFound, ScreenPlaceholder, StandaloneNotFound } from './ScreenPlaceholder';
import { StrategyHome } from '../features/strategy/StrategyHome';
import { SectionEditor } from '../features/strategy/SectionEditor';
import { VersionView } from '../features/strategy/VersionView';
import { SettingsScreen } from './SettingsScreen';
import { IntelligenceScreen } from './IntelligenceScreen';
import { AssetLibrary } from '../features/assets/AssetLibrary';
import { Dashboard } from '../features/knowledge/Dashboard';
import { PostList } from '../features/content/PostList';
import { PostPage } from '../features/content/PostPage';
import { ApprovedLibrary } from '../features/approved-library/ApprovedLibrary';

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
          ...screens.map(({ path, title, emptyTitle, description }): RouteObject => {
            const route = {
              id: path,
              element:
                path === dashboardPath ? (
                  <Dashboard />
                ) : path === strategyPath ? (
                  <StrategyHome />
                ) : path === assetLibraryPath ? (
                  <AssetLibrary />
                ) : path === intelligencePath ? (
                  <IntelligenceScreen />
                ) : path === contentStudioPath ? (
                  <PostList />
                ) : path === approvedLibraryPath ? (
                  <ApprovedLibrary />
                ) : path === settingsPath ? (
                  <SettingsScreen title={title} />
                ) : (
                  <ScreenPlaceholder {...{ title, emptyTitle, description }} />
                ),
            };
            return path === dashboardPath
              ? { ...route, index: true }
              : { ...route, path: path.slice(1) };
          }),
          {
            id: '/brand-strategy/:sectionId',
            path: 'brand-strategy/:sectionId',
            element: <SectionEditor />,
            handle: { screen: strategyPath },
          },
          {
            id: '/brand-strategy/versions/:versionNumber',
            path: 'brand-strategy/versions/:versionNumber',
            element: <VersionView />,
            handle: { screen: strategyPath },
          },
          {
            id: '/content-studio/posts/:postId',
            path: 'content-studio/posts/:postId',
            element: <PostPage />,
            handle: { screen: contentStudioPath },
          },
          {
            id: '/content-studio/posts/:postId/design',
            path: 'content-studio/posts/:postId/design',
            lazy: async () => ({
              Component: (await import('../features/canvas/DesignEditor')).DesignEditor,
            }),
            handle: { screen: contentStudioPath },
          },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
  { path: '*', element: <StandaloneNotFound /> },
];
