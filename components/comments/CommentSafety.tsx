'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBlocks } from '@/components/providers/BlocksProvider';
import { reportClientFunnelEvent } from '@/lib/analytics/reportFunnel';
import { authHref } from '@/lib/auth/returnTo';
import {
  BLOCK_FAILED_COPY,
  commentFocusAfterHide,
  loadReportedCommentIds,
  rememberReportedComment,
  reportFailureCopy,
  safetyErrorAfter,
  saveReportedCommentIds,
  visibleThread,
  type SafetyAction,
  type VisibilityComment,
} from '@/lib/comments/visibility';
import type { ReportReason } from '@/lib/safety/reportPayload';
import { ReportSubmitError, submitCommentReport } from '@/lib/safety/submitReport';
import { BlockWriteTimeoutError, REPORT_FETCH_TIMEOUT_MS } from '@/lib/safety/timeout';
import { CommentSafetyView, type CommentSafetyStep } from '@/components/comments/CommentSafetyView';

export type CommentSafetyTarget = {
  commentId: string;
  authorId: string;
  authorName: string;
};

type SafetySession = {
  step: CommentSafetyStep;
  target: CommentSafetyTarget;
  error: string | null;
};

type CommentSafetyContextValue = {
  blockedUids: ReadonlySet<string>;
  reportedIds: ReadonlySet<string>;
  menuCommentId: string | null;
  openMenu: (target: CommentSafetyTarget) => void;
  isTopLevelVisible: (comment: VisibilityComment & { replyCount?: number | null }) => boolean;
};

const CommentSafetyContext = createContext<CommentSafetyContextValue | undefined>(undefined);

export function CommentSafetyProvider({
  targetType,
  targetId,
  children,
}: {
  targetType: 'artist' | 'song';
  targetId: string;
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const router = useRouter();
  const pathname = usePathname();
  const { blockedUids, blockUser } = useBlocks();
  const [reported, setReported] = useState<string[]>([]);
  const [session, setSession] = useState<SafetySession | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const reportAbort = useRef<AbortController | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const focusAfterReport = useRef<{ commentId: string } | { container: true } | null>(null);
  const open = session != null;

  useEffect(() => {
    generation.current += 1;
    reportAbort.current?.abort();
    reportAbort.current = null;
    setSession(null);
    setReason(null);
    setNote('');
    setBusy(false);
    if (!uid) {
      setReported([]);
      return;
    }
    setReported(loadReportedCommentIds(window.localStorage, uid));
  }, [uid]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const reportedIds = useMemo(() => new Set(reported), [reported]);

  const restoreFocus = useCallback(() => {
    const afterReport = focusAfterReport.current;
    focusAfterReport.current = null;
    const back = returnFocus.current;
    returnFocus.current = null;
    requestAnimationFrame(() => {
      if (afterReport && 'commentId' in afterReport) {
        const button = document.querySelector<HTMLElement>(
          `[data-comment-more][data-comment-id="${CSS.escape(afterReport.commentId)}"]`
        );
        if (button) {
          button.focus();
          return;
        }
      }
      if (afterReport) {
        document.getElementById('comments-heading')?.focus();
        return;
      }
      if (back && document.contains(back)) back.focus();
    });
  }, []);

  const openMenu = useCallback((target: CommentSafetyTarget) => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      const more = active.closest('.comment-more');
      returnFocus.current = more instanceof HTMLElement ? more : active;
    } else {
      returnFocus.current = null;
    }
    generation.current += 1;
    reportAbort.current?.abort();
    reportAbort.current = null;
    setReason(null);
    setNote('');
    setBusy(false);
    setSession({ step: 'menu', target, error: safetyErrorAfter('open-menu') });
  }, []);

  const isTopLevelVisible = useCallback(
    (comment: VisibilityComment & { replyCount?: number | null }) =>
      visibleThread(comment, [], false, blockedUids, reportedIds, comment.replyCount ?? null) !=
      null,
    [blockedUids, reportedIds]
  );

  const value = useMemo<CommentSafetyContextValue>(
    () => ({
      blockedUids,
      reportedIds,
      menuCommentId: session && session.step !== 'thanks' ? session.target.commentId : null,
      openMenu,
      isTopLevelVisible,
    }),
    [blockedUids, isTopLevelVisible, openMenu, reportedIds, session]
  );

  const applyError = (action: SafetyAction) => {
    const next = safetyErrorAfter(action);
    setSession(current => {
      if (!current || current.error === next) return current;
      return { ...current, error: next };
    });
  };

  const dismiss = useCallback(() => {
    generation.current += 1;
    reportAbort.current?.abort();
    reportAbort.current = null;
    setBusy(false);
    setSession(null);
    restoreFocus();
  }, [restoreFocus]);

  const goSignIn = useCallback(() => {
    dismiss();
    router.push(authHref('/signin', pathname));
  }, [dismiss, pathname, router]);

  const submitReport = () => {
    if (!session || !reason || busy || !user || !uid) return;
    const current = session;
    const reporter = user;
    const ticket = generation.current + 1;
    generation.current = ticket;
    setBusy(true);
    applyError('submit-report');
    void (async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const token = await reporter.getIdToken();
        if (generation.current !== ticket) return;
        const controller = new AbortController();
        reportAbort.current = controller;
        timer = setTimeout(() => controller.abort(), REPORT_FETCH_TIMEOUT_MS);
        await submitCommentReport(
          token,
          {
            reason,
            note,
            commentId: current.target.commentId,
            ...(targetType === 'song' ? { songId: targetId } : { artistId: targetId }),
          },
          controller.signal
        );
        if (generation.current !== ticket) return;
        const orderedIds = [...document.querySelectorAll<HTMLElement>('[data-comment-more]')]
          .map(button => button.getAttribute('data-comment-id') ?? '')
          .filter(id => id.length > 0);
        focusAfterReport.current = commentFocusAfterHide(current.target.commentId, orderedIds);
        setReported(ids => {
          const next = rememberReportedComment(ids, current.target.commentId);
          saveReportedCommentIds(window.localStorage, reporter.uid, next);
          return next;
        });
        reportClientFunnelEvent(
          'comment_reported',
          targetType === 'song' ? { songId: targetId } : { artistId: targetId }
        );
        setReason(null);
        setNote('');
        setBusy(false);
        setSession({ step: 'thanks', target: current.target, error: null });
      } catch (error) {
        if (generation.current !== ticket) return;
        const status = error instanceof ReportSubmitError ? error.status : undefined;
        setBusy(false);
        setSession(active =>
          active && active.target.commentId === current.target.commentId
            ? { ...active, step: 'report', error: reportFailureCopy(status) }
            : active
        );
      } finally {
        if (timer) clearTimeout(timer);
      }
    })();
  };

  const confirmBlock = () => {
    if (!session || busy) return;
    const authorId = session.target.authorId;
    const ticket = generation.current + 1;
    generation.current = ticket;
    setBusy(true);
    applyError('confirm-block');
    void blockUser(authorId)
      .then(() => {
        if (generation.current !== ticket) return;
        setBusy(false);
        setSession(null);
        restoreFocus();
      })
      .catch((error: unknown) => {
        if (generation.current !== ticket) return;
        setBusy(false);
        setSession(active =>
          active ? { ...active, step: 'block', error: BLOCK_FAILED_COPY } : active
        );
        if (error instanceof BlockWriteTimeoutError) {
          void error.late.then(() => {
            if (generation.current !== ticket) return;
            setBusy(false);
            setSession(null);
            restoreFocus();
          }, () => undefined);
        }
      });
  };

  return (
    <CommentSafetyContext.Provider value={value}>
      {children}
      {session ? (
        <CommentSafetyView
          step={session.step}
          authorName={session.target.authorName}
          reason={reason}
          note={note}
          error={session.error}
          busy={busy}
          onDismiss={dismiss}
          onReport={() => {
            if (!uid) {
              goSignIn();
              return;
            }
            setSession(current =>
              current ? { ...current, step: 'report', error: safetyErrorAfter('open-menu') } : current
            );
          }}
          onAskBlock={() => {
            if (!uid) {
              goSignIn();
              return;
            }
            setSession(current =>
              current ? { ...current, step: 'block', error: safetyErrorAfter('open-menu') } : current
            );
          }}
          onConfirmBlock={confirmBlock}
          onSelectReason={next => {
            setReason(next);
            applyError('choose-reason');
          }}
          onNote={next => {
            setNote(next);
            applyError('edit-note');
          }}
          onSubmitReport={submitReport}
        />
      ) : null}
    </CommentSafetyContext.Provider>
  );
}

export function useCommentSafety(): CommentSafetyContextValue {
  const context = useContext(CommentSafetyContext);
  if (!context) throw new Error('useCommentSafety must be used within CommentSafetyProvider');
  return context;
}
