const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/**
 * Short comment age. 1–4 weeks stay relative; anything older is a calendar date.
 * `nowMs` is injectable so callers and tests do not depend on the clock.
 */
export function shortRelativeTime(thenMs: number, nowMs: number): string {
  const delta = Math.max(0, nowMs - thenMs);
  if (delta < MINUTE_MS) return 'now';

  const minutes = Math.floor(delta / MINUTE_MS);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(delta / HOUR_MS);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(delta / DAY_MS);
  if (days < 7) return `${days}d ago`;

  const weeks = Math.floor(delta / WEEK_MS);
  if (weeks <= 4) return `${weeks}w ago`;

  return shortCalendarDate(thenMs, nowMs);
}

/** Hover/title text: a full local date and time, e.g. "March 4, 2025, 3:05 PM". */
export function commentDateTimeTitle(thenMs: number): string {
  const then = new Date(thenMs);
  const month = MONTHS_LONG[then.getMonth()];
  const day = then.getDate();
  const year = then.getFullYear();
  let hours = then.getHours();
  const minutes = then.getMinutes().toString().padStart(2, '0');
  const period = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${month} ${day}, ${year}, ${hours}:${minutes} ${period}`;
}

function shortCalendarDate(thenMs: number, nowMs: number): string {
  const then = new Date(thenMs);
  const now = new Date(nowMs);
  const month = MONTHS_SHORT[then.getMonth()];
  const day = then.getDate();
  if (then.getFullYear() === now.getFullYear()) return `${month} ${day}`;
  return `${month} ${day}, ${then.getFullYear()}`;
}
