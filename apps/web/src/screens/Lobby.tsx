import { useState } from "react";
import type { ClientRoomState, Seat } from "@mus/shared";
import { CameraTile } from "../components/CameraTile.js";
import { Icon } from "../components/Icon.js";
import { MediaButtons } from "../components/MediaButtons.js";
import { relativeSeats } from "../lib/format.js";

type LobbyProps = {
  state: ClientRoomState;
  localStream: MediaStream | null;
  videoEnabled: boolean;
  audioEnabled: boolean;
  mediaError: string | null;
  onToggleVideo: () => void;
  onToggleAudio: () => void;
  onPickSeat: (seat: Seat) => void;
  onStart: () => void;
  onLeave: () => void;
};

export function Lobby({
  state,
  localStream,
  videoEnabled,
  audioEnabled,
  mediaError,
  onToggleVideo,
  onToggleAudio,
  onPickSeat,
  onStart,
  onLeave,
}: LobbyProps) {
  const [copied, setCopied] = useState(false);
  const missing = state.seats.filter((player) => player === null).length;
  const layout = relativeSeats(state.mySeat);

  const share = async () => {
    const url = `${window.location.origin}/room/${state.roomCode}`;
    if (navigator.share) {
      // Closing the share panel rejects too: nothing to report.
      await navigator.share({ title: "Un Musete", text: "Vente a echar un mus", url }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const seat = (at: Seat, area: string, role: string) => {
    const player = state.seats[at] ?? null;
    const mine = state.mySeat === at;
    return (
      <button
        type="button"
        className="seat"
        data-area={area}
        data-open={player === null}
        disabled={player !== null}
        onClick={() => onPickSeat(at)}
      >
        {player ? (
          <CameraTile
            self
            partner={area === "partner"}
            player={mine ? { ...player, video: videoEnabled, audio: audioEnabled } : { ...player, video: false }}
            stream={mine ? localStream : null}
          />
        ) : (
          <span className="seat-empty">+</span>
        )}
        <strong>{mine ? "Tú" : player?.name ?? "Libre"}</strong>
        <span>{player ? role : "Sentarme aquí"}</span>
      </button>
    );
  };

  return (
    <main className="screen lobby-screen">
      <header className="lobby-head">
        <button className="icon-btn" type="button" aria-label="Salir" onClick={onLeave}>
          <Icon name="close" />
        </button>
        <p>
          <span>Sala</span>
          <strong className="room-code">{state.roomCode}</strong>
        </p>
        <MediaButtons
          videoEnabled={videoEnabled}
          audioEnabled={audioEnabled}
          onToggleVideo={onToggleVideo}
          onToggleAudio={onToggleAudio}
        />
      </header>

      <section className="lobby-table" aria-label="Asientos">
        {seat(layout.partner, "partner", "Tu pareja")}
        {seat(layout.left, "left", "Rival")}
        {seat(layout.right, "right", "Rival")}
        {seat(layout.me, "me", state.mySeat === null ? "Libre" : "Tu sitio")}
        <p className="lobby-count">
          <strong>{4 - missing}</strong>
          <span>de 4</span>
        </p>
      </section>

      {mediaError ? <p className="help-note">{mediaError}</p> : null}

      <footer className="lobby-foot">
        <button className={`btn ${missing > 0 ? "btn-gold" : "btn-quiet"}`} type="button" onClick={() => void share()}>
          <Icon name="share" />
          {copied ? "Enlace copiado" : missing > 0 ? `Invitar (faltan ${missing})` : "Enlace"}
        </button>
        {state.legalActions.includes("start") ? (
          <button className="btn btn-gold" type="button" onClick={onStart}>
            Empezar partida
          </button>
        ) : null}
      </footer>
    </main>
  );
}
