import type { TimeZone, CustomerAction } from '../../api/settings';
export const defaultTimeZone: TimeZone = 'Europe/London';
export const timeZoneLabels: Record<TimeZone, string> = {
  'Europe/London': 'London (Europe/London)',
  'Europe/Dublin': 'Dublin (Europe/Dublin)',
  'Europe/Lisbon': 'Lisbon (Europe/Lisbon)',
  'Europe/Paris': 'Paris (Europe/Paris)',
  'Europe/Berlin': 'Berlin (Europe/Berlin)',
  'Europe/Amsterdam': 'Amsterdam (Europe/Amsterdam)',
  'Europe/Madrid': 'Madrid (Europe/Madrid)',
  'Europe/Rome': 'Rome (Europe/Rome)',
  'Europe/Athens': 'Athens (Europe/Athens)',
  'Africa/Cairo': 'Cairo (Africa/Cairo)',
  'Asia/Riyadh': 'Riyadh (Asia/Riyadh)',
};
export const customerActionLabels: Record<CustomerAction, string> = {
  book: 'Book',
  call: 'Call',
  message: 'Message',
  visit: 'Visit',
  none: 'No call to action',
};
export function todayIn(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  return ['year', 'month', 'day']
    .map((type) => parts.find((part) => part.type === type)?.value)
    .join('-');
}
