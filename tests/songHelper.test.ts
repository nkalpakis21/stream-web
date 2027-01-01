import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { songHelperEnabled, songHelperFallbackOn } from '../lib/songHelper/flags';
import { nextSongHelperQuota, songHelperDayKey } from '../lib/server/songHelperQuota';
import { SONG_HELPER_COPY } from '../lib/songHelper/copy';
import { resolveProposalArtist } from '../lib/songHelper/artistPick';
import { isFunnelEvent } from '../lib/server/funnel';
import { songHelperMentionsReference, songHelperShouldSearch } from '../lib/server/songHelperSearch';

describe('song helper flag', () => {
  it('defaults off when the field is missing', () => {
    assert.equal(songHelperEnabled(undefined, false), false);
    assert.equal(songHelperEnabled(true, false), true);
    assert.equal(songHelperEnabled(false, true), false);
    assert.equal(songHelperFallbackOn({ vercelEnv: 'production', forceOn: 'true' }), false);
    assert.equal(songHelperFallbackOn({ vercelEnv: 'preview', forceOn: 'true' }), true);
  });
});

describe('song helper daily cap', () => {
  it('allows 30 messages and then blocks', () => {
    let state = null as { dayKey: string; dayCount: number } | null;
    const now = Date.parse('2026-12-29T15:00:00.000Z');
    for (let i = 0; i < 30; i += 1) {
      const next = nextSongHelperQuota(state, now, 0);
      assert.equal(next.ok, true);
      if (next.ok) state = next.state;
    }
    const blocked = nextSongHelperQuota(state, now, 0);
    assert.equal(blocked.ok, false);
  });

  it('resets on the next local day', () => {
    const evening = Date.parse('2026-12-29T23:30:00.000Z');
    assert.equal(songHelperDayKey(evening, 0), '2026-12-29');
    const next = nextSongHelperQuota({ dayKey: '2026-12-29', dayCount: 30 }, evening + 60 * 60 * 1000, 0);
    assert.equal(next.ok, true);
  });
});

describe('song helper copy and wiring', () => {
  it('uses the approved customer copy', () => {
    assert.equal(SONG_HELPER_COPY.entry, 'Help me write it');
    assert.equal(SONG_HELPER_COPY.title, 'Producer');
    assert.equal(SONG_HELPER_COPY.composerPlaceholder, 'Message Producer');
    assert.equal(SONG_HELPER_COPY.makeASong, 'Make a song');
    assert.equal(SONG_HELPER_COPY.generate, 'Generate song');
    assert.equal(SONG_HELPER_COPY.dailyCap.includes('today'), true);
    assert.equal(SONG_HELPER_COPY.offTopic, 'I can only help with your song.');
  });

  it('keeps the selected artist unless the user asks to switch', () => {
    const artists = [
      { id: 'nova', name: 'Nova Hale', moods: ['dreamy'] },
      { id: 'flu', name: 'The Flu Fighters', moods: ['loud'] },
    ];
    const kept = resolveProposalArtist(
      artists,
      'nova',
      { artistId: 'flu', artistName: 'The Flu Fighters' },
      'a country song that should sound like Morgan Wallen'
    );
    assert.equal(kept?.id, 'nova');
    const switched = resolveProposalArtist(
      artists,
      'nova',
      { artistId: 'flu', artistName: 'The Flu Fighters' },
      'Try a different artist'
    );
    assert.equal(switched?.id, 'flu');
  });

  it('adds helper events to the funnel allowlist', () => {
    for (const event of [
      'song_helper_opened',
      'song_helper_message_sent',
      'song_helper_version_proposed',
      'song_helper_version_used',
      'song_helper_song_created',
      'song_helper_cap_hit',
    ]) {
      assert.equal(isFunnelEvent(event), true, event);
    }
  });

  it('hides helper UI when the flag hook is off', () => {
    const form = readFileSync('components/dashboard/CreativeSongForm.tsx', 'utf8');
    assert.match(form, /songHelperEnabled \?/);
    assert.match(form, /Help me write it|SONG_HELPER_COPY.entry/);
    assert.match(form, /Generate song/);
    const grok = readFileSync('lib/server/songHelperGrok.ts', 'utf8');
    assert.match(grok, /grok-4.3/);
    assert.match(grok, /reasoningEffort: 'low'/);
    assert.match(grok, /webSearch/);
    assert.match(grok, /xSearch/);
    assert.match(grok, /allowedDomains/);
    assert.equal(grok.includes('GEMINI'), false);
    assert.match(grok, /use the first|switchToVersion/);
    const turnRoute = readFileSync('app/api/song-helper/turn/route.ts', 'utf8');
    assert.match(turnRoute, /maxDuration = 60/);
  });

  it('fills the form when a turn switches to an earlier version', () => {
    const panel = readFileSync('components/songHelper/SongHelperPanel.tsx', 'utf8');
    assert.match(panel, /switchedId !== session.currentVersionId/);
    assert.match(panel, /applyVersion\(switched/);
    assert.equal(panel.includes('Added to the form'), false);
    const form = readFileSync('components/dashboard/CreativeSongForm.tsx', 'utf8');
    assert.match(form, /setHelperVersionId\(fill.versionId\)/);
    assert.match(form, /highlighted=\{highlight\}/);
    const card = readFileSync('components/create/SongFieldCard.tsx', 'utf8');
    assert.match(card, /song-helper-highlight/);
    assert.match(card, /song-field-card/);
    assert.match(card, /querySelector<HTMLElement>\('input, textarea'\)/);
    const css = readFileSync('app/globals.css', 'utf8');
    assert.match(css, /\.song-field-card:focus-within/);
    assert.match(css, /background-color: transparent !important/);
    assert.match(form, /Describe your idea and AI drafts the prompt, style and lyrics/);
    const picker = readFileSync('components/create/ArtistPickList.tsx', 'utf8');
    assert.match(picker, /role="radiogroup"/);
    assert.match(picker, /#6D5CFF/);
  });

  it('turns search on only when a reference song or artist is named', () => {
    assert.equal(
      songHelperMentionsReference("Make a Calvin Harris 'Thinking About You' style song"),
      true
    );
    assert.equal(songHelperMentionsReference('a slow late-night drive song'), false);
    assert.equal(
      songHelperShouldSearch({
        userText: 'make it slower',
        messages: [{ role: 'user', content: 'something like Daft Punk' }],
      }),
      true
    );
    assert.equal(songHelperShouldSearch({ userText: 'tighten the lyrics' }), false);
  });
});
