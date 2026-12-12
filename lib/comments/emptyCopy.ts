/** Shown when the only comment on the target was just removed. */
export const DELETED_ONLY_COMMENT = 'That comment was deleted.';

export const NO_COMMENTS = 'No comments';

/**
 * Empty comment list. Deleting the last live comment is not the same as a
 * target that never had one.
 */
export function commentListEmptyCopy(input: {
  liveVisible: number;
  removedTheOnlyLiveComment: boolean;
}): string | null {
  if (input.liveVisible > 0) return null;
  if (input.removedTheOnlyLiveComment) return DELETED_ONLY_COMMENT;
  return NO_COMMENTS;
}
