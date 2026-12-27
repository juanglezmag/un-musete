import { useEffect, useRef, useState } from "react";
import type { ClientRoomState, Seat, SeatPlayer } from "@mus/shared";
import { teamOfSeat } from "@mus/shared";
import { Filigree } from "../components/Filigree.js";
import { relativeSeats, seatTeamName } from "../lib/format.js";

type LobbyProps = {
  state: ClientRoomState;
  playerName: string;
  localStream: MediaStream | null;
  videoEnabled: boolean;
  audioEnabled: boolean;
  mediaError: string | null;
  onToggleVideo: () => void;
  onToggleAudio: () => void;
  onPickSeat: (seat: Seat) => void;
  onStart: () => void;
};

export function Lobby({
  state,
  playerName,
  localStream,
  videoEnabled,
  audioEnabled,
  mediaError,
  onToggleVideo,
  onToggleAudio,
  onPickSeat,
  onStart,
}: LobbyProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [copied, setCopied] = useState(false);
  const seated = state.seats.filter(Boolean).length;
  const canStart = state.legalActions.includes("start");
  const missing = 4 - seated;
  const layout = relativeSeats(state.mySeat);
  const seatedName = state.seats.find((player) => player?.playerId === state.myPlayerId)?.name ?? "";
  const displayName = (seatedName || playerName).trim();
  const initial = displayName.slice(0, 1).toUpperCase();

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = localStream;
    }
  }, [localStream, videoEnabled]);

  const share = async () => {
    const url = `${window.location.origin}/room/${state.roomCode}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Un Musete", text: `Únete a mi partida de Un Musete: ${state.roomCode}`, url });
        setCopied(true);
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      } catch {
        setCopied(false);
      }
    }
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <main className="screen lobby-screen">
      <Filigree />
      <section className="panel dashed room-code-panel">
        <div>
          <p className="eyebrow">Enlace de partida</p>
          <p className="room-code">{state.roomCode}</p>
        </div>
        <button className="btn btn-gold btn-small" type="button" onClick={() => void share()}>
          {copied ? "Copiado" : "Copiar enlace"}
        </button>
      </section>

      <section className="panel preview-panel">
        <p className="eyebrow">Vista previa · Señas</p>
        <div className="preview-stage">
          {videoEnabled && localStream ? (
            <video ref={videoRef} autoPlay playsInline muted />
          ) : (
            initial ? (
              <div className="avatar avatar-lg">{initial}</div>
            ) : (
              <div className="avatar avatar-lg avatar-silhouette" aria-hidden="true">
                <svg viewBox="0 0 64 64">
                  <circle cx="32" cy="22" r="12" />
                  <path d="M10 56c2.8-13.2 12.2-20 22-20s19.2 6.8 22 20" />
                </svg>
              </div>
            )
          )}
        </div>
        <p className="preview-caption">Cámara activa (opcional)</p>
        <div className="toggle-row">
          <button
            className={`btn btn-toggle${videoEnabled ? " is-on" : ""}`}
            type="button"
            onClick={onToggleVideo}
          >
            {videoEnabled ? "Cam on" : "Cam off"}
          </button>
          <button
            className={`btn btn-toggle${audioEnabled ? " is-on" : " is-off"}`}
            type="button"
            onClick={onToggleAudio}
          >
            {audioEnabled ? "Mic on" : "Mic off"}
          </button>
        </div>
        {mediaError ? <p className="form-error">{mediaError}</p> : null}
        {!localStream ? (
          <button className="btn btn-ghost" type="button" onClick={onToggleVideo}>
            Activar cámara
          </button>
        ) : null}
      </section>

      <div className="seat-heading">
        <p>Elige asiento (en cruz)</p>
        <span className="mono">
          {seated} / 4
        </span>
      </div>

      <div className="seat-cross">
        <SeatCard
          seat={layout.partner}
          player={state.seats[layout.partner] ?? null}
          mine={state.mySeat === layout.partner}
          onPick={onPickSeat}
        />
        <div className="seat-mid">
          <SeatCard
            seat={layout.left}
            player={state.seats[layout.left] ?? null}
            mine={state.mySeat === layout.left}
            onPick={onPickSeat}
          />
          <SeatCard
            seat={layout.right}
            player={state.seats[layout.right] ?? null}
            mine={state.mySeat === layout.right}
            onPick={onPickSeat}
          />
        </div>
        <SeatCard
          seat={layout.me}
          player={state.seats[layout.me] ?? null}
          mine={state.mySeat === layout.me}
          onPick={onPickSeat}
        />
      </div>

      {canStart ? (
        <button className="btn btn-gold" type="button" onClick={onStart}>
          Empezar partida
        </button>
      ) : (
        <p className="wait-banner">
          {missing > 0
            ? `Esperando ${missing} jugador${missing === 1 ? "" : "es"} para empezar…`
            : "Siéntate en un asiento libre para empezar…"}
        </p>
      )}
    </main>
  );
}

function SeatCard({
  seat,
  player,
  mine,
  onPick,
}: {
  seat: Seat;
  player: SeatPlayer | null;
  mine: boolean;
  onPick: (seat: Seat) => void;
}) {
  const team = seatTeamName(seat);
  const open = !player;
  return (
    <button
      type="button"
      className={`seat-card${mine ? " is-mine" : ""}${open ? " is-open" : ""}`}
      onClick={() => {
        if (open || mine) onPick(seat);
      }}
      disabled={!open && !mine}
    >
      <span className={`badge ${teamOfSeat(seat) === 0 ? "badge-oros" : "badge-copas"}`}>
        {mine ? `${team} · Tú` : team}
      </span>
      <strong>{player?.name ?? "Libre"}</strong>
      <span className="seat-sub">
        {player ? (player.video ? "Cámara lista" : "Cámara off") : "Toca para sentarte"}
      </span>
    </button>
  );
}
