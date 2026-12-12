'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import type { FollowAuthSlot } from '@/lib/artists/followButton';
import { unfollowPrompt } from '@/lib/artists/followButton';
import { authHref } from '@/lib/auth/returnTo';
import './follow-button.css';

interface FollowButtonViewProps {
  className?: string;
  /** `hidden` is not rendered. The parent returns null for that slot. */
  slot: Exclude<FollowAuthSlot, 'hidden'>;
  artistId: string;
  artistName: string;
  following: boolean;
  disabled: boolean;
  /** A follow or unfollow write is in flight. Stays in the tab order. */
  busy?: boolean;
  confirming: boolean;
  onPress: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function followSignInHref(artistId: string): string {
  return authHref('/signin', `/artists/${artistId}`);
}

function dialogButtons(root: HTMLElement): HTMLButtonElement[] {
  return [...root.querySelectorAll('button')].filter(
    (button): button is HTMLButtonElement => !button.hasAttribute('disabled')
  );
}

export function FollowButtonView({
  className = '',
  slot,
  artistId,
  artistName,
  following,
  disabled,
  busy = false,
  confirming,
  onPress,
  onConfirm,
  onCancel,
}: FollowButtonViewProps) {
  const promptId = `artist-unfollow-${artistId}`;
  const followRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (slot !== 'ready' || !confirming) {
      if (restoreFocus.current) {
        restoreFocus.current = false;
        followRef.current?.focus();
      }
      return;
    }
    restoreFocus.current = true;
    cancelRef.current?.focus();
  }, [confirming, slot]);

  useEffect(() => {
    if (slot !== 'ready' || !confirming) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== 'Tab') return;
      const card = cardRef.current;
      if (!card) return;
      const items = dialogButtons(card);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && card.contains(active);
      if (event.shiftKey && (!inside || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirming, onCancel, slot]);

  return (
    <div className={`artist-follow ${className}`.trim()}>
      {slot === 'loading' ? (
        <button
          type="button"
          className="artist-follow-btn artist-follow-pending"
          data-follow-pending=""
          disabled
          aria-busy="true"
          aria-label="Loading follow status"
        />
      ) : slot === 'ready' ? (
        <button
          ref={followRef}
          type="button"
          className="artist-follow-btn"
          data-follow-button=""
          data-following={following ? 'true' : 'false'}
          aria-disabled={disabled ? true : undefined}
          aria-busy={busy ? true : undefined}
          aria-label={
            following
              ? `Following ${artistName.trim() || 'this artist'}`
              : `Follow ${artistName.trim() || 'this artist'}`
          }
          onClick={event => {
            event.preventDefault();
            event.stopPropagation();
            if (disabled || busy) return;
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
      {slot === 'ready' && confirming ? (
        <div
          className="artist-unfollow-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby={promptId}
          onClick={onCancel}
        >
          <div
            ref={cardRef}
            className="artist-unfollow-card"
            onClick={event => event.stopPropagation()}
          >
            <p id={promptId}>{unfollowPrompt(artistName)}</p>
            <div className="artist-unfollow-actions">
              <button type="button" data-unfollow-confirm="" onClick={onConfirm}>
                Unfollow
              </button>
              <button ref={cancelRef} type="button" data-unfollow-cancel="" onClick={onCancel}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
