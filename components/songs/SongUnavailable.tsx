import Link from 'next/link';
import { BrandDeadEnd } from '@/components/states/BrandDeadEnd';

/**
 * In-page state for a song that exists but is not publicly playable.
 * Ice CTA (`listen-btn-primary`) uses --accent-cta and --radius (12px).
 * The message is stock copy. This component has no title, lyrics, or audio.
 */
export function SongUnavailable({ message }: { message: string }) {
  return (
    <BrandDeadEnd line={message}>
      <Link href="/" className="listen-btn-primary">
        Go to Home
      </Link>
    </BrandDeadEnd>
  );
}
