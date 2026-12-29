import { useEffect, useRef } from "react";
import type { SeatPlayer } from "@mus/shared";
import type { PeerLinkState } from "../hooks/usePeerMesh.js";
import type { SeatCall } from "../hooks/useSeatCalls.js";
import { initials } from "../lib/format.js";

type CameraTileProps = {
  player: SeatPlayer | null;
  stream?: MediaStream | null;
  mano?: boolean;
  partner?: boolean;
  /** Round thumbnail with no labels: the local player. */
  self?: boolean;
  turn?: boolean;
  call?: SeatCall | null;
  timeoutSeconds?: number | null;
  linkState?: PeerLinkState | null;
  onAutoplayBlocked?: () => void;
};

export function CameraTile({
  player,
  stream,
  mano = false,
  partner = false,
  self = false,
  turn = false,
  call = null,
  timeoutSeconds = null,
  linkState = null,
  onAutoplayBlocked,
}: CameraTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const showVideo = Boolean(player?.video && stream);
  const playAudio = Boolean(!self && stream);
  const mediaActive = Boolean(player && (player.video || player.audio || stream));

  useEffect(() => {
    const play = (node: HTMLMediaElement | null, active: boolean) => {
      if (!node) return;
      node.srcObject = active ? stream ?? null : null;
      if (!active) return;
      void node.play().catch((error: unknown) => {
        if (isAutoplayBlock(error)) onAutoplayBlocked?.();
      });
    };
    play(videoRef.current, showVideo);
    play(audioRef.current, playAudio);
  }, [showVideo, playAudio, stream, onAutoplayBlocked]);

  let status: string | null = null;
  if (player && !player.connected) {
    status = timeoutSeconds !== null ? `Pasa en ${timeoutSeconds}s` : "Reconectando…";
  } else if (player && mediaActive && linkState && linkState !== "connected") {
    status = linkState === "failed" ? "Sin vídeo" : "Conectando…";
  }

  const className = ["camera-tile", self && "is-self", partner && "is-partner", turn && "is-turn"]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={className} data-away={player ? !player.connected : undefined}>
      <div className="camera-frame">
        {showVideo ? (
          <video ref={videoRef} autoPlay playsInline muted data-remote-media={self ? undefined : ""} />
        ) : (
          <span className="avatar">{player ? initials(player.name) : "·"}</span>
        )}
      </div>
      {playAudio ? <audio ref={audioRef} autoPlay data-remote-media="" /> : null}
      {self ? null : (
        <>
          {mano ? <span className="tag tag-mano">Mano</span> : null}
          {status ? <span className="tag tag-status">{status}</span> : null}
          <div className="camera-name">
            <strong>{player?.name ?? "Libre"}</strong>
            {partner ? <span>Tu pareja</span> : null}
          </div>
        </>
      )}
      {call ? (
        <span key={call.count} className="call-bubble" data-tone={call.tone}>
          {call.text}
        </span>
      ) : null}
    </div>
  );
}

function isAutoplayBlock(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotAllowedError";
}
