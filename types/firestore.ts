import { Timestamp } from 'firebase/firestore';

/**
 * Firestore Schema Types
 * 
 * All timestamps use Firestore Timestamp type.
 * All IDs are immutable strings.
 * All versions are immutable and reference their parent.
 */

// ============================================================================
// User
// ============================================================================

export interface UserDocument {
  id: string; // Firestore document ID
  displayName: string | null;
  photoURL: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  deletedAt: Timestamp | null; // Soft delete
  /**
   * Set by the signed-in user when they accept the terms.
   * termsVersion is TERMS_VERSION from lib/brand/site.ts.
   */
  termsAcceptedAt?: Timestamp;
  termsVersion?: string;
}

/**
 * blocks/{uid}. Readable and writable only by that user.
 * blockedUids is a list of at most BLOCKED_UIDS_MAX (500) entries.
 * The client hides those users' songs and artists.
 */
export interface BlockListDocument {
  blockedUids: string[];
  updatedAt: Timestamp;
}

/**
 * Owner-only. Stored at users/{uid}/private/profile.
 * email and solanaWalletAddress are not on the public user document.
 */
export interface UserPrivateProfile {
  email?: string;
  /** Linked Solana wallet address (base58). Set when the user connects and links a wallet. */
  solanaWalletAddress?: string | null;
  /**
   * Server timestamp written by Admin link-wallet. Strip uses it to keep this
   * wallet when the public doc still has an older copy.
   */
  walletUpdatedAt?: Timestamp;
}

// ============================================================================
// AI Artist
// ============================================================================

export interface StyleDNA {
  genres: string[]; // e.g., ["jazz", "cyberpunk", "electronic"]
  moods: string[]; // e.g., ["melancholic", "energetic", "dreamy"]
  tempoRange: {
    min: number; // BPM
    max: number; // BPM
  };
  influences: string[]; // e.g., ["Miles Davis", "Daft Punk"]
}

/**
 * Optional artist-level pump.fun coin. All fields are nullable: an artist
 * can exist with no token. Absent/undefined on older documents is equivalent
 * to an unlaunched coin.
 */
export interface PumpFunCoin {
  mint: string | null;
  url: string | null;
  symbol: string | null;
  launchedAt: Timestamp | null;
  creatorWallet: string | null;
  /**
   * Server-owned. Admin sets this after the bonding-curve creator matches
   * coinMints.creatorWallet for this owner's create-tx binding. Absent until
   * then. Clients cannot write it.
   */
  verifiedAt?: Timestamp | null;
}

export function emptyPumpFunCoin(): PumpFunCoin {
  return {
    mint: null,
    url: null,
    symbol: null,
    launchedAt: null,
    creatorWallet: null,
  };
}

/**
 * Public (non-secret) X connection state for an artist.
 * Access/refresh tokens are NOT stored here — see artistXAuth (Admin SDK only).
 */
export type XConnectionStatus = 'disconnected' | 'connected' | 'paused';

export interface XPostLogEntry {
  tweetId: string;
  url: string;
  songId: string;
  songTitle: string;
  text: string;
  createdAt: Timestamp;
}

/** Soonest cap-deferred song. Shown on the owner auto-post row. */
export interface XPendingDeferred {
  songId: string;
  title: string;
  notBeforeMs: number;
}

/**
 * In-flight post slot. Counted toward the cap until the post lands or it expires.
 * Server-only. Not part of the client create shape.
 */
export interface XPostReservation {
  songId: string;
  atMs: number;
}

export interface XConnectionPublic {
  status: XConnectionStatus;
  /** X handle without @. Null until OAuth completes. */
  username: string | null;
  /** X numeric user id. */
  userId: string | null;
  connectedAt: Timestamp | null;
  pausedAt: Timestamp | null;
  /** Human-readable reason posting was paused (auth, spam, rate limit). */
  lastError: string | null;
  lastErrorAt: Timestamp | null;
  /** Set once after a successful name/bio/avatar sync on connect. */
  profileSyncedAt: Timestamp | null;
  /** Last ~20 post bodies so we do not repeat copy. */
  recentPostTexts: string[];
  /** Activity log of posts we made (newest first, capped). */
  posts: XPostLogEntry[];
  /**
   * Owner opt-in for song-live posts. Absent on connections made before the
   * flag. `resolveAutoPost` treats status `connected` with no field as on.
   * New connects write false. Not part of the client create shape.
   */
  autoPost?: boolean;
  /**
   * Server time of the last switch-on, or the migration stamp for a
   * grandfathered connection. Songs ready earlier are never posted.
   */
  autoPostEnabledAt?: Timestamp | null;
  /** Milliseconds of the latest successful post. */
  lastPostedAt?: number | null;
  /** When the next deferred song may post. Null when nothing is waiting. */
  nextPostAtMs?: number | null;
  /** Soonest deferred song for the owner status line. */
  pendingDeferred?: XPendingDeferred | null;
  /**
   * Title of the last song dropped because it missed the 24h post window.
   * Cleared on the next successful post.
   */
  lastSkippedTitle?: string | null;
  lastSkippedAtMs?: number | null;
  /** Short-lived claim slots so two songs cannot pass the cap together. */
  reservations?: XPostReservation[];
}

export function emptyXConnection(): XConnectionPublic {
  return {
    status: 'disconnected',
    username: null,
    userId: null,
    connectedAt: null,
    pausedAt: null,
    lastError: null,
    lastErrorAt: null,
    profileSyncedAt: null,
    recentPostTexts: [],
    posts: [],
  };
}

export interface AIArtistDocument {
  id: string;
  ownerId: string; // User ID
  name: string;
  nameLowercase: string; // Lowercase version for case-insensitive uniqueness checks
  avatarURL: string | null;
  styleDNA: StyleDNA;
  lore: string; // Bio/backstory
  /**
   * Locked vocal/style identity sent to MusicGPT as `music_style` on every song.
   * MusicGPT MusicAI has no persistent voice_id/clone on our endpoint; this text
   * is the consistency lock until that exists. Optional for older artists.
   */
  vocalIdentity?: string | null;
  /**
   * Curated Streamstar voice slug. Set at artist create. The owner can change
   * it later. Not a MusicGPT voice id. Absent on older artists.
   */
  voiceSlug?: string | null;
  isPublic: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  deletedAt: Timestamp | null;
  currentVersionId: string; // Latest version ID
  /**
   * Artist-level pump.fun coin. Null/empty when the artist was created
   * without launching a coin (the default).
   */
  pumpFun?: PumpFunCoin | null;
  /**
   * `{id}` of Storage object `c/{id}.json`. Artist document root, not inside
   * pumpFun. Account deletion reads `artist.coinMetadataId` here. Written by
   * the launch-confirm route after Storage `uploadedBy` matches this user.
   */
  coinMetadataId?: string | null;
  /**
   * Admin-bucket object path of the coin image, or null when that image is
   * not in our bucket. Artist document root. Never a client-supplied path.
   */
  coinImagePath?: string | null;
  /**
   * Server timestamp written by scripts/mark-legacy-mints.ts when absent.
   * A later run of that script leaves an existing value unchanged.
   * The mint cron skips an artist that has this set. Clients cannot write it.
   */
  mintSweepExemptAt?: Timestamp | null;
  /**
   * Server timestamp written the first time the mint cron sees pumpFun.mint
   * on an artist that is not exempt. The 30-minute unbound clear uses this,
   * not createdAt. Clients cannot write it.
   */
  mintFirstSeenAt?: Timestamp | null;
  /**
   * Optional public X account for this artist. Absent/undefined on older
   * documents is equivalent to disconnected. Tokens are never stored here.
   */
  x?: XConnectionPublic | null;
}

export interface AIArtistVersionDocument {
  id: string;
  artistId: string; // Parent artist ID
  versionNumber: number; // Incremental version
  name: string;
  avatarURL: string | null;
  styleDNA: StyleDNA;
  lore: string;
  /** Locked vocal/style identity; copied from the artist. Optional for older versions. */
  vocalIdentity?: string | null;
  createdBy: string; // User ID
  createdAt: Timestamp;
  parentVersionId: string | null; // Previous version ID (null for v1)
  // Immutable - never changes after creation
}

// ============================================================================
// Song
// ============================================================================

export type CollaborationType = 'fork' | 'remix' | 'response' | 'extension';

/**
 * Fal cover pipeline (STR-52). MusicGPT stills are ignored when
 * COVER_PIPELINE=fal. albumCover* is a read fallback for older songs.
 */
export type CoverMotionStatus = 'pending' | 'poster_ready' | 'ready' | 'failed';

/** SafeSearch result stored on the song. Server-written. Absent when moderation is off. */
export type CoverModerationStatus = 'pending' | 'passed' | 'flagged' | 'error';

export interface CoverModerationLabels {
  adult?: string | null;
  violence?: string | null;
  racy?: string | null;
}

export interface CoverModeration {
  status: CoverModerationStatus;
  checkedAt: Timestamp | null;
  labels?: CoverModerationLabels | null;
}

export interface CoverProviderCrumbs {
  posterModel?: string | null;
  loopModel?: string | null;
  posterRequestId?: string | null;
  loopRequestId?: string | null;
}

export interface SongDocument {
  id: string;
  ownerId: string; // User ID
  artistId: string; // AI Artist ID
  artistVersionId: string; // Specific artist version used
  title: string;
  /**
   * Public shelves query this. New songs stay false until the first audio
   * file is stored, then the webhook sets it true when `publicOnReady` is set.
   * A caller that passes isPublic false keeps the song private.
   */
  isPublic: boolean;
  /**
   * False until the first playable audio is stored. Missing on songs created
   * before this field. Those stay on public shelves only when a version still
   * has playable audio. Clients may create it as false and cannot change it.
   */
  audioReady?: boolean;
  /**
   * Set when the create caller wants the song public once audio exists.
   * The webhook is the only writer that turns isPublic on for that case.
   * Absent means "do not auto-publish" (older songs and private creates).
   */
  publicOnReady?: boolean;
  /**
   * Client id for one create attempt. A retry with the same key, from this
   * owner, inside the window, returns this song. Absent on older songs.
   */
  idempotencyKey?: string | null;
  /**
   * Server-only. `failed` when MusicGPT reported a failure or a shell could
   * not be soft-deleted. Clients cannot write it. Absent while generating.
   */
  generationStatus?: 'failed' | null;
  /**
   * Server time of the latest MusicGPT accept for this song.
   * The owner tile's 15-minute clock uses this, then createdAt.
   * Clients cannot write it.
   */
  generationAttemptAt?: Timestamp | null;
  /** Song helper session this song was generated from. */
  songHelperSessionId?: string | null;
  /** Song helper draft version this song was generated from. */
  songHelperVersionId?: string | null;
  /** Prompt from the create attempt. Used to retry a failed shell. */
  createPrompt?: string | null;
  /** Optional lyrics from the create attempt. */
  createLyrics?: string | null;
  /**
   * Web create panel choices. Written by the MusicGPT route (Admin SDK).
   * Absent on mobile creates and on songs made before the panel.
   * Clients cannot set or change it.
   */
  createOptions?: {
    instrumental: boolean;
    voice: 'same' | 'female' | 'male';
    feel: string[];
    energy: 'Slow' | 'Steady' | 'Fast';
    words: 'artist' | 'mine';
  } | null;
  /**
   * Server-only snapshot of the curated voice this song was made with.
   * Changing the artist voice does not change this. Clients cannot write it.
   */
  voiceSlug?: string | null;
  /** Latest MusicGPT task for this song. Admin-written. Used by Remix V2. */
  musicgptTaskId?: string | null;
  /** Latest MusicGPT conversion for the active audio. Admin-written. */
  musicgptConversionId?: string | null;
  /** In-flight in-place edit. Admin-written. Clients cannot set it. */
  songEdit?: {
    stage: 'inpainting' | 'remixing' | 'changing_voice';
    etaSeconds?: number | null;
    startedAtMs?: number | null;
    generationId?: string | null;
  } | null;
  /** MusicGPT eta in seconds for the current generation or edit. */
  generationEtaSeconds?: number | null;
  /**
   * Client time of the create submit. The webhook measures first_song_ready
   * elapsedMs from this. Clients may set it once and cannot change it.
   */
  createSubmittedAt?: Timestamp | null;
  /**
   * Server-only create path. `beat_first` is excluded from the time-to-song
   * clock (first_song_ready elapsedMs). Clients cannot set or change it.
   */
  path?: 'beat_first' | null;
  /**
   * Server-only beat-first progress. Clients cannot set or change it.
   * `retriesUsed` is the number of extra beats after the first, capped at 2.
   */
  beatFirst?: {
    stage: 'generating' | 'ready' | 'singing' | 'vocals' | 'instrumental';
    retriesUsed: number;
    chosenVersionId?: string | null;
    firstBeatAt?: Timestamp | null;
    vocalsAdded?: boolean;
    creditEstimate?: number | null;
  } | null;
  /**
   * Server-only Sing Over accounting, shared by beat-first and later
   * re-sings. Clients cannot set or change it.
   * Voice changes also add to this cost record. They do not use `attempts`
   * as their cap, and they do not create a song.
   */
  singOver?: {
    attempts: number;
    creditEstimate: number | null;
    lastGenerationId?: string | null;
  } | null;
  /**
   * Server-only voice changes on this song. `used` is how many Sing Over
   * jobs were accepted, capped at 2. Clients cannot set or change it.
   * A voice change does not count toward a song-creation quota.
   */
  voiceChange?: {
    used: number;
    status?: 'making' | 'ready' | 'failed' | null;
    /** Curated slug. Older in-flight rows may still say female or male. */
    voice?: string | null;
    /** Server time when this voice change was accepted. */
    startedAt?: Timestamp | null;
    generationId?: string | null;
    originalVersionId?: string | null;
    sourceVersionId?: string | null;
    creditEstimate?: number | null;
  } | null;
  /**
   * Server-only cached instrumental from a MusicGPT stem split of this song.
   * The next voice change reuses `audioUrl` and does not split again.
   * Clients cannot set or change it. `creditEstimate` is the extraction
   * credit_estimate (0 while the stem_preset promotion applies).
   */
  voiceSplit?: {
    sourceVersionId: string;
    audioUrl: string | null;
    musicgptAudioUrl?: string | null;
    status: 'splitting' | 'ready' | 'failed';
    taskId?: string | null;
    generationId?: string | null;
    creditEstimate?: number | null;
  } | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  deletedAt: Timestamp | null;
  currentVersionId: string; // Latest version ID
  parentSongId: string | null; // If forked/remixed, reference original
  collaborationType: CollaborationType | null; // Type of collaboration if applicable
  /**
   * Legacy MusicGPT album cover (full size).
   * Read fallback when coverPosterUrl is missing. Not written by the Fal pipeline.
   */
  albumCoverPath: string | null;
  /**
   * Legacy MusicGPT album cover thumbnail.
   * Read fallback when coverPosterUrl is missing. Not written by the Fal pipeline.
   */
  albumCoverThumbnail: string | null;
  /**
   * Fal Flux poster (rehosted). Optional on older songs.
   */
  coverPosterUrl?: string | null;
  /**
   * Fal Luma Ray seamless loop (rehosted mp4). Optional on older songs.
   */
  coverVideoUrl?: string | null;
  /**
   * Cover motion pipeline status. Absent on songs that never entered the Fal path.
   * `failed` only when the Flux poster never landed. Luma failures stay `poster_ready`.
   */
  coverMotionStatus?: CoverMotionStatus | null;
  /**
   * Last cover-job error crumb. Cleared on a successful poster/loop write.
   * After `poster_ready`, a Luma error is recorded here without flipping status.
   */
  coverMotionError?: string | null;
  /**
   * When cover fields were last written by the Fal job.
   */
  coverUpdatedAt?: Timestamp | null;
  /**
   * Provider/model crumbs for the last cover attempt.
   */
  coverProvider?: CoverProviderCrumbs | null;
  /**
   * Server-only SafeSearch result for the current cover.
   * Public surfaces show the cover only when status is `passed` and
   * COVER_MODERATION_ENABLED is the string `true`. Absent when moderation is off.
   */
  coverModeration?: CoverModeration | null;
  /**
   * Total number of times this song has been played.
   * Incremented atomically when users play the song.
   * Optional for backward compatibility with existing songs.
   */
  playCount?: number;
  /**
   * Server-owned play counts by client. Keys are ios, android, and web.
   * Clients cannot write this map.
   */
  playsBySource?: Partial<Record<'ios' | 'android' | 'web', number>>;
  /** Server-owned count of plays with background: true. */
  playsBackground?: number;
  /**
   * Audio length in seconds when known. Omitted on older songs — never invent.
   */
  duration?: number;
  /**
   * Legacy per-song Metaplex mint address. Kept so existing documents still
   * load. New tokens are artist-level via pump.fun; do not mint new song tokens.
   */
  tokenMintAddress?: string | null;
  /**
   * When the legacy song token was created. Kept for existing rows.
   */
  tokenMintCreatedAt?: Timestamp | null;
}

export interface SongVersionDocument {
  id: string;
  songId: string; // Parent song ID
  versionNumber: number;
  title: string;
  createdBy: string; // User ID
  createdAt: Timestamp;
  parentVersionId: string | null; // Previous version ID (null for v1)
  /**
   * URL to the generated audio for this specific version.
   * Clients cannot set or change it. The MusicGPT webhook writes a Firebase
   * Storage download URL. scripts/backfill-song-audio.ts may replace a
   * MusicGPT conversion_path with that Storage URL.
   */
  audioURL: string | null;
  /**
   * Original MusicGPT conversion_path. Kept for provenance. Playback uses audioURL.
   * Absent on versions written before durable copies.
   */
  musicgptAudioUrl?: string | null;
  /**
   * True when audioURL is a copy in our Storage bucket.
   * False when the copy failed and audioURL is still the MusicGPT URL.
   */
  audioPersisted?: boolean;
  /**
   * True when the backfill could not fetch the MusicGPT file.
   * audioURL is left unchanged. Written only by the backfill in --apply mode.
   */
  audioExpired?: boolean;
  /**
   * Provider-specific identifier for this output.
   * Used for idempotency in webhook handlers.
   */
  providerOutputId: string | null;
  /**
   * Whether this version is currently the primary / canonical version
   * for the parent song. Only one version per song should have this set
   * to true at any given time.
   */
  isPrimary: boolean;
  // Other fields are immutable once created, but isPrimary may change.
}

// ============================================================================
// Generation
// ============================================================================

/**
 * Admin webhook write when a MusicGPT job finishes. Clients do not set this.
 * Search server logs for `musicgpt_generation_complete` or read this map.
 */
export interface MusicGptUsageRecord {
  model: string | null;
  apiVersion: 'v1' | 'v2' | null;
  /** Provider estimate from the create response, webhook, or byId. */
  creditEstimate: number | null;
  /** Billed amount when the provider sends one. Not a copy of the estimate. */
  chargedCost: number | null;
  /** completedAt minus task start, in milliseconds. */
  durationMs: number | null;
  taskId: string;
  songId: string;
  generationId: string;
  startedAtMs: number | null;
  completedAtMs: number;
}

export interface GenerationParameters {
  duration?: number; // Seconds
  quality?: 'low' | 'medium' | 'high';
  [key: string]: unknown; // Extensible for provider-specific params
}

export interface GenerationDocument {
  id: string;
  /**
   * Signed-in user who requested the job. Web creates always set this.
   * TF 15 omits it; rules then rely on the parent song's owner.
   */
  ownerId?: string;
  /**
   * Parent song this generation was requested for.
   * All versions created from this generation will share this songId.
   */
  songId: string;
  /**
   * Artist version used as context for this generation.
   */
  artistVersionId: string;
  /**
   * Optional link to a specific song version.
   * For legacy flows that generated directly into a single version.
   */
  songVersionId: string | null;
  prompt: {
    structured: Record<string, unknown>; // Structured prompt data
    freeText: string; // Free-form prompt text
  };
  parameters: GenerationParameters;
  provider: string; // AI provider identifier (e.g., "openai", "stability")
  status: 'pending' | 'processing' | 'completed' | 'failed';
  /**
   * Provider-side task / job identifier.
   * Used to correlate asynchronous webhooks with this generation.
   */
  providerTaskId: string | null;
  /**
   * Provider-side conversion identifiers (e.g., conversion_id_1, conversion_id_2 from MusicGPT).
   * Each conversion_id corresponds to a variation of the generated content.
   */
  providerConversionIds: string[] | null;
  /**
   * Track which conversion_ids have been processed via webhooks.
   * Used for idempotency and to determine when generation is fully complete.
   */
  providerProcessedConversions: string[];
  /**
   * Conversion ids MusicGPT reported as failed. Admin webhook only.
   * A failed second take does not unpublish the song when the first take has audio.
   */
  providerFailedConversions?: string[];
  output: {
    audioURL: string | null; // Main audio file
    stems: string[] | null; // Individual stem URLs if available
    metadata: Record<string, unknown>; // Provider-specific metadata
  };
  error: string | null;
  createdAt: Timestamp;
  completedAt: Timestamp | null;
  // Hash for proof-ready ownership (can be minted on-chain later)
  contentHash: string | null; // Hash of prompt + output references
  /**
   * Present after the MusicGPT webhook marks the job completed.
   * Older generations omit it.
   */
  musicGptUsage?: MusicGptUsageRecord;
}

// ============================================================================
// Collaboration
// ============================================================================

export interface CollaborationDocument {
  id: string;
  type: CollaborationType;
  sourceSongId: string; // Original song
  targetSongId: string; // New song created from collaboration
  collaboratorId: string; // User who created the collaboration
  notes: string | null; // Optional collaboration notes
  createdAt: Timestamp;
  // Tracks the lineage: sourceSongId -> targetSongId
}

// ============================================================================
// Follows
// ============================================================================

export interface FollowDocument {
  id: string;
  followerId: string; // User ID
  artistId: string; // AI Artist ID
  createdAt: Timestamp;
}

// ============================================================================
// Notifications
// ============================================================================

export type NotificationType = 'song_ready' | 'follow' | 'like' | 'comment';

export interface NotificationDocument {
  id: string;
  userId: string;
  type: NotificationType;
  /** Set for song_ready, like, and song comments. */
  songId?: string;
  /** song_ready only. */
  generationId?: string;
  commentId?: string;
  /** Follower uid for a follow notice. */
  profileUid?: string;
  /** Recent actors, newest first. Likes keep the last three. */
  actorUids?: string[];
  /** Parallel to actorUids. Missing names are "A Streamstar listener". */
  actorNames?: string[];
  /**
   * Every actor in the current unread like group. A re-like of someone in
   * this list does not raise actorCount. Display stays on actorUids.
   */
  countedActorUids?: string[];
  actorCount?: number;
  /** Photo of the most recent actor. */
  actorPhotoURL?: string | null;
  songTitle?: string;
  songCoverUrl?: string | null;
  artistId?: string;
  /** Follow notices, and artist comments. */
  artistName?: string;
  /** Clipped comment text. */
  body?: string;
  read: boolean;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
  deletedAt: Timestamp | null; // Soft delete
}

// ============================================================================
// Chat
// ============================================================================

export interface ConversationDocument {
  id: string;
  type: 'direct' | 'group';
  participants: string[]; // User IDs (for backward compatibility and message routing)
  artistId?: string; // Artist ID (required for direct conversations with artists)
  ownerId?: string; // User ID who owns the artist (for grouping conversations)
  createdBy?: string; // User ID of the conversation creator
  title?: string; // Custom title for group chats (optional)
  artistIds?: string[]; // Array of artist IDs in the conversation (for group chats with multiple artists)
  createdAt: Timestamp;
  updatedAt: Timestamp;
  lastMessageAt: Timestamp | null;
  lastMessagePreview: string | null;
}

export interface MessageDocument {
  id: string;
  conversationId: string;
  senderId: string; // User ID
  content: string;
  createdAt: Timestamp;
  readBy: string[]; // User IDs who have read
  deletedAt: Timestamp | null;
}

// ============================================================================
// Comments
// ============================================================================

export interface CommentDocument {
  id: string;
  targetType: 'artist' | 'song';
  targetId: string; // Artist ID or Song ID
  authorId: string; // User ID
  content: string;
  parentCommentId: string | null; // For nested replies
  createdAt: Timestamp;
  updatedAt: Timestamp;
  deletedAt: Timestamp | null;
  /**
   * Direct replies that still exist, including tombstones the thread still shows.
   * Older docs omit it; readers use 0. Written on top-level comments.
   */
  replyCount: number;
  /**
   * Tombstone left when a deleted comment still has replies.
   * The stored doc keeps replyCount when the live comment had one, and otherwise
   * only { deleted, parentCommentId, targetType, targetId, createdAt }.
   */
  deleted?: boolean;
}

// ============================================================================
// AI Podcasts (v1) — top-level, not owned by artists or songs
// ============================================================================

export type PodcastSpeakerMode = 'solo' | 'conversation';
export type PodcastLengthPreset = '3min' | '5min';
export type PodcastEpisodeStatus = 'generating' | 'ready' | 'failed';

export interface PodcastSeriesDocument {
  id: string;
  createdBy: string;
  creatorName: string | null;
  creatorHandle: string | null;
  title: string;
  description: string;
  category: string | null;
  coverUrl: string | null;
  defaultSpeakerMode: PodcastSpeakerMode;
  defaultHostNames: string[];
  defaultVoiceIds: string[];
  isPublic: boolean;
  episodeCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PodcastEpisodeDocument {
  id: string;
  seriesId: string;
  seriesTitle: string;
  createdBy: string;
  title: string;
  description: string;
  topicPrompt: string;
  episodeNumber: number;
  speakerMode: PodcastSpeakerMode;
  hostNames: string[];
  voiceIds: string[];
  format: string;
  lengthPreset: PodcastLengthPreset;
  durationSec: number;
  scriptText: string;
  status: PodcastEpisodeStatus;
  errorMessage?: string | null;
  audioUrl?: string | null;
  coverUrl?: string | null;
  isPublic: boolean;
  playCount: number;
  createdAt: Timestamp;
  publishedAt: Timestamp | null;
}

// ============================================================================
// Discovery & Metadata
// ============================================================================

export interface DiscoveryQuery {
  prompt?: string; // Free-text search
  artistId?: string;
  genres?: string[];
  moods?: string[];
  userId?: string;
  limit?: number;
  offset?: number;
}

