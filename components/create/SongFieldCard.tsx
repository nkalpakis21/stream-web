'use client';

import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Maximize2, X } from 'lucide-react';

export function SongFieldCard({
  label,
  count,
  max,
  highlighted = false,
  chips,
  onChip,
  children,
  editor,
}: {
  label: string;
  count: number;
  max: number;
  highlighted?: boolean;
  chips?: readonly string[];
  onChip?: (chip: string) => void;
  children: ReactNode;
  editor?: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const showToolbar = Boolean(editor) || (chips ?? []).some(Boolean);

  function focusField(event: MouseEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (target.closest('button, a, input, textarea, [role="dialog"]')) return;
    cardRef.current?.querySelector<HTMLElement>('input, textarea')?.focus();
  }

  return (
    <section
      ref={cardRef}
      onClick={focusField}
      className={`song-field-card rounded-[20px] border bg-[#14141C] px-4 pb-2 pt-1 ${
        highlighted ? 'song-helper-highlight border-[#6D5CFF]' : 'border-white/10'
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
        className="flex min-h-11 w-full cursor-pointer items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CFF]"
      >
        {open ? <ChevronDown className="h-4 w-4 text-white" aria-hidden /> : <ChevronRight className="h-4 w-4 text-white" aria-hidden />}
        <span className="flex-1 text-base font-semibold text-white">{label}</span>
        <span className="text-xs text-[#8B8896]">
          {count} / {max}
        </span>
      </button>
      {open ? (
        <>
          {children}
          {showToolbar ? (
            <div className="mt-1 flex min-h-11 items-center gap-2">
              <div className="flex flex-1 flex-wrap gap-2">
                {(chips ?? []).slice(0, 4).map(chip => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => onChip?.(chip)}
                    className="inline-flex min-h-8 cursor-pointer items-center rounded-full bg-[#1C1C28] px-3 text-[13px] font-medium text-[#F5F4F8] hover:bg-[#2A2A38] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CFF]"
                  >
                    {chip}
                  </button>
                ))}
              </div>
              {editor ? (
                <button
                  type="button"
                  aria-label={`Expand ${label}`}
                  onClick={() => setExpanded(true)}
                  className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-[#1C1C28] text-[#F5F4F8] hover:bg-[#2A2A38] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CFF]"
                >
                  <Maximize2 className="h-4 w-4" aria-hidden />
                </button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
      {expanded ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-label={label}
          onClick={event => event.stopPropagation()}
        >
          <div className="song-field-card flex max-h-[80vh] w-full max-w-2xl flex-col rounded-[20px] border border-white/10 bg-[#14141C] p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-base font-semibold text-white">{label}</p>
              <button
                type="button"
                aria-label={`Close ${label}`}
                onClick={() => setExpanded(false)}
                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-[#F5F4F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CFF]"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            {editor}
          </div>
        </div>
      ) : null}
    </section>
  );
}
