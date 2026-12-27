import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BetActionType,
  ClientEvent,
  ClientRoomState,
  RtcSignalRelayPayload,
  Seat,
  ServerEvent,
} from "@mus/shared";
import { connectGameSocket, type GameSocket } from "../ws.js";
import { loadSession, saveSession } from "../lib/storage.js";

export type SignalListener = (signal: RtcSignalRelayPayload) => void;

export type RoomSession = {
  state: ClientRoomState | null;
  connected: boolean;
  joined: boolean;
  error: { code: string; message: string } | null;
  send: (event: ClientEvent) => void;
  pickSeat: (seat: Seat) => void;
  start: () => void;
  musDecision: (mus: boolean) => void;
  discard: (cardIndices: number[]) => void;
  bet: (action: BetActionType, amount?: number) => void;
  nextRound: () => void;
  sendMedia: (video: boolean, audio: boolean) => void;
  sendSignal: (toPlayerId: string, payload: unknown) => void;
  subscribeSignal: (listener: SignalListener) => () => void;
  clearError: () => void;
};

export function useRoomSession(roomCode: string, name: string | null): RoomSession {
  const [state, setState] = useState<ClientRoomState | null>(null);
  const [connected, setConnected] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const socketRef = useRef<GameSocket | null>(null);
  const signalListener = useRef<SignalListener | null>(null);
  const pendingSignals = useRef<RtcSignalRelayPayload[]>([]);
  const nameRef = useRef(name);
  nameRef.current = name;

  const send = useCallback((event: ClientEvent) => {
    socketRef.current?.send(event);
  }, []);

  const sendMedia = useCallback(
    (video: boolean, audio: boolean) => send({ type: "rtc:media_state", video, audio }),
    [send],
  );

  const sendSignal = useCallback(
    (toPlayerId: string, payload: unknown) => send({ type: "rtc:signal", toPlayerId, payload }),
    [send],
  );

  const subscribeSignal = useCallback((listener: SignalListener) => {
    signalListener.current = listener;
    const queued = pendingSignals.current;
    pendingSignals.current = [];
    for (const signal of queued) listener(signal);
    return () => {
      if (signalListener.current === listener) signalListener.current = null;
    };
  }, []);

  useEffect(() => {
    if (!name) return;

    const join = () => {
      const sessionToken = loadSession(roomCode);
      socketRef.current?.send({
        type: "room:join",
        roomCode,
        name,
        ...(sessionToken ? { sessionToken } : {}),
      });
    };

    const socket = connectGameSocket({
      onOpen: () => {
        setConnected(true);
        join();
      },
      onClose: () => {
        setConnected(false);
      },
      onEvent: (event: ServerEvent) => {
        if (event.type === "room:joined") {
          saveSession(roomCode, event.sessionToken);
          setJoined(true);
          setError(null);
          return;
        }
        if (event.type === "room:state") {
          setState(event.state);
          return;
        }
        if (event.type === "rtc:signal") {
          const signal = { fromPlayerId: event.fromPlayerId, payload: event.payload };
          if (signalListener.current) {
            signalListener.current(signal);
          } else {
            pendingSignals.current.push(signal);
          }
          return;
        }
        if (event.type === "error") {
          setError({ code: event.code, message: event.message });
        }
      },
    });

    socketRef.current = socket;
    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [roomCode, name]);

  return {
    state,
    connected,
    joined,
    error,
    send,
    pickSeat: (seat) => send({ type: "pick_seat", seat }),
    start: () => send({ type: "start" }),
    musDecision: (mus) => send({ type: "mus_decision", mus }),
    discard: (cardIndices) => send({ type: "discard", cardIndices }),
    bet: (action, amount) =>
      send(amount === undefined ? { type: "bet_action", action } : { type: "bet_action", action, amount }),
    nextRound: () => send({ type: "next_round" }),
    sendMedia,
    sendSignal,
    subscribeSignal,
    clearError: () => setError(null),
  };
}
