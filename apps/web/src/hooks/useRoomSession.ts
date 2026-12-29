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
  nextRound: (roundNumber: number) => void;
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
  const transportRef = useRef<"ws" | "http">("ws");
  const signalListener = useRef<SignalListener | null>(null);
  const pendingSignals = useRef<RtcSignalRelayPayload[]>([]);
  const nameRef = useRef(name);
  nameRef.current = name;
  const clearError = useCallback(() => setError(null), []);

  const deliverSignal = useCallback((signal: RtcSignalRelayPayload) => {
    if (signalListener.current) {
      signalListener.current(signal);
    } else {
      pendingSignals.current.push(signal);
    }
  }, []);

  const send = useCallback((event: ClientEvent) => {
    if (transportRef.current === "http") {
      const sessionToken = loadSession(roomCode);
      if (!sessionToken) return;
      void fetch(`/api/rooms/${encodeURIComponent(roomCode)}/action`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionToken, event }),
      })
        .then(async (response) => {
          const body = (await response.json()) as { state?: ClientRoomState; code?: string; message?: string };
          if (!response.ok) {
            setError({ code: body.code ?? "ERROR", message: body.message ?? "No se pudo jugar." });
            return;
          }
          if (body.state) setState(body.state);
        })
        .catch(() => {
          setError({ code: "NETWORK", message: "Se perdió la conexión con la mesa." });
        });
      return;
    }
    socketRef.current?.send(event);
  }, [roomCode]);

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

    let stopped = false;
    let pollTimer: number | undefined;
    let opened = false;
    transportRef.current = "ws";

    const applySignals = (signals: RtcSignalRelayPayload[] | undefined) => {
      for (const signal of signals ?? []) deliverSignal(signal);
    };

    const poll = async () => {
      const sessionToken = loadSession(roomCode);
      if (!sessionToken || stopped) return;
      try {
        const response = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/state`, {
          headers: { "x-mus-session": sessionToken },
        });
        const body = (await response.json()) as {
          state?: ClientRoomState;
          signals?: RtcSignalRelayPayload[];
          code?: string;
          message?: string;
        };
        if (!response.ok) {
          setError({ code: body.code ?? "ERROR", message: body.message ?? "No se pudo leer la mesa." });
          return;
        }
        if (body.state) setState(body.state);
        applySignals(body.signals);
        setConnected(true);
      } catch {
        if (!stopped) setConnected(false);
      }
    };

    const startHttp = async () => {
      if (stopped || transportRef.current === "http") return;
      transportRef.current = "http";
      socketRef.current?.close();
      socketRef.current = null;
      try {
        const sessionToken = loadSession(roomCode);
        const response = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/join`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name,
            ...(sessionToken ? { sessionToken } : {}),
          }),
        });
        const body = (await response.json()) as {
          sessionToken?: string;
          state?: ClientRoomState;
          code?: string;
          message?: string;
        };
        if (!response.ok || !body.sessionToken || !body.state) {
          setError({ code: body.code ?? "ERROR", message: body.message ?? "No se pudo entrar a la sala." });
          setConnected(false);
          return;
        }
        saveSession(roomCode, body.sessionToken);
        setJoined(true);
        setConnected(true);
        setState(body.state);
        setError(null);
        pollTimer = window.setInterval(() => {
          void poll();
        }, 700);
      } catch {
        if (!stopped) {
          setConnected(false);
          setError({ code: "NETWORK", message: "No se pudo entrar a la sala." });
        }
      }
    };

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
        if (transportRef.current !== "ws") return;
        opened = true;
        setConnected(true);
        join();
      },
      onClose: () => {
        if (transportRef.current !== "ws") return;
        setConnected(false);
        if (!opened) void startHttp();
      },
      onEvent: (event: ServerEvent) => {
        if (transportRef.current !== "ws") return;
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
          deliverSignal({ fromPlayerId: event.fromPlayerId, payload: event.payload });
          return;
        }
        if (event.type === "error") {
          setError({ code: event.code, message: event.message });
        }
      },
    });

    socketRef.current = socket;
    const fallback = window.setTimeout(() => {
      if (!opened && transportRef.current === "ws") void startHttp();
    }, 1200);

    return () => {
      stopped = true;
      window.clearTimeout(fallback);
      if (pollTimer !== undefined) window.clearInterval(pollTimer);
      socket.close();
      socketRef.current = null;
    };
  }, [roomCode, name, deliverSignal]);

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
    nextRound: (roundNumber) => send({ type: "next_round", roundNumber }),
    sendMedia,
    sendSignal,
    subscribeSignal,
    clearError,
  };
}
