import type { ReactNode } from 'react';
import { DisplayTimeZoneProvider } from '../features/settings/DisplayTimeZone';

/** The loaded workspace timezone that `BrandScope` provides, for screens rendered on their own. */
export function WorkspaceTimeZone({ children }: { children: ReactNode }) {
  return <DisplayTimeZoneProvider timeZone="Europe/London">{children}</DisplayTimeZoneProvider>;
}
