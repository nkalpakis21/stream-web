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

const PODCAST_PROMPT_TIME_ZONE = 'America/New_York';

function formatPodcastPromptDate(now: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: PODCAST_PROMPT_TIME_ZONE,
  }).format(now);
}

function extractJson(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Grounded Gemini replies may wrap JSON in fences or brief prose.
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : trimmed).trim();
  try {
    return JSON.parse(body);
  } catch {
    // Fall through to the outermost object if the body still has surrounding text.
  }

  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return JSON.parse(body.slice(start, end + 1));
  }
  throw new SyntaxError('Could not parse podcast script JSON.');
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
  now?: Date;
}): Promise<GeneratedScript> {
  const words = LENGTH_WORD_TARGETS[input.lengthPreset];
  const hosts = input.hostNames.join(' and ');
  const today = formatPodcastPromptDate(input.now ?? new Date());
  const prompt = [
    'Write a spoken podcast script as JSON only.',
    `Today's date: ${today}`,
    `Series: ${input.seriesTitle}.`,
    input.seriesDescription ? `Series description: ${input.seriesDescription}` : '',
    `Episode topic (user prompt): ${input.topicPrompt}`,
    input.titleHint ? `Preferred title: ${input.titleHint}` : 'Invent a short episode title.',
    `Speaker mode: ${input.speakerMode}. Hosts: ${hosts}.`,
    `Format: ${input.format}.`,
    `Target length: about ${words} spoken words (${input.lengthPreset === '5min' ? '5' : '3'} minutes). Stay within 6 minutes when spoken.`,
    'JSON shape: {"title":"...","turns":[{"speaker":"Host Name","text":"verbatim spoken words","style":"warm and clear"}]}',
    'Real-time research:',
    "- Before writing the script, determine what real-time or recent information is most relevant to the episode topic (such as latest news, game schedules, scores, rosters, standings, releases, stats, prices, announcements, or current developments as of today's date).",
    "- Use Google Search to gather and verify the most current facts as of today's date, and weave them naturally into the hosts' conversation.",
    '- Never read URLs, markdown links, citation brackets like [1], or say "according to my search".',
    '- Never fabricate recent scores, dates, or breaking events if live search does not confirm them.',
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

  const raw = await generateGeminiText(prompt, { useGoogleSearch: true });
  try {
    return parseGeneratedScript(raw, input.hostNames, input.speakerMode);
  } catch {
    const fallback = await generateGeminiText(prompt, { useGoogleSearch: false });
    return parseGeneratedScript(fallback, input.hostNames, input.speakerMode);
  }
}
