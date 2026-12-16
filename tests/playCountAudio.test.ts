import './firebase-client-env';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { observePlayResult, playingElementSrc } from '../lib/player/playAttempt';
import {
  armAfterToggle,
  audioSrcMatches,
  blockedAfter,
  createAudiblePlayCounter,
  shouldArmPlay,
} from '../lib/utils/playTracking';
import { bindPlayerAudio, startPlayerAudio } from '../lib/player/boundAudio';

const OLD_URL = 'https://cdn.example/old.mp3';
const NEXT_URL = 'https://cdn.example/next.mp3';

function abortError(): Error {
  const error = new Error('The play() request was interrupted');
  error.name = 'AbortError';
  return error;
}

function notAllowedError(): Error {
  const error = new Error('play() failed because the user didn\'t interact');
  error.name = 'NotAllowedError';
  return error;
}

interface FakeAudio {
  src: string;
  currentSrc: string;
  paused: boolean;
  play: () => Promise<void>;
  addEventListener: (type: string, listener: () => void) => void;
  dispatch: (type: string) => void;
  rejectPlay: (error: Error) => void;
  allowPlay: () => void;
}

function createFakeAudio(src: string): FakeAudio {
  const listeners = new Map<string, Set<() => void>>();
  let playResult: Promise<void> = Promise.resolve();
  const audio: FakeAudio = {
    src,
    currentSrc: src,
    paused: true,
    play() {
      return playResult;
    },
    addEventListener(type, listener) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    dispatch(type) {
      if (type === 'playing') audio.paused = false;
      listeners.get(type)?.forEach((listener) => listener());
    },
    rejectPlay(error) {
      audio.paused = true;
      playResult = Promise.reject(error);
    },
    allowPlay() {
      playResult = Promise.resolve().then(() => {
        audio.paused = false;
      });
    },
  };
  return audio;
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('play count audio events', () => {
  it('does not credit the new song when a stale playing event reports the old src', () => {
    const counter = createAudiblePlayCounter();
    const audio = createFakeAudio(OLD_URL);
    const credits: string[] = [];
    audio.addEventListener('playing', () => {
      const heard = counter.playing(playingElementSrc(audio));
      if (heard) credits.push(heard.songId);
    });

    counter.arm('old-song', OLD_URL);
    audio.dispatch('playing');
    counter.arm('new-song', NEXT_URL);
    audio.currentSrc = OLD_URL;
    audio.dispatch('playing');
    assert.deepEqual(credits, ['old-song']);
    audio.src = NEXT_URL;
    audio.currentSrc = NEXT_URL;
    audio.dispatch('playing');

    assert.deepEqual(credits, ['old-song', 'new-song']);
  });

  it('counts the next song once when the previous play() aborts', async () => {
    const counter = createAudiblePlayCounter();
    const audio = createFakeAudio(OLD_URL);
    const credits: string[] = [];
    audio.addEventListener('playing', () => {
      const heard = counter.playing(playingElementSrc(audio));
      if (heard) credits.push(heard.songId);
    });

    counter.arm('old-song', OLD_URL);
    audio.rejectPlay(abortError());
    observePlayResult(audio, () => {
      counter.block();
    });
    counter.arm('next-song', NEXT_URL);
    audio.src = NEXT_URL;
    audio.currentSrc = NEXT_URL;
    await flush();
    audio.allowPlay();
    audio.dispatch('playing');
    audio.dispatch('playing');

    assert.deepEqual(credits, ['next-song']);
  });

  it('counts once when a blocked autoplay is started with the play button', async () => {
    const counter = createAudiblePlayCounter();
    const audio = createFakeAudio(NEXT_URL);
    const credits: string[] = [];
    audio.addEventListener('playing', () => {
      const heard = counter.playing(playingElementSrc(audio));
      if (heard) credits.push(heard.songId);
    });

    let isPlaying = true;
    let ended = false;
    let blocked = false;
    const songId = 'next-song';
    counter.arm(songId, NEXT_URL);
    audio.rejectPlay(notAllowedError());
    observePlayResult(audio, () => {
      counter.block();
      blocked = true;
      isPlaying = false;
    });
    await flush();
    assert.deepEqual(credits, []);

    const wasPlaying = isPlaying;
    const nextPlaying = !wasPlaying;
    const decision = armAfterToggle({
      nextPlaying,
      ended,
      blocked,
      songId,
      audioUrl: NEXT_URL,
    });
    ended = decision.ended;
    blocked = decision.blocked;
    if (
      decision.arm &&
      shouldArmPlay({
        songId: decision.arm.songId,
        audioUrl: decision.arm.audioUrl,
        force: decision.arm.force,
        isPlaying: wasPlaying,
        currentSongId: songId,
        currentAudioUrl: NEXT_URL,
      })
    ) {
      counter.arm(decision.arm.songId, decision.arm.audioUrl, decision.arm.force);
    }
    isPlaying = nextPlaying;
    audio.allowPlay();
    observePlayResult(audio, () => {
      counter.block();
      blocked = true;
      isPlaying = false;
    });
    audio.dispatch('playing');

    assert.equal(isPlaying, true);
    assert.deepEqual(credits, ['next-song']);
  });

  it('counts a new song once after a blocked start, including pause and resume', async () => {
    const counter = createAudiblePlayCounter();
    const first = createFakeAudio(OLD_URL);
    const next = createFakeAudio(NEXT_URL);
    const credits: string[] = [];
    let blocked = false;
    let ended = false;
    let isPlaying = false;
    let song = { songId: 'old-song', audioUrl: OLD_URL };

    const notePlaying = (audio: FakeAudio) => {
      const heard = counter.playing(playingElementSrc(audio));
      if (!heard) return;
      blocked = blockedAfter('credit');
      credits.push(heard.songId);
    };
    first.addEventListener('playing', () => notePlaying(first));
    next.addEventListener('playing', () => notePlaying(next));

    const playSong = (audio: FakeAudio, songId: string, url: string, reject?: Error) => {
      blocked = blockedAfter('start');
      song = { songId, audioUrl: url };
      isPlaying = true;
      counter.arm(songId, url);
      if (reject) {
        audio.rejectPlay(reject);
        observePlayResult(audio, () => {
          counter.block();
          blocked = blockedAfter('blocked');
          isPlaying = false;
        });
      }
    };

    playSong(first, 'old-song', OLD_URL, notAllowedError());
    await flush();
    assert.deepEqual(credits, []);

    playSong(next, 'next-song', NEXT_URL);
    next.dispatch('playing');
    assert.deepEqual(credits, ['next-song']);

    const pause = armAfterToggle({
      nextPlaying: false,
      ended,
      blocked,
      songId: song.songId,
      audioUrl: song.audioUrl,
    });
    ended = pause.ended;
    blocked = pause.blocked;
    isPlaying = false;
    assert.equal(pause.arm, null);

    const wasPlaying = isPlaying;
    const resume = armAfterToggle({
      nextPlaying: true,
      ended,
      blocked,
      songId: song.songId,
      audioUrl: song.audioUrl,
    });
    ended = resume.ended;
    blocked = resume.blocked;
    if (
      resume.arm &&
      shouldArmPlay({
        songId: resume.arm.songId,
        audioUrl: resume.arm.audioUrl,
        force: resume.arm.force,
        isPlaying: wasPlaying,
        currentSongId: song.songId,
        currentAudioUrl: song.audioUrl,
      })
    ) {
      counter.arm(resume.arm.songId, resume.arm.audioUrl, resume.arm.force);
    }
    isPlaying = true;
    next.dispatch('playing');

    assert.deepEqual(credits, ['next-song']);
  });

  it('counts a stub song whose armed url is relative', () => {
    const base = 'https://streamstar.test/listen';
    const relative = '/audio/stub.mp3';
    const absolute = 'https://streamstar.test/audio/stub.mp3';
    const previous = globalThis.window;
    (globalThis as { window?: { location: { href: string } } }).window = {
      location: { href: base },
    };
    try {
      assert.equal(audioSrcMatches(absolute, relative), true);
      const counter = createAudiblePlayCounter();
      counter.arm('stub', relative);
      assert.deepEqual(counter.playing(absolute), { songId: 'stub', audioUrl: relative });

      const assigned: string[] = [];
      const audio = {
        getAttribute: () => absolute,
        set src(value: string) {
          assigned.push(value);
        },
        play: () => Promise.resolve(),
      };
      bindPlayerAudio(audio as unknown as HTMLAudioElement);
      return startPlayerAudio(relative).then(() => {
        assert.deepEqual(assigned, []);
      });
    } finally {
      bindPlayerAudio(null);
      globalThis.window = previous;
    }
  });
});
