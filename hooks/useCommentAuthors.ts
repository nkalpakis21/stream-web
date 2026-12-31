'use client';

import { useEffect, useState } from 'react';
import { commentAuthorName, publicCommentPhoto } from '@/lib/comments/author';

export type CommentAuthorFace = {
  displayName: string | null;
  photoURL: string | null;
};

/**
 * Live comment faces. `/api/chat/authors` reads the public user doc and,
 * when that doc has no name, the Firebase Auth display name. It never
 * returns an email.
 */
export function useCommentAuthors(userIds: (string | null | undefined)[]): {
  authors: Record<string, CommentAuthorFace>;
  loading: boolean;
} {
  const key = Array.from(new Set(userIds.filter((id): id is string => !!id))).join(',');
  const [authors, setAuthors] = useState<Record<string, CommentAuthorFace>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const ids = key ? key.split(',') : [];
    if (ids.length === 0) {
      setAuthors({});
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const next: Record<string, CommentAuthorFace> = {};
      for (let index = 0; index < ids.length; index += 40) {
        const slice = ids.slice(index, index + 40);
        try {
          const response = await fetch(`/api/chat/authors?ids=${encodeURIComponent(slice.join(','))}`);
          const body = (await response.json().catch(() => ({}))) as {
            authors?: Record<string, { displayName?: string | null; handle?: string | null; photoURL?: string | null }>;
          };
          for (const id of slice) {
            const face = body.authors?.[id];
            const raw = face?.displayName?.trim() || face?.handle?.trim() || '';
            const name = commentAuthorName(raw);
            next[id] = {
              displayName: name === 'Listener' ? null : name,
              photoURL: publicCommentPhoto(face?.photoURL),
            };
          }
        } catch {
          for (const id of slice) next[id] = { displayName: null, photoURL: null };
        }
      }
      if (!cancelled) {
        setAuthors(next);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key]);

  return { authors, loading };
}
