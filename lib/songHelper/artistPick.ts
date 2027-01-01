import type { ArtistRuleContext } from '@/lib/create/songRules';

function asksToChangeArtist(userText: string): boolean {
  return /\b(different artist|another artist|which artist|switch artist|other artist|try a different)\b/i.test(
    userText
  );
}

function namedRosterArtist(
  userText: string,
  artists: readonly ArtistRuleContext[]
): ArtistRuleContext | null {
  const lower = userText.toLowerCase();
  const matches = artists.filter(artist => artist.name.trim() && lower.includes(artist.name.trim().toLowerCase()));
  if (matches.length !== 1) return null;
  return matches[0] ?? null;
}

/**
 * Keep the artist already selected on the form unless the user asks to change
 * artists or names one roster artist. The model can otherwise attach a
 * mismatched roster name to a proposal.
 */
export function resolveProposalArtist(
  artists: readonly ArtistRuleContext[],
  selectedArtistId: string,
  requested: { artistId?: string | null; artistName?: string | null },
  userText: string
): ArtistRuleContext | null {
  const selected = artists.find(artist => artist.id === selectedArtistId) ?? null;
  const named = namedRosterArtist(userText, artists);
  if (named) return named;
  if (selected && !asksToChangeArtist(userText)) return selected;
  return (
    artists.find(artist => artist.id === requested.artistId) ||
    artists.find(artist => artist.name === requested.artistName) ||
    selected ||
    artists[0] ||
    null
  );
}
