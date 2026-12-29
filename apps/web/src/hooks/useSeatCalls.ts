import { useEffect, useRef, useState } from "react";
import type { ClientRoomState } from "@mus/shared";
import { formatCall } from "../lib/format.js";

/** How long the last word of a lance stays up once the table has moved on. */
const LINGER_MS = 1800;

export type SeatCall = {
  text: string;
  tone: "quiet" | "bet" | "ordago";
  /** Changes with every call, so the same words said twice are shown twice. */
  count: number;
};

type Calls = (SeatCall | null)[];

function toneOf(call: string): SeatCall["tone"] {
  if (call === "órdago") return "ordago";
  return call.startsWith("envido") || call === "quiero" ? "bet" : "quiet";
}

/** What each seat has just said, cleared when the lance it belonged to is over. */
export function useSeatCalls(state: ClientRoomState): Calls {
  const [calls, setCalls] = useState<Calls>([null, null, null, null]);
  const previous = useRef(state);
  const count = useRef(0);

  useEffect(() => {
    const before = previous.current;
    previous.current = state;
    if (before === state) return;
    const spoke = state.seats.map((player, seat) => {
      const call = player?.lastCall;
      if (!call) return null;
      const held = before.turnSeat === seat && (state.turnSeat !== seat || state.phase !== before.phase);
      if (call === before.seats[seat]?.lastCall && !held) return null;
      count.current += 1;
      return { text: formatCall(call) ?? call, tone: toneOf(call), count: count.current };
    });
    if (spoke.some(Boolean)) setCalls((current) => current.map((call, seat) => spoke[seat] ?? call));
  }, [state]);

  useEffect(() => {
    const last = count.current;
    const timer = window.setTimeout(() => {
      setCalls((current) => current.map((call) => (call && call.count > last ? call : null)));
    }, LINGER_MS);
    return () => window.clearTimeout(timer);
  }, [state.phase, state.roundNumber]);

  return calls;
}
