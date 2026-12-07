import { createContext, useContext, type ReactNode } from 'react';
import type { TimeZone } from '../../api/settings';

// No default: dates are shown only in the workspace timezone, never a guessed one (D-40).
const DisplayTimeZone = createContext<TimeZone | null>(null);

/** Provides the loaded workspace timezone. `BrandScope` renders it once settings have loaded. */
export function DisplayTimeZoneProvider({
  timeZone,
  children,
}: {
  timeZone: TimeZone;
  children: ReactNode;
}) {
  return <DisplayTimeZone.Provider value={timeZone}>{children}</DisplayTimeZone.Provider>;
}

export function useDisplayTimeZone(): TimeZone {
  const timeZone = useContext(DisplayTimeZone);
  if (!timeZone) throw new Error('useDisplayTimeZone needs the loaded workspace timezone');
  return timeZone;
}
