import type { RouteObject } from 'react-router';
import { AppShell } from './AppShell';
import { BrandsHome } from './BrandsHome';
import { BrandScope } from './BrandScope';
import {
  assetLibraryPath,
  brandRoutePath,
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

export const appRoutes: RouteObject[] = [
  { path: '/', element: <BrandsHome /> },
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
                ) : path === settingsPath ? (
                  <SettingsScreen {...{ title, emptyTitle, description }} />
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
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
  { path: '*', element: <StandaloneNotFound /> },
];
