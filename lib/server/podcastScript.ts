import {
  LENGTH_WORD_TARGETS,
  type LengthPreset,
  type PodcastFormat,
  type SpeakerMode,
} from '@/lib/podcasts/model';
import { generateGeminiText } from './gemini';

export type ScriptTurn = {
  speaker: string;
  text: string;
  style?: string;
};

export type GeneratedScript = {
  title: string;
  turns: ScriptTurn[];
  scriptText: string;
};

function extractJson(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : trimmed;
  return JSON.parse(body);
}

export function parseGeneratedScript(
  raw: string,
  hostNames: string[],
  speakerMode: SpeakerMode
): GeneratedScript {
  const parsed = extractJson(raw) as {
    title?: unknown;
    turns?: Array<{ speaker?: unknown; text?: unknown; style?: unknown }>;
  };
  const title = typeof parsed.title === 'string' ? parsed.title.trim().slice(0, 120) : '';
  const allowed = new Set(hostNames);
  const turns: ScriptTurn[] = [];
  for (const turn of parsed.turns ?? []) {
    const text = typeof turn.text === 'string' ? turn.text.trim() : '';
    if (!text) continue;
    let speaker = typeof turn.speaker === 'string' ? turn.speaker.trim() : hostNames[0];
    if (!allowed.has(speaker)) speaker = hostNames[0];
    if (speakerMode === 'solo') speaker = hostNames[0];
    turns.push({
      speaker,
      text,
      style: typeof turn.style === 'string' ? turn.style.trim().slice(0, 80) : undefined,
    });
  }
  if (turns.length === 0) {
    throw new Error('Script had no spoken turns.');
  }
  const scriptText = turns.map(turn => `${turn.speaker}: ${turn.text}`).join('\n\n');
  return { title, turns, scriptText };
}

export async function generatePodcastScript(input: {
  seriesTitle: string;
  seriesDescription: string;
  topicPrompt: string;
  speakerMode: SpeakerMode;
  hostNames: string[];
  format: PodcastFormat;
  lengthPreset: LengthPreset;
  titleHint?: string;
}): Promise<GeneratedScript> {
  const words = LENGTH_WORD_TARGETS[input.lengthPreset];
  const hosts = input.hostNames.join(' and ');
  const prompt = [
    'Write a spoken podcast script as JSON only.',
    `Series: ${input.seriesTitle}.`,
    input.seriesDescription ? `Series description: ${input.seriesDescription}` : '',
    `Episode topic (user prompt): ${input.topicPrompt}`,
    input.titleHint ? `Preferred title: ${input.titleHint}` : 'Invent a short episode title.',
    `Speaker mode: ${input.speakerMode}. Hosts: ${hosts}.`,
    `Format: ${input.format}.`,
    `Target length: about ${words} spoken words (${input.lengthPreset === '5min' ? '5' : '3'} minutes). Stay within 6 minutes when spoken.`,
    'JSON shape: {"title":"...","turns":[{"speaker":"Host Name","text":"verbatim spoken words","style":"warm and clear"}]}',
    'Rules:',
    '- text is a verbatim transcript. No stage directions inside text.',
    '- Use the host names exactly as speaker values.',
    input.speakerMode === 'solo'
      ? '- One speaker only.'
      : '- Exactly two speakers. Alternate naturally.',
    '- No ads, no URLs, no song lyrics, no hate, no sexual content.',
    '- Return JSON only.',
  ]
    .filter(Boolean)
    .join('\n');

  const raw = await generateGeminiText(prompt);
  return parseGeneratedScript(raw, input.hostNames, input.speakerMode);
}
