import { commentDateTimeTitle, shortRelativeTime } from '@/lib/time/shortRelativeTime';

export function CommentTimestamp({ createdAt, now }: { createdAt: number; now: number }) {
  return (
    <time
      dateTime={new Date(createdAt).toISOString()}
      title={commentDateTimeTitle(createdAt)}
      className="text-xs text-muted-foreground ml-2"
    >
      {shortRelativeTime(createdAt, now)}
    </time>
  );
}
