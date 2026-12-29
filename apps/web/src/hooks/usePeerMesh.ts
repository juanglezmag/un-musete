import { useEffect, useRef, useState } from "react";
import type { SeatPlayer } from "@mus/shared";
import { createPeerMesh, type PeerLinkState, type PeerMeshController } from "../lib/peerMesh.js";
import type { SignalListener } from "./useRoomSession.js";

export type { PeerLinkState };

export type PeerMesh = {
  streams: Record<string, MediaStream>;
  states: Record<string, PeerLinkState>;
};

const FALLBACK_ICE: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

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
  const [streams, setStreams] = useState<Record<string, MediaStream>>({});
  const [states, setStates] = useState<Record<string, PeerLinkState>>({});
  const [mesh, setMesh] = useState<PeerMeshController | null>(null);
  const iceServersRef = useRef(iceServers);
  iceServersRef.current = iceServers;

  useEffect(() => {
    if (!myPlayerId || !iceReady) return;
    const next = createPeerMesh({
      myPlayerId,
      iceServers: usableIceServers(iceServersRef.current),
      send: sendSignal,
      onStream: (peerId, stream) => setStreams((current) => withEntry(current, peerId, stream)),
      onState: (peerId, state) => setStates((current) => withEntry(current, peerId, state)),
    });
    setMesh(next);
    return () => {
      next.close();
      setMesh(null);
    };
  }, [myPlayerId, iceReady, sendSignal]);

  useEffect(() => mesh?.setLocalStream(localStream), [mesh, localStream]);
  useEffect(() => mesh?.setPeers(peers), [mesh, peers]);
  useEffect(() => {
    if (!mesh) return;
    return subscribeSignal((signal) => mesh.receive(signal.fromPlayerId, signal.payload));
  }, [mesh, subscribeSignal]);

  return { streams, states };
}

function withEntry<T>(current: Record<string, T>, key: string, value: T | null): Record<string, T> {
  if ((current[key] ?? null) === value) return current;
  const next = { ...current };
  if (value === null) delete next[key];
  else next[key] = value;
  return next;
}

/** A malformed TURN url makes the constructor throw, which would leave the player with no video at all. */
function usableIceServers(iceServers: RTCIceServer[]): RTCIceServer[] {
  if (iceServers.length === 0) return FALLBACK_ICE;
  try {
    new RTCPeerConnection({ iceServers }).close();
    return iceServers;
  } catch {
    return FALLBACK_ICE;
  }
}
