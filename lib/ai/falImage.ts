/**
 * Fal still-image request mapping.
 * Default models are Google Nano Banana 3. A Flux model id, including one
 * set through the older FAL_FLUX_COVER_* env vars, keeps the Flux payload.
 */

export const NANO_BANANA_3_MODEL = 'google/nano-banana-3';
export const NANO_BANANA_3_EDIT_MODEL = 'google/nano-banana-3/edit';

export function isFluxFalModel(model: string): boolean {
  return /flux/i.test(model);
}

export interface FalStillImageInput {
  model: string;
  prompt: string;
  systemPrompt?: string;
  imageUrl?: string;
  numImages: number;
  fluxStrength?: number;
  enableWebSearch?: boolean;
  enableImageSearch?: boolean;
}

function withSystemRules(prompt: string, systemPrompt?: string): string {
  const rules = systemPrompt?.trim();
  if (!rules) return prompt;
  return `${rules} ${prompt}`.trim();
}

export function buildFalStillImageInput(input: FalStillImageInput): Record<string, unknown> {
  const imageUrl = input.imageUrl?.trim();
  const systemPrompt = input.systemPrompt?.trim();

  if (isFluxFalModel(input.model)) {
    if (imageUrl) {
      return {
        prompt: withSystemRules(input.prompt, systemPrompt),
        image_url: imageUrl,
        num_images: input.numImages,
        strength: input.fluxStrength ?? 0.7,
        output_format: 'jpeg',
      };
    }
    return {
      prompt: withSystemRules(input.prompt, systemPrompt),
      image_size: 'square_hd',
      num_images: input.numImages,
      output_format: 'jpeg',
    };
  }

  const payload: Record<string, unknown> = {
    prompt: input.prompt,
    aspect_ratio: '1:1',
    resolution: '1K',
    num_images: input.numImages,
    output_format: 'jpeg',
    thinking_level: 'medium',
    safety_tolerance: '4',
    enable_web_search: input.enableWebSearch ?? true,
    enable_image_search: input.enableImageSearch ?? true,
  };
  if (systemPrompt) payload.system_prompt = systemPrompt;
  if (imageUrl) payload.image_urls = [imageUrl];
  return payload;
}
