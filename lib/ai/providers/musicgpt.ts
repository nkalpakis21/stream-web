/**
 * MusicGPT Provider
 *
 * This module encapsulates all direct interactions with the MusicGPT API.
 * Nothing outside of the AI provider layer should reference MusicGPT
 * specific details or environment variables.
 */

import { AIProvider, AIGenerationRequest, AIGenerationResponse } from '../types';
import { isFalCoverPipeline } from '@/lib/covers/config';
import { redactForLog, redactSecrets, redactUrl } from '@/lib/webhooks/redactUrl';
import { trimToBoundary } from '@/lib/create/trimToBoundary';

/**
 * MusicAI v2 default. v7-pro is the Pro-plan model.
 * Do not send voice_id on this path: MusicGPT then forces v6.
 */
export const MUSICGPT_DEFAULT_MODEL = 'v7-pro';

export type MusicGptApiVersion = 'v1' | 'v2';

/**
 * `MUSICGPT_API_VERSION=v1` rolls the create call back to deprecated MusicAI.
 * Anything else, including unset, uses v2.
 */
export function musicGptApiVersion(
  raw: string | undefined = process.env.MUSICGPT_API_VERSION
): MusicGptApiVersion {
  return raw?.trim().toLowerCase() === 'v1' ? 'v1' : 'v2';
}

/**
 * Origin for `/api/public/{version}/...`.
 * `MUSICGPT_BASE_URL` may be the host or may already end in `/api/public/v1`.
 */
export function musicGptPublicOrigin(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  const match = trimmed.match(/^(.*)\/api\/public(?:\/v[12](?:\/.*)?)?$/i);
  if (match?.[1]) return match[1].replace(/\/+$/, '');
  return trimmed;
}

export function musicGptEndpointUrl(
  baseUrl: string,
  version: MusicGptApiVersion,
  endpoint: 'MusicAI' | 'byId'
): string {
  return `${musicGptPublicOrigin(baseUrl)}/api/public/${version}/${endpoint}`;
}

export function musicGptCreateUrl(
  baseUrl: string,
  version: MusicGptApiVersion = musicGptApiVersion()
): string {
  return musicGptEndpointUrl(baseUrl, version, 'MusicAI');
}

/** Conversion lookup stays on GET /v1/byId. */
export function musicGptByIdUrl(baseUrl: string): string {
  return musicGptEndpointUrl(baseUrl, 'v1', 'byId');
}

/**
 * Lyrics Generator. Documented only as GET /v1/prompt_to_lyrics?prompt=
 * https://docs.musicgpt.com/api-documentation/conversions/lyrics_generator
 * Prod MusicAI stays on v1 via MUSICGPT_API_VERSION. Develop may create on v2.
 * This call stays on v1 either way, because that is the documented lyrics path.
 */
export function musicGptPromptToLyricsUrl(baseUrl: string): string {
  return `${musicGptPublicOrigin(baseUrl)}/api/public/v1/prompt_to_lyrics`;
}

export function musicGptInpaintUrl(baseUrl: string): string {
  return `${musicGptPublicOrigin(baseUrl)}/api/public/v1/inpaint`;
}

export function musicGptRemixV2Url(baseUrl: string): string {
  return `${musicGptPublicOrigin(baseUrl)}/api/public/v2/Remix`;
}

export function musicGptUploadAudioUrl(baseUrl: string): string {
  return `${musicGptPublicOrigin(baseUrl)}/api/public/v2/upload_audio`;
}

/**
 * MusicGPT covers when COVER_PIPELINE is not fal. Fal posters are the source
 * of truth once COVER_PIPELINE=fal, so we do not ask MusicGPT for a cover.
 */
export function musicGptGenerateAlbumCover(): boolean {
  return !isFalCoverPipeline();
}

export type MusicGptCreateInput = {
  prompt: string;
  lyrics?: string;
  music_style?: string;
  make_instrumental?: boolean;
  /**
   * Documented on MusicAI v1 and v2 as `male`, `female`, or `neutral`.
   * We send male or female only. Omitting the field leaves the artist's voice.
   * https://docs.musicgpt.com/api-documentation/conversions/musicai
   * https://docs.musicgpt.com/api-documentation/conversions/musicaiv2
   */
  gender?: 'male' | 'female';
  webhook_url?: string;
  title?: string;
};

/**
 * v2 needs lyrics_timestamps explicitly (the API default is false).
 * v1 does not document that flag or `model`, so rollback omits both.
 * `num_outputs` is not a documented MusicAI field and is not sent.
 */
export function buildMusicGptCreateBody(
  payload: MusicGptCreateInput,
  options?: { version?: MusicGptApiVersion; generateAlbumCover?: boolean }
): Record<string, unknown> {
  const version = options?.version ?? musicGptApiVersion();
  const body: Record<string, unknown> = {
    prompt: payload.prompt,
    make_instrumental: payload.make_instrumental ?? false,
    generate_album_cover: options?.generateAlbumCover ?? musicGptGenerateAlbumCover(),
  };
  if (payload.lyrics) body.lyrics = payload.lyrics;
  if (payload.music_style) body.music_style = payload.music_style;
  if (payload.gender === 'male' || payload.gender === 'female') body.gender = payload.gender;
  if (payload.webhook_url) body.webhook_url = payload.webhook_url;
  if (payload.title) body.title = payload.title;
  if (version === 'v2') {
    body.lyrics_timestamps = true;
    body.model = MUSICGPT_DEFAULT_MODEL;
  }
  return body;
}

export type MusicGptTaskStart = {
  taskId: string;
  conversionIds: string[];
  etaSeconds: number | null;
  raw: Record<string, unknown>;
};

export function readMusicGptTaskStart(response: Record<string, unknown>): MusicGptTaskStart {
  const taskId =
    (typeof response.task_id === 'string' && response.task_id) ||
    (typeof response.taskId === 'string' && response.taskId) ||
    (typeof response.job_id === 'string' && response.job_id) ||
    (typeof response.id === 'string' && response.id) ||
    '';
  if (!taskId) throw new Error('MusicGPT did not return a task id');
  const conversionIds: string[] = [];
  for (const key of ['conversion_id_1', 'conversion_id_2', 'conversion_id']) {
    const value = response[key];
    if (typeof value === 'string' && value && !conversionIds.includes(value)) conversionIds.push(value);
  }
  const etaRaw = response.eta;
  const etaSeconds =
    typeof etaRaw === 'number' && Number.isFinite(etaRaw)
      ? etaRaw
      : typeof etaRaw === 'string' && Number.isFinite(Number(etaRaw))
        ? Number(etaRaw)
        : null;
  return { taskId, conversionIds, etaSeconds, raw: response };
}

function musicGptConfigOrThrow(): { baseUrl: string; apiKey: string } {
  const { MUSICGPT_BASE_URL, MUSICGPT_API_KEY } = getMusicGPTConfig();
  if (!MUSICGPT_BASE_URL || !MUSICGPT_API_KEY) {
    throw new Error('MusicGPT configuration is missing');
  }
  return { baseUrl: MUSICGPT_BASE_URL, apiKey: MUSICGPT_API_KEY };
}

async function readMusicGptJson(res: Response, label: string): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${label} failed with status ${res.status}`);
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`${label} returned invalid JSON`);
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof Error && error.message.includes('invalid JSON')) throw error;
    throw new Error(`${label} returned invalid JSON`);
  }
}

export type MusicGptInpaintInput = {
  audioUrl: string;
  replaceStartAt: number;
  replaceEndAt: number;
  prompt: string;
  lyrics?: string;
  lyricsSectionToReplace?: string;
  gender?: 'male' | 'female';
  webhookUrl?: string;
  title?: string;
};

/** POST /v1/inpaint. One output. Audio is sent as audio_url from our bucket. */
export function buildMusicGptInpaintForm(input: MusicGptInpaintInput): FormData {
  const form = new FormData();
  form.append('audio_url', input.audioUrl);
  form.append('prompt', input.prompt);
  form.append('replace_start_at', String(input.replaceStartAt));
  form.append('replace_end_at', String(input.replaceEndAt));
  form.append('num_outputs', '1');
  form.append('lyrics_timestamps', 'true');
  if (input.lyrics) form.append('lyrics', input.lyrics);
  if (input.lyricsSectionToReplace) form.append('lyrics_section_to_replace', input.lyricsSectionToReplace);
  if (input.gender) form.append('gender', input.gender);
  if (input.webhookUrl) form.append('webhook_url', input.webhookUrl);
  if (input.title) form.append('title', input.title);
  return form;
}

export async function inpaintMusicGPTSong(input: MusicGptInpaintInput): Promise<MusicGptTaskStart> {
  const { baseUrl, apiKey } = musicGptConfigOrThrow();
  const res = await fetch(musicGptInpaintUrl(baseUrl), {
    method: 'POST',
    headers: { Authorization: apiKey },
    body: buildMusicGptInpaintForm(input),
  });
  return readMusicGptTaskStart(await readMusicGptJson(res, 'MusicGPT inpaint'));
}

export type MusicGptRemixV2Input = {
  musicaiTaskId?: string;
  musicaiConversionId?: string;
  uploadId?: string;
  prompt?: string;
  lyrics?: string;
  musicStyle?: string;
  promptIntensity?: number;
  uniqueness?: number;
  webhookUrl?: string;
  title?: string;
  idempotencyKey: string;
};

export function buildMusicGptRemixV2Body(input: MusicGptRemixV2Input): Record<string, unknown> {
  const body: Record<string, unknown> = {
    lyrics_timestamps: true,
    generate_album_cover: false,
  };
  if (input.uploadId) {
    body.upload_id = input.uploadId;
  } else if (input.musicaiTaskId && input.musicaiConversionId) {
    body.musicai_task_id = input.musicaiTaskId;
    body.musicai_conversion_id = input.musicaiConversionId;
  }
  if (input.prompt) body.prompt = input.prompt;
  if (input.lyrics) body.lyrics = input.lyrics;
  if (input.musicStyle) body.music_style = input.musicStyle;
  if (typeof input.promptIntensity === 'number') body.prompt_intensity = input.promptIntensity;
  if (typeof input.uniqueness === 'number') body.uniqueness = input.uniqueness;
  if (input.webhookUrl) body.webhook_url = input.webhookUrl;
  if (input.title) body.title = input.title;
  return body;
}

export async function remixV2MusicGPTSong(input: MusicGptRemixV2Input): Promise<MusicGptTaskStart> {
  const { baseUrl, apiKey } = musicGptConfigOrThrow();
  const res = await fetch(musicGptRemixV2Url(baseUrl), {
    method: 'POST',
    headers: {
      Authorization: apiKey,
      'Content-Type': 'application/json',
      'Idempotency-Key': input.idempotencyKey,
    },
    body: JSON.stringify(buildMusicGptRemixV2Body(input)),
  });
  return readMusicGptTaskStart(await readMusicGptJson(res, 'MusicGPT remix'));
}

/** Upload a stored MP3 so Remix V2 can use upload_id when MusicAI ids are missing. */
export async function uploadMusicGptRemixAudio(audio: {
  bytes: Uint8Array;
  contentType: string;
  filename: string;
}): Promise<string> {
  const { baseUrl, apiKey } = musicGptConfigOrThrow();
  const reserved = await fetch(musicGptUploadAudioUrl(baseUrl), {
    method: 'POST',
    headers: { Authorization: apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversion_type: 'REMIX' }),
  });
  const reservation = await readMusicGptJson(reserved, 'MusicGPT upload');
  const uploadId = typeof reservation.upload_id === 'string' ? reservation.upload_id : '';
  const uploadUrl = typeof reservation.upload_url === 'string' ? reservation.upload_url : '';
  if (!uploadId || !uploadUrl) throw new Error('MusicGPT upload did not return an upload id');
  const copy = audio.bytes.buffer.slice(audio.bytes.byteOffset, audio.bytes.byteOffset + audio.bytes.byteLength) as ArrayBuffer;
  const put = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': audio.contentType || 'audio/mpeg' },
    body: copy,
  });
  if (!put.ok) throw new Error(`MusicGPT upload failed with status ${put.status}`);
  const complete = await fetch(`${musicGptUploadAudioUrl(baseUrl)}/${encodeURIComponent(uploadId)}/complete`, {
    method: 'POST',
    headers: { Authorization: apiKey },
  });
  if (!complete.ok) throw new Error(`MusicGPT upload complete failed with status ${complete.status}`);
  return uploadId;
}

/** Token embedded in the callback URL, used only to scrub logs. */
function callbackToken(webhookUrl?: string): string | null {
  if (!webhookUrl) return null;
  try {
    return new URL(webhookUrl).searchParams.get('token');
  } catch {
    return null;
  }
}

type ArtistContext = NonNullable<AIGenerationRequest['artistContext']>;

/** MusicGPT prompt guidance is ~280 chars; style can be longer, but keep it bounded. */
export { MUSIC_STYLE_MAX_LENGTH } from '@/lib/create/songRules';
import { MUSIC_STYLE_MAX_LENGTH } from '@/lib/create/songRules';

/**
 * Map an artist's full style DNA into MusicGPT request fields.
 * Previously only genres[0] was sent as music_style.
 */
export function buildMusicGPTStyleFromArtistContext(artistContext?: ArtistContext): {
  music_style?: string;
  make_instrumental: boolean;
} {
  if (!artistContext) {
    return { make_instrumental: false };
  }

  const { styleDNA, lore } = artistContext;
  const parts: string[] = [];

  // Locked vocal identity first so every song for this artist shares it.
  // MusicGPT MusicAI has no persistent voice_id/clone on this endpoint.
  const vocal = artistContext.vocalIdentity?.trim();
  if (vocal) {
    parts.push(vocal);
  }

  const genres = (styleDNA.genres ?? []).map(value => value.trim()).filter(Boolean);
  if (genres.length > 0) {
    parts.push(genres.join(', '));
  }

  const moods = (styleDNA.moods ?? []).map(value => value.trim()).filter(Boolean);
  if (moods.length > 0) {
    parts.push(`mood: ${moods.join(', ')}`);
  }

  const tempoMin = styleDNA.tempoRange?.min;
  const tempoMax = styleDNA.tempoRange?.max;
  if (typeof tempoMin === 'number' && typeof tempoMax === 'number') {
    parts.push(`${tempoMin}-${tempoMax} BPM`);
  }

  const influences = (styleDNA.influences ?? []).map(value => value.trim()).filter(Boolean);
  if (influences.length > 0) {
    parts.push(`influences: ${influences.join(', ')}`);
  }

  const trimmedLore = lore?.trim() ?? '';
  const coreStyle = parts.join('. ');
  let music_style = coreStyle;
  if (trimmedLore) {
    music_style = coreStyle ? `${coreStyle}. ${trimmedLore}` : trimmedLore;
  }

  if (music_style.length > MUSIC_STYLE_MAX_LENGTH) {
    music_style = trimToBoundary(music_style, MUSIC_STYLE_MAX_LENGTH);
  }

  return {
    ...(music_style ? { music_style } : {}),
    // Lore text can mention "instrumental" without asking for a beat-only track.
    // Only the create panel switch sets make_instrumental.
    make_instrumental: false,
  };
}

/**
 * Lazy getters for MusicGPT configuration.
 * These are checked at runtime rather than module load time to avoid
 * issues when this module is imported in client components where
 * server-side env vars aren't available.
 */
function getMusicGPTConfig() {
  const MUSICGPT_BASE_URL = process.env.MUSICGPT_BASE_URL;
  const MUSICGPT_API_KEY = process.env.MUSICGPT_API_KEY;

  // Only validate when actually using the provider (server-side)
  if (typeof window === 'undefined' && (!MUSICGPT_BASE_URL || !MUSICGPT_API_KEY)) {
    throw new Error(
      'MusicGPT configuration is missing. Ensure MUSICGPT_BASE_URL and MUSICGPT_API_KEY are set.'
    );
  }

  return { MUSICGPT_BASE_URL, MUSICGPT_API_KEY };
}

/**
 * Low-level API client for creating a MusicGPT song generation request.
 *
 * The exact payload shape is kept narrow and vendor-specific here so the rest
 * of the app can work with higher-level abstractions.
 */
export async function createMusicGPTSong(payload: MusicGptCreateInput) {
  const { MUSICGPT_BASE_URL, MUSICGPT_API_KEY } = getMusicGPTConfig();
  
  if (!MUSICGPT_BASE_URL || !MUSICGPT_API_KEY) {
    throw new Error('MusicGPT configuration is missing');
  }

  const url = musicGptCreateUrl(MUSICGPT_BASE_URL);
  const requestPayload = buildMusicGptCreateBody(payload);
  
  const callbackSecret = callbackToken(payload.webhook_url);
  console.log('[MusicGPT] Making request to:', redactUrl(url));
  console.log(
    '[MusicGPT] Payload:',
    JSON.stringify(redactForLog(requestPayload, callbackSecret), null, 2)
  );
  
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // MusicGPT uses the API key directly, not Bearer token
        Authorization: MUSICGPT_API_KEY,
      },
      body: JSON.stringify(requestPayload),
    });

    console.log('[MusicGPT] Response status:', res.status);
    console.log(
      '[MusicGPT] Response headers:',
      redactForLog(Object.fromEntries(res.headers.entries()), callbackSecret)
    );

    // Read response body as text first so we can log it
    const responseText = await res.text();
    const safeResponseText = redactSecrets(responseText, callbackSecret);
    console.log('[MusicGPT] Response body:', safeResponseText);

    if (!res.ok) {
      // Try to get error details from response
      let errorMessage = `MusicGPT request failed with status ${res.status}`;
      try {
        if (responseText) {
          console.error('[MusicGPT] Error response:', safeResponseText);
          try {
            const parsed = JSON.parse(responseText) as {
              error?: unknown;
              message?: unknown;
              detail?: unknown;
            };
            const detail = [parsed.error, parsed.message, parsed.detail].find(
              (value) => typeof value === 'string' && value.trim()
            );
            if (typeof detail === 'string') errorMessage = detail;
          } catch {
            // If not JSON, use the text as-is (truncated)
            errorMessage = `${errorMessage}: ${responseText.substring(0, 200)}`;
          }
        }
      } catch (e) {
        // Ignore errors reading error body
      }
      throw new Error(redactSecrets(errorMessage, callbackSecret));
    }

    // Parse the response body
    try {
      const responseData = JSON.parse(responseText);
      return responseData as {
        taskId?: string;
        id?: string;
        job_id?: string;
        [key: string]: unknown;
      };
    } catch (parseError) {
      console.error('[MusicGPT] Failed to parse response as JSON:', redactSecrets(responseText, callbackSecret));
      throw new Error('MusicGPT returned invalid JSON response');
    }
  } catch (error) {
    // Re-throw with more context if it's not already an Error
    if (error instanceof Error) {
      throw error;
    }
    throw new Error(redactSecrets(`MusicGPT request failed: ${String(error)}`, callbackSecret));
  }
}

/**
 * Fetch conversion data by task ID from MusicGPT.
 * 
 * Returns the full conversion object which includes both conversion_id_1 and conversion_id_2,
 * along with all metadata, lyrics, and audio URLs.
 * 
 * @param taskId - The task ID from MusicGPT
 * @param conversionType - The type of conversion (default: "MUSIC_AI")
 * @returns Response with {success: true, conversion: {...}} or null if fetch fails
 */
export async function getConversionDataByTaskID(
  taskId: string,
  conversionType: string = 'MUSIC_AI'
): Promise<{ success: boolean; conversion: Record<string, unknown> } | null> {
  const { MUSICGPT_BASE_URL, MUSICGPT_API_KEY } = getMusicGPTConfig();

  if (!MUSICGPT_BASE_URL || !MUSICGPT_API_KEY) {
    console.warn('[MusicGPT] Missing API config, skipping conversion details fetch');
    return null;
  }

  try {
    const url = new URL(musicGptByIdUrl(MUSICGPT_BASE_URL));
    url.searchParams.append('conversionType', conversionType);
    url.searchParams.append('task_id', taskId);

    console.log('[MusicGPT] Fetching conversion data by task_id:', url.toString());

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        // MusicGPT uses the API key directly, not Bearer token
        'Authorization': MUSICGPT_API_KEY,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      console.warn(
        `[MusicGPT] Failed to fetch conversion data by task_id: ${response.status}`,
        errorText
      );
      return null;
    }

    const data = await response.json();
    console.log('[MusicGPT] Successfully fetched conversion data by task_id');
    return data as { success: boolean; conversion: Record<string, unknown> };
  } catch (error) {
    console.error('[MusicGPT] Error fetching conversion data by task_id:', error);
    return null;
  }
}

/**
 * Fetch conversion data by conversion ID from MusicGPT.
 * 
 * Returns the full conversion object which includes both conversion_id_1 and conversion_id_2,
 * along with all metadata, lyrics, and audio URLs.
 * 
 * @param conversionId - The conversion ID from MusicGPT
 * @param conversionType - The type of conversion (default: "MUSIC_AI")
 * @returns Response with {success: true, conversion: {...}} or null if fetch fails
 */
export async function getConversionDataByConversionID(
  conversionId: string,
  conversionType: string = 'MUSIC_AI'
): Promise<{ success: boolean; conversion: Record<string, unknown> } | null> {
  const { MUSICGPT_BASE_URL, MUSICGPT_API_KEY } = getMusicGPTConfig();

  if (!MUSICGPT_BASE_URL || !MUSICGPT_API_KEY) {
    console.warn('[MusicGPT] Missing API config, skipping conversion details fetch');
    return null;
  }

  try {
    const url = new URL(musicGptByIdUrl(MUSICGPT_BASE_URL));
    url.searchParams.append('conversionType', conversionType);
    url.searchParams.append('conversion_id', conversionId);

    console.log('[MusicGPT] Fetching conversion data by conversion_id:', url.toString());

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        // MusicGPT uses the API key directly, not Bearer token
        'Authorization': MUSICGPT_API_KEY,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      console.warn(
        `[MusicGPT] Failed to fetch conversion data by conversion_id: ${response.status}`,
        errorText
      );
      return null;
    }

    const data = await response.json();
    console.log('[MusicGPT] Successfully fetched conversion data by conversion_id');
    return data as { success: boolean; conversion: Record<string, unknown> };
  } catch (error) {
    console.error('[MusicGPT] Error fetching conversion data by conversion_id:', error);
    return null;
  }
}

/**
 * Lyrics Generator. GET /v1/prompt_to_lyrics.
 * The prompt must already be 1–1000 characters.
 * Returns the `lyrics` string from a successful body.
 */
export async function createMusicGptLyrics(prompt: string): Promise<string> {
  const { MUSICGPT_BASE_URL, MUSICGPT_API_KEY } = getMusicGPTConfig();
  if (!MUSICGPT_BASE_URL || !MUSICGPT_API_KEY) {
    throw new Error('MusicGPT configuration is missing');
  }
  const url = new URL(musicGptPromptToLyricsUrl(MUSICGPT_BASE_URL));
  url.searchParams.set('prompt', prompt);
  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      Authorization: MUSICGPT_API_KEY,
      accept: 'application/json',
    },
  });
  const responseText = await res.text();
  if (!res.ok) {
    throw new Error(`MusicGPT lyrics request failed with status ${res.status}`);
  }
  let parsed: { lyrics?: unknown };
  try {
    parsed = JSON.parse(responseText) as { lyrics?: unknown };
  } catch {
    throw new Error('MusicGPT lyrics response was not JSON');
  }
  if (typeof parsed.lyrics !== 'string' || !parsed.lyrics.trim()) {
    throw new Error('MusicGPT did not return lyrics');
  }
  return parsed.lyrics.trim();
}

/**
 * MusicGPT AIProvider implementation.
 *
 * Note: MusicGPT is asynchronous – it does not return final audio here.
 * We use the provider purely to register the remote task and return
 * metadata (taskId) to the caller. Audio URLs arrive later via webhook.
 */
export class MusicGPTProvider implements AIProvider {
  readonly id = 'musicgpt';
  readonly name = 'MusicGPT';

  isAvailable(): boolean {
    // Always return true - actual API calls happen server-side via API route
    // This allows the provider to be selected in the UI
    return true;
  }

  async generateSong(request: AIGenerationRequest): Promise<AIGenerationResponse> {
    const style = buildMusicGPTStyleFromArtistContext(request.artistContext);
    const response = await createMusicGPTSong({
      prompt: request.prompt.freeText,
      ...style,
    });

    // Try a few common keys for the remote task identifier.
    const taskId =
      (response.taskId as string | undefined) ||
      (response.job_id as string | undefined) ||
      (response.id as string | undefined) ||
      `musicgpt-${Date.now()}`;

    return {
      // No audio URL yet – webhook will supply this later.
      audioURL: '',
      stems: [],
      metadata: {
        taskId,
        raw: response,
      },
      provider: this.id,
      generationId: taskId,
    };
  }
}


