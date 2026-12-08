/**
 * Client-side comment visibility. Matches the iOS comments sheet:
 * a reported comment id is hidden for this viewer, and a blocked author
 * is hidden. Reported ids live in local storage, not Firestore.
 * Blocks live on `blocks/{uid}.blockedUids`.
 */

export const REPORTED_COMMENTS_MAX = 500;
export const COMMENT_BLOCK_BODY = "You won't see their comments.";
export const REPORT_THANKS = "Thanks. We'll review this within 24 hours.";
export const REPORT_FAILED_COPY = "Couldn't send that report. Try again.";
export const REPORT_RATE_LIMIT_COPY = "You've sent a lot of reports. Try again in a bit.";
export const BLOCK_FAILED_COPY = "Couldn't block. Try again.";
export const STILL_BLOCKING_COPY = 'Still blocking…';
export const REPORT_COMMENT_TITLE = 'Report this comment';
export const REPORT_SUBMIT_LABEL = 'Submit report';
export const REPORT_SENDING_LABEL = 'Sending…';
export const REPORT_NOTE_PLACEHOLDER = 'Add details (optional)';

export type VisibilityComment = {
  id: string;
  authorId?: string | null;
  deleted?: boolean;
};

export type SafetyAction =
  | 'dismiss'
  | 'open-menu'
  | 'choose-reason'
  | 'edit-note'
  | 'submit-report'
  | 'confirm-block'
  | 'report-failed'
  | 'block-failed';

/** Report and block errors clear on the next action or dismiss. */
export function safetyErrorAfter(action: SafetyAction): string | null {
  if (action === 'report-failed') return REPORT_FAILED_COPY;
  if (action === 'block-failed') return BLOCK_FAILED_COPY;
  return null;
}

/** A 429 from POST /api/reports. Every other failure uses the generic copy. */
export function reportFailureCopy(status: number | undefined): string {
  return status === 429 ? REPORT_RATE_LIMIT_COPY : REPORT_FAILED_COPY;
}

export function blockConfirmCopy(name: string | null | undefined): string {
  const who = name?.trim() || 'this person';
  return `Block ${who}? ${COMMENT_BLOCK_BODY}`;
}

/**
 * After the reported comment has left the DOM, pick a ••• that is still
 * rendered. `beforeIds` is the button order before the hide. `afterIds` is
 * the order after it. Replies that disappeared with the parent are skipped.
 * Next remaining button after that position, then the previous one, then
 * the comments heading.
 */
export function commentFocusAfterHide(
  hiddenId: string,
  beforeIds: readonly string[],
  afterIds: readonly string[]
): { commentId: string } | { container: true } {
  const still = new Set(afterIds);
  const index = beforeIds.indexOf(hiddenId);
  if (index >= 0) {
    for (let i = index + 1; i < beforeIds.length; i += 1) {
      const id = beforeIds[i];
      if (id !== hiddenId && still.has(id)) return { commentId: id };
    }
    for (let i = index - 1; i >= 0; i -= 1) {
      const id = beforeIds[i];
      if (id !== hiddenId && still.has(id)) return { commentId: id };
    }
  }
  const other = afterIds.find(id => id !== hiddenId);
  if (other) return { commentId: other };
  return { container: true };
}

export function commentMoreOptionsLabel(name: string | null | undefined): string {
  const who = name?.trim();
  if (!who) return 'More options';
  return `More options for comment by ${who}`;
}

/**
 * Signed-out viewers see the menu on every live comment. Report and block
 * then go to sign-in, matching iOS. Signed-in viewers do not see it on
 * their own comments; those keep edit and delete.
 */
export function commentMenuShowsModeration(
  viewerId: string | null | undefined,
  authorId: string | null | undefined,
  deleted: boolean
): boolean {
  if (deleted) return false;
  if (!viewerId) return true;
  if (!authorId) return false;
  return viewerId !== authorId;
}

export function isHiddenComment(
  comment: VisibilityComment,
  blocked: ReadonlySet<string>,
  reported: ReadonlySet<string>
): boolean {
  if (reported.has(comment.id)) return true;
  if (comment.deleted) return false;
  return Boolean(comment.authorId) && blocked.has(comment.authorId ?? '');
}

/**
 * Hide a reported or blocked parent, including its replies.
 * A deleted parent stays while replies are still loading, or while a
 * visible reply remains. A deleted parent with nothing left to show is dropped.
 */
export function visibleThread<T extends VisibilityComment>(
  comment: T,
  replies: readonly T[],
  repliesLoaded: boolean,
  blocked: ReadonlySet<string>,
  reported: ReadonlySet<string>,
  replyCount: number | null = null
): { comment: T; replies: T[] } | null {
  if (reported.has(comment.id)) return null;
  if (!comment.deleted && comment.authorId && blocked.has(comment.authorId)) return null;
  const visibleReplies = replies.filter(reply => !isHiddenComment(reply, blocked, reported));
  if (comment.deleted) {
    const pending = !repliesLoaded && replyCount != null && replyCount > 0;
    if (!pending && visibleReplies.length === 0) return null;
  }
  return { comment, replies: visibleReplies };
}

export function reportedCommentsStorageKey(uid: string): string {
  return `streamstar.reportedComments.${uid}`;
}

export function readReportedCommentIds(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const ids: string[] = [];
    for (const id of parsed) {
      if (typeof id === 'string' && id.length > 0 && !ids.includes(id)) ids.push(id);
    }
    return ids.slice(0, REPORTED_COMMENTS_MAX);
  } catch {
    return [];
  }
}

export function writeReportedCommentIds(ids: readonly string[]): string {
  const next: string[] = [];
  for (const id of ids) {
    if (typeof id === 'string' && id.length > 0 && !next.includes(id)) next.push(id);
  }
  return JSON.stringify(next.slice(-REPORTED_COMMENTS_MAX));
}

export function rememberReportedComment(current: readonly string[], commentId: string): string[] {
  if (!commentId || current.includes(commentId)) return [...current];
  return [...current, commentId].slice(-REPORTED_COMMENTS_MAX);
}

export function loadReportedCommentIds(storage: Pick<Storage, 'getItem'>, uid: string): string[] {
  if (!uid) return [];
  try {
    return readReportedCommentIds(storage.getItem(reportedCommentsStorageKey(uid)));
  } catch {
    return [];
  }
}

export function saveReportedCommentIds(
  storage: Pick<Storage, 'setItem'>,
  uid: string,
  ids: readonly string[]
): void {
  if (!uid) return;
  try {
    storage.setItem(reportedCommentsStorageKey(uid), writeReportedCommentIds(ids));
  } catch {
    // The in-memory hide still applies for this session.
  }
}
