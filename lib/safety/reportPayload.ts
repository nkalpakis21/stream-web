/**
 * POST /api/reports body. Song and artist use targetId.
 * A song comment uses songId and commentId, and does not send targetId.
 * An artist comment uses artistId and commentId. Same reason ids as iOS.
 */

export const REPORT_REASONS = [
  { id: 'sexual', label: 'Sexual or explicit' },
  { id: 'hate_harassment', label: 'Hate or harassment' },
  { id: 'violence_self_harm', label: 'Violence or self-harm' },
  { id: 'child_safety', label: 'Child safety' },
  { id: 'copyright_impersonation', label: 'Copyright or impersonation' },
  { id: 'spam_scam', label: 'Spam or scam' },
  { id: 'other', label: 'Something else' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['id'];
export type ReportTargetType = 'song' | 'artist' | 'comment';

export const REPORT_NOTE_MAX = 500;

export type ReportPayload = {
  targetType: ReportTargetType;
  reason: ReportReason;
  note?: string;
  targetId?: string;
  songId?: string;
  commentId?: string;
  artistId?: string;
};

export function buildReportPayload(input: {
  targetType: ReportTargetType;
  reason: ReportReason;
  note?: string;
  targetId?: string;
  songId?: string;
  commentId?: string;
  artistId?: string;
}): ReportPayload {
  const note = input.note?.trim().slice(0, REPORT_NOTE_MAX) ?? '';
  if (input.targetType === 'comment') {
    const payload: ReportPayload = {
      targetType: 'comment',
      commentId: input.commentId?.trim() ?? '',
      reason: input.reason,
    };
    const songId = input.songId?.trim() ?? '';
    const artistId = input.artistId?.trim() ?? '';
    if (songId) payload.songId = songId;
    else if (artistId) payload.artistId = artistId;
    if (note) payload.note = note;
    return payload;
  }
  const payload: ReportPayload = {
    targetType: input.targetType,
    targetId: input.targetId?.trim() ?? '',
    reason: input.reason,
  };
  if (note) payload.note = note;
  return payload;
}
