import './render-setup';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CommentTimestamp } from '../components/comments/CommentTimestamp';
import { shortRelativeTime } from '../lib/time/shortRelativeTime';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

const NOW = new Date(2026, 5, 15, 15, 5, 0).getTime();

describe('shortRelativeTime', () => {
  it('says now for under a minute', () => {
    assert.equal(shortRelativeTime(NOW, NOW), 'now');
    assert.equal(shortRelativeTime(NOW - 59_000, NOW), 'now');
  });

  it('uses minutes through 59m, then hours through 23h', () => {
    assert.equal(shortRelativeTime(NOW - 59 * MINUTE_MS, NOW), '59m ago');
    assert.equal(shortRelativeTime(NOW - HOUR_MS, NOW), '1h ago');
    assert.equal(shortRelativeTime(NOW - 23 * HOUR_MS, NOW), '23h ago');
  });

  it('uses days through 6d, then weeks through 4w', () => {
    assert.equal(shortRelativeTime(NOW - DAY_MS, NOW), '1d ago');
    assert.equal(shortRelativeTime(NOW - 6 * DAY_MS, NOW), '6d ago');
    assert.equal(shortRelativeTime(NOW - WEEK_MS, NOW), '1w ago');
    assert.equal(shortRelativeTime(NOW - 4 * WEEK_MS, NOW), '4w ago');
  });

  it('falls back to a short date in the same year', () => {
    const march = new Date(2026, 2, 4, 12, 0, 0).getTime();
    assert.equal(shortRelativeTime(march, NOW), 'Mar 4');
  });

  it('includes the year when the date is in a prior year', () => {
    const march = new Date(2025, 2, 4, 12, 0, 0).getTime();
    assert.equal(shortRelativeTime(march, NOW), 'Mar 4, 2025');
  });

  it('exposes the short label, an ISO datetime, and the full local date-time', () => {
    const createdAt = NOW - 5 * MINUTE_MS;
    const html = renderToStaticMarkup(
      createElement(CommentTimestamp, { createdAt, now: NOW })
    );
    assert.match(html, /<time[^>]*>5m ago<\/time>/);
    assert.match(html, new RegExp(`dateTime="${new Date(createdAt).toISOString()}"`));
    assert.match(html, /title="June 15, 2026, 3:00 PM"/);
  });
});
