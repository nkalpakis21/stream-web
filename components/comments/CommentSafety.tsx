'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBlocks } from '@/components/providers/BlocksProvider';
import { reportClientFunnelEvent } from '@/lib/analytics/reportFunnel';
import {
  loadReportedCommentIds,
  rememberReportedComment,
  safetyErrorAfter,
  saveReportedCommentIds,
  visibleThread,
  type SafetyAction,
  type VisibilityComment,
} from '@/lib/comments/visibility';
import type { ReportReason } from '@/lib/safety/reportPayload';
import { submitCommentReport } from '@/lib/safety/submitReport';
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
  const { blockedUids, blockUser } = useBlocks();
  const [reported, setReported] = useState<string[]>([]);
  const [session, setSession] = useState<SafetySession | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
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
    if (!session) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        setSession(null);
        setBusy(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey);
    };
  }, [busy, session]);

  const reportedIds = useMemo(() => new Set(reported), [reported]);

  const openMenu = useCallback((target: CommentSafetyTarget) => {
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

  const dismiss = () => {
    if (busy) return;
    setSession(null);
  };

  const submitReport = () => {
    if (!session || !reason || busy || !user || !uid) return;
    const current = session;
    const reporter = user;
    setBusy(true);
    applyError('submit-report');
    void (async () => {
      try {
        const token = await reporter.getIdToken();
        await submitCommentReport(token, {
          reason,
          note,
          commentId: current.target.commentId,
          ...(targetType === 'song' ? { songId: targetId } : { artistId: targetId }),
        });
        setReported(ids => {
          const next = rememberReportedComment(ids, current.target.commentId);
          saveReportedCommentIds(window.localStorage, reporter.uid, next);
          return next;
        });
        if (targetType === 'song') {
          reportClientFunnelEvent('comment_reported', { songId: targetId });
        }
        setReason(null);
        setNote('');
        setBusy(false);
        setSession({ step: 'thanks', target: current.target, error: null });
      } catch {
        setBusy(false);
        setSession(active =>
          active && active.target.commentId === current.target.commentId
            ? { ...active, step: 'report', error: safetyErrorAfter('report-failed') }
            : active
        );
      }
    })();
  };

  const confirmBlock = () => {
    if (!session || busy) return;
    const authorId = session.target.authorId;
    setBusy(true);
    applyError('confirm-block');
    void blockUser(authorId)
      .then(() => {
        setBusy(false);
        setSession(null);
      })
      .catch(() => {
        setBusy(false);
        setSession(active =>
          active ? { ...active, step: 'block', error: safetyErrorAfter('block-failed') } : active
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
          busy={busy}
          onDismiss={dismiss}
          onReport={() => {
            setSession(current =>
              current ? { ...current, step: 'report', error: safetyErrorAfter('open-menu') } : current
            );
          }}
          onAskBlock={() => {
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
