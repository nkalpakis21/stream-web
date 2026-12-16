'use client';

import { useState, FormEvent } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { sendMessage } from '@/lib/services/messages';
import { useToast } from '@/components/ui/toast';
import { isDmSendBlockedByRules } from '@/lib/dm/safety';
import { Send } from 'lucide-react';

interface MessageComposerProps {
  conversationId: string;
  onPairBlocked?: () => void;
}

export function MessageComposer({ conversationId, onPairBlocked }: MessageComposerProps) {
  const { user } = useAuth();
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const { showToast } = useToast();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!user || !content.trim() || sending) return;

    const messageContent = content.trim();
    setContent('');
    setSending(true);

    try {
      await sendMessage(conversationId, user.uid, messageContent);
    } catch (error) {
      console.error('Failed to send message:', error);
      if (onPairBlocked && isDmSendBlockedByRules(error)) {
        onPairBlocked();
        setContent(messageContent);
        return;
      }
      showToast('Failed to send message', 'error');
      setContent(messageContent); // Restore content on error
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <div className="shrink-0 border-t border-border p-4" data-dm-composer="open">
      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a message..."
          rows={1}
          className="min-h-[44px] flex-1 resize-none rounded-xl border border-border bg-background px-4 py-2 text-base focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
          disabled={sending || !user}
          maxLength={5000}
        />
        <button
          type="submit"
          disabled={!content.trim() || sending || !user}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl bg-accent-cta px-4 py-2 text-accent-ink transition-colors hover:bg-accent-cta/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {sending ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
}
