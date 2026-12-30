import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientRoomState } from "@mus/shared";

/** Buttons change place between turns: ignore a tap aimed at the previous ones. */
const SETTLE_MS = 250;
const GIVE_UP_MS = 5000;

function tableKey(state: ClientRoomState): string {
  return [
    state.roundNumber,
    state.phase,
    state.turnSeat,
    state.betState?.currentStake,
    state.legalActions.join(),
    state.myHand.length,
  ].join("|");
}

/** One tap, one action: locks from the tap until the table moves, the server objects, or it times out. */
export function useActionLock(state: ClientRoomState, error: unknown) {
  const key = tableKey(state);
  const [sentAt, setSentAt] = useState<string | null>(null);
  const locked = useRef(false);
  const changedAt = useRef(0);

  useEffect(() => {
    changedAt.current = performance.now();
    locked.current = false;
    setSentAt(null);
  }, [key]);

  useEffect(() => {
    if (!error) return;
    locked.current = false;
    setSentAt(null);
  }, [error]);

  useEffect(() => {
    if (sentAt === null) return;
    const timer = window.setTimeout(() => {
      locked.current = false;
      setSentAt(null);
    }, GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [sentAt]);

  const run = useCallback(
    (action: () => void) => {
      if (locked.current || performance.now() - changedAt.current < SETTLE_MS) return;
      locked.current = true;
      setSentAt(key);
      action();
    },
    [key],
  );

  return { sending: sentAt === key, run };
}
