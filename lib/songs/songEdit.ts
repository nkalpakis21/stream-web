/** In-place song edits. No version history and no take picker. */

export const INPAINT_PURPOSE = 'inpaint' as const;
export const REMIX_PURPOSE = 'remix' as const;

export const SONG_EDIT_STAGES = ['inpainting', 'remixing', 'changing_voice'] as const;
export type SongEditStage = (typeof SONG_EDIT_STAGES)[number];

export type SongEditState = {
  stage: SongEditStage;
  etaSeconds?: number | null;
  startedAtMs?: number | null;
};

export function isSongEditPurpose(value: unknown): value is typeof INPAINT_PURPOSE | typeof REMIX_PURPOSE {
  return value === INPAINT_PURPOSE || value === REMIX_PURPOSE;
}

export function isSongEditGeneration(parameters: unknown): boolean {
  if (!parameters || typeof parameters !== 'object') return false;
  return isSongEditPurpose((parameters as { purpose?: unknown }).purpose);
}

export function readSongEdit(value: unknown): SongEditState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const stage = (value as { stage?: unknown }).stage;
  if (stage !== 'inpainting' && stage !== 'remixing' && stage !== 'changing_voice') return null;
  const eta = (value as { etaSeconds?: unknown }).etaSeconds;
  const started = (value as { startedAtMs?: unknown }).startedAtMs;
  return {
    stage,
    etaSeconds: typeof eta === 'number' && Number.isFinite(eta) ? eta : null,
    startedAtMs: typeof started === 'number' && Number.isFinite(started) ? started : null,
  };
}

export function songEditStageLabel(stage: SongEditStage | 'generating'): string {
  if (stage === 'inpainting') return 'Inpainting';
  if (stage === 'remixing') return 'Remixing';
  if (stage === 'changing_voice') return 'Changing voice';
  return 'Generating';
}

export function parseEditRange(start: unknown, end: unknown): { start: number; end: number } | null {
  const replaceStart = typeof start === 'number' ? start : Number(start);
  const replaceEnd = typeof end === 'number' ? end : Number(end);
  if (!Number.isFinite(replaceStart) || !Number.isFinite(replaceEnd)) return null;
  if (replaceStart < 0 || replaceEnd <= replaceStart) return null;
  if (replaceEnd - replaceStart > 240) return null;
  return { start: replaceStart, end: replaceEnd };
}

export function clampUnit(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return undefined;
  if (n < 0 || n > 1) return undefined;
  return n;
}
