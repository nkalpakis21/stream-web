'use client';

import Link from 'next/link';
import { unfollowPrompt } from '@/lib/artists/followButton';
import { authHref } from '@/lib/auth/returnTo';
import './follow-button.css';

interface FollowButtonViewProps {
  className?: string;
  signedIn: boolean;
  artistId: string;
  artistName: string;
  following: boolean;
  disabled: boolean;
  confirming: boolean;
  onPress: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function followSignInHref(artistId: string): string {
  return authHref('/signin', `/artists/${artistId}`);
}

export function FollowButtonView({
  className = '',
  signedIn,
  artistId,
  artistName,
  following,
  disabled,
  confirming,
  onPress,
  onConfirm,
  onCancel,
}: FollowButtonViewProps) {
  const promptId = `artist-unfollow-${artistId}`;

  return (
    <div className={`artist-follow ${className}`.trim()}>
      {signedIn ? (
        <button
          type="button"
          className="artist-follow-btn"
          data-follow-button=""
          data-following={following ? 'true' : 'false'}
          disabled={disabled}
          aria-label={following ? 'Unfollow artist' : 'Follow artist'}
          onClick={event => {
            event.preventDefault();
            event.stopPropagation();
            onPress();
          }}
        >
          {following ? 'Following' : 'Follow'}
        </button>
      ) : (
        <Link
          href={followSignInHref(artistId)}
          className="artist-follow-btn"
          data-follow-button=""
          data-following="false"
          aria-label="Sign in to follow artist"
        >
          Follow
        </Link>
      )}
      {confirming ? (
        <div
          className="artist-unfollow-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby={promptId}
          onClick={onCancel}
        >
          <div
            className="artist-unfollow-card"
            onClick={event => event.stopPropagation()}
          >
            <p id={promptId}>{unfollowPrompt(artistName)}</p>
            <div className="artist-unfollow-actions">
              <button type="button" data-unfollow-confirm="" onClick={onConfirm}>
                Unfollow
              </button>
              <button type="button" data-unfollow-cancel="" onClick={onCancel}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
