import { toPlain } from '@/lib/serialize/toPlain';
import type { VoiceGenerationRef } from '@/lib/songs/voiceChange';

/**
 * Generation handed to SongOwnerActions.
 * Admin reads leave Firestore Timestamp class instances inside
 * output.metadata (conversion_<id>_lyrics.updatedAt, album cover crumbs).
 * React cannot serialize those into a Client Component.
 */
export function ownerGenerationClientRef(generation: {
  id: string;
  status?: string | null;
  createdAt?: { toMillis?: () => number } | null;
  providerConversionIds?: string[] | null;
  providerFailedConversions?: string[] | null;
  parameters?: Record<string, unknown> | null;
  output?: { metadata?: unknown } | null;
}): VoiceGenerationRef {
  return toPlain({
    id: generation.id,
    status: generation.status,
    createdAtMs:
      generation.createdAt && typeof generation.createdAt.toMillis === 'function'
        ? generation.createdAt.toMillis()
        : null,
    providerConversionIds: generation.providerConversionIds,
    providerFailedConversions: generation.providerFailedConversions ?? null,
    parameters: generation.parameters
      ? {
          job: generation.parameters.job,
          purpose: generation.parameters.purpose,
          sourceVersionId: generation.parameters.sourceVersionId,
        }
      : null,
    output: {
      metadata: generation.output?.metadata
        ? (toPlain(generation.output.metadata) as Record<string, unknown>)
        : null,
    },
  }) as VoiceGenerationRef;
}
