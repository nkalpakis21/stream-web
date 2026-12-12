'use client';

import { useEffect } from 'react';
import { readKeyboardViewport } from '@/lib/dm/chatLayout';

/** Publishes --chat-keyboard and --chat-vv-top while an open thread is on screen. */
export function useChatKeyboardInset(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    const apply = () => {
      const viewport = window.visualViewport;
      const layout = root.clientHeight;
      if (!viewport) {
        root.style.setProperty('--chat-keyboard', '0px');
        root.style.setProperty('--chat-vv-top', '0px');
        return;
      }
      const reading = readKeyboardViewport({
        scale: viewport.scale,
        layoutHeight: layout,
        visualHeight: viewport.height,
        offsetTop: viewport.offsetTop,
      });
      if (!reading) return;
      window.dispatchEvent(new Event('chat-keyboard-inset'));
      root.style.setProperty('--chat-keyboard', `${reading.keyboardPx}px`);
      root.style.setProperty('--chat-vv-top', `${reading.viewportTopPx}px`);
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
      root.style.removeProperty('--chat-vv-top');
    };
  }, [active]);
}
