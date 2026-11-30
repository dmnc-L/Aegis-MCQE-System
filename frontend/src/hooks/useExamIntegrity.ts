import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { TelemetryCategory } from '../types';

export interface IntegrityNotice {
  level: 'info' | 'reminder' | 'escalated';
  message: string;
}

interface QueuedEvent {
  attempt_id: string;
  question_id?: string | null;
  event_type: string;
  category: TelemetryCategory;
  timestamp: string;
  metadata: Record<string, string | number | boolean | null>;
}

interface UseExamIntegrityOptions {
  attemptId: string;
  sessionToken: string;
  active: boolean;
  requireFullscreen: boolean;
  currentQuestionId: string | null;
  initialWarning?: boolean;
}

const IDLE_THRESHOLD_MS = 45_000;
const HEARTBEAT_INTERVAL_MS = 15_000;
const FLUSH_INTERVAL_MS = 3_000;

export function useExamIntegrity({
  attemptId,
  sessionToken,
  active,
  requireFullscreen,
  currentQuestionId,
  initialWarning = false,
}: UseExamIntegrityOptions) {
  const [notice, setNotice] = useState<IntegrityNotice | null>(
    initialWarning
      ? {
          level: 'reminder',
          message:
            'An active session for this exam was resumed. Please keep only one exam tab open.',
        }
      : null
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(Boolean(document.fullscreenElement));
  const [minorSlipCount, setMinorSlipCount] = useState<number>(0);

  const queueRef = useRef<QueuedEvent[]>([]);
  const questionIdRef = useRef<string | null>(currentQuestionId);
  const hiddenAtRef = useRef<number | null>(null);
  const blurredAtRef = useRef<number | null>(null);
  const lastActivityAtRef = useRef<number>(Date.now());
  const idleReportedRef = useRef<boolean>(false);
  const wasFullscreenRef = useRef<boolean>(Boolean(document.fullscreenElement));
  const minorSlipCountRef = useRef<number>(0);

  useEffect(() => {
    questionIdRef.current = currentQuestionId;
  }, [currentQuestionId]);

  const flushQueue = useCallback(async () => {
    if (!attemptId || !sessionToken || queueRef.current.length === 0) return;
    const batch = queueRef.current.splice(0, 50);
    try {
      const res = await api.sendTelemetry(attemptId, {
        sessionToken,
        events: batch,
      });

      if (res.warningLevel === 'escalated') {
        setNotice({
          level: 'escalated',
          message:
            'Multiple integrity reminders were triggered. Your exam remains active, and these events will be available for human-in-the-loop instructor review.',
        });
      }
    } catch {
      // Re-queue on transient network error (bounded to prevent memory growth)
      if (queueRef.current.length < 100) {
        queueRef.current.unshift(...batch);
      }
    }
  }, [attemptId, sessionToken]);

  const enqueueEvent = useCallback(
    (
      eventType: string,
      category: TelemetryCategory,
      metadata: Record<string, string | number | boolean | null> = {},
      questionIdOverride?: string | null
    ) => {
      if (!active) return;
      queueRef.current.push({
        attempt_id: attemptId,
        question_id: questionIdOverride !== undefined ? questionIdOverride : questionIdRef.current,
        event_type: eventType,
        category,
        timestamp: new Date().toISOString(),
        metadata,
      });

      if (queueRef.current.length >= 5) {
        void flushQueue();
      }
    },
    [active, attemptId, flushQueue]
  );

  const registerMinorSlip = useCallback((friendlyMessage: string) => {
    minorSlipCountRef.current += 1;
    const next = minorSlipCountRef.current;
    setMinorSlipCount(next);

    if (next === 1) {
      setNotice({
        level: 'info',
        message: `${friendlyMessage} (Gentle reminder — single slips are tolerated.)`,
      });
    } else if (next <= 3) {
      setNotice({
        level: 'reminder',
        message: `${friendlyMessage} Repeated occurrences are logged for instructor review.`,
      });
    } else {
      setNotice({
        level: 'escalated',
        message: `${friendlyMessage} Threshold exceeded (${next} notices). Your exam will not auto-submit, but this session is flagged for review.`,
      });
    }
  }, []);

  const enterFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
        wasFullscreenRef.current = true;
      }
    } catch {
      // Ignore if browser blocks fullscreen without direct user gesture
    }
  }, []);

  useEffect(() => {
    if (!active) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
        enqueueEvent('tab_hidden', 'INTEGRITY', {}, null);
      } else {
        const durationMs = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;
        hiddenAtRef.current = null;
        enqueueEvent('tab_visible', 'INTEGRITY', { durationMs }, null);
        registerMinorSlip('Please keep the exam tab active.');
      }
    };

    const handleWindowBlur = () => {
      if (!document.hidden) {
        blurredAtRef.current = Date.now();
        enqueueEvent('window_blur', 'INTEGRITY', {}, null);
      }
    };

    const handleWindowFocus = () => {
      if (blurredAtRef.current) {
        const durationMs = Date.now() - blurredAtRef.current;
        blurredAtRef.current = null;
        enqueueEvent('window_focus', 'INTEGRITY', { durationMs }, null);
        if (durationMs > 2000) {
          registerMinorSlip('Exam window lost focus briefly.');
        }
      }
    };

    const handleFullscreenChange = () => {
      const currentlyFullscreen = Boolean(document.fullscreenElement);
      setIsFullscreen(currentlyFullscreen);
      if (requireFullscreen && wasFullscreenRef.current && !currentlyFullscreen) {
        enqueueEvent('fullscreen_exited', 'INTEGRITY', {}, null);
        registerMinorSlip('Fullscreen mode was exited. Please return to fullscreen.');
      }
      wasFullscreenRef.current = currentlyFullscreen;
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      enqueueEvent('context_menu_blocked', 'INTEGRITY', {});
      registerMinorSlip('Right-click menu is disabled during the exam.');
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      lastActivityAtRef.current = Date.now();
      idleReportedRef.current = false;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toUpperCase();

      let blockedShortcut: string | null = null;
      if (e.key === 'F12') {
        blockedShortcut = 'F12';
      } else if (mod && e.shiftKey && ['I', 'J', 'C'].includes(key)) {
        blockedShortcut = `Ctrl/Cmd+Shift+${key}`;
      } else if (mod && ['C', 'V', 'U', 'X'].includes(key)) {
        blockedShortcut = `Ctrl/Cmd+${key}`;
      }

      if (blockedShortcut) {
        e.preventDefault();
        enqueueEvent('restricted_shortcut', 'INTEGRITY', { shortcut: blockedShortcut });
        registerMinorSlip(`Shortcut ${blockedShortcut} is restricted during the exam.`);
      }
    };

    const handlePointerActivity = () => {
      lastActivityAtRef.current = Date.now();
      idleReportedRef.current = false;
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerActivity);
    window.addEventListener('pointermove', handlePointerActivity, { passive: true });

    const flushTimer = window.setInterval(() => {
      void flushQueue();
    }, FLUSH_INTERVAL_MS);

    const idleTimer = window.setInterval(() => {
      const idleMs = Date.now() - lastActivityAtRef.current;
      if (idleMs >= IDLE_THRESHOLD_MS && !idleReportedRef.current) {
        idleReportedRef.current = true;
        enqueueEvent('idle_prolonged', 'BEHAVIORAL', { durationMs: idleMs });
      }
    }, 5_000);

    const heartbeatTimer = window.setInterval(async () => {
      try {
        const res = await api.sendHeartbeat(attemptId, sessionToken);
        if (res.anomalyLogged) {
          setNotice({
            level: 'escalated',
            message:
              'Session consistency change detected (e.g., network/browser change or concurrent tab).',
          });
        }
      } catch {
        // Non-blocking on transient network hiccup
      }
    }, HEARTBEAT_INTERVAL_MS);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerActivity);
      window.removeEventListener('pointermove', handlePointerActivity);
      window.clearInterval(flushTimer);
      window.clearInterval(idleTimer);
      window.clearInterval(heartbeatTimer);
    };
  }, [
    active,
    attemptId,
    enqueueEvent,
    flushQueue,
    registerMinorSlip,
    requireFullscreen,
    sessionToken,
  ]);

  return {
    notice,
    dismissNotice: () => setNotice(null),
    isFullscreen,
    enterFullscreen,
    minorSlipCount,
    logBehavioralEvent: enqueueEvent,
    flushTelemetry: flushQueue,
  };
}
