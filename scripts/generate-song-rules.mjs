#!/usr/bin/env node
/**
 * Write the iOS copy of the shared song rules.
 * Usage: node scripts/generate-song-rules.mjs [outFile]
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(root, 'lib/create/songRules.ts');
const source = readFileSync(sourcePath, 'utf8');
const hash = createHash('sha256').update(source).digest('hex');

function readConst(name) {
  const match = source.match(new RegExp(`export const ${name} = ([^;]+);`));
  if (!match) throw new Error(`Missing ${name} in songRules.ts`);
  return match[1].trim();
}

const names = [
  'SONG_RULES_VERSION',
  'SONG_PROMPT_MAX',
  'SONG_LYRICS_MAX',
  'SONG_TITLE_MAX',
  'MUSIC_STYLE_MAX_LENGTH',
  'VOCAL_STYLE_MAX',
  'ARTIST_NAME_MIN',
  'ARTIST_NAME_MAX',
  'SONG_SHELL_PROMPT_MAX',
  'SONG_SHELL_LYRICS_MAX',
];

const body = `/**
 * Generated from stream-web lib/create/songRules.ts.
 * Do not edit. Run scripts/generate-song-rules.mjs and copy the result.
 */
export const SONG_RULES_HASH = '${hash}';
${names.map(name => `export const ${name} = ${readConst(name)};`).join('\n')}

export const TRIM_NOTICE = {
  prompt: 'Shortened to fit 1,000 characters',
  lyrics: 'Shortened to fit 5,000 characters',
  title: 'Shortened to fit 300 characters',
  style: 'Shortened to fit 1,000 characters',
  vocal: 'Shortened to fit 280 characters',
  artist: 'Shortened to fit 50 characters',
} as const;

export function fitUserText(text: string, max: number, trimToBoundary: (text: string, max: number) => string): { text: string; trimmed: boolean } {
  if (text.length <= max) return { text, trimmed: false };
  return { text: trimToBoundary(text, max), trimmed: true };
}
`;

const out = process.argv[2] ? resolve(process.argv[2]) : resolve(root, 'generated/songRules.ios.ts');
writeFileSync(out, body);
console.log(hash);
