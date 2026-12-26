/**
 * Convert Gemini TTS output to MP3 normalized to -16 LUFS.
 * Prefers system ffmpeg, then ffmpeg-static when installed.
 */

import { spawn } from 'child_process';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { join } from 'path';
import { PODCAST_PIPELINE_MAX_SEC } from '@/lib/podcasts/model';

export type ProcessedPodcastAudio = {
  mp3: Buffer;
  durationSec: number;
};

function ffmpegBin(): string {
  if (process.env.FFMPEG_PATH?.trim()) return process.env.FFMPEG_PATH.trim();
  try {
    const require = createRequire(import.meta.url);
    const staticPath = require('ffmpeg-static') as string | null;
    if (staticPath) return staticPath;
  } catch {
    // fall through
  }
  return 'ffmpeg';
}

function run(bin: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => {
      stdout += String(chunk);
    });
    child.stderr.on('data', chunk => {
      stderr += String(chunk);
    });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(stderr.slice(-400) || `ffmpeg exited ${code}`));
    });
  });
}

function pcmToWav(pcm: Buffer, sampleRate = 24000, channels = 1, bits = 16): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bits) / 8;
  const blockAlign = (channels * bits) / 8;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bits, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function ensureWav(bytes: Buffer, mimeType: string): Buffer {
  if (bytes.subarray(0, 4).toString('ascii') === 'RIFF') return bytes;
  const rateMatch = mimeType.match(/rate=(\d+)/i);
  const rate = rateMatch ? Number(rateMatch[1]) : 24000;
  return pcmToWav(bytes, Number.isFinite(rate) && rate > 0 ? rate : 24000);
}

async function probeDurationSec(bin: string, filePath: string): Promise<number> {
  const probe = bin.endsWith('ffmpeg') ? bin.replace(/ffmpeg$/, 'ffprobe') : 'ffprobe';
  try {
    const { stdout } = await run(probe, [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    const value = Number(stdout.trim());
    if (Number.isFinite(value) && value > 0) return value;
  } catch {
    // fall through to ffmpeg decode
  }
  const { stderr } = await run(bin, ['-i', filePath, '-f', 'null', '-']);
  const match = stderr.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

export async function processPodcastAudio(
  bytes: Buffer,
  mimeType: string
): Promise<ProcessedPodcastAudio> {
  const wav = ensureWav(bytes, mimeType);
  const dir = await mkdtemp(join(tmpdir(), 'podcast-'));
  const wavPath = join(dir, 'in.wav');
  const mp3Path = join(dir, 'out.mp3');
  const bin = ffmpegBin();
  try {
    await writeFile(wavPath, wav);
    await run(bin, [
      '-y',
      '-i',
      wavPath,
      '-af',
      'loudnorm=I=-16:TP=-1.5:LRA=11',
      '-codec:a',
      'libmp3lame',
      '-q:a',
      '4',
      mp3Path,
    ]);
    let durationSec = await probeDurationSec(bin, mp3Path);
    if (durationSec > PODCAST_PIPELINE_MAX_SEC) {
      const trimmed = join(dir, 'trim.mp3');
      await run(bin, ['-y', '-i', mp3Path, '-t', String(PODCAST_PIPELINE_MAX_SEC), '-c', 'copy', trimmed]);
      durationSec = PODCAST_PIPELINE_MAX_SEC;
      const mp3 = await readFile(trimmed);
      return { mp3, durationSec: Math.round(durationSec) };
    }
    const mp3 = await readFile(mp3Path);
    return { mp3, durationSec: Math.max(1, Math.round(durationSec)) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function renderPodcastPosterPng(input: {
  title: string;
  topic: string;
  seriesTitle: string;
}): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'podcast-cover-'));
  const outPath = join(dir, 'poster.png');
  const bin = ffmpegBin();
  const title = escapeDrawtext(input.title.slice(0, 48) || 'Podcast');
  const topic = escapeDrawtext(input.topic.slice(0, 72));
  const series = escapeDrawtext(input.seriesTitle.slice(0, 40));
  try {
    await run(bin, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x14141C:s=1024x1024:d=1',
      '-vf',
      [
        `drawtext=text='${series}':fontcolor=0x8B8896:fontsize=36:x=(w-text_w)/2:y=280`,
        `drawtext=text='${title}':fontcolor=0xF5F4F8:fontsize=56:x=(w-text_w)/2:y=430`,
        `drawtext=text='${topic}':fontcolor=0xE8E6F2:fontsize=32:x=(w-text_w)/2:y=560`,
      ].join(','),
      '-frames:v',
      '1',
      outPath,
    ]);
    return await readFile(outPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function escapeDrawtext(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'").replace(/%/g, '');
}
