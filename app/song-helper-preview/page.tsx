import { notFound } from 'next/navigation';
import { songHelperFallbackOn } from '@/lib/songHelper/flags';
import { SongHelperPreview } from './SongHelperPreview';

export const dynamic = 'force-dynamic';

export default function SongHelperPreviewPage() {
  if (!songHelperFallbackOn()) notFound();
  return <SongHelperPreview />;
}
