'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  DM_BLOCK_BODY,
  DM_BLOCK_CONFIRM,
  DM_BLOCK_TITLE,
  DM_CANT_MESSAGE,
  DM_CONVERSATION_UNAVAILABLE,
  DM_REPORT_CANCEL,
  DM_REPORT_REASONS,
  DM_REPORT_SUBMIT,
  DM_REPORT_TITLE,
  REPORT_THANKS,
  type DmReportReason,
} from '@/lib/dm/safety';
import '@/components/comments/comment-safety.css';
import './dm-actions.css';

export type DmSafetyStep = 'menu' | 'report' | 'block' | 'thanks';

const SCRIM_LABEL: Record<DmSafetyStep, string> = {
  menu: 'Close menu',
  report: 'Close report',
  block: 'Close menu',
  thanks: 'Close confirmation',
};

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusableItems(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(item => !item.hasAttribute('disabled'));
}

export function DmBlockedComposer() {
  return (
    <div className="border-t border-border p-4" data-dm-composer="blocked" aria-disabled="true">
      <p className="dm-blocked-copy" role="status" data-dm-unavailable="">
        {DM_CONVERSATION_UNAVAILABLE}
      </p>
      <p className="dm-blocked-copy" data-dm-blocked="">
        {DM_CANT_MESSAGE}
      </p>
    </div>
  );
}

export function DmMessageMenuButton({
  open,
  onPress,
}: {
  open: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      className="comment-more dm-message-menu"
      data-dm-menu=""
      aria-label="Message options"
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={event => {
        event.stopPropagation();
        onPress();
      }}
    >
      <span aria-hidden="true">⋯</span>
    </button>
  );
}

export function DmSafetyDialog({
  step,
  reason,
  error,
  busy,
  onDismiss,
  onReport,
  onAskBlock,
  onConfirmBlock,
  onSelectReason,
  onSubmitReport,
}: {
  step: DmSafetyStep;
  reason: DmReportReason | null;
  error: string | null;
  busy: boolean;
  onDismiss: () => void;
  onReport: () => void;
  onAskBlock: () => void;
  onConfirmBlock: () => void;
  onSelectReason: (reason: DmReportReason) => void;
  onSubmitReport: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const canSubmit = Boolean(reason) && !busy;
  const titleId = 'dm-safety-title';

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    focusableItems(card)[0]?.focus();
  }, [step]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onDismiss();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onDismiss]);

  const tree = (
    <div className="comment-safety-overlay" data-dm-safety={step}>
      <button
        type="button"
        className="comment-safety-scrim"
        aria-label={SCRIM_LABEL[step]}
        onClick={onDismiss}
      />
      <div
        ref={cardRef}
        className="comment-safety-card"
        role={step === 'menu' ? 'menu' : 'dialog'}
        aria-modal="true"
        aria-label={step === 'menu' ? 'Message actions' : undefined}
        aria-labelledby={step === 'menu' ? undefined : titleId}
        tabIndex={-1}
      >
        {step === 'menu' ? (
          <>
            <button type="button" className="comment-safety-row" role="menuitem" onClick={onReport}>
              Report
            </button>
            <button
              type="button"
              className="comment-safety-row comment-safety-danger"
              role="menuitem"
              onClick={onAskBlock}
            >
              Block
            </button>
          </>
        ) : null}
        {step === 'report' ? (
          <>
            <h2 id={titleId} className="comment-safety-title">
              {DM_REPORT_TITLE}
            </h2>
            <fieldset className="comment-safety-reasons">
              <legend className="comment-safety-legend">Report reason</legend>
              {DM_REPORT_REASONS.map(row => (
                <label key={row.id} className="comment-safety-reason">
                  <input
                    type="radio"
                    name="dm-report-reason"
                    value={row.id}
                    checked={reason === row.id}
                    disabled={busy}
                    onChange={() => onSelectReason(row.id)}
                  />
                  {row.label}
                </label>
              ))}
            </fieldset>
            {error ? (
              <p className="comment-safety-error" role="alert" data-safety-error="">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-3 mt-3">
              <button type="button" className="comment-safety-row" onClick={onDismiss} disabled={busy}>
                {DM_REPORT_CANCEL}
              </button>
              <button
                type="button"
                className="comment-safety-submit"
                data-report-submit=""
                disabled={!canSubmit}
                aria-busy={busy}
                onClick={onSubmitReport}
                style={{ width: 'auto', minWidth: 96, marginTop: 0 }}
              >
                {DM_REPORT_SUBMIT}
              </button>
            </div>
          </>
        ) : null}
        {step === 'block' ? (
          <>
            <p id={titleId} className="comment-safety-question">
              {DM_BLOCK_TITLE}
            </p>
            <p className="comment-safety-confirm">{DM_BLOCK_BODY}</p>
            {error ? (
              <p className="comment-safety-error" role="alert" data-safety-error="">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              data-safety-block=""
              className="comment-safety-row comment-safety-danger"
              onClick={onConfirmBlock}
              disabled={busy}
            >
              {DM_BLOCK_CONFIRM}
            </button>
            <button type="button" className="comment-safety-row" onClick={onDismiss} disabled={busy}>
              {DM_REPORT_CANCEL}
            </button>
          </>
        ) : null}
        {step === 'thanks' ? (
          <>
            <p id={titleId} className="comment-safety-confirm">
              {REPORT_THANKS}
            </p>
            <button type="button" className="comment-safety-row" onClick={onDismiss}>
              Close
            </button>
          </>
        ) : null}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return tree;
  return createPortal(tree, document.body);
}
