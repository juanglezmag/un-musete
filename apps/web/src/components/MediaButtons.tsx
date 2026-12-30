import { Icon } from "./Icon.js";

type MediaButtonsProps = {
  videoEnabled: boolean;
  audioEnabled: boolean;
  onToggleVideo: () => void;
  onToggleAudio: () => void;
};

export function MediaButtons({ videoEnabled, audioEnabled, onToggleVideo, onToggleAudio }: MediaButtonsProps) {
  return (
    <div className="media-buttons">
      <button
        className="icon-btn"
        type="button"
        aria-pressed={audioEnabled}
        aria-label={audioEnabled ? "Silenciar micrófono" : "Activar micrófono"}
        onClick={onToggleAudio}
      >
        <Icon name="mic" off={!audioEnabled} />
      </button>
      <button
        className="icon-btn"
        type="button"
        aria-pressed={videoEnabled}
        aria-label={videoEnabled ? "Apagar cámara" : "Encender cámara"}
        onClick={onToggleVideo}
      >
        <Icon name="camera" off={!videoEnabled} />
      </button>
    </div>
  );
}
