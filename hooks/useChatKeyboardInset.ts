'use client';

import { useEffect } from 'react';
import { keyboardCoveredPx } from '@/lib/dm/chatLayout';

/** Publishes --chat-keyboard while an open thread is on screen. */
export function useChatKeyboardInset(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    const apply = () => {
      const viewport = window.visualViewport;
      const layout = root.clientHeight;
      const visible = viewport ? viewport.height + viewport.offsetTop : layout;
      root.style.setProperty('--chat-keyboard', `${keyboardCoveredPx(layout, visible)}px`);
    };
    apply();
    window.visualViewport?.addEventListener('resize', apply);
    window.visualViewport?.addEventListener('scroll', apply);
    window.addEventListener('resize', apply);
    return () => {
      window.visualViewport?.removeEventListener('resize', apply);
      window.visualViewport?.removeEventListener('scroll', apply);
      window.removeEventListener('resize', apply);
      root.style.removeProperty('--chat-keyboard');
    };
  }, [active]);
}
