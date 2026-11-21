import type { RouteObject } from 'react-router';
import { AppShell } from './AppShell';
import { dashboardPath, screens, settingsPath } from './routes';
import { NotFound, ScreenPlaceholder } from './ScreenPlaceholder';
import { SettingsScreen } from './SettingsScreen';

export const appRoutes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      ...screens.map(({ path, title, emptyTitle, description }): RouteObject => {
        const route = {
          id: path,
          element:
            path === settingsPath ? (
              <SettingsScreen {...{ title, emptyTitle, description }} />
            ) : (
              <ScreenPlaceholder {...{ title, emptyTitle, description }} />
            ),
        };
        return path === dashboardPath ? { ...route, index: true } : { ...route, path };
      }),
      { path: '*', element: <NotFound /> },
    ],
  },
];
