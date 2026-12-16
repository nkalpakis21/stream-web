'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ReportReason } from '@/lib/safety/reportPayload';
import { REPORT_REASONS } from '@/lib/safety/reportPayload';
import {
  REPORT_COMMENT_TITLE,
  REPORT_NOTE_PLACEHOLDER,
  REPORT_SENDING_LABEL,
  REPORT_SUBMIT_LABEL,
  REPORT_THANKS,
  blockConfirmCopy,
  commentMoreOptionsLabel,
} from '@/lib/comments/visibility';
import './comment-safety.css';

export type CommentSafetyStep = 'menu' | 'block' | 'report' | 'thanks';

const SCRIM_LABEL: Record<CommentSafetyStep, string> = {
  menu: 'Close menu',
  block: 'Close menu',
  report: 'Close report',
  thanks: 'Close confirmation',
};

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusableItems(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(item => !item.hasAttribute('disabled'));
}

export function CommentMoreButton({
  commentId,
  authorName,
  pending,
  expanded,
  onPress,
}: {
  commentId?: string;
  authorName: string;
  pending: boolean;
  expanded: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      className="comment-more"
      data-comment-more=""
      data-comment-id={commentId}
      aria-label={commentMoreOptionsLabel(pending ? null : authorName)}
      aria-haspopup="menu"
      aria-expanded={expanded}
      onClick={onPress}
    >
      <span aria-hidden="true">•••</span>
    </button>
  );
}

export function CommentSafetyView({
  step,
  authorName,
  reason,
  note,
  error,
  pending = null,
  busy,
  onDismiss,
  onReport,
  onAskBlock,
  onConfirmBlock,
  onSelectReason,
  onNote,
  onSubmitReport,
}: {
  step: CommentSafetyStep;
  authorName: string;
  reason: ReportReason | null;
  note: string;
  error: string | null;
  pending?: string | null;
  busy: boolean;
  onDismiss: () => void;
  onReport: () => void;
  onAskBlock: () => void;
  onConfirmBlock: () => void;
  onSelectReason: (reason: ReportReason) => void;
  onNote: (note: string) => void;
  onSubmitReport: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const blockButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const moveFocusToCancel = useRef(false);
  const canSubmit = Boolean(reason) && !busy;
  const titleId = 'comment-safety-title';

  // Read focus before React disables Block. A disabled button drops focus on commit.
  if (
    step === 'block' &&
    pending &&
    blockButtonRef.current &&
    typeof document !== 'undefined' &&
    document.activeElement === blockButtonRef.current
  ) {
    moveFocusToCancel.current = true;
  }

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    focusableItems(card)[0]?.focus();
  }, [step]);

  useEffect(() => {
    if (!moveFocusToCancel.current) return;
    moveFocusToCancel.current = false;
    cancelButtonRef.current?.focus();
  }, [pending, step]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const card = cardRef.current;
      if (!card) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onDismiss();
        return;
      }
      const items = focusableItems(card);
      if (items.length === 0) return;
      if (event.key === 'Tab') {
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        const inside = active instanceof Node && card.contains(active);
        if (event.shiftKey && (!inside || active === first)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (!inside || active === last)) {
          event.preventDefault();
          first.focus();
        }
        return;
      }
      if (step !== 'menu') return;
      if (
        event.key !== 'ArrowDown' &&
        event.key !== 'ArrowUp' &&
        event.key !== 'ArrowRight' &&
        event.key !== 'ArrowLeft'
      ) {
        return;
      }
      const menuItems = items.filter(item => item.getAttribute('role') === 'menuitem');
      if (menuItems.length === 0) return;
      event.preventDefault();
      const current = menuItems.findIndex(item => item === document.activeElement);
      const delta = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
      const next = menuItems[(current + delta + menuItems.length) % menuItems.length];
      next?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onDismiss, step]);

  const tree = (
    <div className="comment-safety-overlay" data-comment-safety={step}>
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
        aria-label={step === 'menu' ? 'Comment actions' : undefined}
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
              Block user
            </button>
          </>
        ) : null}
        {step === 'block' ? (
          <>
            <p id={titleId} className="comment-safety-question">
              {blockConfirmCopy(authorName)}
            </p>
            {pending ? (
              <p className="comment-safety-pending" role="status" data-safety-pending="">
                {pending}
              </p>
            ) : error ? (
              <p className="comment-safety-error" role="alert" data-safety-error="">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              data-safety-block=""
              className="comment-safety-row comment-safety-danger"
              ref={blockButtonRef}
              onClick={onConfirmBlock}
              disabled={Boolean(pending)}
            >
              Block
            </button>
            <button
              type="button"
              data-safety-cancel=""
              className="comment-safety-row"
              ref={cancelButtonRef}
              onClick={onDismiss}
            >
              Cancel
            </button>
          </>
        ) : null}
        {step === 'report' ? (
          <>
            <h2 id={titleId} className="comment-safety-title">
              {REPORT_COMMENT_TITLE}
            </h2>
            <fieldset className="comment-safety-reasons">
              <legend className="comment-safety-legend">Report reason</legend>
              {REPORT_REASONS.map(row => (
                <label key={row.id} className="comment-safety-reason">
                  <input
                    type="radio"
                    name="comment-report-reason"
                    value={row.id}
                    checked={reason === row.id}
                    disabled={busy}
                    onChange={() => onSelectReason(row.id)}
                  />
                  {row.label}
                </label>
              ))}
            </fieldset>
            <textarea
              className="comment-safety-note"
              value={note}
              placeholder={REPORT_NOTE_PLACEHOLDER}
              maxLength={500}
              disabled={busy}
              onChange={event => onNote(event.target.value.slice(0, 500))}
            />
            {error ? (
              <p className="comment-safety-error" role="alert" data-safety-error="">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              className="comment-safety-submit"
              data-report-submit=""
              disabled={!canSubmit}
              aria-busy={busy}
              onClick={onSubmitReport}
            >
              {busy ? REPORT_SENDING_LABEL : REPORT_SUBMIT_LABEL}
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
