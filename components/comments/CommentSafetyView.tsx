import type { ReportReason } from '@/lib/safety/reportPayload';
import { REPORT_REASONS } from '@/lib/safety/reportPayload';
import {
  REPORT_COMMENT_TITLE,
  REPORT_NOTE_PLACEHOLDER,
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

export function CommentMoreButton({
  authorName,
  pending,
  expanded,
  onPress,
}: {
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
  busy: boolean;
  onDismiss: () => void;
  onReport: () => void;
  onAskBlock: () => void;
  onConfirmBlock: () => void;
  onSelectReason: (reason: ReportReason) => void;
  onNote: (note: string) => void;
  onSubmitReport: () => void;
}) {
  const canSubmit = Boolean(reason) && !busy;
  const titleId = 'comment-safety-title';
  return (
    <div className="comment-safety-overlay" data-comment-safety={step}>
      <button
        type="button"
        className="comment-safety-scrim"
        aria-label={SCRIM_LABEL[step]}
        onClick={onDismiss}
        disabled={busy}
      />
      <div
        className="comment-safety-card"
        role={step === 'menu' ? 'menu' : 'dialog'}
        aria-modal={step === 'menu' ? undefined : true}
        aria-label={step === 'menu' ? 'Comment actions' : undefined}
        aria-labelledby={step === 'menu' ? undefined : titleId}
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
            <p id={titleId} className="comment-safety-confirm">
              {blockConfirmCopy(authorName)}
            </p>
            {error ? (
              <p className="comment-safety-error" role="alert" data-safety-error="">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              className="comment-safety-row comment-safety-danger"
              onClick={onConfirmBlock}
              disabled={busy}
            >
              Block
            </button>
            <button type="button" className="comment-safety-row" onClick={onDismiss} disabled={busy}>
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
              {REPORT_SUBMIT_LABEL}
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
}
