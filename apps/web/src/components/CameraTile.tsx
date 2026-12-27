import { useEffect, useRef } from "react";
import type { SeatPlayer } from "@mus/shared";
import type { PeerLinkState } from "../hooks/usePeerMesh.js";
import { formatCall, initials } from "../lib/format.js";

type CameraTileProps = {
  player: SeatPlayer | null;
  stream?: MediaStream | null;
  mano?: boolean;
  partner?: boolean;
  compact?: boolean;
  emptyLabel?: string;
  muted?: boolean;
  timeoutSeconds?: number | null;
  linkState?: PeerLinkState | null;
  onAutoplayBlocked?: () => void;
};

export function CameraTile({
  player,
  stream,
  mano = false,
  partner = false,
  compact = false,
  emptyLabel = "Libre",
  muted = false,
  timeoutSeconds = null,
  linkState = null,
  onAutoplayBlocked,
}: CameraTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const showVideo = Boolean(player?.video && stream);
  const remote = !muted;
  const playAudio = Boolean(remote && stream);
  const mediaActive = Boolean(player && (player.video || player.audio || stream));
  const showLink =
    Boolean(player?.connected && mediaActive && linkState && linkState !== "connected");

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.srcObject = showVideo ? stream ?? null : null;
      if (showVideo) {
        void video.play().catch((error: unknown) => {
          if (isAutoplayBlock(error)) onAutoplayBlocked?.();
        });
      }
    }
    const audio = audioRef.current;
    if (audio) {
      audio.srcObject = playAudio ? stream ?? null : null;
      if (playAudio) {
        void audio.play().catch((error: unknown) => {
          if (isAutoplayBlock(error)) onAutoplayBlocked?.();
        });
      }
    }
  }, [showVideo, playAudio, stream, onAutoplayBlocked]);

  const call = formatCall(player?.lastCall);

  return (
    <div className={`camera-tile${partner ? " is-partner" : ""}${compact ? " is-compact" : ""}`}>
      <div className="camera-badges">
        {mano ? <span className="badge badge-mano">Mano</span> : null}
        {partner ? <span className="badge badge-partner">Tu pareja</span> : null}
        {!compact && player && !player.video ? <span className="badge badge-nocam">Sin cám</span> : null}
        {player && !player.connected ? <span className="badge badge-reconnect">Reconectando…</span> : null}
        {timeoutSeconds !== null ? (
          <span className="badge badge-timeout">Auto-paso en {timeoutSeconds}s</span>
        ) : null}
        {compact && call ? <span className="chip-call">{call}</span> : null}
      </div>

      {showVideo ? (
        <video ref={videoRef} autoPlay playsInline muted data-remote-media={remote ? "" : undefined} />
      ) : (
        <div className="avatar">{player ? initials(player.name) : "·"}</div>
      )}

      {playAudio ? <audio ref={audioRef} autoPlay playsInline data-remote-media="" /> : null}

      {showLink ? (
        <span className={`link-pill${linkState === "failed" ? " is-failed" : ""}`}>
          {linkState === "failed" ? "Sin P2P" : "Conectando…"}
        </span>
      ) : null}

      <div className="camera-meta">
        {!compact && call ? <span className="chip-call">{call}</span> : null}
        <strong>{player?.name ?? emptyLabel}</strong>
      </div>
    </div>
  );
}

function isAutoplayBlock(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotAllowedError";
}
