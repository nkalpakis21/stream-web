'use client';

import { useEffect, useReducer, useRef } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { followArtist, unfollowArtist, isFollowing } from '@/lib/services/follows';
import { useToast, ToastContainer } from '@/components/ui/toast';
import { ANALYTICS_EVENTS, trackEvent } from '@/lib/analytics/track';
import { getFreshIdToken } from '@/lib/api/clientAuth';
import {
  commitFollow,
  commitUnfollow,
  FOLLOW_ERROR,
  followAuthSlot,
  followingAfterLookup,
  followButtonReducer,
  initialFollowButtonState,
  notifyFollowCreated,
} from '@/lib/artists/followButton';
import { FollowButtonView } from './FollowButtonView';

interface FollowButtonProps {
  artistId: string;
  ownerId: string;
  artistName: string;
  className?: string;
}

export function FollowButton({
  artistId,
  ownerId,
  artistName,
  className = '',
}: FollowButtonProps) {
  const { user, loading } = useAuth();
  const { toasts, showToast, dismissToast } = useToast();
  const [state, dispatch] = useReducer(followButtonReducer, initialFollowButtonState);
  const writing = useRef(false);
  const viewerId = user?.uid ?? null;
  const slot = followAuthSlot({ authLoading: loading, viewerId, ownerId });

  useEffect(() => {
    if (slot !== 'ready' || !viewerId) {
      dispatch({ type: 'reset' });
      return;
    }

    let cancelled = false;
    isFollowing(viewerId, artistId)
      .then(follow => {
        if (!cancelled) {
          dispatch({ type: 'resolved', following: followingAfterLookup(follow !== null) });
        }
      })
      .catch(error => {
        console.error('Failed to check follow status:', error);
        if (!cancelled) {
          dispatch({ type: 'resolved', following: followingAfterLookup(null) });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [viewerId, artistId, slot]);

  if (slot === 'hidden') return null;

  const finish = (error: unknown) => {
    writing.current = false;
    if (!error) {
      dispatch({ type: 'settled' });
      return;
    }
    console.error('Failed to update follow:', error);
    dispatch({ type: 'failed' });
    showToast(FOLLOW_ERROR, 'error');
  };

  const handlePress = () => {
    if (!user || writing.current) return;
    const next = followButtonReducer(state, { type: 'press' });
    if (next === state) return;
    dispatch({ type: 'press' });
    if (!(next.following && next.busy)) return;

    writing.current = true;
    void commitFollow({
      userId: user.uid,
      artistId,
      follow: followArtist,
      track: params => trackEvent(ANALYTICS_EVENTS.FOLLOW, params),
      notify: followId => notifyFollowCreated(followId, () => getFreshIdToken(user)),
    }).then(
      () => finish(null),
      error => finish(error)
    );
  };

  const handleConfirm = () => {
    if (!user || writing.current) return;
    const next = followButtonReducer(state, { type: 'confirm' });
    if (next === state) return;
    dispatch({ type: 'confirm' });
    writing.current = true;
    void commitUnfollow({
      userId: user.uid,
      artistId,
      unfollow: unfollowArtist,
    }).then(
      () => finish(null),
      error => finish(error)
    );
  };

  return (
    <>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <FollowButtonView
        className={className}
        slot={slot}
        artistId={artistId}
        artistName={artistName}
        following={state.following}
        disabled={state.busy || state.following === null || state.confirming}
        busy={state.busy}
        confirming={state.confirming}
        onPress={handlePress}
        onConfirm={handleConfirm}
        onCancel={() => dispatch({ type: 'cancel' })}
      />
    </>
  );
}
