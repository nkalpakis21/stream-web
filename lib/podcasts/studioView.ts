import type { PodcastEpisode } from './model';

export function seriesEpisodeCountLabel(count: number): string {
  const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return n === 1 ? '1 episode' : `${n} episodes`;
}

export function episodesForSeries<T extends Pick<PodcastEpisode, 'seriesId'>>(
  episodes: readonly T[],
  seriesId: string
): T[] {
  return episodes.filter(episode => episode.seriesId === seriesId);
}

export function studioSeriesEpisodeCount(
  seriesId: string,
  episodes: readonly Pick<PodcastEpisode, 'seriesId'>[]
): number {
  return episodesForSeries(episodes, seriesId).length;
}

export function podcastSeriesCoverUrl(
  series: { id: string; coverUrl?: string | null },
  episodes: readonly { seriesId: string; coverUrl?: string | null }[]
): string | null {
  if (series.coverUrl) return series.coverUrl;
  return episodesForSeries(episodes, series.id).find(episode => episode.coverUrl)?.coverUrl ?? null;
}

export function seriesStudioStatus(
  episodes: readonly Pick<PodcastEpisode, 'seriesId' | 'status'>[],
  seriesId: string
): 'generating' | 'failed' | null {
  const rows = episodesForSeries(episodes, seriesId);
  if (rows.some(episode => episode.status === 'generating')) return 'generating';
  if (rows.some(episode => episode.status === 'failed')) return 'failed';
  return null;
}
