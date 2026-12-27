import { useEffect, useRef, useState } from "react";
import type { RtcSignalRelayPayload, SeatPlayer } from "@mus/shared";
import type { SignalListener } from "./useRoomSession.js";

type SignalBody =
  | { kind: "offer"; sdp: RTCSessionDescriptionInit }
  | { kind: "answer"; sdp: RTCSessionDescriptionInit }
  | { kind: "ice"; candidate: RTCIceCandidateInit };

function iceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];
  const turnUrl = import.meta.env.VITE_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: import.meta.env.VITE_TURN_USER,
      credential: import.meta.env.VITE_TURN_CREDENTIAL,
    });
  }
  return servers;
}

function isSignalBody(value: unknown): value is SignalBody {
  if (!value || typeof value !== "object" || !("kind" in value)) return false;
  const kind = (value as { kind: unknown }).kind;
  return kind === "offer" || kind === "answer" || kind === "ice";
}

export function usePeerMesh(options: {
  myPlayerId: string | null;
  peers: SeatPlayer[];
  localStream: MediaStream | null;
  sendSignal: (toPlayerId: string, payload: unknown) => void;
  subscribeSignal: (listener: SignalListener) => () => void;
}): Record<string, MediaStream> {
  const { myPlayerId, peers, localStream, sendSignal, subscribeSignal } = options;
  const pcs = useRef(new Map<string, RTCPeerConnection>());
  const makingOffer = useRef(new Set<string>());
  const sendRef = useRef(sendSignal);
  sendRef.current = sendSignal;
  const myIdRef = useRef(myPlayerId);
  myIdRef.current = myPlayerId;
  const localStreamRef = useRef(localStream);
  localStreamRef.current = localStream;
  const pendingSignals = useRef<RtcSignalRelayPayload[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const peerKey = peers
    .map((peer) => peer.playerId)
    .sort()
    .join(",");

  const ensurePc = (peerId: string): RTCPeerConnection => {
    const existing = pcs.current.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    pcs.current.set(peerId, pc);

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendRef.current(peerId, { kind: "ice", candidate: event.candidate.toJSON() });
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      setRemoteStreams((current) => ({ ...current, [peerId]: stream }));
    };

    pc.onnegotiationneeded = async () => {
      const localId = myIdRef.current;
      if (!localId || localId > peerId) return;
      try {
        makingOffer.current.add(peerId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (pc.localDescription) {
          sendRef.current(peerId, { kind: "offer", sdp: pc.localDescription });
        }
      } catch {
        // Ignore transient negotiation errors; a later state tick can retry.
      } finally {
        makingOffer.current.delete(peerId);
      }
    };

    const stream = localStreamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }
    } else {
      pc.addTransceiver("audio", { direction: "recvonly" });
      pc.addTransceiver("video", { direction: "recvonly" });
    }

    return pc;
  };

  const handleSignal = (incoming: RtcSignalRelayPayload) => {
    const localId = myIdRef.current;
    if (!localId) {
      pendingSignals.current.push(incoming);
      return;
    }
    const peerId = incoming.fromPlayerId;
    if (!isSignalBody(incoming.payload)) return;
    const pc = ensurePc(peerId);
    const payload = incoming.payload;

    void (async () => {
      try {
        if (payload.kind === "offer") {
          const polite = localId > peerId;
          const collision = makingOffer.current.has(peerId) || pc.signalingState !== "stable";
          if (collision && !polite) return;
          if (collision && polite) {
            await pc.setLocalDescription({ type: "rollback" });
          }
          await pc.setRemoteDescription(payload.sdp);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (pc.localDescription) {
            sendRef.current(peerId, { kind: "answer", sdp: pc.localDescription });
          }
          return;
        }
        if (payload.kind === "answer") {
          if (pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(payload.sdp);
          }
          return;
        }
        if (payload.kind === "ice" && payload.candidate) {
          await pc.addIceCandidate(payload.candidate);
        }
      } catch {
        // Stale ICE/SDP from a reconnect is safe to ignore.
      }
    })();
  };

  const handleSignalRef = useRef(handleSignal);
  handleSignalRef.current = handleSignal;

  useEffect(() => {
    if (!myPlayerId) return;
    const wanted = new Set(peers.map((peer) => peer.playerId).filter((id) => id !== myPlayerId));

    for (const peerId of wanted) {
      ensurePc(peerId);
    }

    for (const [peerId, pc] of pcs.current) {
      if (!wanted.has(peerId)) {
        pc.close();
        pcs.current.delete(peerId);
        setRemoteStreams((current) => {
          const next = { ...current };
          delete next[peerId];
          return next;
        });
      }
    }
  }, [myPlayerId, peerKey, localStream]);

  useEffect(() => {
    if (!localStream) return;
    for (const pc of pcs.current.values()) {
      const senders = pc.getSenders();
      for (const track of localStream.getTracks()) {
        const sender = senders.find((item) => item.track?.kind === track.kind);
        if (sender) {
          void sender.replaceTrack(track);
        } else {
          pc.addTrack(track, localStream);
        }
      }
    }
  }, [localStream]);

  useEffect(() => {
    return subscribeSignal((signal) => {
      handleSignalRef.current(signal);
    });
  }, [subscribeSignal]);

  useEffect(() => {
    if (!myPlayerId) return;
    const queued = pendingSignals.current;
    pendingSignals.current = [];
    for (const signal of queued) handleSignalRef.current(signal);
  }, [myPlayerId]);

  useEffect(() => {
    return () => {
      for (const pc of pcs.current.values()) pc.close();
      pcs.current.clear();
    };
  }, []);

  return remoteStreams;
}
