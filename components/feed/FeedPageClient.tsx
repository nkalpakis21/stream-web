'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { collection, doc, getDoc, query, where, orderBy, limit, onSnapshot, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { SongCard } from '@/components/songs/SongCard';
import { fetchArtistCardDisplays } from '@/lib/artists/fetchCardDisplay';
import type { ArtistCardDisplay } from '@/lib/artists/cardDisplay';
import type { SongDocument } from '@/types/firestore';
import type { ArtistCoinQuote } from '@/lib/brand/coinStats';
import { InfiniteScrollSentinel } from '@/components/discover/InfiniteScrollSentinel';
import { AuthGateCard } from '@/components/auth/AuthGateCard';
import { SongCardSkeleton, SongCardSkeletonGrid } from '@/components/discover/SongCardSkeleton';
import { FeedCoinRow, FeedCoinRowSkeleton } from '@/components/feed/FeedCoinRow';
import {
  collectLaunchedMints,
  interleaveFeedEntries,
  launchedFollowedCoins,
  type FeedCoinArtist,
  type FeedEntry,
} from '@/lib/feed/coinActivity';
import {
  listenPrimaryClass,
  listenSecondaryClass,
} from '@/components/states/BrandDeadEnd';
import Link from 'next/link';
import { getFreshIdToken } from '@/lib/api/clientAuth';
import { isPubliclyPlayable } from '@/lib/songs/catalogAudio';
import { LIVE_VERSION_READS, mapInPool, nextLiveFeed, noteLiveFeedEpoch, removedSongStays, selectCurrentLiveChanges } from '@/lib/songs/liveFeed';
import { getSongVersions } from '@/lib/services/songs';

interface PaginatedResponse {
  songs: Array<{
    id: string;
    createdAt: number;
    updatedAt: number;
    deletedAt: number | null;
    [key: string]: unknown;
  }>;
  nextCursor: string | null;
  hasMore: boolean;
  artists?: Record<string, ArtistCardDisplay>;
}

export function FeedPageClient() {
  const { user, loading: authLoading } = useAuth();
  const [songs, setSongs] = useState<SongDocument[]>([]);
  const [coinArtists, setCoinArtists] = useState<FeedCoinArtist[]>([]);
  const [artistNames, setArtistNames] = useState<Map<string, string>>(new Map());
  const [artists, setArtists] = useState<Map<string, ArtistCardDisplay>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  
  const currentUserIdRef = useRef<string | null>(null);
  const liveEpoch = useRef(new Map<string, number>());
  const requestIdRef = useRef(0);
  const isLoadingRef = useRef(false);
  const hasLoadedInitialRef = useRef(false);

  // Convert serialized songs back to SongDocument format
  const deserializeSong = useCallback((song: PaginatedResponse['songs'][0]): SongDocument => {
    const { Timestamp } = require('firebase/firestore');
    return {
      ...song,
      createdAt: Timestamp.fromMillis(song.createdAt),
      updatedAt: Timestamp.fromMillis(song.updatedAt),
      deletedAt: song.deletedAt ? Timestamp.fromMillis(song.deletedAt) : null,
    } as SongDocument;
  }, []);

  // Fetch songs from API
  const fetchSongs = useCallback(async (
    cursorParam: string | null,
    isInitial: boolean
  ): Promise<PaginatedResponse | null> => {
    if (!user) return null;

    // Prevent duplicate requests
    if (isLoadingRef.current) {
      return null;
    }

    isLoadingRef.current = true;
    const requestId = ++requestIdRef.current;

    try {
      const params = new URLSearchParams({
        userId: user.uid,
        limit: '20',
        ...(cursorParam && { cursor: cursorParam }),
      });

      const response = await fetch(`/api/feed?${params}`);
      
      // Check if this request is still current
      if (requestId !== requestIdRef.current || currentUserIdRef.current !== user.uid) {
        return null; // Stale request, ignore
      }

      if (!response.ok) {
        throw new Error(`Failed to fetch feed: ${response.statusText}`);
      }

      const data = await response.json();
      return data as PaginatedResponse;
    } catch (err) {
      if (requestId === requestIdRef.current && currentUserIdRef.current === user.uid) {
        throw err;
      }
      return null;
    } finally {
      if (requestId === requestIdRef.current) {
        isLoadingRef.current = false;
      }
    }
  }, [user]);

  const loadFollowedCoins = useCallback(async (userId: string) => {
    try {
      const headers: HeadersInit = {};
      if (user) {
        headers.Authorization = `Bearer ${await getFreshIdToken(user)}`;
      }
      const followedRes = await fetch(
        `/api/artists/followed?userId=${encodeURIComponent(userId)}`,
        { headers, cache: 'no-store' }
      );
      if (!followedRes.ok) {
        return [] as FeedCoinArtist[];
      }
      const followedData = (await followedRes.json()) as {
        artists?: unknown[];
      };
      const artists = Array.isArray(followedData.artists)
        ? followedData.artists
        : [];
      const mints = collectLaunchedMints(artists);
      let quotes: Record<string, ArtistCoinQuote | undefined> = {};
      if (mints.length > 0) {
        const quoteRes = await fetch(
          `/api/coin-quotes?mints=${encodeURIComponent(mints.join(','))}`
        );
        if (quoteRes.ok) {
          const quoteData = (await quoteRes.json()) as {
            quotes?: Record<string, ArtistCoinQuote>;
          };
          quotes = quoteData.quotes || {};
        }
      }
      return launchedFollowedCoins(artists, quotes);
    } catch {
      return [] as FeedCoinArtist[];
    }
  }, [user]);

  // Load initial songs + followed launched-coin rows
  const loadInitial = useCallback(async () => {
    if (!user || hasLoadedInitialRef.current) return;

    currentUserIdRef.current = user.uid;
    setLoading(true);
    setError(null);
    hasLoadedInitialRef.current = true;

    try {
      const [data, coins] = await Promise.all([
        fetchSongs(null, true),
        loadFollowedCoins(user.uid),
      ]);

      if (currentUserIdRef.current !== user.uid) {
        return; // Stale request
      }

      if (currentUserIdRef.current === user.uid) {
        setCoinArtists(coins);
      }

      if (!data) {
        return;
      }

      const deserializedSongs = data.songs.map(s => deserializeSong(s));
      setSongs(deserializedSongs);
      setCursor(data.nextCursor);
      setHasMore(data.hasMore);

      const fromApi = new Map<string, ArtistCardDisplay>();
      Object.values(data.artists || {}).forEach(artist => {
        if (artist?.id && artist.name) fromApi.set(artist.id, artist);
      });
      if (currentUserIdRef.current === user.uid) {
        setArtists(fromApi);
        const names = new Map<string, string>();
        deserializedSongs.forEach(song => {
          const name = fromApi.get(song.artistId)?.name;
          if (name) names.set(song.id, name);
        });
        setArtistNames(names);
      }
    } catch (err) {
      if (currentUserIdRef.current === user.uid) {
        setError(err instanceof Error ? err : new Error('Failed to load feed'));
      }
    } finally {
      if (currentUserIdRef.current === user.uid) {
        setLoading(false);
      }
    }
  }, [user, fetchSongs, deserializeSong, loadFollowedCoins]);

  // Load more songs (pagination)
  const loadMore = useCallback(async () => {
    if (!user || loadingMore || !hasMore || !cursor || isLoadingRef.current) {
      return;
    }

    setLoadingMore(true);
    setError(null);

    try {
      const data = await fetchSongs(cursor, false);
      
      if (!data || currentUserIdRef.current !== user.uid) {
        return; // Stale request
      }

      const deserializedSongs = data.songs.map(s => deserializeSong(s));
      
      // Deduplicate songs
      setSongs(prev => {
        const existingIds = new Set(prev.map(s => s.id));
        const newSongs = deserializedSongs.filter(s => !existingIds.has(s.id));
        return [...prev, ...newSongs];
      });

      setCursor(data.nextCursor);
      setHasMore(data.hasMore);

      const fromApi = new Map<string, ArtistCardDisplay>();
      Object.values(data.artists || {}).forEach(artist => {
        if (artist?.id && artist.name) fromApi.set(artist.id, artist);
      });
      if (currentUserIdRef.current === user.uid) {
        setArtists(prev => new Map([...prev, ...fromApi]));
        setArtistNames(prev => {
          const updated = new Map(prev);
          deserializedSongs.forEach(song => {
            const name = fromApi.get(song.artistId)?.name;
            if (name) updated.set(song.id, name);
          });
          return updated;
        });
      }
    } catch (err) {
      if (currentUserIdRef.current === user.uid) {
        setError(err instanceof Error ? err : new Error('Failed to load more songs'));
      }
    } finally {
      if (currentUserIdRef.current === user.uid) {
        setLoadingMore(false);
      }
    }
  }, [user, cursor, hasMore, loadingMore, fetchSongs, deserializeSong]);

  // Load initial songs on mount
  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // Real-time updates: Listen for new songs from followed artists
  useEffect(() => {
    if (!user) return;

    // Get followed artist IDs (simplified - in production you'd cache this)
    const setupRealtimeListener = async () => {
      try {
        const { getFollowingArtistIds } = await import('@/lib/services/follows');
        const artistIds = await getFollowingArtistIds(user.uid);

        if (artistIds.length === 0) return;

        // Firestore 'in' query limit is 10, so we need to handle multiple queries
        const batches: Array<() => void> = [];
        
        for (let i = 0; i < artistIds.length; i += 10) {
          const batch = artistIds.slice(i, i + 10);
          const q = query(
            collection(db, COLLECTIONS.songs),
            where('artistId', 'in', batch),
            where('isPublic', '==', true),
            where('deletedAt', '==', null),
            orderBy('createdAt', 'desc'),
            limit(10)
          );

          const unsubscribe = onSnapshot(q, snapshot => {
            if (currentUserIdRef.current !== user.uid) return;

            const changes = snapshot.docChanges().map(change => {
              const data = change.doc.data() as SongDocument;
              return {
                type: change.type,
                song: {
                  ...data,
                  createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : data.createdAt,
                  updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : data.updatedAt,
                  deletedAt: data.deletedAt instanceof Timestamp ? data.deletedAt.toMillis() : null,
                },
              };
            });
            if (changes.length === 0) return;

            const epochs = new Map<string, number>();
            for (const change of changes) {
              epochs.set(change.song.id, noteLiveFeedEpoch(liveEpoch.current, change.song.id));
            }
            void (async () => {
              const checked = await mapInPool(changes, LIVE_VERSION_READS, async change => {
                const song = change.song;
                if (change.type === 'removed') {
                  try {
                    const snap = await getDoc(doc(db, COLLECTIONS.songs, song.id));
                    if (!snap.exists()) {
                      return { type: change.type, song, playable: removedSongStays({ exists: false }) };
                    }
                    const data = snap.data() as SongDocument;
                    return {
                      type: change.type,
                      song,
                      playable: removedSongStays({
                        exists: true,
                        deletedAt: data.deletedAt,
                        isPublic: data.isPublic,
                        audioReady: data.audioReady,
                      }),
                    };
                  } catch (error) {
                    console.warn('[FeedPageClient] removed song read failed', song.id, error);
                    return { type: change.type, song, playable: removedSongStays(null) };
                  }
                }
                if (song.deletedAt != null || song.isPublic !== true || song.audioReady === false) {
                  return { type: change.type, song, playable: false };
                }
                if (song.audioReady === true) {
                  return { type: change.type, song, playable: true };
                }
                try {
                  const versions = await getSongVersions(song.id);
                  return { type: change.type, song, playable: isPubliclyPlayable(song, versions) };
                } catch (error) {
                  console.warn('[FeedPageClient] version lookup failed', song.id, error);
                  return { type: change.type, song, playable: true };
                }
              });
              if (currentUserIdRef.current !== user.uid) return;
              const fresh = selectCurrentLiveChanges(
                liveEpoch.current,
                checked.map(change => ({
                  ...change,
                  epoch: epochs.get(change.song.id) ?? -1,
                }))
              );
              if (fresh.length === 0) return;
              const { Timestamp } = require('firebase/firestore');
              const live = fresh.map(change => ({
                type: change.type,
                playable: change.playable,
                song: {
                  ...change.song,
                  createdAt: Timestamp.fromMillis(change.song.createdAt as number),
                  updatedAt: Timestamp.fromMillis(change.song.updatedAt as number),
                  deletedAt: change.song.deletedAt ? Timestamp.fromMillis(change.song.deletedAt as number) : null,
                } as SongDocument,
              }));
              setSongs(prev =>
                nextLiveFeed(prev, live, song =>
                  song.createdAt && typeof song.createdAt.toMillis === 'function'
                    ? song.createdAt.toMillis()
                    : 0
                )
              );
              const arrived = live.filter(change => change.playable && change.type !== 'removed').map(change => change.song);
              if (arrived.length === 0) return;
              fetchArtistCardDisplays(arrived.map(song => song.artistId)).then(displays => {
                if (currentUserIdRef.current !== user.uid) return;
                setArtists(prev => new Map([...prev, ...displays]));
                setArtistNames(prev => {
                  const updated = new Map(prev);
                  arrived.forEach(song => {
                    const name = displays.get(song.artistId)?.name;
                    if (name) updated.set(song.id, name);
                  });
                  return updated;
                });
              });
            })();
          }, (error) => {
            console.error('[FeedPageClient] Real-time listener error:', error);
          });

          batches.push(unsubscribe);
        }

        return () => {
          batches.forEach(unsubscribe => unsubscribe());
        };
      } catch (error) {
        console.error('[FeedPageClient] Failed to setup real-time listener:', error);
      }
    };

    const cleanup = setupRealtimeListener();
    return () => {
      cleanup.then(fn => fn && fn());
    };
  }, [user, songs]);

  if (authLoading) {
    return (
      <SongCardSkeletonGrid
        count={12}
        className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
      />
    );
  }

  if (!user) {
    return (
      <AuthGateCard
        headline="Sign in to view your feed"
        why="See new music and coins from artists you follow."
        returnTo="/feed"
      />
    );
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <FeedCoinRowSkeleton />
          <FeedCoinRowSkeleton />
        </div>
        <SongCardSkeletonGrid
          count={12}
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-16 text-center">
        <p className="text-red-500 mb-4">{error.message}</p>
        <button
          onClick={() => {
            hasLoadedInitialRef.current = false;
            loadInitial();
          }}
          className="px-4 py-2 bg-accent-cta text-accent-ink rounded-xl hover:bg-accent-cta/90 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  if (songs.length === 0 && coinArtists.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">
          Nothing from artists you follow yet
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/discover" className={listenPrimaryClass}>
            Discover
          </Link>
          <Link href="/artists" className={listenSecondaryClass}>
            Artists
          </Link>
        </div>
      </div>
    );
  }

  const entries = interleaveFeedEntries(songs, coinArtists);

  return (
    <div>
      <FeedStream entries={entries} artistNames={artistNames} artists={artists} />

      {hasMore && !loadingMore && (
        <InfiniteScrollSentinel
          onIntersect={loadMore}
          enabled={!loading && !loadingMore}
        />
      )}

      {loadingMore && (
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <SongCardSkeleton key={`more-${i}`} />
          ))}
        </div>
      )}
    </div>
  );
}

function FeedStream({
  entries,
  artistNames,
  artists,
}: {
  entries: FeedEntry[];
  artistNames: Map<string, string>;
  artists: Map<string, ArtistCardDisplay>;
}) {
  const blocks: Array<
    | { type: 'coin'; artist: FeedCoinArtist }
    | { type: 'songs'; songs: SongDocument[] }
  > = [];

  for (const entry of entries) {
    if (entry.kind === 'coin') {
      blocks.push({ type: 'coin', artist: entry.artist });
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last && last.type === 'songs') {
      last.songs.push(entry.song);
    } else {
      blocks.push({ type: 'songs', songs: [entry.song] });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {blocks.map(block => {
        if (block.type === 'coin') {
          return (
            <FeedCoinRow
              key={`coin:${block.artist.id}`}
              artistId={block.artist.id}
              name={block.artist.name}
              avatarURL={block.artist.avatarURL}
              quote={block.artist.quote}
              buyUrl={block.artist.buyUrl}
            />
          );
        }
        return (
          <div
            key={`songs:${block.songs[0]?.id ?? 'none'}`}
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4"
          >
            {block.songs.map(song => (
              <SongCard
                key={song.id}
                song={song}
                artistName={artistNames.get(song.id)}
                artist={artists.get(song.artistId) ?? null}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}
