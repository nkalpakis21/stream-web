'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { SoundWaveLoader } from '@/components/ui/SoundWaveLoader';
import { useSongPlayer } from '@/components/songs/SongPlayerProvider';
import {
  AUTO_TITLE_PLACEHOLDER,
  CONVERSATION_MODE_LABEL,
  GENERATE_EPISODE_CTA,
  GENERATE_FAILED,
  GENERATE_RETRY,
  GENERATING_EPISODE,
  GENERATING_EPISODE_HINT,
  NEW_EPISODE_CTA,
  SOLO_MODE_LABEL,
  STUDIO_BACK_TO_SERIES,
  STUDIO_PODCASTS_EMPTY_BODY,
  STUDIO_PODCASTS_EMPTY_TITLE,
  STUDIO_SERIES_EMPTY_BODY,
  STUDIO_SERIES_EMPTY_TITLE,
  STUDIO_SERIES_MISSING,
  TOPIC_PLACEHOLDER,
} from '@/lib/podcasts/copy';
import {
  CONVERSATION_FORMATS,
  FORMAT_LABELS,
  LENGTH_LABELS,
  PODCAST_TOPIC_MAX,
  SOLO_FORMATS,
  formatDurationBadge,
  type LengthPreset,
  type PodcastEpisode,
  type PodcastFormat,
  type PodcastSeries,
  type SpeakerMode,
} from '@/lib/podcasts/model';
import { PODCAST_VOICES, defaultVoiceIds } from '@/lib/podcasts/voices';
import {
  createPodcastSeries,
  deletePodcastEpisode,
  deletePodcastSeries,
  fetchPodcastStudio,
  generatePodcastEpisode,
  retryPodcastEpisode,
} from '@/lib/podcasts/client';
import {
  episodesForSeries,
  seriesEpisodeCountLabel,
  seriesStudioStatus,
  studioSeriesEpisodeCount,
} from '@/lib/podcasts/studioView';
import { playPodcastEpisode } from '@/components/podcasts/playPodcast';
import '@/components/podcasts/podcasts.css';

export function PodcastsTab() {
  const { user } = useAuth();
  const { play } = useSongPlayer();
  const [series, setSeries] = useState<PodcastSeries[]>([]);
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [creating, setCreating] = useState(false);
  const [openSeriesId, setOpenSeriesId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [seriesId, setSeriesId] = useState('');
  const [newSeriesTitle, setNewSeriesTitle] = useState('');
  const [speakerMode, setSpeakerMode] = useState<SpeakerMode>('solo');
  const [hostNames, setHostNames] = useState<string[]>(['Host']);
  const [voiceIds, setVoiceIds] = useState<string[]>(['Kore']);
  const [topic, setTopic] = useState('');
  const [format, setFormat] = useState<PodcastFormat>('monologue');
  const [lengthPreset, setLengthPreset] = useState<LengthPreset>('3min');
  const [title, setTitle] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    const data = await fetchPodcastStudio(user);
    setSeries(data.series);
    setEpisodes(data.episodes);
    if (!seriesId && data.series[0]) setSeriesId(data.series[0].id);
  }, [user, seriesId]);

  useEffect(() => {
    void load().catch(err => setError(err instanceof Error ? err.message : 'Could not load podcasts'));
  }, [load]);

  useEffect(() => {
    if (!episodes.some(episode => episode.status === 'generating')) return;
    const timer = window.setInterval(() => {
      void load().catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [episodes, load]);

  const formats = speakerMode === 'solo' ? SOLO_FORMATS : CONVERSATION_FORMATS;

  const openSeries = useMemo(
    () => series.find(item => item.id === openSeriesId) ?? null,
    [openSeriesId, series]
  );
  const seriesEpisodes = useMemo(
    () => (openSeriesId ? episodesForSeries(episodes, openSeriesId) : []),
    [episodes, openSeriesId]
  );

  if (!user) return null;

  const empty = series.length === 0 && episodes.length === 0 && !creating;
  const seriesMissing = Boolean(openSeriesId) && !openSeries;
  const seriesEmpty = Boolean(openSeries) && seriesEpisodes.length === 0 && !creating;

  const openCreate = () => {
    if (openSeries) setSeriesId(openSeries.id);
    setCreating(true);
  };

  return (
    <div className="pod-studio">
      {openSeriesId ? (
        <div className="pod-series-head">
          <button
            type="button"
            className="pod-back"
            onClick={() => {
              setOpenSeriesId('');
              setCreating(false);
              setError(null);
            }}
          >
            <ChevronLeft size={16} aria-hidden />
            {STUDIO_BACK_TO_SERIES}
          </button>
          <p className="pod-kicker">Studio</p>
          <h2 className="pod-series-title">{openSeries?.title || 'Series'}</h2>
          {openSeries ? (
            <p className="pod-sub">{seriesEpisodeCountLabel(studioSeriesEpisodeCount(openSeries.id, episodes))}</p>
          ) : null}
        </div>
      ) : (
        <p className="pod-kicker">Studio</p>
      )}

      {!openSeriesId && empty ? (
        <div className="pod-empty">
          <h2>{STUDIO_PODCASTS_EMPTY_TITLE}</h2>
          <p>{STUDIO_PODCASTS_EMPTY_BODY}</p>
        </div>
      ) : null}

      {seriesEmpty ? (
        <div className="pod-empty">
          <h2>{STUDIO_SERIES_EMPTY_TITLE}</h2>
          <p>{STUDIO_SERIES_EMPTY_BODY}</p>
        </div>
      ) : null}

      {seriesMissing ? <p className="pod-sub">{STUDIO_SERIES_MISSING}</p> : null}

      {creating || seriesMissing ? null : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="listen-btn-primary" style={{ height: 48, borderRadius: 12 }} onClick={openCreate}>
            {NEW_EPISODE_CTA}
          </button>
        </div>
      )}

      {creating ? (
        <form
          className="pod-form"
          onSubmit={async event => {
            event.preventDefault();
            setError(null);
            try {
              let nextSeriesId = seriesId;
              if (!nextSeriesId) {
                const created = await createPodcastSeries(user, {
                  title: newSeriesTitle,
                  defaultSpeakerMode: speakerMode,
                  defaultHostNames: hostNames,
                  defaultVoiceIds: voiceIds,
                });
                nextSeriesId = created.id;
              }
              await generatePodcastEpisode(user, {
                seriesId: nextSeriesId,
                title,
                topicPrompt: topic,
                speakerMode,
                hostNames,
                voiceIds,
                format,
                lengthPreset,
              });
              setCreating(false);
              setTopic('');
              setTitle('');
              await load();
            } catch (err) {
              setError(err instanceof Error ? err.message : GENERATE_FAILED);
            }
          }}
        >
          <div className="pod-form-head">
            <h2 className="pod-form-title">{NEW_EPISODE_CTA}</h2>
            <button
              type="button"
              className="pod-form-cancel"
              onClick={() => {
                setCreating(false);
                setError(null);
              }}
            >
              Cancel
            </button>
          </div>
          {series.length > 0 ? (
            <label>
              Series
              <select className="pod-select" value={seriesId} onChange={e => setSeriesId(e.target.value)}>
                <option value="">Create a new series</option>
                {series.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Series
              <input
                className="pod-input"
                placeholder="Series title"
                value={newSeriesTitle}
                onChange={e => setNewSeriesTitle(e.target.value)}
                required
              />
            </label>
          )}
          {series.length > 0 && !seriesId ? (
            <input
              className="pod-input"
              placeholder="Series title"
              value={newSeriesTitle}
              onChange={e => setNewSeriesTitle(e.target.value)}
              required
            />
          ) : null}

          <div className="pod-seg">
            <button
              type="button"
              className={speakerMode === 'solo' ? 'is-on' : ''}
              onClick={() => {
                setSpeakerMode('solo');
                setHostNames([hostNames[0] || 'Host']);
                setVoiceIds(defaultVoiceIds('solo'));
                setFormat('monologue');
              }}
            >
              {SOLO_MODE_LABEL}
            </button>
            <button
              type="button"
              className={speakerMode === 'conversation' ? 'is-on' : ''}
              onClick={() => {
                setSpeakerMode('conversation');
                setHostNames([hostNames[0] || 'Host', hostNames[1] || 'Guest']);
                setVoiceIds(defaultVoiceIds('conversation'));
                setFormat('banter');
              }}
            >
              {CONVERSATION_MODE_LABEL}
            </button>
          </div>

          {hostNames.map((name, index) => (
            <input
              key={index}
              className="pod-input"
              value={name}
              onChange={e => {
                const next = [...hostNames];
                next[index] = e.target.value;
                setHostNames(next);
              }}
              placeholder={index === 0 ? 'Host name' : 'Second host name'}
            />
          ))}

          {voiceIds.map((voice, index) => (
            <select
              key={index}
              className="pod-select"
              value={voice}
              onChange={e => {
                const next = [...voiceIds];
                next[index] = e.target.value;
                setVoiceIds(next);
              }}
            >
              {PODCAST_VOICES.map(item => (
                <option key={item.id} value={item.id}>
                  {item.label} · {item.blurb}
                </option>
              ))}
            </select>
          ))}

          <textarea
            className="pod-textarea"
            maxLength={PODCAST_TOPIC_MAX}
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder={TOPIC_PLACEHOLDER}
            required
          />
          <div className="pod-counter">
            {topic.length} / {PODCAST_TOPIC_MAX}
          </div>

          <div className="pod-tiles">
            {formats.map(item => (
              <button
                key={item}
                type="button"
                className={`pod-tile ${format === item ? 'is-on' : ''}`}
                aria-pressed={format === item}
                onClick={() => setFormat(item)}
              >
                {FORMAT_LABELS[item]}
              </button>
            ))}
          </div>

          <div className="pod-seg">
            {(['3min', '5min'] as LengthPreset[]).map(item => (
              <button
                key={item}
                type="button"
                className={`pod-tile ${lengthPreset === item ? 'is-on' : ''}`}
                aria-pressed={lengthPreset === item}
                onClick={() => setLengthPreset(item)}
              >
                {LENGTH_LABELS[item]}
              </button>
            ))}
          </div>

          <input
            className="pod-input"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder={AUTO_TITLE_PLACEHOLDER}
          />

          <button type="submit" className="pod-generate">
            <Sparkles size={18} aria-hidden />
            {GENERATE_EPISODE_CTA}
          </button>
        </form>
      ) : null}

      {error ? <p style={{ color: '#FF4D6A' }}>{error}</p> : null}

      {creating || openSeriesId
        ? null
        : series.map(item => {
            const status = seriesStudioStatus(episodes, item.id);
            return (
              <div key={item.id} className="pod-row">
                <button
                  type="button"
                  className="pod-series-open"
                  aria-label={`Open ${item.title}`}
                  onClick={() => setOpenSeriesId(item.id)}
                >
                  <div className="pod-series-copy">
                    <strong>{item.title}</strong>
                    <p className="pod-sub">{seriesEpisodeCountLabel(studioSeriesEpisodeCount(item.id, episodes))}</p>
                    {status === 'generating' ? (
                      <p className="pod-series-status is-generating">{GENERATING_EPISODE}</p>
                    ) : null}
                    {status === 'failed' ? (
                      <p className="pod-series-status is-failed">{GENERATE_FAILED}</p>
                    ) : null}
                  </div>
                  <ChevronRight className="pod-chevron" size={16} aria-hidden />
                </button>
                <button
                  type="button"
                  className="pod-skip"
                  onClick={async event => {
                    event.stopPropagation();
                    await deletePodcastSeries(user, item.id);
                    if (openSeriesId === item.id) setOpenSeriesId('');
                    await load();
                  }}
                >
                  Delete
                </button>
              </div>
            );
          })}

      {creating || !openSeriesId
        ? null
        : seriesEpisodes.map(episode => {
            if (episode.status === 'generating') {
              return (
                <div key={episode.id} className="pod-generating">
                  <SoundWaveLoader />
                  <div>
                    <strong>{GENERATING_EPISODE}</strong>
                    <p className="pod-sub">{GENERATING_EPISODE_HINT}</p>
                  </div>
                </div>
              );
            }
            if (episode.status === 'failed') {
              return (
                <div key={episode.id} className="pod-failed">
                  <p>{GENERATE_FAILED}</p>
                  <button
                    type="button"
                    className="pod-skip"
                    style={{ minHeight: 44 }}
                    onClick={async () => {
                      await retryPodcastEpisode(user, episode.id);
                      await load();
                    }}
                  >
                    {GENERATE_RETRY}
                  </button>
                </div>
              );
            }
            return (
              <div key={episode.id} className="pod-row">
                <div style={{ flex: 1 }}>
                  <strong>{episode.title}</strong>
                  <p className="pod-sub">{formatDurationBadge(episode.durationSec)}</p>
                </div>
                <button type="button" className="pod-row-play" aria-label={`Play ${episode.title}`} onClick={() => playPodcastEpisode(play, episode, 'studio')}>
                  Play
                </button>
                <button
                  type="button"
                  className="pod-skip"
                  onClick={async () => {
                    await deletePodcastEpisode(user, episode.id);
                    await load();
                  }}
                >
                  Delete
                </button>
              </div>
            );
          })}
    </div>
  );
}
