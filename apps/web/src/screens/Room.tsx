import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { SeatPlayer } from "@mus/shared";
import { createRoom, getIceServers, getRoom } from "../api.js";
import { Filigree } from "../components/Filigree.js";
import { Toast } from "../components/Toast.js";
import { useLocalMedia } from "../hooks/useLocalMedia.js";
import { usePeerMesh } from "../hooks/usePeerMesh.js";
import { useRoomSession } from "../hooks/useRoomSession.js";
import { loadName, loadSession, saveName } from "../lib/storage.js";
import { Lobby } from "./Lobby.js";
import { Mesa } from "./Mesa.js";

type RoomProps = {
  roomCode: string;
  onHome: () => void;
  onEnterRoom: (roomCode: string) => void;
};

type Gate = "loading" | "missing" | "full" | "name" | "ready";

export function Room({ roomCode, onHome, onEnterRoom }: RoomProps) {
  const [gate, setGate] = useState<Gate>("loading");
  const [startedWithoutSeat, setStartedWithoutSeat] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState(loadName);
  const [iceServers, setIceServers] = useState<RTCIceServer[]>([
    { urls: "stun:stun.l.google.com:19302" },
  ]);
  const [iceReady, setIceReady] = useState(false);
  const media = useLocalMedia();
  const session = useRoomSession(roomCode, gate === "ready" ? name : null);

  useEffect(() => {
    let cancelled = false;
    setGate("loading");
    setStartedWithoutSeat(false);
    void getRoom(roomCode)
      .then((info) => {
        if (cancelled) return;
        const storedName = loadName();
        const token = loadSession(roomCode);
        if (!info.exists) {
          setGate("missing");
          return;
        }
        if (!token && info.playerCount >= 4 && info.status === "lobby") {
          setGate("full");
          return;
        }
        if (!token && info.status !== "lobby") {
          setStartedWithoutSeat(true);
          setGate("full");
          return;
        }
        if (!storedName && !token) {
          setGate("name");
          return;
        }
        setName(storedName || "Jugador");
        setGate("ready");
      })
      .catch(() => {
        if (!cancelled) setGate("missing");
      });
    return () => {
      cancelled = true;
    };
  }, [roomCode]);

  useEffect(() => {
    if (gate === "ready") void media.start();
  }, [gate, media.start]);

  useEffect(() => {
    if (!session.joined) return;
    let cancelled = false;
    void getIceServers(loadSession(roomCode))
      .then((body) => {
        if (cancelled) return;
        if (body.iceServers.length > 0) setIceServers(body.iceServers);
        setIceReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setIceServers([{ urls: "stun:stun.l.google.com:19302" }]);
        setIceReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [session.joined, roomCode]);

  useEffect(() => {
    if (!session.joined) return;
    session.sendMedia(media.videoEnabled, media.audioEnabled);
  }, [session.joined, media.videoEnabled, media.audioEnabled, session.sendMedia]);

  useEffect(() => {
    if (session.error?.code === "ROOM_FULL" || session.error?.code === "GAME_IN_PROGRESS") {
      setStartedWithoutSeat(session.error.code === "GAME_IN_PROGRESS");
      setGate("full");
    }
    if (session.error?.code === "ROOM_NOT_FOUND") {
      setGate("missing");
    }
  }, [session.error]);

  const peers = useMemo<SeatPlayer[]>(() => {
    if (!session.state) return [];
    return session.state.seats.filter((player): player is SeatPlayer => player !== null);
  }, [session.state]);

  const peerMesh = usePeerMesh({
    myPlayerId: session.state?.myPlayerId ?? null,
    peers,
    localStream: media.stream,
    iceServers,
    iceReady,
    sendSignal: session.sendSignal,
    subscribeSignal: session.subscribeSignal,
  });

  const submitName = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = nameDraft.trim();
    if (!trimmed) return;
    saveName(trimmed);
    setName(trimmed);
    setGate("ready");
  };

  const createFresh = async () => {
    const stored = loadName() || nameDraft.trim() || "Jugador";
    saveName(stored);
    const room = await createRoom();
    onEnterRoom(room.roomCode);
  };

  if (gate === "loading") {
    return (
      <main className="screen status-screen">
        <Filigree />
        <p className="eyebrow">Sala {roomCode}</p>
        <h1 className="display-title">Cargando…</h1>
      </main>
    );
  }

  if (gate === "missing") {
    return (
      <main className="screen status-screen">
        <Filigree />
        <p className="eyebrow">Sala {roomCode}</p>
        <h1 className="display-title">Sala no encontrada</h1>
        <p className="subtitle">El enlace ha caducado o el código no existe.</p>
        <button className="btn btn-gold" type="button" onClick={onHome}>
          Volver al inicio
        </button>
      </main>
    );
  }

  if (gate === "full" || session.error?.code === "ROOM_FULL" || session.error?.code === "GAME_IN_PROGRESS") {
    const gameStarted = session.error?.code === "GAME_IN_PROGRESS" || startedWithoutSeat;
    return (
      <main className="screen status-screen">
        <Filigree />
        <p className="eyebrow">Sala {roomCode}</p>
        <h1 className="display-title">{gameStarted ? "Partida en curso" : "Sala completa"}</h1>
        <p className="subtitle">
          {gameStarted
            ? "Esta partida ya ha empezado. Si ya estabas dentro, ábrela desde el mismo navegador, o crea una partida nueva."
            : "Esta sala ya está llena (4/4). Si ya estabas dentro, ábrela desde el mismo navegador, o crea una partida nueva."}
        </p>
        <button className="btn btn-gold" type="button" onClick={() => void createFresh()}>
          Crear nueva partida
        </button>
        <button className="btn btn-ghost" type="button" onClick={onHome}>
          Volver al inicio
        </button>
      </main>
    );
  }

  if (gate === "name") {
    return (
      <main className="screen status-screen">
        <Filigree />
        <p className="eyebrow">Sala {roomCode}</p>
        <h1 className="display-title">¿Cómo te llamas?</h1>
        <form className="panel dashed" onSubmit={submitName}>
          <label className="field-label" htmlFor="join-name">
            Tu nombre en la mesa
          </label>
          <input
            id="join-name"
            className="text-input"
            value={nameDraft}
            maxLength={24}
            autoFocus
            onChange={(event) => setNameDraft(event.target.value)}
          />
          <button className="btn btn-gold" type="submit">
            Entrar a la sala
          </button>
        </form>
      </main>
    );
  }

  const playing = session.state && session.state.status !== "lobby";

  return (
    <>
      {!session.connected ? <div className="banner-lost">Conexión perdida. Reintentando…</div> : null}
      <Toast
        message={
          session.error &&
          session.error.code !== "ROOM_FULL" &&
          session.error.code !== "GAME_IN_PROGRESS" &&
          session.error.code !== "ROOM_NOT_FOUND"
            ? session.error.message
            : null
        }
        onDismiss={session.clearError}
      />
      {!session.state ? (
        <main className="screen status-screen">
          <Filigree />
          <p className="eyebrow">Sala {roomCode}</p>
          <h1 className="display-title">Entrando…</h1>
        </main>
      ) : playing ? (
        <Mesa
          state={session.state}
          localStream={media.stream}
          remoteStreams={peerMesh.streams}
          peerStates={peerMesh.states}
          videoEnabled={media.videoEnabled}
          audioEnabled={media.audioEnabled}
          onToggleVideo={media.toggleVideo}
          onToggleAudio={media.toggleAudio}
          onMus={session.musDecision}
          onDiscard={session.discard}
          onBet={session.bet}
          onNext={session.nextRound}
          onNewMatch={() => void createFresh()}
          nextLocked={Boolean(session.error)}
        />
      ) : (
        <Lobby
          state={session.state}
          playerName={name ?? ""}
          localStream={media.stream}
          videoEnabled={media.videoEnabled}
          audioEnabled={media.audioEnabled}
          mediaError={media.mediaError}
          onToggleVideo={media.toggleVideo}
          onToggleAudio={media.toggleAudio}
          onPickSeat={session.pickSeat}
          onStart={session.start}
        />
      )}
    </>
  );
}
