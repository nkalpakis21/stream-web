import './render-setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { act, createElement, useReducer, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { ANALYTICS_EVENTS } from '../lib/analytics/track';
import {
  commitFollow,
  commitUnfollow,
  FOLLOW_ERROR,
  followAuthSlot,
  followFace,
  followingAfterLookup,
  followButtonHidden,
  followButtonReducer,
  followMetricParams,
  initialFollowButtonState,
  notifyFollowCreated,
  postFollowNotification,
  unfollowPrompt,
  type FollowButtonState,
} from '../lib/artists/followButton';
import { FollowButtonView, followSignInHref } from '../components/artists/FollowButtonView';
import { installTestDom } from './dom';

const css = readFileSync(new URL('../components/artists/follow-button.css', import.meta.url), 'utf8');
const buttonSource = readFileSync(new URL('../components/artists/FollowButton.tsx', import.meta.url), 'utf8');
const messageSource = readFileSync(new URL('../components/artists/MessageArtistButton.tsx', import.meta.url), 'utf8');
const headerSource = readFileSync(new URL('../components/artists/ArtistHeader.tsx', import.meta.url), 'utf8');
const followsSource = readFileSync(new URL('../lib/services/follows.ts', import.meta.url), 'utf8');

function view(extra: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    createElement(FollowButtonView, {
      slot: 'ready',
      artistId: 'artist-1',
      artistName: 'Nova',
      following: false,
      disabled: false,
      confirming: false,
      onPress() {},
      onConfirm() {},
      onCancel() {},
      ...extra,
    })
  );
}

function slice(from: string, to?: string): string {
  const start = css.indexOf(from);
  assert.ok(start >= 0, from);
  const end = to ? css.indexOf(to, start + from.length) : css.length;
  assert.ok(end > start, to);
  return css.slice(start, end);
}

async function flush() {
  for (let i = 0; i < 5; i += 1) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('follow button state', () => {
  it('hides the button on the viewer’s own artist and keeps the sign-in prompt otherwise', () => {
    assert.equal(followButtonHidden('owner-1', 'owner-1'), true);
    assert.equal(followButtonHidden('fan-1', 'owner-1'), false);
    assert.equal(followButtonHidden(null, 'owner-1'), false);
    assert.equal(followButtonHidden(undefined, 'owner-1'), false);
    assert.equal(
      followAuthSlot({ authLoading: true, viewerId: 'owner-1', ownerId: 'owner-1' }),
      'loading'
    );
    assert.equal(
      followAuthSlot({ authLoading: true, viewerId: null, ownerId: 'owner-1' }),
      'loading'
    );
    assert.equal(
      followAuthSlot({ authLoading: false, viewerId: null, ownerId: 'owner-1' }),
      'signed-out'
    );
    assert.equal(
      followAuthSlot({ authLoading: false, viewerId: 'owner-1', ownerId: 'owner-1' }),
      'hidden'
    );
    assert.equal(
      followAuthSlot({ authLoading: false, viewerId: 'fan-1', ownerId: 'owner-1' }),
      'ready'
    );
    assert.equal(followFace('loading', null), 'loading');
    assert.equal(followFace('signed-out', null), 'signed-out');
    assert.equal(followFace('ready', null), 'loading');
    assert.equal(followFace('ready', true), 'ready');
    assert.equal(followFace('ready', false), 'ready');
    assert.equal(followingAfterLookup(null), false);
    assert.equal(followingAfterLookup(false), false);
    assert.equal(followingAfterLookup(true), true);
    const failedLookup = followButtonReducer(initialFollowButtonState, {
      type: 'resolved',
      following: followingAfterLookup(null),
    });
    assert.equal(failedLookup.following, false);
    assert.equal(followFace('ready', failedLookup.following), 'ready');
    const failedHtml = view({ slot: 'ready', following: failedLookup.following });
    assert.match(failedHtml, /aria-label="Follow Nova"/);
    assert.match(failedHtml, />Follow</);
    assert.doesNotMatch(failedHtml, /role="status"/);
    assert.doesNotMatch(failedHtml, /Loading follow status/);
    assert.match(buttonSource, /followingAfterLookup\(null\)/);
    assert.match(buttonSource, /following=\{state\.following\}/);
    assert.equal(FOLLOW_ERROR, "Couldn't update follow. Try again.");
    assert.match(buttonSource, /if \(slot === 'hidden'\) return null/);
    assert.match(buttonSource, /authLoading: loading/);
    assert.match(messageSource, /followAuthSlot\(\{ authLoading/);
    assert.match(messageSource, /slot === 'loading'/);
    assert.match(messageSource, /slot === 'hidden'/);
    const messageLoading = messageSource.slice(
      messageSource.indexOf("if (slot === 'loading')"),
      messageSource.indexOf("if (slot === 'signed-out')")
    );
    assert.match(messageLoading, /<div className="artist-follow-pending" data-message-pending="" aria-hidden="true" \/>/);
    assert.doesNotMatch(messageLoading, /role=|aria-busy|aria-label|tabIndex|tabindex|<button|<a[\s>]/);
    assert.doesNotMatch(messageSource, /isOwnArtist/);
    assert.match(buttonSource, /showToast\(FOLLOW_ERROR, 'error'\)/);
    assert.doesNotMatch(buttonSource, /Following artist|Unfollowed artist|error\.message/);
    assert.match(headerSource, /artist-header-actions/);
    assert.match(headerSource, /artistName=\{artist\.name\}/);
    assert.match(headerSource, /className="artist-message"/);
  });

  it('asks Unfollow {artist}? and flips optimistically, then rolls back', () => {
    assert.equal(unfollowPrompt('Nova'), 'Unfollow Nova?');
    assert.equal(unfollowPrompt('  Nova  '), 'Unfollow Nova?');
    assert.equal(unfollowPrompt('   '), 'Unfollow this artist?');

    let state: FollowButtonState = { following: false, busy: false, confirming: false };
    state = followButtonReducer(state, { type: 'press' });
    assert.deepEqual(state, { following: true, busy: true, confirming: false });
    const optimistic = state;
    state = followButtonReducer(state, { type: 'failed' });
    assert.deepEqual(state, { following: false, busy: false, confirming: false });
    state = followButtonReducer(optimistic, { type: 'settled' });
    assert.deepEqual(state, { following: true, busy: false, confirming: false });

    state = followButtonReducer(state, { type: 'press' });
    assert.equal(state.confirming, true);
    assert.equal(state.following, true);
    assert.equal(state.busy, false);
    const asking = state;
    assert.equal(followButtonReducer(asking, { type: 'cancel' }).confirming, false);
    assert.equal(followButtonReducer(asking, { type: 'cancel' }).following, true);
    state = followButtonReducer(asking, { type: 'confirm' });
    assert.deepEqual(state, { following: false, busy: true, confirming: false });
    state = followButtonReducer(state, { type: 'failed' });
    assert.deepEqual(state, { following: true, busy: false, confirming: false });

    const unknown = initialFollowButtonState;
    assert.equal(followButtonReducer(unknown, { type: 'press' }), unknown);
    const busy = followButtonReducer(
      { following: false, busy: false, confirming: false },
      { type: 'press' }
    );
    assert.equal(followButtonReducer(busy, { type: 'press' }), busy);
    assert.equal(followButtonReducer(busy, { type: 'resolved', following: false }), busy);
  });

  it('writes the existing follows doc, then notifies without rolling back a 404', async () => {
    assert.match(
      followsSource,
      /const follow: FollowDocument = \{\s*id: followId,\s*followerId: userId,\s*artistId,\s*createdAt: Timestamp\.now\(\),\s*\}/
    );
    assert.match(buttonSource, /follow: followArtist/);
    assert.match(buttonSource, /unfollow: unfollowArtist/);
    assert.match(buttonSource, /notifyFollowCreated\(followId, \(\) => getFreshIdToken\(user\)\)/);
    assert.match(buttonSource, /trackEvent\(ANALYTICS_EVENTS\.FOLLOW, params\)/);
    assert.doesNotMatch(buttonSource, /setDoc|deleteDoc|firestore\.rules/);
    assert.equal(ANALYTICS_EVENTS.FOLLOW, 'follow');
    assert.deepEqual(followMetricParams('artist-1'), { platform: 'web', artistId: 'artist-1' });

    const calls: string[] = [];
    await commitFollow({
      userId: 'fan-1',
      artistId: 'artist-1',
      follow: async (userId, artistId) => {
        calls.push(`write:${userId}:${artistId}`);
        return { id: 'follow-1' };
      },
      track: params => calls.push(`track:${params.platform}:${params.artistId}`),
      notify: followId => calls.push(`notify:${followId}`),
    });
    assert.deepEqual(calls, [
      'write:fan-1:artist-1',
      'track:web:artist-1',
      'notify:follow-1',
    ]);

    const skipped: string[] = [];
    await assert.rejects(
      () =>
        commitFollow({
          userId: 'fan-1',
          artistId: 'artist-1',
          follow: async () => {
            throw new Error('Artist not found');
          },
          track: () => skipped.push('track'),
          notify: () => skipped.push('notify'),
        }),
      /Artist not found/
    );
    assert.deepEqual(skipped, []);

    await commitFollow({
      userId: 'fan-1',
      artistId: 'artist-1',
      follow: async () => ({ id: 'follow-2' }),
      track: () => {
        throw new Error('analytics down');
      },
      notify: () => {
        throw new Error('404');
      },
    });

    let deleted = false;
    await commitUnfollow({
      userId: 'fan-1',
      artistId: 'artist-1',
      unfollow: async () => {
        deleted = true;
      },
    });
    assert.equal(deleted, true);
    await assert.rejects(
      () =>
        commitUnfollow({
          userId: 'fan-1',
          artistId: 'artist-1',
          unfollow: async () => {
            throw new Error('offline');
          },
        }),
      /offline/
    );

    const originalError = console.error;
    console.error = () => undefined;
    try {
      const requests: Array<{ url: string; init: RequestInit }> = [];
      await postFollowNotification('follow-1', 'id-token', async (url, init) => {
        requests.push({ url, init });
        return { ok: false, status: 404 };
      });
      assert.equal(requests.length, 1);
      assert.equal(requests[0].url, '/api/notifications/follow');
      assert.equal(requests[0].init.method, 'POST');
      assert.deepEqual(JSON.parse(String(requests[0].init.body)), { followId: 'follow-1' });
      const headers = requests[0].init.headers as Record<string, string>;
      assert.equal(headers.Authorization, 'Bearer id-token');
      assert.equal(headers['Content-Type'], 'application/json');

      await postFollowNotification('follow-1', 'id-token', async () => {
        throw new Error('offline');
      });

      let posted = false;
      notifyFollowCreated(
        'follow-9',
        async () => {
          throw new Error('expired');
        },
        async () => {
          posted = true;
          return { ok: true, status: 200 };
        }
      );
      await flush();
      assert.equal(posted, false);

      let body = '';
      let authorization = '';
      notifyFollowCreated(
        'follow-9',
        async () => 'fresh-token',
        async (_url, init) => {
          body = String(init.body);
          authorization = (init.headers as Record<string, string>).Authorization;
          return { ok: false, status: 404 };
        }
      );
      await flush();
      assert.equal(body, JSON.stringify({ followId: 'follow-9' }));
      assert.equal(authorization, 'Bearer fresh-token');
    } finally {
      console.error = originalError;
    }
  });
});

describe('follow button view', () => {
  it('uses the follow and following styles and splits the row with Message', () => {
    const base = slice('.artist-follow-btn {', ".artist-follow-btn[data-following='true']");
    assert.match(base, /height:\s*44px/);
    assert.match(base, /border-radius:\s*12px/);
    assert.match(base, /background:\s*#E8E6F2/i);
    assert.match(base, /color:\s*#0A0A10/i);
    assert.match(base, /font-family:\s*var\(--font-figtree\)/);
    assert.match(base, /font-size:\s*15px/);
    assert.match(base, /font-weight:\s*600/);

    const following = slice(
      ".artist-follow-btn[data-following='true']",
      '.artist-follow-btn:disabled'
    );
    assert.match(following, /background:\s*#1C1C28/i);
    assert.match(following, /border:\s*1px solid #2A2A38/i);
    assert.match(following, /color:\s*var\(--ink\)/);

    assert.match(css, /\.artist-header-actions\s*\{[^}]*display:\s*flex/);
    assert.match(
      css,
      /\.artist-header-actions > \.artist-follow,\s*\.artist-header-actions > \.artist-message,\s*\.artist-header-actions > \.artist-follow-pending\s*\{[^}]*flex:\s*1 1 0/
    );
    assert.match(css, /\.artist-header-actions > \.artist-message\s*\{[^}]*height:\s*44px/);

    const follow = view();
    assert.match(follow, /class="artist-follow"/);
    assert.match(follow, /class="artist-follow-btn"/);
    assert.match(follow, /data-following="false"/);
    assert.match(follow, /aria-label="Follow Nova"/);
    assert.match(follow, />Follow</);
    assert.doesNotMatch(follow, />Following</);
    assert.doesNotMatch(follow, /Unfollow Nova/);

    const on = view({ following: true });
    assert.match(on, /data-following="true"/);
    assert.match(on, /aria-label="Unfollow Nova"/);
    assert.doesNotMatch(on, /aria-label="Following Nova"/);
    assert.match(on, />Following</);

    const writing = view({ following: true, busy: true, disabled: true });
    assert.match(writing, /aria-disabled="true"/);
    assert.match(writing, /aria-busy="true"/);
    assert.doesNotMatch(writing, /disabled=""/);
    assert.match(css, /\.artist-follow-btn\[data-follow-button\]\[aria-busy='true'\]\s*\{[^}]*opacity:\s*0\.45/);
    assert.match(css, /\.artist-follow-btn:hover:not\(\[data-following='true'\]\)[\s\S]*background:\s*#F5F4F8/i);
    assert.doesNotMatch(css, /:not\(\.artist-follow-pending\)/);
    assert.match(css, /\.artist-follow-btn\[data-following='true'\]:hover[\s\S]*background:\s*#2A2A38/i);
    assert.doesNotMatch(css, /#C8F542|--heat/);

    const signedOut = view({ slot: 'signed-out' });
    assert.match(signedOut, /href="\/signin\?next=%2Fartists%2Fartist-1"/);
    assert.match(signedOut, /aria-label="Sign in to follow artist"/);
    assert.match(signedOut, />Follow</);
    assert.equal(followSignInHref('artist-1'), '/signin?next=%2Fartists%2Fartist-1');

    function assertHiddenSkeleton(html: string) {
      assert.match(html, /aria-hidden="true"/);
      assert.match(html, /class="artist-follow-pending"/);
      assert.doesNotMatch(html, /role=/);
      assert.doesNotMatch(html, /aria-busy/);
      assert.doesNotMatch(html, /aria-label/);
      assert.doesNotMatch(html, /tabindex/i);
      assert.doesNotMatch(html, /<button/);
      assert.doesNotMatch(html, /<a[\s>]/);
    }
    const pending = view({ slot: 'loading' });
    assertHiddenSkeleton(pending);
    assert.match(pending, /data-follow-pending=""/);
    assert.match(pending, /class="artist-follow"/);
    const unknown = view({ slot: 'ready', following: null });
    assertHiddenSkeleton(unknown);
    assert.doesNotMatch(unknown, />Follow</);
    const pendingCss = slice('.artist-follow-pending {', '.artist-follow-btn[aria-disabled');
    assert.match(pendingCss, /width:\s*100%/);
    assert.match(pendingCss, /height:\s*44px/);
    assert.match(pendingCss, /border-radius:\s*12px/);
    assert.match(pendingCss, /background:\s*#1C1C28/i);
    assert.match(pendingCss, /border:\s*1px solid #2A2A38/i);
    assert.match(css, /\.artist-follow-btn\s*\{[^}]*height:\s*44px/);
    assert.match(css, /\.artist-follow-btn\s*\{[^}]*border-radius:\s*12px/);
    assert.match(
      css,
      /\.artist-unfollow-actions button:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent,\s*#E8E6F2\)[^}]*outline-offset:\s*2px/
    );

    const confirm = view({ following: true, confirming: true });
    assert.match(confirm, /role="dialog"/);
    assert.match(confirm, /Unfollow Nova\?/);
    assert.match(confirm, /data-unfollow-confirm=""/);
    assert.match(confirm, />Unfollow</);
    assert.match(confirm, /data-unfollow-cancel=""/);
    assert.match(confirm, />Cancel</);
    const dialogButtons = slice('.artist-unfollow-actions button', '.artist-unfollow-actions [data-unfollow-confirm]');
    assert.match(dialogButtons, /box-sizing:\s*border-box/);
    assert.match(dialogButtons, /border:\s*1px solid transparent/);
    const unfollowCss = slice(
      '.artist-unfollow-actions [data-unfollow-confirm] {',
      '.artist-unfollow-actions [data-unfollow-confirm]:hover'
    );
    assert.match(unfollowCss, /background:\s*#14141C/i);
    assert.match(unfollowCss, /border:\s*1px solid #2A2A38/i);
    assert.match(unfollowCss, /color:\s*#FF4D6A/i);
    const cancelCss = slice(
      '.artist-unfollow-actions [data-unfollow-cancel] {',
      '.artist-unfollow-actions [data-unfollow-cancel]:hover'
    );
    assert.match(cancelCss, /background:\s*#E8E6F2/i);
    assert.match(cancelCss, /border:\s*1px solid #E8E6F2/i);
    assert.match(cancelCss, /color:\s*#0A0A10/i);
  });

  it('confirms unfollow, and rolls the label back when the write fails', async () => {
    const restore = installTestDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const seen: string[] = [];

    function Harness({
      failFollow = false,
      failUnfollow = false,
      startFollowing = false,
    }: {
      failFollow?: boolean;
      failUnfollow?: boolean;
      startFollowing?: boolean;
    }) {
      const [state, dispatch] = useReducer(followButtonReducer, {
        following: startFollowing,
        busy: false,
        confirming: false,
      });
      seen.push(
        `${state.following ? 'following' : 'follow'}:${state.busy ? 'busy' : 'idle'}:${state.confirming ? 'ask' : 'quiet'}`
      );
      return createElement(FollowButtonView, {
        slot: 'ready' as const,
        artistId: 'artist-1',
        artistName: 'Nova',
        following: state.following === true,
        disabled: Boolean(state.busy || state.following === null || state.confirming),
        confirming: state.confirming,
        onCancel: () => dispatch({ type: 'cancel' }),
        onPress: () => {
          const next = followButtonReducer(state, { type: 'press' });
          if (next === state) return;
          dispatch({ type: 'press' });
          if (!(next.following && next.busy)) return;
          void commitFollow({
            userId: 'fan-1',
            artistId: 'artist-1',
            follow: async () => {
              if (failFollow) throw new Error('denied');
              return { id: 'follow-1' };
            },
            track: params => seen.push(`track:${params.platform}`),
            notify: followId => seen.push(`notify:${followId}`),
          }).then(
            () => dispatch({ type: 'settled' }),
            () => dispatch({ type: 'failed' })
          );
        },
        onConfirm: () => {
          const next = followButtonReducer(state, { type: 'confirm' });
          if (next === state) return;
          dispatch({ type: 'confirm' });
          void commitUnfollow({
            userId: 'fan-1',
            artistId: 'artist-1',
            unfollow: async () => {
              if (failUnfollow) throw new Error('denied');
            },
          }).then(
            () => dispatch({ type: 'settled' }),
            () => dispatch({ type: 'failed' })
          );
        },
      });
    }

    try {
      await act(async () => {
        root.render(createElement(Harness, { key: 'fail-follow', failFollow: true }));
      });
      const follow = host.querySelector<HTMLElement>('[data-follow-button]');
      assert.ok(follow);
      await act(async () => {
        follow.click();
      });
      assert.equal(host.querySelector('[data-following="true"]'), null);
      assert.match(host.textContent ?? '', /Follow/);
      assert.equal(seen.includes('following:busy:quiet'), true);
      assert.equal(seen.some(entry => entry.startsWith('track:')), false);
      assert.equal(seen.some(entry => entry.startsWith('notify:')), false);

      seen.length = 0;
      await act(async () => {
        root.render(createElement(Harness, { key: 'unfollow', startFollowing: true }));
      });
      await act(async () => {
        host.querySelector<HTMLElement>('[data-follow-button]')?.click();
      });
      assert.match(host.textContent ?? '', /Unfollow Nova\?/);
      assert.match(host.textContent ?? '', /Following/);
      await act(async () => {
        host.querySelector<HTMLElement>('[data-unfollow-cancel]')?.click();
      });
      assert.doesNotMatch(host.textContent ?? '', /Unfollow Nova\?/);
      assert.match(host.textContent ?? '', /Following/);

      await act(async () => {
        host.querySelector<HTMLElement>('[data-follow-button]')?.click();
      });
      await act(async () => {
        host.querySelector<HTMLElement>('[data-unfollow-confirm]')?.click();
      });
      assert.equal(host.querySelector('[data-unfollow-confirm]'), null);
      assert.match(host.textContent ?? '', /Follow/);
      assert.doesNotMatch(host.textContent ?? '', /Following/);

      seen.length = 0;
      await act(async () => {
        root.render(createElement(Harness, { key: 'fail-unfollow', startFollowing: true, failUnfollow: true }));
      });
      await act(async () => {
        host.querySelector<HTMLElement>('[data-follow-button]')?.click();
      });
      await act(async () => {
        host.querySelector<HTMLElement>('[data-unfollow-confirm]')?.click();
      });
      assert.match(host.textContent ?? '', /Following/);
      assert.equal(seen.includes('follow:busy:quiet'), true);
      assert.equal(seen.includes('following:idle:quiet'), true);
    } finally {
      await act(async () => {
        root.unmount();
      });
      restore();
    }
  });

  it('ignores a click while the follow write is busy', async () => {
    const restore = installTestDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let presses = 0;
    try {
      await act(async () => {
        root.render(
          createElement(FollowButtonView, {
            slot: 'ready',
            artistId: 'artist-1',
            artistName: 'Nova',
            following: true,
            disabled: true,
            busy: true,
            confirming: false,
            onPress: () => {
              presses += 1;
            },
            onConfirm() {},
            onCancel() {},
          })
        );
      });
      const button = host.querySelector<HTMLElement>('[data-follow-button]');
      assert.ok(button);
      assert.equal(button.hasAttribute('disabled'), false);
      assert.equal(button.getAttribute('aria-busy'), 'true');
      assert.equal(button.getAttribute('aria-disabled'), 'true');
      await act(async () => {
        button.click();
      });
      assert.equal(presses, 0);
    } finally {
      await act(async () => {
        root.unmount();
      });
      restore();
    }
  });

  it('traps unfollow focus on Cancel, Escape, and the Follow button', async () => {
    const restore = installTestDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    function press(key: string, shiftKey = false) {
      (
        document as unknown as {
          emit(type: string, init?: { key?: string; shiftKey?: boolean }): void;
        }
      ).emit('keydown', { key, shiftKey });
    }

    function FocusHarness() {
      const [confirming, setConfirming] = useState(false);
      return createElement(FollowButtonView, {
        slot: 'ready',
        artistId: 'artist-1',
        artistName: 'Nova',
        following: true,
        disabled: confirming,
        confirming,
        onPress: () => setConfirming(true),
        onConfirm: () => setConfirming(false),
        onCancel: () => setConfirming(false),
      });
    }

    try {
      await act(async () => {
        root.render(createElement(FocusHarness));
      });
      const follow = () => host.querySelector<HTMLElement>('[data-follow-button]');
      await act(async () => {
        follow()?.click();
      });
      const cancel = () => host.querySelector<HTMLElement>('[data-unfollow-cancel]');
      const unfollow = () => host.querySelector<HTMLElement>('[data-unfollow-confirm]');
      assert.equal(document.activeElement, cancel());
      await act(async () => {
        press('Tab');
      });
      assert.equal(document.activeElement, unfollow());
      await act(async () => {
        press('Tab', true);
      });
      assert.equal(document.activeElement, cancel());
      await act(async () => {
        press('Escape');
      });
      assert.equal(host.querySelector('[data-unfollow-cancel]'), null);
      assert.equal(document.activeElement, follow());

      await act(async () => {
        follow()?.click();
      });
      assert.equal(document.activeElement, cancel());
      await act(async () => {
        cancel()?.click();
      });
      assert.equal(host.querySelector('[data-unfollow-cancel]'), null);
      assert.equal(document.activeElement, follow());
    } finally {
      await act(async () => {
        root.unmount();
      });
      restore();
    }
  });
});
