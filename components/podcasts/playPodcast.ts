import type { PodcastEpisode } from '@/lib/podcasts/model';
import { hostsSubtitle } from '@/lib/podcasts/model';
import { PLAY_EPISODE_FAILED } from '@/lib/podcasts/copy';
import { reportPodcastFunnel } from '@/lib/podcasts/client';
import type { NowPlaying } from '@/components/songs/SongPlayerProvider';

export function episodeToNowPlaying(episode: PodcastEpisode): NowPlaying | null {
  if (!episode.audioUrl) return null;
  return {
    songId: episode.id,
    episodeId: episode.id,
    seriesId: episode.seriesId,
    mediaType: 'podcast',
    songTitle: episode.title,
    artistName: `${episode.seriesTitle || hostsSubtitle(episode.hostNames)} · ${formatDur(episode.durationSec)}`,
    albumCoverUrl: episode.coverUrl,
    coverPosterUrl: episode.coverUrl,
    audioUrl: episode.audioUrl,
    durationSec: episode.durationSec,
  };
}

function formatDur(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, '0')}`;
}

export function playPodcastEpisode(
  play: (song: NowPlaying) => void,
  episode: PodcastEpisode,
  source: string
): void {
  const track = episodeToNowPlaying(episode);
  if (!track) {
    window.alert(PLAY_EPISODE_FAILED);
    return;
  }
  play(track);
  reportPodcastFunnel('podcast_play_started', {
    episodeId: episode.id,
    seriesId: episode.seriesId,
    source,
  });
  void fetch(`/api/podcasts/episodes/${episode.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playCount: 'increment' }),
  }).catch(() => undefined);
}
