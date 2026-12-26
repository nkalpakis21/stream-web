/**
 * Gemini REST client. Uses GEMINI_API_KEY. TTS requires v1beta.
 */

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export const GEMINI_TEXT_MODEL = process.env.GEMINI_TEXT_MODEL?.trim() || 'gemini-3.8-flash';
export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';

export function geminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key || null;
}

export function isGeminiConfigured(): boolean {
  return Boolean(geminiApiKey());
}

type GeminiPart = {
  text?: string;
  speechMetadata?: { speaker?: string; style?: string };
  inlineData?: { mimeType?: string; data?: string };
  inline_data?: { mime_type?: string; data?: string };
};

type GeminiResponse = {
  candidates?: Array<{
    content?: { parts?: GeminiPart[] };
  }>;
  error?: { message?: string };
};

async function generateContent(model: string, body: unknown): Promise<GeminiResponse> {
  const key = geminiApiKey();
  if (!key) {
    throw new Error('Podcast generation is not configured.');
  }
  const response = await fetch(`${GEMINI_BASE}/models/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': key,
    },
    body: JSON.stringify(body),
  });
  const json = (await response.json()) as GeminiResponse;
  if (!response.ok) {
    throw new Error(json.error?.message || `Gemini request failed (${response.status})`);
  }
  return json;
}

function geminiTextFromResponse(json: GeminiResponse): string {
  const text = json.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') ?? '';
  if (!text.trim()) {
    throw new Error('Gemini returned an empty script.');
  }
  return text;
}

async function requestGeminiText(prompt: string, useGoogleSearch: boolean): Promise<string> {
  const json = await generateContent(GEMINI_TEXT_MODEL, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    ...(useGoogleSearch ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: {
      temperature: 0.8,
      ...(useGoogleSearch ? {} : { responseMimeType: 'application/json' }),
    },
  });
  return geminiTextFromResponse(json);
}

export async function generateGeminiText(
  prompt: string,
  options?: { useGoogleSearch?: boolean }
): Promise<string> {
  if (options?.useGoogleSearch) {
    try {
      return await requestGeminiText(prompt, true);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      console.warn('[gemini] Google Search grounding failed; falling back to ungrounded JSON.', message);
      return requestGeminiText(prompt, false);
    }
  }
  return requestGeminiText(prompt, false);
}

export type TtsTurn = {
  speaker: string;
  text: string;
  style?: string;
};

export async function synthesizeGeminiSpeech(input: {
  turns: TtsTurn[];
  speakerMode: 'solo' | 'conversation';
  hostNames: string[];
  voiceIds: string[];
}): Promise<{ bytes: Buffer; mimeType: string }> {
  const parts = input.turns.map(turn => ({
    text: turn.text,
    speechMetadata: {
      speaker: turn.speaker,
      ...(turn.style ? { style: turn.style } : {}),
    },
  }));

  const speechConfig =
    input.speakerMode === 'solo'
      ? {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: input.voiceIds[0] },
          },
        }
      : {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              {
                speaker: input.hostNames[0],
                voiceConfig: { prebuiltVoiceConfig: { voiceName: input.voiceIds[0] } },
              },
              {
                speaker: input.hostNames[1],
                voiceConfig: { prebuiltVoiceConfig: { voiceName: input.voiceIds[1] } },
              },
            ],
          },
        };

  const json = await generateContent(GEMINI_TTS_MODEL, {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig,
    },
  });

  const audioPart = json.candidates?.[0]?.content?.parts?.find(
    part => part.inlineData?.data || part.inline_data?.data
  );
  const data = audioPart?.inlineData?.data || audioPart?.inline_data?.data;
  const mimeType =
    audioPart?.inlineData?.mimeType || audioPart?.inline_data?.mime_type || 'audio/wav';
  if (!data) {
    throw new Error('Gemini TTS returned no audio.');
  }
  return { bytes: Buffer.from(data, 'base64'), mimeType };
}
