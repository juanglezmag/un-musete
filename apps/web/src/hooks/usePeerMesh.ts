import { useEffect, useRef, useState } from "react";
import type { RtcSignalRelayPayload, SeatPlayer } from "@mus/shared";
import type { SignalListener } from "./useRoomSession.js";

type SignalBody =
  | { kind: "offer"; sdp: RTCSessionDescriptionInit }
  | { kind: "answer"; sdp: RTCSessionDescriptionInit }
  | { kind: "ice"; candidate: RTCIceCandidateInit };

export type PeerLinkState = "connecting" | "connected" | "failed";

export type PeerMesh = {
  streams: Record<string, MediaStream>;
  states: Record<string, PeerLinkState>;
};

const FALLBACK_ICE: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

function isSignalBody(value: unknown): value is SignalBody {
  if (!value || typeof value !== "object" || !("kind" in value)) return false;
  const kind = (value as { kind: unknown }).kind;
  return kind === "offer" || kind === "answer" || kind === "ice";
}

function linkState(pc: RTCPeerConnection): PeerLinkState {
  const ice = pc.iceConnectionState;
  if (ice === "connected" || ice === "completed") return "connected";
  if (ice === "failed" || pc.connectionState === "failed") return "failed";
  return "connecting";
}

export function usePeerMesh(options: {
  myPlayerId: string | null;
  peers: SeatPlayer[];
  localStream: MediaStream | null;
  iceServers: RTCIceServer[];
  iceReady: boolean;
  sendSignal: (toPlayerId: string, payload: unknown) => void;
  subscribeSignal: (listener: SignalListener) => () => void;
}): PeerMesh {
  const { myPlayerId, peers, localStream, iceServers, iceReady, sendSignal, subscribeSignal } = options;
  const pcs = useRef(new Map<string, RTCPeerConnection>());
  const makingOffer = useRef(new Set<string>());
  const ignoreOffer = useRef(new Set<string>());
  const iceQueues = useRef(new Map<string, RTCIceCandidateInit[]>());
  const signalChains = useRef(new Map<string, Promise<void>>());
  const sendRef = useRef(sendSignal);
  sendRef.current = sendSignal;
  const myIdRef = useRef(myPlayerId);
  myIdRef.current = myPlayerId;
  const localStreamRef = useRef(localStream);
  localStreamRef.current = localStream;
  const iceServersRef = useRef(iceServers.length > 0 ? iceServers : FALLBACK_ICE);
  iceServersRef.current = iceServers.length > 0 ? iceServers : FALLBACK_ICE;
  const iceReadyRef = useRef(iceReady);
  iceReadyRef.current = iceReady;
  const pendingSignals = useRef<RtcSignalRelayPayload[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerStates, setPeerStates] = useState<Record<string, PeerLinkState>>({});
  const peerKey = peers
    .map((peer) => peer.playerId)
    .sort()
    .join(",");

  const publishState = (peerId: string, pc: RTCPeerConnection) => {
    const next = linkState(pc);
    setPeerStates((current) => (current[peerId] === next ? current : { ...current, [peerId]: next }));
  };

  const attachLocalTracks = (pc: RTCPeerConnection) => {
    const stream = localStreamRef.current;
    if (!stream) {
      if (pc.getTransceivers().length === 0) {
        pc.addTransceiver("audio", { direction: "recvonly" });
        pc.addTransceiver("video", { direction: "recvonly" });
      }
      return;
    }
    for (const track of stream.getTracks()) {
      const sender = pc.getSenders().find((item) => item.track?.kind === track.kind);
      if (sender) {
        if (sender.track !== track) void sender.replaceTrack(track);
        continue;
      }
      const transceiver = pc.getTransceivers().find((item) => item.receiver.track.kind === track.kind);
      if (transceiver) {
        void transceiver.sender.replaceTrack(track);
        transceiver.direction = "sendrecv";
      } else {
        pc.addTrack(track, stream);
      }
    }
  };

  const flushIce = async (peerId: string, pc: RTCPeerConnection) => {
    const queued = iceQueues.current.get(peerId) ?? [];
    iceQueues.current.set(peerId, []);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        // Stale candidates after a reconnect are safe to ignore.
      }
    }
  };

  const negotiate = async (peerId: string, pc: RTCPeerConnection, iceRestart = false) => {
    if (makingOffer.current.has(peerId) || pc.signalingState !== "stable") return;
    try {
      makingOffer.current.add(peerId);
      const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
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

  const restartIce = async (peerId: string, pc: RTCPeerConnection) => {
    const localId = myIdRef.current;
    if (!localId || localId < peerId) return;
    await negotiate(peerId, pc, true);
  };

  const ensurePc = (peerId: string): RTCPeerConnection => {
    const existing = pcs.current.get(peerId);
    if (existing) return existing;

    let pc: RTCPeerConnection;
    try {
      pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
    } catch (error) {
      const syntaxError =
        error instanceof SyntaxError || (error instanceof DOMException && error.name === "SyntaxError");
      if (!syntaxError) throw error;
      pc = new RTCPeerConnection({ iceServers: FALLBACK_ICE });
    }
    pcs.current.set(peerId, pc);
    iceQueues.current.set(peerId, []);
    setPeerStates((current) => ({ ...current, [peerId]: "connecting" }));

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendRef.current(peerId, { kind: "ice", candidate: event.candidate.toJSON() });
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      setRemoteStreams((current) => ({ ...current, [peerId]: stream }));
    };

    pc.oniceconnectionstatechange = () => {
      publishState(peerId, pc);
      if (pc.iceConnectionState === "failed") {
        void restartIce(peerId, pc);
      }
    };

    pc.onnegotiationneeded = () => {
      const localId = myIdRef.current;
      if (localId && localId < peerId && !pc.remoteDescription) return;
      void negotiate(peerId, pc);
    };

    attachLocalTracks(pc);
    return pc;
  };

  const handleSignal = (incoming: RtcSignalRelayPayload) => {
    const localId = myIdRef.current;
    if (!localId || !iceReadyRef.current) {
      pendingSignals.current.push(incoming);
      return;
    }
    const peerId = incoming.fromPlayerId;
    if (!isSignalBody(incoming.payload)) return;
    const payload = incoming.payload;
    const previous = signalChains.current.get(peerId) ?? Promise.resolve();
    const next = previous.then(() => processSignal(localId, peerId, payload)).catch(() => undefined);
    signalChains.current.set(peerId, next);
  };

  const processSignal = async (localId: string, peerId: string, payload: SignalBody) => {
    const pc = ensurePc(peerId);
    const polite = localId < peerId;

    if (payload.kind === "offer") {
      const collision = makingOffer.current.has(peerId) || pc.signalingState !== "stable";
      ignoreOffer.current.delete(peerId);
      if (collision && !polite) {
        ignoreOffer.current.add(peerId);
        return;
      }
      if (collision && polite) {
        await pc.setLocalDescription({ type: "rollback" });
      }
      await pc.setRemoteDescription(payload.sdp);
      await flushIce(peerId, pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (pc.localDescription) {
        sendRef.current(peerId, { kind: "answer", sdp: pc.localDescription });
      }
      return;
    }

    if (payload.kind === "answer") {
      ignoreOffer.current.delete(peerId);
      if (pc.signalingState === "have-local-offer") {
        await pc.setRemoteDescription(payload.sdp);
        await flushIce(peerId, pc);
      }
      return;
    }

    if (payload.kind === "ice" && payload.candidate) {
      if (!pc.remoteDescription) {
        const queued = iceQueues.current.get(peerId) ?? [];
        queued.push(payload.candidate);
        iceQueues.current.set(peerId, queued);
        return;
      }
      try {
        await pc.addIceCandidate(payload.candidate);
      } catch (error) {
        if (!ignoreOffer.current.has(peerId)) throw error;
      }
    }
  };

  const handleSignalRef = useRef(handleSignal);
  handleSignalRef.current = handleSignal;

  useEffect(() => {
    if (!myPlayerId || !iceReady) return;
    const wanted = new Set(peers.map((peer) => peer.playerId).filter((id) => id !== myPlayerId));

    for (const peerId of wanted) {
      ensurePc(peerId);
    }

    for (const [peerId, pc] of pcs.current) {
      if (!wanted.has(peerId)) {
        pc.close();
        pcs.current.delete(peerId);
        iceQueues.current.delete(peerId);
        ignoreOffer.current.delete(peerId);
        makingOffer.current.delete(peerId);
        signalChains.current.delete(peerId);
        setRemoteStreams((current) => {
          const next = { ...current };
          delete next[peerId];
          return next;
        });
        setPeerStates((current) => {
          const next = { ...current };
          delete next[peerId];
          return next;
        });
      }
    }
  }, [myPlayerId, peerKey, localStream, iceReady]);

  useEffect(() => {
    for (const pc of pcs.current.values()) {
      attachLocalTracks(pc);
    }
  }, [localStream]);

  useEffect(() => {
    return subscribeSignal((signal) => {
      handleSignalRef.current(signal);
    });
  }, [subscribeSignal]);

  useEffect(() => {
    if (!myPlayerId || !iceReady) return;
    const queued = pendingSignals.current;
    pendingSignals.current = [];
    for (const signal of queued) handleSignalRef.current(signal);
  }, [myPlayerId, iceReady]);

  useEffect(() => {
    return () => {
      for (const pc of pcs.current.values()) pc.close();
      pcs.current.clear();
    };
  }, []);

  return { streams: remoteStreams, states: peerStates };
}
