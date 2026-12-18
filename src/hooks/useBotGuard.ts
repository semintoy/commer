import { useCallback, useRef, useState } from 'react';

export type BotTriggerReason = 'periodic' | 'rapid_activity' | 'suspicious_form';

interface PendingChallenge {
  reason: BotTriggerReason;
  actionLabel: string;
  onApproved: () => void;
}

const PERIODIC_THRESHOLD = 7; // Every 7 interactive operations triggers a quick human check
const RAPID_WINDOW_MS = 2600;
const RAPID_COUNT_THRESHOLD = 4; // 4+ actions within 2.6 seconds triggers rapid-activity check

export function useBotGuard() {
  const actionCountRef = useRef(0);
  const recentTimestampsRef = useRef<number[]>([]);
  const lastVerifiedAtRef = useRef<number>(0);

  const [challenge, setChallenge] = useState<PendingChallenge | null>(null);
  const [verifiedCount, setVerifiedCount] = useState(0);

  const guardAction = useCallback(
    (actionLabel: string, callback: () => void, options?: { force?: boolean; reason?: BotTriggerReason }) => {
      const now = Date.now();

      if (options?.force) {
        setChallenge({
          reason: options.reason ?? 'suspicious_form',
          actionLabel,
          onApproved: callback,
        });
        return;
      }

      // Track recent rapid-fire timestamps
      recentTimestampsRef.current = recentTimestampsRef.current.filter((t) => now - t < RAPID_WINDOW_MS);
      recentTimestampsRef.current.push(now);
      actionCountRef.current += 1;

      const recentlyVerified = now - lastVerifiedAtRef.current < 12000;

      // Trigger 1: Suspicious rapid-fire activity
      if (!recentlyVerified && recentTimestampsRef.current.length >= RAPID_COUNT_THRESHOLD) {
        recentTimestampsRef.current = [];
        setChallenge({
          reason: 'rapid_activity',
          actionLabel,
          onApproved: callback,
        });
        return;
      }

      // Trigger 2: Periodic security verification every N actions
      if (actionCountRef.current >= PERIODIC_THRESHOLD) {
        actionCountRef.current = 0;
        setChallenge({
          reason: 'periodic',
          actionLabel,
          onApproved: callback,
        });
        return;
      }

      callback();
    },
    []
  );

  const completeChallenge = useCallback(() => {
    lastVerifiedAtRef.current = Date.now();
    actionCountRef.current = 0;
    recentTimestampsRef.current = [];
    setVerifiedCount((c) => c + 1);
    const pending = challenge;
    setChallenge(null);
    if (pending) {
      pending.onApproved();
    }
  }, [challenge]);

  const cancelChallenge = useCallback(() => {
    setChallenge(null);
  }, []);

  return {
    challenge,
    verifiedCount,
    guardAction,
    completeChallenge,
    cancelChallenge,
  };
}
