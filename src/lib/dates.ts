/** A timestamp as the day it falls on in the workspace time zone, such as “Dec 9, 2026”. */
export function formatAddedDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('en', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(new Date(value));
}
