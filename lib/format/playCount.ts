/**
 * Compact all-time play counts for listings.
 * Missing, zero, and non-finite values stay hidden.
 * One decimal only under 10 of the unit, and ".0" is dropped.
 */

const UNITS = [
  { value: 1_000_000_000, suffix: 'B' },
  { value: 1_000_000, suffix: 'M' },
  { value: 1_000, suffix: 'K' },
] as const;

function whole(value: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return Math.floor(value);
}

function trimDecimal(scaled: number): string {
  const rounded = Math.round(scaled * 10) / 10;
  if (rounded >= 10) return '10';
  const text = rounded.toFixed(1);
  return text.endsWith('.0') ? text.slice(0, -2) : text;
}

function compact(n: number): string {
  let chosen = UNITS[UNITS.length - 1];
  for (const unit of UNITS) {
    if (n >= unit.value) {
      chosen = unit;
      break;
    }
  }
  const scaled = n / chosen.value;
  if (scaled < 10) {
    const digits = trimDecimal(scaled);
    return `${digits}${chosen.suffix}`;
  }
  const rounded = Math.round(scaled);
  if (rounded >= 1000) {
    const promoted = promote(chosen.suffix, rounded / 1000);
    if (promoted) return promoted;
  }
  return `${rounded}${chosen.suffix}`;
}

function promote(suffix: string, scaled: number): string | null {
  const next = suffix === 'K' ? 'M' : suffix === 'M' ? 'B' : null;
  if (!next) return null;
  if (scaled < 10) return `${trimDecimal(scaled)}${next}`;
  return `${Math.round(scaled)}${next}`;
}

/** Visible count. Null means render nothing, including never "0". */
export function formatPlayCount(value: number | null | undefined): string | null {
  const n = value == null ? null : whole(value);
  if (n == null || n < 1) return null;
  if (n < 1000) return String(n);
  return compact(n);
}

function playNoun(count: number): 'play' | 'plays' {
  return count === 1 ? 'play' : 'plays';
}

/** Song-page line, e.g. "1 play" or "1.2K plays". */
export function playCountSentence(value: number): string | null {
  const text = formatPlayCount(value);
  const n = whole(value);
  if (!text || n == null) return null;
  return `${text} ${playNoun(n)}`;
}

/** Accessible name with the full integer, e.g. "1 play" or "1,200 plays". */
export function playCountAriaLabel(value: number): string {
  const n = whole(value) ?? 0;
  return `${n.toLocaleString('en-US')} ${playNoun(n)}`;
}
