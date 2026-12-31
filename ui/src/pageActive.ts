import { useEffect, useState } from 'react';

/** Wait before pausing background SSE streams after a tab becomes hidden. */
export const DEFAULT_HIDDEN_GRACE_MS = 30_000;

/** Pause SSE streams after this much inactivity while the tab stays visible. */
export const DEFAULT_IDLE_TIMEOUT_MS = 5 * 60_000;

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'focus', 'mousemove'] as const;
const ACTIVITY_THROTTLE_MS = 5_000;

/**
 * Tracks whether the user is actively viewing this tab when enabled (hosted mode).
 * Returns false shortly after the tab is hidden, after sustained inactivity, or on
 * pagehide so persistent SSE feeds (/api/traffic, /api/hooks) close cleanly and
 * hosted sessions / serverless backends can go idle or scale to zero.
 */
export function usePageActive(
  enabled: boolean,
  idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
  hiddenGraceMs = DEFAULT_HIDDEN_GRACE_MS,
): boolean {
  const [active, setActive] = useState(() => (typeof document === 'undefined' ? true : !document.hidden));

  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || typeof window === 'undefined') return;

    let isActive = !document.hidden;
    let lastActivity = Date.now();
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let hiddenTimer: ReturnType<typeof setTimeout> | undefined;

    const setPageActive = (next: boolean) => {
      if (isActive === next) return;
      isActive = next;
      setActive(next);
    };

    const clearTimers = () => {
      clearTimeout(idleTimer);
      clearTimeout(hiddenTimer);
      idleTimer = undefined;
      hiddenTimer = undefined;
    };

    const armIdle = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        setPageActive(false);
      }, idleTimeoutMs);
    };

    const wake = () => {
      if (document.hidden) return;
      clearTimeout(hiddenTimer);
      hiddenTimer = undefined;
      lastActivity = Date.now();
      setPageActive(true);
      armIdle();
    };

    const onActivity = () => {
      if (document.hidden) return;
      const now = Date.now();
      if (isActive && now - lastActivity < ACTIVITY_THROTTLE_MS) return;
      lastActivity = now;
      if (!isActive) {
        setPageActive(true);
      }
      armIdle();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        clearTimeout(idleTimer);
        idleTimer = undefined;
        clearTimeout(hiddenTimer);
        hiddenTimer = setTimeout(() => {
          setPageActive(false);
        }, hiddenGraceMs);
      } else {
        wake();
      }
    };

    const onPageHide = () => {
      clearTimers();
      setPageActive(false);
    };

    const onPageShow = () => {
      if (!document.hidden) wake();
    };

    if (document.hidden) {
      hiddenTimer = setTimeout(() => {
        setActive(false);
      }, 0);
    } else {
      armIdle();
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    for (const ev of ACTIVITY_EVENTS) {
      window.addEventListener(ev, onActivity, { passive: true });
    }

    return () => {
      clearTimers();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      for (const ev of ACTIVITY_EVENTS) {
        window.removeEventListener(ev, onActivity);
      }
    };
  }, [enabled, idleTimeoutMs, hiddenGraceMs]);

  return !enabled || active;
}
