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

export type RoomSession = {
  state: ClientRoomState | null;
  connected: boolean;
  joined: boolean;
  error: { code: string; message: string } | null;
  incomingSignal: RtcSignalRelayPayload | null;
  send: (event: ClientEvent) => void;
  pickSeat: (seat: Seat) => void;
  start: () => void;
  musDecision: (mus: boolean) => void;
  discard: (cardIndices: number[]) => void;
  bet: (action: BetActionType, amount?: number) => void;
  nextRound: () => void;
  sendMedia: (video: boolean, audio: boolean) => void;
  sendSignal: (toPlayerId: string, payload: unknown) => void;
  clearError: () => void;
};

export function useRoomSession(roomCode: string, name: string | null): RoomSession {
  const [state, setState] = useState<ClientRoomState | null>(null);
  const [connected, setConnected] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [incomingSignal, setIncomingSignal] = useState<RtcSignalRelayPayload | null>(null);
  const signalSeq = useRef(0);
  const socketRef = useRef<GameSocket | null>(null);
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
          signalSeq.current += 1;
          setIncomingSignal({
            fromPlayerId: event.fromPlayerId,
            payload: { seq: signalSeq.current, body: event.payload },
          });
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
    incomingSignal,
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
    clearError: () => setError(null),
  };
}
