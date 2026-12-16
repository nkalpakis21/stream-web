'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBlocks } from '@/components/providers/BlocksProvider';
import { reportClientFunnelEvent } from '@/lib/analytics/reportFunnel';
import { authHref } from '@/lib/auth/returnTo';
import {
  BLOCK_FAILED_COPY,
  STILL_BLOCKING_COPY,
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
  pending: string | null;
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
  const focusAfterReport = useRef<{ hiddenId: string; beforeIds: string[] } | null>(null);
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
      if (afterReport) {
        const heading = document.getElementById('comments-heading');
        const section = heading?.closest('[data-comments-section]') ?? document;
        const buttons = [...section.querySelectorAll<HTMLElement>('[data-comment-more]')];
        const afterIds = buttons
          .map(button => button.getAttribute('data-comment-id') ?? '')
          .filter(id => id.length > 0);
        const decision = commentFocusAfterHide(
          afterReport.hiddenId,
          afterReport.beforeIds,
          afterIds
        );
        if ('commentId' in decision) {
          const button = buttons.find(
            item => item.getAttribute('data-comment-id') === decision.commentId
          );
          if (button) {
            button.focus();
            return;
          }
        }
        heading?.focus();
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
    setSession({ step: 'menu', target, error: safetyErrorAfter('open-menu'), pending: null });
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
        const heading = document.getElementById('comments-heading');
        const section = heading?.closest('[data-comments-section]') ?? document;
        const beforeIds = [...section.querySelectorAll<HTMLElement>('[data-comment-more]')]
          .map(button => button.getAttribute('data-comment-id') ?? '')
          .filter(id => id.length > 0);
        focusAfterReport.current = { hiddenId: current.target.commentId, beforeIds };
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
        setSession({ step: 'thanks', target: current.target, error: null, pending: null });
      } catch (error) {
        if (generation.current !== ticket) return;
        const status = error instanceof ReportSubmitError ? error.status : undefined;
        setBusy(false);
        setSession(active =>
          active && active.target.commentId === current.target.commentId
            ? { ...active, step: 'report', error: reportFailureCopy(status), pending: null }
            : active
        );
      } finally {
        if (timer) clearTimeout(timer);
      }
    })();
  };

  const confirmBlock = () => {
    if (!session || busy || session.pending) return;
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
        if (error instanceof BlockWriteTimeoutError) {
          setBusy(false);
          setSession(active =>
            active
              ? { ...active, step: 'block', error: null, pending: STILL_BLOCKING_COPY }
              : active
          );
          void error.late.then(
            () => {
              if (generation.current !== ticket) return;
              setBusy(false);
              setSession(null);
              restoreFocus();
            },
            () => {
              if (generation.current !== ticket) return;
              setBusy(false);
              setSession(active =>
                active
                  ? { ...active, step: 'block', error: BLOCK_FAILED_COPY, pending: null }
                  : active
              );
            }
          );
          return;
        }
        setBusy(false);
        setSession(active =>
          active ? { ...active, step: 'block', error: BLOCK_FAILED_COPY, pending: null } : active
        );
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
          pending={session.pending}
          busy={busy}
          onDismiss={dismiss}
          onReport={() => {
            if (!uid) {
              goSignIn();
              return;
            }
            setSession(current =>
              current
                ? { ...current, step: 'report', error: safetyErrorAfter('open-menu'), pending: null }
                : current
            );
          }}
          onAskBlock={() => {
            if (!uid) {
              goSignIn();
              return;
            }
            setSession(current =>
              current
                ? { ...current, step: 'block', error: safetyErrorAfter('open-menu'), pending: null }
                : current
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
