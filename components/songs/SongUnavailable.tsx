import Link from 'next/link';
import { LogoIcon } from '@/components/branding/LogoIcon';

/**
 * In-page state for a song that exists but is not publicly playable.
 * Ice CTA (`listen-btn-primary`) uses --accent-cta and --radius (12px).
 * The message is stock copy. This component has no title, lyrics, or audio.
 */
export function SongUnavailable({ message }: { message: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 py-16 text-center">
      <LogoIcon size={48} />
      <h1 className="listen-h1 song-unavailable-title mt-6 max-w-full text-balance">{message}</h1>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/" className="listen-btn-primary">
          Go to Home
        </Link>
      </div>
    </div>
  );
}
