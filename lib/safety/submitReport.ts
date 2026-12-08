import { REPORT_FAILED_COPY, reportFailureCopy } from '@/lib/comments/visibility';
import { webPlatformHeaders } from '@/lib/funnel/platform';
import {
  buildReportPayload,
  type ReportPayload,
  type ReportReason,
} from '@/lib/safety/reportPayload';

export class ReportSubmitError extends Error {
  status: number;

  constructor(status: number) {
    super(reportFailureCopy(status));
    this.name = 'ReportSubmitError';
    this.status = status;
  }
}

export async function submitCommentReport(
  token: string,
  input: {
    reason: ReportReason;
    note?: string;
    commentId: string;
    songId?: string;
    artistId?: string;
  },
  signal?: AbortSignal
): Promise<{ id: string }> {
  if (!token) throw new Error(REPORT_FAILED_COPY);
  const payload: ReportPayload = buildReportPayload({
    targetType: 'comment',
    reason: input.reason,
    note: input.note,
    commentId: input.commentId,
    songId: input.songId,
    artistId: input.artistId,
  });
  if (!payload.commentId || (!payload.songId && !payload.artistId)) {
    throw new Error(REPORT_FAILED_COPY);
  }
  const response = await fetch('/api/reports', {
    method: 'POST',
    headers: webPlatformHeaders({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify(payload),
    signal,
  });
  if (!response.ok) throw new ReportSubmitError(response.status);
  let data: { id?: unknown };
  try {
    data = (await response.json()) as { id?: unknown };
  } catch {
    throw new Error(REPORT_FAILED_COPY);
  }
  if (typeof data.id !== 'string' || !data.id) throw new Error(REPORT_FAILED_COPY);
  return { id: data.id };
}
