import { useEffect, useRef } from "react";
import type { SeatPlayer } from "@mus/shared";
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
}: CameraTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const showVideo = Boolean(player?.video && stream);

  useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    node.srcObject = showVideo ? stream ?? null : null;
  }, [showVideo, stream]);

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
        <video ref={videoRef} autoPlay playsInline muted={muted} />
      ) : (
        <div className="avatar">{player ? initials(player.name) : "·"}</div>
      )}

      <div className="camera-meta">
        {!compact && call ? <span className="chip-call">{call}</span> : null}
        <strong>{player?.name ?? emptyLabel}</strong>
      </div>
    </div>
  );
}
