/**
 * Artist follow button state and the post-write notification.
 *
 * The follows document itself is written by `followArtist` in
 * `lib/services/follows.ts`. This module only decides the optimistic
 * flip and tells the notifications route about a follow that already
 * landed. That route is not on this branch yet, so a 404 or a network
 * failure must never undo the follow.
 */

export const FOLLOW_NOTIFY_PATH = '/api/notifications/follow';

/** Same copy as iOS `FOLLOW_ERROR`. Never the raw write error. */
export const FOLLOW_ERROR = "Couldn't update follow. Try again.";

export type FollowAuthSlot = 'loading' | 'signed-out' | 'hidden' | 'ready';

export type FollowMetricParams = {
  platform: 'web';
  artistId: string;
};

export type FollowButtonState = {
  following: boolean | null;
  busy: boolean;
  confirming: boolean;
};

export const initialFollowButtonState: FollowButtonState = {
  following: null,
  busy: false,
  confirming: false,
};

export type FollowButtonAction =
  | { type: 'reset' }
  | { type: 'resolved'; following: boolean }
  | { type: 'press' }
  | { type: 'cancel' }
  | { type: 'confirm' }
  | { type: 'settled' }
  | { type: 'failed' };

export type FollowNotifyFetch = (
  url: string,
  init: RequestInit
) => Promise<{ ok: boolean; status: number }>;

/** Hidden on the viewer's own artist. Signed-out visitors still see the sign-in prompt. */
export function followButtonHidden(
  viewerId: string | null | undefined,
  ownerId: string
): boolean {
  return Boolean(viewerId && viewerId === ownerId);
}

/**
 * Loading keeps the slot. The sign-in link appears only after auth settles
 * with no user. The slot is removed only after auth settles on the owner.
 */
export function followAuthSlot(input: {
  authLoading: boolean;
  viewerId: string | null | undefined;
  ownerId: string;
}): FollowAuthSlot {
  if (input.authLoading) return 'loading';
  if (followButtonHidden(input.viewerId, input.ownerId)) return 'hidden';
  if (!input.viewerId) return 'signed-out';
  return 'ready';
}

/**
 * A signed-in fan stays on the loading placeholder until the follows
 * lookup resolves. Signed-out visitors still get the sign-in link.
 */
export function followFace(
  slot: Exclude<FollowAuthSlot, 'hidden'>,
  following: boolean | null
): 'loading' | 'signed-out' | 'ready' {
  if (slot === 'ready' && following === null) return 'loading';
  return slot;
}

/**
 * `null` means the lookup failed. That is not-following, so the
 * placeholder drops and the button reads Follow, matching iOS.
 */
export function followingAfterLookup(found: boolean | null): boolean {
  return found === true;
}

export function unfollowPrompt(artistName: string): string {
  const name = artistName.trim();
  return `Unfollow ${name || 'this artist'}?`;
}

export function followMetricParams(artistId: string): FollowMetricParams {
  return { platform: 'web', artistId };
}

export function followButtonReducer(
  state: FollowButtonState,
  action: FollowButtonAction
): FollowButtonState {
  switch (action.type) {
    case 'reset':
      if (state.following === null && !state.busy && !state.confirming) return state;
      return { following: null, busy: false, confirming: false };
    case 'resolved':
      if (state.busy || state.confirming) return state;
      return { following: action.following, busy: false, confirming: false };
    case 'press':
      if (state.busy || state.following === null || state.confirming) return state;
      if (state.following) return { ...state, confirming: true };
      return { following: true, busy: true, confirming: false };
    case 'cancel':
      if (!state.confirming) return state;
      return { ...state, confirming: false };
    case 'confirm':
      if (!state.confirming || state.busy) return state;
      return { following: false, busy: true, confirming: false };
    case 'settled':
      if (!state.busy) return state;
      return { ...state, busy: false };
    case 'failed':
      if (state.following === null) return { ...state, busy: false, confirming: false };
      return { following: !state.following, busy: false, confirming: false };
    default:
      return state;
  }
}

export async function commitFollow(args: {
  userId: string;
  artistId: string;
  follow: (userId: string, artistId: string) => Promise<{ id: string }>;
  track: (params: FollowMetricParams) => void;
  notify: (followId: string) => void;
}): Promise<void> {
  const follow = await args.follow(args.userId, args.artistId);
  try {
    args.track(followMetricParams(args.artistId));
  } catch {
    // A metric failure must not undo a follow that already wrote.
  }
  try {
    args.notify(follow.id);
  } catch {
    // The notifications route may 404 until it lands. The follow stays.
  }
}

export async function commitUnfollow(args: {
  userId: string;
  artistId: string;
  unfollow: (userId: string, artistId: string) => Promise<void>;
}): Promise<void> {
  await args.unfollow(args.userId, args.artistId);
}

/** POST `{ followId }` with a bearer token. Resolves even when the route 404s or the network fails. */
export async function postFollowNotification(
  followId: string,
  token: string,
  fetchImpl: FollowNotifyFetch = fetch
): Promise<void> {
  try {
    const response = await fetchImpl(FOLLOW_NOTIFY_PATH, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ followId }),
    });
    if (!response.ok) {
      console.error('[follow] notification', response.status);
    }
  } catch (error) {
    console.error(
      '[follow] notification',
      error instanceof Error ? error.message : 'failed'
    );
  }
}

/** Fire-and-forget. Token and network failures stay inside this call. */
export function notifyFollowCreated(
  followId: string,
  getToken: () => Promise<string>,
  fetchImpl: FollowNotifyFetch = fetch
): void {
  void (async () => {
    try {
      const token = await getToken();
      await postFollowNotification(followId, token, fetchImpl);
    } catch (error) {
      console.error(
        '[follow] notification',
        error instanceof Error ? error.message : 'failed'
      );
    }
  })();
}
