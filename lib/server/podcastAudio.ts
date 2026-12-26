/**
 * Convert Gemini TTS output to MP3 with a pure-JS encoder.
 * No native ffmpeg binary, so Vercel serverless can encode without postinstall.
 */

import { deflateSync } from 'zlib';
import { PODCAST_PIPELINE_MAX_SEC } from '@/lib/podcasts/model';

export type ProcessedPodcastAudio = {
  mp3: Buffer;
  durationSec: number;
};

export const PODCAST_MP3_KBPS = 80;
export const PODCAST_PCM_RATE = 24000;
const MP3_FRAME_SAMPLES = 1152;
const POSTER_SIZE = 1024;
const POSTER_RGB = { r: 0x14, g: 0x14, b: 0x1c };

type PcmAudio = {
  samples: Int16Array;
  sampleRate: number;
};

function pcmToWav(pcm: Buffer, sampleRate = PODCAST_PCM_RATE, channels = 1, bits = 16): Buffer {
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
  const rate = rateMatch ? Number(rateMatch[1]) : PODCAST_PCM_RATE;
  return pcmToWav(bytes, Number.isFinite(rate) && rate > 0 ? rate : PODCAST_PCM_RATE);
}

function mimeSampleRate(mimeType: string): number {
  const rateMatch = mimeType.match(/rate=(\d+)/i);
  const rate = rateMatch ? Number(rateMatch[1]) : PODCAST_PCM_RATE;
  return Number.isFinite(rate) && rate > 0 ? rate : PODCAST_PCM_RATE;
}

function bufferToInt16(pcm: Buffer): Int16Array {
  const even = pcm.length - (pcm.length % 2);
  const copy = Buffer.alloc(even);
  pcm.copy(copy, 0, 0, even);
  return new Int16Array(copy.buffer, copy.byteOffset, even / 2);
}

function readWavPcm(wav: Buffer): PcmAudio {
  if (wav.subarray(0, 4).toString('ascii') !== 'RIFF' || wav.subarray(8, 12).toString('ascii') !== 'WAVE') {
    throw new Error('Podcast audio is not a WAV file.');
  }
  let offset = 12;
  let sampleRate = PODCAST_PCM_RATE;
  let channels = 1;
  let bits = 16;
  let data: Buffer | null = null;
  while (offset + 8 <= wav.length) {
    const id = wav.subarray(offset, offset + 4).toString('ascii');
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = Math.min(wav.length, start + size);
    if (id === 'fmt ' && size >= 16) {
      const format = wav.readUInt16LE(start);
      channels = wav.readUInt16LE(start + 2);
      sampleRate = wav.readUInt32LE(start + 4);
      bits = wav.readUInt16LE(start + 14);
      if (format !== 1) throw new Error('Podcast audio must be PCM WAV.');
    } else if (id === 'data') {
      data = wav.subarray(start, end);
    }
    offset = start + size + (size % 2);
  }
  if (!data) throw new Error('Podcast WAV is missing audio data.');
  if (bits !== 16) throw new Error('Podcast audio must be 16-bit PCM.');
  if (channels !== 1 && channels !== 2) throw new Error('Podcast audio must be mono or stereo.');
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) sampleRate = PODCAST_PCM_RATE;
  const interleaved = bufferToInt16(data);
  if (channels === 1) return { samples: interleaved, sampleRate };
  const frames = Math.floor(interleaved.length / 2);
  const mono = new Int16Array(frames);
  for (let i = 0; i < frames; i++) {
    mono[i] = Math.round((interleaved[i * 2] + interleaved[i * 2 + 1]) / 2);
  }
  return { samples: mono, sampleRate };
}

export function pcmFromPodcastAudio(bytes: Buffer, mimeType: string): PcmAudio {
  if (bytes.subarray(0, 4).toString('ascii') === 'RIFF') return readWavPcm(bytes);
  return { samples: bufferToInt16(bytes), sampleRate: mimeSampleRate(mimeType) };
}

export function pcmDurationSec(sampleCount: number, sampleRate: number): number {
  if (!Number.isFinite(sampleCount) || !Number.isFinite(sampleRate) || sampleRate <= 0) return 0;
  return sampleCount / sampleRate;
}

function trimPcm(samples: Int16Array, sampleRate: number): Int16Array {
  const maxSamples = Math.floor(PODCAST_PIPELINE_MAX_SEC * sampleRate);
  if (samples.length <= maxSamples) return samples;
  return samples.subarray(0, maxSamples);
}

type Mp3EncoderInstance = {
  encodeBuffer(left: Int16Array, right?: Int16Array): Uint8Array;
  flush(): Uint8Array;
};

type Mp3EncoderCtor = new (channels: number, sampleRate: number, kbps: number) => Mp3EncoderInstance;

async function mp3EncoderClass(): Promise<Mp3EncoderCtor> {
  const lame = await import('@breezystack/lamejs');
  const mod = lame as unknown as {
    Mp3Encoder?: Mp3EncoderCtor;
    default?: { Mp3Encoder?: Mp3EncoderCtor };
  };
  const Ctor = mod.Mp3Encoder ?? mod.default?.Mp3Encoder;
  if (typeof Ctor !== 'function') throw new Error('MP3 encoder is unavailable.');
  return Ctor;
}

export async function encodePcmToMp3(
  samples: Int16Array,
  sampleRate: number,
  kbps = PODCAST_MP3_KBPS
): Promise<Buffer> {
  if (samples.length === 0) throw new Error('Podcast audio is empty.');
  const Encoder = await mp3EncoderClass();
  const encoder = new Encoder(1, sampleRate, kbps);
  const chunks: Buffer[] = [];
  for (let i = 0; i < samples.length; i += MP3_FRAME_SAMPLES) {
    const slice = samples.subarray(i, Math.min(i + MP3_FRAME_SAMPLES, samples.length));
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) {
      chunks.push(Buffer.from(encoded.buffer, encoded.byteOffset, encoded.byteLength));
    }
  }
  const tail = encoder.flush();
  if (tail.length > 0) {
    chunks.push(Buffer.from(tail.buffer, tail.byteOffset, tail.byteLength));
  }
  const mp3 = Buffer.concat(chunks);
  if (mp3.length === 0) throw new Error('Could not encode podcast audio.');
  return mp3;
}

export function isMp3FrameSync(bytes: Buffer): boolean {
  if (bytes.length < 2) return false;
  if (bytes.subarray(0, 3).toString('ascii') === 'ID3') return true;
  return bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
}

export async function processPodcastAudio(
  bytes: Buffer,
  mimeType: string
): Promise<ProcessedPodcastAudio> {
  const pcm = pcmFromPodcastAudio(bytes, mimeType);
  const samples = trimPcm(pcm.samples, pcm.sampleRate);
  const mp3 = await encodePcmToMp3(samples, pcm.sampleRate);
  const durationSec = Math.max(1, Math.round(pcmDurationSec(samples.length, pcm.sampleRate)));
  return { mp3, durationSec };
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length, 0);
  header.write(type, 4, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([header.subarray(4), data])), 0);
  return Buffer.concat([header, data, crc]);
}

function encodeSolidPng(size: number, color: { r: number; g: number; b: number }): Buffer {
  const stride = 1 + size * 3;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const i = row + 1 + x * 3;
      raw[i] = color.r;
      raw[i + 1] = color.g;
      raw[i + 2] = color.b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export async function renderPodcastPosterPng(_input: {
  title: string;
  topic: string;
  seriesTitle: string;
}): Promise<Buffer> {
  return encodeSolidPng(POSTER_SIZE, POSTER_RGB);
}
