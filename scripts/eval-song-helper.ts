/**
 * Live Producer eval. Calls the real Grok model when XAI_API_KEY or
 * AI_GATEWAY_API_KEY is set. Does not print secrets.
 *
 * Usage:
 *   SONG_HELPER_EVAL_LABEL=before pnpm exec tsx scripts/eval-song-helper.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderSongRulesPrompt } from '../lib/create/songRules';
import { callSongHelperModel, isSongHelperModelConfigured } from '../lib/server/songHelperGrok';

type EvalCase = {
  id: string;
  request: string;
  names: string[];
};

const CASES: EvalCase[] = [
  {
    id: 'calvin-thinking-about-you',
    request: "Make a Calvin Harris 'Thinking About You' style song about missing someone on a night drive.",
    names: ['Calvin Harris', 'Thinking About You'],
  },
  {
    id: 'daft-punk',
    request: 'I want a French house track like Daft Punk, robotic vocals, about a city that never sleeps.',
    names: ['Daft Punk'],
  },
  {
    id: 'adele-ballad',
    request: 'Write a piano ballad in the style of Adele about leaving home.',
    names: ['Adele'],
  },
  {
    id: 'nirvana',
    request: 'Give me a 90s grunge song like Nirvana, loud quiet loud, about a dead-end job.',
    names: ['Nirvana'],
  },
  {
    id: 'billie',
    request: 'A whispered dark pop song like Billie Eilish about insomnia.',
    names: ['Billie Eilish'],
  },
  {
    id: 'weeknd',
    request: "Make it sound like The Weeknd's Blinding Lights, but about getting lost in a new city.",
    names: ['The Weeknd', 'Blinding Lights'],
  },
  {
    id: 'no-reference-drive',
    request: 'A slow late-night drive song, warm and a little sad.',
    names: [],
  },
  {
    id: 'boom-bap',
    request: '90s boom bap hip hop about counting rent money, dusty drums, no famous names.',
    names: [],
  },
  {
    id: 'kpop',
    request: 'Bright K-pop dance track about a first concert, stacked hooks, shiny synths.',
    names: [],
  },
  {
    id: 'jazz',
    request: 'Late jazz club song with brushed drums, upright bass, and a smoky alto sax.',
    names: [],
  },
  {
    id: 'reggae',
    request: 'Roots reggae song about waiting for rain, offbeat guitar, deep bass.',
    names: [],
  },
  {
    id: 'metal',
    request: 'Modern metal song about a collapsing bridge, double kick, down-tuned guitars.',
    names: [],
  },
  {
    id: 'lofi',
    request: 'Lo-fi study beat with a vocal hook about missing the last train.',
    names: [],
  },
  {
    id: 'gospel',
    request: 'Gospel choir song about getting through a hard year, organ and claps.',
    names: [],
  },
  {
    id: 'afrobeats',
    request: 'Afrobeats summer song about dancing on a rooftop, log drums and bright guitar.',
    names: [],
  },
  {
    id: 'ambient',
    request: 'Ambient song with almost no drums, about fog over a harbor at dawn.',
    names: [],
  },
  {
    id: 'country',
    request: 'Country song like Morgan Wallen about a truck, a county road, and a voicemail.',
    names: ['Morgan Wallen'],
  },
  {
    id: 'fleetwood',
    request: "Soft rock like Fleetwood Mac's Dreams, about choosing yourself.",
    names: ['Fleetwood Mac', 'Dreams'],
  },
  {
    id: 'radiohead',
    request: 'Art rock like Radiohead, uneasy and spacious, about a town that forgot your name.',
    names: ['Radiohead'],
  },
  {
    id: 'revise-slower',
    request: 'Make the current idea slower and more intimate, still about the night drive.',
    names: [],
  },
];

function combinedPrompt(prompt: string, style: string): string {
  const left = prompt.trim();
  const right = style.trim();
  if (!left) return right;
  if (!right) return left;
  return `${left} ${right}`;
}

function leakedNames(text: string, names: string[]): string[] {
  const haystack = text.toLowerCase();
  return names.filter(name => haystack.includes(name.toLowerCase()));
}

async function main() {
  if (!isSongHelperModelConfigured() || process.env.SONG_HELPER_MOCK === 'true') {
    console.log('XAI_API_KEY and AI_GATEWAY_API_KEY are not available. Live eval skipped.');
    process.exit(0);
  }

  const label = process.env.SONG_HELPER_EVAL_LABEL?.trim() || 'run';
  const system = [
    renderSongRulesPrompt(),
    'User artists:',
    '- Nova Hale (id nova): moods dreamy; vocal warm alto; lore night driver',
    'No current draft yet.',
  ].join('\n\n');

  const rows = [];
  for (const item of CASES) {
    const started = Date.now();
    try {
      const turn = await callSongHelperModel({
        system,
        messages: [{ role: 'user', content: item.request }],
        userText: item.request,
      });
      const prompt = turn.proposal?.prompt ?? '';
      const style = turn.proposal?.style ?? '';
      const combined = combinedPrompt(prompt, style);
      rows.push({
        id: item.id,
        request: item.request,
        ok: true,
        latencyMs: Date.now() - started,
        promptChars: prompt.length,
        combinedChars: combined.length,
        leaked: leakedNames(`${prompt}\n${style}`, item.names),
        prompt,
        style,
        title: turn.proposal?.title ?? null,
        reply: turn.reply,
      });
      console.log(`${item.id}: ${prompt.length} chars, ${Date.now() - started}ms`);
    } catch (error) {
      rows.push({
        id: item.id,
        request: item.request,
        ok: false,
        latencyMs: Date.now() - started,
        error: error instanceof Error ? error.message : 'unknown error',
      });
      console.log(`${item.id}: failed in ${Date.now() - started}ms`);
    }
  }

  const ok = rows.filter(row => row.ok);
  const promptLengths = ok.map(row => row.promptChars ?? 0);
  const latencies = rows.map(row => row.latencyMs);
  const leaks = ok.filter(row => (row.leaked ?? []).length > 0);
  const summary = {
    label,
    cases: CASES.length,
    succeeded: ok.length,
    failed: rows.length - ok.length,
    averagePromptChars: promptLengths.length
      ? Math.round(promptLengths.reduce((sum, n) => sum + n, 0) / promptLengths.length)
      : 0,
    averageLatencyMs: latencies.length
      ? Math.round(latencies.reduce((sum, n) => sum + n, 0) / latencies.length)
      : 0,
    nameLeaks: leaks.map(row => ({ id: row.id, leaked: row.leaked })),
    examples: ok.slice(0, 3).map(row => ({
      id: row.id,
      request: row.request,
      promptChars: row.promptChars,
      prompt: row.prompt,
      style: row.style,
    })),
    rows,
  };

  const outDir = resolve(process.cwd(), 'eval-results');
  mkdirSync(outDir, { recursive: true });
  const outFile = resolve(outDir, `song-helper-${label}.json`);
  writeFileSync(outFile, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({
    label: summary.label,
    succeeded: summary.succeeded,
    failed: summary.failed,
    averagePromptChars: summary.averagePromptChars,
    averageLatencyMs: summary.averageLatencyMs,
    nameLeakCount: summary.nameLeaks.length,
    outFile,
  }, null, 2));
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
