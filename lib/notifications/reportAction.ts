/**
 * Web follow and comment writes still go through the client SDK.
 * After a successful write, ask the server to verify that document and
 * create the activity notice. A failure here does not undo the follow or comment.
 */

import { getFreshIdToken } from '@/lib/api/clientAuth';

type TokenUser = { getIdToken: (forceRefresh?: boolean) => Promise<string> };

async function postNotice(
  user: TokenUser,
  path: string,
  body: Record<string, string>
): Promise<void> {
  try {
    const token = await getFreshIdToken(user);
    await fetch(path, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    console.error('[notifications]', error instanceof Error ? error.message : 'failed');
  }
}

export function reportFollowNotice(user: TokenUser, artistId: string): Promise<void> {
  return postNotice(user, '/api/notifications/follow', { artistId });
}

export function reportCommentNotice(user: TokenUser, commentId: string): Promise<void> {
  return postNotice(user, '/api/notifications/comment', { commentId });
}
