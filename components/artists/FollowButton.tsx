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
  followButtonHidden,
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
  const { user } = useAuth();
  const { toasts, showToast, dismissToast } = useToast();
  const [state, dispatch] = useReducer(followButtonReducer, initialFollowButtonState);
  const writing = useRef(false);
  const viewerId = user?.uid ?? null;
  const hidden = followButtonHidden(viewerId, ownerId);

  useEffect(() => {
    if (!viewerId || hidden) {
      dispatch({ type: 'reset' });
      return;
    }

    let cancelled = false;
    isFollowing(viewerId, artistId)
      .then(follow => {
        if (!cancelled) dispatch({ type: 'resolved', following: follow !== null });
      })
      .catch(error => {
        console.error('Failed to check follow status:', error);
        if (!cancelled) dispatch({ type: 'resolved', following: false });
      });

    return () => {
      cancelled = true;
    };
  }, [viewerId, artistId, hidden]);

  if (hidden) return null;

  const finish = (error: unknown, successMessage: string) => {
    writing.current = false;
    if (!error) {
      dispatch({ type: 'settled' });
      showToast(successMessage, 'success');
      return;
    }
    console.error('Failed to update follow:', error);
    dispatch({ type: 'failed' });
    const errorMessage = error instanceof Error ? error.message : 'Failed to update follow status';
    showToast(errorMessage, 'error');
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
      () => finish(null, 'Following artist'),
      error => finish(error, 'Following artist')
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
      () => finish(null, 'Unfollowed artist'),
      error => finish(error, 'Unfollowed artist')
    );
  };

  return (
    <>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <FollowButtonView
        className={className}
        signedIn={Boolean(user)}
        artistId={artistId}
        artistName={artistName}
        following={state.following === true}
        disabled={state.busy || state.following === null || state.confirming}
        confirming={state.confirming}
        onPress={handlePress}
        onConfirm={handleConfirm}
        onCancel={() => dispatch({ type: 'cancel' })}
      />
    </>
  );
}
