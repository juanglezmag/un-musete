import { useCallback, useEffect, useRef, useState } from "react";

export type LocalMedia = {
  stream: MediaStream | null;
  videoEnabled: boolean;
  audioEnabled: boolean;
  mediaError: string | null;
  start: () => Promise<void>;
  toggleVideo: () => void;
  toggleAudio: () => void;
};

export function useLocalMedia(): LocalMedia {
  const streamRef = useRef<MediaStream | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const started = useRef(false);

  const attach = (next: MediaStream, video: boolean, audio: boolean) => {
    streamRef.current = next;
    setStream(next);
    setVideoEnabled(video);
    setAudioEnabled(audio);
  };

  const start = useCallback(async () => {
    if (started.current) return;
    started.current = true;
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError("Este dispositivo no permite cámara ni micrófono.");
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: true,
      });
      attach(media, true, true);
      setMediaError(null);
    } catch {
      try {
        const media = await navigator.mediaDevices.getUserMedia({ audio: true });
        attach(media, false, true);
        setMediaError("Cámara no disponible. Puedes seguir jugando.");
      } catch {
        setMediaError("Cámara y micrófono no disponibles. Puedes seguir jugando.");
      }
    }
  }, []);

  const toggleVideo = useCallback(() => {
    const media = streamRef.current;
    if (!media) return;
    const track = media.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setVideoEnabled(track.enabled);
  }, []);

  const toggleAudio = useCallback(() => {
    const media = streamRef.current;
    if (!media) return;
    const track = media.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setAudioEnabled(track.enabled);
  }, []);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return { stream, videoEnabled, audioEnabled, mediaError, start, toggleVideo, toggleAudio };
}
