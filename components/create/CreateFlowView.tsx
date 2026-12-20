'use client';

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ImagePlus, Sparkles } from 'lucide-react';
import { PhotoFrameEditor, type PhotoFrameEditorHandle } from '@/components/artists/PhotoFrameEditor';
import { getInitials } from '@/lib/utils/avatar';

type PhotoTab = 'upload' | 'ai';

const fieldClass =
  'w-full rounded-[12px] border border-white/10 bg-[#14141C] px-4 text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none focus:ring-2 focus:ring-[#E8E6F2]';

export function CreateFlowView({
  name,
  onNameChange,
  nameError,
  lookPrompt,
  onLookPromptChange,
  faceUrl,
  framingSrc,
  onPickFile,
  onUsePhoto,
  onCancelFrame,
  onGenerate,
  generating,
  uploading,
  looks,
  onPickLook,
  onSkip,
  faceError,
  coin,
  coinError,
  submitError,
  canSubmit,
  submitting,
  onSubmit,
  fileInputRef,
}: {
  name: string;
  onNameChange: (value: string) => void;
  nameError: string | null;
  lookPrompt: string;
  onLookPromptChange: (value: string) => void;
  faceUrl: string | null;
  framingSrc: string | null;
  onPickFile: (file: File | null) => void;
  onUsePhoto: (blob: Blob) => void;
  onCancelFrame: () => void;
  onGenerate: () => void;
  generating: boolean;
  uploading: boolean;
  looks: string[];
  onPickLook: (url: string) => void;
  onSkip: () => void;
  faceError: string | null;
  coin: ReactNode;
  coinError: string | null;
  submitError: string | null;
  canSubmit: boolean;
  submitting: boolean;
  onSubmit: () => void;
  fileInputRef: RefObject<HTMLInputElement>;
}) {
  const frameRef = useRef<PhotoFrameEditorHandle>(null);
  const trimmedName = name.trim();
  const initials = trimmedName ? getInitials(trimmedName) : '';
  const [photoTab, setPhotoTab] = useState<PhotoTab>(generating || looks.length > 0 ? 'ai' : 'upload');
  useEffect(() => {
    if (framingSrc) setPhotoTab('upload');
  }, [framingSrc]);
  return (
    <form
      data-create-flow
      className="mx-auto w-full max-w-3xl px-4 pb-8 pt-8 md:max-w-5xl"
      onSubmit={event => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <h1 className="font-playfair text-[32px] font-semibold tracking-tight text-[#F5F4F8]">
        Create artist
      </h1>
      <p className="mt-2 text-sm text-[#8B8896]">Name your artist. A face is optional.</p>

      <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-[220px_minmax(0,1fr)] md:items-start md:gap-12">
        <div
          className={`mx-auto flex h-[160px] w-[160px] items-center justify-center overflow-hidden rounded-full md:mx-0 ${
            uploading ? 'opacity-40' : ''
          }`}
          style={{ background: '#14141C' }}
          data-face-disc
          data-face-busy={uploading ? 'true' : undefined}
        >
          {faceUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={faceUrl} alt="" className="h-full w-full object-cover" />
          ) : initials ? (
            <span className="text-[40px] font-semibold text-[#E8E6F2]" data-face-initials>
              {initials}
            </span>
          ) : (
            <svg
              viewBox="0 0 24 24"
              className="h-10 w-10"
              aria-hidden
              data-face-placeholder
            >
              <circle cx="12" cy="8" r="3.25" fill="#E8E6F2" fillOpacity="0.4" />
              <path
                fill="#E8E6F2"
                fillOpacity="0.4"
                d="M6.2 18.2c.7-2.6 2.9-4.2 5.8-4.2s5.1 1.6 5.8 4.2c.2.6-.3 1.3-.9 1.3H7.1c-.6 0-1.1-.7-.9-1.3z"
              />
            </svg>
          )}
        </div>

        <div className="space-y-6">
          <div>
            <label htmlFor="artist-name" className="mb-2 block text-sm font-medium text-[#F5F4F8]">
              Name
            </label>
            <input
              id="artist-name"
              type="text"
              value={name}
              maxLength={32}
              autoComplete="off"
              onChange={event => onNameChange(event.target.value)}
              placeholder="Jimmy"
              aria-invalid={nameError ? true : undefined}
              className={`${fieldClass} h-12`}
            />
            {nameError ? (
              <p role="alert" className="mt-2 text-sm text-[#FF4D6A]">
                {nameError}
              </p>
            ) : null}
          </div>

          <div
            role="tablist"
            aria-label="Photo source"
            className="grid grid-cols-2 gap-1 rounded-[12px] bg-[#14141C] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={photoTab === 'upload'}
              onClick={() => setPhotoTab('upload')}
              className={`h-11 rounded-[10px] text-sm font-semibold ${
                photoTab === 'upload' ? 'bg-[#E8E6F2] text-[#0A0A10]' : 'text-[#8B8896]'
              }`}
            >
              Upload Photo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={photoTab === 'ai'}
              onClick={() => setPhotoTab('ai')}
              className={`h-11 rounded-[10px] text-sm font-semibold ${
                photoTab === 'ai' ? 'bg-[#E8E6F2] text-[#0A0A10]' : 'text-[#8B8896]'
              }`}
            >
              AI Photo
            </button>
          </div>

          {photoTab === 'upload' ? (
            <div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-[#E8E6F2] text-sm font-semibold text-[#0A0A10]"
              >
                <ImagePlus className="h-[18px] w-[18px]" aria-hidden />
                Upload photo
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="sr-only"
                onChange={event => {
                  const file = event.target.files?.[0] ?? null;
                  onPickFile(file);
                  event.target.value = '';
                }}
              />
              {framingSrc ? (
                <div className="mt-4">
                  <PhotoFrameEditor ref={frameRef} src={framingSrc} circular viewportPx={280} disabled={uploading} />
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={uploading}
                      className="h-12 rounded-[12px] bg-[#E8E6F2] text-sm font-semibold text-[#0A0A10] disabled:opacity-40"
                      onClick={() => {
                        if (uploading) return;
                        void frameRef.current?.exportJpeg().then(blob => {
                          if (blob) onUsePhoto(blob);
                        });
                      }}
                    >
                      {uploading ? 'Uploading…' : 'Use photo'}
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      className="h-12 rounded-[12px] border border-white/15 text-sm text-[#F5F4F8] disabled:opacity-40"
                      onClick={onCancelFrame}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
              {faceError ? (
                <p role="alert" className="mt-2 text-sm text-[#FF4D6A]">
                  {faceError}
                </p>
              ) : null}
            </div>
          ) : (
            <div>
              <label className="block text-xs text-[#8B8896]" htmlFor="look-prompt">
                Look prompt, optional
              </label>
              <input
                id="look-prompt"
                type="text"
                maxLength={200}
                value={lookPrompt}
                onChange={event => onLookPromptChange(event.target.value)}
                placeholder="Silver hair, neon jacket"
                className={`${fieldClass} mt-1 h-12`}
              />
              <button
                type="button"
                onClick={onGenerate}
                className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-[#E8E6F2] text-sm font-semibold text-[#0A0A10]"
              >
                <Sparkles className="h-[18px] w-[18px] text-logo" aria-hidden />
                {generating ? 'Generating…' : 'Generate AI photo'}
              </button>
              {faceError ? (
                <p role="alert" className="mt-2 text-sm text-[#FF4D6A]">
                  {faceError}
                </p>
              ) : null}
            </div>
          )}

          {generating || looks.length > 0 ? (
            <div
              className={`grid gap-3 ${
                generating || looks.length === 1 ? 'max-w-[220px] grid-cols-1' : 'grid-cols-2'
              }`}
              data-look-grid
            >
              {generating
                ? (
                    <div
                      data-look-skeleton
                      className="aspect-square rounded-[12px] bg-[#1C1C28] motion-safe:animate-pulse"
                    />
                  )
                : looks.map((url, index) => {
                    const selected = faceUrl === url;
                    return (
                      <button
                        key={url}
                        type="button"
                        aria-pressed={selected}
                        aria-label={`Select look ${index + 1}`}
                        onClick={() => onPickLook(url)}
                        className={`aspect-square overflow-hidden rounded-[12px] ring-2 ${
                          selected ? 'ring-[#E8E6F2]' : 'ring-transparent'
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt="" className="h-full w-full object-cover" />
                      </button>
                    );
                  })}
            </div>
          ) : null}

          {faceUrl ? (
            <button type="button" onClick={onSkip} className="text-sm text-[#8B8896]">
              Use initials
            </button>
          ) : null}

          <div>
            {coin}
            {coinError ? (
              <p role="alert" className="mt-2 text-sm text-[#FF4D6A]">
                {coinError}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="sticky bottom-[calc(var(--tab-h,56px)+env(safe-area-inset-bottom,0px))] z-30 -mx-4 mt-8 border-t border-[#2A2A38] bg-[#0A0A10]/95 p-4 md:bottom-0">
        {submitError ? (
          <p role="alert" className="mb-3 text-sm text-[#FF4D6A]">
            {submitError}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={!canSubmit || submitting}
          aria-busy={submitting}
          className="group flex h-[52px] w-full items-center justify-center gap-2 rounded-[12px] bg-[#E8E6F2] px-6 text-base font-semibold text-[#0A0A10] disabled:cursor-not-allowed"
        >
          <Sparkles className="h-[18px] w-[18px] shrink-0 text-logo" aria-hidden />
          {submitting ? (
            <span className="opacity-70">Creating…</span>
          ) : (
            <span className="group-disabled:opacity-70">Generate artist</span>
          )}
        </button>
      </div>
    </form>
  );
}
