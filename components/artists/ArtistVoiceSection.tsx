'use client';

import { useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { VOCAL_STYLE_MAX, vocalStyleFromArtist } from '@/lib/create/vocalStyle';
import { createArtistVersion } from '@/lib/services/artists';

export function ArtistVoiceSection({
  artistId,
  voiceSlug,
  vocalIdentity,
}: {
  artistId: string;
  voiceSlug?: string | null;
  vocalIdentity?: string | null;
  voices?: readonly unknown[];
}) {
  const { user } = useAuth();
  const initial = vocalStyleFromArtist({ vocalIdentity, voiceSlug });
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!user || value.trim() === saved.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await createArtistVersion(artistId, user.uid, { vocalIdentity: value.trim() || null });
      setSaved(value.trim());
    } catch {
      setError("Couldn't save the vocal style.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="owner-flat-card" data-artist-voice>
      <p className="text-sm font-medium text-[#F5F4F8]">Vocal style</p>
      <p className="mt-1 text-xs text-[#8B8896]">
        Describe the voice. This is a style, not a locked preset.
      </p>
      <textarea
        data-vocal-style
        rows={3}
        maxLength={VOCAL_STYLE_MAX}
        value={value}
        onChange={event => setValue(event.target.value.slice(0, VOCAL_STYLE_MAX))}
        placeholder="Warm alto, close and unhurried"
        className="mt-3 w-full rounded-[12px] border border-[#2A2A38] bg-[#14141C] px-4 py-3 text-sm text-[#F5F4F8] placeholder:text-[#8B8896]"
      />
      <button
        type="button"
        data-change-voice
        disabled={busy || value.trim() === saved.trim()}
        onClick={() => void save()}
        className="mt-3 min-h-11 rounded-[12px] bg-[#E8E6F2] px-4 text-sm font-semibold text-[#0A0A10] disabled:opacity-40"
      >
        {busy ? 'Saving…' : 'Save vocal style'}
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-[#FF4D6A]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
